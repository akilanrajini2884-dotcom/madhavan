import type { CloudStorageAdapter, StorageProviderId } from '../../types/storage';
import { getStorageConfig } from './config';
import { LocalIndexedDbAdapter } from './localAdapter';
import { SignedUrlStorageAdapter } from './signedUrlAdapter';
import { SupabaseStorageAdapter } from './supabaseStorageAdapter';

const localAdapter = new LocalIndexedDbAdapter();
const supabaseAdapter = new SupabaseStorageAdapter();
const r2Adapter = new SignedUrlStorageAdapter('r2-signed-url');
const s3Adapter = new SignedUrlStorageAdapter('s3-signed-url');

export function getAdapterById(id: StorageProviderId): CloudStorageAdapter {
  switch (id) {
    case 'supabase-storage':
      return supabaseAdapter;
    case 'r2-signed-url':
      return r2Adapter;
    case 's3-signed-url':
      return s3Adapter;
    case 'local-indexeddb':
    default:
      return localAdapter;
  }
}

/**
 * Returns the configured cloud storage adapter when ready, otherwise safely
 * falls back to the offline-first Local IndexedDB adapter.
 */
export function getActiveStorageAdapter(): CloudStorageAdapter {
  const cfg = getStorageConfig();
  const candidate = getAdapterById(cfg.provider);
  if (candidate.isConfigured()) {
    return candidate;
  }
  return localAdapter;
}

export function getLocalStorageAdapter(): LocalIndexedDbAdapter {
  return localAdapter;
}

export {
  buildObjectKey,
  getStorageConfig,
  getStorageDiagnostics,
} from './config';
export {
  abortUploadSession,
  runChunkedUpload,
  type ChunkedUploadResult,
  type StartChunkedUploadOptions,
} from './multipartUploader';
export {
  checkPersistentStorage,
  checkUploadQuota,
  classifyQuotaLevel,
  getStorageQuotaStatus,
  measureLocalIndexedDbBytes,
  requestPersistentStorage,
  type QuotaCheckResult,
} from './quotaService';
export {
  exportLibraryBackup,
  inspectBackupFile,
  restoreBackup,
  type BackupManifest,
  type ExportBackupOptions,
  type ParsedBackup,
  type RestoreBackupOptions,
  type RestoreBackupSummary,
  type RestoreConflictMode,
} from './backupService';
