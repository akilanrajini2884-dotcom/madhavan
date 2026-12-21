import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, rgb, degrees } from 'pdf-lib';
import { db } from '../lib/db';
import { generateId } from '../lib/format';
import { getFontCssFamily } from '../lib/fonts';
import {
  getFreehandOutline,
  getSvgPathFromStroke,
  isPenHighlighter,
} from '../lib/inkEngine';
import type {
  ConvertedTextBlock,
  Stroke,
} from '../types/canvas';
import type { Notebook, Page } from '../types/notebook';
import type {
  PdfAnnotation,
  PdfProgress,
  PdfSourceRecord,
} from '../types/pdf';

// Configure offline-capable Vite worker URL for pdfjs-dist
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export type PdfDocumentProxy = pdfjsLib.PDFDocumentProxy;

function friendlyPdfError(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err);

  if (
    name === 'PasswordException' ||
    /password|encrypted/i.test(msg)
  ) {
    return 'This PDF is password-protected or encrypted. Remove the password first and try importing again.';
  }
  if (
    name === 'InvalidPDFException' ||
    /invalid pdf|corrupt|missing pdf/i.test(msg)
  ) {
    return 'This file appears to be corrupted or not a valid PDF document.';
  }
  return `Failed to process PDF: ${msg || 'Unknown error'}`;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const cleaned = hex.replace('#', '').trim();
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 0, g: 0, b: 0 };
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

/**
 * Loads a PDFDocumentProxy from stored ArrayBuffer.
 * Always slices the buffer so Web Worker transfer cannot detach IndexedDB bytes.
 */
export async function loadPdfDocument(
  data: ArrayBuffer,
): Promise<PdfDocumentProxy> {
  try {
    const copy = data.slice(0);
    const task = pdfjsLib.getDocument({ data: new Uint8Array(copy) });
    return await task.promise;
  } catch (err) {
    throw new Error(friendlyPdfError(err));
  }
}

/**
 * Imports a multi-page PDF into Dexie IndexedDB — creates a notebook (if not provided)
 * and persists original PDF bytes safely in `db.pdfSources`.
 */
export async function importPdfFile(
  file: File,
  options?: {
    existingNotebookId?: string;
    folderId?: string | null;
    onProgress?: (progress: PdfProgress) => void;
  },
): Promise<{ notebook: Notebook; pages: Page[]; source: PdfSourceRecord }> {
  const onProgress = options?.onProgress;

  if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
    throw new Error('Please choose a valid .pdf file.');
  }

  onProgress?.({
    stage: 'reading',
    current: 0,
    total: 100,
    message: `Reading “${file.name}”…`,
  });

  const arrayBuffer = await file.arrayBuffer();
  if (arrayBuffer.byteLength < 16) {
    throw new Error('The selected PDF file is empty or corrupted.');
  }

  onProgress?.({
    stage: 'parsing',
    current: 25,
    total: 100,
    message: 'Parsing PDF pages…',
  });

  const pdfDoc = await loadPdfDocument(arrayBuffer);
  const pageCount = pdfDoc.numPages;
  if (pageCount < 1) {
    throw new Error('This PDF contains no pages.');
  }

  const now = new Date().toISOString();
  const baseTitle = file.name.replace(/\.pdf$/i, '').trim() || 'Imported PDF';
  const sourceId = generateId();
  let notebook: Notebook;
  let startOrder = 0;

  if (options?.existingNotebookId) {
    const existing = await db.notebooks.get(options.existingNotebookId);
    if (!existing) {
      throw new Error('Target notebook no longer exists.');
    }
    const existingPages = await db.pages
      .where('notebookId')
      .equals(existing.id)
      .toArray();
    startOrder = existingPages.length;
    notebook = {
      ...existing,
      pageCount: existingPages.length + pageCount,
      updatedAt: now,
      lastOpenedAt: now,
    };
  } else {
    notebook = {
      id: generateId(),
      title: baseTitle,
      folderId: options?.folderId ?? null,
      coverColor: '#dc2626',
      coverPattern: 'minimal',
      defaultTemplate: 'blank',
      defaultPageSize: 'a4',
      defaultOrientation: 'portrait',
      tagIds: [],
      isPinned: false,
      isArchived: false,
      isFavorite: false,
      isShared: false,
      isTrashed: false,
      trashedAt: null,
      kind: 'notebook',
      pageCount,
      lastOpenedAt: now,
      createdAt: now,
      updatedAt: now,
      syncedAt: null,
    };
  }

  const sourceRecord: PdfSourceRecord = {
    id: sourceId,
    notebookId: notebook.id,
    fileName: file.name,
    byteLength: arrayBuffer.byteLength,
    pageCount,
    data: arrayBuffer,
    createdAt: now,
  };

  const pages: Page[] = [];
  for (let i = 1; i <= pageCount; i++) {
    onProgress?.({
      stage: 'storing',
      current: i,
      total: pageCount,
      message: `Preparing page ${i} of ${pageCount}…`,
    });

    const pdfPage = await pdfDoc.getPage(i);
    const viewport = pdfPage.getViewport({ scale: 1.3333 }); // ~96dpi matching canvas CSS units
    const width = Math.round(viewport.width);
    const height = Math.round(viewport.height);

    pages.push({
      id: generateId(),
      notebookId: notebook.id,
      title: `${baseTitle} — p.${i}`,
      order: startOrder + i - 1,
      template: 'blank',
      size: 'a4',
      orientation: width > height ? 'landscape' : 'portrait',
      width,
      height,
      backgroundColor: '#ffffff',
      isBookmarked: false,
      pdfSourceId: sourceId,
      pdfPageNumber: i,
      thumbnailDataUrl: null,
      searchableText: '',
      createdAt: now,
      updatedAt: now,
      syncedAt: null,
    });
  }

  await db.transaction(
    'rw',
    db.notebooks,
    db.pages,
    db.pdfSources,
    async () => {
      await db.notebooks.put(notebook);
      await db.pdfSources.put(sourceRecord);
      await db.pages.bulkPut(pages);
    },
  );

  await pdfDoc.cleanup();

  onProgress?.({
    stage: 'done',
    current: pageCount,
    total: pageCount,
    message: `Imported ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}.`,
  });

  return { notebook, pages, source: sourceRecord };
}

/**
 * Renders a rasterized overlay PNG for strokes + text blocks + comment pins
 * so Tamil Unicode, custom handwriting fonts, and freehand tapers export pixel-accurately.
 */
async function renderInkAndTextOverlayPng(
  width: number,
  height: number,
  strokes: Stroke[],
  textBlocks: ConvertedTextBlock[],
  annotations: PdfAnnotation[],
): Promise<Uint8Array | null> {
  if (
    strokes.length === 0 &&
    textBlocks.length === 0 &&
    annotations.every((a) => a.kind !== 'comment')
  ) {
    return null;
  }

  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(scale, scale);

  // Hide strokes whose linked converted text block is currently shown
  const hiddenIds = new Set<string>();
  for (const block of textBlocks) {
    if ((block.displayMode ?? 'converted') === 'converted') {
      const linked = block.linkedStrokeIds ?? block.sourceStrokeIds;
      for (const id of linked) hiddenIds.add(id);
    }
  }

  const visibleStrokes = strokes
    .filter((s) => !hiddenIds.has(s.id))
    .sort((a, b) => a.zIndex - b.zIndex);

  // Highlighters beneath opaque ink
  const highlighters = visibleStrokes.filter((s) =>
    isPenHighlighter(s.pen.style),
  );
  const inks = visibleStrokes.filter((s) => !isPenHighlighter(s.pen.style));

  for (const stroke of [...highlighters, ...inks]) {
    const outline = getFreehandOutline(stroke.points, stroke.pen);
    const pathStr = getSvgPathFromStroke(outline);
    if (!pathStr) continue;
    ctx.save();
    ctx.fillStyle = stroke.pen.color;
    ctx.globalAlpha = Math.max(0.05, Math.min(1, stroke.pen.opacity));
    if (isPenHighlighter(stroke.pen.style)) {
      ctx.globalCompositeOperation = 'multiply';
    }
    ctx.fill(new Path2D(pathStr));
    ctx.restore();
  }

  // Converted / typed text blocks (supports Tamil Unicode + 5 handwriting fonts!)
  for (const block of textBlocks) {
    if ((block.displayMode ?? 'converted') === 'original') continue;
    const text = (block.text || '').trim();
    if (!text) continue;

    ctx.save();
    if (block.backgroundColor && block.backgroundColor !== 'transparent') {
      ctx.fillStyle = block.backgroundColor;
      ctx.fillRect(block.x, block.y, block.width, block.height);
    }
    const fontFamily = getFontCssFamily(block.fontFamily);
    ctx.font = `${block.fontWeight ?? 400} ${block.fontSize}px ${fontFamily}`;
    ctx.fillStyle = block.color || '#0f172a';
    ctx.textBaseline = 'top';
    ctx.textAlign = block.align;

    const lineHeightPx = block.fontSize * (block.lineHeight || 1.35);
    const maxW = Math.max(40, block.width - 16);
    const lines = text.split('\n');
    let cursorY = block.y + 8;

    const anchorX =
      block.align === 'center'
        ? block.x + block.width / 2
        : block.align === 'right'
          ? block.x + block.width - 8
          : block.x + 8;

    for (const rawLine of lines) {
      const words = rawLine.split(/\s+/);
      let current = '';
      for (const word of words) {
        const test = current ? `${current} ${word}` : word;
        if (ctx.measureText(test).width > maxW && current) {
          ctx.fillText(current, anchorX, cursorY);
          cursorY += lineHeightPx;
          current = word;
        } else {
          current = test;
        }
      }
      ctx.fillText(current, anchorX, cursorY);
      cursorY += lineHeightPx;
    }
    ctx.restore();
  }

  // Comment pin markers
  for (const ann of annotations) {
    if (ann.kind !== 'comment') continue;
    ctx.save();
    ctx.fillStyle = ann.color || '#f59e0b';
    ctx.beginPath();
    ctx.arc(ann.x + 12, ann.y + 12, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', ann.x + 12, ann.y + 12);
    if (ann.text?.trim()) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(ann.text.slice(0, 60), ann.x + 28, ann.y + 12);
    }
    ctx.restore();
  }

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png'),
  );
  if (!blob) return null;
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Exports an entire notebook as a lossless PDF using `pdf-lib`.
 * Original PDF page content is copied verbatim via `copyPages()`, then all
 * highlights, underlines, strikethroughs, shapes, images/signatures, ink strokes,
 * text blocks, and comment markers are composited on top.
 */
export async function exportAnnotatedPdf(
  notebook: Notebook,
  pages: Page[],
  onProgress?: (progress: PdfProgress) => void,
): Promise<Uint8Array> {
  const outDoc = await PDFDocument.create();
  const sourceCache = new Map<string, PDFDocument>();

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    onProgress?.({
      stage: 'exporting',
      current: i + 1,
      total: pages.length,
      message: `Exporting page ${i + 1} of ${pages.length}…`,
    });

    // Load original PDF page losslessly if this is a PDF-backed page
    let outPage;
    if (page.pdfSourceId && page.pdfPageNumber) {
      let srcDoc = sourceCache.get(page.pdfSourceId);
      if (!srcDoc) {
        const record = await db.pdfSources.get(page.pdfSourceId);
        if (record) {
          srcDoc = await PDFDocument.load(record.data.slice(0), {
            ignoreEncryption: true,
          });
          sourceCache.set(page.pdfSourceId, srcDoc);
        }
      }

      if (srcDoc && page.pdfPageNumber <= srcDoc.getPageCount()) {
        const [copied] = await outDoc.copyPages(srcDoc, [
          page.pdfPageNumber - 1,
        ]);
        outPage = outDoc.addPage(copied);
      }
    }

    if (!outPage) {
      outPage = outDoc.addPage([page.width * 0.75, page.height * 0.75]);
    }

    const { width: pdfW, height: pdfH } = outPage.getSize();
    const sx = pdfW / Math.max(1, page.width);
    const sy = pdfH / Math.max(1, page.height);

    const [strokes, shapes, images, textBlocks, annotations] =
      await Promise.all([
        db.strokes.where('pageId').equals(page.id).sortBy('zIndex'),
        db.shapes.where('pageId').equals(page.id).sortBy('zIndex'),
        db.images.where('pageId').equals(page.id).sortBy('zIndex'),
        db.textBlocks.where('pageId').equals(page.id).sortBy('zIndex'),
        db.pdfAnnotations.where('pageId').equals(page.id).toArray(),
      ]);

    // 1. PDF Highlight / Underline / Strikethrough vector annotations
    for (const ann of annotations) {
      const c = hexToRgb(ann.color);
      const x = ann.x * sx;
      const w = ann.width * sx;
      const topY = pdfH - ann.y * sy;
      const h = ann.height * sy;

      if (ann.kind === 'highlight') {
        outPage.drawRectangle({
          x,
          y: topY - h,
          width: w,
          height: h,
          color: rgb(c.r, c.g, c.b),
          opacity: Math.max(0.1, Math.min(0.85, ann.opacity)),
        });
      } else if (ann.kind === 'underline') {
        outPage.drawLine({
          start: { x, y: topY - h },
          end: { x: x + w, y: topY - h },
          thickness: Math.max(1.5, 2.5 * sy),
          color: rgb(c.r, c.g, c.b),
          opacity: ann.opacity,
        });
      } else if (ann.kind === 'strikethrough') {
        outPage.drawLine({
          start: { x, y: topY - h / 2 },
          end: { x: x + w, y: topY - h / 2 },
          thickness: Math.max(1.5, 2.5 * sy),
          color: rgb(c.r, c.g, c.b),
          opacity: ann.opacity,
        });
      }
    }

    // 2. Shapes
    for (const shape of shapes) {
      const strokeRgb = hexToRgb(shape.strokeColor);
      outPage.drawRectangle({
        x: shape.x * sx,
        y: pdfH - (shape.y + shape.height) * sy,
        width: shape.width * sx,
        height: shape.height * sy,
        borderColor: rgb(strokeRgb.r, strokeRgb.g, strokeRgb.b),
        borderWidth: Math.max(0.5, shape.strokeWidth * sx),
        opacity: shape.opacity,
      });
    }

    // 3. Embedded Images & Placed Signatures
    for (const img of images) {
      try {
        const res = await fetch(img.src);
        const bytes = new Uint8Array(await res.arrayBuffer());
        const embedded =
          img.mimeType === 'image/jpeg' || img.src.startsWith('data:image/jpeg')
            ? await outDoc.embedJpg(bytes)
            : await outDoc.embedPng(bytes);
        outPage.drawImage(embedded, {
          x: img.x * sx,
          y: pdfH - (img.y + img.height) * sy,
          width: img.width * sx,
          height: img.height * sy,
          opacity: img.opacity,
          rotate: img.rotation ? degrees(-img.rotation) : undefined,
        });
      } catch {
        // Skip unreadable image gracefully without aborting export
      }
    }

    // 4. Composite Ink Strokes + Text Blocks (incl. Tamil/Handwriting) + Comment Pins
    const overlayPng = await renderInkAndTextOverlayPng(
      page.width,
      page.height,
      strokes,
      textBlocks,
      annotations,
    );
    if (overlayPng) {
      const embeddedOverlay = await outDoc.embedPng(overlayPng);
      outPage.drawImage(embeddedOverlay, {
        x: 0,
        y: 0,
        width: pdfW,
        height: pdfH,
      });
    }
  }

  outDoc.setTitle(notebook.title);
  outDoc.setProducer('AKILAN NOTES PDF Engine');

  onProgress?.({
    stage: 'done',
    current: pages.length,
    total: pages.length,
    message: 'PDF ready for download!',
  });

  return outDoc.save();
}

export function downloadBytesAsFile(bytes: Uint8Array, fileName: string): void {
  const safeBytes = new Uint8Array(bytes);
  const blob = new Blob([safeBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
