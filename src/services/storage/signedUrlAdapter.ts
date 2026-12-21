import type {
  CloudStorageAdapter,
  CompleteMultipartParams,
  CompleteObjectResult,
  MultipartCreateParams,
  MultipartCreateResult,
  PutObjectParams,
  StorageProviderId,
  StorageUsageResult,
  UploadPartParams,
  UploadPartResult,
} from '../../types/storage';
import { getStorageConfig } from './config';

/**
 * Signed-URL adapter for S3-compatible object storage (Cloudflare R2, AWS S3,
 * Backblaze B2, MinIO).
 *
 * File bytes flow DIRECTLY between the browser and the bucket via presigned URLs,
 * keeping secret bucket credentials off the client and bypassing Vercel's payload limits.
 *
 * Expected lightweight backend API routes under `VITE_STORAGE_ENDPOINT`:
 *   POST   /sign-put           { key, contentType, metadata }         -> { url, publicUrl? }
 *   POST   /sign-get           { key, expiresInSec }                  -> { url }
 *   POST   /multipart/create   { key, contentType, totalBytes, ... }  -> { uploadId, key, bucket? }
 *   POST   /multipart/sign-part { key, uploadId, partNumber }         -> { url }
 *   POST   /multipart/complete { key, uploadId, parts, contentType }  -> { key, bucket?, publicUrl? }
 *   POST   /multipart/abort    { key, uploadId }                      -> 200 OK
 *   DELETE /object?key=...                                            -> 200 OK
 *   GET    /usage                                                     -> { usedBytes, quotaBytes?, objectCount? }
 */
export class SignedUrlStorageAdapter implements CloudStorageAdapter {
  readonly id: StorageProviderId;
  readonly label: string;

  constructor(providerId: 'r2-signed-url' | 's3-signed-url' = 'r2-signed-url') {
    this.id = providerId;
    this.label =
      providerId === 'r2-signed-url'
        ? 'Cloudflare R2 (Signed URLs)'
        : 'S3-Compatible (Signed URLs)';
  }

  get bucketName(): string | null {
    return getStorageConfig().bucket || null;
  }

  isConfigured(): boolean {
    const cfg = getStorageConfig();
    return Boolean(cfg.endpointUrl && cfg.bucket);
  }

  private endpoint(path: string): string {
    const cfg = getStorageConfig();
    if (!cfg.endpointUrl) {
      throw new Error(
        `Storage endpoint is not set. Configure VITE_STORAGE_ENDPOINT and VITE_STORAGE_BUCKET for ${this.label}.`,
      );
    }
    return `${cfg.endpointUrl}${path.startsWith('/') ? path : `/${path}`}`;
  }

  private async postJson<T>(
    path: string,
    body: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const res = await fetch(this.endpoint(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(
        `Storage API ${path} failed (${res.status})${detail ? `: ${detail.slice(0, 140)}` : ''}`,
      );
    }
    return (await res.json()) as T;
  }

  private resolvePublicUrl(key: string, apiPublicUrl?: string | null): string | null {
    if (apiPublicUrl) return apiPublicUrl;
    const base = getStorageConfig().publicBaseUrl;
    if (!base) return null;
    return `${base}/${key.replace(/^\/+/, '')}`;
  }

  async putObject(params: PutObjectParams): Promise<CompleteObjectResult> {
    const signed = await this.postJson<{ url: string; publicUrl?: string }>(
      '/sign-put',
      {
        bucket: this.bucketName,
        key: params.key,
        contentType: params.contentType,
        metadata: params.metadata,
      },
      params.signal,
    );

    const uploadRes = await fetch(signed.url, {
      method: 'PUT',
      headers: { 'Content-Type': params.contentType },
      body: params.body,
      signal: params.signal,
    });

    if (!uploadRes.ok) {
      throw new Error(
        `Direct bucket PUT failed (${uploadRes.status}). Check bucket CORS rules for PUT.`,
      );
    }

    return {
      key: params.key,
      bucket: this.bucketName,
      remoteUrl: this.resolvePublicUrl(params.key, signed.publicUrl),
    };
  }

  async createMultipartUpload(
    params: MultipartCreateParams,
  ): Promise<MultipartCreateResult> {
    const result = await this.postJson<{
      uploadId: string;
      key?: string;
      bucket?: string;
    }>('/multipart/create', {
      bucket: this.bucketName,
      key: params.key,
      contentType: params.contentType,
      totalBytes: params.totalBytes,
      metadata: params.metadata,
    });
    return {
      uploadId: result.uploadId,
      key: result.key ?? params.key,
      bucket: result.bucket ?? this.bucketName,
    };
  }

  async uploadPart(params: UploadPartParams): Promise<UploadPartResult> {
    const signed = await this.postJson<{ url: string }>(
      '/multipart/sign-part',
      {
        bucket: this.bucketName,
        key: params.key,
        uploadId: params.uploadId,
        partNumber: params.partNumber,
      },
      params.signal,
    );

    const putRes = await fetch(signed.url, {
      method: 'PUT',
      body: params.chunk,
      signal: params.signal,
    });

    if (!putRes.ok) {
      throw new Error(
        `Multipart part ${params.partNumber} failed (${putRes.status}).`,
      );
    }

    const etag = putRes.headers.get('ETag') ?? putRes.headers.get('etag') ?? undefined;
    return {
      partNumber: params.partNumber,
      etag: etag ? etag.replaceAll('"', '') : undefined,
      byteLength: params.chunk.size,
    };
  }

  async completeMultipartUpload(
    params: CompleteMultipartParams,
  ): Promise<CompleteObjectResult> {
    const result = await this.postJson<{
      key?: string;
      bucket?: string;
      publicUrl?: string;
    }>('/multipart/complete', {
      bucket: this.bucketName,
      key: params.key,
      uploadId: params.uploadId,
      contentType: params.contentType,
      parts: [...params.parts]
        .sort((a, b) => a.partNumber - b.partNumber)
        .map((p) => ({
          partNumber: p.partNumber,
          etag: p.etag,
        })),
    });

    const finalKey = result.key ?? params.key;
    return {
      key: finalKey,
      bucket: result.bucket ?? this.bucketName,
      remoteUrl: this.resolvePublicUrl(finalKey, result.publicUrl),
    };
  }

  async abortMultipartUpload(params: {
    key: string;
    uploadId: string;
  }): Promise<void> {
    await this.postJson('/multipart/abort', {
      bucket: this.bucketName,
      key: params.key,
      uploadId: params.uploadId,
    }).catch(() => undefined);
  }

  async getObjectUrl(key: string, expiresInSec = 3600): Promise<string | null> {
    const publicDirect = this.resolvePublicUrl(key);
    if (publicDirect) return publicDirect;
    const result = await this.postJson<{ url?: string }>('/sign-get', {
      bucket: this.bucketName,
      key,
      expiresInSec,
    });
    return result.url ?? null;
  }

  async getObjectBlob(key: string, signal?: AbortSignal): Promise<Blob> {
    const url = await this.getObjectUrl(key);
    if (!url) {
      throw new Error(`Could not resolve download URL for "${key}".`);
    }
    const res = await fetch(url, { signal });
    if (!res.ok) {
      throw new Error(`Failed to download object (${res.status}).`);
    }
    return res.blob();
  }

  async deleteObject(key: string): Promise<void> {
    const url = `${this.endpoint('/object')}?key=${encodeURIComponent(key)}`;
    const res = await fetch(url, { method: 'DELETE' });
    if (!res.ok) {
      throw new Error(`Delete failed (${res.status}).`);
    }
  }

  async getUsage(): Promise<StorageUsageResult> {
    const cfg = getStorageConfig();
    if (!this.isConfigured()) {
      return {
        provider: this.id,
        usedBytes: 0,
        quotaBytes: cfg.quotaBytes,
        objectCount: null,
        measuredAt: new Date().toISOString(),
        source: 'unknown',
        note: 'Configure VITE_STORAGE_ENDPOINT and VITE_STORAGE_BUCKET to report cloud usage.',
      };
    }

    try {
      const res = await fetch(this.endpoint('/usage'), { method: 'GET' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        usedBytes?: number;
        quotaBytes?: number;
        objectCount?: number;
      };
      return {
        provider: this.id,
        usedBytes:
          typeof data.usedBytes === 'number' && Number.isFinite(data.usedBytes)
            ? data.usedBytes
            : 0,
        quotaBytes:
          typeof data.quotaBytes === 'number' && data.quotaBytes > 0
            ? data.quotaBytes
            : cfg.quotaBytes,
        objectCount:
          typeof data.objectCount === 'number' ? data.objectCount : null,
        measuredAt: new Date().toISOString(),
        source: 'remote-api',
      };
    } catch (err) {
      return {
        provider: this.id,
        usedBytes: 0,
        quotaBytes: cfg.quotaBytes,
        objectCount: null,
        measuredAt: new Date().toISOString(),
        source: 'unknown',
        note:
          err instanceof Error
            ? `Could not reach storage usage endpoint: ${err.message}`
            : 'Storage usage endpoint unreachable.',
      };
    }
  }
}
