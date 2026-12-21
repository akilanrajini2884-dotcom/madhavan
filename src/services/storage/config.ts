import { isSupabaseConfigured } from '../../lib/supabase';
import type { StorageConfig, StorageProviderId } from '../../types/storage';

const DEFAULT_QUOTA_GB = 500;
const DEFAULT_CHUNK_MB = 8;
const MIN_S3_CHUNK_MB = 5; // Required minimum part size for S3/R2 multipart uploads
const MAX_CHUNK_MB = 64;
const DEFAULT_SUPABASE_BUCKET = 'akilan-notes';

function isValidHttpUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizeProvider(raw: string): StorageProviderId {
  const lower = raw.trim().toLowerCase();
  if (lower === 'r2' || lower === 'r2-signed-url' || lower === 'cloudflare-r2') {
    return 'r2-signed-url';
  }
  if (lower === 's3' || lower === 's3-signed-url' || lower === 'aws-s3') {
    return 's3-signed-url';
  }
  if (lower === 'supabase' || lower === 'supabase-storage') {
    return 'supabase-storage';
  }
  return 'local-indexeddb';
}

function parsePositiveNumber(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw?.trim());
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getStorageConfig(): StorageConfig {
  const env = import.meta.env;
  const rawProvider = (env.VITE_STORAGE_PROVIDER ?? '').trim();
  const endpointUrl = (env.VITE_STORAGE_ENDPOINT ?? '').trim().replace(/\/+$/, '');
  const bucket = (env.VITE_STORAGE_BUCKET ?? 'akilan-notes-media').trim();
  const supabaseBucket = (
    env.VITE_SUPABASE_STORAGE_BUCKET ?? DEFAULT_SUPABASE_BUCKET
  ).trim();
  const region = (env.VITE_STORAGE_REGION ?? 'auto').trim() || 'auto';
  const publicBaseUrl = (env.VITE_STORAGE_PUBLIC_BASE_URL ?? '')
    .trim()
    .replace(/\/+$/, '');

  const quotaGb = parsePositiveNumber(env.VITE_STORAGE_QUOTA_GB, DEFAULT_QUOTA_GB);
  const chunkMb = Math.max(
    MIN_S3_CHUNK_MB,
    Math.min(
      MAX_CHUNK_MB,
      parsePositiveNumber(env.VITE_STORAGE_CHUNK_SIZE_MB, DEFAULT_CHUNK_MB),
    ),
  );

  let provider: StorageProviderId;
  if (rawProvider) {
    provider = normalizeProvider(rawProvider);
  } else if (isValidHttpUrl(endpointUrl) && bucket) {
    provider = 'r2-signed-url';
  } else if (isSupabaseConfigured) {
    provider = 'supabase-storage';
  } else {
    provider = 'local-indexeddb';
  }

  return {
    provider,
    endpointUrl: isValidHttpUrl(endpointUrl) ? endpointUrl : '',
    bucket,
    supabaseBucket: supabaseBucket || DEFAULT_SUPABASE_BUCKET,
    region,
    publicBaseUrl: isValidHttpUrl(publicBaseUrl) ? publicBaseUrl : '',
    quotaBytes: Math.round(quotaGb * 1024 * 1024 * 1024),
    chunkSizeBytes: Math.round(chunkMb * 1024 * 1024),
    maxRetries: 3,
  };
}

export function getStorageDiagnostics() {
  const cfg = getStorageConfig();
  const isSignedUrlProvider =
    cfg.provider === 'r2-signed-url' || cfg.provider === 's3-signed-url';
  const cloudConfigured = isSignedUrlProvider
    ? Boolean(cfg.endpointUrl && cfg.bucket)
    : cfg.provider === 'supabase-storage'
      ? isSupabaseConfigured
      : false;

  return {
    provider: cfg.provider,
    cloudConfigured,
    endpointConfigured: Boolean(cfg.endpointUrl),
    bucket:
      cfg.provider === 'supabase-storage' ? cfg.supabaseBucket : cfg.bucket,
    region: cfg.region,
    publicBaseUrlConfigured: Boolean(cfg.publicBaseUrl),
    quotaBytes: cfg.quotaBytes,
    chunkSizeBytes: cfg.chunkSizeBytes,
    supabaseReady: isSupabaseConfigured,
  };
}

/**
 * Generates a clean, collision-resistant object key organized by category and date.
 */
export function buildObjectKey(params: {
  category: string;
  assetId: string;
  fileName: string;
  notebookId?: string | null;
}): string {
  const safeName = params.fileName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'blob.bin';
  const scope = params.notebookId ? `nb-${params.notebookId}` : 'library';
  return `akilan-notes/${scope}/${params.category}/${params.assetId}-${safeName}`;
}
