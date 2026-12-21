import { create } from 'zustand';
import { db } from '../lib/db';
import {
  abortUploadSession,
  checkUploadQuota,
  getActiveStorageAdapter,
  getAdapterById,
  getStorageConfig,
  getStorageQuotaStatus,
  requestPersistentStorage,
  runChunkedUpload,
} from '../services/storage';
import type {
  BlobAssetRecord,
  BlobCategory,
  StorageQuotaStatus,
  UploadProgress,
  UploadSessionRecord,
} from '../types/storage';

// Keep AbortControllers outside React/Zustand serializable state
const activeControllers = new Map<string, AbortController>();
// Hold in-memory File reference while tab stays open so Pause -> Resume works instantaneously
const cachedFiles = new Map<string, File>();

const EMPTY_QUOTA: StorageQuotaStatus = {
  localUsedBytes: 0,
  localQuotaBytes: 50 * 1024 * 1024,
  localPercent: 0,
  localLevel: 'ok',
  cloudConfigured: false,
  cloudProvider: 'local-indexeddb',
  cloudUsedBytes: 0,
  cloudQuotaBytes: getStorageConfig().quotaBytes,
  cloudPercent: 0,
  cloudLevel: 'ok',
  cloudSource: 'unknown',
  persistentGranted: false,
  warnings: [],
  checkedAt: new Date(0).toISOString(),
};

interface StorageState {
  assets: BlobAssetRecord[];
  sessions: UploadSessionRecord[];
  progressBySessionId: Record<string, UploadProgress>;
  quota: StorageQuotaStatus;
  isCheckingQuota: boolean;
  hydrate: () => Promise<void>;
  refreshQuota: () => Promise<StorageQuotaStatus>;
  requestPersistence: () => Promise<boolean>;
  startUpload: (params: {
    file: File;
    category: BlobCategory;
    notebookId?: string | null;
    pageId?: string | null;
  }) => Promise<{ ok: boolean; error?: string; warning?: string }>;
  pauseUpload: (sessionId: string) => void;
  resumeUpload: (
    sessionId: string,
    fallbackFile?: File,
  ) => Promise<{ ok: boolean; error?: string }>;
  cancelUpload: (sessionId: string) => Promise<void>;
  removeSession: (sessionId: string) => Promise<void>;
  deleteAsset: (assetId: string) => Promise<void>;
}

export const useStorageStore = create<StorageState>((set, get) => ({
  assets: [],
  sessions: [],
  progressBySessionId: {},
  quota: EMPTY_QUOTA,
  isCheckingQuota: false,

  hydrate: async () => {
    const [assets, sessions] = await Promise.all([
      db.blobAssets.orderBy('updatedAt').reverse().toArray(),
      db.uploadSessions.orderBy('updatedAt').reverse().toArray(),
    ]);
    set({ assets, sessions });
    await get().refreshQuota();
  },

  refreshQuota: async () => {
    set({ isCheckingQuota: true });
    try {
      const adapter = getActiveStorageAdapter();
      const quota = await getStorageQuotaStatus(adapter);
      set({ quota, isCheckingQuota: false });
      return quota;
    } catch {
      set({ isCheckingQuota: false });
      return get().quota;
    }
  },

  requestPersistence: async () => {
    const granted = await requestPersistentStorage();
    await get().refreshQuota();
    return granted;
  },

  startUpload: async ({ file, category, notebookId = null, pageId = null }) => {
    const adapter = getActiveStorageAdapter();
    const target: 'local' | 'cloud' =
      adapter.id === 'local-indexeddb' ? 'local' : 'cloud';
    const quota = await get().refreshQuota();
    const check = checkUploadQuota(file.size, quota, target);
    if (!check.allowed) {
      return { ok: false, error: check.message ?? 'Storage quota exceeded.' };
    }

    const controller = new AbortController();
    let trackedSessionId: string | null = null;

    try {
      const result = await runChunkedUpload({
        adapter,
        file,
        fileName: file.name,
        category,
        notebookId,
        pageId,
        signal: controller.signal,
        onSessionUpdate: (session) => {
          if (!trackedSessionId) {
            trackedSessionId = session.id;
            activeControllers.set(session.id, controller);
            cachedFiles.set(session.id, file);
          }
          set((state) => {
            const exists = state.sessions.some((s) => s.id === session.id);
            const nextSessions = exists
              ? state.sessions.map((s) => (s.id === session.id ? session : s))
              : [session, ...state.sessions];
            return { sessions: nextSessions };
          });
        },
        onProgress: (progress) => {
          set((state) => ({
            progressBySessionId: {
              ...state.progressBySessionId,
              [progress.sessionId]: progress,
            },
          }));
        },
      });

      if (trackedSessionId) {
        activeControllers.delete(trackedSessionId);
        cachedFiles.delete(trackedSessionId);
      }

      set((state) => ({
        assets: [
          result.asset,
          ...state.assets.filter((a) => a.id !== result.asset.id),
        ],
      }));
      await get().refreshQuota();
      return { ok: true, warning: check.message ?? undefined };
    } catch (err) {
      if (trackedSessionId) {
        activeControllers.delete(trackedSessionId);
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, error: 'Upload paused.' };
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Upload failed.',
      };
    }
  },

  pauseUpload: (sessionId) => {
    const controller = activeControllers.get(sessionId);
    if (controller) {
      controller.abort();
      activeControllers.delete(sessionId);
    }
  },

  resumeUpload: async (sessionId, fallbackFile) => {
    const session = get().sessions.find((s) => s.id === sessionId);
    if (!session) return { ok: false, error: 'Upload session not found.' };

    const file = fallbackFile ?? cachedFiles.get(sessionId);
    if (!file) {
      return {
        ok: false,
        error: 'Re-select the original file to resume this upload after reload.',
      };
    }
    if (file.size !== session.totalBytes) {
      return {
        ok: false,
        error: 'Selected file size does not match the paused upload session.',
      };
    }

    const adapter = getAdapterById(session.provider);
    if (!adapter.isConfigured()) {
      return {
        ok: false,
        error: `Storage provider "${adapter.label}" is not configured.`,
      };
    }

    const controller = new AbortController();
    activeControllers.set(sessionId, controller);
    cachedFiles.set(sessionId, file);

    try {
      const result = await runChunkedUpload({
        adapter,
        file,
        fileName: session.fileName,
        category: session.category,
        notebookId: session.notebookId,
        pageId: session.pageId,
        existingSession: session,
        signal: controller.signal,
        onSessionUpdate: (next) => {
          set((state) => ({
            sessions: state.sessions.map((s) => (s.id === next.id ? next : s)),
          }));
        },
        onProgress: (progress) => {
          set((state) => ({
            progressBySessionId: {
              ...state.progressBySessionId,
              [progress.sessionId]: progress,
            },
          }));
        },
      });
      activeControllers.delete(sessionId);
      cachedFiles.delete(sessionId);
      set((state) => ({
        assets: [
          result.asset,
          ...state.assets.filter((a) => a.id !== result.asset.id),
        ],
      }));
      await get().refreshQuota();
      return { ok: true };
    } catch (err) {
      activeControllers.delete(sessionId);
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, error: 'Upload paused.' };
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Resume failed.',
      };
    }
  },

  cancelUpload: async (sessionId) => {
    const controller = activeControllers.get(sessionId);
    if (controller) {
      controller.abort();
      activeControllers.delete(sessionId);
    }
    cachedFiles.delete(sessionId);
    const session = get().sessions.find((s) => s.id === sessionId);
    if (!session) return;

    const adapter = getAdapterById(session.provider);
    await abortUploadSession(adapter, session);
    set((state) => ({
      sessions: state.sessions.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              status: 'cancelled',
              errorMessage: 'Cancelled by user.',
              updatedAt: new Date().toISOString(),
            }
          : s,
      ),
    }));
    await get().refreshQuota();
  },

  removeSession: async (sessionId) => {
    cachedFiles.delete(sessionId);
    activeControllers.delete(sessionId);
    await db.uploadSessions.delete(sessionId);
    set((state) => {
      const nextProgress = { ...state.progressBySessionId };
      delete nextProgress[sessionId];
      return {
        sessions: state.sessions.filter((s) => s.id !== sessionId),
        progressBySessionId: nextProgress,
      };
    });
  },

  deleteAsset: async (assetId) => {
    const asset = get().assets.find((a) => a.id === assetId);
    if (!asset) return;
    const adapter = getAdapterById(asset.provider);
    if (asset.remoteKey && adapter.isConfigured()) {
      await adapter.deleteObject(asset.remoteKey).catch(() => undefined);
    }
    if (asset.remoteKey) {
      await db.localBlobChunks
        .where('assetId')
        .equals(asset.remoteKey)
        .delete();
    }
    await db.blobAssets.delete(assetId);
    set((state) => ({
      assets: state.assets.filter((a) => a.id !== assetId),
    }));
    await get().refreshQuota();
  },
}));
