import type { AppNotificationItem, NotificationPreferences } from '../types';

export type OsNotificationPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export interface PushPlatformCapabilities {
  os: 'ios' | 'android' | 'desktop';
  isIOS: boolean;
  isAndroid: boolean;
  isStandalone: boolean;
  isIosSafariBrowser: boolean;
  isInAppIframe: boolean;
  isAndroidApkWebView: boolean;
  supportsNotificationApi: boolean;
  supportsServiceWorker: boolean;
  supportsPushManager: boolean;
  requiresHomeScreenInstall: boolean;
  canEnableOsPush: boolean;
}

export interface PlatformProbeInput {
  userAgent?: string;
  maxTouchPoints?: number;
  standaloneNavigator?: boolean;
  displayModeStandalone?: boolean;
  inIframe?: boolean;
  hasNotification?: boolean;
  hasServiceWorker?: boolean;
  hasPushManager?: boolean;
}

export function detectPushPlatform(input?: PlatformProbeInput): PushPlatformCapabilities {
  const ua = (
    input?.userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  ).trim();
  const uaLower = ua.toLowerCase();

  const maxTouchPoints =
    input?.maxTouchPoints ??
    (typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0);

  const isIPadOsDesktopUa = /macintosh/.test(uaLower) && maxTouchPoints > 1;
  const isIOS = /iphone|ipad|ipod/.test(uaLower) || isIPadOsDesktopUa;
  const isAndroid = /android/.test(uaLower);
  const os: 'ios' | 'android' | 'desktop' = isIOS ? 'ios' : isAndroid ? 'android' : 'desktop';

  const standaloneNav =
    input?.standaloneNavigator ??
    (typeof navigator !== 'undefined' &&
      (navigator as unknown as { standalone?: boolean }).standalone === true);

  const displayStandalone =
    input?.displayModeStandalone ??
    (typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches);

  const isStandalone = Boolean(standaloneNav || displayStandalone);

  const isInAppIframe =
    input?.inIframe ??
    (typeof window !== 'undefined' &&
      (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })());

  const isAndroidApkWebView =
    isAndroid &&
    (/\bwv\b/.test(uaLower) || /; wv\)/i.test(ua) || /riffanandroid/i.test(uaLower));

  const supportsNotificationApi =
    input?.hasNotification ??
    (typeof window !== 'undefined' && typeof window.Notification !== 'undefined');

  const supportsServiceWorker =
    input?.hasServiceWorker ??
    (typeof navigator !== 'undefined' && 'serviceWorker' in navigator);

  const supportsPushManager =
    input?.hasPushManager ??
    (typeof window !== 'undefined' && 'PushManager' in window);

  // On Apple iOS 16.4+, Web Push only works when launched from the Home Screen (standalone mode).
  const isIosSafariBrowser = isIOS && !isStandalone;
  const requiresHomeScreenInstall = isIOS && !isStandalone;

  const canEnableOsPush =
    supportsNotificationApi &&
    supportsServiceWorker &&
    !isAndroidApkWebView &&
    !(isIOS && !isStandalone);

  return {
    os,
    isIOS,
    isAndroid,
    isStandalone,
    isIosSafariBrowser,
    isInAppIframe,
    isAndroidApkWebView,
    supportsNotificationApi,
    supportsServiceWorker,
    supportsPushManager,
    requiresHomeScreenInstall,
    canEnableOsPush,
  };
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const clean = String(base64String || '').trim();
  const padding = '='.repeat((4 - (clean.length % 4)) % 4);
  const base64 = (clean + padding).replace(/-/g, '+').replace(/_/g, '/');

  const binaryStr =
    typeof atob === 'function'
      ? atob(base64)
      : Buffer.from(base64, 'base64').toString('binary');

  const buffer = new ArrayBuffer(binaryStr.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < binaryStr.length; i += 1) {
    outputArray[i] = binaryStr.charCodeAt(i);
  }
  return outputArray;
}

export function shouldDispatchOsNotification(params: {
  category: AppNotificationItem['category'];
  preferences: NotificationPreferences;
  permission: OsNotificationPermission;
  isQuietHours: boolean;
  visibilityState?: DocumentVisibilityState | string;
  forceOs?: boolean;
}): boolean {
  const { category, preferences, permission, isQuietHours, visibilityState, forceOs } = params;
  if (permission !== 'granted') return false;
  if (preferences.osPushEnabled === false) return false;
  if (isQuietHours && !forceOs) return false;

  if (category === 'invite' && !preferences.invites) return false;
  if (category === 'football' && !preferences.football) return false;
  if (category === 'series' && !preferences.series) return false;
  if (category === 'update' && !preferences.updates) return false;

  if (forceOs) return true;
  // When user is actively looking at the app, in-app banners handle UI; OS notification wakes background tabs/PWA
  return visibilityState === 'hidden' || category === 'invite';
}
