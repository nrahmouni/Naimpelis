import { test } from 'vitest';
import assert from 'node:assert/strict';
import type { NotificationPreferences } from '../types';
import {
  detectPushPlatform,
  shouldDispatchOsNotification,
  urlBase64ToUint8Array,
} from './webPushHelpers';

const BASE_PREFS: NotificationPreferences = {
  invites: true,
  football: true,
  series: false,
  updates: true,
  soundEnabled: true,
  quietHoursEnabled: false,
  quietStart: '23:00',
  quietEnd: '08:00',
  osPushEnabled: true,
};

test('detectPushPlatform detects iOS Safari tab as requiring Home Screen install', () => {
  const caps = detectPushPlatform({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    maxTouchPoints: 5,
    standaloneNavigator: false,
    displayModeStandalone: false,
    inIframe: false,
    hasNotification: false,
    hasServiceWorker: true,
    hasPushManager: false,
  });

  assert.equal(caps.os, 'ios');
  assert.equal(caps.isIOS, true);
  assert.equal(caps.isStandalone, false);
  assert.equal(caps.isIosSafariBrowser, true);
  assert.equal(caps.requiresHomeScreenInstall, true);
  assert.equal(caps.canEnableOsPush, false);
});

test('detectPushPlatform enables OS push for installed iOS Standalone PWA (16.4+)', () => {
  const caps = detectPushPlatform({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
    maxTouchPoints: 5,
    standaloneNavigator: true,
    displayModeStandalone: true,
    inIframe: false,
    hasNotification: true,
    hasServiceWorker: true,
    hasPushManager: true,
  });

  assert.equal(caps.os, 'ios');
  assert.equal(caps.isStandalone, true);
  assert.equal(caps.requiresHomeScreenInstall, false);
  assert.equal(caps.canEnableOsPush, true);
});

test('detectPushPlatform detects Android Chrome browser vs Android APK WebView', () => {
  const chromeAndroid = detectPushPlatform({
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
    maxTouchPoints: 5,
    standaloneNavigator: false,
    displayModeStandalone: false,
    inIframe: false,
    hasNotification: true,
    hasServiceWorker: true,
    hasPushManager: true,
  });
  assert.equal(chromeAndroid.os, 'android');
  assert.equal(chromeAndroid.isAndroidApkWebView, false);
  assert.equal(chromeAndroid.canEnableOsPush, true);

  const webViewAndroid = detectPushPlatform({
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.0.0 Mobile Safari/537.36',
    maxTouchPoints: 5,
    standaloneNavigator: false,
    displayModeStandalone: false,
    inIframe: false,
    hasNotification: false,
    hasServiceWorker: false,
    hasPushManager: false,
  });
  assert.equal(webViewAndroid.isAndroidApkWebView, true);
  assert.equal(webViewAndroid.canEnableOsPush, false);
});

test('urlBase64ToUint8Array decodes VAPID base64url keys accurately', () => {
  const bytes = urlBase64ToUint8Array('SGVsbG8td29ybGQ_');
  assert.equal(bytes.length, 12);
  assert.equal(bytes[0], 72); // 'H'
  assert.equal(bytes[1], 101); // 'e'
});

test('shouldDispatchOsNotification respects permission, quiet hours, categories, and background visibility', () => {
  assert.equal(
    shouldDispatchOsNotification({
      category: 'football',
      preferences: BASE_PREFS,
      permission: 'granted',
      isQuietHours: false,
      visibilityState: 'hidden',
    }),
    true
  );

  // Disabled category
  assert.equal(
    shouldDispatchOsNotification({
      category: 'series',
      preferences: BASE_PREFS,
      permission: 'granted',
      isQuietHours: false,
      visibilityState: 'hidden',
    }),
    false
  );

  // Quiet hours blocks non-forced notifications
  assert.equal(
    shouldDispatchOsNotification({
      category: 'football',
      preferences: BASE_PREFS,
      permission: 'granted',
      isQuietHours: true,
      visibilityState: 'hidden',
    }),
    false
  );

  // Forced test notification bypasses quiet hours & foreground state when granted
  assert.equal(
    shouldDispatchOsNotification({
      category: 'system',
      preferences: BASE_PREFS,
      permission: 'granted',
      isQuietHours: true,
      visibilityState: 'visible',
      forceOs: true,
    }),
    true
  );
});
