export type OsNotificationPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export interface PushPlatformCapabilities {
  isIOS: boolean;
  isAndroid: boolean;
  isStandalone: boolean;
  isAndroidApkWebView: boolean;
  isInAppIframe: boolean;
  requiresHomeScreenInstall: boolean;
  supportsWebPush: boolean;
}

export function detectPushPlatform(): PushPlatformCapabilities {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isIOS: false,
      isAndroid: false,
      isStandalone: false,
      isAndroidApkWebView: false,
      isInAppIframe: false,
      requiresHomeScreenInstall: false,
      supportsWebPush: false,
    };
  }
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1);
  const isAndroid = /Android/i.test(ua);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  const isAndroidApkWebView = /RiffanTV-APK|RiffanMusic-APK|; wv\)/i.test(ua);
  let isInAppIframe = false;
  try {
    isInAppIframe = window.self !== window.top;
  } catch {
    isInAppIframe = true;
  }
  const requiresHomeScreenInstall = isIOS && !isStandalone;
  const supportsWebPush =
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    !requiresHomeScreenInstall;

  return {
    isIOS,
    isAndroid,
    isStandalone,
    isAndroidApkWebView,
    isInAppIframe,
    requiresHomeScreenInstall,
    supportsWebPush,
  };
}
