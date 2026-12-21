import { db } from '../../lib/db';
import { generateId } from '../../lib/format';
import type {
  BlobAssetRecord,
  BlobCategory,
  CloudStorageAdapter,
  UploadProgress,
  UploadSessionRecord,
} from '../../types/storage';
import { buildObjectKey, getStorageConfig } from './config';

const MAX_SHA256_BYTES = 128 * 1024 * 1024; // Avoid reading huge multi-GB blobs into RAM at once

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Upload aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      cleanup();
      reject(new DOMException('Upload aborted', 'AbortError'));
    };
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

function isRetryableError(err: unknown): boolean {
  if (isAbortError(err)) return false;
  if (!(err instanceof Error)) return true;
  const msg = err.message.toLowerCase();
  if (msg.includes('not configured') || msg.includes('401') || msg.includes('403')) {
    return false;
  }
  return true;
}

async function computeSha256Hex(file: Blob): Promise<string | null> {
  if (
    file.size > MAX_SHA256_BYTES ||
    typeof crypto === 'undefined' ||
    !crypto.subtle
  ) {
    return null;
  }
  try {
    const buffer = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

export interface StartChunkedUploadOptions {
  adapter: CloudStorageAdapter;
  file: File | Blob;
  fileName: string;
  category: BlobCategory;
  notebookId?: string | null;
  pageId?: string | null;
  existingSession?: UploadSessionRecord;
  signal?: AbortSignal;
  onProgress?: (progress: UploadProgress) => void;
  onSessionUpdate?: (session: UploadSessionRecord) => void;
}

export interface ChunkedUploadResult {
  asset: BlobAssetRecord;
  session: UploadSessionRecord;
}

/**
 * Uploads any file (from KB to multi-GB) in resumable chunks with exponential
 * backoff retry, AbortController cancellation, pause/resume persistence in Dexie,
 * and live throughput / ETA reporting.
 */
export async function runChunkedUpload(
  options: StartChunkedUploadOptions,
): Promise<ChunkedUploadResult> {
  const {
    adapter,
    file,
    fileName,
    category,
    notebookId = null,
    pageId = null,
    existingSession,
    signal,
    onProgress,
    onSessionUpdate,
  } = options;

  const cfg = getStorageConfig();
  const chunkSize = existingSession?.chunkSize ?? cfg.chunkSizeBytes;
  const totalBytes = file.size;
  const totalChunks = Math.max(1, Math.ceil(totalBytes / chunkSize));
  const mimeType = file.type || 'application/octet-stream';
  const now = new Date().toISOString();

  const session: UploadSessionRecord = existingSession
    ? {
        ...existingSession,
        status: 'uploading',
        errorMessage: null,
        updatedAt: now,
      }
    : {
        id: generateId(),
        assetId: generateId(),
        notebookId,
        pageId,
        category,
        fileName,
        mimeType,
        totalBytes,
        chunkSize,
        totalChunks,
        uploadedParts: [],
        provider: adapter.id,
        remoteBucket: adapter.bucketName,
        remoteKey: '',
        uploadId: null,
        status: 'uploading',
        errorMessage: null,
        createdAt: now,
        updatedAt: now,
      };

  if (!session.remoteKey) {
    session.remoteKey = buildObjectKey({
      category,
      assetId: session.assetId,
      fileName,
      notebookId,
    });
  }

  const persistSession = async (next: UploadSessionRecord) => {
    next.updatedAt = new Date().toISOString();
    await db.uploadSessions.put(next);
    onSessionUpdate?.({ ...next, uploadedParts: [...next.uploadedParts] });
  };

  await persistSession(session);

  // Track already completed parts when resuming
  const doneParts = new Map(
    session.uploadedParts.map((p) => [p.partNumber, p]),
  );
  let uploadedBytes = session.uploadedParts.reduce(
    (sum, p) => sum + p.byteLength,
    0,
  );
  const startedAtMs = performance.now();
  const startingBytes = uploadedBytes;

  const emitProgress = (partNumber: number, attempt = 1) => {
    const elapsedSec = Math.max(0.1, (performance.now() - startedAtMs) / 1000);
    const deltaBytes = Math.max(0, uploadedBytes - startingBytes);
    const bytesPerSecond = deltaBytes / elapsedSec;
    const remaining = Math.max(0, totalBytes - uploadedBytes);
    const etaSeconds =
      bytesPerSecond > 1024 ? Math.ceil(remaining / bytesPerSecond) : null;
    const percent =
      totalBytes === 0 ? 100 : Math.min(100, (uploadedBytes / totalBytes) * 100);

    onProgress?.({
      sessionId: session.id,
      assetId: session.assetId,
      fileName: session.fileName,
      uploadedBytes,
      totalBytes,
      percent,
      partNumber,
      totalParts: totalChunks,
      bytesPerSecond,
      etaSeconds,
      status: session.status,
      attempt,
    });
  };

  try {
    // Initiate multipart upload if not already started
    if (!session.uploadId) {
      if (totalChunks === 1 && adapter.id !== 'local-indexeddb') {
        emitProgress(1, 1);
        const single = await adapter.putObject({
          key: session.remoteKey,
          body: file,
          contentType: mimeType,
          signal,
          metadata: {
            assetId: session.assetId,
            category,
            fileName,
          },
        });
        uploadedBytes = totalBytes;
        session.uploadedParts = [
          { partNumber: 1, byteLength: totalBytes, etag: 'single' },
        ];
        session.status = 'completed';
        await persistSession(session);
        emitProgress(1, 1);

        const asset: BlobAssetRecord = {
          id: session.assetId,
          notebookId,
          pageId,
          category,
          fileName,
          mimeType,
          byteLength: totalBytes,
          sha256: await computeSha256Hex(file),
          provider: adapter.id,
          remoteBucket: single.bucket,
          remoteKey: single.key,
          remoteUrl: single.remoteUrl,
          localCached: false,
          chunkCount: 1,
          status: 'synced',
          createdAt: session.createdAt,
          updatedAt: new Date().toISOString(),
          syncedAt: new Date().toISOString(),
        };
        await db.blobAssets.put(asset);
        return { asset, session };
      }

      const created = await adapter.createMultipartUpload({
        key: session.remoteKey,
        contentType: mimeType,
        totalBytes,
        metadata: {
          assetId: session.assetId,
          category,
          fileName,
        },
      });
      session.uploadId = created.uploadId;
      session.remoteKey = created.key;
      session.remoteBucket = created.bucket ?? adapter.bucketName;
      await persistSession(session);
    }

    // Upload remaining parts sequentially with exponential backoff retries
    for (let partNumber = 1; partNumber <= totalChunks; partNumber++) {
      if (doneParts.has(partNumber)) continue;

      if (signal?.aborted) {
        throw new DOMException('Upload aborted', 'AbortError');
      }

      const start = (partNumber - 1) * chunkSize;
      const end = Math.min(totalBytes, start + chunkSize);
      const chunk = file.slice(start, end, mimeType);

      let partResult = null;
      let lastError: unknown = null;

      for (let attempt = 1; attempt <= cfg.maxRetries + 1; attempt++) {
        emitProgress(partNumber, attempt);
        try {
          partResult = await adapter.uploadPart({
            key: session.remoteKey,
            uploadId: session.uploadId,
            partNumber,
            chunk,
            contentType: mimeType,
            signal,
          });
          break;
        } catch (err) {
          lastError = err;
          if (!isRetryableError(err) || attempt > cfg.maxRetries) {
            throw err;
          }
          // Exponential backoff with small jitter
          const delayMs = Math.min(
            12_000,
            600 * 2 ** (attempt - 1) + Math.round(Math.random() * 250),
          );
          await sleep(delayMs, signal);
        }
      }

      if (!partResult) {
        throw lastError instanceof Error
          ? lastError
          : new Error(`Failed uploading part ${partNumber}.`);
      }

      doneParts.set(partNumber, partResult);
      session.uploadedParts = Array.from(doneParts.values()).sort(
        (a, b) => a.partNumber - b.partNumber,
      );
      uploadedBytes = session.uploadedParts.reduce(
        (sum, p) => sum + p.byteLength,
        0,
      );
      await persistSession(session);
      emitProgress(partNumber, 1);
    }

    const completed = await adapter.completeMultipartUpload({
      key: session.remoteKey,
      uploadId: session.uploadId,
      parts: session.uploadedParts,
      contentType: mimeType,
    });

    session.status = 'completed';
    session.errorMessage = null;
    await persistSession(session);
    emitProgress(totalChunks, 1);

    const isLocal = adapter.id === 'local-indexeddb';
    const finishedAt = new Date().toISOString();
    const asset: BlobAssetRecord = {
      id: session.assetId,
      notebookId,
      pageId,
      category,
      fileName,
      mimeType,
      byteLength: totalBytes,
      sha256: await computeSha256Hex(file),
      provider: adapter.id,
      remoteBucket: completed.bucket,
      remoteKey: completed.key,
      remoteUrl: completed.remoteUrl,
      localCached: isLocal,
      chunkCount: totalChunks,
      status: isLocal ? 'local-only' : 'synced',
      createdAt: session.createdAt,
      updatedAt: finishedAt,
      syncedAt: isLocal ? null : finishedAt,
    };
    await db.blobAssets.put(asset);
    return { asset, session };
  } catch (err) {
    if (isAbortError(err)) {
      // Preserve session state so caller decides whether to pause or abort
      session.status = 'paused';
      session.errorMessage = 'Upload paused or cancelled.';
      await persistSession(session);
      emitProgress(session.uploadedParts.length, 1);
      throw err;
    }

    session.status = 'failed';
    session.errorMessage =
      err instanceof Error ? err.message : 'Upload failed unexpectedly.';
    await persistSession(session);
    emitProgress(session.uploadedParts.length, 1);
    throw err;
  }
}

export async function abortUploadSession(
  adapter: CloudStorageAdapter,
  session: UploadSessionRecord,
): Promise<void> {
  if (session.uploadId && session.status !== 'completed') {
    await adapter
      .abortMultipartUpload({
        key: session.remoteKey,
        uploadId: session.uploadId,
      })
      .catch(() => undefined);
  }
  await db.uploadSessions.update(session.id, {
    status: 'cancelled',
    errorMessage: 'Cancelled by user.',
    updatedAt: new Date().toISOString(),
  });
}
