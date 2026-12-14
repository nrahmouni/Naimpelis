/**
 * @module server/services/redisCatalogCache
 * @description Structured `riffantv:v1:...` Redis speed cache with Stale-While-Revalidate (SWR),
 * selective namespace invalidation, and dynamic token-aware TTLs for HLS manifests and stream sessions.
 */
import crypto from 'node:crypto';
import {
  redisDelByPatternRaw,
  redisDelRaw,
  redisGetRawJson,
  redisScanRawKeyCounts,
  redisSetRawJson,
} from '../db/redisClient.ts';

export const REDIS_V1_PREFIX = 'riffantv:v1';

export const REDIS_V1_TTL_SECONDS = {
  homePersonalized: 5 * 60, // 5 min
  moviesCatalog: 30 * 60, // 30 min
  seriesAndEpisodes: 30 * 60, // 30 min
  channelsOrdered: 2 * 60, // 2 min
  sportsSignals: 15, // 15 s
  providersStatus: 30, // 30 s
  sportsLiveMatches: 15, // 15 s
  sportsBoard: 15, // 15 s
  sportsStandings: 5 * 60, // 5 min
  sportsNews: 5 * 60, // 5 min
  sportsInsights: 2 * 60, // 2 min
  epgActive: 10 * 60, // 10 min
  signalScores: 30, // 30 s
  searchQuery: 60, // 60 s
} as const;

export const REDIS_V1_KEYS = {
  home: (uid = 'anon') => `${REDIS_V1_PREFIX}:home:${sanitizeSeg(uid)}`,
  moviesCatalog: (scope = 'default') => `${REDIS_V1_PREFIX}:catalog:movies:${sanitizeSeg(scope)}`,
  seriesCatalog: (scope = 'default') => `${REDIS_V1_PREFIX}:catalog:series:${sanitizeSeg(scope)}`,
  seriesEpisodes: (seriesId: string) => `${REDIS_V1_PREFIX}:catalog:episodes:${sanitizeSeg(seriesId)}`,
  channelsOrdered: (device = 'web') => `${REDIS_V1_PREFIX}:channels:ordered:${sanitizeSeg(device)}`,
  sportsSignals: (scope = 'active') => `${REDIS_V1_PREFIX}:sports:signals:${sanitizeSeg(scope)}`,
  providersStatus: () => `${REDIS_V1_PREFIX}:providers:status`,
  sportsLive: (scope = 'today') => `${REDIS_V1_PREFIX}:sports:live:${sanitizeSeg(scope)}`,
  sportsBoard: (scope = 'daily', dateKey = 'today', lang = 'es') =>
    `${REDIS_V1_PREFIX}:sports:board:${sanitizeSeg(scope)}:${sanitizeSeg(dateKey)}:${sanitizeSeg(lang)}`,
  sportsStandings: (leagueSlug = 'esp.1') => `${REDIS_V1_PREFIX}:sports:standings:${sanitizeSeg(leagueSlug)}`,
  sportsNews: (scope = 'all') => `${REDIS_V1_PREFIX}:sports:news:${sanitizeSeg(scope)}`,
  sportsInsights: (eventId: string) => `${REDIS_V1_PREFIX}:sports:insights:${sanitizeSeg(eventId)}`,
  epgActive: (scope = 'default') => `${REDIS_V1_PREFIX}:epg:active:${sanitizeSeg(scope)}`,
  signalScore: (channelId: string, device = 'web') =>
    `${REDIS_V1_PREFIX}:signals:score:${sanitizeSeg(channelId)}:${sanitizeSeg(device)}`,
  streamManifest: (urlOrHash: string) => `${REDIS_V1_PREFIX}:stream:manifest:${hashShort(urlOrHash)}`,
  streamSession: (sessionId: string) => `${REDIS_V1_PREFIX}:stream:session:${sanitizeSeg(sessionId)}`,
  search: (query: string) => `${REDIS_V1_PREFIX}:search:${hashShort(query.toLowerCase().trim())}`,
  workerLock: (workerName: string) => `${REDIS_V1_PREFIX}:lock:worker:${sanitizeSeg(workerName)}`,
} as const;

export type RedisCacheDomain =
  | 'home'
  | 'movies'
  | 'series'
  | 'channels'
  | 'sports'
  | 'providers'
  | 'epg'
  | 'signals'
  | 'stream'
  | 'search'
  | 'all';

interface SwrEnvelope<T> {
  data: T;
  cachedAt: number;
  freshUntil: number;
  staleUntil: number;
}

export interface SwrResult<T> {
  data: T;
  cacheStatus: 'hit-fresh' | 'hit-stale' | 'miss';
  latencyMs: number;
  key: string;
}

const inflightRevalidations = new Map<string, Promise<unknown>>();
const L1_SWR_MAX_ENTRIES = 256;
const L1_SWR_MAX_FRESH_MS = 20_000;
const l1SwrCache = new Map<string, SwrEnvelope<unknown>>();

function setL1SwrEntry<T>(key: string, env: SwrEnvelope<T>): void {
  if (l1SwrCache.size >= L1_SWR_MAX_ENTRIES && !l1SwrCache.has(key)) {
    const oldest = l1SwrCache.keys().next().value;
    if (oldest) l1SwrCache.delete(oldest);
  }
  l1SwrCache.set(key, env as SwrEnvelope<unknown>);
}

function clearL1ByPrefix(prefix: string): void {
  for (const k of Array.from(l1SwrCache.keys())) {
    if (k.startsWith(prefix)) l1SwrCache.delete(k);
  }
}
let cacheHitsFresh = 0;
let cacheHitsStale = 0;
let cacheMisses = 0;
let backgroundRevalidations = 0;
let readSamplesCount = 0;
let totalReadMs = 0;

function sanitizeSeg(raw: string): string {
  return (
    String(raw || 'default')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .slice(0, 80) || 'default'
  );
}

function hashShort(raw: string): string {
  return crypto.createHash('sha1').update(String(raw || '')).digest('hex').slice(0, 20);
}

function recordReadLatency(ms: number): void {
  readSamplesCount += 1;
  totalReadMs += Math.max(0, ms);
}

/**
 * Extracts real token expiration timestamp (epoch ms) from a stream URL or explicit timestamp
 * and calculates a safe dynamic TTL with a safety margin so expired tokens are NEVER served.
 */
export function computeDynamicStreamTtlSec(params: {
  sourceUrl?: string;
  tokenExpiresAtMs?: number | null;
  tokenTtlSec?: number | null;
  defaultTtlSec?: number;
  safetyMarginSec?: number;
  minTtlSec?: number;
  maxTtlSec?: number;
}): number {
  const defaultTtl = params.defaultTtlSec ?? 25;
  const safetyMargin = Math.max(2, params.safetyMarginSec ?? 8);
  const minTtl = Math.max(5, params.minTtlSec ?? 5);
  const maxTtl = Math.max(minTtl, params.maxTtlSec ?? 600);
  const now = Date.now();

  let detectedExpiresAtMs: number | null =
    typeof params.tokenExpiresAtMs === 'number' && Number.isFinite(params.tokenExpiresAtMs)
      ? params.tokenExpiresAtMs
      : null;

  if (!detectedExpiresAtMs && params.sourceUrl) {
    try {
      const parsed = new URL(params.sourceUrl, 'http://localhost');
      for (const paramName of ['exp', 'expires', 'expire', 'e', 'token_exp', 'validto']) {
        const rawVal = parsed.searchParams.get(paramName);
        if (!rawVal) continue;
        const n = Number(rawVal);
        if (Number.isFinite(n) && n > 1_600_000_000) {
          detectedExpiresAtMs = n > 10_000_000_000 ? n : n * 1000;
          break;
        }
      }
      // Check JWT token query param (`token=...`)
      if (!detectedExpiresAtMs) {
        const token = parsed.searchParams.get('token') || parsed.searchParams.get('jwt');
        if (token && token.split('.').length === 3) {
          const payloadStr = Buffer.from(token.split('.')[1], 'base64url').toString('utf8');
          const payload = JSON.parse(payloadStr) as { exp?: number };
          if (typeof payload.exp === 'number' && payload.exp > 1_600_000_000) {
            detectedExpiresAtMs = payload.exp * 1000;
          }
        }
      }
    } catch {
      // ignore malformed URLs
    }
  }

  if (detectedExpiresAtMs) {
    const remainingSec = Math.floor((detectedExpiresAtMs - now) / 1000) - safetyMargin;
    if (remainingSec <= minTtl) return minTtl;
    return Math.min(maxTtl, remainingSec);
  }

  if (typeof params.tokenTtlSec === 'number' && Number.isFinite(params.tokenTtlSec) && params.tokenTtlSec > 0) {
    const safe = Math.floor(params.tokenTtlSec) - safetyMargin;
    return Math.max(minTtl, Math.min(maxTtl, safe));
  }

  return Math.max(minTtl, Math.min(maxTtl, defaultTtl));
}

/**
 * Stale-While-Revalidate cache read/write on `riffantv:v1:...`.
 * - Fresh hit: returns immediately (< 20 ms from Redis)
 * - Stale hit: returns stale value immediately and triggers deduplicated background refresh
 * - Miss: executes fetcher once, stores envelope in Redis, returns value
 */
export async function getOrRevalidateV1<T>(options: {
  key: string;
  ttlSeconds: number;
  staleSeconds?: number;
  fetcher: () => Promise<T>;
  skipCache?: boolean;
}): Promise<SwrResult<T>> {
  const t0 = Date.now();
  const safeFreshSec = Math.max(5, Math.round(options.ttlSeconds));
  const safeStaleSec = Math.max(
    safeFreshSec,
    Math.round(options.staleSeconds ?? Math.min(safeFreshSec * 3, safeFreshSec + 300))
  );

  if (!options.skipCache) {
    const l1Hit = l1SwrCache.get(options.key) as SwrEnvelope<T> | undefined;
    if (l1Hit && l1Hit.data !== undefined && typeof l1Hit.freshUntil === 'number') {
      const now = Date.now();
      const l1FreshCap = Math.min(l1Hit.freshUntil, l1Hit.cachedAt + L1_SWR_MAX_FRESH_MS);
      if (now <= l1FreshCap) {
        const latencyMs = Date.now() - t0;
        recordReadLatency(latencyMs);
        cacheHitsFresh += 1;
        return { data: l1Hit.data, cacheStatus: 'hit-fresh', latencyMs, key: options.key };
      }
    }

    const env = await redisGetRawJson<SwrEnvelope<T>>(options.key);
    if (env && env.data !== undefined && typeof env.freshUntil === 'number') {
      const now = Date.now();
      const latencyMs = Date.now() - t0;
      recordReadLatency(latencyMs);

      if (now <= env.freshUntil) {
        setL1SwrEntry(options.key, env);
        cacheHitsFresh += 1;
        return { data: env.data, cacheStatus: 'hit-fresh', latencyMs, key: options.key };
      }

      if (now <= env.staleUntil) {
        cacheHitsStale += 1;
        if (!inflightRevalidations.has(options.key)) {
          backgroundRevalidations += 1;
          const job = (async () => {
            try {
              const fresh = await options.fetcher();
              const refreshedNow = Date.now();
              const nextEnv: SwrEnvelope<T> = {
                data: fresh,
                cachedAt: refreshedNow,
                freshUntil: refreshedNow + safeFreshSec * 1000,
                staleUntil: refreshedNow + safeStaleSec * 1000,
              };
              setL1SwrEntry(options.key, nextEnv);
              await redisSetRawJson(options.key, nextEnv, safeStaleSec);
              return fresh;
            } catch {
              return env.data;
            } finally {
              inflightRevalidations.delete(options.key);
            }
          })();
          inflightRevalidations.set(options.key, job);
        }
        return { data: env.data, cacheStatus: 'hit-stale', latencyMs, key: options.key };
      }
    }
  }

  cacheMisses += 1;
  const existing = inflightRevalidations.get(options.key) as Promise<T> | undefined;
  if (existing) {
    const data = await existing;
    return { data, cacheStatus: 'miss', latencyMs: Date.now() - t0, key: options.key };
  }

  const run = (async (): Promise<T> => {
    try {
      const data = await options.fetcher();
      const now = Date.now();
      const envelope: SwrEnvelope<T> = {
        data,
        cachedAt: now,
        freshUntil: now + safeFreshSec * 1000,
        staleUntil: now + safeStaleSec * 1000,
      };
      setL1SwrEntry(options.key, envelope);
      await redisSetRawJson(options.key, envelope, safeStaleSec);
      return data;
    } finally {
      inflightRevalidations.delete(options.key);
    }
  })();

  inflightRevalidations.set(options.key, run);
  const data = await run;
  const latencyMs = Date.now() - t0;
  recordReadLatency(latencyMs);
  return { data, cacheStatus: 'miss', latencyMs, key: options.key };
}

export async function setCachedStreamManifestV1(params: {
  sourceUrl: string;
  manifest: string;
  tokenExpiresAtMs?: number | null;
  tokenTtlSec?: number | null;
}): Promise<{ key: string; ttlSeconds: number }> {
  const key = REDIS_V1_KEYS.streamManifest(params.sourceUrl);
  const ttlSeconds = computeDynamicStreamTtlSec({
    sourceUrl: params.sourceUrl,
    tokenExpiresAtMs: params.tokenExpiresAtMs,
    tokenTtlSec: params.tokenTtlSec,
    defaultTtlSec: 20,
    safetyMarginSec: 6,
    minTtlSec: 5,
    maxTtlSec: 180,
  });
  await redisSetRawJson(
    key,
    { manifest: params.manifest, cachedAt: Date.now(), expiresAt: Date.now() + ttlSeconds * 1000 },
    ttlSeconds
  );
  return { key, ttlSeconds };
}

export async function getCachedStreamManifestV1(sourceUrl: string): Promise<string | null> {
  const key = REDIS_V1_KEYS.streamManifest(sourceUrl);
  const entry = await redisGetRawJson<{ manifest: string; expiresAt: number }>(key);
  if (!entry || !entry.manifest || entry.expiresAt <= Date.now()) return null;
  return entry.manifest;
}

export async function setCachedStreamSessionV1(params: {
  sessionId: string;
  payload: Record<string, unknown>;
  sourceUrl?: string;
  tokenExpiresAtMs?: number | null;
  tokenTtlSec?: number | null;
}): Promise<{ key: string; ttlSeconds: number }> {
  const key = REDIS_V1_KEYS.streamSession(params.sessionId);
  const ttlSeconds = computeDynamicStreamTtlSec({
    sourceUrl: params.sourceUrl,
    tokenExpiresAtMs: params.tokenExpiresAtMs,
    tokenTtlSec: params.tokenTtlSec,
    defaultTtlSec: 120,
    safetyMarginSec: 15,
    minTtlSec: 10,
    maxTtlSec: 900,
  });
  await redisSetRawJson(key, { ...params.payload, cachedAt: Date.now(), ttlSeconds }, ttlSeconds);
  return { key, ttlSeconds };
}

export async function invalidateRedisCatalogDomain(domain: RedisCacheDomain): Promise<number> {
  if (domain === 'all') {
    l1SwrCache.clear();
  } else {
    clearL1ByPrefix(`${REDIS_V1_PREFIX}:${domain === 'movies' || domain === 'series' ? 'catalog:' : `${domain}:`}`);
  }
  switch (domain) {
    case 'home':
      return redisDelByPatternRaw(`${REDIS_V1_PREFIX}:home:*`);
    case 'movies':
      return (
        (await redisDelByPatternRaw(`${REDIS_V1_PREFIX}:catalog:movies:*`)) +
        (await redisDelByPatternRaw(`${REDIS_V1_PREFIX}:search:*`))
      );
    case 'series':
      return (
        (await redisDelByPatternRaw(`${REDIS_V1_PREFIX}:catalog:series:*`)) +
        (await redisDelByPatternRaw(`${REDIS_V1_PREFIX}:catalog:episodes:*`)) +
        (await redisDelByPatternRaw(`${REDIS_V1_PREFIX}:search:*`))
      );
    case 'channels':
      return (
        (await redisDelByPatternRaw(`${REDIS_V1_PREFIX}:channels:*`)) +
        (await redisDelByPatternRaw(`${REDIS_V1_PREFIX}:signals:*`)) +
        (await redisDelByPatternRaw(`${REDIS_V1_PREFIX}:home:*`))
      );
    case 'sports':
      return redisDelByPatternRaw(`${REDIS_V1_PREFIX}:sports:*`);
    case 'providers':
      await redisDelRaw(REDIS_V1_KEYS.providersStatus());
      return 1 + (await redisDelByPatternRaw(`${REDIS_V1_PREFIX}:signals:*`));
    case 'epg':
      return redisDelByPatternRaw(`${REDIS_V1_PREFIX}:epg:*`);
    case 'signals':
      return redisDelByPatternRaw(`${REDIS_V1_PREFIX}:signals:*`);
    case 'stream':
      return redisDelByPatternRaw(`${REDIS_V1_PREFIX}:stream:*`);
    case 'search':
      return redisDelByPatternRaw(`${REDIS_V1_PREFIX}:search:*`);
    case 'all':
      return redisDelByPatternRaw(`${REDIS_V1_PREFIX}:*`);
  }
}

export async function getRedisCatalogCacheStats(): Promise<{
  prefix: string;
  hitsFresh: number;
  hitsStale: number;
  misses: number;
  hitRatePct: number;
  backgroundRevalidations: number;
  avgReadMs: number;
  keyspace: { total: number; bySegment: Record<string, number> };
  ttls: typeof REDIS_V1_TTL_SECONDS;
}> {
  const totalLookups = cacheHitsFresh + cacheHitsStale + cacheMisses;
  const hitRatePct =
    totalLookups > 0 ? Number((((cacheHitsFresh + cacheHitsStale) / totalLookups) * 100).toFixed(1)) : 0;
  const avgReadMs = readSamplesCount > 0 ? Number((totalReadMs / readSamplesCount).toFixed(2)) : 0;
  const keyspace = await redisScanRawKeyCounts(`${REDIS_V1_PREFIX}:`, 1000);
  return {
    prefix: REDIS_V1_PREFIX,
    hitsFresh: cacheHitsFresh,
    hitsStale: cacheHitsStale,
    misses: cacheMisses,
    hitRatePct,
    backgroundRevalidations,
    avgReadMs,
    keyspace,
    ttls: REDIS_V1_TTL_SECONDS,
  };
}
