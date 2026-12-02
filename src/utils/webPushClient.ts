import type { AppLanguage, AppNotificationItem, NotificationPreferences } from '../types';
import {
  type OsNotificationPermission,
  detectPushPlatform,
  urlBase64ToUint8Array,
} from './webPushHelpers';

export interface PushEnableResult {
  ok: boolean;
  permission: OsNotificationPermission;
  endpoint?: string;
  reason?:
    | 'requires_ios_homescreen'
    | 'blocked_by_iframe'
    | 'unsupported'
    | 'permission_denied'
    | 'permission_dismissed'
    | 'sw_unavailable'
    | 'vapid_error'
    | 'subscribe_error';
}

export function getNotificationPermissionState(): OsNotificationPermission {
  if (typeof window === 'undefined' || typeof window.Notification === 'undefined') {
    return 'unsupported';
  }
  return window.Notification.permission as OsNotificationPermission;
}

export async function ensurePushServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (!existing) {
      await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    }
    const readyPromise = navigator.serviceWorker.ready;
    const timeoutPromise = new Promise<null>((resolve) => {
      window.setTimeout(() => resolve(null), 4000);
    });
    const reg = await Promise.race([readyPromise, timeoutPromise]);
    return reg || existing || null;
  } catch {
    return null;
  }
}

export async function getActivePushEndpoint(): Promise<string | null> {
  if (typeof window === 'undefined' || !('PushManager' in window)) return null;
  try {
    const reg = await ensurePushServiceWorker();
    if (!reg?.pushManager) return null;
    const sub = await reg.pushManager.getSubscription();
    return sub?.endpoint || null;
  } catch {
    return null;
  }
}

export async function enableSystemPushNotifications(params: {
  userId?: string;
  friendCode?: string;
  lang: AppLanguage;
  preferences: NotificationPreferences;
}): Promise<PushEnableResult> {
  const caps = detectPushPlatform();

  if (caps.requiresHomeScreenInstall) {
    return { ok: false, permission: 'unsupported', reason: 'requires_ios_homescreen' };
  }
  if (!caps.supportsNotificationApi) {
    return {
      ok: false,
      permission: 'unsupported',
      reason: caps.isInAppIframe ? 'blocked_by_iframe' : 'unsupported',
    };
  }

  let permission: OsNotificationPermission = getNotificationPermissionState();
  if (permission === 'default') {
    try {
      // Must be triggered directly inside user click/tap for iOS Safari & Android Chrome
      permission = (await window.Notification.requestPermission()) as OsNotificationPermission;
    } catch {
      return {
        ok: false,
        permission: getNotificationPermissionState(),
        reason: caps.isInAppIframe ? 'blocked_by_iframe' : 'permission_denied',
      };
    }
  }

  if (permission === 'denied') {
    return {
      ok: false,
      permission: 'denied',
      reason: caps.isInAppIframe ? 'blocked_by_iframe' : 'permission_denied',
    };
  }
  if (permission !== 'granted') {
    return { ok: false, permission, reason: 'permission_dismissed' };
  }

  const reg = await ensurePushServiceWorker();
  if (!reg) {
    return { ok: true, permission: 'granted', reason: 'sw_unavailable' };
  }

  if (!('PushManager' in window) || !reg.pushManager) {
    // Notification API granted without PushManager (e.g. restricted desktop/browser shell)
    return { ok: true, permission: 'granted' };
  }

  try {
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const keyRes = await fetch('/api/push/vapid-public-key');
      if (!keyRes.ok) {
        return { ok: true, permission: 'granted', reason: 'vapid_error' };
      }
      const keyData = (await keyRes.json()) as { publicKey?: string };
      if (!keyData.publicKey) {
        return { ok: true, permission: 'granted', reason: 'vapid_error' };
      }
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
      });
    }

    const jsonSub = sub.toJSON();
    await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: jsonSub,
        userId: params.userId,
        friendCode: params.friendCode,
        platform: caps.os,
        standalone: caps.isStandalone,
        lang: params.lang,
        prefs: {
          invites: params.preferences.invites,
          football: params.preferences.football,
          series: params.preferences.series,
          updates: params.preferences.updates,
        },
      }),
    });

    return { ok: true, permission: 'granted', endpoint: sub.endpoint };
  } catch {
    // Permission was still granted, so local SW notifications continue to work even if PushManager rejects (e.g. Chromium headless without FCM)
    return { ok: true, permission: 'granted', reason: 'subscribe_error' };
  }
}

export async function disableSystemPushNotifications(): Promise<void> {
  try {
    const reg = await ensurePushServiceWorker();
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) {
      const endpoint = sub.endpoint;
      await sub.unsubscribe().catch(() => {});
      await fetch('/api/push/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint }),
      }).catch(() => {});
    }
  } catch {
    // ignore
  }
}

export async function syncPushSubscriptionIdentity(params: {
  userId?: string;
  friendCode?: string;
  lang: AppLanguage;
  preferences: NotificationPreferences;
}): Promise<void> {
  if (getNotificationPermissionState() !== 'granted') return;
  try {
    const caps = detectPushPlatform();
    const reg = await ensurePushServiceWorker();
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) return;
    await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: sub.toJSON(),
        userId: params.userId,
        friendCode: params.friendCode,
        platform: caps.os,
        standalone: caps.isStandalone,
        lang: params.lang,
        prefs: {
          invites: params.preferences.invites,
          football: params.preferences.football,
          series: params.preferences.series,
          updates: params.preferences.updates,
        },
      }),
    });
  } catch {
    // ignore background sync failures
  }
}

export async function showLocalOsNotification(item: {
  title: string;
  body: string;
  category: AppNotificationItem['category'];
  roomId?: string;
  tag?: string;
  actionLabel?: string;
}): Promise<boolean> {
  if (getNotificationPermissionState() !== 'granted') return false;

  const targetUrl = item.roomId ? `/?room=${encodeURIComponent(item.roomId)}` : '/';
  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean; actions?: Array<{ action: string; title: string }> } = {
    body: item.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: item.tag || `riffan-${item.category}`,
    renotify: true,
    vibrate: [140, 60, 140],
    data: {
      url: targetUrl,
      roomId: item.roomId || '',
      category: item.category,
    },
  };

  if (item.actionLabel) {
    options.actions = [{ action: 'open', title: item.actionLabel }];
  }

  try {
    const reg = await ensurePushServiceWorker();
    if (reg?.showNotification) {
      await reg.showNotification(item.title, options);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const notif = new window.Notification(item.title, {
      body: item.body,
      icon: '/pwa-192x192.png',
      tag: options.tag,
    });
    notif.onclick = () => {
      window.focus();
      if (item.roomId) {
        window.dispatchEvent(
          new CustomEvent('riffan:notification-click', {
            detail: { url: targetUrl, roomId: item.roomId, category: item.category },
          })
        );
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

export async function sendServerOrLocalTestNotification(lang: AppLanguage): Promise<{
  deliveredVia: 'web-push' | 'local-os' | 'in-app';
}> {
  const endpoint = await getActivePushEndpoint();
  if (endpoint) {
    try {
      const res = await fetch('/api/push/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint, lang }),
      });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; sent?: number };
        if (data?.ok && (data.sent || 0) > 0) {
          return { deliveredVia: 'web-push' };
        }
      }
    } catch {
      // Fallback to local OS notification
    }
  }

  const title =
    lang === 'en'
      ? 'RiffanTV · Notifications ready'
      : lang === 'ca'
        ? 'RiffanTV · Notificacions actives'
        : 'RiffanTV · Notificaciones activas';
  const body =
    lang === 'en'
      ? 'Watch-party invites, live football alerts and new episodes are enabled on this device.'
      : lang === 'ca'
        ? 'Invitacions de sala, futbol en directe i nous episodis activats en aquest dispositiu.'
        : 'Invitaciones de sala, fútbol en directo y nuevos episodios activados en este dispositivo.';

  const shownOs = await showLocalOsNotification({
    title,
    body,
    category: 'system',
    tag: 'riffan-test-local',
  });

  return { deliveredVia: shownOs ? 'local-os' : 'in-app' };
}
