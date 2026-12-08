import { NextRequest, NextResponse } from 'next/server';
import {
  getAcademicHolidays,
  saveAcademicHoliday,
  saveBulkAcademicHolidays,
  deleteAcademicHoliday,
} from '@/lib/supabase/calendar';
import { verifyRequestCaller } from '@/lib/supabase/server-admin';
import { isValidIsoDate } from '@/lib/security/fileValidation';
import { applyRateLimit } from '@/lib/security/rateLimit';

const ALLOWED_HOLIDAY_TYPES = new Set(['gazetted', 'restricted', 'vacation', 'exam']);

async function requireCalendarManager(req: NextRequest) {
  const { caller, error: authError, status: authStatus } = await verifyRequestCaller(req);
  if (!caller || authError) {
    return NextResponse.json({ success: false, error: authError || 'Unauthorized' }, { status: authStatus });
  }
  if (!['admin', 'vice_chancellor', 'principal', 'hod'].includes(caller.profile.role)) {
    return NextResponse.json(
      { success: false, error: 'Forbidden: Only administrators, executive authorities, or HODs can modify the academic calendar.' },
      { status: 403 }
    );
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const academicYear = searchParams.get('academicYear') || undefined;

    const holidays = await getAcademicHolidays(academicYear);
    return NextResponse.json({ success: true, holidays });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch academic holidays';
    return NextResponse.json(
      { success: false, error: msg },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requireCalendarManager(req);
    if (denied) return denied;

    const limited = applyRateLimit(req, {
      scope: 'calendar-write',
      maxRequests: 30,
      windowMs: 60_000,
    });
    if (limited) return limited;

    const body = await req.json();

    // Check if bulk insert
    if (Array.isArray(body.holidays)) {
      if (body.holidays.length === 0 || body.holidays.length > 200) {
        return NextResponse.json(
          { success: false, error: 'Holidays array must contain between 1 and 200 entries.' },
          { status: 400 }
        );
      }
      for (const item of body.holidays) {
        if (!item?.title || !item?.date || !isValidIsoDate(String(item.date))) {
          return NextResponse.json(
            { success: false, error: 'Each holiday must have a valid title and YYYY-MM-DD date.' },
            { status: 400 }
          );
        }
      }
      const saved = await saveBulkAcademicHolidays(body.holidays);
      return NextResponse.json({ success: true, count: saved.length, holidays: saved });
    }

    // Single holiday insert/update
    const { title, date, type, description, academicYear } = body;
    if (!title || !date || !isValidIsoDate(String(date))) {
      return NextResponse.json(
        { success: false, error: 'Valid Title and Date (YYYY-MM-DD) are required' },
        { status: 400 }
      );
    }

    const normalizedType = ALLOWED_HOLIDAY_TYPES.has(type) ? type : 'gazetted';
    const saved = await saveAcademicHoliday({
      title: String(title).trim().slice(0, 150),
      date: String(date).trim(),
      type: normalizedType,
      description,
      academicYear,
    });

    return NextResponse.json({ success: true, holiday: saved });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to save academic holiday';
    return NextResponse.json(
      { success: false, error: msg },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const denied = await requireCalendarManager(req);
    if (denied) return denied;

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim();

    if (!id || id.length > 100) {
      return NextResponse.json(
        { success: false, error: 'Valid Holiday ID is required' },
        { status: 400 }
      );
    }

    await deleteAcademicHoliday(id);
    return NextResponse.json({ success: true, message: 'Holiday deleted successfully' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to delete holiday';
    return NextResponse.json(
      { success: false, error: msg },
      { status: 500 }
    );
  }
}
