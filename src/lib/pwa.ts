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

type UpdateCallback = (registration: ServiceWorkerRegistration) => void;

const updateListeners = new Set<UpdateCallback>();
let pendingRegistration: ServiceWorkerRegistration | null = null;

export function subscribeToServiceWorkerUpdate(cb: UpdateCallback): () => void {
  updateListeners.add(cb);
  if (pendingRegistration) cb(pendingRegistration);
  return () => {
    updateListeners.delete(cb);
  };
}

export function applyServiceWorkerUpdate(registration: ServiceWorkerRegistration | null): void {
  const waiting = registration?.waiting ?? pendingRegistration?.waiting;
  if (!waiting) {
    window.location.reload();
    return;
  }
  waiting.postMessage({ type: 'SKIP_WAITING' });
}

export function registerServiceWorker(): void {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    import.meta.env.DEV
  ) {
    return;
  }

  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .then((registration) => {
        if (registration.waiting) {
          pendingRegistration = registration;
          updateListeners.forEach((cb) => cb(registration));
        }

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (
              installing.state === 'installed' &&
              navigator.serviceWorker.controller
            ) {
              pendingRegistration = registration;
              updateListeners.forEach((cb) => cb(registration));
            }
          });
        });
      })
      .catch((err) => {
        console.warn('AKILAN NOTES SW registration skipped:', err);
      });
  });
}
