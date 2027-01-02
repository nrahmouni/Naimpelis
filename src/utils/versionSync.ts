import packageJson from '../../package.json';

// Nombre canónico de la app: "Riffan TV" con espacio, alineado con el resto
// de la superficie (manifest PWA, /api/health, TV receiver, footer).
export const CLIENT_APP_NAME = 'Riffan TV';
export const CLIENT_APP_VERSION = String(packageJson.version || '1.0.0').trim() || '1.0.0';
export const CLIENT_APP_CHANNEL = 'stable';
export const CLIENT_APK_VERSION_CODE = 100;

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
}

export function parseSemver(version: string): ParsedSemver {
  const clean = String(version || '0.0.0').trim().replace(/^v/i, '');
  const parts = clean.split('.').map((n) => parseInt(n.replace(/[^\d]/g, ''), 10) || 0);
  return {
    major: parts[0] ?? 0,
    minor: parts[1] ?? 0,
    patch: parts[2] ?? 0,
  };
}

export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;
  return 0;
}

export function formatAppVersionLabel(version = CLIENT_APP_VERSION): string {
  const clean = String(version || CLIENT_APP_VERSION).trim().replace(/^v/i, '');
  return `${CLIENT_APP_NAME} v${clean}`;
}

export function formatFooterVersionLabel(version = CLIENT_APP_VERSION): string {
  const clean = String(version || CLIENT_APP_VERSION).trim().replace(/^v/i, '');
  return `${CLIENT_APP_NAME} · v${clean}`;
}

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
  };
  mobile?: {
    versionCode?: number;
    versionName?: string;
    apkUrl?: string;
  };
  tv?: {
    versionCode?: number;
    versionName?: string;
    apkUrl?: string;
  };
  music?: {
    packageName?: string;
    versionCode?: number;
    versionName?: string;
    apkUrl?: string;
  };
}

export interface NativeApkUpdateAvailable {
  flavor: 'mobile' | 'tv' | 'music';
  currentCode: number;
  latestCode: number;
  versionName: string;
  apkUrl: string;
}

export function detectNativeApkContext(): {
  isAndroidMobileApk: boolean;
  isGoogleTvApk: boolean;
  isMusicApk: boolean;
  isNativeApkShell: boolean;
  installedCode: number | null;
} {
  if (typeof window === 'undefined') {
    return {
      isAndroidMobileApk: false,
      isGoogleTvApk: false,
      isMusicApk: false,
      isNativeApkShell: false,
      installedCode: null,
    };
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
  const hasWebViewMarker =
    /NaimCineMobile|NaimCineGoogleTV|RiffanMusic|;\s*wv\)/i.test(ua) ||
    platformParam === 'android' ||
    platformParam === 'googletv' ||
    platformParam === 'android-music' ||
    apkvParam > 0 ||
    storedCode > 0;

  const isGoogleTvApk =
    platformParam === 'googletv' ||
    storedFlavor === 'tv' ||
    /NaimCineGoogleTV|GoogleTV|Android TV|BRAVIA|AFT/i.test(ua) ||
    /^\/(?:tv|tvlg|lgtv)(?:\/|$)/i.test(window.location.pathname);

  const isMusicApk =
    !isGoogleTvApk &&
    (platformParam === 'android-music' ||
      storedFlavor === 'music' ||
      (/^\/(musica|music)(\/|$)/i.test(window.location.pathname) && apkvParam > 0));

  const isAndroidMobileApk =
    !isGoogleTvApk &&
    !isMusicApk &&
    (platformParam === 'android' ||
      storedFlavor === 'mobile' ||
      apkvParam > 0 ||
      (/Android/i.test(ua) && /;\s*wv\)|NaimCineMobile/i.test(ua)));

  const isNativeApkShell =
    hasWebViewMarker && (isAndroidMobileApk || isGoogleTvApk || isMusicApk);

  return {
    isAndroidMobileApk,
    isGoogleTvApk,
    isMusicApk,
    isNativeApkShell,
    installedCode: storedCode > 0 ? storedCode : null,
  };
}

export async function clearStaleCachesAndReload(opts?: {
  force?: boolean;
  unregisterSw?: boolean;
  bypassCooldown?: boolean;
  onBeforeReload?: () => void;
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
    // Storage restrictions must not prevent a manual update.
  }
  opts?.onBeforeReload?.();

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
  manualCheck?: boolean;
}

export interface RemoteVersionCheckResult {
  status: 'up-to-date' | 'deferred' | 'reloading' | 'offline';
  currentVersion: string;
  remoteVersion?: string;
  remoteBuild?: string;
}

export async function checkRemoteAppVersion(
  onApkUpdateOrOpts?: ((info: NativeApkUpdateAvailable) => void) | CheckRemoteVersionOptions
): Promise<RemoteVersionCheckResult> {
  if (typeof window === 'undefined') {
    return { status: 'up-to-date', currentVersion: CLIENT_APP_VERSION };
  }
  const opts: CheckRemoteVersionOptions =
    typeof onApkUpdateOrOpts === 'function'
      ? { onApkUpdate: onApkUpdateOrOpts }
      : onApkUpdateOrOpts || {};

  try {
    // Proactively nudge any existing Service Worker registration to check for updates without HTTP cache
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker
        .getRegistrations()
        .then((regs) =>
          Promise.all(
            regs.map((reg) => {
              if (reg.waiting) {
                reg.waiting.postMessage({ type: 'SKIP_WAITING' });
              }
              return reg.update().catch(() => undefined);
            })
          )
        )
        .catch(() => undefined);
    }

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
    if (!res.ok) return { status: 'offline', currentVersion: CLIENT_APP_VERSION };
    const data = (await res.json()) as AppLatestManifest;
    const remoteWebVersion = String(data?.web?.version || data?.versionName || '').trim();
    if (!remoteWebVersion) return { status: 'up-to-date', currentVersion: CLIENT_APP_VERSION };

    try {
      const prev = localStorage.getItem(VERSION_STORAGE_KEY);
      if (!prev) {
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
    const displayVersionLabel = remoteWebVersion ? `v${remoteWebVersion.replace(/^v/i, '')}` : remoteBuild;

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
          opts.onDeferredUpdate?.(displayVersionLabel);
          return {
            status: 'deferred',
            currentVersion: CLIENT_APP_VERSION,
            remoteVersion: remoteWebVersion,
            remoteBuild,
          };
        }
        const triggered = await clearStaleCachesAndReload({
          bypassCooldown: Boolean(opts.manualCheck),
          onBeforeReload: () => {
            try {
              localStorage.setItem(BUILD_STORAGE_KEY, remoteBuild);
              localStorage.setItem(VERSION_STORAGE_KEY, remoteWebVersion);
            } catch {
              // ignore
            }
          },
        });
        if (!triggered) {
          opts.onDeferredUpdate?.(displayVersionLabel);
        }
        return {
          status: triggered ? 'reloading' : 'deferred',
          currentVersion: CLIENT_APP_VERSION,
          remoteVersion: remoteWebVersion,
          remoteBuild,
        };
      }
    }

    // Semantic version check (MAJOR.MINOR.PATCH): triggers safe SW/cache invalidation on any version mismatch
    // (including legacy bundles like v3.x/v5.x resetting cleanly to stable v1.0.0)
    const semverCmp = compareSemver(remoteWebVersion, CLIENT_APP_VERSION);
    if (semverCmp !== 0) {
      if (opts.shouldDeferReload?.()) {
        opts.onDeferredUpdate?.(displayVersionLabel);
        return {
          status: 'deferred',
          currentVersion: CLIENT_APP_VERSION,
          remoteVersion: remoteWebVersion,
          remoteBuild,
        };
      }
      const triggered = await clearStaleCachesAndReload({
        bypassCooldown: Boolean(opts.manualCheck),
        onBeforeReload: () => {
          try {
            localStorage.setItem(VERSION_STORAGE_KEY, remoteWebVersion);
            if (remoteBuild) localStorage.setItem(BUILD_STORAGE_KEY, remoteBuild);
          } catch {
            // ignore
          }
        },
      });
      if (!triggered) {
        opts.onDeferredUpdate?.(displayVersionLabel);
      }
      return {
        status: triggered ? 'reloading' : 'deferred',
        currentVersion: CLIENT_APP_VERSION,
        remoteVersion: remoteWebVersion,
        remoteBuild,
      };
    }

    try {
      localStorage.setItem(VERSION_STORAGE_KEY, CLIENT_APP_VERSION);
    } catch {
      // ignore
    }
    return {
      status: 'up-to-date',
      currentVersion: CLIENT_APP_VERSION,
      remoteVersion: remoteWebVersion,
      remoteBuild,
    };
  } catch {
    return { status: 'offline', currentVersion: CLIENT_APP_VERSION };
  }
}
