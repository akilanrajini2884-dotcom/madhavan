import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  CloudUpload,
  Database,
  Download,
  FileArchive,
  FileJson,
  HardDrive,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useToast } from '../ui';
import { formatBytes } from '../../lib/format';
import {
  checkUploadQuota,
  exportLibraryBackup,
  getStorageDiagnostics,
  inspectBackupFile,
  restoreBackup,
  type ParsedBackup,
  type RestoreConflictMode,
} from '../../services/storage';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useStorageStore } from '../../store/useStorageStore';
import type { BlobCategory } from '../../types/storage';

const CATEGORY_OPTIONS: Array<{ id: BlobCategory; label: string }> = [
  { id: 'pdf', label: 'PDF Document' },
  { id: 'audio', label: 'Audio Recording' },
  { id: 'image', label: 'High-Res Image' },
  { id: 'export', label: 'Export Archive' },
  { id: 'attachment', label: 'Attachment' },
];

export function StorageManagerPanel() {
  const { toast } = useToast();
  const notebooks = useLibraryStore((s) => s.notebooks);
  const hydrateLibrary = useLibraryStore((s) => s.hydrate);
  const refreshLibraryStorage = useLibraryStore((s) => s.refreshStorage);

  const {
    assets,
    sessions,
    progressBySessionId,
    quota,
    hydrate: hydrateStorage,
    refreshQuota,
    requestPersistence,
    startUpload,
    pauseUpload,
    resumeUpload,
    cancelUpload,
    removeSession,
    deleteAsset,
  } = useStorageStore();

  const diag = getStorageDiagnostics();
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const resumeInputRef = useRef<HTMLInputElement>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);
  const [resumeTargetId, setResumeTargetId] = useState<string | null>(null);

  const [uploadCategory, setUploadCategory] = useState<BlobCategory>('pdf');
  const [exportFormat, setExportFormat] = useState<'zip' | 'json'>('zip');
  const [exportIncludePdfs, setExportIncludePdfs] = useState(true);
  const [exportNotebookIds, setExportNotebookIds] = useState<string[]>([]);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportPercent, setExportPercent] = useState(0);

  const [parsedBackup, setParsedBackup] = useState<ParsedBackup | null>(null);
  const [restoreSelectedIds, setRestoreSelectedIds] = useState<string[]>([]);
  const [conflictMode, setConflictMode] =
    useState<RestoreConflictMode>('duplicate');
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState<string | null>(null);

  useEffect(() => {
    void hydrateStorage();
  }, [hydrateStorage]);

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      const res = await startUpload({ file, category: uploadCategory });
      if (res.ok) {
        await refreshLibraryStorage();
        toast({
          title: 'Upload completed',
          description: res.warning
            ? `${file.name} uploaded. ${res.warning}`
            : `Stored ${file.name} (${formatBytes(file.size)}).`,
          variant: res.warning ? 'warning' : 'success',
        });
      } else if (res.error !== 'Upload paused.') {
        toast({
          title: 'Upload failed',
          description: res.error ?? `Could not upload ${file.name}.`,
          variant: 'error',
        });
      }
    }
    if (uploadInputRef.current) uploadInputRef.current.value = '';
  };

  const handleResumeSession = async (sessionId: string, file?: File) => {
    const res = await resumeUpload(sessionId, file);
    if (res.ok) {
      await refreshLibraryStorage();
      toast({
        title: 'Upload resumed & completed',
        variant: 'success',
      });
    } else if (
      res.error?.includes('Re-select the original file') &&
      !file
    ) {
      setResumeTargetId(sessionId);
      resumeInputRef.current?.click();
    } else if (res.error && res.error !== 'Upload paused.') {
      toast({
        title: 'Resume failed',
        description: res.error,
        variant: 'warning',
      });
    }
  };

  const handleExportBackup = async () => {
    setExportBusy(true);
    setExportStatus('Preparing backup…');
    setExportPercent(5);
    try {
      const result = await exportLibraryBackup({
        format: exportFormat,
        notebookIds:
          exportNotebookIds.length > 0 ? exportNotebookIds : undefined,
        includePdfs: exportIncludePdfs,
        onProgress: (msg, pct) => {
          setExportStatus(msg);
          setExportPercent(pct);
        },
      });
      toast({
        title: 'Backup exported',
        description: `${result.fileName} (${formatBytes(result.byteLength)}).`,
        variant: 'success',
      });
    } catch (err) {
      toast({
        title: 'Export failed',
        description:
          err instanceof Error ? err.message : 'Unable to export backup.',
        variant: 'error',
      });
    } finally {
      setExportBusy(false);
      window.setTimeout(() => setExportStatus(null), 2500);
    }
  };

  const handleInspectRestoreFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    try {
      const parsed = await inspectBackupFile(file);
      setParsedBackup(parsed);
      setRestoreSelectedIds(parsed.manifest.notebooks.map((n) => n.id));
      toast({
        title: 'Backup ready to restore',
        description: `Found ${parsed.manifest.counts.notebooks} notebook(s) and ${parsed.manifest.counts.pdfSources} PDF(s).`,
        variant: 'info',
      });
    } catch (err) {
      toast({
        title: 'Invalid backup file',
        description:
          err instanceof Error ? err.message : 'Could not parse backup.',
        variant: 'error',
      });
    } finally {
      if (restoreInputRef.current) restoreInputRef.current.value = '';
    }
  };

  const handleExecuteRestore = async () => {
    if (!parsedBackup || restoreSelectedIds.length === 0) return;
    const selectedBytes = parsedBackup.manifest.notebooks
      .filter((n) => restoreSelectedIds.includes(n.id))
      .reduce((sum, n) => sum + (n.estimatedBytes || 0), 0);
    const guard = checkUploadQuota(selectedBytes, quota, 'local');
    if (!guard.allowed) {
      toast({
        title: 'Insufficient local space',
        description: guard.message ?? 'Free local storage before restoring.',
        variant: 'error',
      });
      return;
    }

    setRestoreBusy(true);
    setRestoreStatus('Restoring notebooks…');
    try {
      const summary = await restoreBackup(parsedBackup, {
        notebookIds: restoreSelectedIds,
        conflictMode,
        includeTagsAndFolders: true,
        includeSignatures: true,
        onProgress: (msg) => setRestoreStatus(msg),
      });
      await hydrateLibrary();
      await refreshQuota();
      setParsedBackup(null);
      setRestoreSelectedIds([]);
      toast({
        title: 'Restore complete',
        description: `Restored ${summary.restoredNotebooks} notebook(s), ${summary.restoredPages} page(s), ${summary.restoredPdfs} PDF(s).${summary.skippedNotebooks > 0 ? ` Skipped ${summary.skippedNotebooks}.` : ''}`,
        variant: 'success',
      });
    } catch (err) {
      toast({
        title: 'Restore failed',
        description:
          err instanceof Error ? err.message : 'Failed to restore backup.',
        variant: 'error',
      });
    } finally {
      setRestoreBusy(false);
      setRestoreStatus(null);
    }
  };

  const handleRequestPersistence = async () => {
    const granted = await requestPersistence();
    toast({
      title: granted
        ? 'Persistent storage enabled'
        : 'Browser declined persistent storage',
      description: granted
        ? 'Your offline notes are protected against automatic disk eviction.'
        : 'Install AKILAN NOTES as a PWA or bookmark it, then try again.',
      variant: granted ? 'success' : 'info',
    });
  };

  const providerLabel =
    diag.provider === 'r2-signed-url'
      ? 'Cloudflare R2 (Signed URLs)'
      : diag.provider === 's3-signed-url'
        ? 'S3-Compatible (Signed URLs)'
        : diag.provider === 'supabase-storage'
          ? 'Supabase Storage'
          : 'Local IndexedDB (Offline)';

  return (
    <div className="space-y-4">
      {/* Provider & Guardrails Summary */}
      <section className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-accent" />
              <h2 className="text-base font-semibold text-fg">
                Large Storage Architecture (500 GB+ Ready)
              </h2>
            </div>
            <p className="mt-1 text-xs text-fg-subtle">
              Dexie IndexedDB stays your fast offline cache while heavy PDFs,
              images, audio, and exports route directly to object storage
              outside Git and Vercel hosting.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                diag.cloudConfigured
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-surface-muted text-fg-muted'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  diag.cloudConfigured ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {providerLabel}
            </span>
            <button
              type="button"
              onClick={() => void refreshQuota()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-bg px-2.5 py-1 text-[11px] font-medium text-fg hover:bg-surface-muted"
            >
              <RefreshCw className="h-3 w-3" />
              Check Quota
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border/80 bg-surface-muted/40 p-3">
            <div className="text-[11px] text-fg-subtle">Bucket Target</div>
            <div className="mt-0.5 truncate text-xs font-semibold text-fg">
              {diag.bucket || 'local (inkflow-db)'}
            </div>
          </div>
          <div className="rounded-xl border border-border/80 bg-surface-muted/40 p-3">
            <div className="text-[11px] text-fg-subtle">Multipart Chunk</div>
            <div className="mt-0.5 text-xs font-semibold text-fg">
              {formatBytes(diag.chunkSizeBytes)} chunks (resumable)
            </div>
          </div>
          <div className="rounded-xl border border-border/80 bg-surface-muted/40 p-3">
            <div className="text-[11px] text-fg-subtle">Cloud Guardrail</div>
            <div className="mt-0.5 text-xs font-semibold text-fg">
              {formatBytes(quota.cloudQuotaBytes)} max
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-surface-muted/40 p-3">
            <div>
              <div className="text-[11px] text-fg-subtle">Offline Lock</div>
              <div className="mt-0.5 text-xs font-semibold text-fg">
                {quota.persistentGranted ? 'Persistent' : 'Standard'}
              </div>
            </div>
            {!quota.persistentGranted && (
              <button
                type="button"
                onClick={() => void handleRequestPersistence()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-accent-soft px-2 py-1 text-[11px] font-semibold text-accent hover:opacity-90"
              >
                <ShieldCheck className="h-3 w-3" />
                Enable
              </button>
            )}
          </div>
        </div>

        {quota.warnings.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {quota.warnings.map((msg, i) => (
              <div
                key={i}
                className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{msg}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Chunked / Resumable Upload Queue */}
      <section className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <CloudUpload className="h-4 w-4 text-accent" />
              <h2 className="text-base font-semibold text-fg">
                Chunked / Resumable Asset Uploads
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-fg-subtle">
              Upload large PDFs, audio recordings, high-res images, or archives
              in {formatBytes(diag.chunkSizeBytes)} parts with automatic retry,
              pause/resume, and cancel.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={uploadCategory}
              onChange={(e) => setUploadCategory(e.target.value as BlobCategory)}
              aria-label="Upload category"
              className="h-9 cursor-pointer rounded-lg border border-border bg-bg px-2.5 text-xs text-fg"
            >
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <input
              ref={uploadInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => void handleUploadFiles(e.target.files)}
            />
            <input
              ref={resumeInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file && resumeTargetId) {
                  void handleResumeSession(resumeTargetId, file);
                }
                setResumeTargetId(null);
                if (resumeInputRef.current) resumeInputRef.current.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3.5 text-xs font-semibold text-accent-fg hover:bg-accent-hover"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Large File
            </button>
          </div>
        </div>

        {sessions.length > 0 && (
          <div className="mt-4 space-y-2">
            {sessions.slice(0, 8).map((session) => {
              const prog = progressBySessionId[session.id];
              const doneBytes = session.uploadedParts.reduce(
                (s, p) => s + p.byteLength,
                0,
              );
              const pct =
                prog?.percent ??
                (session.totalBytes > 0
                  ? Math.min(100, (doneBytes / session.totalBytes) * 100)
                  : 0);

              return (
                <div
                  key={session.id}
                  className="rounded-xl border border-border bg-bg p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-fg">
                        {session.fileName}
                      </div>
                      <div className="mt-0.5 text-[11px] text-fg-subtle">
                        {formatBytes(prog?.uploadedBytes ?? doneBytes)} /{' '}
                        {formatBytes(session.totalBytes)} · Part{' '}
                        {prog?.partNumber ?? session.uploadedParts.length}/
                        {session.totalChunks}
                        {prog?.bytesPerSecond
                          ? ` · ${formatBytes(prog.bytesPerSecond)}/s`
                          : ''}
                        {prog?.etaSeconds !== null && prog?.etaSeconds !== undefined
                          ? ` · ETA ${prog.etaSeconds}s`
                          : ''}
                        {' · '}
                        <span className="capitalize">{session.status}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {session.status === 'uploading' && (
                        <button
                          type="button"
                          onClick={() => pauseUpload(session.id)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium text-fg hover:bg-surface-muted"
                        >
                          <Pause className="h-3 w-3" />
                          Pause
                        </button>
                      )}
                      {(session.status === 'paused' ||
                        session.status === 'failed') && (
                        <button
                          type="button"
                          onClick={() => void handleResumeSession(session.id)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-accent-soft px-2 py-1 text-[11px] font-semibold text-accent hover:opacity-90"
                        >
                          <Play className="h-3 w-3" />
                          Resume
                        </button>
                      )}
                      {session.status !== 'completed' &&
                        session.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => void cancelUpload(session.id)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-500/30 px-2 py-1 text-[11px] font-medium text-rose-500 hover:bg-rose-500/10"
                          >
                            <X className="h-3 w-3" />
                            Cancel
                          </button>
                        )}
                      {(session.status === 'completed' ||
                        session.status === 'cancelled' ||
                        session.status === 'failed') && (
                        <button
                          type="button"
                          aria-label="Remove upload entry"
                          onClick={() => void removeSession(session.id)}
                          className="cursor-pointer rounded p-1 text-fg-subtle hover:bg-surface-muted hover:text-fg"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className={`h-full transition-all duration-200 ${
                        session.status === 'completed'
                          ? 'bg-emerald-500'
                          : session.status === 'failed' ||
                              session.status === 'cancelled'
                            ? 'bg-rose-500'
                            : 'bg-accent'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                    />
                  </div>
                  {session.errorMessage && (
                    <p className="mt-1 text-[11px] text-rose-500">
                      {session.errorMessage}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {assets.length > 0 && (
          <div className="mt-4">
            <h3 className="mb-2 text-[11px] font-semibold tracking-wide text-fg-subtle uppercase">
              Stored Heavy Assets ({assets.length})
            </h3>
            <div className="divide-y divide-border rounded-xl border border-border bg-bg">
              {assets.slice(0, 10).map((asset) => (
                <div
                  key={asset.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-fg">
                      {asset.fileName}
                    </div>
                    <div className="text-[11px] text-fg-subtle">
                      {asset.category.toUpperCase()} ·{' '}
                      {formatBytes(asset.byteLength)} · {asset.chunkCount}{' '}
                      chunk(s) ·{' '}
                      {asset.status === 'synced' ? 'Cloud synced' : 'Local IndexedDB'}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete ${asset.fileName}`}
                    onClick={async () => {
                      await deleteAsset(asset.id);
                      await refreshLibraryStorage();
                      toast({ title: 'Asset removed', variant: 'info' });
                    }}
                    className="cursor-pointer rounded p-1.5 text-fg-subtle hover:bg-rose-500/10 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Backup, Export & Selective Restore */}
      <section className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex items-center gap-2">
          <Archive className="h-4 w-4 text-accent" />
          <h2 className="text-base font-semibold text-fg">
            Backup, Export &amp; Selective Restore
          </h2>
        </div>
        <p className="mt-0.5 text-xs text-fg-subtle">
          Export full or selective notebooks as a lossless ZIP bundle (raw
          binary PDFs, zero base64 bloat) or portable JSON archive.
        </p>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {/* Export Side */}
          <div className="space-y-3 rounded-xl border border-border bg-bg p-4">
            <div className="text-xs font-semibold text-fg">Export Backup</div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setExportFormat('zip')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  exportFormat === 'zip'
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface text-fg-muted'
                }`}
              >
                <FileArchive className="h-3.5 w-3.5" />
                ZIP Bundle (Recommended)
              </button>
              <button
                type="button"
                onClick={() => setExportFormat('json')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  exportFormat === 'json'
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface text-fg-muted'
                }`}
              >
                <FileJson className="h-3.5 w-3.5" />
                JSON Archive
              </button>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-fg-muted">
              <input
                type="checkbox"
                checked={exportIncludePdfs}
                onChange={(e) => setExportIncludePdfs(e.target.checked)}
                className="accent-accent"
              />
              Include attached PDF binaries
            </label>

            {notebooks.length > 0 && (
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-border bg-surface p-2 text-xs">
                <label className="flex cursor-pointer items-center gap-2 font-medium text-fg">
                  <input
                    type="checkbox"
                    checked={exportNotebookIds.length === 0}
                    onChange={() => setExportNotebookIds([])}
                    className="accent-accent"
                  />
                  Entire Library ({notebooks.length} items)
                </label>
                {notebooks.map((nb) => {
                  const checked = exportNotebookIds.includes(nb.id);
                  return (
                    <label
                      key={nb.id}
                      className="flex cursor-pointer items-center gap-2 pl-2 text-fg-muted"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setExportNotebookIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== nb.id)
                              : [...prev, nb.id],
                          )
                        }
                        className="accent-accent"
                      />
                      <span className="truncate">{nb.title}</span>
                    </label>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              disabled={exportBusy || notebooks.length === 0}
              onClick={() => void handleExportBackup()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-accent-fg hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {exportBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {exportBusy ? 'Exporting…' : `Export ${exportFormat.toUpperCase()} Backup`}
            </button>

            {exportStatus && (
              <div className="space-y-1">
                <div className="text-[11px] text-fg-subtle">{exportStatus}</div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className="h-full bg-accent transition-all duration-200"
                    style={{ width: `${exportPercent}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Selective Restore Side */}
          <div className="space-y-3 rounded-xl border border-border bg-bg p-4">
            <div className="text-xs font-semibold text-fg">
              Selective Restore
            </div>
            <input
              ref={restoreInputRef}
              type="file"
              accept=".zip,.json,application/zip,application/json"
              className="hidden"
              onChange={(e) => void handleInspectRestoreFile(e.target.files)}
            />
            <button
              type="button"
              onClick={() => restoreInputRef.current?.click()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-fg hover:bg-surface-muted"
            >
              <HardDrive className="h-3.5 w-3.5 text-accent" />
              Select .ZIP or .JSON Backup
            </button>

            {parsedBackup && (
              <div className="space-y-2.5 rounded-lg border border-accent/30 bg-accent-soft/20 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-fg">
                    {parsedBackup.format.toUpperCase()} Backup ·{' '}
                    {parsedBackup.manifest.counts.notebooks} notebook(s)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setParsedBackup(null);
                      setRestoreSelectedIds([]);
                    }}
                    className="cursor-pointer rounded p-0.5 text-fg-subtle hover:text-fg"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-border bg-surface p-2">
                  {parsedBackup.manifest.notebooks.map((nb) => {
                    const checked = restoreSelectedIds.includes(nb.id);
                    const isConflict =
                      parsedBackup.existingNotebookConflicts.includes(nb.id);
                    return (
                      <label
                        key={nb.id}
                        className="flex cursor-pointer items-center justify-between gap-2 text-fg"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setRestoreSelectedIds((prev) =>
                                checked
                                  ? prev.filter((id) => id !== nb.id)
                                  : [...prev, nb.id],
                              )
                            }
                            className="accent-accent"
                          />
                          <span className="truncate">{nb.title}</span>
                          {isConflict && (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                              Exists
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 text-[10px] text-fg-subtle">
                          {nb.pageCount}p · {formatBytes(nb.estimatedBytes)}
                        </span>
                      </label>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <select
                    value={conflictMode}
                    onChange={(e) =>
                      setConflictMode(e.target.value as RestoreConflictMode)
                    }
                    aria-label="Conflict handling"
                    className="h-8 cursor-pointer rounded-lg border border-border bg-surface px-2 text-xs text-fg"
                  >
                    <option value="duplicate">If exists: Keep both</option>
                    <option value="overwrite">If exists: Overwrite</option>
                    <option value="skip">If exists: Skip</option>
                  </select>
                  <button
                    type="button"
                    disabled={restoreBusy || restoreSelectedIds.length === 0}
                    onClick={() => void handleExecuteRestore()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {restoreBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    Restore {restoreSelectedIds.length} Item(s)
                  </button>
                </div>
                {restoreStatus && (
                  <p className="text-[11px] text-fg-subtle">{restoreStatus}</p>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
