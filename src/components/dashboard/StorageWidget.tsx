import { AlertTriangle, Cloud, HardDrive, RefreshCw } from 'lucide-react';
import { formatBytes } from '../../lib/format';
import { getStorageDiagnostics } from '../../services/storage';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useStorageStore } from '../../store/useStorageStore';

interface StorageWidgetProps {
  compact?: boolean;
}

export function StorageWidget({ compact = false }: StorageWidgetProps) {
  const storage = useLibraryStore((state) => state.storage);
  const refreshStorage = useLibraryStore((state) => state.refreshStorage);
  const quota = useStorageStore((state) => state.quota);
  const refreshQuota = useStorageStore((state) => state.refreshQuota);
  const diag = getStorageDiagnostics();

  const safeQuota = Math.max(storage.quotaBytes, 1);
  const rawPercent = (storage.totalBytes / safeQuota) * 100;
  const displayPercent =
    storage.totalBytes > 0 && rawPercent < 0.1
      ? '< 0.1%'
      : `${Math.min(rawPercent, 100).toFixed(1)}%`;

  const metadataWidth =
    storage.metadataBytes > 0
      ? Math.max((storage.metadataBytes / safeQuota) * 100, 1.5)
      : 0;
  const canvasWidth =
    storage.canvasBytes > 0
      ? Math.max((storage.canvasBytes / safeQuota) * 100, 1.2)
      : 0;
  const blobWidth =
    storage.blobBytes > 0
      ? Math.max((storage.blobBytes / safeQuota) * 100, 1.2)
      : 0;

  const cloudQuota = Math.max(quota.cloudQuotaBytes || diag.quotaBytes, 1);
  const cloudPercent = (quota.cloudUsedBytes / cloudQuota) * 100;
  const cloudDisplayPercent =
    quota.cloudUsedBytes > 0 && cloudPercent < 0.1
      ? '< 0.1%'
      : `${Math.min(cloudPercent, 100).toFixed(1)}%`;

  const hasWarning =
    rawPercent >= 75 || (diag.cloudConfigured && cloudPercent >= 75);
  const isCritical =
    rawPercent >= 90 || (diag.cloudConfigured && cloudPercent >= 90);

  return (
    <div
      className={`rounded-2xl border bg-surface/90 backdrop-blur-md ${
        isCritical
          ? 'border-rose-500/50'
          : hasWarning
            ? 'border-amber-500/50'
            : 'border-border'
      } ${compact ? 'p-3.5' : 'p-5'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex items-center justify-center rounded-xl bg-accent-soft text-accent ${
              compact ? 'h-8 w-8' : 'h-10 w-10'
            }`}
          >
            <HardDrive className={compact ? 'h-4 w-4' : 'h-5 w-5'} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-fg">
              {diag.cloudConfigured ? 'Local & Cloud Storage' : 'Local Storage'}
            </h3>
            <p className="text-xs text-fg-subtle">
              Local: {formatBytes(storage.totalBytes)} of{' '}
              {formatBytes(storage.quotaBytes)} ({displayPercent})
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            void refreshStorage();
            void refreshQuota();
          }}
          title="Recalculate local & cloud storage"
          aria-label="Recalculate storage usage"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-fg-subtle transition hover:bg-surface-muted hover:text-fg focus:ring-2 focus:ring-ring focus:outline-none"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Local IndexedDB meter */}
      <div
        className="mt-3.5 flex h-2.5 w-full overflow-hidden rounded-full bg-surface-muted"
        role="progressbar"
        aria-valuenow={Math.min(rawPercent, 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Local IndexedDB storage usage"
      >
        {metadataWidth > 0 && (
          <div
            className="h-full bg-accent transition-all duration-300"
            style={{ width: `${Math.min(metadataWidth, 100)}%` }}
          />
        )}
        {canvasWidth > 0 && (
          <div
            className="h-full bg-emerald-500 transition-all duration-300"
            style={{
              width: `${Math.min(canvasWidth, Math.max(0, 100 - metadataWidth))}%`,
            }}
          />
        )}
        {blobWidth > 0 && (
          <div
            className="h-full bg-amber-500 transition-all duration-300"
            style={{
              width: `${Math.min(
                blobWidth,
                Math.max(0, 100 - metadataWidth - canvasWidth),
              )}%`,
            }}
          />
        )}
      </div>

      {/* Optional Cloud Object Bucket meter (500 GB+ target) */}
      {!compact && (
        <div className="mt-3.5 rounded-xl border border-border/80 bg-surface-muted/40 px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-fg">
              <Cloud className="h-3.5 w-3.5 text-sky-500" />
              {diag.cloudConfigured
                ? `Cloud Bucket (${diag.bucket})`
                : 'Cloud Object Storage (Optional)'}
            </span>
            <span className="text-fg-subtle">
              {diag.cloudConfigured
                ? `${formatBytes(quota.cloudUsedBytes)} / ${formatBytes(cloudQuota)} (${cloudDisplayPercent})`
                : `Ready for up to ${formatBytes(diag.quotaBytes)}+`}
            </span>
          </div>
          <div
            className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-surface-muted"
            role="progressbar"
            aria-valuenow={Math.min(cloudPercent, 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Cloud object storage usage"
          >
            {quota.cloudUsedBytes > 0 && (
              <div
                className={`h-full transition-all duration-300 ${
                  cloudPercent >= 90
                    ? 'bg-rose-500'
                    : cloudPercent >= 75
                      ? 'bg-amber-500'
                      : 'bg-sky-500'
                }`}
                style={{ width: `${Math.min(Math.max(cloudPercent, 1.2), 100)}%` }}
              />
            )}
          </div>
        </div>
      )}

      {hasWarning && (
        <div
          className={`mt-3 flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
            isCritical
              ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
              : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            {isCritical
              ? 'Storage is almost full — export a ZIP backup or offload large files to cloud storage.'
              : 'Storage passed 75% capacity — consider archiving older notebooks.'}
          </span>
        </div>
      )}

      {!compact && (
        <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-6">
          <div className="rounded-lg bg-surface-muted/70 px-3 py-2">
            <div className="flex items-center gap-1.5 text-fg-subtle">
              <span className="h-2 w-2 rounded-full bg-accent" />
              <span>Metadata</span>
            </div>
            <div className="mt-1 font-semibold text-fg">
              {formatBytes(storage.metadataBytes)}
            </div>
          </div>

          <div className="rounded-lg bg-surface-muted/70 px-3 py-2">
            <div className="flex items-center gap-1.5 text-fg-subtle">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span>Ink &amp; Text</span>
            </div>
            <div className="mt-1 font-semibold text-fg">
              {formatBytes(storage.canvasBytes)}
            </div>
          </div>

          <div className="rounded-lg bg-surface-muted/70 px-3 py-2">
            <div className="flex items-center gap-1.5 text-fg-subtle">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              <span>PDFs &amp; Blobs</span>
            </div>
            <div className="mt-1 font-semibold text-fg">
              {formatBytes(storage.blobBytes)}
            </div>
          </div>

          <div className="rounded-lg bg-surface-muted/70 px-3 py-2">
            <div className="text-fg-subtle">Notebooks</div>
            <div className="mt-1 font-semibold text-fg">
              {storage.counts.notebooks}
            </div>
          </div>

          <div className="rounded-lg bg-surface-muted/70 px-3 py-2">
            <div className="text-fg-subtle">Notes / Folders</div>
            <div className="mt-1 font-semibold text-fg">
              {storage.counts.notes} / {storage.counts.folders}
            </div>
          </div>

          <div className="rounded-lg bg-surface-muted/70 px-3 py-2">
            <div className="text-fg-subtle">PDFs / Assets</div>
            <div className="mt-1 font-semibold text-fg">
              {storage.counts.pdfFiles} / {storage.counts.blobAssets}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
