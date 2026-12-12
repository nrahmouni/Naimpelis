import type { AppLanguage, NotificationPreferences } from '../types';
import { pickLang } from './i18n';
import { detectPushPlatform, type OsNotificationPermission } from './webPushHelpers';

export function getNotificationPermissionState(): OsNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  const p = Notification.permission;
  if (p === 'granted' || p === 'denied' || p === 'default') return p;
  return 'unsupported';
}

export interface PushIdentityParams {
  userId: string;
  friendCode?: string;
  lang: AppLanguage;
  preferences?: NotificationPreferences;
}

export interface EnablePushResult {
  ok: boolean;
  permission: OsNotificationPermission;
  reason?: 'requires_ios_homescreen' | 'blocked_by_iframe' | 'permission_denied' | 'unsupported';
}

export async function enableSystemPushNotifications(
  params: PushIdentityParams
): Promise<EnablePushResult> {
  const caps = detectPushPlatform();
  if (caps.requiresHomeScreenInstall) {
    return {
      ok: false,
      permission: getNotificationPermissionState(),
      reason: 'requires_ios_homescreen',
    };
  }
  if (caps.isInAppIframe) {
    return {
      ok: false,
      permission: getNotificationPermissionState(),
      reason: 'blocked_by_iframe',
    };
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { ok: false, permission: 'unsupported', reason: 'unsupported' };
  }

  let permission: OsNotificationPermission = getNotificationPermissionState();
  if (permission === 'default') {
    try {
      const requested = await Notification.requestPermission();
      permission = requested === 'granted' || requested === 'denied' ? requested : 'default';
    } catch {
      permission = 'denied';
    }
  }

  if (permission !== 'granted') {
    return { ok: false, permission, reason: 'permission_denied' };
  }

  await syncPushSubscriptionIdentity(params);
  return { ok: true, permission };
}

export async function disableSystemPushNotifications(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) {
      await fetch('/api/push/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      }).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
  } catch {
    // ignore push unsubscribe errors
  }
}

export async function syncPushSubscriptionIdentity(params: PushIdentityParams): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  if (getNotificationPermissionState() !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) return;
    await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: sub.toJSON(),
        userId: params.userId,
        friendCode: params.friendCode,
        lang: params.lang,
        preferences: params.preferences,
      }),
    }).catch(() => {});
  } catch {
    // ignore background sync failures
  }
}

export async function sendServerOrLocalTestNotification(
  lang: AppLanguage
): Promise<{ deliveredVia: 'web-push' | 'local-os' | 'in-app' }> {
  const title = 'RiffanTV';
  const body = pickLang(lang, {
    es: 'Notificaciones activas en este dispositivo.',
    ca: 'Notificacions actives en aquest dispositiu.',
    en: 'Notifications are active on this device.',
    zh: '此设备已启用通知。',
    rif: 'L’ixbarat xeddment di l’ajhiza-ya.',
  });

  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, icon: '/favicon.ico' });
      return { deliveredVia: 'local-os' };
    } catch {
      // fall through
    }
  }
  return { deliveredVia: 'in-app' };
}
