import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import {
  applyServiceWorkerUpdate,
  subscribeToServiceWorkerUpdate,
} from '../../lib/pwa';

export function PwaUpdateBanner() {
  const [registration, setRegistration] =
    useState<ServiceWorkerRegistration | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    return subscribeToServiceWorkerUpdate((reg) => {
      setRegistration(reg);
      setHidden(false);
    });
  }, []);

  if (!registration || hidden) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 z-[75] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-accent/40 bg-surface px-4 py-3 text-xs shadow-2xl"
    >
      <div>
        <p className="font-semibold text-fg">New AKILAN NOTES update ready</p>
        <p className="text-[11px] text-fg-muted">
          Refresh to load the latest deployment without stale cache.
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => applyServiceWorkerUpdate(registration)}
          className="inkflow-touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 font-semibold text-accent-fg shadow-xs hover:bg-accent-hover"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Update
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
