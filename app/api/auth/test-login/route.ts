import { NextResponse } from 'next/server';
import { getSupabaseAdminClient, isServiceRoleConfigured } from '@/lib/supabase/server-admin';
import {
  getQuickTestProfile,
  isQuickTestAuthEnabled,
  QUICK_TEST_PASSWORD,
  signTestSessionToken,
} from '@/lib/security/testSession';
import type { Profile } from '@/types/database';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    if (!isQuickTestAuthEnabled()) {
      return NextResponse.json(
        { error: 'Quick-Test authentication fallback is disabled.' },
        { status: 403 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      email?: unknown;
      password?: unknown;
    };

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required.' },
        { status: 400 }
      );
    }

    const fallbackProfile = getQuickTestProfile(email);
    if (!fallbackProfile || password !== QUICK_TEST_PASSWORD) {
      return NextResponse.json(
        { error: 'Invalid login credentials' },
        { status: 401 }
      );
    }

    let resolvedProfile: Profile = fallbackProfile;

    // If live Supabase has a real profile row for this test account (e.g. faculty/hod/admin),
    // bind the test session to that real UUID so database queries & approvals stay aligned.
    if (isServiceRoleConfigured()) {
      try {
        const adminClient = getSupabaseAdminClient();
        const { data: dbProfile, error: dbErr } = await adminClient
          .from('profiles')
          .select('*')
          .ilike('email', email)
          .limit(1)
          .maybeSingle();

        if (!dbErr && dbProfile) {
          resolvedProfile = dbProfile as Profile;
        }
      } catch (err) {
        console.warn('Quick-Test profile lookup fallback:', err);
      }
    }

    const accessToken = signTestSessionToken(resolvedProfile);

    return NextResponse.json({
      success: true,
      access_token: accessToken,
      user: {
        id: resolvedProfile.id,
        email: resolvedProfile.email,
        user_metadata: {
          name: resolvedProfile.name,
          role: resolvedProfile.role,
          employee_id: resolvedProfile.employee_id,
          designation: resolvedProfile.designation,
        },
      },
      profile: resolvedProfile,
    });
  } catch (error) {
    console.error('Quick-Test login error:', error);
    return NextResponse.json(
      { error: 'Failed to process Quick-Test authentication.' },
      { status: 500 }
    );
  }
}
