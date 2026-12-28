import type express from 'express';
import { lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Agent, fetch as undiciFetch, type Response as UndiciResponse } from 'undici';
import {
  parseTurboRoutes,
  isTurboHls,
  safeTurboPath,
  sealTurboTicket,
  openTurboTicket,
  rewriteTurboManifest,
  parseTurboMasterPlaylist,
  inspectTurboMediaPlaylist,
  TURBO_GATEWAY_ORIGIN,
  type TurboRoute,
} from '../../services/turboStreamRouting.ts';
import { applyProxyCorsHeaders, getOrCreateRequestId } from './proxyUtils.ts';
import {
  TurboRecoveryPolicy,
  shouldPenalizeTurboFailure,
  type TurboBreakerState,
  type TurboRecoverySyncAdapter,
} from '../../services/turboRecoveryPolicy.ts';
import { TurboCacheEngine } from '../../services/turboCacheEngine.ts';
import {
  inspectMediaContainerHeader,
  isBenignManifestRangeHeader,
  parseSingleByteRange,
  parseStrictContentLength,
  validateRangeAndLengthResponse,
  type MediaInspectionResult,
  type ParsedRangeRequest,
} from '../../services/turboSegmentValidator.ts';
import { TurboPerformanceMonitor } from '../../services/turboPerformanceMonitor.ts';
import { IntelligentStreamingRouter } from '../../services/turboTransportRouter.ts';
import { createHash } from 'node:crypto';
import {
  isRedisReady,
  redisAtomicTurboBreakerTrip,
  redisDelRaw,
  redisGetRawJson,
  redisSetRawJson,
} from '../../db/redisClient.ts';
import {
  isAuthorizedDirectHostname,
  readTurboFeatureFlags,
  serializeTurboFeatureFlags,
} from '../../services/turboFeatureFlags.ts';
import {
  BoundedPrewarmController,
  closeTurboDirectPool,
  computeDirectRouteId,
  fetchDirectOriginSafely,
  inspectDirectHlsPlaylist,
  isValidDirectTargetUrl,
  openDirectTurboTicket,
  rewriteDirectHlsManifest,
  sanitizeDirectReferer,
  sealDirectTurboTicket,
  selectPrewarmVariants,
  shouldRenewDirectTicket,
  type DirectMasterVariant,
  type DirectResourceKind,
  type DirectTurboTicket,
} from '../../services/turboDirectEngine.ts';

const featureFlags = readTurboFeatureFlags(process.env);
const MODE = featureFlags.modeEnabled;
const EDGE = featureFlags.edgeHandoffEnabled;

function readPrivateRouting(): { key?: string; routes?: unknown } {
  if (!MODE) return {};
  try {
    const file =
      process.env.TURBOSTREAM_PRIVATE_FILE ||
      join(process.env.DATA_DIR || '/app/data', 'turbostream-private.json');
    const info = lstatSync(file);
    if (!info.isFile() || info.size > 1_100_000 || (info.mode & 0o077) !== 0) return {};
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as { key?: string; routes?: unknown }) : {};
  } catch {
    return {};
  }
}

const privateRouting = readPrivateRouting();
const KEY_HEX = process.env.TURBOSTREAM_TICKET_KEY || privateRouting.key || '';
const KEY =
  typeof KEY_HEX === 'string' && /^[a-fA-F0-9]{64}$/.test(KEY_HEX) ? Buffer.from(KEY_HEX, 'hex') : null;
const routes =
  MODE && KEY
    ? parseTurboRoutes(process.env.TURBOSTREAM_ROUTES_JSON || JSON.stringify(privateRouting.routes || []))
    : new Map<string, TurboRoute>();
const routesById = new Map([...routes.values()].map((route) => [route.id, route]));

const perfMonitor = new TurboPerformanceMonitor();
const transportRouter = new IntelligentStreamingRouter();
const turboCache = new TurboCacheEngine({
  maxEntries: Math.max(32, Math.min(1024, Number(process.env.TURBOSTREAM_CACHE_MAX_ENTRIES) || 256)),
  maxBytes: Math.max(
    1024 * 1024,
    Math.min(64 * 1024 * 1024, Number(process.env.TURBOSTREAM_CACHE_MAX_BYTES) || 16 * 1024 * 1024)
  ),
});

// Bounded cache of recently verified first-segment probes (prevents redundant probes
// during warm starts / multi-viewer bursts while cold starts still verify real media bytes).
const RECENT_PROBE_TTL_MS = 60_000;
const MAX_RECENT_PROBES = 256;
const recentVerifiedProbes = new Map<string, number>();

function hasRecentVerifiedProbe(key: string, now = Date.now()): boolean {
  const expiresAt = recentVerifiedProbes.get(key);
  if (!expiresAt) return false;
  if (expiresAt <= now) {
    recentVerifiedProbes.delete(key);
    return false;
  }
  return true;
}

function recordVerifiedProbe(key: string, now = Date.now()): void {
  if (recentVerifiedProbes.size >= MAX_RECENT_PROBES) {
    for (const [k, exp] of recentVerifiedProbes.entries()) {
      if (exp <= now) recentVerifiedProbes.delete(k);
    }
    while (recentVerifiedProbes.size >= MAX_RECENT_PROBES) {
      const oldest = recentVerifiedProbes.keys().next().value;
      if (!oldest) break;
      recentVerifiedProbes.delete(oldest);
    }
  }
  recentVerifiedProbes.set(key, now + RECENT_PROBE_TTL_MS);
}

const REDIS_BREAKER_PREFIX = 'riffantv:v1:turbo:breaker:';
const redisBreakerAdapter: TurboRecoverySyncAdapter = {
  async read(routeId: string): Promise<TurboBreakerState | null> {
    if (!isRedisReady()) return null;
    return redisGetRawJson<TurboBreakerState>(`${REDIS_BREAKER_PREFIX}${routeId}`);
  },
  async tripAtomic(routeId, params): Promise<TurboBreakerState | null> {
    if (!isRedisReady()) return null;
    return redisAtomicTurboBreakerTrip<TurboBreakerState>(`${REDIS_BREAKER_PREFIX}${routeId}`, {
      ...params,
      timeoutMs: 120,
    });
  },
  async write(routeId: string, state: TurboBreakerState, ttlSec: number): Promise<boolean> {
    if (!isRedisReady()) return false;
    return redisSetRawJson(`${REDIS_BREAKER_PREFIX}${routeId}`, state, ttlSec);
  },
  async clear(routeId: string): Promise<void> {
    if (!isRedisReady()) return;
    await redisDelRaw(`${REDIS_BREAKER_PREFIX}${routeId}`);
  },
};

const recovery = new TurboRecoveryPolicy({
  syncAdapter: redisBreakerAdapter,
  onTrip: (redisSynced) => perfMonitor.recordCooldownTrip(redisSynced),
  onRecover: () => perfMonitor.recordCooldownRecovery(),
});

const REDIS_DIRECT_PREF_PREFIX = 'riffantv:v1:turbo:directpref:';
const DIRECT_PREF_TTL_MS = 24 * 60 * 60_000;
const DIRECT_PREF_TTL_SEC = 24 * 60 * 60;
const MAX_DIRECT_PREF_ENTRIES = 512;
const directPreferredRoutes = new Map<string, number>();

function getDirectPrefDiskPath(): string | null {
  if (process.env.VITEST || process.env.NODE_ENV === 'test') return null;
  return join(process.env.DATA_DIR || '/app/data', 'turbo-direct-prefs.json');
}

function hydrateDirectPreferredRoutes(): void {
  const diskPath = getDirectPrefDiskPath();
  if (!diskPath) return;
  try {
    const info = lstatSync(diskPath);
    if (!info.isFile() || info.size > 256 * 1024) return;
    const parsed: unknown = JSON.parse(readFileSync(diskPath, 'utf8'));
    if (!parsed || typeof parsed !== 'object') return;
    const now = Date.now();
    for (const [id, exp] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof id === 'string' && id && typeof exp === 'number' && Number.isFinite(exp) && exp > now) {
        directPreferredRoutes.set(id, Math.min(exp, now + DIRECT_PREF_TTL_MS));
      }
      if (directPreferredRoutes.size >= MAX_DIRECT_PREF_ENTRIES) break;
    }
  } catch {
    // ignore missing or unreadable cache file
  }
}

function persistDirectPreferredRoutes(now = Date.now()): void {
  const diskPath = getDirectPrefDiskPath();
  if (!diskPath) return;
  try {
    const payload: Record<string, number> = {};
    for (const [id, exp] of directPreferredRoutes.entries()) {
      if (exp > now) payload[id] = exp;
    }
    mkdirSync(dirname(diskPath), { recursive: true, mode: 0o750 });
    const tmp = `${diskPath}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(payload), { encoding: 'utf8', mode: 0o600 });
    renameSync(tmp, diskPath);
  } catch {
    // ignore best-effort persistence errors
  }
}

hydrateDirectPreferredRoutes();

function markRoutePreferDirect(routeId: string, now = Date.now()): void {
  if (!routeId) return;
  if (directPreferredRoutes.size >= MAX_DIRECT_PREF_ENTRIES) {
    for (const [k, exp] of directPreferredRoutes.entries()) {
      if (exp <= now) directPreferredRoutes.delete(k);
    }
    while (directPreferredRoutes.size >= MAX_DIRECT_PREF_ENTRIES) {
      const oldest = directPreferredRoutes.keys().next().value;
      if (!oldest) break;
      directPreferredRoutes.delete(oldest);
    }
  }
  const alreadyPreferred = (directPreferredRoutes.get(routeId) ?? 0) > now;
  directPreferredRoutes.set(routeId, now + DIRECT_PREF_TTL_MS);
  if (!alreadyPreferred) {
    counters.directPromotions++;
  }
  persistDirectPreferredRoutes(now);
  if (isRedisReady()) {
    void redisSetRawJson(
      `${REDIS_DIRECT_PREF_PREFIX}${routeId}`,
      { preferDirect: true, exp: now + DIRECT_PREF_TTL_MS },
      DIRECT_PREF_TTL_SEC
    ).catch(() => undefined);
  }
}

async function isRoutePreferDirectDistributed(routeId: string, now = Date.now()): Promise<boolean> {
  const localExp = directPreferredRoutes.get(routeId);
  if (localExp !== undefined) {
    if (localExp > now) return true;
    directPreferredRoutes.delete(routeId);
  }
  if (!isRedisReady()) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const remote = await Promise.race([
      redisGetRawJson<{ preferDirect?: boolean; exp?: number }>(
        `${REDIS_DIRECT_PREF_PREFIX}${routeId}`
      ),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 120);
        timer.unref?.();
      }),
    ]);
    if (remote?.preferDirect && typeof remote.exp === 'number' && remote.exp > now) {
      directPreferredRoutes.set(routeId, Math.min(remote.exp, now + DIRECT_PREF_TTL_MS));
      return true;
    }
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
  return false;
}

const prewarmController = new BoundedPrewarmController(
  Math.max(1, Math.min(8, Number(process.env.TURBOSTREAM_PREWARM_CONCURRENCY) || 4))
);

const counters = {
  attempts: 0,
  successes: 0,
  initialFallbacks: 0,
  resourceFailures: 0,
  edgeHandoffs: 0,
  deliveredResources: 0,
  directPromotions: 0,
  directDelivered: 0,
};

const routeDecisions = {
  hls: {
    disabled: 0,
    requiresLegacy: 0,
    excluded: 0,
    unapproved: 0,
    formatMismatch: 0,
    cooling: 0,
    approved: 0,
  },
  binary: {
    disabled: 0,
    requiresLegacy: 0,
    excluded: 0,
    unapproved: 0,
    formatMismatch: 0,
    cooling: 0,
    approved: 0,
  },
};

const MAX_MANIFEST = 512 * 1024;
const MAX_AES_KEY_BYTES = 1024;
const MAX_INIT_SEGMENT_CACHE = 512 * 1024;
const TICKET_LIFETIME_MS = 8 * 60 * 60_000;
const DIRECT_PREWARM_TIMEOUT_MS = 3500;
const MAX_IN_FLIGHT = Math.max(8, Math.min(128, Number(process.env.TURBOSTREAM_MAX_IN_FLIGHT) || 64));
const ENTRY_TIMEOUT_MS = 2200;
const CHILD_MANIFEST_TIMEOUT_MS = 10_000;
const CHILD_MEDIA_TIMEOUT_MS = 8000;
const SEGMENT_PROBE_TIMEOUT_MS = 4500;

const gatewayAgent = new Agent({
  connections: Math.max(8, Math.min(64, MAX_IN_FLIGHT)),
  keepAliveTimeout: 30_000,
  keepAliveMaxTimeout: 60_000,
  pipelining: 1,
  connect: { timeout: 3000 },
});

const failureCounts = new Map<string, number>();

function recordFailure(error: unknown): void {
  const known = error instanceof Error ? error.message : '';
  const reason =
    /^(?:Gateway HTTP [1-5][0-9]{2}|Gateway deadline|Gateway unavailable|Gateway capacity|Gateway cooling|Forbidden direct target|Unsupported range|Unsupported manifest request|Unsupported master layout|Invalid HLS|Custom error video|Foreign HLS resource|Unsupported HLS variable|Unsupported encrypted or dynamic HLS|Unsupported URI attribute|Non-media gateway response|Corrupt media segment|Truncated media transfer|Range not satisfiable|Unexpected compression|Invalid range response|Missing media body|Empty manifest|Oversize manifest|Not MP4|Closed)$/.test(
      known
    )
      ? known
      : 'Gateway transport failure';
  const count = (failureCounts.get(reason) || 0) + 1;
  failureCounts.set(reason, count);
  if (reason === 'Non-media gateway response' || reason === 'Corrupt media segment' || reason === 'Not MP4') {
    perfMonitor.recordCorruptPayloadBlocked();
  } else if (reason === 'Truncated media transfer') {
    perfMonitor.recordTruncatedTransfer();
  } else if (reason === 'Invalid range response') {
    perfMonitor.recordRangeMismatch();
  }
  if (count === 1 || count % 25 === 0) {
    if (process.env.NODE_ENV !== 'production') console.warn('[TurboStream]', reason, 'count', count);
  }
}

let active = 0;

type GatewayResponseLike = Response | UndiciResponse;

async function fetchGateway(
  path: string,
  options: {
    method: 'GET' | 'HEAD';
    signal: AbortSignal;
    range?: string;
  }
): Promise<GatewayResponseLike> {
  const url = TURBO_GATEWAY_ORIGIN + path;
  const headers: Record<string, string> = {
    'Accept-Encoding': 'identity',
    ...(options.range ? { Range: options.range } : {}),
  };
  if (process.env.VITEST || 'mock' in globalThis.fetch) {
    return globalThis.fetch(url, {
      method: options.method,
      redirect: 'error',
      signal: options.signal,
      headers,
    });
  }
  return undiciFetch(url, {
    method: options.method,
    redirect: 'error',
    signal: options.signal,
    headers,
    dispatcher: gatewayAgent,
  });
}

export function getTurboStreamSnapshot() {
  return {
    enabled: MODE && !!KEY,
    edgeRedirect: EDGE && MODE && !!KEY,
    approvedRoutes: routes.size,
    active,
    maxInFlight: MAX_IN_FLIGHT,
    coolingRoutes: recovery.coolingCount(),
    directPreferredRoutes: directPreferredRoutes.size,
    redisBreakerSyncReady: isRedisReady(),
    featureFlags: serializeTurboFeatureFlags(featureFlags),
    prewarm: prewarmController.getStats(),
    ...counters,
    routeDecisions: {
      hls: { ...routeDecisions.hls },
      binary: { ...routeDecisions.binary },
    },
    router: transportRouter.getSnapshot(),
    cache: turboCache.getStats(),
    performance: perfMonitor.getSnapshot(),
    failures: Object.fromEntries(failureCounts),
  };
}

export async function closeTurboGatewayPool(): Promise<void> {
  await Promise.allSettled([gatewayAgent.close(), closeTurboDirectPool()]);
}

function publicPrefix(): string {
  try {
    const url = new URL(process.env.PUBLIC_BASE_URL || '');
    return url.protocol === 'https:' && !url.username && !url.password ? url.origin : '';
  } catch {
    return '';
  }
}

function isCacheablePublicRequest(
  req: express.Request,
  route: TurboRoute,
  isManifestRequest = false
): boolean {
  if (route.audience !== 'public-authorized') return false;
  if (isManifestRequest) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
    if (rangeHeader && !isBenignManifestRangeHeader(rangeHeader)) return false;
  } else {
    if (req.method !== 'GET') return false;
    if (typeof req.headers.range === 'string' && req.headers.range.trim()) return false;
  }
  if (typeof req.headers.authorization === 'string' && req.headers.authorization.trim()) return false;
  if (typeof req.headers.cookie === 'string' && req.headers.cookie.trim()) return false;
  return true;
}

function sendHlsManifestResponse(
  req: express.Request,
  res: express.Response,
  payload: {
    body: Buffer;
    routeHeader: 'turbostream' | 'turbostream-direct';
    cacheState: 'hit' | 'coalesced' | 'miss';
    renewedTicket?: boolean;
  }
): void {
  applyProxyCorsHeaders(res, getOrCreateRequestId(req));
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Accept-Ranges', 'none');
  res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
  res.setHeader('Content-Length', String(payload.body.byteLength));
  res.setHeader('X-Riffan-Media-Route', payload.routeHeader);
  res.setHeader('X-Riffan-Turbo-Cache', payload.cacheState);
  if (payload.renewedTicket) res.setHeader('X-Riffan-Ticket-Renewed', '1');
  if (req.method === 'HEAD') {
    res.status(200).end();
    return;
  }
  res.status(200).send(payload.body);
}

function masterCacheScopeKey(route: TurboRoute, path: string): string {
  return `master:${route.id}:${publicPrefix()}:${path}`;
}

function manifestCacheScopeKey(route: TurboRoute, path: string): string {
  return `m:${route.id}:${publicPrefix()}:${path}`;
}

function initSegmentCacheScopeKey(route: TurboRoute, path: string): string {
  return `init:${route.id}:${path}`;
}

function probeDedupeKey(route: TurboRoute, path: string): string {
  return `probe:${route.id}:${path}`;
}

async function readBoundedBytes(
  response: GatewayResponseLike,
  limit: number,
  oversizeError: string
): Promise<Buffer> {
  const declaredLen = parseStrictContentLength(response.headers.get('content-length'));
  if (declaredLen !== null && declaredLen > limit) {
    throw new Error(oversizeError);
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty manifest');
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) throw new Error(oversizeError);
      chunks.push(value);
    }
    if (declaredLen !== null && total !== declaredLen) {
      throw new Error('Truncated media transfer');
    }
    return Buffer.concat(chunks);
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

async function readManifest(response: GatewayResponseLike): Promise<string> {
  const buf = await readBoundedBytes(response, MAX_MANIFEST, 'Oversize manifest');
  return buf.toString('utf8');
}

/**
 * Probe the first segment or EXT-X-MAP init segment to prove that actual valid media
 * bytes (MPEG-TS 0x47 / ISO BMFF ftyp/moof / WebVTT) are delivered by Tuliprox before
 * committing a master playlist. Never buffers full segments in RAM and NEVER caches
 * truncated init segments (preserves commit e5ec7aea completeness checks).
 */
async function probeInitialMediaSegment(
  route: TurboRoute,
  targetPath: string,
  isInitMap: boolean,
  parentSignal: AbortSignal
): Promise<void> {
  if (isInitMap && turboCache.peek(initSegmentCacheScopeKey(route, targetPath))) {
    perfMonitor.recordSkippedRedundantProbe();
    return;
  }
  const dedupeKey = probeDedupeKey(route, targetPath);
  if (!isInitMap && hasRecentVerifiedProbe(dedupeKey)) {
    perfMonitor.recordSkippedRedundantProbe();
    return;
  }

  const probeCtrl = new AbortController();
  const onParentAbort = () => probeCtrl.abort();
  if (parentSignal.aborted) throw new Error('Closed');
  parentSignal.addEventListener('abort', onParentAbort, { once: true });
  let timedOut = false;
  const probeBudgetMs = isInitMap ? Math.min(SEGMENT_PROBE_TIMEOUT_MS, 2500) : Math.min(SEGMENT_PROBE_TIMEOUT_MS, 1600);
  const timer = setTimeout(() => {
    timedOut = true;
    probeCtrl.abort();
  }, probeBudgetMs);
  timer.unref?.();

  let probeRes: GatewayResponseLike | undefined;
  try {
    probeRes = await fetchGateway(targetPath, { method: 'GET', signal: probeCtrl.signal });
    if (!probeRes.ok) throw new Error('Gateway HTTP ' + probeRes.status);
    const ct = (probeRes.headers.get('content-type') || '').toLowerCase();
    if (!/^(?:video\/|audio\/|application\/octet-stream|text\/vtt)/i.test(ct)) {
      throw new Error('Non-media gateway response');
    }
    const encoding = probeRes.headers.get('content-encoding');
    if (encoding && encoding !== 'identity') throw new Error('Unexpected compression');

    const reader = probeRes.body?.getReader();
    if (!reader) throw new Error('Missing media body');

    const chunks: Buffer[] = [];
    let total = 0;
    const cap = isInitMap ? MAX_INIT_SEGMENT_CACHE : 4096;
    const minProbeBytes = isInitMap ? 8 : 188;
    let complete = false;
    try {
      while (total <= cap) {
        const { done, value } = await reader.read();
        if (done) {
          complete = true;
          break;
        }
        // Never retain bytes beyond the bounded probe. A full-size init
        // response must reach EOF before it is eligible for caching.
        const remaining = cap - total;
        const buf = Buffer.from(value.subarray(0, Math.max(0, remaining)));
        if (buf.byteLength) chunks.push(buf);
        total += value.byteLength;
        if (total > cap || (!isInitMap && total >= minProbeBytes)) break;
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }

    const sample = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
    const inspection = inspectMediaContainerHeader(sample, {
      expectedKind: route.kind,
      contentType: ct,
      isPartialRange: false,
    });
    if (!inspection.valid || inspection.integrityLevel !== 'verified-container') {
      throw new Error(inspection.reason || 'Corrupt media segment');
    }

    const declaredLength = parseStrictContentLength(probeRes.headers.get('content-length'));
    if (isInitMap && complete && declaredLength !== null && declaredLength !== total) {
      throw new Error('Truncated media transfer');
    }

    recordVerifiedProbe(dedupeKey);

    // Cache validated small fMP4 EXT-X-MAP init segment ONLY when EOF was reached
    // and exact length matches (preserves commit e5ec7aea truncation protection).
    if (
      isInitMap &&
      complete &&
      total === sample.byteLength &&
      probeRes.status === 200 &&
      !probeRes.headers.has('content-range') &&
      (declaredLength === null || declaredLength === total) &&
      sample.byteLength > 0 &&
      sample.byteLength <= MAX_INIT_SEGMENT_CACHE
    ) {
      turboCache.set(initSegmentCacheScopeKey(route, targetPath), {
        resourceType: 'init-segment',
        contentType: ct || 'video/mp4',
        body: sample,
      });
    }
  } catch (err) {
    if (timedOut) throw new Error('Gateway deadline');
    throw err;
  } finally {
    clearTimeout(timer);
    parentSignal.removeEventListener('abort', onParentAbort);
    if (probeRes?.body && !probeRes.body.locked) {
      await probeRes.body.cancel().catch(() => undefined);
    }
  }
}

/**
 * Validate and cache a child media playlist (with stampede coalescing across concurrent viewers,
 * orphan-consumer cancellation, and ticket-expiry TTL alignment).
 */
async function loadValidatedMediaPlaylist(
  key: Buffer,
  route: TurboRoute,
  childPath: string,
  signal: AbortSignal,
  timeoutMs: number,
  allowCache: boolean
): Promise<{
  rewritten: Buffer;
  cacheState: 'hit' | 'coalesced' | 'miss';
  initMapPath: string | null;
  firstSegmentPath: string | null;
}> {
  const fetchAndValidate = async (
    fetchSignal: AbortSignal
  ): Promise<{
    resourceType: 'vod-playlist' | 'live-playlist';
    contentType: string;
    body: Buffer;
    ttlMs: number;
    meta: { initMapPath: string | null; firstSegmentPath: string | null; isVod: boolean };
  }> => {
    const fetchCtrl = new AbortController();
    const onExternalAbort = () => fetchCtrl.abort();
    if (fetchSignal.aborted) throw new Error('Closed');
    fetchSignal.addEventListener('abort', onExternalAbort, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      fetchCtrl.abort();
    }, timeoutMs);
    timer.unref?.();

    let childResponse: GatewayResponseLike | undefined;
    try {
      childResponse = await fetchGateway(childPath, {
        method: 'GET',
        signal: fetchCtrl.signal,
      });
      if (!childResponse.ok) throw new Error('Gateway HTTP ' + childResponse.status);
      const media = await readManifest(childResponse);
      const timeline = inspectTurboMediaPlaylist(media, childPath);
      if (!timeline.valid) throw new Error(timeline.customErrorVideo ? 'Custom error video' : 'Invalid HLS');
      const now = Date.now();
      const ticketExpiresAt = now + TICKET_LIFETIME_MS;
      const rewrittenText = rewriteTurboManifest(
        media,
        childPath,
        (nested) => publicPrefix() + '/api/turbostream/media/' + sealTurboTicket(key, route, nested, now)
      );
      const ttlMs = allowCache
        ? turboCache.computePlaylistTtlMs(
            media,
            false,
            route.kind === 'vod-hls' || timeline.isVod,
            ticketExpiresAt,
            now
          )
        : 0;
      return {
        resourceType: timeline.isVod || route.kind === 'vod-hls' ? 'vod-playlist' : 'live-playlist',
        contentType: 'application/vnd.apple.mpegurl; charset=utf-8',
        body: Buffer.from(rewrittenText, 'utf8'),
        ttlMs,
        meta: {
          initMapPath: timeline.initMapPath,
          firstSegmentPath: timeline.firstSegmentPath,
          isVod: timeline.isVod,
        },
      };
    } catch (err) {
      if (timedOut) throw new Error('Gateway deadline');
      throw err;
    } finally {
      clearTimeout(timer);
      fetchSignal.removeEventListener('abort', onExternalAbort);
      if (childResponse?.body && !childResponse.body.locked) {
        await childResponse.body.cancel().catch(() => undefined);
      }
    }
  };

  if (!allowCache) {
    const direct = await fetchAndValidate(signal);
    return {
      rewritten: direct.body,
      cacheState: 'miss',
      initMapPath: direct.meta.initMapPath,
      firstSegmentPath: direct.meta.firstSegmentPath,
    };
  }

  const cacheKey = manifestCacheScopeKey(route, childPath);
  const { entry, cacheState } = await turboCache.getOrLoad(cacheKey, fetchAndValidate, { signal });
  return {
    rewritten: entry.body,
    cacheState,
    initMapPath: entry.meta?.initMapPath ?? null,
    firstSegmentPath: entry.meta?.firstSegmentPath ?? null,
  };
}

/**
 * Validate, qualify (child playlist + real media bytes probe), and cache an initial HLS master/entry
 * playlist so concurrent viewers joining the same stream coalesce into a single gateway sequence.
 */
async function loadQualifiedInitialHls(
  key: Buffer,
  route: TurboRoute,
  path: string,
  signal: AbortSignal,
  allowCache: boolean
): Promise<{ rewritten: Buffer; cacheState: 'hit' | 'coalesced' | 'miss' }> {
  const fetchAndQualify = async (
    leaderSignal: AbortSignal
  ): Promise<{
    resourceType: 'master' | 'vod-playlist' | 'live-playlist';
    contentType: string;
    body: Buffer;
    ttlMs: number;
  }> => {
    const entryCtrl = new AbortController();
    const onLeaderAbort = () => entryCtrl.abort();
    if (leaderSignal.aborted) throw new Error('Closed');
    leaderSignal.addEventListener('abort', onLeaderAbort, { once: true });
    let timedOut = false;
    const entryTimer = setTimeout(() => {
      timedOut = true;
      entryCtrl.abort();
    }, ENTRY_TIMEOUT_MS);
    entryTimer.unref?.();

    let upstream: GatewayResponseLike | undefined;
    try {
      upstream = await fetchGateway(path, { method: 'GET', signal: entryCtrl.signal });
      if (!upstream.ok) throw new Error('Gateway HTTP ' + upstream.status);
      const body = await readManifest(upstream);
      const now = Date.now();
      const ticketExpiresAt = now + TICKET_LIFETIME_MS;
      const rewrittenText = rewriteTurboManifest(
        body,
        path,
        (child) => publicPrefix() + '/api/turbostream/media/' + sealTurboTicket(key, route, child, now)
      );

      const master = parseTurboMasterPlaylist(body, path);
      if (master.unsupportedReason) {
        throw new Error(master.unsupportedReason);
      }

      clearTimeout(entryTimer);
      if (master.isMaster) {
        const primaryVariant = master.variants[0];
        if (!primaryVariant) throw new Error('Invalid HLS');
        const childResult = await loadValidatedMediaPlaylist(
          key,
          route,
          primaryVariant.path,
          leaderSignal,
          2500,
          allowCache
        );
        if (childResult.initMapPath) {
          await probeInitialMediaSegment(route, childResult.initMapPath, true, leaderSignal);
        } else if (childResult.firstSegmentPath) {
          await probeInitialMediaSegment(route, childResult.firstSegmentPath, false, leaderSignal);
        }
        const ttlMs = allowCache
          ? turboCache.computePlaylistTtlMs(body, true, route.kind === 'vod-hls', ticketExpiresAt, now)
          : 0;
        return {
          resourceType: route.kind === 'vod-hls' ? 'vod-playlist' : 'master',
          contentType: 'application/vnd.apple.mpegurl; charset=utf-8',
          body: Buffer.from(rewrittenText, 'utf8'),
          ttlMs,
        };
      }

      const timeline = inspectTurboMediaPlaylist(body, path);
      if (!timeline.valid) throw new Error(timeline.customErrorVideo ? 'Custom error video' : 'Invalid HLS');
      if (timeline.initMapPath) {
        await probeInitialMediaSegment(route, timeline.initMapPath, true, leaderSignal);
      } else if (timeline.firstSegmentPath) {
        await probeInitialMediaSegment(route, timeline.firstSegmentPath, false, leaderSignal);
      }
      const ttlMs = allowCache
        ? turboCache.computePlaylistTtlMs(
            body,
            false,
            route.kind === 'vod-hls' || timeline.isVod,
            ticketExpiresAt,
            now
          )
        : 0;
      return {
        resourceType: timeline.isVod || route.kind === 'vod-hls' ? 'vod-playlist' : 'live-playlist',
        contentType: 'application/vnd.apple.mpegurl; charset=utf-8',
        body: Buffer.from(rewrittenText, 'utf8'),
        ttlMs,
      };
    } catch (err) {
      if (timedOut) throw new Error('Gateway deadline');
      throw err;
    } finally {
      clearTimeout(entryTimer);
      leaderSignal.removeEventListener('abort', onLeaderAbort);
      if (upstream?.body && !upstream.body.locked) {
        await upstream.body.cancel().catch(() => undefined);
      }
    }
  };

  if (!allowCache) {
    const direct = await fetchAndQualify(signal);
    return { rewritten: direct.body, cacheState: 'miss' };
  }

  const cacheKey = masterCacheScopeKey(route, path);
  const { entry, cacheState } = await turboCache.getOrLoad(cacheKey, fetchAndQualify, { signal });
  return { rewritten: entry.body, cacheState };
}

/**
 * Read only the leading chunk(s) required for container verification before sending HTTP headers,
 * then stream the remainder directly with full backpressure (zero full-file buffering).
 */
async function readLeadingProbeFromStream(
  bodyStream: NonNullable<GatewayResponseLike['body']>,
  options: {
    expectedKind: TurboRoute['kind'];
    contentType: string;
    isPartialRange: boolean;
    rangeStart?: number;
    expectedLength: number | null;
  }
): Promise<{
  firstChunk: Buffer;
  inspection: MediaInspectionResult;
  reader: ReadableStreamDefaultReader<Uint8Array>;
  doneAfterProbe: boolean;
}> {
  const reader = bodyStream.getReader();
  const probeChunks: Buffer[] = [];
  let probeBytes = 0;
  let doneAfterProbe = false;
  const targetProbeBytes = options.isPartialRange
    ? options.expectedLength !== null
      ? Math.min(options.expectedLength, options.rangeStart === 0 ? 188 : 64)
      : options.rangeStart === 0
        ? 188
        : 64
    : 188;
  const minBytes = Math.max(1, targetProbeBytes);

  try {
    while (probeBytes < minBytes) {
      const { done, value } = await reader.read();
      if (done) {
        doneAfterProbe = true;
        break;
      }
      if (value && value.byteLength > 0) {
        const buf = Buffer.from(value);
        probeChunks.push(buf);
        probeBytes += buf.byteLength;
        if (probeBytes >= 8) {
          const quick = inspectMediaContainerHeader(
            probeChunks.length === 1 ? probeChunks[0] : Buffer.concat(probeChunks),
            options
          );
          if (
            quick.valid &&
            quick.integrityLevel === 'verified-container' &&
            (quick.container === 'mp4-bmff' || quick.container === 'webvtt')
          ) {
            break;
          }
          if (!quick.valid && quick.reason === 'Non-media gateway response') {
            break;
          }
        }
      }
    }
  } catch (err) {
    await reader.cancel().catch(() => undefined);
    throw err;
  }

  const firstChunk = probeChunks.length === 1 ? probeChunks[0] : Buffer.concat(probeChunks);
  if (doneAfterProbe && options.expectedLength !== null && firstChunk.byteLength !== options.expectedLength) {
    await reader.cancel().catch(() => undefined);
    throw new Error('Truncated media transfer');
  }

  const inspection = inspectMediaContainerHeader(firstChunk, options);
  if (!inspection.valid) {
    await reader.cancel().catch(() => undefined);
    throw new Error(inspection.reason || 'Corrupt media segment');
  }

  return { firstChunk, inspection, reader, doneAfterProbe };
}

function createPrefixedReadable(
  firstChunk: Buffer,
  reader: ReadableStreamDefaultReader<Uint8Array>,
  doneAfterProbe: boolean
): Readable {
  let sentPrefix = false;
  return new Readable({
    async read() {
      if (!sentPrefix) {
        sentPrefix = true;
        if (firstChunk.byteLength > 0) {
          this.push(firstChunk);
          if (doneAfterProbe) this.push(null);
          return;
        }
      }
      if (doneAfterProbe) {
        this.push(null);
        return;
      }
      try {
        const { done, value } = await reader.read();
        if (done) {
          this.push(null);
          return;
        }
        this.push(Buffer.from(value));
      } catch (err) {
        this.destroy(err instanceof Error ? err : new Error('Gateway transport failure'));
      }
    },
    destroy(err, callback) {
      void reader.cancel().catch(() => undefined);
      callback(err);
    },
  });
}

async function deliver(
  req: express.Request,
  res: express.Response,
  route: TurboRoute,
  path: string,
  initial: boolean
): Promise<void> {
  const key = KEY;
  if (!key || safeTurboPath(path) !== path) throw new Error('Gateway unavailable');
  if (active >= MAX_IN_FLIGHT) throw new Error('Gateway capacity');

  const rangeRaw = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
  let parsedRange: ParsedRangeRequest | null = null;
  if (rangeRaw) {
    parsedRange = parseSingleByteRange(rangeRaw);
    if (!parsedRange.valid) throw new Error('Unsupported range');
  }

  const startedAt = performance.now();
  const isManifestPath = /\.m3u8(?:\?|$)/i.test(path);
  const isInitialHls = initial && isTurboHls(route);
  const isManifestRequest = isInitialHls || isManifestPath;
  const allowCache = isCacheablePublicRequest(req, route, isManifestRequest);
  const manifestMethodAllowed = req.method === 'GET' || req.method === 'HEAD';
  const manifestRangeAllowed = isBenignManifestRangeHeader(rangeRaw);

  // Fast-path L1 cache + stampede coalescing for initial HLS master/entry manifests
  if (isInitialHls) {
    if (!manifestMethodAllowed || !manifestRangeAllowed) {
      throw new Error('Unsupported manifest request');
    }
    const ctrl = new AbortController();
    const closed = () => {
      if (!res.writableEnded) ctrl.abort();
    };
    res.once('close', closed);
    active++;
    try {
      const { rewritten, cacheState } = await loadQualifiedInitialHls(
        key,
        route,
        path,
        ctrl.signal,
        allowCache
      );
      if (ctrl.signal.aborted || res.destroyed) throw new Error('Closed');
      const elapsedMs = performance.now() - startedAt;
      perfMonitor.recordTtfb(elapsedMs);
      perfMonitor.recordManifestDelivered(elapsedMs, cacheState === 'hit');
      sendHlsManifestResponse(req, res, {
        body: rewritten,
        routeHeader: 'turbostream',
        cacheState,
      });
      return;
    } finally {
      res.off('close', closed);
      active--;
    }
  }

  // Fast-path L1 cache + stampede coalescing for child media playlists (and prewarmed child playlists)
  if (!initial && isManifestPath) {
    if (!manifestMethodAllowed || !manifestRangeAllowed) {
      throw new Error('Unsupported manifest request');
    }
    const ctrl = new AbortController();
    const closed = () => {
      if (!res.writableEnded) ctrl.abort();
    };
    res.once('close', closed);
    active++;
    try {
      const { rewritten, cacheState } = await loadValidatedMediaPlaylist(
        key,
        route,
        path,
        ctrl.signal,
        CHILD_MANIFEST_TIMEOUT_MS,
        allowCache
      );
      if (ctrl.signal.aborted || res.destroyed) throw new Error('Closed');
      const elapsedMs = performance.now() - startedAt;
      perfMonitor.recordTtfb(elapsedMs);
      perfMonitor.recordManifestDelivered(elapsedMs, cacheState === 'hit');
      sendHlsManifestResponse(req, res, {
        body: rewritten,
        routeHeader: 'turbostream',
        cacheState,
      });
      return;
    } finally {
      res.off('close', closed);
      active--;
    }
  }

  // Fast-path L1 cache for prewarmed complete fMP4 init segments (GET without Range, public route)
  if (!initial && !isManifestPath && allowCache) {
    const cachedInit = turboCache.get(initSegmentCacheScopeKey(route, path));
    if (cachedInit) {
      const elapsedMs = performance.now() - startedAt;
      perfMonitor.recordTtfb(elapsedMs);
      perfMonitor.recordVerifiedMediaSegment(elapsedMs, cachedInit.byteLength, 'mp4-bmff');
      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Type', cachedInit.contentType);
      res.setHeader('Content-Length', String(cachedInit.byteLength));
      res.setHeader('X-Riffan-Media-Route', 'turbostream');
      res.setHeader('X-Riffan-Turbo-Cache', 'hit');
      res.status(200).send(cachedInit.body);
      return;
    }
  }

  const ctrl = new AbortController();
  const closed = () => {
    if (!res.writableEnded) ctrl.abort();
  };
  res.once('close', closed);

  const budget = initial
    ? ENTRY_TIMEOUT_MS
    : isManifestPath
      ? CHILD_MANIFEST_TIMEOUT_MS
      : CHILD_MEDIA_TIMEOUT_MS;
  let deadlineExpired = false;
  const timeout = setTimeout(() => {
    deadlineExpired = true;
    ctrl.abort();
  }, budget);
  timeout.unref?.();

  let upstream: GatewayResponseLike | undefined;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  const resetIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => ctrl.abort(), 20_000);
    idleTimer.unref?.();
  };

  active++;
  try {
    upstream = await fetchGateway(path, {
      method: req.method === 'HEAD' ? 'HEAD' : 'GET',
      signal: ctrl.signal,
      range: rangeRaw || undefined,
    });

    // Handle RFC 9110 HTTP 416 Range Not Satisfiable cleanly without penalizing the route
    if (upstream.status === 416 && parsedRange && parsedRange.valid) {
      const rangeCheck = validateRangeAndLengthResponse({
        requestedRange: parsedRange,
        status: 416,
        contentRangeHeader: upstream.headers.get('content-range'),
        contentLengthHeader: upstream.headers.get('content-length'),
      });
      if (!rangeCheck.valid) throw new Error('Invalid range response');
      clearTimeout(timeout);
      if (ctrl.signal.aborted || res.destroyed) throw new Error('Closed');
      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Riffan-Media-Route', 'turbostream');
      const cr416 = upstream.headers.get('content-range');
      if (cr416) res.setHeader('Content-Range', cr416);
      res.status(416).end();
      return;
    }

    if (!upstream.ok) {
      throw new Error('Gateway HTTP ' + upstream.status);
    }

    const ct = (upstream.headers.get('content-type') || '').toLowerCase();
    const isManifest = ct.includes('mpegurl') || isManifestPath;

    if (isManifest) {
      if (!manifestMethodAllowed || !manifestRangeAllowed) {
        throw new Error('Unsupported manifest request');
      }
      const body = await readManifest(upstream);
      const timeline = inspectTurboMediaPlaylist(body, path);
      if (!timeline.valid) throw new Error(timeline.customErrorVideo ? 'Custom error video' : 'Invalid HLS');
      const rewritten = rewriteTurboManifest(
        body,
        path,
        (child) => publicPrefix() + '/api/turbostream/media/' + sealTurboTicket(key, route, child)
      );
      if (ctrl.signal.aborted || res.destroyed) throw new Error('Closed');
      const elapsedMs = performance.now() - startedAt;
      perfMonitor.recordTtfb(elapsedMs);
      perfMonitor.recordManifestDelivered(elapsedMs, false);

      sendHlsManifestResponse(req, res, {
        body: Buffer.from(rewritten, 'utf8'),
        routeHeader: 'turbostream',
        cacheState: 'miss',
      });
      return;
    }

    if (!/^(?:video\/|audio\/|application\/octet-stream|text\/vtt)/i.test(ct)) {
      throw new Error('Non-media gateway response');
    }
    if (initial && route.kind === 'vod-mp4' && !/^(?:video\/mp4|application\/octet-stream)/i.test(ct)) {
      throw new Error('Not MP4');
    }
    const encoding = upstream.headers.get('content-encoding');
    if (encoding && encoding !== 'identity') throw new Error('Unexpected compression');

    const rangeValidation = validateRangeAndLengthResponse({
      requestedRange: parsedRange,
      status: upstream.status,
      contentRangeHeader: upstream.headers.get('content-range'),
      contentLengthHeader: upstream.headers.get('content-length'),
    });
    if (!rangeValidation.valid) {
      throw new Error(rangeValidation.reason || 'Invalid range response');
    }

    if (req.method === 'HEAD') {
      clearTimeout(timeout);
      if (ctrl.signal.aborted || res.destroyed) throw new Error('Closed');
      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Type', ct);
      res.setHeader('X-Riffan-Media-Route', 'turbostream');
      for (const header of ['content-length', 'content-range', 'accept-ranges']) {
        const value = upstream.headers.get(header);
        if (value) res.setHeader(header, value);
      }
      res.status(upstream.status).end();
      return;
    }

    const bodyStream = upstream.body;
    if (!bodyStream) throw new Error('Missing media body');

    const { firstChunk, inspection, reader, doneAfterProbe } = await readLeadingProbeFromStream(
      bodyStream,
      {
        expectedKind: route.kind,
        contentType: ct,
        isPartialRange: upstream.status === 206,
        rangeStart: rangeValidation.parsedContentRange?.start,
        expectedLength: rangeValidation.expectedLength,
      }
    );

    clearTimeout(timeout);
    if (ctrl.signal.aborted || res.destroyed) {
      await reader.cancel().catch(() => undefined);
      throw new Error('Closed');
    }

    const ttfbMs = performance.now() - startedAt;
    perfMonitor.recordTtfb(ttfbMs);

    applyProxyCorsHeaders(res, getOrCreateRequestId(req));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', ct);
    res.setHeader('X-Riffan-Media-Route', 'turbostream');
    res.setHeader('X-Riffan-Turbo-Cache', 'bypass');
    res.setHeader('X-Riffan-Turbo-Integrity', inspection.integrityLevel);
    for (const header of ['content-length', 'content-range', 'accept-ranges']) {
      const value = upstream.headers.get(header);
      if (value) res.setHeader(header, value);
    }
    res.status(upstream.status);
    res.flushHeaders();
    resetIdle();

    let streamedBytes = 0;
    const watchdog = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        resetIdle();
        streamedBytes += chunk.byteLength;
        callback(null, chunk);
      },
    });
    const sourceReadable = createPrefixedReadable(firstChunk, reader, doneAfterProbe);
    await pipeline(sourceReadable, watchdog, res, { signal: ctrl.signal });

    // Detect truncated transfer against declared Content-Length / Content-Range span
    if (
      rangeValidation.expectedLength !== null &&
      streamedBytes !== rangeValidation.expectedLength
    ) {
      throw new Error('Truncated media transfer');
    }

    const totalMs = performance.now() - startedAt;
    if (inspection.integrityLevel === 'verified-container') {
      perfMonitor.recordVerifiedMediaSegment(totalMs, streamedBytes, inspection.container);
    } else {
      perfMonitor.recordPartialRangeDelivery(totalMs, streamedBytes);
    }
  } catch (error) {
    if (deadlineExpired) throw new Error('Gateway deadline');
    throw error;
  } finally {
    clearTimeout(timeout);
    clearTimeout(idleTimer);
    res.off('close', closed);
    if (upstream?.body && !upstream.body.locked) {
      await upstream.body.cancel().catch(() => undefined);
    }
    active--;
  }
}

const DIRECT_ENTRY_TIMEOUT_MS = 4500;

function isCacheableDirectRequest(
  req: express.Request,
  ticket: DirectTurboTicket,
  isManifestRequest = false
): boolean {
  if (ticket.kind === 'aes-key') return false;
  if (isManifestRequest) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
    if (rangeHeader && !isBenignManifestRangeHeader(rangeHeader)) return false;
  } else {
    if (req.method !== 'GET') return false;
    if (typeof req.headers.range === 'string' && req.headers.range.trim()) return false;
  }
  if (typeof req.headers.authorization === 'string' && req.headers.authorization.trim()) return false;
  if (typeof req.headers.cookie === 'string' && req.headers.cookie.trim()) return false;
  return true;
}

function directUrlHash(url: string, referer?: string): string {
  return createHash('sha256')
    .update(`${url}\0${referer || ''}`)
    .digest('hex')
    .slice(0, 24);
}

function directMasterCacheKey(id: string, url: string, referer?: string): string {
  return `dm:${id}:${publicPrefix()}:${directUrlHash(url, referer)}`;
}

function directPlaylistCacheKey(id: string, url: string, referer?: string): string {
  return `dp:${id}:${publicPrefix()}:${directUrlHash(url, referer)}`;
}

function directInitCacheKey(id: string, url: string, referer?: string): string {
  return `di:${id}:${directUrlHash(url, referer)}`;
}

function directProbeKey(id: string, url: string, referer?: string): string {
  return `dprobe:${id}:${directUrlHash(url, referer)}`;
}

function directExpectedContainerKind(kind: DirectResourceKind): TurboRoute['kind'] {
  if (kind === 'aes-key') return 'live-ts';
  return kind;
}

function isDirectHlsKind(kind: DirectResourceKind): boolean {
  return kind === 'live-hls' || kind === 'vod-hls';
}

function shouldAutoPromoteToDirect(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.message === 'Custom error video' || error.message === 'Unsupported master layout';
}

/**
 * Probe the first segment or EXT-X-MAP init segment from a direct origin to verify real
 * container bytes (MPEG-TS 0x47 / ISO BMFF ftyp/moof / WebVTT) before committing a master.
 * Never buffers full segments in RAM and NEVER caches truncated init segments.
 */
async function probeDirectMediaSegment(
  ticketId: string,
  targetUrl: string,
  expectedKind: TurboRoute['kind'],
  isInitMap: boolean,
  referer: string | undefined,
  parentSignal: AbortSignal
): Promise<void> {
  const initKey = directInitCacheKey(ticketId, targetUrl, referer);
  if (isInitMap && turboCache.peek(initKey)) {
    perfMonitor.recordSkippedRedundantProbe();
    return;
  }
  const dedupeKey = directProbeKey(ticketId, targetUrl, referer);
  if (!isInitMap && hasRecentVerifiedProbe(dedupeKey)) {
    perfMonitor.recordSkippedRedundantProbe();
    return;
  }

  const probeCtrl = new AbortController();
  const onParentAbort = () => probeCtrl.abort();
  if (parentSignal.aborted) throw new Error('Closed');
  parentSignal.addEventListener('abort', onParentAbort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    probeCtrl.abort();
  }, SEGMENT_PROBE_TIMEOUT_MS);
  timer.unref?.();

  let probeRes: GatewayResponseLike | undefined;
  try {
    const fetched = await fetchDirectOriginSafely(targetUrl, {
      method: 'GET',
      signal: probeCtrl.signal,
      referer,
      isManifest: false,
    });
    probeRes = fetched.response;
    if (!probeRes.ok) throw new Error('Gateway HTTP ' + probeRes.status);
    const ct = (probeRes.headers.get('content-type') || '').toLowerCase();
    if (!/^(?:video\/|audio\/|application\/octet-stream|text\/vtt)/i.test(ct)) {
      throw new Error('Non-media gateway response');
    }
    const encoding = probeRes.headers.get('content-encoding');
    if (encoding && encoding !== 'identity') throw new Error('Unexpected compression');

    const reader = probeRes.body?.getReader();
    if (!reader) throw new Error('Missing media body');

    const chunks: Buffer[] = [];
    let total = 0;
    const cap = isInitMap ? MAX_INIT_SEGMENT_CACHE : 4096;
    const minProbeBytes = isInitMap ? 8 : 188;
    let complete = false;
    try {
      while (total <= cap) {
        const { done, value } = await reader.read();
        if (done) {
          complete = true;
          break;
        }
        const remaining = cap - total;
        const buf = Buffer.from(value.subarray(0, Math.max(0, remaining)));
        if (buf.byteLength) chunks.push(buf);
        total += value.byteLength;
        if (total > cap || (!isInitMap && total >= minProbeBytes)) break;
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }

    const sample = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
    const inspection = inspectMediaContainerHeader(sample, {
      expectedKind,
      contentType: ct,
      isPartialRange: false,
    });
    if (!inspection.valid || inspection.integrityLevel !== 'verified-container') {
      throw new Error(inspection.reason || 'Corrupt media segment');
    }

    const declaredLength = parseStrictContentLength(probeRes.headers.get('content-length'));
    if (isInitMap && complete && declaredLength !== null && declaredLength !== total) {
      throw new Error('Truncated media transfer');
    }

    recordVerifiedProbe(dedupeKey);

    if (
      isInitMap &&
      complete &&
      total === sample.byteLength &&
      probeRes.status === 200 &&
      !probeRes.headers.has('content-range') &&
      (declaredLength === null || declaredLength === total) &&
      sample.byteLength > 0 &&
      sample.byteLength <= MAX_INIT_SEGMENT_CACHE
    ) {
      turboCache.set(initKey, {
        resourceType: 'init-segment',
        contentType: ct || 'video/mp4',
        body: sample,
      });
    }
  } catch (err) {
    if (timedOut) throw new Error('Gateway deadline');
    throw err;
  } finally {
    clearTimeout(timer);
    parentSignal.removeEventListener('abort', onParentAbort);
    if (probeRes?.body && !probeRes.body.locked) {
      await probeRes.body.cancel().catch(() => undefined);
    }
  }
}

/**
 * Validate, rewrite, and cache a direct-origin child media playlist with stampede coalescing
 * and fresh sliding-window direct tickets.
 */
async function loadValidatedDirectHlsPlaylist(
  key: Buffer,
  ticket: DirectTurboTicket,
  targetUrl: string,
  signal: AbortSignal,
  timeoutMs: number,
  allowCache: boolean
): Promise<{
  rewritten: Buffer;
  cacheState: 'hit' | 'coalesced' | 'miss';
  initMapUrl: string | null;
  firstSegmentUrl: string | null;
}> {
  const fetchAndValidate = async (
    fetchSignal: AbortSignal
  ): Promise<{
    resourceType: 'vod-playlist' | 'live-playlist';
    contentType: string;
    body: Buffer;
    ttlMs: number;
    meta: { initMapPath: string | null; firstSegmentPath: string | null; isVod: boolean };
  }> => {
    const fetchCtrl = new AbortController();
    const onExternalAbort = () => fetchCtrl.abort();
    if (fetchSignal.aborted) throw new Error('Closed');
    fetchSignal.addEventListener('abort', onExternalAbort, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      fetchCtrl.abort();
    }, timeoutMs);
    timer.unref?.();

    let childResponse: GatewayResponseLike | undefined;
    try {
      const fetched = await fetchDirectOriginSafely(targetUrl, {
        method: 'GET',
        signal: fetchCtrl.signal,
        referer: ticket.referer,
        isManifest: true,
      });
      childResponse = fetched.response;
      if (!childResponse.ok) throw new Error('Gateway HTTP ' + childResponse.status);
      const media = await readManifest(childResponse);
      const inspection = inspectDirectHlsPlaylist(media, fetched.finalUrl);
      if (!inspection.valid || inspection.isMaster) {
        throw new Error(inspection.unsupportedReason || 'Invalid HLS');
      }
      const now = Date.now();
      const isVod = ticket.kind === 'vod-hls' || inspection.isVod;
      const ticketExpiresAt = now + 4 * 60 * 60_000;
      const rewrittenText = rewriteDirectHlsManifest(
        media,
        fetched.finalUrl,
        isVod,
        (nestedUrl, nestedKind) =>
          publicPrefix() +
          '/api/turbostream/media/' +
          sealDirectTurboTicket(
            key,
            {
              id: ticket.id,
              url: nestedUrl,
              kind: nestedKind,
              referer: ticket.referer,
            },
            now
          )
      );
      const ttlMs = allowCache
        ? turboCache.computePlaylistTtlMs(media, false, isVod, ticketExpiresAt, now)
        : 0;
      return {
        resourceType: isVod ? 'vod-playlist' : 'live-playlist',
        contentType: 'application/vnd.apple.mpegurl; charset=utf-8',
        body: Buffer.from(rewrittenText, 'utf8'),
        ttlMs,
        meta: {
          initMapPath: inspection.initMapUrl,
          firstSegmentPath: inspection.firstSegmentUrl,
          isVod,
        },
      };
    } catch (err) {
      if (timedOut) throw new Error('Gateway deadline');
      throw err;
    } finally {
      clearTimeout(timer);
      fetchSignal.removeEventListener('abort', onExternalAbort);
      if (childResponse?.body && !childResponse.body.locked) {
        await childResponse.body.cancel().catch(() => undefined);
      }
    }
  };

  if (!allowCache) {
    const direct = await fetchAndValidate(signal);
    return {
      rewritten: direct.body,
      cacheState: 'miss',
      initMapUrl: direct.meta.initMapPath,
      firstSegmentUrl: direct.meta.firstSegmentPath,
    };
  }

  const cacheKey = directPlaylistCacheKey(ticket.id, targetUrl, ticket.referer);
  const { entry, cacheState } = await turboCache.getOrLoad(cacheKey, fetchAndValidate, { signal });
  return {
    rewritten: entry.body,
    cacheState,
    initMapUrl: entry.meta?.initMapPath ?? null,
    firstSegmentUrl: entry.meta?.firstSegmentPath ?? null,
  };
}

function scheduleDirectPrewarm(
  key: Buffer,
  ticket: DirectTurboTicket,
  variants: DirectMasterVariant[],
  alreadyWarmedUrl: string,
  allowCache: boolean
): void {
  if (!featureFlags.prewarmEnabled || !allowCache || variants.length === 0) return;
  const candidates = selectPrewarmVariants(variants).filter((v) => v.url !== alreadyWarmedUrl);
  if (candidates.length === 0) return;

  const underBackpressure = active >= Math.floor(MAX_IN_FLIGHT * 0.7);
  for (const variant of candidates) {
    const cacheKey = directPlaylistCacheKey(ticket.id, variant.url, ticket.referer);
    if (turboCache.peek(cacheKey)) continue;
    prewarmController.schedule(async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), DIRECT_PREWARM_TIMEOUT_MS);
      timer.unref?.();
      try {
        const warmed = await loadValidatedDirectHlsPlaylist(
          key,
          ticket,
          variant.url,
          ctrl.signal,
          DIRECT_PREWARM_TIMEOUT_MS,
          true
        );
        if (warmed.initMapUrl) {
          await probeDirectMediaSegment(
            ticket.id,
            warmed.initMapUrl,
            'vod-mp4',
            true,
            ticket.referer,
            ctrl.signal
          );
        }
      } finally {
        clearTimeout(timer);
      }
    }, underBackpressure);
  }
}

/**
 * Validate, qualify (primary child playlist + real media container probe), cache,
 * and prewarm a direct-origin initial HLS master or media playlist.
 */
async function loadQualifiedInitialDirectHls(
  key: Buffer,
  ticket: DirectTurboTicket,
  signal: AbortSignal,
  allowCache: boolean
): Promise<{ rewritten: Buffer; cacheState: 'hit' | 'coalesced' | 'miss' }> {
  const fetchAndQualify = async (
    leaderSignal: AbortSignal
  ): Promise<{
    resourceType: 'master' | 'vod-playlist' | 'live-playlist';
    contentType: string;
    body: Buffer;
    ttlMs: number;
  }> => {
    const entryCtrl = new AbortController();
    const onLeaderAbort = () => entryCtrl.abort();
    if (leaderSignal.aborted) throw new Error('Closed');
    leaderSignal.addEventListener('abort', onLeaderAbort, { once: true });
    let timedOut = false;
    const entryTimer = setTimeout(() => {
      timedOut = true;
      entryCtrl.abort();
    }, DIRECT_ENTRY_TIMEOUT_MS);
    entryTimer.unref?.();

    let upstream: GatewayResponseLike | undefined;
    try {
      const fetched = await fetchDirectOriginSafely(ticket.url, {
        method: 'GET',
        signal: entryCtrl.signal,
        referer: ticket.referer,
        isManifest: true,
      });
      upstream = fetched.response;
      if (!upstream.ok) throw new Error('Gateway HTTP ' + upstream.status);
      const body = await readManifest(upstream);
      const inspection = inspectDirectHlsPlaylist(body, fetched.finalUrl);
      if (!inspection.valid) {
        throw new Error(inspection.unsupportedReason || 'Invalid HLS');
      }

      const now = Date.now();
      const isVod = ticket.kind === 'vod-hls' || inspection.isVod;
      const ticketExpiresAt = now + 4 * 60 * 60_000;
      const rewrittenText = rewriteDirectHlsManifest(
        body,
        fetched.finalUrl,
        isVod,
        (childUrl, childKind) =>
          publicPrefix() +
          '/api/turbostream/media/' +
          sealDirectTurboTicket(
            key,
            {
              id: ticket.id,
              url: childUrl,
              kind: childKind,
              referer: ticket.referer,
            },
            now
          )
      );

      clearTimeout(entryTimer);

      if (inspection.isMaster) {
        const prewarmSelection = selectPrewarmVariants(inspection.variants);
        const primaryVariant = prewarmSelection[0] || inspection.variants[0];
        if (!primaryVariant) throw new Error('Invalid HLS');

        // Return the validated master manifest immediately without blocking on a second upstream
        // round-trip; warm primary + secondary ABR variants (and any fMP4 init segment) in the background.
        scheduleDirectPrewarm(key, ticket, inspection.variants, '', allowCache);

        const ttlMs = allowCache
          ? turboCache.computePlaylistTtlMs(body, true, isVod, ticketExpiresAt, now)
          : 0;
        return {
          resourceType: isVod ? 'vod-playlist' : 'master',
          contentType: 'application/vnd.apple.mpegurl; charset=utf-8',
          body: Buffer.from(rewrittenText, 'utf8'),
          ttlMs,
        };
      }

      if (inspection.initMapUrl && featureFlags.prewarmEnabled && allowCache) {
        const underBackpressure = active >= Math.floor(MAX_IN_FLIGHT * 0.7);
        const initUrl = inspection.initMapUrl;
        prewarmController.schedule(async () => {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), DIRECT_PREWARM_TIMEOUT_MS);
          timer.unref?.();
          try {
            await probeDirectMediaSegment(ticket.id, initUrl, 'vod-mp4', true, ticket.referer, ctrl.signal);
          } finally {
            clearTimeout(timer);
          }
        }, underBackpressure);
      }
      const ttlMs = allowCache
        ? turboCache.computePlaylistTtlMs(body, false, isVod, ticketExpiresAt, now)
        : 0;
      return {
        resourceType: isVod ? 'vod-playlist' : 'live-playlist',
        contentType: 'application/vnd.apple.mpegurl; charset=utf-8',
        body: Buffer.from(rewrittenText, 'utf8'),
        ttlMs,
      };
    } catch (err) {
      if (timedOut) throw new Error('Gateway deadline');
      throw err;
    } finally {
      clearTimeout(entryTimer);
      leaderSignal.removeEventListener('abort', onLeaderAbort);
      if (upstream?.body && !upstream.body.locked) {
        await upstream.body.cancel().catch(() => undefined);
      }
    }
  };

  if (!allowCache) {
    const direct = await fetchAndQualify(signal);
    return { rewritten: direct.body, cacheState: 'miss' };
  }

  const cacheKey = directMasterCacheKey(ticket.id, ticket.url, ticket.referer);
  const { entry, cacheState } = await turboCache.getOrLoad(cacheKey, fetchAndQualify, { signal });
  return { rewritten: entry.body, cacheState };
}

/**
 * Deliver an authorized, DNS-pinned direct-origin resource (HLS master/child, AES-128 key,
 * live MPEG-TS/fMP4 segment, or VOD MP4 byte-range stream) via Turbo Edge Direct.
 */
async function deliverDirect(
  req: express.Request,
  res: express.Response,
  ticket: DirectTurboTicket
): Promise<void> {
  const key = KEY;
  if (!key || !featureFlags.directEdgeEnabled) throw new Error('Gateway unavailable');
  if (active >= MAX_IN_FLIGHT) throw new Error('Gateway capacity');

  const rangeRaw = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
  let parsedRange: ParsedRangeRequest | null = null;
  if (rangeRaw) {
    parsedRange = parseSingleByteRange(rangeRaw);
    if (!parsedRange.valid) throw new Error('Unsupported range');
  }

  const startedAt = performance.now();
  const isDirectHlsRequest = isDirectHlsKind(ticket.kind);
  const allowCache = isCacheableDirectRequest(req, ticket, isDirectHlsRequest);
  const renewedTicket = !ticket.initial && shouldRenewDirectTicket(ticket);
  const manifestMethodAllowed = req.method === 'GET' || req.method === 'HEAD';
  const manifestRangeAllowed = isBenignManifestRangeHeader(rangeRaw);

  // 1. Initial Direct HLS (master or direct media playlist)
  if (ticket.initial && isDirectHlsRequest) {
    if (!manifestMethodAllowed || !manifestRangeAllowed) {
      throw new Error('Unsupported manifest request');
    }
    const ctrl = new AbortController();
    const closed = () => {
      if (!res.writableEnded) ctrl.abort();
    };
    res.once('close', closed);
    active++;
    try {
      const { rewritten, cacheState } = await loadQualifiedInitialDirectHls(
        key,
        ticket,
        ctrl.signal,
        allowCache
      );
      if (ctrl.signal.aborted || res.destroyed) throw new Error('Closed');
      const elapsedMs = performance.now() - startedAt;
      perfMonitor.recordTtfb(elapsedMs);
      perfMonitor.recordManifestDelivered(elapsedMs, cacheState === 'hit');
      sendHlsManifestResponse(req, res, {
        body: rewritten,
        routeHeader: 'turbostream-direct',
        cacheState,
      });
      return;
    } finally {
      res.off('close', closed);
      active--;
    }
  }

  // 2. Child Direct HLS playlist (L1 cache + coalescing + automatic sliding ticket renewal)
  if (!ticket.initial && isDirectHlsRequest) {
    if (!manifestMethodAllowed || !manifestRangeAllowed) {
      throw new Error('Unsupported manifest request');
    }
    const ctrl = new AbortController();
    const closed = () => {
      if (!res.writableEnded) ctrl.abort();
    };
    res.once('close', closed);
    active++;
    try {
      const { rewritten, cacheState } = await loadValidatedDirectHlsPlaylist(
        key,
        ticket,
        ticket.url,
        ctrl.signal,
        CHILD_MANIFEST_TIMEOUT_MS,
        allowCache
      );
      if (ctrl.signal.aborted || res.destroyed) throw new Error('Closed');
      const elapsedMs = performance.now() - startedAt;
      perfMonitor.recordTtfb(elapsedMs);
      perfMonitor.recordManifestDelivered(elapsedMs, cacheState === 'hit');
      sendHlsManifestResponse(req, res, {
        body: rewritten,
        routeHeader: 'turbostream-direct',
        cacheState,
        renewedTicket,
      });
      return;
    } finally {
      res.off('close', closed);
      active--;
    }
  }

  // 3. AES-128 key delivery (strictly bounded <= 1024B, never cached across sessions)
  if (ticket.kind === 'aes-key') {
    if (req.method !== 'GET' || rangeRaw) throw new Error('Unsupported manifest request');
    const ctrl = new AbortController();
    const closed = () => {
      if (!res.writableEnded) ctrl.abort();
    };
    res.once('close', closed);
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, CHILD_MEDIA_TIMEOUT_MS);
    timeout.unref?.();
    let upstream: GatewayResponseLike | undefined;
    active++;
    try {
      const fetched = await fetchDirectOriginSafely(ticket.url, {
        method: 'GET',
        signal: ctrl.signal,
        referer: ticket.referer,
        isManifest: false,
      });
      upstream = fetched.response;
      if (!upstream.ok) throw new Error('Gateway HTTP ' + upstream.status);
      const keyBytes = await readBoundedBytes(upstream, MAX_AES_KEY_BYTES, 'Oversize manifest');
      if (ctrl.signal.aborted || res.destroyed) throw new Error('Closed');
      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Length', String(keyBytes.byteLength));
      res.setHeader('X-Riffan-Media-Route', 'turbostream-direct');
      res.setHeader('X-Riffan-Turbo-Cache', 'bypass');
      if (renewedTicket) res.setHeader('X-Riffan-Ticket-Renewed', '1');
      res.status(200).send(keyBytes);
      return;
    } catch (err) {
      if (timedOut) throw new Error('Gateway deadline');
      throw err;
    } finally {
      clearTimeout(timeout);
      res.off('close', closed);
      if (upstream?.body && !upstream.body.locked) {
        await upstream.body.cancel().catch(() => undefined);
      }
      active--;
    }
  }

  // 4. Cached fMP4 EXT-X-MAP init segment (GET without Range, isolated session check)
  if (!ticket.initial && !isDirectHlsKind(ticket.kind) && allowCache) {
    const cachedInit = turboCache.get(directInitCacheKey(ticket.id, ticket.url, ticket.referer));
    if (cachedInit) {
      const elapsedMs = performance.now() - startedAt;
      perfMonitor.recordTtfb(elapsedMs);
      perfMonitor.recordVerifiedMediaSegment(elapsedMs, cachedInit.byteLength, 'mp4-bmff');
      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Type', cachedInit.contentType);
      res.setHeader('Content-Length', String(cachedInit.byteLength));
      res.setHeader('X-Riffan-Media-Route', 'turbostream-direct');
      res.setHeader('X-Riffan-Turbo-Cache', 'hit');
      if (renewedTicket) res.setHeader('X-Riffan-Ticket-Renewed', '1');
      res.status(200).send(cachedInit.body);
      return;
    }
  }

  // 5. Direct binary streaming (MPEG-TS / fMP4 / VOD MP4 with strict Range 206/416 & container probe)
  const ctrl = new AbortController();
  const closed = () => {
    if (!res.writableEnded) ctrl.abort();
  };
  res.once('close', closed);

  const budget = ticket.initial ? DIRECT_ENTRY_TIMEOUT_MS : CHILD_MEDIA_TIMEOUT_MS;
  let deadlineExpired = false;
  const timeout = setTimeout(() => {
    deadlineExpired = true;
    ctrl.abort();
  }, budget);
  timeout.unref?.();

  let upstream: GatewayResponseLike | undefined;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  const resetIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => ctrl.abort(), 20_000);
    idleTimer.unref?.();
  };

  active++;
  try {
    const fetched = await fetchDirectOriginSafely(ticket.url, {
      method: req.method === 'HEAD' ? 'HEAD' : 'GET',
      signal: ctrl.signal,
      referer: ticket.referer,
      range: rangeRaw || undefined,
      isManifest: false,
    });
    upstream = fetched.response;

    if (upstream.status === 416 && parsedRange && parsedRange.valid) {
      const rangeCheck = validateRangeAndLengthResponse({
        requestedRange: parsedRange,
        status: 416,
        contentRangeHeader: upstream.headers.get('content-range'),
        contentLengthHeader: upstream.headers.get('content-length'),
      });
      if (!rangeCheck.valid) throw new Error('Invalid range response');
      clearTimeout(timeout);
      if (ctrl.signal.aborted || res.destroyed) throw new Error('Closed');
      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Riffan-Media-Route', 'turbostream-direct');
      const cr416 = upstream.headers.get('content-range');
      if (cr416) res.setHeader('Content-Range', cr416);
      res.status(416).end();
      return;
    }

    if (!upstream.ok) {
      throw new Error('Gateway HTTP ' + upstream.status);
    }

    const ct = (upstream.headers.get('content-type') || '').toLowerCase();
    if (!/^(?:video\/|audio\/|application\/octet-stream|text\/vtt)/i.test(ct)) {
      throw new Error('Non-media gateway response');
    }
    if (ticket.initial && ticket.kind === 'vod-mp4' && !/^(?:video\/mp4|application\/octet-stream)/i.test(ct)) {
      throw new Error('Not MP4');
    }
    const encoding = upstream.headers.get('content-encoding');
    if (encoding && encoding !== 'identity') throw new Error('Unexpected compression');

    const rangeValidation = validateRangeAndLengthResponse({
      requestedRange: parsedRange,
      status: upstream.status,
      contentRangeHeader: upstream.headers.get('content-range'),
      contentLengthHeader: upstream.headers.get('content-length'),
    });
    if (!rangeValidation.valid) {
      throw new Error(rangeValidation.reason || 'Invalid range response');
    }

    if (req.method === 'HEAD') {
      clearTimeout(timeout);
      if (ctrl.signal.aborted || res.destroyed) throw new Error('Closed');
      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Type', ct);
      res.setHeader('X-Riffan-Media-Route', 'turbostream-direct');
      for (const header of ['content-length', 'content-range', 'accept-ranges']) {
        const value = upstream.headers.get(header);
        if (value) res.setHeader(header, value);
      }
      res.status(upstream.status).end();
      return;
    }

    const bodyStream = upstream.body;
    if (!bodyStream) throw new Error('Missing media body');

    const { firstChunk, inspection, reader, doneAfterProbe } = await readLeadingProbeFromStream(
      bodyStream,
      {
        expectedKind: directExpectedContainerKind(ticket.kind),
        contentType: ct,
        isPartialRange: upstream.status === 206,
        rangeStart: rangeValidation.parsedContentRange?.start,
        expectedLength: rangeValidation.expectedLength,
      }
    );

    clearTimeout(timeout);
    if (ctrl.signal.aborted || res.destroyed) {
      await reader.cancel().catch(() => undefined);
      throw new Error('Closed');
    }

    const ttfbMs = performance.now() - startedAt;
    perfMonitor.recordTtfb(ttfbMs);

    applyProxyCorsHeaders(res, getOrCreateRequestId(req));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', ct);
    res.setHeader('X-Riffan-Media-Route', 'turbostream-direct');
    res.setHeader('X-Riffan-Turbo-Cache', 'bypass');
    res.setHeader('X-Riffan-Turbo-Integrity', inspection.integrityLevel);
    if (renewedTicket) res.setHeader('X-Riffan-Ticket-Renewed', '1');
    for (const header of ['content-length', 'content-range', 'accept-ranges']) {
      const value = upstream.headers.get(header);
      if (value) res.setHeader(header, value);
    }
    res.status(upstream.status);
    res.flushHeaders();
    resetIdle();

    let streamedBytes = 0;
    const watchdog = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        resetIdle();
        streamedBytes += chunk.byteLength;
        callback(null, chunk);
      },
    });
    const sourceReadable = createPrefixedReadable(firstChunk, reader, doneAfterProbe);
    await pipeline(sourceReadable, watchdog, res, { signal: ctrl.signal });

    if (
      rangeValidation.expectedLength !== null &&
      streamedBytes !== rangeValidation.expectedLength
    ) {
      throw new Error('Truncated media transfer');
    }

    const totalMs = performance.now() - startedAt;
    if (inspection.integrityLevel === 'verified-container') {
      perfMonitor.recordVerifiedMediaSegment(totalMs, streamedBytes, inspection.container);
    } else {
      perfMonitor.recordPartialRangeDelivery(totalMs, streamedBytes);
    }
  } catch (error) {
    if (deadlineExpired) throw new Error('Gateway deadline');
    throw error;
  } finally {
    clearTimeout(timeout);
    clearTimeout(idleTimer);
    res.off('close', closed);
    if (upstream?.body && !upstream.body.locked) {
      await upstream.body.cancel().catch(() => undefined);
    }
    active--;
  }
}

function redirectToLegacyFallback(
  req: express.Request,
  res: express.Response,
  sourceUrl: string,
  kind: DirectResourceKind,
  referer?: string
): void {
  applyProxyCorsHeaders(res, getOrCreateRequestId(req));
  res.setHeader('Cache-Control', 'private, no-store');
  const params = new URLSearchParams({ url: sourceUrl, turbo_bypass: '1' });
  if (referer) params.set('referer', referer);
  const legacyPath = isDirectHlsKind(kind)
    ? '/api/hls-proxy'
    : '/api/ts-proxy/' + (kind === 'vod-mp4' ? 'segment.m4s' : 'segment.ts');
  res.redirect(307, publicPrefix() + legacyPath + '?' + params.toString());
}

/**
 * Keep all legacy handling 100% intact unless the source is explicitly provisioned
 * in the approved static map or explicitly authorized for Turbo Edge Direct.
 */
export async function tryTurboStream(
  req: express.Request,
  res: express.Response,
  sourceUrl: string,
  format: 'hls' | 'binary',
  requiresLegacy: boolean,
  options?: { referer?: string }
): Promise<boolean> {
  const decisions = routeDecisions[format];
  const excluded =
    req.query.probe === '1' ||
    req.headers['x-riffan-probe'] === '1' ||
    req.query.raw_dvb === '1' ||
    req.query.turbo_bypass === '1' ||
    req.query.bypass_cooldown === '1' ||
    Boolean(req.query.channelId) ||
    res.destroyed;

  const safeReferer = sanitizeDirectReferer(options?.referer);
  // Explicit legacy/bypass requests must not wait on Turbo routing state in Redis.
  const canConsiderTurbo =
    !excluded &&
    !requiresLegacy &&
    MODE &&
    Boolean(KEY) &&
    (req.method === 'GET' || (req.method === 'HEAD' && format === 'binary'));
  const route = canConsiderTurbo ? routes.get(sourceUrl) : undefined;

  // Dynamic non-map sources are NEVER proxied openly — they require explicit feature flags
  // AND an explicitly configured authorized hostname allowlist.
  let directAuthorizedDynamic = false;
  let dynamicKind: DirectResourceKind = format === 'hls' ? 'live-hls' : 'live-ts';
  let dynamicRouteId: string | undefined;
  if (!route && canConsiderTurbo && featureFlags.directEdgeEnabled && isValidDirectTargetUrl(sourceUrl)) {
    try {
      const parsed = new URL(sourceUrl);
      if (isAuthorizedDirectHostname(parsed.hostname, featureFlags.authorizedDirectHosts)) {
        if (format === 'hls') {
          dynamicKind = /\/(?:movie|series|vod)\//i.test(sourceUrl) ? 'vod-hls' : 'live-hls';
        } else {
          dynamicKind = /\.(?:mp4|m4s|cmfv|cmfa)(?:\?|$)/i.test(sourceUrl) ? 'vod-mp4' : 'live-ts';
        }
        const isVodDynamic = dynamicKind === 'vod-hls' || dynamicKind === 'vod-mp4';
        if (isVodDynamic ? featureFlags.directDynamicVodEnabled : featureFlags.directDynamicLiveEnabled) {
          directAuthorizedDynamic = true;
          dynamicRouteId = computeDirectRouteId(sourceUrl, dynamicKind, safeReferer);
        }
      }
    } catch {
      directAuthorizedDynamic = false;
    }
  }

  const effectiveRouteId = route?.id || dynamicRouteId;
  const [preferDirectForRoute, cooling] = await Promise.all([
    route
      ? route.preferDirect
        ? true
        : isRoutePreferDirectDistributed(route.id)
      : false,
    effectiveRouteId ? recovery.isCoolingDistributed(effectiveRouteId) : false,
  ]);
  const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : '';
  const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';

  const decision = transportRouter.evaluate({
    enabled: MODE && Boolean(KEY),
    edgeEnabled: EDGE && MODE && Boolean(KEY),
    format,
    method: req.method,
    excluded,
    requiresLegacy,
    rangeHeader,
    userAgent,
    route,
    isCooling: cooling,
    activeInFlight: active,
    maxInFlight: MAX_IN_FLIGHT,
    sourceUrl,
    tuliproxEnabled: featureFlags.tuliproxEnabled,
    directEdgeEnabled: featureFlags.directEdgeEnabled,
    vodEnabled: featureFlags.vodEnabled,
    preferDirectForRoute,
    directAuthorizedDynamic,
    dynamicRouteId,
    hasCustomReferer: Boolean(safeReferer),
  });

  if (decision.target === 'node-legacy') {
    if (decision.reason === 'excluded') decisions.excluded++;
    else if (decision.reason === 'disabled' || decision.reason === 'featureDisabled') decisions.disabled++;
    else if (decision.reason === 'requiresLegacy') decisions.requiresLegacy++;
    else if (decision.reason === 'unapproved') decisions.unapproved++;
    else if (decision.reason === 'formatMismatch') decisions.formatMismatch++;
    else if (decision.reason === 'cooling' || decision.reason === 'degradedRoute') decisions.cooling++;
    else if (decision.reason === 'unsupportedRange') {
      recordFailure(new Error('Unsupported range'));
      decisions.excluded++;
    } else {
      decisions.excluded++;
    }
    perfMonitor.recordNodeLegacyFallback();
    return false;
  }

  if (!KEY) {
    decisions.disabled++;
    perfMonitor.recordNodeLegacyFallback();
    return false;
  }

  // Turbo Edge Direct (handoff via 307 or inline)
  if (decision.target === 'turbo-direct-edge' || decision.target === 'turbo-direct-inline') {
    const directId = effectiveRouteId;
    const directKind: DirectResourceKind = route ? route.kind : dynamicKind;
    if (!directId || !isValidDirectTargetUrl(sourceUrl)) {
      decisions.unapproved++;
      perfMonitor.recordNodeLegacyFallback();
      return false;
    }

    decisions.approved++;
    counters.attempts++;

    if (decision.target === 'turbo-direct-edge') {
      counters.edgeHandoffs++;
      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.setHeader('Cache-Control', 'private, no-store');
      const sealed = sealDirectTurboTicket(
        KEY,
        {
          id: directId,
          url: sourceUrl,
          kind: directKind,
          referer: safeReferer,
          initial: true,
          sourceUrl,
        },
        Date.now()
      );
      res.redirect(307, publicPrefix() + '/api/turbostream/media/' + sealed);
      return true;
    }

    const startedAt = performance.now();
    const inlineTicket: DirectTurboTicket = {
      m: 'direct',
      id: directId,
      url: sourceUrl,
      kind: directKind,
      exp: Date.now() + 4 * 60 * 60_000,
      ...(safeReferer ? { referer: safeReferer } : {}),
      initial: true,
      sourceUrl,
    };
    try {
      await deliverDirect(req, res, inlineTicket);
      recovery.recover(directId);
      transportRouter.recordOutcome(directId, true, performance.now() - startedAt);
      counters.successes++;
      counters.directDelivered++;
      return true;
    } catch (error) {
      const elapsedMs = performance.now() - startedAt;
      if (!res.destroyed && !req.aborted) {
        recordFailure(error);
        if (shouldPenalizeTurboFailure(error, false)) {
          recovery.fail(directId);
          transportRouter.recordOutcome(directId, false, elapsedMs);
        }
        counters.initialFallbacks++;
        perfMonitor.recordNodeLegacyFallback(elapsedMs);
      }
      if (res.headersSent || res.destroyed) {
        if (!res.destroyed) res.destroy();
        return true;
      }
      return false;
    }
  }

  if (!route) {
    decisions.unapproved++;
    perfMonitor.recordNodeLegacyFallback();
    return false;
  }

  decisions.approved++;
  counters.attempts++;

  if (decision.target === 'turbo-edge') {
    counters.edgeHandoffs++;
    applyProxyCorsHeaders(res, getOrCreateRequestId(req));
    res.setHeader('Cache-Control', 'private, no-store');
    res.redirect(
      307,
      publicPrefix() + '/api/turbostream/media/' + sealTurboTicket(KEY, route, route.gatewayPath, Date.now(), true)
    );
    return true;
  }

  const startedAt = performance.now();
  try {
    await deliver(req, res, route, route.gatewayPath, true);
    recovery.recover(route.id);
    transportRouter.recordOutcome(route.id, true, performance.now() - startedAt);
    counters.successes++;
    return true;
  } catch (error) {
    const elapsedMs = performance.now() - startedAt;
    // Auto-promote Tuliprox /cvs/ placeholder or unsupported multi-audio masters to Turbo Edge Direct
    if (
      shouldAutoPromoteToDirect(error) &&
      featureFlags.directEdgeEnabled &&
      !res.headersSent &&
      !res.destroyed &&
      !req.aborted &&
      isValidDirectTargetUrl(route.sourceUrl)
    ) {
      recordFailure(error);
      markRoutePreferDirect(route.id);
      const promotedTicket: DirectTurboTicket = {
        m: 'direct',
        id: route.id,
        url: route.sourceUrl,
        kind: route.kind,
        exp: Date.now() + 4 * 60 * 60_000,
        ...(safeReferer ? { referer: safeReferer } : {}),
        initial: true,
        sourceUrl: route.sourceUrl,
      };
      try {
        await deliverDirect(req, res, promotedTicket);
        recovery.recover(route.id);
        transportRouter.recordOutcome(route.id, true, performance.now() - startedAt);
        counters.successes++;
        counters.directDelivered++;
        return true;
      } catch (directErr) {
        recordFailure(directErr);
      }
    }

    if (!res.destroyed && !req.aborted) {
      recordFailure(error);
      if (shouldPenalizeTurboFailure(error, false)) {
        recovery.fail(route.id);
        transportRouter.recordOutcome(route.id, false, elapsedMs);
      }
      counters.initialFallbacks++;
      perfMonitor.recordNodeLegacyFallback(elapsedMs);
    }
    if (res.headersSent || res.destroyed) {
      if (!res.destroyed) res.destroy();
      return true;
    }
    return false;
  }
}

export async function handleTurboMedia(req: express.Request, res: express.Response): Promise<void> {
  const rawTicket = String(req.params.ticket || '');
  const tuliproxTicket = KEY ? openTurboTicket(KEY, rawTicket) : null;

  if (tuliproxTicket) {
    const route = routesById.get(tuliproxTicket.id);
    if (!route || (tuliproxTicket.initial && tuliproxTicket.path !== route.gatewayPath)) {
      res.status(404).end();
      return;
    }

    const startedAt = performance.now();
    try {
      // Only check distributed Redis cooldown on initial entry — never per segment
      if (tuliproxTicket.initial && (await recovery.isCoolingDistributed(route.id))) {
        throw new Error('Gateway cooling');
      }
      await deliver(req, res, route, tuliproxTicket.path, Boolean(tuliproxTicket.initial));
      counters.deliveredResources++;
      transportRouter.recordOutcome(route.id, true, performance.now() - startedAt);
      if (tuliproxTicket.initial) {
        recovery.recover(route.id);
        counters.successes++;
      }
    } catch (error) {
      const elapsedMs = performance.now() - startedAt;

      // Seamless in-edge auto-promotion when Tuliprox returns /cvs/ or rejects multi-audio master
      if (
        tuliproxTicket.initial &&
        shouldAutoPromoteToDirect(error) &&
        featureFlags.directEdgeEnabled &&
        !res.headersSent &&
        !res.destroyed &&
        !req.aborted &&
        isValidDirectTargetUrl(route.sourceUrl)
      ) {
        recordFailure(error);
        markRoutePreferDirect(route.id);
        const promotedTicket: DirectTurboTicket = {
          m: 'direct',
          id: route.id,
          url: route.sourceUrl,
          kind: route.kind,
          exp: Date.now() + 4 * 60 * 60_000,
          initial: true,
          sourceUrl: route.sourceUrl,
        };
        try {
          await deliverDirect(req, res, promotedTicket);
          counters.deliveredResources++;
          counters.directDelivered++;
          counters.successes++;
          recovery.recover(route.id);
          transportRouter.recordOutcome(route.id, true, performance.now() - startedAt);
          return;
        } catch (directErr) {
          recordFailure(directErr);
        }
      }

      if (!res.destroyed && !req.aborted) {
        recordFailure(error);
        if (shouldPenalizeTurboFailure(error, false)) {
          recovery.fail(route.id);
          transportRouter.recordOutcome(route.id, false, elapsedMs);
        }
        counters.resourceFailures++;
      }
      if (res.headersSent || res.destroyed) {
        if (!res.destroyed) res.destroy();
        return;
      }
      if (tuliproxTicket.initial) {
        counters.initialFallbacks++;
        perfMonitor.recordNodeLegacyFallback(elapsedMs);
        redirectToLegacyFallback(req, res, route.sourceUrl, route.kind);
        return;
      }
      if (featureFlags.recoveryEnabled) {
        res.setHeader('X-Riffan-Turbo-Recovery', 'fallback-required');
      }
      res.status(502).end();
    }
    return;
  }

  // Turbo Edge Direct encrypted ticket
  const directTicket = KEY ? openDirectTurboTicket(KEY, rawTicket) : null;
  if (!directTicket) {
    res.status(404).end();
    return;
  }

  if (!featureFlags.directEdgeEnabled) {
    if (directTicket.initial && directTicket.sourceUrl) {
      redirectToLegacyFallback(req, res, directTicket.sourceUrl, directTicket.kind, directTicket.referer);
      return;
    }
    if (featureFlags.recoveryEnabled) {
      res.setHeader('X-Riffan-Turbo-Recovery', 'fallback-required');
    }
    res.status(502).end();
    return;
  }

  const startedAt = performance.now();
  try {
    if (directTicket.initial && (await recovery.isCoolingDistributed(directTicket.id))) {
      throw new Error('Gateway cooling');
    }
    await deliverDirect(req, res, directTicket);
    counters.deliveredResources++;
    counters.directDelivered++;
    transportRouter.recordOutcome(directTicket.id, true, performance.now() - startedAt);
    if (directTicket.initial) {
      recovery.recover(directTicket.id);
      counters.successes++;
    }
  } catch (error) {
    const elapsedMs = performance.now() - startedAt;
    if (!res.destroyed && !req.aborted) {
      recordFailure(error);
      if (shouldPenalizeTurboFailure(error, false)) {
        recovery.fail(directTicket.id);
        transportRouter.recordOutcome(directTicket.id, false, elapsedMs);
      }
      counters.resourceFailures++;
    }
    if (res.headersSent || res.destroyed) {
      if (!res.destroyed) res.destroy();
      return;
    }
    if (directTicket.initial && directTicket.sourceUrl) {
      counters.initialFallbacks++;
      perfMonitor.recordNodeLegacyFallback(elapsedMs);
      redirectToLegacyFallback(req, res, directTicket.sourceUrl, directTicket.kind, directTicket.referer);
      return;
    }
    if (featureFlags.recoveryEnabled) {
      res.setHeader('X-Riffan-Turbo-Recovery', 'fallback-required');
    }
    res.status(502).end();
  }
}
