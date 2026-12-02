/* RiffanTV Cross-Platform Web Push Service Worker Handler (Android + iOS Apple PWA 16.4+) */
/* eslint-disable no-restricted-globals */

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      let payload = {
        title: 'RiffanTV',
        body: 'Tienes una nueva notificación.',
        category: 'system',
        url: '/',
        roomId: '',
        tag: 'riffantv-alert',
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        renotify: true,
        actions: [],
      };

      if (event.data) {
        try {
          const parsed = event.data.json();
          if (parsed && typeof parsed === 'object') {
            payload = { ...payload, ...parsed };
          }
        } catch {
          try {
            const text = event.data.text();
            if (text) payload.body = text;
          } catch {
            // keep default body
          }
        }
      }

      const targetUrl =
        payload.url ||
        (payload.roomId ? `/?room=${encodeURIComponent(String(payload.roomId))}` : '/');

      const notifOptions = {
        body: String(payload.body || '').slice(0, 260),
        icon: payload.icon || '/pwa-192x192.png',
        badge: payload.badge || '/pwa-192x192.png',
        tag: payload.tag || `riffan-${payload.category || 'alert'}`,
        renotify: Boolean(payload.renotify ?? true),
        vibrate: [140, 60, 140],
        data: {
          url: targetUrl,
          roomId: payload.roomId || '',
          category: payload.category || 'system',
        },
      };

      if (Array.isArray(payload.actions) && payload.actions.length > 0) {
        notifOptions.actions = payload.actions.slice(0, 2);
      }

      await self.registration.showNotification(
        String(payload.title || 'RiffanTV').slice(0, 120),
        notifOptions
      );
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const targetPath =
    typeof data.url === 'string' && data.url.startsWith('/')
      ? data.url
      : data.roomId
        ? `/?room=${encodeURIComponent(String(data.roomId))}`
        : '/';
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      for (const client of windowClients) {
        if (client.url && client.url.startsWith(self.location.origin)) {
          try {
            if ('focus' in client) {
              await client.focus();
            }
            client.postMessage({
              type: 'RIFFAN_NOTIFICATION_CLICK',
              url: targetPath,
              roomId: data.roomId || '',
              category: data.category || 'system',
            });
            return;
          } catch {
            // try next or openWindow
          }
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keyRes = await fetch('/api/push/vapid-public-key');
        if (!keyRes.ok) return;
        const keyJson = await keyRes.json();
        const publicKey = keyJson && keyJson.publicKey;
        if (!publicKey) return;

        const padding = '='.repeat((4 - (publicKey.length % 4)) % 4);
        const base64 = (publicKey + padding).replace(/-/g, '+').replace(/_/g, '/');
        const rawData = self.atob(base64);
        const outputArray = new Uint8Array(rawData.length);
        for (let i = 0; i < rawData.length; i += 1) {
          outputArray[i] = rawData.charCodeAt(i);
        }

        const newSub = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: outputArray,
        });

        await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: newSub.toJSON() }),
        });
      } catch {
        // Silent retry on next app open
      }
    })()
  );
});
