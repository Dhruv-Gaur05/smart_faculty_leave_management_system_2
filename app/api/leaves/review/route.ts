import { NextRequest, NextResponse } from 'next/server';
import {
  getSupabaseAdminClient,
  isServiceRoleConfigured,
  verifyRequestCaller,
} from '@/lib/supabase/server-admin';
import { canReviewerActOnApplicant, ROLE_LABELS } from '@/lib/auth/roles';
import { LeaveApplicationStatus, UserRole } from '@/types/database';
import { LeaveRequest, LeaveStatus, LeaveType } from '@/types';
import { dispatchWorkflowNotification } from '@/lib/notifications/dispatcher';
import { applyRateLimit } from '@/lib/security/rateLimit';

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

function mapStatusLabel(status: LeaveApplicationStatus, applicantRole: UserRole): LeaveStatus {
  if (status === 'approved') return 'Approved';
  if (status === 'rejected') return 'Rejected';
  if (status === 'clarification') return 'Clarification Requested';
  if (applicantRole === 'hod') return 'Pending Principal';
  if (applicantRole === 'principal') return 'Pending Vice Chancellor';
  return 'Pending HOD';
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

    if (!isServiceRoleConfigured()) {
      return NextResponse.json({
        success: true,
        requests: [],
        subordinates: [],
        stats: { totalSubordinates: 0, activeLeavesToday: 0, pendingApprovals: 0, approvedTotal: 0 },
      });
    }

    const { searchParams } = new URL(req.url);
    const filterApplicantRole = searchParams.get('applicantRole') as UserRole | 'all' | null;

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

    const rows = ((data || []) as unknown as LeaveRowFromDb[]).filter((row) => {
      const applicantRole = row.profiles?.role || 'faculty';
      const applicantDeptId = row.profiles?.department_id;
      if (!canReviewerActOnApplicant(reviewerRole, caller.profile.department_id, applicantRole, applicantDeptId)) {
        return false;
      }
      if (reviewerRole === 'admin' && filterApplicantRole && filterApplicantRole !== 'all') {
        return applicantRole === filterApplicantRole;
      }
      return true;
    });

    const requests: Array<LeaveRequest & { applicantRole: UserRole }> = rows.map((item) => {
      const applicantRole: UserRole = item.profiles?.role || 'faculty';
      const sortedApprovals = [...(item.approvals || [])].sort((a, b) =>
        (a.action_time || '').localeCompare(b.action_time || '')
      );
      const latestApproval = sortedApprovals.length > 0 ? sortedApprovals[sortedApprovals.length - 1] : null;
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
        status: mapStatusLabel(item.status, applicantRole),
        appliedOn: item.submitted_at?.split('T')[0] || new Date().toISOString().split('T')[0],
        hodComment: latestApproval?.remarks || undefined,
        approvalsHistory: sortedApprovals,
        applicantRole,
      };
    });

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
    const subordinates = (subordinatesData || []).map((s) => {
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

    const todayStr = new Date().toISOString().split('T')[0];
    const stats = {
      totalSubordinates: subordinates.length,
      activeLeavesToday: requests.filter(
        (r) => r.status === 'Approved' && r.startDate <= todayStr && r.endDate >= todayStr
      ).length,
      pendingApprovals: requests.filter(
        (r) => r.status.startsWith('Pending') || r.status === 'Clarification Requested'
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

    if (caller.profile.role === 'faculty') {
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
      action?: 'approved' | 'rejected' | 'clarification';
      remarks?: string;
    };

    const leaveId = body.leaveId?.trim();
    const action = body.action;
    const remarks = body.remarks?.trim() || '';

    if (!leaveId || !action || !['approved', 'rejected', 'clarification'].includes(action)) {
      return NextResponse.json(
        { success: false, error: 'Valid leaveId and action (approved, rejected, clarification) are required.' },
        { status: 400 }
      );
    }

    if (!isServiceRoleConfigured()) {
      return NextResponse.json(
        { success: false, error: 'SUPABASE_SERVICE_ROLE_KEY is required for server-side review persistence.' },
        { status: 503 }
      );
    }

    const client = getSupabaseAdminClient();
    const { data: appRow, error: fetchErr } = await client
      .from('leave_applications')
      .select(`
        id,
        faculty_id,
        from_date,
        to_date,
        days,
        reason,
        leave_types ( name ),
        profiles:faculty_id (
          id,
          name,
          email,
          role,
          department_id,
          departments:department_id ( department_name )
        )
      `)
      .eq('id', leaveId)
      .maybeSingle();

    if (fetchErr || !appRow) {
      return NextResponse.json({ success: false, error: 'Leave application record not found.' }, { status: 404 });
    }

    const applicant = (appRow as unknown as LeaveRowFromDb).profiles;
    const applicantRole: UserRole = applicant?.role || 'faculty';
    if (
      !canReviewerActOnApplicant(
        caller.profile.role,
        caller.profile.department_id,
        applicantRole,
        applicant?.department_id
      )
    ) {
      return NextResponse.json(
        {
          success: false,
          error: `Forbidden: ${ROLE_LABELS[caller.profile.role]} cannot review applications submitted by ${ROLE_LABELS[applicantRole]}.`,
        },
        { status: 403 }
      );
    }

    const reviewerTitle = ROLE_LABELS[caller.profile.role];
    const auditRemark = remarks || `Action recorded by ${reviewerTitle}: ${action}`;

    const { error: approvalErr } = await client.from('approvals').insert([
      {
        leave_id: leaveId,
        approver_id: caller.userId,
        action,
        remarks: auditRemark,
      },
    ]);

    if (approvalErr) {
      return NextResponse.json({ success: false, error: approvalErr.message }, { status: 500 });
    }

    const { error: updateErr } = await client
      .from('leave_applications')
      .update({ status: action, updated_at: new Date().toISOString() })
      .eq('id', leaveId);

    if (updateErr) {
      return NextResponse.json({ success: false, error: updateErr.message }, { status: 500 });
    }

    // Dispatch notification to applicant
    if (applicant?.email) {
      const eventType =
        action === 'approved'
          ? 'LEAVE_APPROVED'
          : action === 'rejected'
          ? 'LEAVE_REJECTED'
          : 'CLARIFICATION_REQUESTED';
      const leaveTypeName =
        (appRow as unknown as LeaveRowFromDb).leave_types?.name || 'Academic Leave';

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
        department: applicant.departments?.department_name || 'Central Administration',
        hodRemarks: auditRemark,
        approverTitle: `${caller.profile.name} (${reviewerTitle})`,
        applicantRole,
      }).catch((e) => console.warn('Review notification warning:', e));
    }

    return NextResponse.json({
      success: true,
      message: `Application ${action} by ${reviewerTitle}.`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to process leave decision';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
