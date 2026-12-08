import { NextRequest, NextResponse } from 'next/server';
import { fetchProfileByIdOrEmail, saveProfileDetails } from '@/lib/supabase/profile';
import { verifyRequestCaller } from '@/lib/supabase/server-admin';
import { isValidSafeImageUrl } from '@/lib/security/fileValidation';
import { applyRateLimit } from '@/lib/security/rateLimit';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id') || searchParams.get('email');

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'User id or email is required' },
        { status: 400 }
      );
    }

    const { caller, error: authError, status: authStatus } = await verifyRequestCaller(req);
    if (!caller || authError) {
      return NextResponse.json({ success: false, error: authError || 'Unauthorized' }, { status: authStatus });
    }
    const isSelf = id === caller.userId || id.toLowerCase() === caller.email.toLowerCase();
    if (!isSelf && caller.profile.role !== 'admin') {
      return NextResponse.json(
        { success: false, error: 'Forbidden: You can only view your own detailed profile.' },
        { status: 403 }
      );
    }

    const profile = await fetchProfileByIdOrEmail(id);
    return NextResponse.json({ success: true, profile });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch user profile';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { caller, error: authError, status: authStatus } = await verifyRequestCaller(req);
    if (!caller || authError) {
      return NextResponse.json({ success: false, error: authError || 'Unauthorized' }, { status: authStatus });
    }

    const limited = applyRateLimit(req, {
      scope: 'profile-update',
      maxRequests: 20,
      windowMs: 60_000,
      subjectKey: caller.userId,
    });
    if (limited) return limited;

    const body = await req.json();
    const { userId, updates } = body;

    if (!userId || !updates || typeof updates !== 'object') {
      return NextResponse.json(
        { success: false, error: 'userId and updates object are required' },
        { status: 400 }
      );
    }

    if (caller.userId !== userId && caller.profile.role !== 'admin') {
      return NextResponse.json(
        { success: false, error: 'Forbidden: You can only update your own profile.' },
        { status: 403 }
      );
    }

    if (updates.avatar_url !== undefined && !isValidSafeImageUrl(updates.avatar_url)) {
      return NextResponse.json(
        { success: false, error: 'Invalid avatar image format or size (max 2MB PNG/JPG/WEBP).' },
        { status: 400 }
      );
    }

    if (updates.signature_url !== undefined && !isValidSafeImageUrl(updates.signature_url)) {
      return NextResponse.json(
        { success: false, error: 'Invalid signature image format or size (max 2MB PNG/JPG/WEBP).' },
        { status: 400 }
      );
    }

    // Whitelist safe editable profile fields (prevent role/employee_id tampering)
    const safeUpdates = {
      ...(typeof updates.name === 'string' ? { name: updates.name.trim().slice(0, 120) } : {}),
      ...(updates.phone !== undefined ? { phone: updates.phone === null ? null : String(updates.phone).trim().slice(0, 40) } : {}),
      ...(updates.room_number !== undefined ? { room_number: updates.room_number === null ? null : String(updates.room_number).trim().slice(0, 60) } : {}),
      ...(updates.emergency_contact !== undefined ? { emergency_contact: updates.emergency_contact === null ? null : String(updates.emergency_contact).trim().slice(0, 120) } : {}),
      ...(updates.avatar_url !== undefined ? { avatar_url: updates.avatar_url } : {}),
      ...(updates.signature_url !== undefined ? { signature_url: updates.signature_url } : {}),
    };

    const updated = await saveProfileDetails(userId, safeUpdates);
    return NextResponse.json({ success: true, profile: updated });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update user profile';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
