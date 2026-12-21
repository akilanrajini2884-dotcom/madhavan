export type StorageProviderId =
  | 'local-indexeddb'
  | 'supabase-storage'
  | 's3-signed-url'
  | 'r2-signed-url';

export type BlobCategory =
  | 'pdf'
  | 'image'
  | 'audio'
  | 'export'
  | 'attachment'
  | 'backup';

export type BlobSyncStatus = 'local-only' | 'uploading' | 'synced' | 'error';

export interface BlobAssetRecord {
  id: string;
  notebookId: string | null;
  pageId: string | null;
  category: BlobCategory;
  fileName: string;
  mimeType: string;
  byteLength: number;
  sha256: string | null;
  provider: StorageProviderId;
  remoteBucket: string | null;
  remoteKey: string | null;
  remoteUrl: string | null;
  localCached: boolean;
  chunkCount: number;
  status: BlobSyncStatus;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
  syncedAt: string | null;
}

export interface LocalBlobChunkRecord {
  id: string;
  assetId: string;
  chunkIndex: number;
  byteLength: number;
  data: Blob;
}

export interface UploadedPartInfo {
  partNumber: number;
  etag?: string;
  byteLength: number;
}

export type UploadSessionStatus =
  | 'pending'
  | 'uploading'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface UploadSessionRecord {
  id: string;
  assetId: string;
  notebookId: string | null;
  pageId: string | null;
  category: BlobCategory;
  fileName: string;
  mimeType: string;
  totalBytes: number;
  chunkSize: number;
  totalChunks: number;
  uploadedParts: UploadedPartInfo[];
  provider: StorageProviderId;
  remoteBucket: string | null;
  remoteKey: string;
  uploadId: string | null;
  status: UploadSessionStatus;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UploadProgress {
  sessionId: string;
  assetId: string;
  fileName: string;
  uploadedBytes: number;
  totalBytes: number;
  percent: number;
  partNumber: number;
  totalParts: number;
  bytesPerSecond: number;
  etaSeconds: number | null;
  status: UploadSessionStatus;
  attempt: number;
}

export interface StorageUsageResult {
  provider: StorageProviderId;
  usedBytes: number;
  quotaBytes: number | null;
  objectCount: number | null;
  measuredAt: string;
  source: 'browser-estimate' | 'remote-api' | 'bucket-list' | 'unknown';
  note?: string;
}

export type QuotaLevel = 'ok' | 'warning' | 'critical' | 'exceeded';

export interface StorageQuotaStatus {
  localUsedBytes: number;
  localQuotaBytes: number;
  localPercent: number;
  localLevel: QuotaLevel;
  cloudConfigured: boolean;
  cloudProvider: StorageProviderId;
  cloudUsedBytes: number;
  cloudQuotaBytes: number;
  cloudPercent: number;
  cloudLevel: QuotaLevel;
  cloudSource: StorageUsageResult['source'];
  persistentGranted: boolean;
  warnings: string[];
  checkedAt: string;
}

export interface PutObjectParams {
  key: string;
  body: Blob;
  contentType: string;
  signal?: AbortSignal;
  metadata?: Record<string, string>;
}

export interface MultipartCreateParams {
  key: string;
  contentType: string;
  totalBytes: number;
  metadata?: Record<string, string>;
}

export interface MultipartCreateResult {
  uploadId: string;
  key: string;
  bucket?: string | null;
}

export interface UploadPartParams {
  key: string;
  uploadId: string;
  partNumber: number; // 1-indexed
  chunk: Blob;
  contentType: string;
  signal?: AbortSignal;
}

export interface UploadPartResult {
  partNumber: number;
  etag?: string;
  byteLength: number;
}

export interface CompleteMultipartParams {
  key: string;
  uploadId: string;
  parts: UploadedPartInfo[];
  contentType: string;
}

export interface CompleteObjectResult {
  key: string;
  bucket: string | null;
  remoteUrl: string | null;
}

export interface CloudStorageAdapter {
  readonly id: StorageProviderId;
  readonly label: string;
  readonly bucketName: string | null;
  isConfigured(): boolean;
  putObject(params: PutObjectParams): Promise<CompleteObjectResult>;
  createMultipartUpload(
    params: MultipartCreateParams,
  ): Promise<MultipartCreateResult>;
  uploadPart(params: UploadPartParams): Promise<UploadPartResult>;
  completeMultipartUpload(
    params: CompleteMultipartParams,
  ): Promise<CompleteObjectResult>;
  abortMultipartUpload(params: { key: string; uploadId: string }): Promise<void>;
  getObjectUrl(key: string, expiresInSec?: number): Promise<string | null>;
  getObjectBlob(key: string, signal?: AbortSignal): Promise<Blob>;
  deleteObject(key: string): Promise<void>;
  getUsage(): Promise<StorageUsageResult>;
}

export interface StorageConfig {
  provider: StorageProviderId;
  endpointUrl: string;
  bucket: string;
  supabaseBucket: string;
  region: string;
  publicBaseUrl: string;
  quotaBytes: number;
  chunkSizeBytes: number;
  maxRetries: number;
}
