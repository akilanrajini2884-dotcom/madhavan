import { isSupabaseConfigured, supabase } from '../../lib/supabase';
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
import { getStorageConfig } from './config';

interface SupabaseMultipartManifest {
  key: string;
  contentType: string;
  parts: Array<{ partNumber: number; partKey: string; byteLength: number }>;
  createdAt: string;
}

/**
 * Supabase Storage adapter supporting single uploads and chunked object-part
 * uploads stored under a `.parts/` prefix with a manifest JSON for resumable
 * downloads and large attachments.
 */
export class SupabaseStorageAdapter implements CloudStorageAdapter {
  readonly id = 'supabase-storage' as const;
  readonly label = 'Supabase Storage';

  get bucketName(): string {
    return getStorageConfig().supabaseBucket;
  }

  isConfigured(): boolean {
    return isSupabaseConfigured && supabase !== null && Boolean(this.bucketName);
  }

  private requireClient() {
    if (!supabase || !this.isConfigured()) {
      throw new Error(
        'Supabase Storage is not configured. Set VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, and create the bucket.',
      );
    }
    return supabase;
  }

  private partKey(key: string, partNumber: number): string {
    return `${key}.parts/${String(partNumber).padStart(5, '0')}`;
  }

  private manifestKey(key: string): string {
    return `${key}.manifest.json`;
  }

  async putObject(params: PutObjectParams): Promise<CompleteObjectResult> {
    const client = this.requireClient();
    const { error } = await client.storage
      .from(this.bucketName)
      .upload(params.key, params.body, {
        contentType: params.contentType,
        upsert: true,
      });

    if (error) {
      throw new Error(`Supabase upload failed: ${error.message}`);
    }

    const remoteUrl = await this.getObjectUrl(params.key).catch(() => null);
    return {
      key: params.key,
      bucket: this.bucketName,
      remoteUrl,
    };
  }

  async createMultipartUpload(
    params: MultipartCreateParams,
  ): Promise<MultipartCreateResult> {
    this.requireClient();
    return {
      uploadId: `sb-mp:${Date.now().toString(36)}`,
      key: params.key,
      bucket: this.bucketName,
    };
  }

  async uploadPart(params: UploadPartParams): Promise<UploadPartResult> {
    if (params.signal?.aborted) {
      throw new DOMException('Upload aborted', 'AbortError');
    }
    const client = this.requireClient();
    const pKey = this.partKey(params.key, params.partNumber);
    const { error } = await client.storage
      .from(this.bucketName)
      .upload(pKey, params.chunk, {
        contentType: 'application/octet-stream',
        upsert: true,
      });

    if (error) {
      throw new Error(
        `Supabase part ${params.partNumber} upload failed: ${error.message}`,
      );
    }

    return {
      partNumber: params.partNumber,
      etag: `sb-${params.partNumber}-${params.chunk.size}`,
      byteLength: params.chunk.size,
    };
  }

  async completeMultipartUpload(
    params: CompleteMultipartParams,
  ): Promise<CompleteObjectResult> {
    const client = this.requireClient();
    const manifest: SupabaseMultipartManifest = {
      key: params.key,
      contentType: params.contentType,
      parts: [...params.parts]
        .sort((a, b) => a.partNumber - b.partNumber)
        .map((p) => ({
          partNumber: p.partNumber,
          partKey: this.partKey(params.key, p.partNumber),
          byteLength: p.byteLength,
        })),
      createdAt: new Date().toISOString(),
    };

    const blob = new Blob([JSON.stringify(manifest)], {
      type: 'application/json',
    });
    const { error } = await client.storage
      .from(this.bucketName)
      .upload(this.manifestKey(params.key), blob, {
        contentType: 'application/json',
        upsert: true,
      });

    if (error) {
      throw new Error(
        `Supabase multipart finalize failed: ${error.message}`,
      );
    }

    const remoteUrl = await this.getObjectUrl(
      this.manifestKey(params.key),
    ).catch(() => null);

    return {
      key: params.key,
      bucket: this.bucketName,
      remoteUrl,
    };
  }

  async abortMultipartUpload(params: {
    key: string;
    uploadId: string;
  }): Promise<void> {
    const client = this.requireClient();
    const folder = `${params.key}.parts`;
    const { data } = await client.storage.from(this.bucketName).list(folder);
    if (data && data.length > 0) {
      const paths = data.map((f) => `${folder}/${f.name}`);
      await client.storage.from(this.bucketName).remove(paths);
    }
    await client.storage
      .from(this.bucketName)
      .remove([this.manifestKey(params.key)]);
  }

  async getObjectUrl(key: string, expiresInSec = 3600): Promise<string | null> {
    const client = this.requireClient();
    const { data, error } = await client.storage
      .from(this.bucketName)
      .createSignedUrl(key, expiresInSec);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  }

  async getObjectBlob(key: string): Promise<Blob> {
    const client = this.requireClient();
    const direct = await client.storage.from(this.bucketName).download(key);
    if (!direct.error && direct.data) {
      return direct.data;
    }

    // Check if stored as chunked multipart manifest
    const manifestRes = await client.storage
      .from(this.bucketName)
      .download(this.manifestKey(key));
    if (manifestRes.error || !manifestRes.data) {
      throw new Error(
        direct.error?.message ?? `Object "${key}" not found in Supabase Storage.`,
      );
    }

    const manifest = JSON.parse(
      await manifestRes.data.text(),
    ) as SupabaseMultipartManifest;
    const blobs: Blob[] = [];
    for (const part of manifest.parts) {
      const res = await client.storage
        .from(this.bucketName)
        .download(part.partKey);
      if (res.error || !res.data) {
        throw new Error(
          `Missing chunk ${part.partNumber} for "${key}".`,
        );
      }
      blobs.push(res.data);
    }
    return new Blob(blobs, { type: manifest.contentType });
  }

  async deleteObject(key: string): Promise<void> {
    const client = this.requireClient();
    await client.storage.from(this.bucketName).remove([key]);
    await this.abortMultipartUpload({ key, uploadId: '' }).catch(() => undefined);
  }

  async getUsage(): Promise<StorageUsageResult> {
    const cfg = getStorageConfig();
    if (!this.isConfigured() || !supabase) {
      return {
        provider: this.id,
        usedBytes: 0,
        quotaBytes: cfg.quotaBytes,
        objectCount: 0,
        measuredAt: new Date().toISOString(),
        source: 'unknown',
        note: 'Supabase Storage not configured.',
      };
    }

    try {
      const { data, error } = await supabase.storage
        .from(this.bucketName)
        .list('akilan-notes', { limit: 1000 });
      if (error) {
        return {
          provider: this.id,
          usedBytes: 0,
          quotaBytes: cfg.quotaBytes,
          objectCount: null,
          measuredAt: new Date().toISOString(),
          source: 'unknown',
          note: `Bucket list unavailable: ${error.message}`,
        };
      }
      let bytes = 0;
      for (const item of data ?? []) {
        const size = (item.metadata as { size?: number } | null)?.size;
        if (typeof size === 'number' && Number.isFinite(size)) {
          bytes += size;
        }
      }
      return {
        provider: this.id,
        usedBytes: bytes,
        quotaBytes: cfg.quotaBytes,
        objectCount: data?.length ?? 0,
        measuredAt: new Date().toISOString(),
        source: 'bucket-list',
      };
    } catch {
      return {
        provider: this.id,
        usedBytes: 0,
        quotaBytes: cfg.quotaBytes,
        objectCount: null,
        measuredAt: new Date().toISOString(),
        source: 'unknown',
        note: 'Offline — using last known quota.',
      };
    }
  }
}
