export const CLIENT_APP_VERSION = '6.0.0';
export const CLIENT_APK_VERSION_CODE = 600;

export type NativeApkFlavor = 'mobile' | 'tv' | 'music';

export interface NativeApkUpdateAvailable {
  flavor: NativeApkFlavor;
  versionName: string;
  versionCode: number;
  apkUrl: string;
  releaseNotes?: string;
}

export interface NativeApkContext {
  isNativeApkShell: boolean;
  isAndroidMobileApk: boolean;
  isGoogleTvApk: boolean;
  isMusicApk: boolean;
  flavor: NativeApkFlavor | null;
  versionCode: number;
}

export function detectNativeApkContext(): NativeApkContext {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return {
      isNativeApkShell: false,
      isAndroidMobileApk: false,
      isGoogleTvApk: false,
      isMusicApk: false,
      flavor: null,
      versionCode: CLIENT_APK_VERSION_CODE,
    };
  }
  const ua = navigator.userAgent || '';
  const params = new URLSearchParams(window.location.search);
  const isGoogleTvApk = /RiffanTV-TV-APK|RiffanTV\/TV/i.test(ua) || params.get('apkFlavor') === 'tv';
  const isMusicApk = /RiffanMusic-APK|RiffanMusic/i.test(ua) || params.get('apkFlavor') === 'music';
  const isAndroidMobileApk =
    (/RiffanTV-APK|RiffanTV\/Mobile/i.test(ua) || params.get('apkFlavor') === 'mobile') &&
    !isGoogleTvApk &&
    !isMusicApk;
  const isNativeApkShell = isGoogleTvApk || isMusicApk || isAndroidMobileApk;
  const codeMatch = ua.match(/Riffan(?:TV|Music)[^/]*\/(\d+)/i);
  const versionCode = codeMatch ? Number(codeMatch[1]) || CLIENT_APK_VERSION_CODE : CLIENT_APK_VERSION_CODE;
  const flavor: NativeApkFlavor | null = isGoogleTvApk
    ? 'tv'
    : isMusicApk
    ? 'music'
    : isAndroidMobileApk
    ? 'mobile'
    : null;

  return {
    isNativeApkShell,
    isAndroidMobileApk,
    isGoogleTvApk,
    isMusicApk,
    flavor,
    versionCode,
  };
}

const RELOAD_COOLDOWN_KEY = 'riffan_cache_reload_ts_v1';

export interface ClearCacheReloadOptions {
  force?: boolean;
  unregisterSw?: boolean;
  bypassCooldown?: boolean;
}

export async function clearStaleCachesAndReload(
  options: ClearCacheReloadOptions = {}
): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if (!options.bypassCooldown && !options.force) {
      const lastTs = Number(sessionStorage.getItem(RELOAD_COOLDOWN_KEY) || '0');
      if (lastTs > 0 && Date.now() - lastTs < 15_000) {
        return;
      }
    }
    sessionStorage.setItem(RELOAD_COOLDOWN_KEY, String(Date.now()));
  } catch {
    // ignore storage failures
  }

  try {
    if (options.unregisterSw !== false && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
    }
  } catch {
    // ignore SW failures
  }

  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)));
    }
  } catch {
    // ignore Cache API failures
  }

  const url = new URL(window.location.href);
  url.searchParams.set('_v', String(Date.now()));
  window.location.replace(url.toString());
}

export interface CheckRemoteVersionOptions {
  onApkUpdate?: (update: NativeApkUpdateAvailable | null) => void;
  shouldDeferReload?: () => boolean;
  onDeferredUpdate?: (remoteVersion: string) => void;
}

interface RemoteVersionPayload {
  version?: string;
  apkVersionCode?: number;
  apkVersionName?: string;
  apkUrl?: string;
  tvApkUrl?: string;
  musicApkUrl?: string;
}

export async function checkRemoteAppVersion(
  options: CheckRemoteVersionOptions = {}
): Promise<void> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    if (!res.ok) return;
    const data = (await res.json()) as RemoteVersionPayload;
    const remoteVer = typeof data.version === 'string' ? data.version.trim() : '';
    if (remoteVer && remoteVer !== CLIENT_APP_VERSION) {
      if (options.shouldDeferReload?.()) {
        options.onDeferredUpdate?.(remoteVer);
      }
    }

    const nativeCtx = detectNativeApkContext();
    if (
      nativeCtx.isNativeApkShell &&
      nativeCtx.flavor &&
      typeof data.apkVersionCode === 'number' &&
      data.apkVersionCode > nativeCtx.versionCode
    ) {
      const apkUrl =
        nativeCtx.flavor === 'tv'
          ? data.tvApkUrl || `/RIFFAN-TV-TV.apk?v=${data.apkVersionCode}`
          : nativeCtx.flavor === 'music'
          ? data.musicApkUrl || `/RIFFAN-MUSIC.apk?v=${data.apkVersionCode}`
          : data.apkUrl || `/RIFFAN-TV.apk?v=${data.apkVersionCode}`;
      options.onApkUpdate?.({
        flavor: nativeCtx.flavor,
        versionName: data.apkVersionName || remoteVer || CLIENT_APP_VERSION,
        versionCode: data.apkVersionCode,
        apkUrl,
      });
    }
  } catch {
    // ignore offline/network errors during background version check
  }
}
