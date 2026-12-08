import { NextRequest, NextResponse } from 'next/server';
import {
  getSupabaseAdminClient,
  isServiceRoleConfigured,
  verifyRequestCaller,
} from '@/lib/supabase/server-admin';
import {
  canReviewerActOnApplicant,
  canReviewerViewLeave,
  getLowerReviewerRolesBetween,
  getPendingStatusLabelForApplicantRole,
  getTransferTargetsForRole,
  ROLE_LABELS,
} from '@/lib/auth/roles';
import { LeaveApplicationStatus, UserRole } from '@/types/database';
import { LeaveRequest, LeaveStatus, LeaveTransferEntry, LeaveType } from '@/types';
import { dispatchWorkflowNotification } from '@/lib/notifications/dispatcher';
import { applyRateLimit } from '@/lib/security/rateLimit';
import {
  getAllLeaveWorkflowStates,
  getExecutiveDemoLeaves,
  getLeaveWorkflowState,
  recordLeaveAuditAndClearEscalationIfFinal,
  recordLeaveTransferState,
  updateExecutiveDemoLeaveStatus,
} from '@/lib/leaves/transfers';
import { getQuickTestProfileByRole, isQuickTestAuthEnabled } from '@/lib/security/testSession';

interface LeaveRowFromDb {
  id: string;
  faculty_id: string;
  from_date: string;
  to_date: string;
  days: number;
  reason: string;
  contact_during_leave: string | null;
  status: LeaveApplicationStatus;
  submitted_at: string;
  leave_types?: { name?: string } | null;
  profiles?: {
    id?: string;
    name?: string;
    email?: string;
    employee_id?: string;
    designation?: string;
    role?: UserRole;
    department_id?: string | null;
    departments?: { department_name?: string } | null;
  } | null;
  approvals?: Array<{
    action: string;
    remarks?: string | null;
    action_time?: string;
  }>;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function mapStatusLabel(
  status: LeaveApplicationStatus,
  applicantRole: UserRole,
  forwardedToRole?: UserRole | null
): LeaveStatus {
  if (status === 'approved') return 'Approved';
  if (status === 'rejected') return 'Rejected';
  if (status === 'clarification') return 'Clarification Requested';
  return getPendingStatusLabelForApplicantRole(applicantRole, forwardedToRole);
}

interface ResolvedRecipient {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

async function resolveRecipientsForRole(
  client: ReturnType<typeof getSupabaseAdminClient> | null,
  targetRole: UserRole,
  departmentId?: string | null
): Promise<ResolvedRecipient[]> {
  const results: ResolvedRecipient[] = [];

  if (client) {
    try {
      let query = client
        .from('profiles')
        .select('id, name, email, role')
        .eq('role', targetRole)
        .order('created_at', { ascending: true });

      if (targetRole === 'hod' && departmentId) {
        query = query.eq('department_id', departmentId);
      }

      const { data } = await query;
      if (data && data.length > 0) {
        for (const row of data) {
          if (row.id && row.email) {
            results.push({
              id: row.id as string,
              email: row.email as string,
              name: (row.name as string) || ROLE_LABELS[targetRole],
              role: targetRole,
            });
          }
        }
      }

      // If HOD wasn't found via profile role+dept, inspect departments.hod_id
      if (results.length === 0 && targetRole === 'hod' && departmentId) {
        const { data: deptRow } = await client
          .from('departments')
          .select('hod_id')
          .eq('id', departmentId)
          .maybeSingle();

        if (deptRow?.hod_id) {
          const { data: deptHod } = await client
            .from('profiles')
            .select('id, name, email, role')
            .eq('id', deptRow.hod_id)
            .maybeSingle();
          if (deptHod?.id && deptHod?.email) {
            results.push({
              id: deptHod.id as string,
              email: deptHod.email as string,
              name: (deptHod.name as string) || 'Head of Department',
              role: 'hod',
            });
          }
        }
      }
    } catch (err) {
      console.warn(`Could not resolve live recipients for role ${targetRole}:`, err);
    }
  }

  // Fallback to Quick-Test officer if unmigrated role (e.g. principal / vice_chancellor in testing)
  if (results.length === 0 && isQuickTestAuthEnabled()) {
    const fallback = getQuickTestProfileByRole(targetRole);
    if (fallback) {
      results.push({
        id: fallback.id,
        email: fallback.email,
        name: fallback.name,
        role: fallback.role,
      });
    }
  }

  return results;
}

export async function GET(req: NextRequest) {
  try {
    const { caller, error: authError, status: authStatus } = await verifyRequestCaller(req);
    if (!caller || authError) {
      return NextResponse.json({ success: false, error: authError || 'Unauthorized' }, { status: authStatus });
    }

    const reviewerRole = caller.profile.role;
    if (reviewerRole === 'faculty') {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Faculty members do not have review queue authority.' },
        { status: 403 }
      );
    }

    const workflowStates = getAllLeaveWorkflowStates();
    const demoLeaves = getExecutiveDemoLeaves();

    let dbRows: LeaveRowFromDb[] = [];
    let subordinates: Array<{
      id: string;
      employee_id: string;
      name: string;
      email: string;
      designation: string;
      role: UserRole;
      department_name: string;
      created_at: string;
    }> = [];

    if (isServiceRoleConfigured()) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('leave_applications')
        .select(`
          id,
          faculty_id,
          from_date,
          to_date,
          days,
          reason,
          contact_during_leave,
          status,
          submitted_at,
          leave_types ( name ),
          profiles:faculty_id (
            id,
            name,
            email,
            employee_id,
            designation,
            role,
            department_id,
            departments:department_id ( department_name )
          ),
          approvals ( action, remarks, action_time )
        `)
        .order('submitted_at', { ascending: false });

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }
      dbRows = (data || []) as unknown as LeaveRowFromDb[];

      // Subordinate personnel directory for the reviewer tier
      let subordinateRoleFilter: UserRole[] = ['faculty'];
      if (reviewerRole === 'principal') subordinateRoleFilter = ['hod'];
      else if (reviewerRole === 'vice_chancellor') subordinateRoleFilter = ['principal'];
      else if (reviewerRole === 'admin') subordinateRoleFilter = ['vice_chancellor', 'principal', 'hod', 'faculty'];

      const subQuery = client
        .from('profiles')
        .select('id, employee_id, name, email, designation, role, department_id, created_at, departments:department_id(department_name)')
        .in('role', subordinateRoleFilter)
        .order('name', { ascending: true });

      if (reviewerRole === 'hod' && caller.profile.department_id) {
        subQuery.eq('department_id', caller.profile.department_id);
      }

      const { data: subordinatesData } = await subQuery;
      subordinates = (subordinatesData || []).map((s) => {
        const deptObj = s.departments as unknown as { department_name?: string } | null;
        return {
          id: s.id as string,
          employee_id: s.employee_id as string,
          name: s.name as string,
          email: s.email as string,
          designation: s.designation as string,
          role: s.role as UserRole,
          department_name:
            deptObj?.department_name ||
            (s.role === 'principal' || s.role === 'vice_chancellor' ? 'Central Administration' : 'Unassigned'),
          created_at: s.created_at as string,
        };
      });
    }

    // Include Quick-Test executive fallback leaves cleanly without duplicating DB rows
    const seenIds = new Set(dbRows.map((r) => r.id));
    for (const demo of demoLeaves) {
      if (!seenIds.has(demo.id)) {
        dbRows.push({
          id: demo.id,
          faculty_id: demo.faculty_id,
          from_date: demo.from_date,
          to_date: demo.to_date,
          days: demo.days,
          reason: demo.reason,
          contact_during_leave: demo.contact_during_leave,
          status: demo.status,
          submitted_at: demo.submitted_at,
          leave_types: { name: demo.leave_type_name },
          profiles: {
            id: demo.faculty_id,
            name: demo.faculty_name,
            email: demo.faculty_email,
            employee_id: demo.employee_id,
            designation: demo.designation,
            role: demo.applicant_role,
            department_id: demo.department_id,
            departments: { department_name: demo.department_name },
          },
          approvals: [],
        });
      }
    }

    const { searchParams } = new URL(req.url);
    const filterApplicantRole = searchParams.get('applicantRole') as UserRole | 'all' | null;

    const visibleRows = dbRows.filter((row) => {
      const applicantRole: UserRole = row.profiles?.role || 'faculty';
      const applicantDeptId = row.profiles?.department_id;
      const wf = workflowStates[row.id];
      const forwardedToRole = wf?.forwardedToRole || null;
      const involvedRoles: UserRole[] = (wf?.transferHistory || []).flatMap((t) => [t.fromRole, t.toRole]);

      if (
        !canReviewerViewLeave(
          reviewerRole,
          caller.profile.department_id,
          applicantRole,
          applicantDeptId,
          forwardedToRole,
          involvedRoles
        )
      ) {
        return false;
      }

      if (reviewerRole === 'admin' && filterApplicantRole && filterApplicantRole !== 'all') {
        return applicantRole === filterApplicantRole;
      }
      return true;
    });

    const requests: Array<LeaveRequest & { applicantRole: UserRole }> = visibleRows.map((item) => {
      const applicantRole: UserRole = item.profiles?.role || 'faculty';
      const applicantDeptId = item.profiles?.department_id;
      const wf = workflowStates[item.id];
      const forwardedToRole = wf?.forwardedToRole || null;
      const transferHistory: LeaveTransferEntry[] = wf?.transferHistory || [];

      const dbApprovals = item.approvals || [];
      const auditApprovals = (wf?.executiveAudit || []).map((a) => ({
        action: a.action,
        remarks: a.remarks,
        action_time: a.action_time,
      }));

      // Merge DB approvals and executive audit entries, deduplicating identical action+remarks
      const combinedApprovals = [...dbApprovals];
      for (const audit of auditApprovals) {
        const exists = combinedApprovals.some(
          (existing) => existing.action === audit.action && existing.remarks === audit.remarks
        );
        if (!exists) combinedApprovals.push(audit);
      }
      combinedApprovals.sort((a, b) => (a.action_time || '').localeCompare(b.action_time || ''));

      const latestApproval =
        combinedApprovals.length > 0 ? combinedApprovals[combinedApprovals.length - 1] : null;
      const canAct = canReviewerActOnApplicant(
        reviewerRole,
        caller.profile.department_id,
        applicantRole,
        applicantDeptId,
        forwardedToRole
      );

      return {
        id: item.id,
        facultyId: item.faculty_id,
        facultyName: item.profiles?.name || 'University Staff',
        department:
          item.profiles?.departments?.department_name ||
          (applicantRole === 'principal' || applicantRole === 'vice_chancellor'
            ? 'Executive Governance'
            : 'Academic Department'),
        designation: item.profiles?.designation || ROLE_LABELS[applicantRole],
        employeeId: item.profiles?.employee_id || 'BTU-STAFF',
        leaveType: (item.leave_types?.name || 'Casual Leave (CL)') as LeaveType,
        startDate: item.from_date,
        endDate: item.to_date,
        totalDays: Number(item.days),
        reason: item.reason,
        contactDuringLeave: item.contact_during_leave || undefined,
        status: mapStatusLabel(item.status, applicantRole, forwardedToRole),
        appliedOn: item.submitted_at?.split('T')[0] || new Date().toISOString().split('T')[0],
        hodComment: latestApproval?.remarks || undefined,
        approvalsHistory: combinedApprovals,
        applicantRole,
        forwardedToRole,
        transferHistory,
        canAct,
      };
    });

    const todayStr = new Date().toISOString().split('T')[0];
    const stats = {
      totalSubordinates: subordinates.length,
      activeLeavesToday: requests.filter(
        (r) => r.status === 'Approved' && r.startDate <= todayStr && r.endDate >= todayStr
      ).length,
      pendingApprovals: requests.filter(
        (r) =>
          (r.canAct ?? true) &&
          (r.status.startsWith('Pending') || r.status === 'Clarification Requested')
      ).length,
      approvedTotal: requests.filter((r) => r.status === 'Approved').length,
    };

    return NextResponse.json({
      success: true,
      requests,
      subordinates,
      stats,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load review queue';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { caller, error: authError, status: authStatus } = await verifyRequestCaller(req);
    if (!caller || authError) {
      return NextResponse.json({ success: false, error: authError || 'Unauthorized' }, { status: authStatus });
    }

    const reviewerRole = caller.profile.role;
    if (reviewerRole === 'faculty') {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Only HOD, Principal, Vice Chancellor, or Admin can review leave requests.' },
        { status: 403 }
      );
    }

    const limited = applyRateLimit(req, {
      scope: 'leave-review-action',
      maxRequests: 40,
      windowMs: 60_000,
      subjectKey: caller.userId,
    });
    if (limited) return limited;

    const body = (await req.json()) as {
      leaveId?: string;
      action?: 'approved' | 'rejected' | 'clarification' | 'transfer';
      targetRole?: UserRole;
      remarks?: string;
    };

    const leaveId = body.leaveId?.trim();
    const action = body.action;
    const remarks = body.remarks?.trim() || '';

    if (!leaveId || !action || !['approved', 'rejected', 'clarification', 'transfer'].includes(action)) {
      return NextResponse.json(
        { success: false, error: 'Valid leaveId and action (approved, rejected, clarification, transfer) are required.' },
        { status: 400 }
      );
    }

    const client = isServiceRoleConfigured() ? getSupabaseAdminClient() : null;
    let appRow: LeaveRowFromDb | null = null;
    let isDemoLeaveRecord = false;

    if (client) {
      const { data, error: fetchErr } = await client
        .from('leave_applications')
        .select(`
          id,
          faculty_id,
          from_date,
          to_date,
          days,
          reason,
          contact_during_leave,
          status,
          submitted_at,
          leave_types ( name ),
          profiles:faculty_id (
            id,
            name,
            email,
            employee_id,
            designation,
            role,
            department_id,
            departments:department_id ( department_name )
          )
        `)
        .eq('id', leaveId)
        .maybeSingle();

      if (!fetchErr && data) {
        appRow = data as unknown as LeaveRowFromDb;
      }
    }

    if (!appRow) {
      const demo = getExecutiveDemoLeaves().find((l) => l.id === leaveId);
      if (demo) {
        isDemoLeaveRecord = true;
        appRow = {
          id: demo.id,
          faculty_id: demo.faculty_id,
          from_date: demo.from_date,
          to_date: demo.to_date,
          days: demo.days,
          reason: demo.reason,
          contact_during_leave: demo.contact_during_leave,
          status: demo.status,
          submitted_at: demo.submitted_at,
          leave_types: { name: demo.leave_type_name },
          profiles: {
            id: demo.faculty_id,
            name: demo.faculty_name,
            email: demo.faculty_email,
            employee_id: demo.employee_id,
            designation: demo.designation,
            role: demo.applicant_role,
            department_id: demo.department_id,
            departments: { department_name: demo.department_name },
          },
        };
      }
    }

    if (!appRow) {
      return NextResponse.json({ success: false, error: 'Leave application record not found.' }, { status: 404 });
    }

    const applicant = appRow.profiles;
    const applicantRole: UserRole = applicant?.role || 'faculty';
    const existingWorkflow = getLeaveWorkflowState(leaveId);
    const currentForwardedTo = existingWorkflow?.forwardedToRole || null;

    if (
      !canReviewerActOnApplicant(
        reviewerRole,
        caller.profile.department_id,
        applicantRole,
        applicant?.department_id,
        currentForwardedTo
      )
    ) {
      return NextResponse.json(
        {
          success: false,
          error: currentForwardedTo
            ? `This application has already been forwarded to ${ROLE_LABELS[currentForwardedTo]}.`
            : `Forbidden: ${ROLE_LABELS[reviewerRole]} cannot act on applications from ${ROLE_LABELS[applicantRole]}.`,
        },
        { status: 403 }
      );
    }

    const reviewerTitle = ROLE_LABELS[reviewerRole];
    const leaveTypeName = appRow.leave_types?.name || 'Academic Leave';
    const deptName = applicant?.departments?.department_name || 'Central Administration';

    // Handle Transfer / Escalate Higher
    if (action === 'transfer') {
      const allowedTargets = getTransferTargetsForRole(reviewerRole);
      if (allowedTargets.length === 0) {
        return NextResponse.json(
          { success: false, error: `${reviewerTitle} cannot transfer leave applications any higher.` },
          { status: 400 }
        );
      }

      const targetRole = body.targetRole || allowedTargets[0];
      if (!allowedTargets.includes(targetRole)) {
        return NextResponse.json(
          {
            success: false,
            error: `Invalid transfer target (${ROLE_LABELS[targetRole]}). Allowed: ${allowedTargets.map((r) => ROLE_LABELS[r]).join(', ')}.`,
          },
          { status: 400 }
        );
      }

      const transferRemark =
        remarks ||
        `Forwarded by ${caller.profile.name} (${reviewerTitle}) to ${ROLE_LABELS[targetRole]} for higher review.`;

      const updatedWorkflow = recordLeaveTransferState({
        leaveId,
        fromRole: reviewerRole,
        toRole: targetRole,
        byUserId: caller.userId,
        byName: caller.profile.name,
        byEmail: caller.email,
        remarks: transferRemark,
      });

      if (!isDemoLeaveRecord && client) {
        await client
          .from('leave_applications')
          .update({ status: 'pending', updated_at: new Date().toISOString() })
          .eq('id', leaveId);
      } else {
        updateExecutiveDemoLeaveStatus(leaveId, 'pending');
      }

      // Notify higher authority officers in target tier
      const higherRecipients = await resolveRecipientsForRole(client, targetRole, null);
      for (const recipient of higherRecipients) {
        dispatchWorkflowNotification({
          event: 'LEAVE_TRANSFERRED',
          applicationId: leaveId,
          recipientId: recipient.id,
          recipientEmail: recipient.email,
          recipientName: recipient.name,
          recipientRole: targetRole,
          targetReviewerRole: targetRole,
          facultyName: applicant?.name || 'University Staff',
          leaveType: leaveTypeName,
          startDate: appRow.from_date,
          endDate: appRow.to_date,
          totalDays: Number(appRow.days) || 1,
          reason: appRow.reason,
          department: deptName,
          hodRemarks: transferRemark,
          approverTitle: `${caller.profile.name} (${reviewerTitle})`,
          applicantRole,
        }).catch((e) => console.warn('Transfer notification warning:', e));
      }

      return NextResponse.json({
        success: true,
        forwardedToRole: targetRole,
        transferHistory: updatedWorkflow.transferHistory,
        status: mapStatusLabel('pending', applicantRole, targetRole),
        message: `Application forwarded to ${ROLE_LABELS[targetRole]} successfully.`,
      });
    }

    // Standard Decision (approved / rejected / clarification)
    const auditRemark = remarks || `Action recorded by ${reviewerTitle}: ${action}`;

    if (!isDemoLeaveRecord && client) {
      if (isUuid(caller.userId)) {
        const { error: approvalErr } = await client.from('approvals').insert([
          {
            leave_id: leaveId,
            approver_id: caller.userId,
            action,
            remarks: auditRemark,
          },
        ]);

        if (approvalErr) {
          console.warn('DB approvals insert warning (recorded in executive audit fallback):', approvalErr.message);
        }
      }

      const { error: updateErr } = await client
        .from('leave_applications')
        .update({ status: action, updated_at: new Date().toISOString() })
        .eq('id', leaveId);

      if (updateErr) {
        return NextResponse.json({ success: false, error: updateErr.message }, { status: 500 });
      }
    } else {
      updateExecutiveDemoLeaveStatus(leaveId, action);
    }

    recordLeaveAuditAndClearEscalationIfFinal({
      leaveId,
      action,
      byUserId: caller.userId,
      byRole: reviewerRole,
      byName: `${caller.profile.name} (${reviewerTitle})`,
      remarks: auditRemark,
      keepActiveEscalationTarget: true,
    });

    // 1. Dispatch notification to the applicant
    if (applicant?.email) {
      const eventType =
        action === 'approved'
          ? 'LEAVE_APPROVED'
          : action === 'rejected'
          ? 'LEAVE_REJECTED'
          : 'CLARIFICATION_REQUESTED';

      dispatchWorkflowNotification({
        event: eventType,
        applicationId: leaveId,
        recipientId: appRow.faculty_id,
        recipientEmail: applicant.email,
        recipientName: applicant.name || 'University Staff',
        facultyName: applicant.name || 'University Staff',
        leaveType: leaveTypeName,
        startDate: appRow.from_date,
        endDate: appRow.to_date,
        totalDays: Number(appRow.days) || 1,
        reason: appRow.reason,
        department: deptName,
        hodRemarks: auditRemark,
        approverTitle: `${caller.profile.name} (${reviewerTitle})`,
        applicantRole,
      }).catch((e) => console.warn('Review notification warning:', e));
    }

    // 2. When a higher rank approves, notify ALL lower authorities (forwarders + intermediate ranks)
    let notifiedLowerCount = 0;
    if (action === 'approved') {
      const lowerRecipientsMap = new Map<string, ResolvedRecipient>();

      // Include every lower reviewer who transferred/escalated this application
      for (const hop of existingWorkflow?.transferHistory || []) {
        if (hop.byUserId !== caller.userId && hop.byUserId !== appRow.faculty_id) {
          lowerRecipientsMap.set(hop.byEmail.toLowerCase(), {
            id: hop.byUserId,
            email: hop.byEmail,
            name: hop.byName,
            role: hop.fromRole,
          });
        }
      }

      // Include all institutional lower tiers strictly between applicantRole and approverRole
      const intermediateRoles = getLowerReviewerRolesBetween(reviewerRole, applicantRole);
      for (const lowerRole of intermediateRoles) {
        const tierProfiles = await resolveRecipientsForRole(
          client,
          lowerRole,
          lowerRole === 'hod' ? applicant?.department_id : null
        );
        for (const p of tierProfiles) {
          if (p.id !== caller.userId && p.id !== appRow.faculty_id) {
            const key = p.email.toLowerCase();
            if (!lowerRecipientsMap.has(key)) {
              lowerRecipientsMap.set(key, p);
            }
          }
        }
      }

      for (const lowerOfficer of lowerRecipientsMap.values()) {
        notifiedLowerCount += 1;
        dispatchWorkflowNotification({
          event: 'LOWER_TIER_LEAVE_APPROVED',
          applicationId: leaveId,
          recipientId: lowerOfficer.id,
          recipientEmail: lowerOfficer.email,
          recipientName: lowerOfficer.name,
          recipientRole: lowerOfficer.role,
          facultyName: applicant?.name || 'University Staff',
          leaveType: leaveTypeName,
          startDate: appRow.from_date,
          endDate: appRow.to_date,
          totalDays: Number(appRow.days) || 1,
          reason: appRow.reason,
          department: deptName,
          hodRemarks: auditRemark,
          approverTitle: `${caller.profile.name} (${reviewerTitle})`,
          applicantRole,
        }).catch((e) => console.warn('Lower-tier approval notification warning:', e));
      }
    }

    return NextResponse.json({
      success: true,
      notifiedLowerCount,
      message:
        action === 'approved' && notifiedLowerCount > 0
          ? `Application approved by ${reviewerTitle}. Applicant and ${notifiedLowerCount} lower authority officer(s) notified.`
          : `Application ${action} by ${reviewerTitle}.`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to process leave decision';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
