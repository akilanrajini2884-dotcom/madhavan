import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import {
  applyServiceWorkerUpdate,
  subscribeToServiceWorkerUpdate,
} from '../../lib/pwa';

export function PwaUpdateBanner() {
  const [hasUpdate, setHasUpdate] = useState(false);
  const [registration, setRegistration] =
    useState<ServiceWorkerRegistration | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    return subscribeToServiceWorkerUpdate((reg) => {
      setRegistration(reg);
      setHasUpdate(true);
      setHidden(false);
    });
  }, []);

  if (!hasUpdate || hidden) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="safe-bottom-dock fixed left-1/2 z-[75] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-accent/40 bg-surface/95 px-4 py-3 text-xs shadow-2xl backdrop-blur-md"
    >
      <div>
        <p className="font-semibold text-fg">New version available</p>
        <p className="text-[11px] text-fg-muted">
          Update now to load the latest AKILAN NOTES build.
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => applyServiceWorkerUpdate(registration)}
          className="inkflow-touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 font-semibold text-accent-fg shadow-xs hover:bg-accent-hover"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Update Now
        </button>
        <button
          type="button"
          onClick={() => setHidden(true)}
          aria-label="Dismiss update notification"
          className="cursor-pointer rounded-lg p-1.5 text-fg-subtle hover:bg-surface-muted hover:text-fg"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
