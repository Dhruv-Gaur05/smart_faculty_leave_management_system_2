import { NextRequest, NextResponse } from 'next/server';
import { dispatchWorkflowNotification, WorkflowNotificationEvent } from '@/lib/notifications/dispatcher';
import { getSupabaseAdminClient, isServiceRoleConfigured, verifyRequestCaller } from '@/lib/supabase/server-admin';
import { applyRateLimit } from '@/lib/security/rateLimit';

const ALLOWED_EVENTS: ReadonlySet<WorkflowNotificationEvent['event']> = new Set([
  'NEW_LEAVE_APPLICATION',
  'LEAVE_APPROVED',
  'LEAVE_REJECTED',
  'CLARIFICATION_REQUESTED',
  'CLARIFICATION_SUBMITTED',
]);

const FACULTY_SELF_EVENTS: ReadonlySet<WorkflowNotificationEvent['event']> = new Set([
  'NEW_LEAVE_APPLICATION',
  'CLARIFICATION_SUBMITTED',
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

    // Strict RBAC: Faculty callers may ONLY dispatch self submission / clarification events
    if (caller.profile.role === 'faculty') {
      if (!FACULTY_SELF_EVENTS.has(event)) {
        return NextResponse.json(
          { success: false, error: 'Forbidden: Only HODs or Administrators can dispatch review decision alerts.' },
          { status: 403 }
        );
      }
      if (facultyId && facultyId !== caller.userId) {
        return NextResponse.json(
          { success: false, error: 'Forbidden: Faculty cannot dispatch alerts on behalf of another user.' },
          { status: 403 }
        );
      }
    } else if (caller.profile.role !== 'hod' && caller.profile.role !== 'admin') {
      return NextResponse.json({ success: false, error: 'Forbidden.' }, { status: 403 });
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
    let departmentName = 'Academic Department';

    if (isServiceRoleConfigured()) {
      const client = getSupabaseAdminClient();

      // Verify ownership / department scoping against leave_applications
      const { data: appRow } = await client
        .from('leave_applications')
        .select('id, faculty_id')
        .eq('id', applicationId)
        .maybeSingle();

      if (!appRow) {
        return NextResponse.json(
          { success: false, error: 'Leave application record not found.' },
          { status: 404 }
        );
      }

      if (caller.profile.role === 'faculty' && appRow.faculty_id !== caller.userId) {
        return NextResponse.json(
          { success: false, error: 'Forbidden: You can only trigger workflow notifications for your own application.' },
          { status: 403 }
        );
      }

      const targetFacultyId = effectiveFacultyId || appRow.faculty_id;
      const { data: facProfile } = await client
        .from('profiles')
        .select('name, email, department_id, departments:department_id(department_name, hod_id)')
        .eq('id', targetFacultyId)
        .maybeSingle();

      if (facProfile) {
        if (
          caller.profile.role === 'hod' &&
          caller.profile.department_id &&
          facProfile.department_id !== caller.profile.department_id
        ) {
          return NextResponse.json(
            { success: false, error: 'Forbidden: Cannot dispatch alerts for faculty outside your department.' },
            { status: 403 }
          );
        }

        facultyName = facProfile.name || facultyName;
        const dept = (facProfile as unknown as { departments?: { department_name?: string; hod_id?: string | null } | null })?.departments;
        if (dept?.department_name) {
          departmentName = dept.department_name;
        }

        if (FACULTY_SELF_EVENTS.has(event)) {
          if (facProfile.department_id) {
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
