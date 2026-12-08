import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import { verifyRequestCaller } from '@/lib/supabase/server-admin';
import {
  detectGarbledDevanagari,
  extractHolidaysFromText,
} from '@/lib/calendar/pdfHolidayExtractor';
import { detectBufferMimeType, sanitizeFileName } from '@/lib/security/fileValidation';
import { applyRateLimit } from '@/lib/security/rateLimit';

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10MB

let cachedPdfWorkerDataUri: string | null = null;

async function getPdfWorkerDataUri(): Promise<string | null> {
  if (cachedPdfWorkerDataUri) return cachedPdfWorkerDataUri;

  try {
    const workerCode = await fs.readFile(
      path.join(process.cwd(), 'node_modules', 'pdfjs-dist', 'legacy', 'build', 'pdf.worker.min.mjs')
    );
    cachedPdfWorkerDataUri = `data:text/javascript;base64,${workerCode.toString('base64')}`;
    return cachedPdfWorkerDataUri;
  } catch {
    return null;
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
        { success: false, error: 'Forbidden: Only administrators, executive authorities, or HODs can parse academic circulars.' },
        { status: 403 }
      );
    }

    const limited = applyRateLimit(req, {
      scope: 'calendar-parse-pdf',
      maxRequests: 20,
      windowMs: 60_000,
      subjectKey: caller.userId,
    });
    if (limited) return limited;

    const contentType = req.headers.get('content-type') || '';

    // Mode 1: Parse OCR-extracted text sent as JSON
    if (contentType.includes('application/json')) {
      const body = (await req.json()) as { text?: string; fileName?: string };
      const rawText = typeof body.text === 'string' ? body.text : '';
      const fileName = typeof body.fileName === 'string' && body.fileName
        ? sanitizeFileName(body.fileName, 'academic-calendar.pdf')
        : 'academic-calendar.pdf';

      if (!rawText.trim()) {
        return NextResponse.json(
          { success: false, error: 'No text could be recognized from the uploaded PDF.' },
          { status: 400 }
        );
      }

      const extracted = extractHolidaysFromText(rawText, fileName);
      return NextResponse.json({
        success: true,
        needsOcr: false,
        usedOcr: true,
        count: extracted.length,
        fileName,
        extracted,
        rawSnippet: rawText.substring(0, 300),
      });
    }

    // Mode 2: Parse uploaded PDF file
    const formData = await req.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json(
        { success: false, error: 'Please upload a PDF file' },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { success: false, error: 'The uploaded PDF file is empty (0 bytes).' },
        { status: 400 }
      );
    }

    if (file.size > MAX_PDF_BYTES) {
      return NextResponse.json(
        { success: false, error: 'Uploaded PDF exceeds the 10MB maximum limit.' },
        { status: 413 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (detectBufferMimeType(buffer) !== 'application/pdf') {
      return NextResponse.json(
        { success: false, error: 'Invalid file format: Expected a valid PDF binary (%PDF- signature).' },
        { status: 400 }
      );
    }

    const safeFileName = sanitizeFileName(file.name, 'academic-calendar.pdf');

    let parsedText = '';
    try {
      const { PDFParse } = await import('pdf-parse');
      const workerUri = await getPdfWorkerDataUri();
      if (workerUri) {
        PDFParse.setWorker(workerUri);
      }

      const parser = new PDFParse({ data: buffer });
      try {
        // Use space as cellSeparator and higher cellThreshold so Devanagari words are not split by tabs
        const result = await parser.getText({
          cellSeparator: ' ',
          cellThreshold: 24,
        });
        parsedText = result.text || '';
      } finally {
        await parser.destroy();
      }
    } catch (parseErr: unknown) {
      const msg = parseErr instanceof Error ? parseErr.message : 'Invalid or encrypted PDF file';
      return NextResponse.json(
        {
          success: false,
          error: `Could not parse PDF text: ${msg}`,
        },
        { status: 422 }
      );
    }

    const trimmedText = parsedText.trim();
    if (!trimmedText) {
      return NextResponse.json({
        success: true,
        needsOcr: true,
        ocrReason: 'The uploaded PDF appears to be a scanned image without a text layer.',
        count: 0,
        fileName: safeFileName,
        extracted: [],
        rawSnippet: '',
      });
    }

    const garbledCheck = detectGarbledDevanagari(trimmedText);
    const extractedHolidays = extractHolidaysFromText(trimmedText, file.name);

    return NextResponse.json({
      success: true,
      needsOcr: garbledCheck.isGarbled,
      ocrReason: garbledCheck.reason,
      count: extractedHolidays.length,
      fileName: file.name,
      extracted: extractedHolidays,
      rawSnippet: parsedText.substring(0, 300),
    });
  } catch (err: unknown) {
    console.error('PDF parsing error:', err);
    const msg = err instanceof Error ? err.message : 'Internal server error while parsing PDF';
    return NextResponse.json(
      { success: false, error: msg },
      { status: 500 }
    );
  }
}
