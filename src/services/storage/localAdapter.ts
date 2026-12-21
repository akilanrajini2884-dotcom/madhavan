import { db } from '../../lib/db';
import type {
  CloudStorageAdapter,
  CompleteMultipartParams,
  CompleteObjectResult,
  MultipartCreateParams,
  MultipartCreateResult,
  PutObjectParams,
  StorageUsageResult,
  UploadPartParams,
  UploadPartResult,
} from '../../types/storage';

const LOCAL_UPLOAD_PREFIX = 'local-mp:';

/**
 * Local-first IndexedDB storage adapter that stores heavy binary blobs as
 * individual chunks in `db.localBlobChunks` so large files remain offline-ready
 * and never exceed single-record memory limits.
 */
export class LocalIndexedDbAdapter implements CloudStorageAdapter {
  readonly id = 'local-indexeddb' as const;
  readonly label = 'Local IndexedDB (Offline)';
  readonly bucketName = 'inkflow-db';

  isConfigured(): boolean {
    return typeof indexedDB !== 'undefined';
  }

  async putObject(params: PutObjectParams): Promise<CompleteObjectResult> {
    const chunkRecordId = `${params.key}#1`;
    await db.localBlobChunks.put({
      id: chunkRecordId,
      assetId: params.key,
      chunkIndex: 1,
      byteLength: params.body.size,
      data: params.body,
    });
    return {
      key: params.key,
      bucket: this.bucketName,
      remoteUrl: null,
    };
  }

  async createMultipartUpload(
    params: MultipartCreateParams,
  ): Promise<MultipartCreateResult> {
    return {
      uploadId: `${LOCAL_UPLOAD_PREFIX}${params.key}`,
      key: params.key,
      bucket: this.bucketName,
    };
  }

  async uploadPart(params: UploadPartParams): Promise<UploadPartResult> {
    if (params.signal?.aborted) {
      throw new DOMException('Upload aborted', 'AbortError');
    }
    await db.localBlobChunks.put({
      id: `${params.key}#${params.partNumber}`,
      assetId: params.key,
      chunkIndex: params.partNumber,
      byteLength: params.chunk.size,
      data: params.chunk,
    });
    return {
      partNumber: params.partNumber,
      etag: `local-part-${params.partNumber}-${params.chunk.size}`,
      byteLength: params.chunk.size,
    };
  }

  async completeMultipartUpload(
    params: CompleteMultipartParams,
  ): Promise<CompleteObjectResult> {
    return {
      key: params.key,
      bucket: this.bucketName,
      remoteUrl: null,
    };
  }

  async abortMultipartUpload(params: {
    key: string;
    uploadId: string;
  }): Promise<void> {
    await db.localBlobChunks.where('assetId').equals(params.key).delete();
  }

  async getObjectUrl(key: string): Promise<string | null> {
    const blob = await this.getObjectBlob(key);
    return URL.createObjectURL(blob);
  }

  async getObjectBlob(key: string): Promise<Blob> {
    const chunks = await db.localBlobChunks
      .where('assetId')
      .equals(key)
      .sortBy('chunkIndex');
    if (chunks.length === 0) {
      throw new Error(`Local blob not found for key "${key}".`);
    }
    return new Blob(
      chunks.map((c) => c.data),
      { type: chunks[0].data.type || 'application/octet-stream' },
    );
  }

  async deleteObject(key: string): Promise<void> {
    await db.localBlobChunks.where('assetId').equals(key).delete();
  }

  async getUsage(): Promise<StorageUsageResult> {
    let usedBytes = 0;
    let quotaBytes: number | null = null;
    let source: StorageUsageResult['source'] = 'unknown';

    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.estimate === 'function'
    ) {
      try {
        const estimate = await navigator.storage.estimate();
        if (typeof estimate.usage === 'number') usedBytes = estimate.usage;
        if (typeof estimate.quota === 'number' && estimate.quota > 0) {
          quotaBytes = estimate.quota;
        }
        source = 'browser-estimate';
      } catch {
        // Fall through to Dexie counts
      }
    }

    const [assetCount, chunkCount] = await Promise.all([
      db.blobAssets.count(),
      db.localBlobChunks.count(),
    ]);

    return {
      provider: this.id,
      usedBytes,
      quotaBytes,
      objectCount: assetCount + chunkCount,
      measuredAt: new Date().toISOString(),
      source,
    };
  }
}
