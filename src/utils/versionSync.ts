export const CLIENT_APP_VERSION = '5.0.0';
export const CLIENT_APK_VERSION_CODE = 500;

const VERSION_STORAGE_KEY = 'naim_cine_client_version_v1';
const BUILD_STORAGE_KEY = 'naim_cine_web_build_v1';
const APK_VERSION_STORAGE_KEY = 'naim_cine_native_apk_code_v1';
const APK_FLAVOR_STORAGE_KEY = 'naim_cine_native_apk_flavor_v1';
const AUTO_RELOAD_GUARD_KEY = 'naim_cine_auto_reload_ts_v1';

export interface AppLatestManifest {
  success?: boolean;
  versionName?: string;
  web?: {
    version?: string;
    build?: string;
    minReloadPrompt?: boolean;
    changelog?: string;
  };
  mobile?: {
    versionCode?: number;
    versionName?: string;
    apkUrl?: string;
    changelog?: string;
  };
  tv?: {
    versionCode?: number;
    versionName?: string;
    apkUrl?: string;
    changelog?: string;
  };
  music?: {
    packageName?: string;
    versionCode?: number;
    versionName?: string;
    apkUrl?: string;
    changelog?: string;
  };
}

export interface NativeApkUpdateAvailable {
  flavor: 'mobile' | 'tv' | 'music';
  currentCode: number;
  latestCode: number;
  versionName: string;
  apkUrl: string;
}

export interface ManualUpdateCheckResult {
  status: 'up_to_date' | 'update_ready' | 'apk_update' | 'offline';
  currentVersion: string;
  remoteVersion: string;
  build: string;
  changelog?: string;
  apkUpdate?: NativeApkUpdateAvailable;
}

export function detectNativeApkContext(): {
  isAndroidMobileApk: boolean;
  isGoogleTvApk: boolean;
  isMusicApk: boolean;
  installedCode: number | null;
} {
  if (typeof window === 'undefined') {
    return { isAndroidMobileApk: false, isGoogleTvApk: false, isMusicApk: false, installedCode: null };
  }

  const params = new URLSearchParams(window.location.search);
  const apkvParam = Number(params.get('apkv') || '0');
  const platformParam = (params.get('platform') || '').toLowerCase();

  let storedCode = 0;
  let storedFlavor = '';
  try {
    storedCode = Number(localStorage.getItem(APK_VERSION_STORAGE_KEY) || '0');
    storedFlavor = localStorage.getItem(APK_FLAVOR_STORAGE_KEY) || '';
    if (apkvParam > 0) {
      localStorage.setItem(APK_VERSION_STORAGE_KEY, String(apkvParam));
      storedCode = apkvParam;
    }
    if (platformParam === 'android-music') {
      localStorage.setItem(APK_FLAVOR_STORAGE_KEY, 'music');
      storedFlavor = 'music';
    } else if (platformParam === 'googletv') {
      localStorage.setItem(APK_FLAVOR_STORAGE_KEY, 'tv');
      storedFlavor = 'tv';
    } else if (platformParam === 'android') {
      localStorage.setItem(APK_FLAVOR_STORAGE_KEY, 'mobile');
      storedFlavor = 'mobile';
    }
  } catch {
    storedCode = apkvParam;
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isGoogleTvApk =
    platformParam === 'googletv' ||
    storedFlavor === 'tv' ||
    /NaimCineGoogleTV|GoogleTV|Android TV|BRAVIA|AFT/i.test(ua) ||
    window.location.pathname.startsWith('/tv');

  const isMusicApk =
    !isGoogleTvApk &&
    (platformParam === 'android-music' ||
      storedFlavor === 'music' ||
      (/^\/(musica|music)(\/|$)/i.test(window.location.pathname) && apkvParam > 0));

  const isNativeWebViewUa =
    /;\s*wv\)|RiffanApk|NaimCineMobile|NaimCineGoogleTV|NaimCineMusic/i.test(ua) ||
    Boolean((window as Window & { AndroidBridge?: unknown }).AndroidBridge);

  const isAndroidMobileApk =
    !isGoogleTvApk &&
    !isMusicApk &&
    (platformParam === 'android' ||
      storedFlavor === 'mobile' ||
      apkvParam > 0 ||
      (/Android/i.test(ua) && isNativeWebViewUa));

  return {
    isAndroidMobileApk,
    isGoogleTvApk,
    isMusicApk,
    installedCode: storedCode > 0 ? storedCode : null,
  };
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
  }, 180);
  return true;
}

export interface CheckRemoteVersionOptions {
  onApkUpdate?: (info: NativeApkUpdateAvailable) => void;
  shouldDeferReload?: () => boolean;
  onDeferredUpdate?: (remoteVersion: string) => void;
}

export async function checkRemoteAppVersion(
  onApkUpdateOrOpts?: ((info: NativeApkUpdateAvailable) => void) | CheckRemoteVersionOptions
): Promise<void> {
  if (typeof window === 'undefined') return;
  const opts: CheckRemoteVersionOptions =
    typeof onApkUpdateOrOpts === 'function'
      ? { onApkUpdate: onApkUpdateOrOpts }
      : onApkUpdateOrOpts || {};

  try {
    const ctx = detectNativeApkContext();
    const platform = ctx.isGoogleTvApk
      ? 'tv'
      : ctx.isMusicApk
      ? 'music'
      : ctx.isAndroidMobileApk
      ? 'mobile'
      : 'web';
    const res = await fetch(`/api/app/latest?platform=${platform}&_=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return;
    const data = (await res.json()) as AppLatestManifest;
    const remoteWebVersion = String(data?.web?.version || data?.versionName || '').trim();
    if (!remoteWebVersion) return;

    let knownVersion = CLIENT_APP_VERSION;
    try {
      const prev = localStorage.getItem(VERSION_STORAGE_KEY);
      if (prev) {
        knownVersion = prev;
      } else {
        localStorage.setItem(VERSION_STORAGE_KEY, CLIENT_APP_VERSION);
      }
    } catch {
      // ignore
    }

    // Check if native APK shell itself needs an optional 1-tap APK upgrade
    if (ctx.installedCode && (ctx.isAndroidMobileApk || ctx.isGoogleTvApk || ctx.isMusicApk)) {
      const flavor: 'mobile' | 'tv' | 'music' = ctx.isGoogleTvApk
        ? 'tv'
        : ctx.isMusicApk
        ? 'music'
        : 'mobile';
      const targetMeta =
        flavor === 'tv' ? data.tv : flavor === 'music' ? data.music : data.mobile;
      const latestCode = Number(targetMeta?.versionCode || 0);
      if (latestCode > ctx.installedCode && targetMeta?.apkUrl && opts.onApkUpdate) {
        opts.onApkUpdate({
          flavor,
          currentCode: ctx.installedCode,
          latestCode,
          versionName: String(targetMeta.versionName || remoteWebVersion),
          apkUrl: targetMeta.apkUrl,
        });
      }
    }

    const remoteBuild = String(data?.web?.build || '').trim();
    if (remoteBuild) {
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
      } else if (remoteBuild !== prevBuild) {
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
        return;
      }
    }

    // If backend serves a newer build than currently running client bundle, auto-sync when safe
    if (remoteWebVersion !== CLIENT_APP_VERSION || remoteWebVersion !== knownVersion) {
      if (remoteWebVersion !== CLIENT_APP_VERSION) {
        if (opts.shouldDeferReload?.()) {
          opts.onDeferredUpdate?.(remoteWebVersion);
          return;
        }
        try {
          localStorage.setItem(VERSION_STORAGE_KEY, remoteWebVersion);
        } catch {
          // ignore
        }
        await clearStaleCachesAndReload();
      } else {
        try {
          localStorage.setItem(VERSION_STORAGE_KEY, remoteWebVersion);
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // Offline or transient network error; skip silently
  }
}

export async function checkForUpdatesNow(): Promise<ManualUpdateCheckResult> {
  if (typeof window === 'undefined') {
    return {
      status: 'up_to_date',
      currentVersion: CLIENT_APP_VERSION,
      remoteVersion: CLIENT_APP_VERSION,
      build: '',
    };
  }

  try {
    const ctx = detectNativeApkContext();
    const platform = ctx.isGoogleTvApk
      ? 'tv'
      : ctx.isMusicApk
      ? 'music'
      : ctx.isAndroidMobileApk
      ? 'mobile'
      : 'web';

    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
      await reg?.update().catch(() => {});
      if (reg?.waiting) {
        return {
          status: 'update_ready',
          currentVersion: CLIENT_APP_VERSION,
          remoteVersion: CLIENT_APP_VERSION,
          build: 'sw-waiting',
        };
      }
    }

    const res = await fetch(`/api/app/latest?platform=${platform}&_=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      return {
        status: 'offline',
        currentVersion: CLIENT_APP_VERSION,
        remoteVersion: CLIENT_APP_VERSION,
        build: '',
      };
    }
    const data = (await res.json()) as AppLatestManifest;
    const remoteWebVersion = String(data?.web?.version || data?.versionName || CLIENT_APP_VERSION).trim();
    const remoteBuild = String(data?.web?.build || '').trim();

    let apkUpdate: NativeApkUpdateAvailable | undefined;
    if (ctx.installedCode && (ctx.isAndroidMobileApk || ctx.isGoogleTvApk || ctx.isMusicApk)) {
      const flavor: 'mobile' | 'tv' | 'music' = ctx.isGoogleTvApk
        ? 'tv'
        : ctx.isMusicApk
        ? 'music'
        : 'mobile';
      const targetMeta =
        flavor === 'tv' ? data.tv : flavor === 'music' ? data.music : data.mobile;
      const latestCode = Number(targetMeta?.versionCode || 0);
      if (latestCode > ctx.installedCode && targetMeta?.apkUrl) {
        apkUpdate = {
          flavor,
          currentCode: ctx.installedCode,
          latestCode,
          versionName: String(targetMeta.versionName || remoteWebVersion),
          apkUrl: targetMeta.apkUrl,
        };
      }
    }

    const flavorMeta =
      platform === 'tv'
        ? data.tv
        : platform === 'music'
        ? data.music
        : platform === 'mobile'
        ? data.mobile
        : data.web;
    const changelog = String(flavorMeta?.changelog || data.web?.changelog || '').trim() || undefined;

    if (apkUpdate) {
      return {
        status: 'apk_update',
        currentVersion: CLIENT_APP_VERSION,
        remoteVersion: remoteWebVersion,
        build: remoteBuild,
        changelog,
        apkUpdate,
      };
    }

    let prevBuild = '';
    try {
      prevBuild = localStorage.getItem(BUILD_STORAGE_KEY) || '';
    } catch {
      prevBuild = '';
    }

    if (
      remoteWebVersion !== CLIENT_APP_VERSION ||
      (remoteBuild && prevBuild && remoteBuild !== prevBuild)
    ) {
      return {
        status: 'update_ready',
        currentVersion: CLIENT_APP_VERSION,
        remoteVersion: remoteWebVersion,
        build: remoteBuild,
        changelog,
      };
    }

    return {
      status: 'up_to_date',
      currentVersion: CLIENT_APP_VERSION,
      remoteVersion: remoteWebVersion,
      build: remoteBuild,
      changelog,
    };
  } catch {
    return {
      status: 'offline',
      currentVersion: CLIENT_APP_VERSION,
      remoteVersion: CLIENT_APP_VERSION,
      build: '',
    };
  }
}
