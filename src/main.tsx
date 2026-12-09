import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { queryClient } from './hooks/useCatalogQueries';
import { useAppStore } from './store/useAppStore';
import { useThemeStore } from './store/useThemeStore';
import { installForceOfflineNetworkGuard } from './utils/offlineModeManager';
import { canAttemptSilentChunkReload } from './utils/lazyWithRetry';
import { clearStaleCachesAndReload } from './utils/versionSync';
import { installGlobalClientErrorReporter } from './utils/clientTelemetry';
import './index.css';

// Clean temporary cache-buster param injected during post-deploy chunk recovery
try {
  const bootUrl = new URL(window.location.href);
  if (bootUrl.searchParams.has('_rtv')) {
    bootUrl.searchParams.delete('_rtv');
    window.history.replaceState(window.history.state, '', bootUrl.toString());
  }
} catch {
  // ignore
}

// Vite emits vite:preloadError in production when a dynamic chunk hash was purged by a new deploy.
// Do NOT call event.preventDefault() here, because Vite's __vitePreload helper resolves to `undefined`
// when defaultPrevented is true, which causes React.lazy to read `.default` on `undefined`.
window.addEventListener('vite:preloadError', () => {
  if (canAttemptSilentChunkReload()) {
    void clearStaleCachesAndReload({ force: true, unregisterSw: true, bypassCooldown: true });
  }
});

// Enforce persisted Force Offline mode & sync initial theme/layout DOM attributes immediately on boot
try {
  installGlobalClientErrorReporter();
  installForceOfflineNetworkGuard();
  localStorage.removeItem('naim_arcade_save_v1');
  useThemeStore.getState().syncDomAttributes();

  // Remove deprecated v1-v5 caches on boot, preserving active v6 service worker caches
  if ('caches' in window) {
    caches.keys().then((keys) => {
      for (const key of keys) {
        if (
          key.includes('arcade') ||
          key.includes('riffantv-studio-v5') ||
          key.includes('football-board-nf-v5') ||
          key.includes('riffan-catalog-nf-v5') ||
          key.includes('naim-cine-v1') ||
          key.includes('naim-cine-v2') ||
          key.includes('naim-cine-twitch-v3') ||
          key.includes('naim-cine-twitch-v4') ||
          key.includes('naim-cine-twitch-v5')
        ) {
          caches.delete(key).catch(() => {});
        }
      }
    });
  }

  // Register Service Worker in prod and push-only SW in dev; unregister foreign SWs
  if ('serviceWorker' in navigator) {
    if (import.meta.env.PROD) {
      const isTizenOrTvMode =
        /[?&](tizen|tv)=1\b/i.test(window.location.search) ||
        /Tizen|SMART-TV|SmartTV|Web0S|WebOS/i.test(navigator.userAgent);
      const isActivelyPlayingMedia = () =>
        Array.from(document.querySelectorAll('video')).some(
          (v) => !v.paused && !v.ended && v.readyState > 1
        );

      window.addEventListener('load', () => {
        navigator.serviceWorker
          .register('/sw.js', { scope: '/' })
          .then((reg) => {
            const isAdminRoute = window.location.pathname.startsWith('/admin');
            const tryAutoApplyTvUpdate = (worker: ServiceWorker | null | undefined) => {
              if (!worker) return;
              useAppStore.getState().setSwUpdate({ waitingWorker: worker });
              if ((isTizenOrTvMode || isAdminRoute) && !isActivelyPlayingMedia()) {
                worker.postMessage({ type: 'SKIP_WAITING' });
              }
            };

            if (reg.waiting) {
              tryAutoApplyTvUpdate(reg.waiting);
            }
            reg.addEventListener('updatefound', () => {
              const nextWorker = reg.installing;
              if (!nextWorker) return;
              nextWorker.addEventListener('statechange', () => {
                if (nextWorker.state === 'installed' && navigator.serviceWorker.controller) {
                  tryAutoApplyTvUpdate(nextWorker);
                }
              });
            });

            let lastSwCheckAt = Date.now();
            const safeSwUpdateCheck = () => {
              const now = Date.now();
              if (now - lastSwCheckAt < 5 * 60_000) return;
              lastSwCheckAt = now;
              void reg.update().catch(() => {});
            };
            document.addEventListener('visibilitychange', () => {
              if (document.visibilityState === 'visible') {
                safeSwUpdateCheck();
              }
            });
            window.setInterval(safeSwUpdateCheck, 15 * 60_000);
          })
          .catch(() => {
            // Graceful fallback when running outside HTTPS/PWA scope
          });

        let reloadedForSw = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          const onAdmin = window.location.pathname.startsWith('/admin');
          if (reloadedForSw || (!isTizenOrTvMode && !onAdmin) || isActivelyPlayingMedia()) return;
          const lastTs = Number(sessionStorage.getItem('riffan_sw_reload_ts') || '0');
          if (Date.now() - lastTs < 20_000) return;
          reloadedForSw = true;
          sessionStorage.setItem('riffan_sw_reload_ts', String(Date.now()));
          window.location.reload();
        });
      });
    } else {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => {
          for (const reg of regs) {
            const scriptUrl = reg.active?.scriptURL || reg.installing?.scriptURL || reg.waiting?.scriptURL || '';
            if (!scriptUrl.includes('dev-sw.js') && !scriptUrl.endsWith('/sw.js')) {
              void reg.unregister();
            }
          }
        })
        .catch(() => {});
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    }
  }
  // Case A Google Maps quota & auth circuit-breaker listener
  (window as Window & { gm_authFailure?: () => void }).gm_authFailure = () => {
    window.dispatchEvent(new Event('gmp-quota-exceeded'));
  };
  const origConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    const joined = args.map((a) => (typeof a === 'string' ? a : String(a ?? ''))).join(' ');
    if (/OverQuotaMapError|QuotaExceededError|RESOURCE_EXHAUSTED|429.*maps|maps.*quota/i.test(joined)) {
      window.dispatchEvent(new Event('gmp-quota-exceeded'));
    }
    origConsoleError.apply(console, args);
  };
} catch {
  // ignore storage/SW unavailability in restricted WebViews
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </QueryClientProvider>
  </React.StrictMode>
);
(window as Window & { __riffanBootMounted?: boolean }).__riffanBootMounted = true;
