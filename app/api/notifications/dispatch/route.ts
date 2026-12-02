import { NextRequest, NextResponse } from 'next/server';
import { dispatchWorkflowNotification, WorkflowNotificationEvent } from '@/lib/notifications/dispatcher';
import { getSupabaseAdminClient, isServiceRoleConfigured, verifyRequestCaller } from '@/lib/supabase/server-admin';

export async function POST(req: NextRequest) {
  try {
    if (isServiceRoleConfigured()) {
      const { caller, error: authError, status: authStatus } = await verifyRequestCaller(req);
      if (!caller || authError) {
        return NextResponse.json({ success: false, error: authError || 'Unauthorized' }, { status: authStatus });
      }
    }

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
    } = body;

    if (!event || !applicationId) {
      return NextResponse.json(
        { success: false, error: 'Event and applicationId are required' },
        { status: 400 }
      );
    }

    let recipientId = '';
    let recipientEmail = '';
    let recipientName = 'Academic Officer';
    let facultyName = 'Faculty Member';
    let departmentName = 'Academic Department';

    try {
      const client = getSupabaseAdminClient();

      // Lookup faculty profile
      if (facultyId) {
        const { data: facProfile } = await client
          .from('profiles')
          .select('name, email, department_id, departments:department_id(department_name, hod_id)')
          .eq('id', facultyId)
          .single();

        if (facProfile) {
          facultyName = facProfile.name || facultyName;
          const dept = (facProfile as unknown as { departments?: { department_name?: string; hod_id?: string | null } | null })?.departments;
          if (dept?.department_name) {
            departmentName = dept.department_name;
          }

          // If event is for HOD (new leave or clarification response), find HOD
          if (event === 'NEW_LEAVE_APPLICATION' || event === 'CLARIFICATION_SUBMITTED') {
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
            // Event is for Faculty (approved, rejected, clarification requested)
            recipientId = facultyId;
            recipientEmail = facProfile.email;
            recipientName = facultyName;
          }
        }
      }
    } catch (dbErr) {
      console.warn('[Notify API] DB lookup warning (continuing with provided details):', dbErr);
    }

    // Fallbacks if not found in DB
    if (!recipientId) {
      recipientId = facultyId || approverId || 'system-user';
    }
    if (!recipientEmail) {
      recipientEmail = 'hod@btu.ac.in';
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
