import type express from 'express';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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
  parseSingleByteRange,
  parseStrictContentLength,
  validateRangeAndLengthResponse,
  type MediaInspectionResult,
  type ParsedRangeRequest,
} from '../../services/turboSegmentValidator.ts';
import { TurboPerformanceMonitor } from '../../services/turboPerformanceMonitor.ts';
import { IntelligentStreamingRouter } from '../../services/turboTransportRouter.ts';
import {
  isRedisReady,
  redisAtomicTurboBreakerTrip,
  redisDelRaw,
  redisGetRawJson,
  redisSetRawJson,
} from '../../db/redisClient.ts';

const MODE = process.env.TURBOSTREAM_MODE === 'on';
const EDGE = process.env.TURBOSTREAM_EDGE_ENABLED === '1';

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
const RECENT_PROBE_TTL_MS = 8_000;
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

const counters = {
  attempts: 0,
  successes: 0,
  initialFallbacks: 0,
  resourceFailures: 0,
  edgeHandoffs: 0,
  deliveredResources: 0,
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
const MAX_INIT_SEGMENT_CACHE = 512 * 1024;
const TICKET_LIFETIME_MS = 8 * 60 * 60_000;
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
    /^(?:Gateway HTTP [1-5][0-9]{2}|Gateway deadline|Gateway unavailable|Gateway capacity|Gateway cooling|Unsupported range|Unsupported manifest request|Unsupported master layout|Invalid HLS|Custom error video|Foreign HLS resource|Unsupported HLS variable|Unsupported encrypted or dynamic HLS|Unsupported URI attribute|Non-media gateway response|Corrupt media segment|Truncated media transfer|Range not satisfiable|Unexpected compression|Invalid range response|Missing media body|Empty manifest|Oversize manifest|Not MP4|Closed)$/.test(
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
    console.warn('[TurboStream]', reason, 'count', count);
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
    redisBreakerSyncReady: isRedisReady(),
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
  await gatewayAgent.close().catch(() => undefined);
}

function publicPrefix(): string {
  try {
    const url = new URL(process.env.PUBLIC_BASE_URL || '');
    return url.protocol === 'https:' && !url.username && !url.password ? url.origin : '';
  } catch {
    return '';
  }
}

function isCacheablePublicRequest(req: express.Request, route: TurboRoute): boolean {
  if (route.audience !== 'public-authorized') return false;
  if (req.method !== 'GET') return false;
  if (typeof req.headers.range === 'string' && req.headers.range.trim()) return false;
  if (typeof req.headers.authorization === 'string' && req.headers.authorization.trim()) return false;
  if (typeof req.headers.cookie === 'string' && req.headers.cookie.trim()) return false;
  return true;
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
  const timer = setTimeout(() => {
    timedOut = true;
    probeCtrl.abort();
  }, SEGMENT_PROBE_TIMEOUT_MS);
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
          5000,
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
  const allowCache = isCacheablePublicRequest(req, route);

  // Fast-path L1 cache + stampede coalescing for initial HLS master/entry manifests
  if (isInitialHls) {
    if (req.method === 'HEAD' || rangeRaw) throw new Error('Unsupported manifest request');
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
      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('X-Riffan-Media-Route', 'turbostream');
      res.setHeader('X-Riffan-Turbo-Cache', cacheState);
      res.status(200).send(rewritten);
      return;
    } finally {
      res.off('close', closed);
      active--;
    }
  }

  // Fast-path L1 cache + stampede coalescing for child media playlists (and prewarmed child playlists)
  if (!initial && isManifestPath && req.method === 'GET' && !rangeRaw) {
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
      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('X-Riffan-Media-Route', 'turbostream');
      res.setHeader('X-Riffan-Turbo-Cache', cacheState);
      res.status(200).send(rewritten);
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
      if (req.method === 'HEAD' || rangeRaw) throw new Error('Unsupported manifest request');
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

      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('X-Riffan-Media-Route', 'turbostream');
      res.setHeader('X-Riffan-Turbo-Cache', 'miss');
      res.status(200).send(rewritten);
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

/** Keep all legacy handling intact unless the exact source is explicitly provisioned. */
export async function tryTurboStream(
  req: express.Request,
  res: express.Response,
  sourceUrl: string,
  format: 'hls' | 'binary',
  requiresLegacy: boolean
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

  const route = MODE && KEY ? routes.get(sourceUrl) : undefined;
  const cooling = route ? await recovery.isCoolingDistributed(route.id) : false;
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
  });

  if (decision.target === 'node-legacy') {
    if (decision.reason === 'excluded') decisions.excluded++;
    else if (decision.reason === 'disabled') decisions.disabled++;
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

  if (!route || !KEY) {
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
  const ticket = KEY ? openTurboTicket(KEY, String(req.params.ticket || '')) : null;
  const route = ticket ? routesById.get(ticket.id) : undefined;
  if (!ticket || !route || (ticket.initial && ticket.path !== route.gatewayPath)) {
    res.status(404).end();
    return;
  }

  const startedAt = performance.now();
  try {
    // Only check distributed Redis cooldown on initial entry — never per segment
    if (ticket.initial && (await recovery.isCoolingDistributed(route.id))) {
      throw new Error('Gateway cooling');
    }
    await deliver(req, res, route, ticket.path, Boolean(ticket.initial));
    counters.deliveredResources++;
    transportRouter.recordOutcome(route.id, true, performance.now() - startedAt);
    if (ticket.initial) {
      recovery.recover(route.id);
      counters.successes++;
    }
  } catch (error) {
    const elapsedMs = performance.now() - startedAt;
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
    if (ticket.initial) {
      counters.initialFallbacks++;
      perfMonitor.recordNodeLegacyFallback(elapsedMs);
      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.setHeader('Cache-Control', 'private, no-store');
      const params = new URLSearchParams({ url: route.sourceUrl, turbo_bypass: '1' });
      const legacyPath = isTurboHls(route)
        ? '/api/hls-proxy'
        : '/api/ts-proxy/' + (route.kind === 'vod-mp4' ? 'segment.m4s' : 'segment.ts');
      res.redirect(307, publicPrefix() + legacyPath + '?' + params.toString());
      return;
    }
    res.setHeader('X-Riffan-Turbo-Recovery', 'fallback-required');
    res.status(502).end();
  }
}
