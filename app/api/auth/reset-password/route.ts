import { NextResponse } from 'next/server';
import {
  getSupabaseAdminClient,
  isServiceRoleConfigured,
  verifyRequestCaller,
} from '@/lib/supabase/server-admin';
import { applyRateLimit } from '@/lib/security/rateLimit';

interface ResetPasswordBody {
  email?: string;
  newPassword?: string;
  targetUserId?: string;
}

/**
 * POST /api/auth/reset-password
 * Handles:
 *  1. Admin-initiated password reset: Verified Admin can reset any staff member's password using targetUserId.
 *  2. Authenticated self-service password update: Authenticated user updating their own password.
 *
 * Security: Never allows unauthenticated password resets by email in live mode.
 * Unauthenticated password recovery must go through Supabase's signed recovery email link.
 */
export async function POST(request: Request) {
  try {
    const limited = applyRateLimit(request, {
      scope: 'auth-reset-password',
      maxRequests: 15,
      windowMs: 60_000,
    });
    if (limited) return limited;

    const { caller, error: authError, status: authStatus } = await verifyRequestCaller(request);
    if (!caller || authError) {
      return NextResponse.json(
        {
          error:
            authError ||
            'Unauthorized: Password reset requires an authenticated Admin session or a verified email recovery session.',
        },
        { status: authStatus }
      );
    }

    let body: ResetPasswordBody;
    try {
      body = (await request.json()) as ResetPasswordBody;
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request payload.' }, { status: 400 });
    }

    const { email, newPassword, targetUserId } = body;

    if (!newPassword || newPassword.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters long.' },
        { status: 400 }
      );
    }

    if (!isServiceRoleConfigured()) {
      return NextResponse.json(
        { error: 'SUPABASE_SERVICE_ROLE_KEY is not configured on the server.' },
        { status: 503 }
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();

    // Mode 1: Admin-initiated password reset for a target user
    if (targetUserId) {
      if (caller.profile.role !== 'admin') {
        return NextResponse.json(
          { error: 'Forbidden: Only System Administrators can perform direct staff password resets.' },
          { status: 403 }
        );
      }

      const { data: updatedUser, error: updateError } = await supabaseAdmin.auth.admin.updateUserById(
        targetUserId,
        {
          password: newPassword,
        }
      );

      if (updateError || !updatedUser.user) {
        return NextResponse.json(
          { error: updateError?.message || 'Failed to update user password in authentication provider.' },
          { status: 500 }
        );
      }

      return NextResponse.json({
        message: `Password updated successfully for account ${updatedUser.user.email}.`,
        user: {
          id: updatedUser.user.id,
          email: updatedUser.user.email,
        },
      });
    }

    // Mode 2: Authenticated user updating their own password
    if (email) {
      const cleanEmail = email.trim().toLowerCase();
      if (cleanEmail !== caller.email.toLowerCase()) {
        return NextResponse.json(
          { error: 'Forbidden: You can only update the password for your own authenticated account.' },
          { status: 403 }
        );
      }

      const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(
        caller.userId,
        {
          password: newPassword,
        }
      );

      if (updateError) {
        return NextResponse.json(
          { error: updateError.message || 'Failed to update password.' },
          { status: 500 }
        );
      }

      return NextResponse.json({
        message: `Password has been successfully updated for ${caller.profile.name} (${caller.email}).`,
        success: true,
      });
    }

    return NextResponse.json(
      { error: 'Please provide targetUserId (for Admin reset) or your authenticated email with a new password.' },
      { status: 400 }
    );
  } catch (err) {
    console.error('Unexpected error in POST /api/auth/reset-password:', err);
    const message = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
