import { NextRequest, NextResponse } from 'next/server';
import { getLeaveReportData, formatRecordsAsCsv } from '@/lib/reports/leaveReport';
import { LeaveReportFilter } from '@/types';
import { verifyRequestCaller } from '@/lib/supabase/server-admin';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);

    let enforcedDepartmentId = searchParams.get('departmentId') || 'all';

    const { caller, error: authError, status: authStatus } = await verifyRequestCaller(req);
    if (!caller || authError) {
      return NextResponse.json({ success: false, error: authError || 'Unauthorized' }, { status: authStatus });
    }
    if (
      caller.profile.role !== 'admin' &&
      caller.profile.role !== 'vice_chancellor' &&
      caller.profile.role !== 'principal' &&
      caller.profile.role !== 'hod'
    ) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Only Administrators, Vice Chancellor, Principal, and HODs can access institutional leave reports.' },
        { status: 403 }
      );
    }
    // Strictly scope HODs to their own assigned department
    if (caller.profile.role === 'hod') {
      if (!caller.profile.department_id) {
        return NextResponse.json({
          success: true,
          count: 0,
          records: [],
          stats: {
            totalApplications: 0,
            approvedCount: 0,
            rejectedCount: 0,
            pendingCount: 0,
            clarificationCount: 0,
            totalLeaveDays: 0,
            totalWorkingDays: 0,
            categoryBreakdown: {},
            departmentBreakdown: {},
          },
        });
      }
      enforcedDepartmentId = caller.profile.department_id;
    }

    const authHeader = req.headers.get('authorization') || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    const departmentName = searchParams.get('departmentName') || undefined;

    const filters: LeaveReportFilter = {
      year: searchParams.get('year') || 'all',
      month: searchParams.get('month') || 'all',
      departmentId: enforcedDepartmentId,
      leaveTypeId: searchParams.get('leaveTypeId') || 'all',
      status: searchParams.get('status') || 'all',
    };

    const format = searchParams.get('format') || 'json';

    const { records, stats } = await getLeaveReportData(filters, bearerToken, departmentName);

    if (format === 'csv') {
      const yearLabel = filters.year && filters.year !== 'all' ? filters.year : 'AllYears';
      const monthLabel = filters.month && filters.month !== 'all' ? `M${filters.month}` : 'Annual';
      const filename = `BTU_Leave_Report_${yearLabel}_${monthLabel}.csv`;

      const csvContent = formatRecordsAsCsv(
        records,
        `Official Leave Summary Report (${yearLabel} - ${monthLabel})`
      );

      return new NextResponse(csvContent, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
        },
      });
    }

    return NextResponse.json({
      success: true,
      count: records.length,
      records,
      stats,
    });
  } catch (err: unknown) {
    console.error('Error generating leave report:', err);
    const msg = err instanceof Error ? err.message : 'Internal error generating leave report';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
