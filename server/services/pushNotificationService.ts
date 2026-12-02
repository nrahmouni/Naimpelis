import crypto from 'crypto';
import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import type webpushTypes from 'web-push';
import { ENV, ROOT_DIR } from '../config/env.ts';
import { logger } from '../utils/logger.ts';
import { loadDistributedKey, saveDistributedKey } from './distributedStore.ts';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof webpushTypes;

export type PushPlatform = 'android' | 'ios' | 'desktop' | 'unknown';
export type PushCategory = 'invite' | 'football' | 'series' | 'update' | 'system';

export interface PushCategoryPreferences {
  invites: boolean;
  football: boolean;
  series: boolean;
  updates: boolean;
}

export interface WebPushSubscriptionPayload {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface StoredPushSubscription {
  id: string;
  userId?: string;
  friendCode?: string;
  platform: PushPlatform;
  standalone: boolean;
  lang: string;
  subscription: WebPushSubscriptionPayload;
  prefs: PushCategoryPreferences;
  createdAt: number;
  updatedAt: number;
}

export interface PushNotificationPayload {
  category: PushCategory;
  title: string;
  body: string;
  url?: string;
  roomId?: string;
  tag?: string;
  icon?: string;
  badge?: string;
  renotify?: boolean;
  actions?: Array<{ action: string; title: string }>;
}

interface VapidKeyPair {
  publicKey: string;
  privateKey: string;
  subject: string;
}

const CACHE_DIR = path.join(ROOT_DIR, '.cache');
const VAPID_KEYS_FILE = path.join(CACHE_DIR, 'vapid-keys.json');
const SUBSCRIPTIONS_FILE = path.join(CACHE_DIR, 'push-subscriptions.json');
const MAX_STORED_SUBSCRIPTIONS = 2500;

const ALLOWED_PUSH_EXACT_HOSTS = new Set([
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'updates-autopush.stage.mozaws.net',
  'updates-autopush.dev.mozaws.net',
]);

const ALLOWED_PUSH_SUFFIXES = [
  '.push.apple.com',
  '.notify.windows.com',
  '.push.samsungosp.com',
  '.push.opera.com',
];

const BASE64URL_RE = /^[A-Za-z0-9\-_]+={0,2}$/;

/**
 * Validates that a Web Push subscription endpoint is HTTPS and belongs to a known browser push service
 * (FCM for Android/Chrome, Apple APNs web.push.apple.com for iOS/macOS Safari, Mozilla Autopush, WNS, etc.).
 * Prevents SSRF attacks via forged subscription endpoints.
 */
export function isAllowedPushEndpoint(rawEndpoint: string): boolean {
  const endpoint = String(rawEndpoint || '').trim();
  if (!endpoint || endpoint.length > 2048) return false;

  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== '443') return false;

  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) {
    return false;
  }

  if (ALLOWED_PUSH_EXACT_HOSTS.has(host)) return true;
  return ALLOWED_PUSH_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);
}

export function validateWebPushSubscription(raw: unknown): WebPushSubscriptionPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as {
    endpoint?: unknown;
    expirationTime?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown };
  };

  const endpoint = typeof candidate.endpoint === 'string' ? candidate.endpoint.trim() : '';
  if (!isAllowedPushEndpoint(endpoint)) return null;

  const p256dh = typeof candidate.keys?.p256dh === 'string' ? candidate.keys.p256dh.trim() : '';
  const auth = typeof candidate.keys?.auth === 'string' ? candidate.keys.auth.trim() : '';

  if (
    p256dh.length < 32 ||
    p256dh.length > 256 ||
    !BASE64URL_RE.test(p256dh) ||
    auth.length < 12 ||
    auth.length > 128 ||
    !BASE64URL_RE.test(auth)
  ) {
    return null;
  }

  const expirationTime =
    typeof candidate.expirationTime === 'number' && Number.isFinite(candidate.expirationTime)
      ? candidate.expirationTime
      : null;

  return {
    endpoint,
    expirationTime,
    keys: { p256dh, auth },
  };
}

export function normalizePushPrefs(raw: unknown): PushCategoryPreferences {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    invites: src.invites !== false,
    football: src.football !== false,
    series: src.series !== false,
    updates: src.updates !== false,
  };
}

export function isCategoryAllowedByPrefs(
  category: PushCategory,
  prefs: PushCategoryPreferences
): boolean {
  switch (category) {
    case 'invite':
      return prefs.invites;
    case 'football':
      return prefs.football;
    case 'series':
      return prefs.series;
    case 'update':
      return prefs.updates;
    case 'system':
    default:
      return true;
  }
}

function hashEndpoint(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 32);
}

function ensureCacheDir(): void {
  try {
    if (!fs.existsSync(CACHE_DIR)) {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
    }
  } catch {
    // ignore
  }
}

let cachedVapidKeys: VapidKeyPair | null = null;
let vapidConfigured = false;

export function getOrInitVapidKeys(): VapidKeyPair {
  if (cachedVapidKeys) return cachedVapidKeys;

  const subject = ENV.vapidSubject || 'mailto:soporte@tvriffan.ai.studio';
  if (ENV.vapidPublicKey && ENV.vapidPrivateKey) {
    cachedVapidKeys = {
      publicKey: ENV.vapidPublicKey,
      privateKey: ENV.vapidPrivateKey,
      subject,
    };
  } else {
    try {
      if (fs.existsSync(VAPID_KEYS_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(VAPID_KEYS_FILE, 'utf8')) as Partial<VapidKeyPair>;
        if (parsed.publicKey && parsed.privateKey) {
          cachedVapidKeys = {
            publicKey: parsed.publicKey,
            privateKey: parsed.privateKey,
            subject,
          };
        }
      }
    } catch {
      // generate fresh keys below
    }

    if (!cachedVapidKeys) {
      const generated = webpush.generateVAPIDKeys();
      cachedVapidKeys = {
        publicKey: generated.publicKey,
        privateKey: generated.privateKey,
        subject,
      };
      if (ENV.nodeEnv !== 'test') {
        ensureCacheDir();
        try {
          fs.writeFileSync(VAPID_KEYS_FILE, JSON.stringify(cachedVapidKeys, null, 2), {
            mode: 0o600,
          });
        } catch (err) {
          logger.warn({ err }, 'vapid_keys_persist_failed');
        }
      }
    }
  }

  if (!vapidConfigured) {
    try {
      webpush.setVapidDetails(
        cachedVapidKeys.subject,
        cachedVapidKeys.publicKey,
        cachedVapidKeys.privateKey
      );
      vapidConfigured = true;
    } catch (err) {
      logger.error({ err }, 'vapid_details_config_failed');
    }
  }

  return cachedVapidKeys;
}

const subscriptions = new Map<string, StoredPushSubscription>();
let diskLoaded = false;
let distributedSyncStarted = false;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let persistChain: Promise<void> = Promise.resolve();
const PUSH_DISTRIBUTED_KEY = 'push:subscriptions:v1';

function mergeSubscriptions(entries: unknown): void {
  if (!Array.isArray(entries)) return;
  for (const entry of entries.slice(0, MAX_STORED_SUBSCRIPTIONS)) {
    if (entry?.id && entry?.subscription?.endpoint && isAllowedPushEndpoint(entry.subscription.endpoint)) {
      const existing = subscriptions.get(entry.id);
      if (!existing || (entry.updatedAt || 0) > existing.updatedAt) {
        subscriptions.set(entry.id, entry as StoredPushSubscription);
      }
    }
  }
}

function loadSubscriptionsFromDisk(): void {
  if (diskLoaded || ENV.nodeEnv === 'test') {
    diskLoaded = true;
    return;
  }
  diskLoaded = true;
  try {
    if (fs.existsSync(SUBSCRIPTIONS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(SUBSCRIPTIONS_FILE, 'utf8'));
      mergeSubscriptions(raw);
    }
  } catch (err) {
    logger.warn({ err }, 'push_subscriptions_load_failed');
  }

  if (!distributedSyncStarted) {
    distributedSyncStarted = true;
    void loadDistributedKey<StoredPushSubscription[]>(PUSH_DISTRIBUTED_KEY)
      .then((remote) => {
        if (remote) mergeSubscriptions(remote);
      })
      .catch(() => {});
  }
}

function schedulePersistSubscriptions(): void {
  if (ENV.nodeEnv === 'test') return;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    const entries = Array.from(subscriptions.values()).slice(-MAX_STORED_SUBSCRIPTIONS);
    const payload = JSON.stringify(entries);
    const tmpFile = `${SUBSCRIPTIONS_FILE}.tmp-${process.pid}`;
    persistChain = persistChain
      .then(async () => {
        await fs.promises.mkdir(CACHE_DIR, { recursive: true });
        await fs.promises.writeFile(tmpFile, payload, { mode: 0o600 });
        await fs.promises.rename(tmpFile, SUBSCRIPTIONS_FILE);
        await saveDistributedKey(PUSH_DISTRIBUTED_KEY, entries, 30 * 24 * 3600);
      })
      .catch((err) => {
        logger.warn({ err }, 'push_subscriptions_persist_failed');
      });
  }, 500);
  persistTimer.unref?.();
}

export function upsertPushSubscription(params: {
  subscription: WebPushSubscriptionPayload;
  userId?: string;
  friendCode?: string;
  platform?: PushPlatform;
  standalone?: boolean;
  lang?: string;
  prefs?: unknown;
}): StoredPushSubscription {
  loadSubscriptionsFromDisk();
  const id = hashEndpoint(params.subscription.endpoint);
  const existing = subscriptions.get(id);
  const now = Date.now();
  const cleanUserId = String(params.userId || '').trim().slice(0, 128) || existing?.userId;
  const cleanFriendCode =
    String(params.friendCode || '')
      .trim()
      .replace(/^#/, '')
      .toUpperCase()
      .slice(0, 24) || existing?.friendCode;

  const next: StoredPushSubscription = {
    id,
    userId: cleanUserId,
    friendCode: cleanFriendCode,
    platform: params.platform || existing?.platform || 'unknown',
    standalone: typeof params.standalone === 'boolean' ? params.standalone : Boolean(existing?.standalone),
    lang: String(params.lang || existing?.lang || 'es').slice(0, 8),
    subscription: params.subscription,
    prefs: params.prefs !== undefined ? normalizePushPrefs(params.prefs) : existing?.prefs || normalizePushPrefs({}),
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  if (subscriptions.size >= MAX_STORED_SUBSCRIPTIONS && !existing) {
    const oldestKey = subscriptions.keys().next().value;
    if (oldestKey) subscriptions.delete(oldestKey);
  }
  subscriptions.set(id, next);
  schedulePersistSubscriptions();
  return next;
}

export function removePushSubscriptionByEndpoint(endpoint: string): boolean {
  loadSubscriptionsFromDisk();
  const id = hashEndpoint(String(endpoint || '').trim());
  const deleted = subscriptions.delete(id);
  if (deleted) schedulePersistSubscriptions();
  return deleted;
}

export function updatePushSubscriptionPrefs(endpoint: string, rawPrefs: unknown): boolean {
  loadSubscriptionsFromDisk();
  const id = hashEndpoint(String(endpoint || '').trim());
  const existing = subscriptions.get(id);
  if (!existing) return false;
  existing.prefs = normalizePushPrefs(rawPrefs);
  existing.updatedAt = Date.now();
  subscriptions.set(id, existing);
  schedulePersistSubscriptions();
  return true;
}

export function getSubscriptionCountForTesting(): number {
  loadSubscriptionsFromDisk();
  return subscriptions.size;
}

export function clearSubscriptionsForTesting(): void {
  subscriptions.clear();
  diskLoaded = true;
}

export async function sendWebPushToTargets(
  targets: StoredPushSubscription[],
  payload: PushNotificationPayload
): Promise<{ sent: number; failed: number; expiredRemoved: number }> {
  if (targets.length === 0) return { sent: 0, failed: 0, expiredRemoved: 0 };
  getOrInitVapidKeys();

  const wirePayload = JSON.stringify({
    title: String(payload.title || 'RiffanTV').slice(0, 120),
    body: String(payload.body || '').slice(0, 260),
    category: payload.category || 'system',
    url: payload.url || (payload.roomId ? `/?room=${encodeURIComponent(payload.roomId)}` : '/'),
    roomId: payload.roomId || undefined,
    tag: payload.tag || `riffan-${payload.category || 'alert'}`,
    icon: payload.icon || '/pwa-192x192.png',
    badge: payload.badge || '/pwa-192x192.png',
    renotify: payload.renotify ?? true,
    actions: Array.isArray(payload.actions) ? payload.actions.slice(0, 2) : undefined,
    ts: Date.now(),
  });

  const eligibleTargets = targets.filter((entry) =>
    isCategoryAllowedByPrefs(payload.category, entry.prefs)
  );
  if (eligibleTargets.length === 0) return { sent: 0, failed: 0, expiredRemoved: 0 };

  let sent = 0;
  let failed = 0;
  let expiredRemoved = 0;
  const BATCH_SIZE = 25;

  for (let i = 0; i < eligibleTargets.length; i += BATCH_SIZE) {
    const batch = eligibleTargets.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (entry) => {
        try {
          await webpush.sendNotification(entry.subscription, wirePayload, {
            TTL: 3600,
            urgency: 'high',
          });
          sent += 1;
        } catch (err: unknown) {
          const statusCode =
            typeof err === 'object' && err && 'statusCode' in err
              ? Number((err as { statusCode?: unknown }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            subscriptions.delete(entry.id);
            expiredRemoved += 1;
            schedulePersistSubscriptions();
          } else {
            failed += 1;
            logger.debug({ err, statusCode, platform: entry.platform }, 'web_push_send_failed');
          }
        }
      })
    );
  }

  return { sent, failed, expiredRemoved };
}

export function listAllPushSubscriptions(): StoredPushSubscription[] {
  loadSubscriptionsFromDisk();
  return Array.from(subscriptions.values());
}

export async function broadcastPushNotification(
  payload: PushNotificationPayload
): Promise<{ sent: number; failed: number; expiredRemoved: number }> {
  return sendWebPushToTargets(listAllPushSubscriptions(), payload);
}

export async function sendPushToUser(params: {
  targetUserId?: string;
  targetFriendCode?: string;
  payload: PushNotificationPayload;
}): Promise<{ sent: number; failed: number; expiredRemoved: number }> {
  loadSubscriptionsFromDisk();
  const cleanUid = String(params.targetUserId || '').trim();
  const cleanCode = String(params.targetFriendCode || '')
    .trim()
    .replace(/^#/, '')
    .toUpperCase();
  if (!cleanUid && !cleanCode) {
    return { sent: 0, failed: 0, expiredRemoved: 0 };
  }

  const matched: StoredPushSubscription[] = [];
  for (const entry of subscriptions.values()) {
    const matchUid = Boolean(cleanUid && entry.userId === cleanUid);
    const matchCode = Boolean(cleanCode && entry.friendCode === cleanCode);
    if (matchUid || matchCode) {
      matched.push(entry);
    }
  }

  return sendWebPushToTargets(matched, params.payload);
}

export async function sendTestPushToEndpoint(
  endpoint: string,
  lang = 'es'
): Promise<{ ok: boolean; sent: number; failed: number; expiredRemoved: number }> {
  loadSubscriptionsFromDisk();
  const id = hashEndpoint(String(endpoint || '').trim());
  const target = subscriptions.get(id);
  if (!target) {
    return { ok: false, sent: 0, failed: 0, expiredRemoved: 0 };
  }
  const title =
    lang === 'en'
      ? 'RiffanTV · Notifications ready'
      : lang === 'ca'
        ? 'RiffanTV · Notificacions actives'
        : 'RiffanTV · Notificaciones activas';
  const body =
    lang === 'en'
      ? 'You will receive watch-party invites, live match alerts and updates on this device.'
      : lang === 'ca'
        ? 'Rebràs invitacions de sala, avisos de futbol en directe i novetats en aquest dispositiu.'
        : 'Recibirás invitaciones de sala, avisos de fútbol en directo y novedades en este dispositivo.';

  const result = await sendWebPushToTargets([target], {
    category: 'system',
    title,
    body,
    url: '/',
    tag: 'riffan-test-push',
  });
  return { ok: result.sent > 0, ...result };
}
