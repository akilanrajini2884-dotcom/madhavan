import { db } from '../../lib/db';
import { formatBytes } from '../../lib/format';
import type {
  CloudStorageAdapter,
  QuotaLevel,
  StorageQuotaStatus,
} from '../../types/storage';
import { getStorageConfig, getStorageDiagnostics } from './config';

const DEFAULT_LOCAL_QUOTA_BYTES = 50 * 1024 * 1024;
const WARNING_PERCENT = 75;
const CRITICAL_PERCENT = 90;

export function classifyQuotaLevel(percent: number): QuotaLevel {
  if (percent >= 100) return 'exceeded';
  if (percent >= CRITICAL_PERCENT) return 'critical';
  if (percent >= WARNING_PERCENT) return 'warning';
  return 'ok';
}

export async function checkPersistentStorage(): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.persisted !== 'function'
  ) {
    return false;
  }
  try {
    return await navigator.storage.persisted();
  } catch {
    return false;
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.persist !== 'function'
  ) {
    return false;
  }
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

/**
 * Estimates local IndexedDB byte usage cleanly without JSON-serializing
 * large binary PDFs or chunk Blobs into memory.
 */
export async function measureLocalIndexedDbBytes(): Promise<{
  metadataBytes: number;
  canvasBytes: number;
  blobBytes: number;
  browserQuotaBytes: number;
  browserUsageBytes: number | null;
}> {
  const [pdfSources, blobAssets, chunks] = await Promise.all([
    db.pdfSources.toArray(),
    db.blobAssets.toArray(),
    db.localBlobChunks.toArray(),
  ]);

  let blobBytes = 0;
  for (const pdf of pdfSources) {
    blobBytes += pdf.byteLength || pdf.data.byteLength || 0;
  }
  for (const chunk of chunks) {
    blobBytes += chunk.byteLength || chunk.data.size || 0;
  }
  // If an asset is locally cached without separate chunk records, include declared size
  const chunkedAssetKeys = new Set(chunks.map((c) => c.assetId));
  for (const asset of blobAssets) {
    if (
      asset.localCached &&
      asset.remoteKey &&
      !chunkedAssetKeys.has(asset.remoteKey)
    ) {
      blobBytes += asset.byteLength;
    }
  }

  let browserQuotaBytes = DEFAULT_LOCAL_QUOTA_BYTES;
  let browserUsageBytes: number | null = null;

  if (
    typeof navigator !== 'undefined' &&
    navigator.storage &&
    typeof navigator.storage.estimate === 'function'
  ) {
    try {
      const estimate = await navigator.storage.estimate();
      if (estimate.quota && estimate.quota > 0) {
        browserQuotaBytes = estimate.quota;
      }
      if (typeof estimate.usage === 'number' && estimate.usage >= 0) {
        browserUsageBytes = estimate.usage;
      }
    } catch {
      // Ignore estimation failures
    }
  }

  return {
    metadataBytes: 0,
    canvasBytes: 0,
    blobBytes,
    browserQuotaBytes,
    browserUsageBytes,
  };
}

export async function getStorageQuotaStatus(
  cloudAdapter?: CloudStorageAdapter,
): Promise<StorageQuotaStatus> {
  const cfg = getStorageConfig();
  const diag = getStorageDiagnostics();
  const [localInfo, persistentGranted, cloudUsage] = await Promise.all([
    measureLocalIndexedDbBytes(),
    checkPersistentStorage(),
    cloudAdapter && cloudAdapter.id !== 'local-indexeddb' && cloudAdapter.isConfigured()
      ? cloudAdapter.getUsage()
      : Promise.resolve(null),
  ]);

  const localUsedBytes =
    localInfo.browserUsageBytes !== null
      ? Math.max(localInfo.browserUsageBytes, localInfo.blobBytes)
      : localInfo.blobBytes;
  const localQuotaBytes = Math.max(1, localInfo.browserQuotaBytes);
  const localPercent = Math.min(999, (localUsedBytes / localQuotaBytes) * 100);
  const localLevel = classifyQuotaLevel(localPercent);

  // Track cloud usage: use remote API when available, else sum synced asset metadata
  let cloudUsedBytes = cloudUsage?.usedBytes ?? 0;
  if (!cloudUsage || cloudUsage.source === 'unknown') {
    const syncedAssets = await db.blobAssets
      .where('status')
      .equals('synced')
      .toArray();
    cloudUsedBytes = syncedAssets.reduce((sum, a) => sum + a.byteLength, 0);
  }

  const cloudQuotaBytes = Math.max(1, cloudUsage?.quotaBytes ?? cfg.quotaBytes);
  const cloudPercent = Math.min(999, (cloudUsedBytes / cloudQuotaBytes) * 100);
  const cloudLevel = classifyQuotaLevel(cloudPercent);

  const warnings: string[] = [];

  if (localLevel === 'exceeded') {
    warnings.push(
      `Local IndexedDB storage is full (${formatBytes(localUsedBytes)} / ${formatBytes(localQuotaBytes)}). Export a backup or offload large PDFs/audio to cloud storage.`,
    );
  } else if (localLevel === 'critical') {
    warnings.push(
      `Local IndexedDB storage is at ${localPercent.toFixed(1)}% capacity. Avoid storing huge raw videos or backups locally without cloud offloading.`,
    );
  } else if (localLevel === 'warning') {
    warnings.push(
      `Local IndexedDB storage passed ${WARNING_PERCENT}% (${formatBytes(localUsedBytes)} used). Consider exporting a ZIP archive.`,
    );
  }

  if (diag.cloudConfigured) {
    if (cloudLevel === 'exceeded') {
      warnings.push(
        `Cloud bucket quota exceeded (${formatBytes(cloudUsedBytes)} / ${formatBytes(cloudQuotaBytes)}). Increase bucket limit or archive old notebooks.`,
      );
    } else if (cloudLevel === 'critical') {
      warnings.push(
        `Cloud bucket is at ${cloudPercent.toFixed(1)}% of its ${formatBytes(cloudQuotaBytes)} guardrail.`,
      );
    } else if (cloudLevel === 'warning') {
      warnings.push(
        `Cloud bucket usage reached ${cloudPercent.toFixed(1)}% (${formatBytes(cloudUsedBytes)} / ${formatBytes(cloudQuotaBytes)}).`,
      );
    }
  }

  if (!persistentGranted && localUsedBytes > 20 * 1024 * 1024) {
    warnings.push(
      'Browser persistent storage is not yet granted — enable it in Settings so the OS does not evict offline notes when disk space is low.',
    );
  }

  return {
    localUsedBytes,
    localQuotaBytes,
    localPercent,
    localLevel,
    cloudConfigured: diag.cloudConfigured,
    cloudProvider: diag.provider,
    cloudUsedBytes,
    cloudQuotaBytes,
    cloudPercent,
    cloudLevel,
    cloudSource: cloudUsage?.source ?? 'unknown',
    persistentGranted,
    warnings,
    checkedAt: new Date().toISOString(),
  };
}

export interface QuotaCheckResult {
  allowed: boolean;
  level: QuotaLevel;
  message: string | null;
}

/**
 * Guardrail check executed before large imports, restores, or chunked uploads.
 */
export function checkUploadQuota(
  incomingBytes: number,
  quota: StorageQuotaStatus,
  target: 'local' | 'cloud',
): QuotaCheckResult {
  const used = target === 'local' ? quota.localUsedBytes : quota.cloudUsedBytes;
  const limit = target === 'local' ? quota.localQuotaBytes : quota.cloudQuotaBytes;
  const projected = used + incomingBytes;
  const projectedPercent = (projected / Math.max(1, limit)) * 100;

  if (projectedPercent >= 100) {
    return {
      allowed: false,
      level: 'exceeded',
      message: `Adding ${formatBytes(incomingBytes)} would exceed your ${target === 'local' ? 'local IndexedDB' : 'cloud bucket'} limit (${formatBytes(limit)}). Free space or switch to cloud storage.`,
    };
  }
  if (projectedPercent >= CRITICAL_PERCENT) {
    return {
      allowed: true,
      level: 'critical',
      message: `Heads up: after this upload (${formatBytes(incomingBytes)}), ${target} usage will reach ${projectedPercent.toFixed(1)}%.`,
    };
  }
  if (projectedPercent >= WARNING_PERCENT) {
    return {
      allowed: true,
      level: 'warning',
      message: `After this upload, ${target} usage will be ${projectedPercent.toFixed(1)}%.`,
    };
  }
  return { allowed: true, level: 'ok', message: null };
}
