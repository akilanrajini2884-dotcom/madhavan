import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import {
  isIosOrIpadOsSafari,
  isStandaloneDisplayMode,
  type BeforeInstallPromptEvent,
} from '../../lib/pwa';

interface InstallPromptBannerProps {
  variant?: 'banner' | 'card';
}

const DISMISS_KEY = 'inkflow-install-dismissed';

export function InstallPromptBanner({
  variant = 'banner',
}: InstallPromptBannerProps) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() =>
    isStandaloneDisplayMode(),
  );
  const [isIosSafari] = useState<boolean>(() => isIosOrIpadOsSafari());
  const [dismissed, setDismissed] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.localStorage.getItem(DISMISS_KEY) === 'true'
      : false,
  );
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const media = window.matchMedia?.('(display-mode: standalone)');
    const onDisplayChange = (event: MediaQueryListEvent) => {
      if (event.matches) setIsInstalled(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    media?.addEventListener('change', onDisplayChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      media?.removeEventListener('change', onDisplayChange);
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    if (isIosSafari) {
      setShowIosGuide((v) => !v);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    window.localStorage.setItem(DISMISS_KEY, 'true');
  };

  // Already running as installed standalone app
  if (isInstalled) {
    if (variant === 'banner') return null;
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm">
        <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />
        <div>
          <p className="font-semibold text-fg">AKILAN NOTES is installed as an app</p>
          <p className="text-xs text-fg-muted">
            Running in standalone mode with offline caching active.
          </p>
        </div>
      </div>
    );
  }

  // Banner variant hides if dismissed or neither native prompt nor iOS Safari guide applies
  if (variant === 'banner' && (dismissed || (!deferredPrompt && !isIosSafari))) {
    return null;
  }

  return (
    <div
      className={
        variant === 'card'
          ? 'rounded-2xl border border-border bg-surface p-5'
          : 'rounded-2xl border border-accent/25 bg-accent-soft/60 px-4 py-3.5'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-fg shadow-xs">
            <Smartphone className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-fg">
              Install AKILAN NOTES for offline writing
            </p>
            <p className="text-xs text-fg-muted">
              {deferredPrompt
                ? 'Launch full-screen on your phone, tablet, or desktop — works completely offline.'
                : isIosSafari
                  ? 'Add to your iPhone or iPad Home Screen for an Apple Notes–like full-screen app.'
                  : 'Open in Chrome, Edge, or Safari to install AKILAN NOTES on this device.'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {(deferredPrompt || isIosSafari) && (
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              className="inkflow-touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-accent-fg shadow-xs transition hover:bg-accent-hover"
            >
              {deferredPrompt ? (
                <>
                  <Download className="h-3.5 w-3.5" />
                  Install App
                </>
              ) : (
                <>
                  <Share className="h-3.5 w-3.5" />
                  How to Install
                </>
              )}
            </button>
          )}

          {variant === 'banner' && (
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss install banner"
              className="inkflow-touch-target inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-fg-subtle transition hover:bg-surface hover:text-fg"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Clear iOS / iPadOS Safari step-by-step guide */}
      {isIosSafari && (showIosGuide || variant === 'card') && (
        <div className="mt-3 rounded-xl border border-border bg-surface p-3 text-xs text-fg-muted">
          <p className="font-semibold text-fg">iPhone / iPad Safari Install:</p>
          <ol className="mt-1.5 list-decimal space-y-1 pl-4">
            <li>
              Tap the <strong>Share</strong> icon{' '}
              <Share className="inline h-3.5 w-3.5 text-accent" /> in the
              Safari toolbar.
            </li>
            <li>
              Scroll down and tap <strong>Add to Home Screen</strong>.
            </li>
            <li>
              Tap <strong>Add</strong> — AKILAN NOTES launches full-screen offline!
            </li>
          </ol>
        </div>
      )}
    </div>
  );
}
