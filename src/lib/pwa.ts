export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt: () => Promise<void>;
}

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaMatch = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  const iosStandalone =
    'standalone' in window.navigator &&
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return mediaMatch || iosStandalone;
}

export function isIosOrIpadOsSafari(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isIosDevice =
    /iPad|iPhone|iPod/i.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|Chrome/i.test(ua);
  return isIosDevice && isSafari;
}

type UpdateCallback = (registration: ServiceWorkerRegistration | null) => void;

const updateListeners = new Set<UpdateCallback>();
let pendingRegistration: ServiceWorkerRegistration | null = null;
let updateReady = false;

const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000; // Check every 5 minutes while open

function notifyUpdateAvailable(registration: ServiceWorkerRegistration | null): void {
  updateReady = true;
  if (registration) pendingRegistration = registration;
  updateListeners.forEach((cb) => cb(pendingRegistration));
}

export function subscribeToServiceWorkerUpdate(cb: UpdateCallback): () => void {
  updateListeners.add(cb);
  if (updateReady) cb(pendingRegistration);
  return () => {
    updateListeners.delete(cb);
  };
}

export function applyServiceWorkerUpdate(registration: ServiceWorkerRegistration | null): void {
  const waiting = registration?.waiting ?? pendingRegistration?.waiting;
  if (waiting) {
    waiting.postMessage({ type: 'SKIP_WAITING' });
  }
  // Force fresh reload into the latest build cleanly
  window.location.reload();
}

export function registerServiceWorker(): void {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    import.meta.env.DEV
  ) {
    return;
  }

  // Only show update banners when replacing an already-controlled app session
  const hadInitialController = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadInitialController) return;
    notifyUpdateAvailable(pendingRegistration);
  });

  navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
    if (event.data && event.data.type === 'SW_UPDATED' && hadInitialController) {
      notifyUpdateAvailable(pendingRegistration);
    }
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { scope: './', updateViaCache: 'none' })
      .then((registration) => {
        pendingRegistration = registration;

        if (registration.waiting && hadInitialController) {
          notifyUpdateAvailable(registration);
        }

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (
              installing.state === 'installed' &&
              navigator.serviceWorker.controller
            ) {
              notifyUpdateAvailable(registration);
            }
          });
        });

        const checkForUpdates = () => {
          if (navigator.onLine) {
            void registration.update().catch(() => undefined);
          }
        };

        // Check immediately when returning to the app on phone / tablet
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkForUpdates();
          }
        });
        window.addEventListener('online', checkForUpdates);
        window.setInterval(checkForUpdates, UPDATE_CHECK_INTERVAL_MS);

        // Kick off an immediate freshness check after initial load
        checkForUpdates();
      })
      .catch((err) => {
        console.warn('AKILAN NOTES SW registration skipped:', err);
      });
  });
}
