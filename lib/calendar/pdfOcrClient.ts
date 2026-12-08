'use client';

export interface OcrProgressUpdate {
  stage: 'rendering' | 'initializing' | 'recognizing';
  page?: number;
  totalPages?: number;
  progress: number; // 0 to 100
  message: string;
}

/**
 * Renders PDF pages onto high-DPI canvases via pdfjs-dist and extracts Hindi + English
 * text using Tesseract.js OCR. Used automatically when a PDF is scanned or uses broken
 * Hindi font ToUnicode mappings.
 */
export async function extractPdfTextWithHindiOcr(
  file: File,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/api/admin/calendar/pdf-worker';

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdfDoc = await loadingTask.promise;

  const totalPages = Math.min(pdfDoc.numPages, 12); // Cap at 12 pages to stay fast in browser
  const pageImages: HTMLCanvasElement[] = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    onProgress?.({
      stage: 'rendering',
      page: pageNum,
      totalPages,
      progress: Math.round((pageNum / totalPages) * 20),
      message: `Rendering PDF page ${pageNum} of ${totalPages} for Hindi OCR...`,
    });

    const page = await pdfDoc.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    const maxScale = Math.min(3.0, 3000 / Math.max(baseViewport.width, baseViewport.height, 1));
    const renderScale = Math.max(2.0, maxScale);
    const viewport = page.getViewport({ scale: renderScale });
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) continue;

    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);

    // Fill pure white background so transparent PDFs have crisp contrast for Tesseract
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvas,
      canvasContext: context,
      viewport,
    }).promise;

    pageImages.push(canvas);
    page.cleanup();
  }

  onProgress?.({
    stage: 'initializing',
    progress: 25,
    message: 'Loading Hindi + English OCR language engine...',
  });

  const { createWorker, OEM } = await import('tesseract.js');
  const worker = await createWorker(['eng', 'hin'], OEM.LSTM_ONLY, {
    logger: (m) => {
      if (m.status === 'loading language traineddata') {
        onProgress?.({
          stage: 'initializing',
          progress: 25 + Math.round((m.progress || 0) * 15),
          message: 'Downloading Hindi + English OCR dictionary...',
        });
      }
    },
  });

  try {
    await worker.setParameters({
      preserve_interword_spaces: '1',
    });

    const pageTexts: string[] = [];

    for (let idx = 0; idx < pageImages.length; idx++) {
      const pageNum = idx + 1;
      const basePct = 40 + Math.round((idx / pageImages.length) * 58);

      onProgress?.({
        stage: 'recognizing',
        page: pageNum,
        totalPages: pageImages.length,
        progress: basePct,
        message: `Reading clear Hindi & English text (Page ${pageNum} of ${pageImages.length})...`,
      });

      const { data } = await worker.recognize(pageImages[idx]);
      if (data?.text) {
        pageTexts.push(data.text);
      }
    }

    onProgress?.({
      stage: 'recognizing',
      progress: 100,
      message: 'Finalizing extracted calendar dates...',
    });

    return pageTexts.join('\n\n');
  } finally {
    await worker.terminate();
  }
}
