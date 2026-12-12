import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  clearSubscriptionsForTesting,
  getOrInitVapidKeys,
  getSubscriptionCountForTesting,
  isAllowedPushEndpoint,
  isCategoryAllowedByPrefs,
  normalizePushPrefs,
  removePushSubscriptionByEndpoint,
  upsertPushSubscription,
  validateWebPushSubscription,
} from './pushNotificationService';

test('isAllowedPushEndpoint accepts trusted Android FCM and Apple iOS APNs push endpoints', () => {
  assert.equal(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/abc123token'), true);
  assert.equal(isAllowedPushEndpoint('https://web.push.apple.com/QBa3v9_ios_push_token'), true);
  assert.equal(isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/xyz'), true);
  assert.equal(isAllowedPushEndpoint('https://wns2-par02p.notify.windows.com/w/?token=123'), true);
});

test('isAllowedPushEndpoint blocks SSRF, localhost, private IPs, and non-HTTPS URLs', () => {
  assert.equal(isAllowedPushEndpoint('http://fcm.googleapis.com/fcm/send/abc'), false);
  assert.equal(isAllowedPushEndpoint('https://127.0.0.1/push'), false);
  assert.equal(isAllowedPushEndpoint('https://localhost:3000/api/health'), false);
  assert.equal(isAllowedPushEndpoint('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isAllowedPushEndpoint('https://evil-attacker.example.com/webhook'), false);
  assert.equal(isAllowedPushEndpoint('https://fcm.googleapis.com:8443/fcm/send/abc'), false);
});

test('validateWebPushSubscription validates keys and rejects malformed payloads', () => {
  const valid = validateWebPushSubscription({
    endpoint: 'https://web.push.apple.com/QBa3v9_ios_push_token',
    keys: {
      p256dh: 'BOr7vN8J_valid_base64url_public_key_material_0123456789abcdef',
      auth: 'validAuthSecret1234',
    },
  });
  assert.ok(valid);
  assert.equal(valid?.endpoint, 'https://web.push.apple.com/QBa3v9_ios_push_token');

  assert.equal(
    validateWebPushSubscription({
      endpoint: 'https://evil.com/hook',
      keys: {
        p256dh: 'BOr7vN8J_valid_base64url_public_key_material_0123456789abcdef',
        auth: 'validAuthSecret1234',
      },
    }),
    null
  );
  assert.equal(
    validateWebPushSubscription({
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      keys: { p256dh: 'short', auth: '123' },
    }),
    null
  );
});

test('getOrInitVapidKeys returns valid P-256 VAPID keys and subscription store upserts/deletes cleanly', () => {
  clearSubscriptionsForTesting();
  const keys = getOrInitVapidKeys();
  assert.ok(keys.publicKey.length >= 60);
  assert.ok(keys.privateKey.length >= 30);

  const sub = validateWebPushSubscription({
    endpoint: 'https://fcm.googleapis.com/fcm/send/test-device-1',
    keys: {
      p256dh: 'BOr7vN8J_valid_base64url_public_key_material_0123456789abcdef',
      auth: 'validAuthSecret1234',
    },
  })!;

  upsertPushSubscription({
    subscription: sub,
    userId: 'user-1',
    friendCode: '#ab12cd',
    platform: 'android',
    standalone: true,
    prefs: { invites: true, football: false },
  });
  assert.equal(getSubscriptionCountForTesting(), 1);

  assert.equal(
    isCategoryAllowedByPrefs('football', normalizePushPrefs({ invites: true, football: false })),
    false
  );
  assert.equal(
    isCategoryAllowedByPrefs('invite', normalizePushPrefs({ invites: true, football: false })),
    true
  );

  assert.equal(removePushSubscriptionByEndpoint(sub.endpoint), true);
  assert.equal(getSubscriptionCountForTesting(), 0);
});
