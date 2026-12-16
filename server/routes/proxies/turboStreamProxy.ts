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
  type MediaInspectionResult,
} from '../../services/turboSegmentValidator.ts';
import { TurboPerformanceMonitor } from '../../services/turboPerformanceMonitor.ts';
import { IntelligentStreamingRouter } from '../../services/turboTransportRouter.ts';
import {
  isRedisReady,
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

const REDIS_BREAKER_PREFIX = 'riffantv:v1:turbo:breaker:';
const redisBreakerAdapter: TurboRecoverySyncAdapter = {
  async read(routeId: string): Promise<TurboBreakerState | null> {
    if (!isRedisReady()) return null;
    return redisGetRawJson<TurboBreakerState>(`${REDIS_BREAKER_PREFIX}${routeId}`);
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
const MAX_IN_FLIGHT = Math.max(8, Math.min(128, Number(process.env.TURBOSTREAM_MAX_IN_FLIGHT) || 32));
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
    /^(?:Gateway HTTP [1-5][0-9]{2}|Gateway deadline|Gateway unavailable|Gateway capacity|Gateway cooling|Unsupported range|Unsupported manifest request|Unsupported master layout|Invalid HLS|Foreign HLS resource|Unsupported HLS variable|Unsupported encrypted or dynamic HLS|Unsupported URI attribute|Non-media gateway response|Corrupt media segment|Unexpected compression|Invalid range response|Missing media body|Empty manifest|Oversize manifest|Not MP4|Closed)$/.test(
      known
    )
      ? known
      : 'Gateway transport failure';
  const count = (failureCounts.get(reason) || 0) + 1;
  failureCounts.set(reason, count);
  if (reason === 'Non-media gateway response' || reason === 'Corrupt media segment' || reason === 'Not MP4') {
    perfMonitor.recordCorruptPayloadBlocked();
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
  // Under Vitest (where tests stub globalThis.fetch before dynamic import), delegate to globalThis.fetch.
  // In live Node/Edge processes (and local loopback benchmarks), use the pooled HTTP/1.1 keep-alive Undici Agent.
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

function manifestCacheScopeKey(route: TurboRoute, path: string): string {
  return `m:${route.id}:${publicPrefix()}:${path}`;
}

function initSegmentCacheScopeKey(route: TurboRoute, path: string): string {
  return `init:${route.id}:${path}`;
}

async function readBoundedBytes(response: GatewayResponseLike, limit: number, oversizeError: string): Promise<Buffer> {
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
 * committing a master playlist. Never buffers full segments in RAM.
 */
async function probeInitialMediaSegment(
  route: TurboRoute,
  targetPath: string,
  isInitMap: boolean,
  parentSignal: AbortSignal
): Promise<void> {
  if (isInitMap && turboCache.peek(initSegmentCacheScopeKey(route, targetPath))) {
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
        if (done) { complete = true; break; }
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
    if (!inspection.valid) {
      throw new Error(inspection.reason || 'Corrupt media segment');
    }

    // Cache validated small fMP4 EXT-X-MAP init segment for instant player startup
    if (isInitMap && complete && total === sample.byteLength && probeRes.status === 200 &&
        !probeRes.headers.has('content-range') &&
        (!probeRes.headers.has('content-length') || Number(probeRes.headers.get('content-length')) === total) &&
        sample.byteLength > 0 && sample.byteLength <= MAX_INIT_SEGMENT_CACHE) {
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
 * Validate and cache a child media playlist (with stampede coalescing across concurrent viewers).
 */
async function loadValidatedMediaPlaylist(
  key: Buffer,
  route: TurboRoute,
  childPath: string,
  signal: AbortSignal,
  timeoutMs: number
): Promise<{
  rewritten: Buffer;
  cacheState: 'hit' | 'coalesced' | 'miss';
  initMapPath: string | null;
  firstSegmentPath: string | null;
}> {
  const cacheKey = manifestCacheScopeKey(route, childPath);
  let lastInitMapPath: string | null = null;
  let lastFirstSegmentPath: string | null = null;

  const { entry, cacheState } = await turboCache.getOrLoad(
    cacheKey,
    async () => {
      const fetchCtrl = new AbortController();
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
        if (!timeline.valid) throw new Error('Invalid HLS');
        lastInitMapPath = timeline.initMapPath;
        lastFirstSegmentPath = timeline.firstSegmentPath;
        const rewrittenText = rewriteTurboManifest(
          media,
          childPath,
          (nested) => publicPrefix() + '/api/turbostream/media/' + sealTurboTicket(key, route, nested)
        );
        const ttlMs = turboCache.computePlaylistTtlMs(
          media,
          false,
          route.kind === 'vod-hls' || timeline.isVod
        );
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
        clearTimeout(timer);
        if (childResponse?.body && !childResponse.body.locked) {
          await childResponse.body.cancel().catch(() => undefined);
        }
      }
    },
    { signal }
  );

  return {
    rewritten: entry.body,
    cacheState,
    initMapPath: lastInitMapPath,
    firstSegmentPath: lastFirstSegmentPath,
  };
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
  const minBytes = options.isPartialRange ? 1 : 188;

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
        // Fast-path: 8-byte ISO BMFF or WebVTT or immediate HTML error detection
        if (!options.isPartialRange && probeBytes >= 8) {
          const quick = inspectMediaContainerHeader(
            probeChunks.length === 1 ? probeChunks[0] : Buffer.concat(probeChunks),
            options
          );
          if (quick.valid && (quick.container === 'mp4-bmff' || quick.container === 'webvtt')) {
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

  const range = typeof req.headers.range === 'string' ? req.headers.range : '';
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/i.test(range)) throw new Error('Unsupported range');

  const startedAt = performance.now();
  const isManifestPath = /\.m3u8(?:\?|$)/i.test(path);
  const isInitialHls = initial && isTurboHls(route);

  // Fast-path L1 cache + stampede coalescing for child media playlists (and prewarmed child playlists)
  if (!initial && isManifestPath && req.method === 'GET' && !range) {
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
        CHILD_MANIFEST_TIMEOUT_MS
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

  // Fast-path L1 cache for prewarmed immutable fMP4 init segments (GET without Range)
  if (!initial && !isManifestPath && req.method === 'GET' && !range) {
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
      range: range || undefined,
    });
    if (!upstream.ok || (range && upstream.status !== 206)) {
      throw new Error('Gateway HTTP ' + upstream.status);
    }

    const ct = (upstream.headers.get('content-type') || '').toLowerCase();
    const isManifest = ct.includes('mpegurl') || isManifestPath || isInitialHls;

    if (isManifest) {
      if (req.method === 'HEAD' || range) throw new Error('Unsupported manifest request');
      const body = await readManifest(upstream);
      const rewritten = rewriteTurboManifest(
        body,
        path,
        (child) => publicPrefix() + '/api/turbostream/media/' + sealTurboTicket(key, route, child)
      );

      // Qualify HLS masters (single-variant and multi-variant ABR + #EXT-X-MEDIA audio/subtitles)
      // AND validate real media bytes before committing the initial master response.
      if (isInitialHls) {
        const master = parseTurboMasterPlaylist(body, path);
        if (master.unsupportedReason) {
          throw new Error(master.unsupportedReason);
        }
        if (master.isMaster) {
          clearTimeout(timeout);
          const primaryVariant = master.variants[0];
          if (!primaryVariant) throw new Error('Invalid HLS');

          // Validate & prewarm primary variant child playlist into L1 cache
          const childResult = await loadValidatedMediaPlaylist(
            key,
            route,
            primaryVariant.path,
            ctrl.signal,
            5000
          );

          // Probe actual media bytes (EXT-X-MAP init or first segment) so HTML-with-200 or
          // dead segment paths fall back cleanly to Node BEFORE headers are sent.
          if (childResult.initMapPath) {
            await probeInitialMediaSegment(route, childResult.initMapPath, true, ctrl.signal);
          } else if (childResult.firstSegmentPath) {
            await probeInitialMediaSegment(route, childResult.firstSegmentPath, false, ctrl.signal);
          }
        } else {
          const timeline = inspectTurboMediaPlaylist(body, path);
          if (!timeline.valid) throw new Error('Invalid HLS');
          if (timeline.initMapPath) {
            clearTimeout(timeout);
            await probeInitialMediaSegment(route, timeline.initMapPath, true, ctrl.signal);
          } else if (timeline.firstSegmentPath) {
            clearTimeout(timeout);
            await probeInitialMediaSegment(route, timeline.firstSegmentPath, false, ctrl.signal);
          }
        }
      } else {
        const timeline = inspectTurboMediaPlaylist(body, path);
        if (!timeline.valid) throw new Error('Invalid HLS');
      }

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

    const contentRange = upstream.headers.get('content-range');
    if (upstream.status === 206 && (!contentRange || !/^bytes \d+-\d+\/(?:\d+|\*)$/i.test(contentRange))) {
      throw new Error('Invalid range response');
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

    // Inspect only the leading probe bytes BEFORE sending HTTP headers so corrupt/HTML
    // responses fall back cleanly on initial requests or return 502 on child requests.
    const { firstChunk, inspection, reader, doneAfterProbe } = await readLeadingProbeFromStream(
      bodyStream,
      {
        expectedKind: route.kind,
        contentType: ct,
        isPartialRange: upstream.status === 206,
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
    perfMonitor.recordVerifiedMediaSegment(
      performance.now() - startedAt,
      streamedBytes,
      inspection.container
    );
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
    res.status(502).end();
  }
}
