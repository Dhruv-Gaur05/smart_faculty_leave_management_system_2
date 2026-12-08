import { NextRequest, NextResponse } from 'next/server';
import { calculateLeaveDaysWithCalendar } from '@/lib/supabase/calendar';
import { isValidIsoDate } from '@/lib/security/fileValidation';
import { applyRateLimit } from '@/lib/security/rateLimit';

export async function POST(req: NextRequest) {
  try {
    const limited = applyRateLimit(req, {
      scope: 'calendar-calculate',
      maxRequests: 120,
      windowMs: 60_000,
    });
    if (limited) return limited;

    const { fromDate, toDate, leaveType } = await req.json();

    if (!fromDate || !toDate) {
      return NextResponse.json(
        { success: false, error: 'From Date and To Date are required' },
        { status: 400 }
      );
    }

    if (typeof fromDate !== 'string' || typeof toDate !== 'string' || !isValidIsoDate(fromDate) || !isValidIsoDate(toDate)) {
      return NextResponse.json(
        { success: false, error: 'Invalid date format. Expected YYYY-MM-DD.' },
        { status: 400 }
      );
    }

    if (toDate.trim() < fromDate.trim()) {
      return NextResponse.json(
        { success: false, error: 'End date cannot be earlier than start date.' },
        { status: 400 }
      );
    }

    const result = await calculateLeaveDaysWithCalendar(fromDate.trim(), toDate.trim(), leaveType);
    return NextResponse.json({ success: true, result });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to calculate leave days';
    return NextResponse.json(
      { success: false, error: msg },
      { status: 500 }
    );
  }
}
