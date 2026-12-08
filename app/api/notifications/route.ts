import { NextRequest, NextResponse } from 'next/server';
import {
  getUserNotifications,
  createUserNotification,
  markNotificationAsRead,
  markAllUserNotificationsAsRead,
} from '@/lib/supabase/notifications';
import { isServiceRoleConfigured, verifyRequestCaller } from '@/lib/supabase/server-admin';
import { applyRateLimit } from '@/lib/security/rateLimit';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    let userId = searchParams.get('userId');

    const { caller, error: authError, status: authStatus } = await verifyRequestCaller(req);
    if (!caller || authError) {
      return NextResponse.json({ success: false, error: authError || 'Unauthorized' }, { status: authStatus });
    }
    if (userId && userId !== caller.userId && caller.profile.role !== 'admin') {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Cannot read another user’s notifications.' },
        { status: 403 }
      );
    }
    userId = userId || caller.userId;

    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'User ID is required' },
        { status: 400 }
      );
    }

    const notifications = await getUserNotifications(userId);
    return NextResponse.json({ success: true, notifications });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch notifications';
    return NextResponse.json(
      { success: false, error: msg },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const { caller, error: authError, status: authStatus } = await verifyRequestCaller(req);
    if (!caller || authError) {
      return NextResponse.json({ success: false, error: authError || 'Unauthorized' }, { status: authStatus });
    }
    if (!['admin', 'vice_chancellor', 'principal', 'hod'].includes(caller.profile.role)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Insufficient privileges to create system notifications.' },
        { status: 403 }
      );
    }

    const limited = applyRateLimit(req, {
      scope: 'notifications-create',
      maxRequests: 30,
      windowMs: 60_000,
      subjectKey: caller.userId,
    });
    if (limited) return limited;

    const body = await req.json();
    const { userId, title, message, type, actionUrl, metadata } = body;

    if (!userId || !title || !message) {
      return NextResponse.json(
        { success: false, error: 'userId, title, and message are required' },
        { status: 400 }
      );
    }

    const notification = await createUserNotification({
      userId,
      title,
      message,
      type: type || 'info',
      actionUrl,
      metadata,
    });

    return NextResponse.json({ success: true, notification });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to create notification';
    return NextResponse.json(
      { success: false, error: msg },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { caller, error: authError, status: authStatus } = await verifyRequestCaller(req);
    if (!caller || authError) {
      return NextResponse.json({ success: false, error: authError || 'Unauthorized' }, { status: authStatus });
    }
    const scopedUserId = caller.userId;

    const body = await req.json();
    const { id, markAll } = body;

    if (markAll && scopedUserId) {
      await markAllUserNotificationsAsRead(scopedUserId);
      return NextResponse.json({ success: true, message: 'All notifications marked as read' });
    }

    if (id && isServiceRoleConfigured()) {
      await markNotificationAsRead(id, scopedUserId);
      return NextResponse.json({ success: true, message: 'Notification marked as read' });
    }
    if (id) {
      await markNotificationAsRead(id, scopedUserId);
      return NextResponse.json({ success: true, message: 'Notification marked as read' });
    }

    return NextResponse.json(
      { success: false, error: 'Invalid parameters for marking notification' },
      { status: 400 }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update notification';
    return NextResponse.json(
      { success: false, error: msg },
      { status: 500 }
    );
  }
}
