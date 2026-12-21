import { HardDrive, RefreshCw } from 'lucide-react';
import { formatBytes } from '../../lib/format';
import { useLibraryStore } from '../../store/useLibraryStore';

interface StorageWidgetProps {
  compact?: boolean;
}

export function StorageWidget({ compact = false }: StorageWidgetProps) {
  const storage = useLibraryStore((state) => state.storage);
  const refreshStorage = useLibraryStore((state) => state.refreshStorage);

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

  return (
    <div
      className={`rounded-2xl border border-border bg-surface ${
        compact ? 'p-3.5' : 'p-5'
      }`}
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
            <h3 className="text-sm font-semibold text-fg">Local Storage</h3>
            <p className="text-xs text-fg-subtle">
              {formatBytes(storage.totalBytes)} of{' '}
              {formatBytes(storage.quotaBytes)} ({displayPercent})
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void refreshStorage()}
          title="Recalculate IndexedDB storage"
          aria-label="Recalculate local storage usage"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-fg-subtle transition hover:bg-surface-muted hover:text-fg focus:ring-2 focus:ring-ring focus:outline-none"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>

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
      </div>

      {!compact && (
        <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-5">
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
              <span>Ink &amp; Assets</span>
            </div>
            <div className="mt-1 font-semibold text-fg">
              {formatBytes(storage.canvasBytes)}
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
            <div className="text-fg-subtle">Pages / Tags</div>
            <div className="mt-1 font-semibold text-fg">
              {storage.counts.pages} / {storage.counts.tags}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
