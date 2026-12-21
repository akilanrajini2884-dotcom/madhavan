import { db } from '../../lib/db';
import { generateId } from '../../lib/format';
import { buildZipArchive, downloadBlob, type ZipEntry } from '../exportService';
import type {
  ConvertedTextBlock,
  ImageObject,
  ShapeObject,
  Stroke,
} from '../../types/canvas';
import type { Folder, Notebook, Page, Tag } from '../../types/notebook';
import type {
  PdfAnnotation,
  PdfSourceRecord,
  SignatureRecord,
} from '../../types/pdf';
import type { BlobAssetRecord } from '../../types/storage';

export const BACKUP_FORMAT_VERSION = 1;

export interface BackupPdfEntryMeta {
  id: string;
  notebookId: string;
  fileName: string;
  byteLength: number;
  pageCount: number;
  zipPath: string;
  createdAt: string;
}

export interface BackupManifest {
  app: 'AKILAN NOTES';
  formatVersion: number;
  exportedAt: string;
  mode: 'zip' | 'json';
  includesBinaryPdfs: boolean;
  includesLocalBlobs: boolean;
  counts: {
    folders: number;
    notebooks: number;
    pages: number;
    tags: number;
    strokes: number;
    shapes: number;
    images: number;
    textBlocks: number;
    pdfSources: number;
    pdfAnnotations: number;
    signatures: number;
    blobAssets: number;
  };
  notebooks: Array<{
    id: string;
    title: string;
    kind: Notebook['kind'];
    pageCount: number;
    updatedAt: string;
    estimatedBytes: number;
  }>;
  pdfEntries: BackupPdfEntryMeta[];
}

export interface BackupLibraryPayload {
  folders: Folder[];
  notebooks: Notebook[];
  pages: Page[];
  tags: Tag[];
  strokes: Stroke[];
  shapes: ShapeObject[];
  images: ImageObject[];
  textBlocks: ConvertedTextBlock[];
  pdfAnnotations: PdfAnnotation[];
  signatures: SignatureRecord[];
  blobAssets: BlobAssetRecord[];
  inlinePdfBase64?: Record<string, string>; // Used only for small JSON exports
}

export interface BackupBundleJson {
  manifest: BackupManifest;
  data: BackupLibraryPayload;
}

export interface ParsedBackup {
  format: 'zip' | 'json';
  manifest: BackupManifest;
  data: BackupLibraryPayload;
  pdfBuffers: Map<string, ArrayBuffer>;
  existingNotebookConflicts: string[]; // notebook IDs already in local DB
}

export type RestoreConflictMode = 'duplicate' | 'overwrite' | 'skip';

export interface RestoreBackupOptions {
  notebookIds: string[];
  conflictMode: RestoreConflictMode;
  includeTagsAndFolders?: boolean;
  includeSignatures?: boolean;
  onProgress?: (message: string, percent: number) => void;
}

export interface RestoreBackupSummary {
  restoredNotebooks: number;
  skippedNotebooks: number;
  restoredPages: number;
  restoredPdfs: number;
  restoredCanvasItems: number;
}

function safeFileSegment(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'item'
  );
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

// ---- Zero-dependency ZIP Reader (supports Method 0 Stored + Method 8 Deflate) ----
async function readZipEntries(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // Locate End of Central Directory (EOCD) signature 0x06054b50 from the end
  let eocdOffset = -1;
  const searchStart = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= searchStart; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid ZIP backup: End of Central Directory not found.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder();
  const entries = new Map<string, Uint8Array>();

  let pos = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (view.getUint32(pos, true) !== 0x02014b50) {
      throw new Error('Invalid ZIP backup: corrupt central directory entry.');
    }
    const method = view.getUint16(pos + 10, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));

    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compressedSize);

    if (method === 0) {
      entries.set(name, new Uint8Array(rawSlice));
    } else if (method === 8) {
      if (typeof DecompressionStream === 'undefined') {
        throw new Error(
          'This browser does not support reading compressed ZIP entries (DecompressionStream missing).',
        );
      }
      const stream = new Blob([new Uint8Array(rawSlice)])
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw'));
      const inflated = new Uint8Array(await new Response(stream).arrayBuffer());
      entries.set(name, inflated);
    } else {
      throw new Error(`Unsupported ZIP compression method (${method}) for "${name}".`);
    }

    pos += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

export interface ExportBackupOptions {
  format: 'zip' | 'json';
  notebookIds?: string[]; // Omit or empty for entire library
  includePdfs?: boolean;
  onProgress?: (message: string, percent: number) => void;
}

async function gatherBackupData(options: ExportBackupOptions): Promise<{
  manifest: BackupManifest;
  payload: BackupLibraryPayload;
  pdfRecords: PdfSourceRecord[];
}> {
  const { format, notebookIds, includePdfs = true, onProgress } = options;
  onProgress?.('Reading library metadata…', 10);

  const [
    allFolders,
    allNotebooks,
    allTags,
    allPages,
    allStrokes,
    allShapes,
    allImages,
    allTextBlocks,
    allPdfSources,
    allPdfAnnotations,
    allSignatures,
    allBlobAssets,
  ] = await Promise.all([
    db.folders.toArray(),
    db.notebooks.toArray(),
    db.tags.toArray(),
    db.pages.toArray(),
    db.strokes.toArray(),
    db.shapes.toArray(),
    db.images.toArray(),
    db.textBlocks.toArray(),
    db.pdfSources.toArray(),
    db.pdfAnnotations.toArray(),
    db.signatures.toArray(),
    db.blobAssets.toArray(),
  ]);

  const filterSet =
    notebookIds && notebookIds.length > 0 ? new Set(notebookIds) : null;
  const notebooks = filterSet
    ? allNotebooks.filter((n) => filterSet.has(n.id))
    : allNotebooks;
  const nbIdSet = new Set(notebooks.map((n) => n.id));
  const pages = allPages.filter((p) => nbIdSet.has(p.notebookId));
  const pageIdSet = new Set(pages.map((p) => p.id));

  const strokes = allStrokes.filter((s) => pageIdSet.has(s.pageId));
  const shapes = allShapes.filter((s) => pageIdSet.has(s.pageId));
  const images = allImages.filter((i) => pageIdSet.has(i.pageId));
  const textBlocks = allTextBlocks.filter((t) => pageIdSet.has(t.pageId));
  const pdfAnnotations = allPdfAnnotations.filter((a) => pageIdSet.has(a.pageId));
  const pdfRecords = includePdfs
    ? allPdfSources.filter((pdf) => nbIdSet.has(pdf.notebookId))
    : [];
  const blobAssets = allBlobAssets.filter(
    (b) => !b.notebookId || nbIdSet.has(b.notebookId),
  );

  // Include ancestor folders referenced by selected notebooks
  const neededFolderIds = new Set<string>();
  const folderMap = new Map(allFolders.map((f) => [f.id, f]));
  for (const nb of notebooks) {
    let cur = nb.folderId;
    while (cur && !neededFolderIds.has(cur)) {
      neededFolderIds.add(cur);
      cur = folderMap.get(cur)?.parentId ?? null;
    }
  }
  const folders = filterSet
    ? allFolders.filter((f) => neededFolderIds.has(f.id))
    : allFolders;

  const pdfEntries: BackupPdfEntryMeta[] = pdfRecords.map((pdf) => ({
    id: pdf.id,
    notebookId: pdf.notebookId,
    fileName: pdf.fileName,
    byteLength: pdf.byteLength || pdf.data.byteLength,
    pageCount: pdf.pageCount,
    zipPath: `pdfs/${pdf.id}-${safeFileSegment(pdf.fileName)}`,
    createdAt: pdf.createdAt,
  }));

  // Per-notebook rough byte size for selective restore UI
  const pdfBytesByNb = new Map<string, number>();
  for (const pdf of pdfRecords) {
    pdfBytesByNb.set(
      pdf.notebookId,
      (pdfBytesByNb.get(pdf.notebookId) ?? 0) +
        (pdf.byteLength || pdf.data.byteLength),
    );
  }
  const pageCountByNb = new Map<string, number>();
  for (const page of pages) {
    pageCountByNb.set(
      page.notebookId,
      (pageCountByNb.get(page.notebookId) ?? 0) + 1,
    );
  }

  const encoder = new TextEncoder();
  const itemBytesByNb = new Map<string, number>();
  const pageToNb = new Map(pages.map((p) => [p.id, p.notebookId]));
  for (const arr of [strokes, shapes, images, textBlocks, pdfAnnotations]) {
    for (const item of arr) {
      const nbId = pageToNb.get(item.pageId);
      if (!nbId) continue;
      itemBytesByNb.set(
        nbId,
        (itemBytesByNb.get(nbId) ?? 0) +
          encoder.encode(JSON.stringify(item)).byteLength,
      );
    }
  }

  const manifest: BackupManifest = {
    app: 'AKILAN NOTES',
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    mode: format,
    includesBinaryPdfs: format === 'zip' && pdfRecords.length > 0,
    includesLocalBlobs: false,
    counts: {
      folders: folders.length,
      notebooks: notebooks.length,
      pages: pages.length,
      tags: allTags.length,
      strokes: strokes.length,
      shapes: shapes.length,
      images: images.length,
      textBlocks: textBlocks.length,
      pdfSources: pdfRecords.length,
      pdfAnnotations: pdfAnnotations.length,
      signatures: allSignatures.length,
      blobAssets: blobAssets.length,
    },
    notebooks: notebooks.map((nb) => ({
      id: nb.id,
      title: nb.title,
      kind: nb.kind,
      pageCount: pageCountByNb.get(nb.id) ?? nb.pageCount,
      updatedAt: nb.updatedAt,
      estimatedBytes:
        (pdfBytesByNb.get(nb.id) ?? 0) + (itemBytesByNb.get(nb.id) ?? 0),
    })),
    pdfEntries,
  };

  const payload: BackupLibraryPayload = {
    folders,
    notebooks,
    pages,
    tags: allTags,
    strokes,
    shapes,
    images,
    textBlocks,
    pdfAnnotations,
    signatures: allSignatures,
    blobAssets,
  };

  return { manifest, payload, pdfRecords };
}

/**
 * Exports either the entire library or selected notebooks as a `.zip` bundle
 * (raw binary PDFs + structured JSON) or a portable `.json` archive.
 */
export async function exportLibraryBackup(
  options: ExportBackupOptions,
): Promise<{ fileName: string; byteLength: number; manifest: BackupManifest }> {
  const { manifest, payload, pdfRecords } = await gatherBackupData(options);
  const stamp = new Date().toISOString().slice(0, 10);
  const scopeLabel =
    options.notebookIds && options.notebookIds.length === 1
      ? safeFileSegment(manifest.notebooks[0]?.title ?? 'notebook')
      : options.notebookIds && options.notebookIds.length > 1
        ? `${options.notebookIds.length}-notebooks`
        : 'full-library';

  if (options.format === 'json') {
    options.onProgress?.('Serializing JSON backup…', 55);
    if (options.includePdfs && pdfRecords.length > 0) {
      const totalPdfBytes = pdfRecords.reduce(
        (sum, p) => sum + (p.byteLength || p.data.byteLength),
        0,
      );
      if (totalPdfBytes > 64 * 1024 * 1024) {
        throw new Error(
          'PDF data exceeds 64 MB — use ZIP Bundle export instead so binary PDFs are archived without base64 bloat.',
        );
      }
      payload.inlinePdfBase64 = {};
      for (const pdf of pdfRecords) {
        payload.inlinePdfBase64[pdf.id] = arrayBufferToBase64(pdf.data);
      }
      manifest.includesBinaryPdfs = true;
    }

    const bundle: BackupBundleJson = { manifest, data: payload };
    const text = JSON.stringify(bundle);
    const blob = new Blob([text], { type: 'application/json' });
    const fileName = `akilan-notes-${scopeLabel}-${stamp}.json`;
    options.onProgress?.('Downloading JSON backup…', 95);
    downloadBlob(blob, fileName);
    options.onProgress?.('Backup exported.', 100);
    return { fileName, byteLength: blob.size, manifest };
  }

  // ZIP Bundle Export (stores raw binary PDFs cleanly without base64 inflation)
  options.onProgress?.('Packaging ZIP archive…', 45);
  const encoder = new TextEncoder();
  const entries: ZipEntry[] = [
    {
      name: 'manifest.json',
      data: encoder.encode(JSON.stringify(manifest, null, 2)),
    },
    {
      name: 'data/library.json',
      data: encoder.encode(JSON.stringify(payload)),
    },
  ];

  manifest.pdfEntries.forEach((meta, idx) => {
    const rec = pdfRecords[idx];
    if (!rec) return;
    entries.push({
      name: meta.zipPath,
      data: new Uint8Array(rec.data),
    });
  });

  options.onProgress?.('Building ZIP bundle…', 78);
  const zipBytes = buildZipArchive(entries);
  const fileName = `akilan-notes-${scopeLabel}-${stamp}.zip`;
  const safeZip = new Uint8Array(zipBytes);
  const blob = new Blob([safeZip], { type: 'application/zip' });
  options.onProgress?.('Downloading ZIP bundle…', 95);
  downloadBlob(blob, fileName);
  options.onProgress?.('Backup exported.', 100);
  return { fileName, byteLength: blob.size, manifest };
}

/**
 * Parses and validates a `.zip` or `.json` backup file for selective restore preview.
 */
export async function inspectBackupFile(file: File): Promise<ParsedBackup> {
  const lower = file.name.toLowerCase();
  const existingNotebooks = await db.notebooks.toArray();
  const existingIds = new Set(existingNotebooks.map((n) => n.id));
  const pdfBuffers = new Map<string, ArrayBuffer>();

  if (lower.endsWith('.zip')) {
    const buffer = await file.arrayBuffer();
    const entries = await readZipEntries(buffer);
    const manifestBytes = entries.get('manifest.json');
    const dataBytes = entries.get('data/library.json');
    if (!manifestBytes || !dataBytes) {
      throw new Error(
        'This ZIP file is not a valid AKILAN NOTES backup (missing manifest.json or data/library.json).',
      );
    }
    const decoder = new TextDecoder();
    const manifest = JSON.parse(decoder.decode(manifestBytes)) as BackupManifest;
    const data = JSON.parse(decoder.decode(dataBytes)) as BackupLibraryPayload;

    for (const meta of manifest.pdfEntries ?? []) {
      const pdfBytes = entries.get(meta.zipPath);
      if (pdfBytes) {
        pdfBuffers.set(meta.id, pdfBytes.buffer.slice(
          pdfBytes.byteOffset,
          pdfBytes.byteOffset + pdfBytes.byteLength,
        ) as ArrayBuffer);
      }
    }

    const conflicts = manifest.notebooks
      .filter((n) => existingIds.has(n.id))
      .map((n) => n.id);

    return {
      format: 'zip',
      manifest,
      data,
      pdfBuffers,
      existingNotebookConflicts: conflicts,
    };
  }

  // JSON Backup
  const rawText = await file.text();
  const parsed = JSON.parse(rawText) as Partial<BackupBundleJson>;
  if (!parsed.manifest || !parsed.data || !Array.isArray(parsed.data.notebooks)) {
    throw new Error(
      'This JSON file is not a valid AKILAN NOTES backup.',
    );
  }

  if (parsed.data.inlinePdfBase64) {
    for (const [pdfId, b64] of Object.entries(parsed.data.inlinePdfBase64)) {
      pdfBuffers.set(pdfId, base64ToArrayBuffer(b64));
    }
  }

  const conflicts = parsed.manifest.notebooks
    .filter((n) => existingIds.has(n.id))
    .map((n) => n.id);

  return {
    format: 'json',
    manifest: parsed.manifest,
    data: parsed.data,
    pdfBuffers,
    existingNotebookConflicts: conflicts,
  };
}

/**
 * Selectively restores chosen notebooks (and related pages, ink, images, text,
 * PDFs, folders, tags, and cloud asset refs) back into Dexie IndexedDB.
 */
export async function restoreBackup(
  parsed: ParsedBackup,
  options: RestoreBackupOptions,
): Promise<RestoreBackupSummary> {
  const {
    notebookIds,
    conflictMode,
    includeTagsAndFolders = true,
    includeSignatures = true,
    onProgress,
  } = options;

  const selectedSet = new Set(notebookIds);
  const existingNbs = await db.notebooks.toArray();
  const existingIdSet = new Set(existingNbs.map((n) => n.id));
  const now = new Date().toISOString();

  const notebooksToRestore: Notebook[] = [];
  const pagesToRestore: Page[] = [];
  const strokesToRestore: Stroke[] = [];
  const shapesToRestore: ShapeObject[] = [];
  const imagesToRestore: ImageObject[] = [];
  const textBlocksToRestore: ConvertedTextBlock[] = [];
  const pdfAnnotationsToRestore: PdfAnnotation[] = [];
  const pdfSourcesToRestore: PdfSourceRecord[] = [];
  const blobAssetsToRestore: BlobAssetRecord[] = [];

  let skippedNotebooks = 0;

  onProgress?.('Preparing selected notebooks…', 20);

  for (const origNb of parsed.data.notebooks) {
    if (!selectedSet.has(origNb.id)) continue;

    const hasConflict = existingIdSet.has(origNb.id);
    if (hasConflict && conflictMode === 'skip') {
      skippedNotebooks += 1;
      continue;
    }

    const remapIds = hasConflict && conflictMode === 'duplicate';
    const nextNbId = remapIds ? generateId() : origNb.id;
    const nbIdMap = new Map<string, string>([[origNb.id, nextNbId]]);
    const pageIdMap = new Map<string, string>();
    const pdfIdMap = new Map<string, string>();

    notebooksToRestore.push({
      ...origNb,
      id: nextNbId,
      title: remapIds ? `${origNb.title} (Restored)` : origNb.title,
      updatedAt: now,
    });

    const origPdfMetas = (parsed.manifest.pdfEntries ?? []).filter(
      (p) => p.notebookId === origNb.id,
    );
    for (const meta of origPdfMetas) {
      const buf = parsed.pdfBuffers.get(meta.id);
      if (!buf) continue;
      const nextPdfId = remapIds ? generateId() : meta.id;
      pdfIdMap.set(meta.id, nextPdfId);
      pdfSourcesToRestore.push({
        id: nextPdfId,
        notebookId: nextNbId,
        fileName: meta.fileName,
        byteLength: buf.byteLength,
        pageCount: meta.pageCount,
        data: buf,
        createdAt: meta.createdAt || now,
      });
    }

    const origPages = parsed.data.pages.filter((p) => p.notebookId === origNb.id);
    for (const origPage of origPages) {
      const nextPageId = remapIds ? generateId() : origPage.id;
      pageIdMap.set(origPage.id, nextPageId);
      pagesToRestore.push({
        ...origPage,
        id: nextPageId,
        notebookId: nextNbId,
        pdfSourceId: origPage.pdfSourceId
          ? (pdfIdMap.get(origPage.pdfSourceId) ?? origPage.pdfSourceId)
          : null,
        updatedAt: now,
      });
    }

    for (const s of parsed.data.strokes) {
      const nextPageId = pageIdMap.get(s.pageId);
      if (!nextPageId) continue;
      strokesToRestore.push({
        ...s,
        id: remapIds ? generateId() : s.id,
        pageId: nextPageId,
      });
    }
    for (const sh of parsed.data.shapes) {
      const nextPageId = pageIdMap.get(sh.pageId);
      if (!nextPageId) continue;
      shapesToRestore.push({
        ...sh,
        id: remapIds ? generateId() : sh.id,
        pageId: nextPageId,
      });
    }
    for (const img of parsed.data.images) {
      const nextPageId = pageIdMap.get(img.pageId);
      if (!nextPageId) continue;
      imagesToRestore.push({
        ...img,
        id: remapIds ? generateId() : img.id,
        pageId: nextPageId,
      });
    }
    for (const tb of parsed.data.textBlocks) {
      const nextPageId = pageIdMap.get(tb.pageId);
      if (!nextPageId) continue;
      textBlocksToRestore.push({
        ...tb,
        id: remapIds ? generateId() : tb.id,
        pageId: nextPageId,
      });
    }
    for (const ann of parsed.data.pdfAnnotations ?? []) {
      const nextPageId = pageIdMap.get(ann.pageId);
      if (!nextPageId) continue;
      pdfAnnotationsToRestore.push({
        ...ann,
        id: remapIds ? generateId() : ann.id,
        pageId: nextPageId,
      });
    }
    for (const asset of parsed.data.blobAssets ?? []) {
      if (!asset.notebookId || !nbIdMap.has(asset.notebookId)) continue;
      blobAssetsToRestore.push({
        ...asset,
        id: remapIds ? generateId() : asset.id,
        notebookId: nextNbId,
        pageId: asset.pageId ? (pageIdMap.get(asset.pageId) ?? null) : null,
      });
    }
  }

  onProgress?.('Writing restored records to IndexedDB…', 65);

  await db.transaction(
    'rw',
    [
      db.folders,
      db.tags,
      db.notebooks,
      db.pages,
      db.strokes,
      db.shapes,
      db.images,
      db.textBlocks,
      db.pdfSources,
      db.pdfAnnotations,
      db.signatures,
      db.blobAssets,
    ],
    async () => {
      if (includeTagsAndFolders) {
        if (parsed.data.tags.length > 0) {
          for (const tag of parsed.data.tags) {
            const existsByName = await db.tags
              .where('name')
              .equals(tag.name)
              .first();
            if (!existsByName) {
              await db.tags.put(tag);
            }
          }
        }
        if (parsed.data.folders.length > 0) {
          await db.folders.bulkPut(parsed.data.folders);
        }
      }

      if (includeSignatures && (parsed.data.signatures?.length ?? 0) > 0) {
        await db.signatures.bulkPut(parsed.data.signatures);
      }

      if (notebooksToRestore.length > 0) {
        await db.notebooks.bulkPut(notebooksToRestore);
      }
      if (pagesToRestore.length > 0) {
        await db.pages.bulkPut(pagesToRestore);
      }
      if (strokesToRestore.length > 0) {
        await db.strokes.bulkPut(strokesToRestore);
      }
      if (shapesToRestore.length > 0) {
        await db.shapes.bulkPut(shapesToRestore);
      }
      if (imagesToRestore.length > 0) {
        await db.images.bulkPut(imagesToRestore);
      }
      if (textBlocksToRestore.length > 0) {
        await db.textBlocks.bulkPut(textBlocksToRestore);
      }
      if (pdfSourcesToRestore.length > 0) {
        await db.pdfSources.bulkPut(pdfSourcesToRestore);
      }
      if (pdfAnnotationsToRestore.length > 0) {
        await db.pdfAnnotations.bulkPut(pdfAnnotationsToRestore);
      }
      if (blobAssetsToRestore.length > 0) {
        await db.blobAssets.bulkPut(blobAssetsToRestore);
      }
    },
  );

  onProgress?.('Restore complete.', 100);

  return {
    restoredNotebooks: notebooksToRestore.length,
    skippedNotebooks,
    restoredPages: pagesToRestore.length,
    restoredPdfs: pdfSourcesToRestore.length,
    restoredCanvasItems:
      strokesToRestore.length +
      shapesToRestore.length +
      imagesToRestore.length +
      textBlocksToRestore.length +
      pdfAnnotationsToRestore.length,
  };
}
