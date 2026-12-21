import { db } from '../lib/db';
import { getFontCssFamily } from '../lib/fonts';
import {
  getFreehandOutline,
  getSvgPathFromStroke,
  isPenHighlighter,
} from '../lib/inkEngine';
import { loadPdfDocument } from './pdfService';
import type {
  ConvertedTextBlock,
  ImageObject,
  ShapeObject,
  Stroke,
} from '../types/canvas';
import type { Notebook, Page, PaperTemplate } from '../types/notebook';
import type { PdfAnnotation } from '../types/pdf';

export type ExportImageFormat = 'png' | 'jpg' | 'webp';

export interface ImageExportOptions {
  format: ExportImageFormat;
  quality: number; // 0.3 to 1.0 (for jpg / webp)
  transparentBg: boolean; // png / webp only
  includeMarkup: boolean; // true = flattened src with markup, false = clean baseSrc
  includePaperBg?: boolean; // for full page/notebook export
}

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

export const MAX_IMAGE_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

export function validateImageFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  const extAllowed = /\.(png|jpe?g|webp|gif|svg)$/i.test(lower);
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type) && !extAllowed) {
    return `“${file.name}” is not a supported image type (PNG, JPG, WEBP, GIF, SVG).`;
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    return `“${file.name}” exceeds the 15 MB size limit (${(file.size / 1024 / 1024).toFixed(1)} MB).`;
  }
  return null;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error(`Could not read “${file.name}”.`));
    };
    reader.onerror = () => reject(new Error(`Could not read “${file.name}”.`));
    reader.readAsDataURL(file);
  });
}

export function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image data.'));
    img.src = src;
  });
}

function getMimeForFormat(format: ExportImageFormat): string {
  if (format === 'jpg') return 'image/jpeg';
  if (format === 'webp') return 'image/webp';
  return 'image/png';
}

function canvasToBytes(
  canvas: HTMLCanvasElement,
  format: ExportImageFormat,
  quality: number,
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const mime = getMimeForFormat(format);
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Image encoding failed in this browser.'));
          return;
        }
        resolve(new Uint8Array(await blob.arrayBuffer()));
      },
      mime,
      format === 'png' ? undefined : Math.max(0.3, Math.min(1, quality)),
    );
  });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export function downloadImageBytes(
  bytes: Uint8Array,
  filename: string,
  format: ExportImageFormat,
): void {
  const safe = new Uint8Array(bytes);
  downloadBlob(new Blob([safe], { type: getMimeForFormat(format) }), filename);
}

// ---- Minimal zero-dependency CRC-32 + Stored ZIP archive builder ----
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

/**
 * Packages multiple files into a standard uncompressed .zip archive in-browser
 * without external dependencies.
 */
export function buildZipArchive(entries: ZipEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.data;
    const checksum = crc32(data);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0, true); // flags
    lv.setUint16(8, 0, true); // method: store (0)
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0, true); // mod date
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true); // compressed size
    lv.setUint32(22, data.length, true); // uncompressed size
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // extra length
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, data);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // signature
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0, true); // flags
    cv.setUint16(10, 0, true); // method: store
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // extra len
    cv.setUint16(32, 0, true); // comment len
    cv.setUint16(34, 0, true); // disk start
    cv.setUint16(36, 0, true); // int attrs
    cv.setUint32(38, 0, true); // ext attrs
    cv.setUint32(42, offset, true); // local header offset
    centralHeader.set(nameBytes, 46);

    centralChunks.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralSize = centralChunks.reduce((sum, c) => sum + c.length, 0);
  const endRecord = new Uint8Array(22);
  const ev = new DataView(endRecord.buffer);
  ev.setUint32(0, 0x06054b50, true); // EOCD signature
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + endRecord.length;
  const result = new Uint8Array(totalSize);
  let pos = 0;
  for (const chunk of localChunks) {
    result.set(chunk, pos);
    pos += chunk.length;
  }
  for (const chunk of centralChunks) {
    result.set(chunk, pos);
    pos += chunk.length;
  }
  result.set(endRecord, pos);
  return result;
}

export function sanitizeFileName(raw: string): string {
  return (
    raw
      .replace(/[<>:"/\\|?*]+/g, '-')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 64) || 'akilan-notes-export'
  );
}

/**
 * Exports a single ImageObject (clean original OR flattened with Apple Notes markup)
 * to PNG / JPG / WEBP bytes.
 */
export async function encodeImageObject(
  image: ImageObject,
  options: ImageExportOptions,
): Promise<Uint8Array> {
  const sourceUrl = options.includeMarkup
    ? image.src
    : (image.baseSrc ?? image.src);
  const htmlImg = await loadHtmlImage(sourceUrl);

  const w = Math.max(1, htmlImg.naturalWidth || Math.round(image.width));
  const h = Math.max(1, htmlImg.naturalHeight || Math.round(image.height));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize canvas for image export.');

  const needsOpaqueBg =
    options.format === 'jpg' || !options.transparentBg;
  if (needsOpaqueBg) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(image.flipX ? -1 : 1, image.flipY ? -1 : 1);
  ctx.globalAlpha = Math.max(0.05, Math.min(1, image.opacity));
  ctx.drawImage(htmlImg, -w / 2, -h / 2, w, h);
  ctx.restore();

  if ((image.borderWidth ?? 0) > 0 && options.includeMarkup) {
    const bw = image.borderWidth ?? 0;
    ctx.strokeStyle = image.borderColor ?? '#0f172a';
    ctx.lineWidth = bw * 2;
    ctx.strokeRect(0, 0, w, h);
  }

  return canvasToBytes(canvas, options.format, options.quality);
}

function drawPaperTemplate(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  template: PaperTemplate,
) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#e2e8f0';
  ctx.fillStyle = '#cbd5e1';
  ctx.lineWidth = 1;

  if (template === 'ruled') {
    for (let y = 16; y < height; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (template === 'grid') {
    for (let x = 0; x < width; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (template === 'dotted') {
    for (let y = 14; y < height; y += 14) {
      for (let x = 14; x < width; x += 14) {
        ctx.beginPath();
        ctx.arc(x, y, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (template === 'cornell') {
    ctx.strokeStyle = 'rgba(225, 29, 72, 0.35)';
    ctx.beginPath();
    ctx.moveTo(width * 0.22, 0);
    ctx.lineTo(width * 0.22, height);
    ctx.stroke();
    ctx.strokeStyle = '#e2e8f0';
    for (let y = 16; y < height; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (template === 'weekly-planner' || template === 'monthly-planner' || template === 'daily-planner') {
    for (let x = 0; x < width; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }
}

/**
 * Renders a complete INKFLOW page (paper template or PDF page + annotations +
 * images/markup + shapes + ink strokes + rich text/Tamil) to PNG / JPG / WEBP bytes.
 */
export async function renderPageToImageBytes(
  page: Page,
  options: ImageExportOptions,
): Promise<Uint8Array> {
  const scale = 2;
  const w = page.width;
  const h = page.height;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize canvas for page export.');

  ctx.scale(scale, scale);

  const allowTransparency =
    options.transparentBg && options.format !== 'jpg';

  // 1. Background (PDF page or Paper Template or transparent)
  if (page.pdfSourceId && page.pdfPageNumber) {
    const source = await db.pdfSources.get(page.pdfSourceId);
    if (source) {
      const pdfDoc = await loadPdfDocument(source.data);
      const pdfPage = await pdfDoc.getPage(page.pdfPageNumber);
      const baseVp = pdfPage.getViewport({ scale: 1 });
      const vp = pdfPage.getViewport({
        scale: (w / Math.max(1, baseVp.width)) * scale,
      });
      const pdfCanvas = document.createElement('canvas');
      pdfCanvas.width = Math.round(vp.width);
      pdfCanvas.height = Math.round(vp.height);
      const pdfCtx = pdfCanvas.getContext('2d');
      if (pdfCtx) {
        await pdfPage.render({
          canvas: pdfCanvas,
          canvasContext: pdfCtx,
          viewport: vp,
        }).promise;
        ctx.drawImage(pdfCanvas, 0, 0, w, h);
      }
      await pdfDoc.cleanup();
    } else if (!allowTransparency) {
      drawPaperTemplate(ctx, w, h, page.template);
    }
  } else if (!allowTransparency && (options.includePaperBg ?? true)) {
    drawPaperTemplate(ctx, w, h, page.template);
  } else if (!allowTransparency) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }

  const [strokes, shapes, images, textBlocks, pdfAnnotations]: [
    Stroke[],
    ShapeObject[],
    ImageObject[],
    ConvertedTextBlock[],
    PdfAnnotation[],
  ] = await Promise.all([
    db.strokes.where('pageId').equals(page.id).sortBy('zIndex'),
    db.shapes.where('pageId').equals(page.id).sortBy('zIndex'),
    db.images.where('pageId').equals(page.id).sortBy('zIndex'),
    db.textBlocks.where('pageId').equals(page.id).sortBy('zIndex'),
    db.pdfAnnotations.where('pageId').equals(page.id).toArray(),
  ]);

  // 2. Images (respecting includeMarkup toggle)
  for (const imgObj of images) {
    try {
      const url = options.includeMarkup
        ? imgObj.src
        : (imgObj.baseSrc ?? imgObj.src);
      const el = await loadHtmlImage(url);
      ctx.save();
      ctx.translate(imgObj.x + imgObj.width / 2, imgObj.y + imgObj.height / 2);
      ctx.rotate(((imgObj.rotation || 0) * Math.PI) / 180);
      ctx.scale(imgObj.flipX ? -1 : 1, imgObj.flipY ? -1 : 1);
      ctx.globalAlpha = Math.max(0.05, Math.min(1, imgObj.opacity));
      ctx.drawImage(
        el,
        -imgObj.width / 2,
        -imgObj.height / 2,
        imgObj.width,
        imgObj.height,
      );
      if ((imgObj.borderWidth ?? 0) > 0) {
        ctx.strokeStyle = imgObj.borderColor ?? '#0f172a';
        ctx.lineWidth = imgObj.borderWidth ?? 0;
        ctx.strokeRect(
          -imgObj.width / 2,
          -imgObj.height / 2,
          imgObj.width,
          imgObj.height,
        );
      }
      ctx.restore();
    } catch {
      // Skip unreadable image gracefully
    }
  }

  // 3. PDF vector annotations
  for (const ann of pdfAnnotations) {
    ctx.save();
    ctx.globalAlpha = ann.opacity;
    if (ann.kind === 'highlight') {
      ctx.fillStyle = ann.color;
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillRect(ann.x, ann.y, ann.width, ann.height);
    } else if (ann.kind === 'underline') {
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(ann.x, ann.y + ann.height);
      ctx.lineTo(ann.x + ann.width, ann.y + ann.height);
      ctx.stroke();
    } else if (ann.kind === 'strikethrough') {
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(ann.x, ann.y + ann.height / 2);
      ctx.lineTo(ann.x + ann.width, ann.y + ann.height / 2);
      ctx.stroke();
    } else if (ann.kind === 'comment') {
      ctx.fillStyle = ann.color || '#f59e0b';
      ctx.beginPath();
      ctx.arc(ann.x + 12, ann.y + 12, 11, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 4. Shapes
  for (const shape of shapes) {
    ctx.save();
    ctx.globalAlpha = shape.opacity;
    ctx.strokeStyle = shape.strokeColor;
    ctx.lineWidth = shape.strokeWidth;
    ctx.fillStyle = shape.fillColor;
    ctx.fillRect(shape.x, shape.y, shape.width, shape.height);
    ctx.strokeRect(shape.x, shape.y, shape.width, shape.height);
    ctx.restore();
  }

  // 5. Ink Strokes (highlighters beneath opaque ink)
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
  const ordered = [
    ...visibleStrokes.filter((s) => isPenHighlighter(s.pen.style)),
    ...visibleStrokes.filter((s) => !isPenHighlighter(s.pen.style)),
  ];
  for (const stroke of ordered) {
    const outline = getFreehandOutline(stroke.points, stroke.pen);
    const pathStr = getSvgPathFromStroke(outline);
    if (!pathStr) continue;
    ctx.save();
    ctx.fillStyle = stroke.pen.color;
    ctx.globalAlpha = Math.max(0.05, Math.min(1, stroke.pen.opacity));
    if (isPenHighlighter(stroke.pen.style) && !allowTransparency) {
      ctx.globalCompositeOperation = 'multiply';
    }
    ctx.fill(new Path2D(pathStr));
    ctx.restore();
  }

  // 6. Text blocks (including Tamil & 5 handwriting fonts)
  for (const block of textBlocks) {
    if ((block.displayMode ?? 'converted') === 'original') continue;
    const text = (block.text || '').trim();
    if (!text) continue;
    ctx.save();
    if (block.backgroundColor && block.backgroundColor !== 'transparent') {
      ctx.fillStyle = block.backgroundColor;
      ctx.fillRect(block.x, block.y, block.width, block.height);
    }
    ctx.font = `${block.fontWeight ?? 400} ${block.fontSize}px ${getFontCssFamily(block.fontFamily)}`;
    ctx.fillStyle = block.color || '#0f172a';
    ctx.textBaseline = 'top';
    ctx.textAlign = block.align;
    const lineHeight = block.fontSize * (block.lineHeight || 1.35);
    const maxW = Math.max(40, block.width - 16);
    const anchorX =
      block.align === 'center'
        ? block.x + block.width / 2
        : block.align === 'right'
          ? block.x + block.width - 8
          : block.x + 8;
    let y = block.y + 8;
    for (const rawLine of text.split('\n')) {
      let current = '';
      for (const word of rawLine.split(/\s+/)) {
        const test = current ? `${current} ${word}` : word;
        if (ctx.measureText(test).width > maxW && current) {
          ctx.fillText(current, anchorX, y);
          y += lineHeight;
          current = word;
        } else {
          current = test;
        }
      }
      ctx.fillText(current, anchorX, y);
      y += lineHeight;
    }
    ctx.restore();
  }

  return canvasToBytes(canvas, options.format, options.quality);
}

export async function exportNotebookAsZip(
  notebook: Notebook,
  pages: Page[],
  options: ImageExportOptions,
  onProgress?: (current: number, total: number) => void,
): Promise<void> {
  const entries: ZipEntry[] = [];
  const baseName = sanitizeFileName(notebook.title);

  for (let i = 0; i < pages.length; i++) {
    onProgress?.(i + 1, pages.length);
    const bytes = await renderPageToImageBytes(pages[i], options);
    entries.push({
      name: `${baseName}-page-${String(i + 1).padStart(2, '0')}.${options.format}`,
      data: bytes,
    });
  }

  const zipBytes = buildZipArchive(entries);
  downloadBlob(
    new Blob([new Uint8Array(zipBytes)], { type: 'application/zip' }),
    `${baseName}-pages.zip`,
  );
}

export async function exportImagesBatch(
  images: ImageObject[],
  options: ImageExportOptions,
  mode: 'separate' | 'zip',
  notebookTitle = 'akilan-notes',
  onProgress?: (current: number, total: number) => void,
): Promise<void> {
  const base = sanitizeFileName(notebookTitle);
  const entries: ZipEntry[] = [];

  for (let i = 0; i < images.length; i++) {
    onProgress?.(i + 1, images.length);
    const img = images[i];
    const bytes = await encodeImageObject(img, options);
    const label = sanitizeFileName(
      (img.alt || `image-${i + 1}`).replace(/\.[^.]+$/, ''),
    );
    const filename = `${label}.${options.format}`;

    if (mode === 'separate') {
      downloadImageBytes(bytes, filename, options.format);
      await new Promise((r) => window.setTimeout(r, 120));
    } else {
      entries.push({ name: `${String(i + 1).padStart(2, '0')}-${filename}`, data: bytes });
    }
  }

  if (mode === 'zip' && entries.length > 0) {
    const zipBytes = buildZipArchive(entries);
    downloadBlob(
      new Blob([new Uint8Array(zipBytes)], { type: 'application/zip' }),
      `${base}-images.zip`,
    );
  }
}
