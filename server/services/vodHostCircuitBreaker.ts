/**
 * @module server/services/vodHostCircuitBreaker
 * @description RAM + Redis-backed circuit breaker and EWMA latency ranker for VOD stream hosts
 * (streamwish, vidhide, byse, vidara, hglink, movidy, gnulahd, etc.).
 * - O(1) synchronous reads for track ranking.
 * - Opens a 90s cooldown after 3 consecutive failures so extractors stop wasting 2.5-4s on dead hosts.
 * - Debounced Redis sync (`riffantv:v1:vod:host-health`) persists state across restarts.
 */
import { redisGetRawJson, redisSetRawJson } from '../db/redisClient.ts';
import { REDIS_V1_PREFIX } from './redisCatalogCache.ts';
import {
  getLearnedEntityPenalty,
  isLearnedEntityInCooldown,
  recordSignalOutcome,
} from './signalLearningEngine.ts';

interface HostStats {
  consecutiveFailures: number;
  totalSuccess: number;
  totalFailure: number;
  ewmaLatencyMs: number;
  ewmaThroughputKbps?: number;
  throughputSamples?: number;
  cooldownUntil: number;
  updatedAt: number;
}

const REDIS_KEY = `${REDIS_V1_PREFIX}:vod:host-health`;
const FAILURE_THRESHOLD = 3;
const COOLDOWN_MS = 120_000;
const STATS_TTL_MS = 30 * 60_000;
const MAX_TRACKED_HOSTS = 250;
const THROTTLED_KBPS_THRESHOLD = 550;
const FAST_KBPS_THRESHOLD = 1200;
const KNOWN_THROTTLED_HOST_RE = /vidaraa?\.[a-z]+|97bf1\.com/i;

const hostStatsMap = new Map<string, HostStats>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let hydratedOnce = false;

export function extractVodHostKey(rawUrl: string | undefined | null): string {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  try {
    if (s.startsWith('/api/hls-proxy/') || s.startsWith('/api/ts-proxy')) {
      const parsed = new URL(s, 'http://localhost');
      const inner = parsed.searchParams.get('url');
      if (inner) return new URL(inner).hostname.toLowerCase();
      return '';
    }
    if (!/^https?:\/\//i.test(s)) return '';
    return new URL(s).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function scheduleRedisFlush(): void {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) return;
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    const now = Date.now();
    const snapshot: Record<string, HostStats> = {};
    for (const [host, stat] of hostStatsMap.entries()) {
      if (now - stat.updatedAt <= STATS_TTL_MS) {
        snapshot[host] = stat;
      } else {
        hostStatsMap.delete(host);
      }
    }
    void redisSetRawJson(REDIS_KEY, snapshot, 1800).catch(() => {});
  }, 4_000);
  if (typeof flushTimer.unref === 'function') flushTimer.unref();
}

export async function hydrateVodHostCircuitBreakerFromRedis(): Promise<void> {
  if (hydratedOnce || process.env.NODE_ENV === 'test' || process.env.VITEST) return;
  hydratedOnce = true;
  try {
    const saved = await redisGetRawJson<Record<string, HostStats>>(REDIS_KEY);
    if (!saved || typeof saved !== 'object') return;
    const now = Date.now();
    for (const [host, stat] of Object.entries(saved)) {
      if (!host || !stat || typeof stat.updatedAt !== 'number') continue;
      if (now - stat.updatedAt > STATS_TTL_MS) continue;
      hostStatsMap.set(host, stat);
    }
  } catch {
    // Non-critical; RAM state works standalone
  }
}

export function recordVodHostOutcome(
  rawUrl: string | undefined | null,
  ok: boolean,
  latencyMs = 400
): void {
  const host = extractVodHostKey(rawUrl);
  if (!host) return;
  const now = Date.now();
  const clampedLatency = Math.max(20, Math.min(12_000, Math.round(latencyMs || 400)));
  const prev = hostStatsMap.get(host);

  if (!prev && hostStatsMap.size >= MAX_TRACKED_HOSTS) {
    const oldestKey = hostStatsMap.keys().next().value;
    if (oldestKey) hostStatsMap.delete(oldestKey);
  }

  if (ok) {
    const ewma = prev
      ? Math.round(prev.ewmaLatencyMs * 0.65 + clampedLatency * 0.35)
      : clampedLatency;
    hostStatsMap.set(host, {
      consecutiveFailures: 0,
      totalSuccess: (prev?.totalSuccess || 0) + 1,
      totalFailure: prev?.totalFailure || 0,
      ewmaLatencyMs: ewma,
      ewmaThroughputKbps: prev?.ewmaThroughputKbps,
      throughputSamples: prev?.throughputSamples,
      cooldownUntil: 0,
      updatedAt: now,
    });
  } else {
    const nextFails = (prev?.consecutiveFailures || 0) + 1;
    const tripped = nextFails >= FAILURE_THRESHOLD;
    hostStatsMap.set(host, {
      consecutiveFailures: nextFails,
      totalSuccess: prev?.totalSuccess || 0,
      totalFailure: (prev?.totalFailure || 0) + 1,
      ewmaLatencyMs: prev?.ewmaLatencyMs || clampedLatency,
      ewmaThroughputKbps: prev?.ewmaThroughputKbps,
      throughputSamples: prev?.throughputSamples,
      cooldownUntil: tripped ? now + COOLDOWN_MS : prev?.cooldownUntil || 0,
      updatedAt: now,
    });
  }

  recordSignalOutcome({
    domain: 'vod',
    entityType: 'vod_host',
    entityKey: host,
    ok,
    latencyMs: clampedLatency,
    source: 'runtime',
  });

  scheduleRedisFlush();
}

export function recordVodHostThroughput(
  rawUrl: string | undefined | null,
  bytes: number,
  durationMs: number
): void {
  if (!Number.isFinite(bytes) || !Number.isFinite(durationMs)) return;
  if (bytes < 128 * 1024 || durationMs < 250) return;
  const host = extractVodHostKey(rawUrl);
  if (!host) return;
  const now = Date.now();
  const sampleKbps = Math.max(10, Math.min(50_000, Math.round((bytes / 1024) / (durationMs / 1000))));
  const prev = hostStatsMap.get(host);

  if (!prev && hostStatsMap.size >= MAX_TRACKED_HOSTS) {
    const oldestKey = hostStatsMap.keys().next().value;
    if (oldestKey) hostStatsMap.delete(oldestKey);
  }

  const prevSamples = prev?.throughputSamples ?? 0;
  const nextEwmaKbps =
    prev?.ewmaThroughputKbps && prevSamples > 0
      ? Math.round(prev.ewmaThroughputKbps * 0.6 + sampleKbps * 0.4)
      : sampleKbps;

  hostStatsMap.set(host, {
    consecutiveFailures: 0,
    totalSuccess: (prev?.totalSuccess || 0) + 1,
    totalFailure: prev?.totalFailure || 0,
    ewmaLatencyMs: prev?.ewmaLatencyMs || 400,
    ewmaThroughputKbps: nextEwmaKbps,
    throughputSamples: prevSamples + 1,
    cooldownUntil: 0,
    updatedAt: now,
  });

  scheduleRedisFlush();
}

export function getVodHostThroughputKbps(rawUrl: string | undefined | null): number | null {
  const host = extractVodHostKey(rawUrl);
  if (!host) return null;
  const stat = hostStatsMap.get(host);
  if (!stat || typeof stat.ewmaThroughputKbps !== 'number' || (stat.throughputSamples ?? 0) < 1) {
    return null;
  }
  if (Date.now() - stat.updatedAt > STATS_TTL_MS) return null;
  return stat.ewmaThroughputKbps;
}

export function isVodHostThrottled(rawUrl: string | undefined | null): boolean {
  const host = extractVodHostKey(rawUrl);
  const raw = String(rawUrl || '');
  if (!host && !raw) return false;
  const stat = host ? hostStatsMap.get(host) : undefined;
  const now = Date.now();
  if (
    stat &&
    now - stat.updatedAt <= STATS_TTL_MS &&
    typeof stat.ewmaThroughputKbps === 'number'
  ) {
    const samples = stat.throughputSamples ?? 0;
    if (samples >= 2 && stat.ewmaThroughputKbps < THROTTLED_KBPS_THRESHOLD) {
      return true;
    }
    if (samples >= 3 && stat.ewmaThroughputKbps >= 900) {
      return false;
    }
  }
  return KNOWN_THROTTLED_HOST_RE.test(host || raw);
}

export function getRecommendedVodLookahead(rawUrl: string | undefined | null): number {
  if (isVodHostThrottled(rawUrl)) return 6;
  const kbps = getVodHostThroughputKbps(rawUrl);
  if (kbps !== null && kbps >= FAST_KBPS_THRESHOLD) return 2;
  return 4;
}

export function isVodHostInCooldown(rawUrl: string | undefined | null): boolean {
  const host = extractVodHostKey(rawUrl);
  if (!host) return false;
  const stat = hostStatsMap.get(host);
  if (stat && stat.cooldownUntil > Date.now()) return true;
  return isLearnedEntityInCooldown('vod', 'vod_host', host);
}

export function getVodHostPenaltyScore(rawUrl: string | undefined | null): number {
  const host = extractVodHostKey(rawUrl);
  if (!host) return 0;
  const learnedPenalty = getLearnedEntityPenalty('vod', 'vod_host', host);
  const stat = hostStatsMap.get(host);
  const throttledPenalty = isVodHostThrottled(rawUrl) ? 300 : 0;
  if (!stat) return learnedPenalty + throttledPenalty;
  const now = Date.now();
  if (now - stat.updatedAt > STATS_TTL_MS) return learnedPenalty + throttledPenalty;
  if (stat.cooldownUntil > now) return Math.max(2500, learnedPenalty);
  const failPenalty = stat.consecutiveFailures * 180;
  const latencyScore = Math.min(350, Math.round(stat.ewmaLatencyMs / 12));
  return Math.max(failPenalty + latencyScore + throttledPenalty, learnedPenalty + throttledPenalty);
}

export function getVodHostHealthSnapshot(): {
  trackedCount: number;
  throttledHosts: Array<{ host: string; ewmaThroughputKbps: number | null; samples: number }>;
  trippedHosts: Array<{ host: string; consecutiveFailures: number; cooldownRemainingMs: number }>;
} {
  const now = Date.now();
  const throttledHosts: Array<{ host: string; ewmaThroughputKbps: number | null; samples: number }> = [];
  const trippedHosts: Array<{ host: string; consecutiveFailures: number; cooldownRemainingMs: number }> = [];
  for (const [host, stat] of hostStatsMap.entries()) {
    if (now - stat.updatedAt > STATS_TTL_MS) continue;
    if (stat.cooldownUntil > now) {
      trippedHosts.push({
        host,
        consecutiveFailures: stat.consecutiveFailures,
        cooldownRemainingMs: stat.cooldownUntil - now,
      });
    }
    const samples = stat.throughputSamples ?? 0;
    if (
      (samples >= 2 && typeof stat.ewmaThroughputKbps === 'number' && stat.ewmaThroughputKbps < THROTTLED_KBPS_THRESHOLD) ||
      KNOWN_THROTTLED_HOST_RE.test(host)
    ) {
      throttledHosts.push({
        host,
        ewmaThroughputKbps: stat.ewmaThroughputKbps ?? null,
        samples,
      });
    }
  }
  return {
    trackedCount: hostStatsMap.size,
    throttledHosts,
    trippedHosts,
  };
}

export function resetVodHostCircuitBreakerForTest(): void {
  hostStatsMap.clear();
  hydratedOnce = false;
}
