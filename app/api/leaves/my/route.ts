import { NextRequest, NextResponse } from 'next/server';
import {
  getSupabaseAdminClient,
  isServiceRoleConfigured,
  verifyRequestCaller,
} from '@/lib/supabase/server-admin';
import {
  getAllLeaveWorkflowStates,
  getExecutiveDemoLeaves,
  saveExecutiveDemoLeave,
} from '@/lib/leaves/transfers';
import type { LeaveApplicationStatus } from '@/types/database';
import type { DetailedLeaveApplication } from '@/lib/supabase/faculty';

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function GET(req: NextRequest) {
  try {
    const { caller, error: authError, status: authStatus } = await verifyRequestCaller(req);
    if (!caller || authError) {
      return NextResponse.json({ success: false, error: authError || 'Unauthorized' }, { status: authStatus });
    }

    const { searchParams } = new URL(req.url);
    const singleId = searchParams.get('id')?.trim();
    const workflowStates = getAllLeaveWorkflowStates();
    const applications: DetailedLeaveApplication[] = [];

    if (isServiceRoleConfigured() && isUuid(caller.userId)) {
      const client = getSupabaseAdminClient();
      let query = client
        .from('leave_applications')
        .select(`
          *,
          leave_types (
            id,
            name,
            description,
            requires_document
          ),
          approvals (
            id,
            leave_id,
            approver_id,
            action,
            remarks,
            action_time
          )
        `)
        .eq('faculty_id', caller.userId);

      if (singleId) {
        query = query.eq('id', singleId);
      } else {
        query = query.order('submitted_at', { ascending: false });
      }

      const { data, error } = await query;
      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }

      for (const item of data || []) {
        const wf = workflowStates[item.id as string];
        const dbApprovals = (item.approvals || []) as Array<{
          id: string;
          leave_id: string;
          approver_id: string;
          action: 'approved' | 'rejected' | 'clarification';
          remarks: string | null;
          action_time: string;
        }>;
        const mergedApprovals = [...dbApprovals];
        for (const audit of wf?.executiveAudit || []) {
          const exists = mergedApprovals.some(
            (existing) => existing.action === audit.action && existing.remarks === audit.remarks
          );
          if (!exists) {
            mergedApprovals.push({
              id: `audit-${audit.action_time}`,
              leave_id: item.id as string,
              approver_id: audit.byUserId,
              action: audit.action as 'approved' | 'rejected' | 'clarification',
              remarks: audit.remarks,
              action_time: audit.action_time,
            });
          }
        }
        mergedApprovals.sort((a, b) => (a.action_time || '').localeCompare(b.action_time || ''));

        applications.push({
          ...(item as unknown as DetailedLeaveApplication),
          leave_type: item.leave_types as unknown as DetailedLeaveApplication['leave_type'],
          forwarded_to_role: wf?.forwardedToRole || null,
          transfer_history: wf?.transferHistory || [],
          approvals: mergedApprovals,
        });
      }
    }

    // Include executive/demo leaves owned by this caller
    const seen = new Set(applications.map((a) => a.id));
    for (const demo of getExecutiveDemoLeaves(caller.userId)) {
      if (singleId && demo.id !== singleId) continue;
      if (seen.has(demo.id)) continue;

      const wf = workflowStates[demo.id];
      const mergedApprovals = (wf?.executiveAudit || []).map((audit, idx) => ({
        id: `audit-${idx}-${audit.action_time}`,
        leave_id: demo.id,
        approver_id: audit.byUserId,
        action: audit.action as 'approved' | 'rejected' | 'clarification',
        remarks: audit.remarks,
        action_time: audit.action_time,
      }));

      applications.push({
        id: demo.id,
        faculty_id: demo.faculty_id,
        leave_type_id: demo.leave_type_id,
        from_date: demo.from_date,
        to_date: demo.to_date,
        days: demo.days,
        reason: demo.reason,
        contact_during_leave: demo.contact_during_leave,
        status: demo.status,
        submitted_at: demo.submitted_at,
        updated_at: demo.updated_at,
        leave_type: {
          id: demo.leave_type_id,
          name: demo.leave_type_name,
          description: null,
          requires_document: false,
          created_at: demo.submitted_at,
        },
        forwarded_to_role: wf?.forwardedToRole || null,
        transfer_history: wf?.transferHistory || [],
        approvals: mergedApprovals,
      });
    }

    return NextResponse.json({
      success: true,
      applications,
      application: singleId ? applications[0] ?? null : undefined,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load user leave applications';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { caller, error: authError, status: authStatus } = await verifyRequestCaller(req);
    if (!caller || authError) {
      return NextResponse.json({ success: false, error: authError || 'Unauthorized' }, { status: authStatus });
    }

    const body = (await req.json()) as {
      leaveTypeId?: string;
      leaveTypeName?: string;
      fromDate?: string;
      toDate?: string;
      days?: number;
      reason?: string;
      contactDuringLeave?: string;
    };

    const leaveTypeId = body.leaveTypeId?.trim();
    const fromDate = body.fromDate?.trim();
    const toDate = body.toDate?.trim();
    const days = Number(body.days);
    const reason = body.reason?.trim() || '';
    const contactDuringLeave = body.contactDuringLeave?.trim() || null;

    if (!leaveTypeId || !fromDate || !toDate || !days || days <= 0 || !reason) {
      return NextResponse.json(
        { success: false, error: 'Missing required leave application fields.' },
        { status: 400 }
      );
    }

    if (isServiceRoleConfigured() && isUuid(caller.userId)) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client
        .from('leave_applications')
        .insert([
          {
            faculty_id: caller.userId,
            leave_type_id: leaveTypeId,
            from_date: fromDate,
            to_date: toDate,
            days,
            reason,
            contact_during_leave: contactDuringLeave,
            status: 'pending' as LeaveApplicationStatus,
          },
        ])
        .select(`
          *,
          leave_types (
            id,
            name,
            description,
            requires_document
          )
        `)
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        application: {
          ...data,
          leave_type: data.leave_types,
          approvals: [],
          forwarded_to_role: null,
          transfer_history: [],
        },
      });
    }

    // Executive / Demo profile fallback when profile UUID does not exist in Supabase yet
    const nowIso = new Date().toISOString();
    const id = `LV-EXEC-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const leaveTypeName = body.leaveTypeName?.trim() || 'Casual Leave (CL)';
    const saved = saveExecutiveDemoLeave({
      id,
      faculty_id: caller.userId,
      faculty_name: caller.profile.name,
      faculty_email: caller.email,
      employee_id: caller.profile.employee_id,
      designation: caller.profile.designation,
      department_id: caller.profile.department_id,
      department_name: 'Central Administration',
      applicant_role: caller.profile.role,
      leave_type_id: leaveTypeId,
      leave_type_name: leaveTypeName,
      from_date: fromDate,
      to_date: toDate,
      days,
      reason,
      contact_during_leave: contactDuringLeave,
      status: 'pending',
      submitted_at: nowIso,
      updated_at: nowIso,
    });

    return NextResponse.json({
      success: true,
      application: {
        id: saved.id,
        faculty_id: saved.faculty_id,
        leave_type_id: saved.leave_type_id,
        from_date: saved.from_date,
        to_date: saved.to_date,
        days: saved.days,
        reason: saved.reason,
        contact_during_leave: saved.contact_during_leave,
        status: saved.status,
        submitted_at: saved.submitted_at,
        updated_at: saved.updated_at,
        leave_type: {
          id: saved.leave_type_id,
          name: saved.leave_type_name,
          description: null,
          requires_document: false,
          created_at: nowIso,
        },
        approvals: [],
        forwarded_to_role: null,
        transfer_history: [],
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to submit leave application';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
