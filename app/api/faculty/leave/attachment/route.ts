import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import { getSupabaseAdminClient, isServiceRoleConfigured, verifyRequestCaller } from '@/lib/supabase/server-admin';
import { detectBufferMimeType, sanitizeFileName } from '@/lib/security/fileValidation';
import { applyRateLimit } from '@/lib/security/rateLimit';

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5MB
const UPLOAD_DIR = path.join(process.cwd(), 'data', 'uploads', 'leave-docs');
const INDEX_FILE = path.join(process.cwd(), 'data', 'leave_attachments.json');
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{3,80}$/;

interface AttachmentRecord {
  applicationId: string;
  facultyId: string;
  fileName: string;
  storedFileName: string;
  mimeType: 'application/pdf' | 'image/png' | 'image/jpeg';
  size: number;
  uploadedAt: string;
}

async function readAttachmentIndex(): Promise<AttachmentRecord[]> {
  try {
    const raw = await fs.readFile(INDEX_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AttachmentRecord[]) : [];
  } catch {
    return [];
  }
}

async function writeAttachmentIndex(records: AttachmentRecord[]): Promise<void> {
  await fs.mkdir(path.dirname(INDEX_FILE), { recursive: true });
  await fs.writeFile(INDEX_FILE, JSON.stringify(records, null, 2), 'utf-8');
}

export async function POST(req: NextRequest) {
  try {
    const { caller, error: authError, status: authStatus } = await verifyRequestCaller(req);
    if (!caller || authError) {
      return NextResponse.json({ success: false, error: authError || 'Unauthorized' }, { status: authStatus });
    }

    const limited = applyRateLimit(req, {
      scope: 'leave-attachment-upload',
      maxRequests: 20,
      windowMs: 60_000,
      subjectKey: caller.userId,
    });
    if (limited) return limited;

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const rawAppId = String(formData.get('applicationId') || '').trim();

    if (!SAFE_ID_REGEX.test(rawAppId)) {
      return NextResponse.json(
        { success: false, error: 'Valid applicationId is required.' },
        { status: 400 }
      );
    }

    if (!file) {
      return NextResponse.json(
        { success: false, error: 'Supporting document file is required.' },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { success: false, error: 'Supporting document cannot be empty (0 bytes).' },
        { status: 400 }
      );
    }

    if (file.size > MAX_ATTACHMENT_BYTES) {
      return NextResponse.json(
        { success: false, error: 'Supporting document exceeds 5MB limit.' },
        { status: 413 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const detectedMime = detectBufferMimeType(buffer);
    if (!detectedMime) {
      return NextResponse.json(
        { success: false, error: 'Unsupported file format. Upload a valid PDF, PNG, or JPG document.' },
        { status: 400 }
      );
    }

    if (isServiceRoleConfigured()) {
      const client = getSupabaseAdminClient();
      const { data: appRow } = await client
        .from('leave_applications')
        .select('id, faculty_id')
        .eq('id', rawAppId)
        .maybeSingle();

      if (appRow && appRow.faculty_id !== caller.userId && caller.profile.role !== 'admin') {
        return NextResponse.json(
          { success: false, error: 'Forbidden: Cannot attach files to another user’s leave application.' },
          { status: 403 }
        );
      }
    }

    const cleanName = sanitizeFileName(file.name, detectedMime === 'application/pdf' ? 'document.pdf' : 'document.png');
    const storedFileName = `${rawAppId}_${Date.now()}_${cleanName}`;
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    await fs.writeFile(path.join(UPLOAD_DIR, storedFileName), buffer);

    const record: AttachmentRecord = {
      applicationId: rawAppId,
      facultyId: caller.userId,
      fileName: cleanName,
      storedFileName,
      mimeType: detectedMime,
      size: buffer.length,
      uploadedAt: new Date().toISOString(),
    };

    const existing = await readAttachmentIndex();
    const filtered = existing.filter((item) => item.applicationId !== rawAppId);
    filtered.push(record);
    await writeAttachmentIndex(filtered);

    return NextResponse.json({
      success: true,
      attachment: {
        applicationId: record.applicationId,
        fileName: record.fileName,
        mimeType: record.mimeType,
        size: record.size,
        uploadedAt: record.uploadedAt,
        downloadUrl: `/api/faculty/leave/attachment?applicationId=${encodeURIComponent(record.applicationId)}`,
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to upload attachment';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const { caller, error: authError, status: authStatus } = await verifyRequestCaller(req);
    if (!caller || authError) {
      return NextResponse.json({ success: false, error: authError || 'Unauthorized' }, { status: authStatus });
    }

    const { searchParams } = new URL(req.url);
    const appId = (searchParams.get('applicationId') || '').trim();
    const metaOnly = searchParams.get('meta') === '1';
    const forceDownload = searchParams.get('download') === '1';

    if (!SAFE_ID_REGEX.test(appId)) {
      return NextResponse.json({ success: false, error: 'Valid applicationId is required.' }, { status: 400 });
    }

    const index = await readAttachmentIndex();
    const record = index.find((item) => item.applicationId === appId);

    if (!record) {
      if (metaOnly) {
        return NextResponse.json({ success: true, exists: false, attachment: null });
      }
      return NextResponse.json({ success: false, error: 'No supporting document attached to this leave.' }, { status: 404 });
    }

    // Strict IDOR / RBAC authorization check across hierarchy tiers
    let authorized = record.facultyId === caller.userId || caller.profile.role === 'admin';
    if (
      !authorized &&
      ['hod', 'principal', 'vice_chancellor'].includes(caller.profile.role) &&
      isServiceRoleConfigured()
    ) {
      const client = getSupabaseAdminClient();
      const { data: facProfile } = await client
        .from('profiles')
        .select('role, department_id')
        .eq('id', record.facultyId)
        .maybeSingle();
      if (facProfile) {
        if (caller.profile.role === 'vice_chancellor' && facProfile.role === 'principal') {
          authorized = true;
        } else if (caller.profile.role === 'principal' && facProfile.role === 'hod') {
          authorized = true;
        } else if (
          caller.profile.role === 'hod' &&
          facProfile.role === 'faculty' &&
          caller.profile.department_id &&
          facProfile.department_id === caller.profile.department_id
        ) {
          authorized = true;
        }
      }
    }

    if (!authorized) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: You are not authorized to access this supporting document.' },
        { status: 403 }
      );
    }

    if (metaOnly) {
      return NextResponse.json({
        success: true,
        exists: true,
        attachment: {
          applicationId: record.applicationId,
          fileName: record.fileName,
          mimeType: record.mimeType,
          size: record.size,
          uploadedAt: record.uploadedAt,
          downloadUrl: `/api/faculty/leave/attachment?applicationId=${encodeURIComponent(record.applicationId)}`,
        },
      });
    }

    const safeStored = path.basename(record.storedFileName);
    const fullPath = path.join(UPLOAD_DIR, safeStored);
    const fileBuffer = await fs.readFile(fullPath);

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': record.mimeType,
        'Content-Disposition': `${forceDownload ? 'attachment' : 'inline'}; filename="${record.fileName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to retrieve attachment';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
