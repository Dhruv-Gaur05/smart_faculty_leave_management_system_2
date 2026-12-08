import { NextRequest, NextResponse } from 'next/server';
import { dispatchWorkflowNotification, WorkflowNotificationEvent } from '@/lib/notifications/dispatcher';
import { getSupabaseAdminClient, isServiceRoleConfigured, verifyRequestCaller } from '@/lib/supabase/server-admin';
import { applyRateLimit } from '@/lib/security/rateLimit';
import { canReviewerActOnApplicant, getApproverRoleForApplicant, ROLE_LABELS } from '@/lib/auth/roles';
import { getQuickTestProfileByRole, isQuickTestAuthEnabled } from '@/lib/security/testSession';
import { getExecutiveDemoLeaves, getLeaveWorkflowState } from '@/lib/leaves/transfers';
import { UserRole } from '@/types/database';

const ALLOWED_EVENTS: ReadonlySet<WorkflowNotificationEvent['event']> = new Set([
  'NEW_LEAVE_APPLICATION',
  'LEAVE_APPROVED',
  'LEAVE_REJECTED',
  'CLARIFICATION_REQUESTED',
  'CLARIFICATION_SUBMITTED',
]);

const APPLICANT_SELF_EVENTS: ReadonlySet<WorkflowNotificationEvent['event']> = new Set([
  'NEW_LEAVE_APPLICATION',
  'CLARIFICATION_SUBMITTED',
]);

const DECISION_EVENTS: ReadonlySet<WorkflowNotificationEvent['event']> = new Set([
  'LEAVE_APPROVED',
  'LEAVE_REJECTED',
  'CLARIFICATION_REQUESTED',
]);

export async function POST(req: NextRequest) {
  try {
    const { caller, error: authError, status: authStatus } = await verifyRequestCaller(req);
    if (!caller || authError) {
      return NextResponse.json({ success: false, error: authError || 'Unauthorized' }, { status: authStatus });
    }

    const limited = applyRateLimit(req, {
      scope: 'notifications-dispatch',
      maxRequests: 30,
      windowMs: 60_000,
      subjectKey: caller.userId,
    });
    if (limited) return limited;

    const body = await req.json();
    const {
      event,
      applicationId,
      facultyId,
      approverId,
      leaveType,
      startDate,
      endDate,
      totalDays,
      reason,
      remarks,
    } = body as {
      event?: WorkflowNotificationEvent['event'];
      applicationId?: string;
      facultyId?: string;
      approverId?: string;
      leaveType?: string;
      startDate?: string;
      endDate?: string;
      totalDays?: number;
      reason?: string;
      remarks?: string;
    };

    if (!event || !ALLOWED_EVENTS.has(event)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden or invalid workflow notification event.' },
        { status: caller.profile.role === 'faculty' ? 403 : 400 }
      );
    }

    // Strict RBAC: decision alerts are strictly restricted to reviewing roles
    if (DECISION_EVENTS.has(event) && caller.profile.role === 'faculty') {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Only HOD, Principal, Vice Chancellor, or Admin can dispatch decision alerts.' },
        { status: 403 }
      );
    }

    if (APPLICANT_SELF_EVENTS.has(event) && caller.profile.role === 'faculty' && facultyId && facultyId !== caller.userId) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Faculty cannot dispatch alerts on behalf of another user.' },
        { status: 403 }
      );
    }

    if (!applicationId) {
      return NextResponse.json(
        { success: false, error: 'Event and applicationId are required' },
        { status: 400 }
      );
    }

    const effectiveFacultyId = caller.profile.role === 'faculty' ? caller.userId : facultyId;
    let recipientId = '';
    let recipientEmail = '';
    let recipientName = 'Academic Officer';
    let facultyName = caller.profile.name || 'Faculty Member';
    let applicantRole: UserRole = caller.profile.role;
    let departmentName = 'Academic Department';

    if (isServiceRoleConfigured()) {
      const client = getSupabaseAdminClient();

      // Verify ownership / hierarchy scoping against leave_applications or demo executive fallback
      const { data: dbAppRow } = await client
        .from('leave_applications')
        .select('id, faculty_id')
        .eq('id', applicationId)
        .maybeSingle();

      const demoExecApp = !dbAppRow
        ? getExecutiveDemoLeaves().find((l) => l.id === applicationId) ?? null
        : null;

      const appRow = dbAppRow || (demoExecApp ? { id: demoExecApp.id, faculty_id: demoExecApp.faculty_id } : null);

      if (!appRow) {
        return NextResponse.json(
          { success: false, error: 'Leave application record not found.' },
          { status: 404 }
        );
      }

      if (APPLICANT_SELF_EVENTS.has(event) && appRow.faculty_id !== caller.userId && caller.profile.role !== 'admin') {
        return NextResponse.json(
          { success: false, error: 'Forbidden: You can only trigger submission notifications for your own application.' },
          { status: 403 }
        );
      }

      const targetFacultyId = effectiveFacultyId || appRow.faculty_id;
      const { data: facProfile } = await client
        .from('profiles')
        .select('name, email, role, department_id, departments:department_id(department_name, hod_id)')
        .eq('id', targetFacultyId)
        .maybeSingle();

      if (!facProfile && demoExecApp) {
        applicantRole = demoExecApp.applicant_role;
        facultyName = demoExecApp.faculty_name;
        departmentName = demoExecApp.department_name;
        const wf = getLeaveWorkflowState(applicationId);
        const targetRole = wf?.forwardedToRole || getApproverRoleForApplicant(applicantRole);
        const approvers = isQuickTestAuthEnabled() ? getQuickTestProfileByRole(targetRole) : null;
        if (APPLICANT_SELF_EVENTS.has(event) && approvers) {
          recipientId = approvers.id;
          recipientEmail = approvers.email;
          recipientName = approvers.name;
        } else if (!APPLICANT_SELF_EVENTS.has(event)) {
          recipientId = demoExecApp.faculty_id;
          recipientEmail = demoExecApp.faculty_email;
          recipientName = demoExecApp.faculty_name;
        }
      }

      if (facProfile) {
        applicantRole = (facProfile.role as UserRole) || 'faculty';
        const wfState = getLeaveWorkflowState(applicationId);
        if (
          DECISION_EVENTS.has(event) &&
          !canReviewerActOnApplicant(
            caller.profile.role,
            caller.profile.department_id,
            applicantRole,
            facProfile.department_id,
            wfState?.forwardedToRole
          )
        ) {
          return NextResponse.json(
            {
              success: false,
              error: `Forbidden: ${ROLE_LABELS[caller.profile.role]} cannot dispatch decision alerts for ${ROLE_LABELS[applicantRole]}.`,
            },
            { status: 403 }
          );
        }

        facultyName = facProfile.name || facultyName;
        const dept = (facProfile as unknown as { departments?: { department_name?: string; hod_id?: string | null } | null })?.departments;
        if (dept?.department_name) {
          departmentName = dept.department_name;
        } else if (applicantRole === 'principal' || applicantRole === 'vice_chancellor') {
          departmentName = 'Central Administration';
        }

        if (APPLICANT_SELF_EVENTS.has(event)) {
          const workflowState = getLeaveWorkflowState(applicationId);
          const targetApproverRole =
            workflowState?.forwardedToRole || getApproverRoleForApplicant(applicantRole);

          if (targetApproverRole === 'hod' && facProfile.department_id) {
            const { data: hodProfile } = await client
              .from('profiles')
              .select('id, name, email')
              .eq('department_id', facProfile.department_id)
              .eq('role', 'hod')
              .limit(1)
              .maybeSingle();

            if (hodProfile) {
              recipientId = hodProfile.id;
              recipientEmail = hodProfile.email;
              recipientName = hodProfile.name || 'Head of Department';
            } else if (dept?.hod_id) {
              const { data: deptHod } = await client
                .from('profiles')
                .select('id, name, email')
                .eq('id', dept.hod_id)
                .maybeSingle();
              if (deptHod) {
                recipientId = deptHod.id;
                recipientEmail = deptHod.email;
                recipientName = deptHod.name || 'Head of Department';
              }
            }
          } else {
            // Hierarchical routing: HOD -> Principal, Principal -> Vice Chancellor, VC/Admin -> Admin
            const { data: approverProfile } = await client
              .from('profiles')
              .select('id, name, email')
              .eq('role', targetApproverRole)
              .order('created_at', { ascending: true })
              .limit(1)
              .maybeSingle();

            if (approverProfile) {
              recipientId = approverProfile.id;
              recipientEmail = approverProfile.email;
              recipientName = approverProfile.name || ROLE_LABELS[targetApproverRole];
            } else if (isQuickTestAuthEnabled()) {
              const fallbackApprover = getQuickTestProfileByRole(targetApproverRole);
              if (fallbackApprover) {
                recipientId = fallbackApprover.id;
                recipientEmail = fallbackApprover.email;
                recipientName = fallbackApprover.name;
              }
            }
          }
        } else {
          recipientId = targetFacultyId;
          recipientEmail = facProfile.email;
          recipientName = facultyName;
        }
      }
    }

    if (!recipientId) {
      recipientId = effectiveFacultyId || approverId || caller.userId;
    }

    if (!recipientEmail) {
      return NextResponse.json({
        success: true,
        skippedEmail: true,
        message: 'No target institutional email found for recipient; alert dispatch skipped.',
      });
    }

    const eventPayload: WorkflowNotificationEvent = {
      event,
      applicationId,
      recipientId,
      recipientEmail,
      recipientName,
      facultyName,
      leaveType: leaveType || 'Casual Leave (CL)',
      startDate: startDate || new Date().toISOString().split('T')[0],
      endDate: endDate || new Date().toISOString().split('T')[0],
      totalDays: Number(totalDays) || 1,
      reason: reason || 'Academic Leave',
      department: departmentName,
      hodRemarks: remarks,
      approverTitle: `${caller.profile.name} (${ROLE_LABELS[caller.profile.role]})`,
      applicantRole,
    };

    await dispatchWorkflowNotification(eventPayload);

    return NextResponse.json({ success: true, message: 'Notification & email alert dispatched successfully' });
  } catch (err: unknown) {
    console.error('Error dispatching notification:', err);
    const msg = err instanceof Error ? err.message : 'Failed to dispatch notification';
    return NextResponse.json(
      { success: false, error: msg },
      { status: 500 }
    );
  }
}
