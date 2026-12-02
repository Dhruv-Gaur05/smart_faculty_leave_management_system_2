import { NextRequest, NextResponse } from 'next/server';
import { fetchProfileByIdOrEmail, saveProfileDetails } from '@/lib/supabase/profile';
import { isServiceRoleConfigured, verifyRequestCaller } from '@/lib/supabase/server-admin';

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

    if (isServiceRoleConfigured()) {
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
    const body = await req.json();
    const { userId, updates } = body;

    if (!userId || !updates || typeof updates !== 'object') {
      return NextResponse.json(
        { success: false, error: 'userId and updates object are required' },
        { status: 400 }
      );
    }

    if (isServiceRoleConfigured()) {
      const { caller, error: authError, status: authStatus } = await verifyRequestCaller(req);
      if (!caller || authError) {
        return NextResponse.json({ success: false, error: authError || 'Unauthorized' }, { status: authStatus });
      }
      if (caller.userId !== userId && caller.profile.role !== 'admin') {
        return NextResponse.json(
          { success: false, error: 'Forbidden: You can only update your own profile.' },
          { status: 403 }
        );
      }
    }

    // Whitelist safe editable profile fields (prevent role/employee_id tampering)
    const safeUpdates = {
      ...(updates.name !== undefined ? { name: updates.name } : {}),
      ...(updates.phone !== undefined ? { phone: updates.phone } : {}),
      ...(updates.room_number !== undefined ? { room_number: updates.room_number } : {}),
      ...(updates.emergency_contact !== undefined ? { emergency_contact: updates.emergency_contact } : {}),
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
