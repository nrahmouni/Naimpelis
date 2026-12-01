const AUTO_RELOAD_GUARD_KEY = 'rtv_auto_reload_ts_v1';
const BUILD_STORAGE_KEY = 'rtv_web_build_v1';

export interface CheckRemoteVersionOptions {
  readonly shouldDeferReload?: () => boolean;
  readonly onDeferredUpdate?: (remoteVersion: string) => void;
}

export async function clearStaleCachesAndReload(opts?: {
  force?: boolean;
  unregisterSw?: boolean;
  bypassCooldown?: boolean;
}): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    if (!opts?.force && !opts?.bypassCooldown) {
      const lastReload = Number(sessionStorage.getItem(AUTO_RELOAD_GUARD_KEY) || '0');
      if (Date.now() - lastReload < 60_000) {
        return false;
      }
    }
    sessionStorage.setItem(AUTO_RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }

  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k).catch(() => false)));
    }
  } catch {
    // ignore
  }

  try {
    if ('serviceWorker' in navigator) {
      if (opts?.unregisterSw) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
      } else {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
        await reg?.update().catch(() => {});
      }
    }
  } catch {
    // ignore
  }

  window.setTimeout(() => {
    try {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('_rtv', String(Date.now()));
      window.location.replace(nextUrl.toString());
    } catch {
      window.location.reload();
    }
  }, 150);

  return true;
}

export async function checkRemoteAppVersion(
  opts: CheckRemoteVersionOptions = {}
): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const res = await fetch(`/api/app/latest?platform=web&_=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return;
    const data = (await res.json()) as {
      web?: { version?: string; build?: string };
      versionName?: string;
    };
    const remoteBuild = String(data?.web?.build || '').trim();
    if (!remoteBuild) return;

    let prevBuild = '';
    try {
      prevBuild = localStorage.getItem(BUILD_STORAGE_KEY) || '';
    } catch {
      prevBuild = '';
    }

    if (!prevBuild) {
      try {
        localStorage.setItem(BUILD_STORAGE_KEY, remoteBuild);
      } catch {
        // ignore
      }
      return;
    }

    if (remoteBuild !== prevBuild) {
      if (opts.shouldDeferReload?.()) {
        opts.onDeferredUpdate?.(remoteBuild);
        return;
      }
      try {
        localStorage.setItem(BUILD_STORAGE_KEY, remoteBuild);
      } catch {
        // ignore
      }
      await clearStaleCachesAndReload();
    }
  } catch {
    // silent fail when offline
  }
}
