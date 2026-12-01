/**
 * @module server/services/clipbox/clipboxClient
 * @description Stateful ClipBox failover HTTP client implementing defpackage/zp.java spec:
 * - Primary configured hosts: https://clipbox.mov -> https://api.clipbox.mov
 * - Recovery fallback host: https://superbox.mov
 * - Cached working host persistence (tries last healthy host first)
 * - 10s / 15s configurable timeouts + structured HTTP status classification (401/403/404/409/422/429/5xx)
 * - Device & profile headers (deviceId, deviceName, platform: 'phone'|'tv', evict, X-Profile-Id on /api/sync/*)
 * - Per-profile /api/sync/favourites & /api/sync/watchlist pending queue + upstream sync bridge
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import { CHROME_UA } from '../../extractors/httpHelpers.ts';

export const CLIPBOX_PRIMARY_HOSTS = ['https://clipbox.mov', 'https://api.clipbox.mov'] as const;
export const CLIPBOX_RECOVERY_HOST = 'https://superbox.mov';
export const CLIPBOX_TIMEOUT_CONNECT_MS = 10_000;
export const CLIPBOX_TIMEOUT_READ_MS = 15_000;
export const CLIPBOX_WORK_SYNC_INTERVAL_MIN = 15;

export interface ClipboxDeviceContext {
  deviceId: string;
  deviceName: string;
  platform: 'phone' | 'tv';
  profileId?: string;
  evict?: boolean;
}

export interface ClipboxHttpErrorInfo {
  status: number;
  category:
    | 'unauthorized'
    | 'forbidden'
    | 'not_found'
    | 'conflict'
    | 'unprocessable'
    | 'rate_limited'
    | 'server_error'
    | 'network_error';
  message: string;
  retryable: boolean;
}

export interface ClipboxHostAttempt {
  host: string;
  ok: boolean;
  status: number;
  latencyMs: number;
  error?: string;
}

export interface ClipboxFailoverResponse<T = unknown> {
  ok: boolean;
  host: string;
  url: string;
  status: number;
  latencyMs: number;
  data?: T;
  rawText?: string;
  errorInfo?: ClipboxHttpErrorInfo;
  attempts: ClipboxHostAttempt[];
}

export interface ClipboxSyncItem {
  id: string;
  mediaType: 'movie' | 'tv' | 'anime';
  tmdbId?: number;
  title: string;
  poster?: string;
  year?: string;
  rating?: string;
  updatedAt: number;
}

interface ClipboxClientDiskState {
  activeHost: string;
  lastHealthyAt: number;
  syncProfiles: Record<
    string,
    {
      favourites: ClipboxSyncItem[];
      watchlist: ClipboxSyncItem[];
      pendingChanges: Array<{
        kind: 'favourites' | 'watchlist';
        action: 'add' | 'remove';
        itemId: string;
        at: number;
        synced: boolean;
      }>;
      devices: Array<{
        deviceId: string;
        deviceName: string;
        platform: 'phone' | 'tv';
        lastSeenAt: number;
      }>;
      lastSyncAt: number;
    }
  >;
}

const STATE_FILE_PATH = path.join(os.tmpdir(), 'riffan-clipbox-zp-state.json');

let memoryState: ClipboxClientDiskState = loadDiskState();

function loadDiskState(): ClipboxClientDiskState {
  try {
    if (fs.existsSync(STATE_FILE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE_PATH, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        return {
          activeHost:
            typeof parsed.activeHost === 'string' && parsed.activeHost.startsWith('https://')
              ? parsed.activeHost
              : CLIPBOX_PRIMARY_HOSTS[0],
          lastHealthyAt: Number(parsed.lastHealthyAt || 0),
          syncProfiles:
            parsed.syncProfiles && typeof parsed.syncProfiles === 'object'
              ? parsed.syncProfiles
              : {},
        };
      }
    }
  } catch {
    // ignore corrupt disk state
  }
  return {
    activeHost: CLIPBOX_PRIMARY_HOSTS[0],
    lastHealthyAt: 0,
    syncProfiles: {},
  };
}

function saveDiskState(): void {
  try {
    fs.writeFileSync(STATE_FILE_PATH, JSON.stringify(memoryState, null, 2), 'utf8');
  } catch {
    // ignore read-only fs errors cleanly
  }
}

export function classifyClipboxHttpError(status: number): ClipboxHttpErrorInfo {
  if (status === 401) {
    return {
      status,
      category: 'unauthorized',
      message: 'Credenciales incorrectas',
      retryable: false,
    };
  }
  if (status === 403) {
    return {
      status,
      category: 'forbidden',
      message: 'Acceso denegado',
      retryable: true,
    };
  }
  if (status === 404) {
    return {
      status,
      category: 'not_found',
      message: 'Servicio temporalmente no disponible',
      retryable: true,
    };
  }
  if (status === 409) {
    return {
      status,
      category: 'conflict',
      message: 'Conflicto',
      retryable: false,
    };
  }
  if (status === 422) {
    return {
      status,
      category: 'unprocessable',
      message: 'Petición no procesable',
      retryable: false,
    };
  }
  if (status === 429) {
    return {
      status,
      category: 'rate_limited',
      message: 'Límite de peticiones',
      retryable: true,
    };
  }
  if (status >= 500) {
    return {
      status,
      category: 'server_error',
      message: 'Error del servidor',
      retryable: true,
    };
  }
  return {
    status,
    category: 'network_error',
    message: 'Error de red o tiempo de espera agotado',
    retryable: true,
  };
}

export function getClipboxHostOrder(): string[] {
  const ordered = new Set<string>();
  if (memoryState.activeHost) {
    ordered.add(memoryState.activeHost);
  }
  for (const h of CLIPBOX_PRIMARY_HOSTS) {
    ordered.add(h);
  }
  ordered.add(CLIPBOX_RECOVERY_HOST);
  return Array.from(ordered);
}

export function buildClipboxRequestHeaders(
  apiPath: string,
  device?: Partial<ClipboxDeviceContext>
): Record<string, string> {
  const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const deviceId = String(device?.deviceId || 'riffan-web-default').slice(0, 64);
  const deviceName = String(device?.deviceName || 'RiffanTV Player').slice(0, 64);
  const platform: 'phone' | 'tv' = device?.platform === 'tv' ? 'tv' : 'phone';

  const headers: Record<string, string> = {
    'User-Agent': CHROME_UA,
    Accept: 'application/json, text/plain, */*',
    'X-Device-Id': deviceId,
    'X-Device-Name': deviceName,
    'X-Platform': platform,
  };
  if (device?.evict) {
    headers['X-Device-Evict'] = '1';
  }
  // Per zp.java reverse-engineering finding: X-Profile-Id is sent on /api/sync/* requests
  if (cleanPath.startsWith('/api/sync/') && device?.profileId) {
    headers['X-Profile-Id'] = String(device.profileId).slice(0, 64);
  }
  return headers;
}

export async function requestClipboxWithFailover<T = unknown>(opts: {
  path: string;
  method?: 'GET' | 'POST';
  body?: unknown;
  device?: Partial<ClipboxDeviceContext>;
  timeoutMs?: number;
}): Promise<ClipboxFailoverResponse<T>> {
  const cleanPath = opts.path.startsWith('/') ? opts.path : `/${opts.path}`;
  const method = opts.method || 'GET';
  const timeoutMs = Math.min(
    CLIPBOX_TIMEOUT_READ_MS,
    Math.max(2500, opts.timeoutMs ?? CLIPBOX_TIMEOUT_CONNECT_MS)
  );
  const hosts = getClipboxHostOrder();
  const attempts: ClipboxHostAttempt[] = [];
  const baseHeaders = buildClipboxRequestHeaders(cleanPath, opts.device);
  if (opts.body !== undefined) {
    baseHeaders['Content-Type'] = 'application/json';
  }

  for (const host of hosts) {
    const urlObj = new URL(cleanPath, host);
    if (opts.device?.evict) {
      urlObj.searchParams.set('evict', '1');
    }
    const targetUrl = urlObj.toString();
    const t0 = Date.now();
    try {
      await assertSafeProxyUrl(targetUrl);
      const res = await streamingFetch(targetUrl, {
        method,
        headers: {
          ...baseHeaders,
          Referer: `${host}/`,
        },
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        timeoutMs,
      });
      const latencyMs = Date.now() - t0;

      if (res.ok) {
        const rawText = await res.text().catch(() => '');
        let parsed: T | undefined;
        try {
          parsed = JSON.parse(rawText) as T;
        } catch {
          // non-JSON response still counts as HTTP 2xx success
        }
        memoryState.activeHost = host;
        memoryState.lastHealthyAt = Date.now();
        saveDiskState();
        attempts.push({ host, ok: true, status: res.status, latencyMs });
        return {
          ok: true,
          host,
          url: targetUrl,
          status: res.status,
          latencyMs,
          data: parsed,
          rawText,
          attempts,
        };
      }

      const errInfo = classifyClipboxHttpError(res.status);
      attempts.push({
        host,
        ok: false,
        status: res.status,
        latencyMs,
        error: errInfo.message,
      });
      if (!errInfo.retryable) {
        return {
          ok: false,
          host,
          url: targetUrl,
          status: res.status,
          latencyMs,
          errorInfo: errInfo,
          attempts,
        };
      }
    } catch (err) {
      const latencyMs = Date.now() - t0;
      attempts.push({
        host,
        ok: false,
        status: 0,
        latencyMs,
        error: err instanceof Error ? err.message : 'Timeout',
      });
    }
  }

  const lastAttempt = attempts[attempts.length - 1];
  return {
    ok: false,
    host: lastAttempt?.host || CLIPBOX_RECOVERY_HOST,
    url: `${lastAttempt?.host || CLIPBOX_RECOVERY_HOST}${cleanPath}`,
    status: lastAttempt?.status || 0,
    latencyMs: lastAttempt?.latencyMs || 0,
    errorInfo: classifyClipboxHttpError(lastAttempt?.status || 0),
    attempts,
  };
}

export function getClipboxFailoverState() {
  return {
    activeHost: memoryState.activeHost,
    configuredHosts: [...CLIPBOX_PRIMARY_HOSTS],
    recoveryHost: CLIPBOX_RECOVERY_HOST,
    hostOrder: getClipboxHostOrder(),
    lastHealthyAt: memoryState.lastHealthyAt,
    timeoutsMs: {
      connect: CLIPBOX_TIMEOUT_CONNECT_MS,
      read: CLIPBOX_TIMEOUT_READ_MS,
    },
    syncIntervalMinutes: CLIPBOX_WORK_SYNC_INTERVAL_MIN,
  };
}

function ensureProfileBucket(profileId: string, device?: Partial<ClipboxDeviceContext>) {
  const safeProfile = String(profileId || 'default').replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
  if (!memoryState.syncProfiles[safeProfile]) {
    memoryState.syncProfiles[safeProfile] = {
      favourites: [],
      watchlist: [],
      pendingChanges: [],
      devices: [],
      lastSyncAt: 0,
    };
  }
  const bucket = memoryState.syncProfiles[safeProfile];
  if (device?.deviceId) {
    const devId = String(device.deviceId).slice(0, 64);
    const devName = String(device.deviceName || 'RiffanTV Device').slice(0, 64);
    const platform: 'phone' | 'tv' = device.platform === 'tv' ? 'tv' : 'phone';
    if (device.evict) {
      bucket.devices = bucket.devices.filter((d) => d.deviceId === devId);
    }
    const existing = bucket.devices.find((d) => d.deviceId === devId);
    if (existing) {
      existing.deviceName = devName;
      existing.platform = platform;
      existing.lastSeenAt = Date.now();
    } else {
      bucket.devices.push({ deviceId: devId, deviceName: devName, platform, lastSeenAt: Date.now() });
      if (bucket.devices.length > 10) bucket.devices = bucket.devices.slice(-10);
    }
  }
  return { safeProfile, bucket };
}

export async function getClipboxSyncList(
  kind: 'favourites' | 'watchlist',
  profileId: string,
  device?: Partial<ClipboxDeviceContext>
) {
  const { safeProfile, bucket } = ensureProfileBucket(profileId, device);
  const path = kind === 'favourites' ? '/api/sync/favourites' : '/api/sync/watchlist';
  const upstream = await requestClipboxWithFailover<{ items?: ClipboxSyncItem[] }>({
    path,
    method: 'GET',
    device: { ...device, profileId: safeProfile },
    timeoutMs: 4000,
  });

  if (upstream.ok && Array.isArray(upstream.data?.items)) {
    const mergedMap = new Map<string, ClipboxSyncItem>();
    for (const item of [...bucket[kind], ...upstream.data.items]) {
      if (item?.id) mergedMap.set(item.id, item);
    }
    bucket[kind] = Array.from(mergedMap.values());
    bucket.lastSyncAt = Date.now();
    for (const ch of bucket.pendingChanges) {
      if (ch.kind === kind) ch.synced = true;
    }
  }
  saveDiskState();

  return {
    profileId: safeProfile,
    kind,
    items: bucket[kind],
    pendingCount: bucket.pendingChanges.filter((c) => c.kind === kind && !c.synced).length,
    devices: bucket.devices,
    upstreamHost: upstream.host,
    upstreamSynced: upstream.ok,
    lastSyncAt: bucket.lastSyncAt,
  };
}

export async function mutateClipboxSyncList(opts: {
  kind: 'favourites' | 'watchlist';
  action: 'add' | 'remove';
  item: Partial<ClipboxSyncItem>;
  profileId: string;
  device?: Partial<ClipboxDeviceContext>;
}) {
  const { safeProfile, bucket } = ensureProfileBucket(opts.profileId, opts.device);
  const itemId =
    String(opts.item.id || '').trim() ||
    `${opts.item.mediaType || 'movie'}-${opts.item.tmdbId || crypto.randomUUID()}`;
  const now = Date.now();

  if (opts.action === 'remove') {
    bucket[opts.kind] = bucket[opts.kind].filter((x) => x.id !== itemId);
  } else if (opts.item.title) {
    const normalizedItem: ClipboxSyncItem = {
      id: itemId,
      mediaType:
        opts.item.mediaType === 'tv' || opts.item.mediaType === 'anime'
          ? opts.item.mediaType
          : 'movie',
      tmdbId: opts.item.tmdbId ? Number(opts.item.tmdbId) : undefined,
      title: String(opts.item.title).slice(0, 180),
      poster: opts.item.poster ? String(opts.item.poster).slice(0, 500) : undefined,
      year: opts.item.year ? String(opts.item.year).slice(0, 10) : undefined,
      rating: opts.item.rating ? String(opts.item.rating).slice(0, 10) : undefined,
      updatedAt: now,
    };
    bucket[opts.kind] = [normalizedItem, ...bucket[opts.kind].filter((x) => x.id !== itemId)].slice(
      0,
      200
    );
  }

  const changeEntry = {
    kind: opts.kind,
    action: opts.action,
    itemId,
    at: now,
    synced: false,
  };
  bucket.pendingChanges.push(changeEntry);
  if (bucket.pendingChanges.length > 100) {
    bucket.pendingChanges = bucket.pendingChanges.slice(-100);
  }

  const path = opts.kind === 'favourites' ? '/api/sync/favourites' : '/api/sync/watchlist';
  const upstream = await requestClipboxWithFailover({
    path,
    method: 'POST',
    body: { action: opts.action, item: opts.item, id: itemId },
    device: { ...opts.device, profileId: safeProfile },
    timeoutMs: 4000,
  });

  if (upstream.ok) {
    changeEntry.synced = true;
    bucket.lastSyncAt = now;
  }
  saveDiskState();

  return {
    profileId: safeProfile,
    kind: opts.kind,
    items: bucket[opts.kind],
    pendingCount: bucket.pendingChanges.filter((c) => c.kind === opts.kind && !c.synced).length,
    devices: bucket.devices,
    upstreamHost: upstream.host,
    upstreamSynced: upstream.ok,
    lastSyncAt: bucket.lastSyncAt,
  };
}
