/**
 * @module server/services/signalLearningEngine
 * @description Closed-loop adaptive signal intelligence engine for RiffanTV (Live TV + VOD).
 * Learns online from successes and failures across runtime extractions, Live TV failovers,
 * post-deploy audits, canary probes, and real user QoE traces.
 *
 * Key design guarantees:
 * - O(1) synchronous RAM reads on all hot paths (zero DB/Redis I/O during request ranking).
 * - Exponential time-decay Beta-Bernoulli scoring + Wilson lower confidence bound.
 * - Dual-EWMA latency tracker (fast vs slow) for early congestion detection.
 * - Error-class taxonomy: 404 item-not-found, client aborts, and viewer_active_protected
 *   never poison mirror/provider health.
 * - Global outage freeze guardrail: prevents mass quarantine during VPS/DNS hiccups.
 * - Debounced batch flush to Redis 8 + PostgreSQL 18 (`signal_learning_state`,
 *   `signal_learning_events`, `vod_identity_memory`).
 */
import { isPostgresReady, pgExec, pgQuery } from '../db/postgresClient.ts';
import { redisGetRawJson, redisSetRawJson } from '../db/redisClient.ts';
import { REDIS_V1_PREFIX } from './redisCatalogCache.ts';
import { logger } from '../utils/logger.ts';

export type SignalLearningDomain = 'live' | 'vod';

export type SignalLearningEntityType =
  | 'vod_mirror'
  | 'vod_extractor'
  | 'vod_host'
  | 'live_provider'
  | 'live_account'
  | 'live_track';

export type SignalLearningErrorClass =
  | 'none'
  | 'item_not_found_404'
  | 'waf_cloudflare_challenge'
  | 'http_401_403_slot'
  | 'geo_blocked_403'
  | 'upstream_5xx'
  | 'timeout'
  | 'manifest_invalid'
  | 'codec_audio_only'
  | 'host_unpack_broken'
  | 'client_abort'
  | 'viewer_active_slot_busy'
  | 'client_decoder_error'
  | 'network_error';

export type SignalLearningSource = 'audit' | 'runtime' | 'user_qoe' | 'canary';

export type SignalLearningContextBucket =
  | 'global'
  | 'matchday_peak'
  | 'off_peak'
  | 'mobile'
  | 'desktop'
  | 'tv';

export interface SignalOutcomeInput {
  domain: SignalLearningDomain;
  entityType: SignalLearningEntityType;
  entityKey: string;
  ok: boolean;
  latencyMs?: number;
  httpStatus?: number | null;
  errorClass?: SignalLearningErrorClass;
  errorMessage?: string;
  htmlSnippet?: string;
  phase?: string;
  source?: SignalLearningSource;
  contextBucket?: SignalLearningContextBucket;
  deployId?: string;
  weight?: number;
  nowMs?: number;
}

export interface LearnedEntityState {
  domain: SignalLearningDomain;
  entityType: SignalLearningEntityType;
  entityKey: string;
  contextBucket: SignalLearningContextBucket;
  alphaOk: number;
  betaFail: number;
  ewmaFastMs: number;
  ewmaSlowMs: number;
  p95Ms: number;
  consecutiveFails: number;
  totalOk: number;
  totalFail: number;
  cooldownUntilMs: number;
  backoffLevel: number;
  lastErrorClass: SignalLearningErrorClass;
  lastSuccessAtMs: number;
  lastFailureAtMs: number;
  learnedScore: number;
  congested: boolean;
  updatedAtMs: number;
}

export interface VodIdentityMemoryRecord {
  mediaType: 'movie' | 'tv';
  tmdbId: string;
  sourceFamily: 'gnula' | 'movidy' | 'seriesmetro' | 'bingetrix';
  canonicalUrl: string;
  slug: string;
  verifiedLangs: string[];
  okCount: number;
  failCount: number;
  consecutiveFails: number;
  lastVerifiedAtMs: number;
  updatedAtMs: number;
}

export interface LearningRegressionAlert {
  severity: 'critical' | 'warning';
  domain: SignalLearningDomain;
  entityType: SignalLearningEntityType;
  entityKey: string;
  reason: string;
  learnedScore: number;
  consecutiveFails: number;
  ewmaFastMs: number;
  ewmaSlowMs: number;
  lastErrorClass: SignalLearningErrorClass;
  cooldownRemainingSec: number;
}

export interface AdaptiveBudgetSummary {
  family: string;
  sampleCount: number;
  p50Ms: number | null;
  p90Ms: number | null;
  recommendedBudgetMs: number;
}

export interface SignalLearningSnapshot {
  generatedAtMs: number;
  globalOutageFreezeActive: boolean;
  trackedEntities: number;
  vodIdentityMemoryCount: number;
  adaptiveBudgets: AdaptiveBudgetSummary[];
  regressions: LearningRegressionAlert[];
  halfOpenCandidates: Array<{
    domain: SignalLearningDomain;
    entityType: SignalLearningEntityType;
    entityKey: string;
    lastErrorClass: SignalLearningErrorClass;
    backoffLevel: number;
  }>;
  topHealthy: LearnedEntityState[];
  topDegraded: LearnedEntityState[];
  recentEventBufferSize: number;
}

const REDIS_LEARNING_STATE_KEY = `${REDIS_V1_PREFIX}:learn:state:v1`;
const REDIS_VOD_IDENTITY_KEY = `${REDIS_V1_PREFIX}:learn:vod-identity:v1`;

const MAX_ENTITY_STATES = 1_500;
const MAX_VOD_IDENTITIES = 1_200;
const MAX_PENDING_EVENTS = 600;
const LATENCY_WINDOW_SIZE = 40;
const FAST_DECAY_HALF_LIFE_MS = 20 * 60 * 1000;
const BACKOFF_STEPS_MS = [2 * 60_000, 5 * 60_000, 15 * 60_000, 45 * 60_000] as const;
const GLOBAL_OUTAGE_WINDOW_MS = 60_000;
const GLOBAL_OUTAGE_MIN_ENTITIES = 8;
const GLOBAL_OUTAGE_FAIL_RATIO = 0.75;

// ---------------------------------------------------------------------------
// Pure deterministic math helpers (exported for unit tests)
// ---------------------------------------------------------------------------

export function isNonPenalizingErrorClass(errClass: SignalLearningErrorClass): boolean {
  return (
    errClass === 'none' ||
    errClass === 'item_not_found_404' ||
    errClass === 'viewer_active_slot_busy' ||
    errClass === 'client_abort'
  );
}

export function classifySignalError(opts: {
  httpStatus?: number | null;
  errorMessage?: string;
  htmlSnippet?: string;
}): SignalLearningErrorClass {
  const msg = String(opts.errorMessage || '').toLowerCase();
  const html = String(opts.htmlSnippet || '').slice(0, 1600).toLowerCase();
  const status = typeof opts.httpStatus === 'number' && Number.isFinite(opts.httpStatus) ? opts.httpStatus : 0;

  if (/viewer_active|slot_busy|active_viewer/.test(msg)) {
    return 'viewer_active_slot_busy';
  }
  if (/client_abort|aborted_by_user|tab_background|offline/.test(msg)) {
    return 'client_abort';
  }
  if (
    /just a moment|cf-mitigated|challenges\.cloudflare\.com|turnstile|attention required|ddos-guard/.test(html) ||
    /cloudflare|waf_challenge|turnstile/.test(msg)
  ) {
    return 'waf_cloudflare_challenge';
  }
  if (
    status === 404 ||
    /path_not_found|not_found|no_episode|page not found|página no encontrada|404 - movidy/.test(msg) ||
    /<title>\s*404|p[áa]gina no encontrada|page not found/.test(html)
  ) {
    return 'item_not_found_404';
  }
  if (/geo_blocked|geo_or_token|countries are not allowed|not available in your country/.test(msg + ' ' + html)) {
    return 'geo_blocked_403';
  }
  if (status === 401 || status === 403 || status === 512 || /http_401|http_403|http_512|forbidden|unauthorized/.test(msg)) {
    return 'http_401_403_slot';
  }
  if (/audio_only|no_video_track|hevc_unsupported/.test(msg)) {
    return 'codec_audio_only';
  }
  if (/decoder|mediasource|media_err_decode|mkv_remux/.test(msg)) {
    return 'client_decoder_error';
  }
  if (/unpack_failed|host_unpack|no_m3u8_found/.test(msg)) {
    return 'host_unpack_broken';
  }
  if (/invalid_manifest|not_extm3u|html_instead_of_m3u8|invalid_segment_html/.test(msg)) {
    return 'manifest_invalid';
  }
  if (status >= 500 || /http_50[0-9]|bad gateway|service unavailable/.test(msg)) {
    return 'upstream_5xx';
  }
  if (/timeout|timed out|abort|etimedout|deadline/.test(msg)) {
    return 'timeout';
  }
  if (msg || status >= 400) {
    return 'network_error';
  }
  return 'none';
}

export function computeDecayedBeta(
  alphaOk: number,
  betaFail: number,
  elapsedMs: number,
  halfLifeMs = FAST_DECAY_HALF_LIFE_MS
): { alphaOk: number; betaFail: number } {
  if (elapsedMs <= 0 || halfLifeMs <= 0) {
    return { alphaOk: Math.max(0, alphaOk), betaFail: Math.max(0, betaFail) };
  }
  const decay = Math.pow(0.5, elapsedMs / halfLifeMs);
  return {
    alphaOk: Math.max(0, alphaOk * decay),
    betaFail: Math.max(0, betaFail * decay),
  };
}

export function computeWilsonLowerBound(ok: number, total: number, z = 1.645): number {
  if (total <= 0) return 0.5;
  const p = Math.max(0, Math.min(1, ok / total));
  const z2 = z * z;
  const denom = 1 + z2 / total;
  const center = p + z2 / (2 * total);
  const spread = z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total);
  return Math.max(0, Math.min(1, (center - spread) / denom));
}

export function computeExponentialBackoffMs(backoffLevel: number): number {
  const idx = Math.max(0, Math.min(BACKOFF_STEPS_MS.length - 1, Math.trunc(backoffLevel)));
  return BACKOFF_STEPS_MS[idx];
}

export function computeLearnedScore(params: {
  alphaOk: number;
  betaFail: number;
  ewmaFastMs: number;
  ewmaSlowMs: number;
  consecutiveFails: number;
  cooldownActive: boolean;
}): number {
  const total = params.alphaOk + params.betaFail;
  const posteriorMean = (params.alphaOk + 1.5) / (total + 3.0);
  const wilson = total >= 3 ? computeWilsonLowerBound(params.alphaOk, total) : posteriorMean * 0.9;
  const reliabilityScore = (posteriorMean * 0.55 + wilson * 0.45) * 75;

  const latRef = Math.max(50, params.ewmaFastMs || 500);
  const latencyBonus =
    latRef <= 350
      ? 25
      : latRef <= 900
      ? 22
      : latRef <= 1800
      ? 16
      : latRef <= 3200
      ? 10
      : 4;

  const congestionPenalty =
    params.ewmaSlowMs >= 150 && params.ewmaFastMs > params.ewmaSlowMs * 2.2 ? 12 : 0;
  const streakPenalty = Math.min(45, params.consecutiveFails * 11);
  const cooldownPenalty = params.cooldownActive ? 35 : 0;

  return Math.max(
    0,
    Math.min(100, Math.round(reliabilityScore + latencyBonus - congestionPenalty - streakPenalty - cooldownPenalty))
  );
}

export function computeAdaptiveBudgetMs(
  latencySamples: readonly number[],
  defaultMs: number,
  minMs = 1_800,
  maxMs = 6_000
): number {
  const clean = latencySamples
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);
  if (clean.length < 3) {
    return Math.max(minMs, Math.min(maxMs, Math.round(defaultMs)));
  }
  const p90Idx = Math.min(clean.length - 1, Math.floor(clean.length * 0.9));
  const p90 = clean[p90Idx];
  const recommended = Math.round(p90 * 1.28 + 350);
  return Math.max(minMs, Math.min(maxMs, recommended));
}

export function inferLiveContextBucket(nowMs = Date.now()): SignalLearningContextBucket {
  const d = new Date(nowMs);
  const utcHour = d.getUTCHours();
  const day = d.getUTCDay(); // 0=Sun, 6=Sat
  const isWeekendAfternoonOrEvening = (day === 0 || day === 6) && utcHour >= 12 && utcHour <= 22;
  const isWeekdayFootballPrime = utcHour >= 17 && utcHour <= 22;
  return isWeekendAfternoonOrEvening || isWeekdayFootballPrime ? 'matchday_peak' : 'off_peak';
}

// ---------------------------------------------------------------------------
// Stateful runtime singleton
// ---------------------------------------------------------------------------

interface PendingEventRow {
  source: SignalLearningSource;
  domain: SignalLearningDomain;
  entityType: SignalLearningEntityType;
  entityKey: string;
  phase: string;
  ok: boolean;
  latencyMs: number;
  httpStatus: number | null;
  errorClass: SignalLearningErrorClass;
  deployId: string;
  contextBucket: SignalLearningContextBucket;
  createdAtMs: number;
}

interface OutageWindowSample {
  entityKey: string;
  ok: boolean;
  ts: number;
}

const entityStateMap = new Map<string, LearnedEntityState>();
const entityLatencyRingMap = new Map<string, number[]>();
const vodFamilyLatencyRingMap = new Map<string, number[]>();
const vodIdentityMap = new Map<string, VodIdentityMemoryRecord>();
const dirtyEntityKeys = new Set<string>();
const dirtyIdentityKeys = new Set<string>();
const pendingEvents: PendingEventRow[] = [];
const outageWindow: OutageWindowSample[] = [];

let flushTimer: ReturnType<typeof setTimeout> | null = null;
let hydratedOnce = false;
let currentDeployId =
  String(process.env.RIFFAN_DEPLOY_ID || process.env.DOKPLOY_DEPLOY_ID || process.env.npm_package_version || 'runtime').slice(0, 64);

function makeStateKey(
  domain: SignalLearningDomain,
  entityType: SignalLearningEntityType,
  entityKey: string,
  contextBucket: SignalLearningContextBucket
): string {
  return `${domain}|${entityType}|${entityKey.toLowerCase()}|${contextBucket}`;
}

function makeIdentityKey(
  mediaType: 'movie' | 'tv',
  tmdbId: string,
  sourceFamily: VodIdentityMemoryRecord['sourceFamily']
): string {
  return `${mediaType}|${tmdbId}|${sourceFamily}`;
}

function pushBoundedRing(map: Map<string, number[]>, key: string, value: number): number[] {
  let ring = map.get(key);
  if (!ring) {
    if (map.size >= MAX_ENTITY_STATES) {
      const oldest = map.keys().next().value;
      if (oldest) map.delete(oldest);
    }
    ring = [];
    map.set(key, ring);
  }
  ring.push(value);
  if (ring.length > LATENCY_WINDOW_SIZE) {
    ring.shift();
  }
  return ring;
}

function computePercentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)));
  return Math.round(sorted[idx]);
}

function isGlobalOutageFreezeActive(nowMs = Date.now()): boolean {
  const cutoff = nowMs - GLOBAL_OUTAGE_WINDOW_MS;
  while (outageWindow.length > 0 && outageWindow[0].ts < cutoff) {
    outageWindow.shift();
  }
  if (outageWindow.length < GLOBAL_OUTAGE_MIN_ENTITIES) return false;
  const entityOutcome = new Map<string, boolean>();
  for (const s of outageWindow) {
    // If an entity succeeded at any point in window, mark true
    const prev = entityOutcome.get(s.entityKey);
    entityOutcome.set(s.entityKey, Boolean(prev || s.ok));
  }
  if (entityOutcome.size < GLOBAL_OUTAGE_MIN_ENTITIES) return false;
  let failedEntities = 0;
  for (const ok of entityOutcome.values()) {
    if (!ok) failedEntities += 1;
  }
  return failedEntities / entityOutcome.size >= GLOBAL_OUTAGE_FAIL_RATIO;
}

export function isSignalLearningOutageFreezeActive(nowMs = Date.now()): boolean {
  return isGlobalOutageFreezeActive(nowMs);
}

function scheduleFlush(): void {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) return;
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushSignalLearningToPersistence().catch((err) => {
      logger.debug({ err }, 'signal_learning_flush_failed');
    });
  }, 6_000);
  flushTimer.unref?.();
}

export function setSignalLearningDeployId(deployId: string): void {
  const clean = String(deployId || '').trim();
  if (clean) currentDeployId = clean.slice(0, 64);
}

export function recordSignalOutcome(input: SignalOutcomeInput): LearnedEntityState | null {
  const cleanKey = String(input.entityKey || '').trim().toLowerCase().slice(0, 240);
  if (!cleanKey) return null;
  const nowMs = input.nowMs ?? Date.now();
  const contextBucket: SignalLearningContextBucket = input.contextBucket || 'global';
  const errClass: SignalLearningErrorClass = input.ok
    ? 'none'
    : input.errorClass ||
      classifySignalError({
        httpStatus: input.httpStatus,
        errorMessage: input.errorMessage,
        htmlSnippet: input.htmlSnippet,
      });

  const latencyMs = Math.max(
    10,
    Math.min(30_000, Math.round(Number.isFinite(input.latencyMs) ? Number(input.latencyMs) : 350))
  );
  const weight = Math.max(0.25, Math.min(4, Number.isFinite(input.weight) ? Number(input.weight) : 1));

  // Track family latency for adaptive VOD budgets even on successes
  if (input.domain === 'vod' && input.ok && input.entityType === 'vod_extractor') {
    pushBoundedRing(vodFamilyLatencyRingMap, cleanKey, latencyMs);
  }

  // Record rolling outage detection sample (only penalizable failures count).
  // Group vod_mirror samples by extractor family (e.g. movidy/gnula) so 3 dead sibling mirrors never falsely trigger global outage freeze.
  if (input.ok || !isNonPenalizingErrorClass(errClass)) {
    const outageKey =
      input.entityType === 'vod_mirror' && cleanKey.includes(':')
        ? `${input.domain}:vod_mirror:${cleanKey.split(':')[0]}`
        : `${input.domain}:${input.entityType}:${cleanKey}`;
    outageWindow.push({ entityKey: outageKey, ok: input.ok, ts: nowMs });
    if (outageWindow.length > 400) outageWindow.shift();
  }

  const stateKey = makeStateKey(input.domain, input.entityType, cleanKey, contextBucket);
  const prev = entityStateMap.get(stateKey);

  // Non-penalizing errors (e.g., 404 item not found, viewer_active slot busy, client abort)
  // are logged as events if desired, but NEVER degrade entity reliability or trigger cooldown.
  if (!input.ok && isNonPenalizingErrorClass(errClass)) {
    if (prev) return prev;
    return null;
  }

  const decayed = prev
    ? computeDecayedBeta(prev.alphaOk, prev.betaFail, Math.max(0, nowMs - prev.updatedAtMs))
    : { alphaOk: 0, betaFail: 0 };

  const freezeActive = !input.ok && isGlobalOutageFreezeActive(nowMs);

  let nextAlpha = decayed.alphaOk;
  let nextBeta = decayed.betaFail;
  let nextConsecutiveFails = prev?.consecutiveFails || 0;
  let nextBackoffLevel = prev?.backoffLevel || 0;
  let nextCooldownUntilMs = prev?.cooldownUntilMs || 0;
  let nextTotalOk = prev?.totalOk || 0;
  let nextTotalFail = prev?.totalFail || 0;
  let nextLastSuccessAtMs = prev?.lastSuccessAtMs || 0;
  let nextLastFailureAtMs = prev?.lastFailureAtMs || 0;
  let nextEwmaFast = prev?.ewmaFastMs || latencyMs;
  let nextEwmaSlow = prev?.ewmaSlowMs || latencyMs;

  if (input.ok) {
    nextAlpha += weight;
    nextTotalOk += 1;
    nextConsecutiveFails = 0;
    nextBackoffLevel = Math.max(0, nextBackoffLevel - 1);
    nextCooldownUntilMs = 0;
    nextLastSuccessAtMs = nowMs;
    nextEwmaFast = prev ? Math.round(prev.ewmaFastMs * 0.65 + latencyMs * 0.35) : latencyMs;
    nextEwmaSlow = prev ? Math.round(prev.ewmaSlowMs * 0.92 + latencyMs * 0.08) : latencyMs;
  } else {
    nextTotalFail += 1;
    const prevFailAtMs = prev?.lastFailureAtMs || 0;
    const isSameBurstEpisode =
      (input.entityType === 'vod_mirror' || input.entityType === 'vod_host') &&
      errClass !== 'waf_cloudflare_challenge' &&
      prevFailAtMs > 0 &&
      nowMs >= prevFailAtMs &&
      nowMs - prevFailAtMs < 800;
    nextLastFailureAtMs = nowMs;
    if (!freezeActive && !isSameBurstEpisode) {
      const failMultiplier =
        errClass === 'waf_cloudflare_challenge' || errClass === 'host_unpack_broken'
          ? 1.6
          : errClass === 'http_401_403_slot' || errClass === 'codec_audio_only'
          ? 1.4
          : 1.0;
      nextBeta += weight * failMultiplier;
      nextConsecutiveFails += 1;
      const tripThreshold = errClass === 'waf_cloudflare_challenge' ? 2 : 3;
      if (nextConsecutiveFails >= tripThreshold) {
        const rawBackoffMs = computeExponentialBackoffMs(nextBackoffLevel);
        const cappedBackoffMs =
          input.entityType === 'vod_mirror'
            ? Math.min(
                rawBackoffMs,
                errClass === 'waf_cloudflare_challenge' ? 10 * 60_000 : 3 * 60_000
              )
            : rawBackoffMs;
        nextCooldownUntilMs = Math.max(nextCooldownUntilMs, nowMs + cappedBackoffMs);
        nextBackoffLevel = Math.min(BACKOFF_STEPS_MS.length - 1, nextBackoffLevel + 1);
      }
    }
  }

  const ring = pushBoundedRing(entityLatencyRingMap, stateKey, latencyMs);
  const p95Ms = computePercentile(ring, 0.95) ?? latencyMs;
  const cooldownActive = nextCooldownUntilMs > nowMs;
  const congested = nextEwmaSlow >= 150 && nextEwmaFast > nextEwmaSlow * 2.2;
  const learnedScore = computeLearnedScore({
    alphaOk: nextAlpha,
    betaFail: nextBeta,
    ewmaFastMs: nextEwmaFast,
    ewmaSlowMs: nextEwmaSlow,
    consecutiveFails: nextConsecutiveFails,
    cooldownActive,
  });

  if (!prev && entityStateMap.size >= MAX_ENTITY_STATES) {
    const oldest = entityStateMap.keys().next().value;
    if (oldest) entityStateMap.delete(oldest);
  }

  const nextState: LearnedEntityState = {
    domain: input.domain,
    entityType: input.entityType,
    entityKey: cleanKey,
    contextBucket,
    alphaOk: Number(nextAlpha.toFixed(3)),
    betaFail: Number(nextBeta.toFixed(3)),
    ewmaFastMs: nextEwmaFast,
    ewmaSlowMs: nextEwmaSlow,
    p95Ms,
    consecutiveFails: nextConsecutiveFails,
    totalOk: nextTotalOk,
    totalFail: nextTotalFail,
    cooldownUntilMs: nextCooldownUntilMs,
    backoffLevel: nextBackoffLevel,
    lastErrorClass: input.ok ? 'none' : errClass,
    lastSuccessAtMs: nextLastSuccessAtMs,
    lastFailureAtMs: nextLastFailureAtMs,
    learnedScore,
    congested,
    updatedAtMs: nowMs,
  };

  entityStateMap.set(stateKey, nextState);
  dirtyEntityKeys.add(stateKey);

  if (pendingEvents.length < MAX_PENDING_EVENTS) {
    pendingEvents.push({
      source: input.source || 'runtime',
      domain: input.domain,
      entityType: input.entityType,
      entityKey: cleanKey,
      phase: String(input.phase || 'default').slice(0, 48),
      ok: input.ok,
      latencyMs,
      httpStatus: typeof input.httpStatus === 'number' ? input.httpStatus : null,
      errorClass: errClass,
      deployId: String(input.deployId || currentDeployId).slice(0, 64),
      contextBucket,
      createdAtMs: nowMs,
    });
  }

  scheduleFlush();
  return nextState;
}

export function getLearnedEntityState(
  domain: SignalLearningDomain,
  entityType: SignalLearningEntityType,
  entityKey: string,
  contextBucket: SignalLearningContextBucket = 'global'
): LearnedEntityState | null {
  const cleanKey = String(entityKey || '').trim().toLowerCase();
  if (!cleanKey) return null;
  const exact = entityStateMap.get(makeStateKey(domain, entityType, cleanKey, contextBucket));
  if (exact) return exact;
  if (contextBucket !== 'global') {
    return entityStateMap.get(makeStateKey(domain, entityType, cleanKey, 'global')) || null;
  }
  return null;
}

/**
 * Returns a synchronous O(1) ranking penalty (0 = healthy/unknown, up to 2500 = in cooldown)
 * for trackRankingService and Live TV account ranking.
 */
export function getLearnedEntityPenalty(
  domain: SignalLearningDomain,
  entityType: SignalLearningEntityType,
  entityKey: string,
  contextBucket: SignalLearningContextBucket = 'global',
  nowMs = Date.now()
): number {
  const state = getLearnedEntityState(domain, entityType, entityKey, contextBucket);
  if (!state) return 0;
  if (nowMs - state.updatedAtMs > 6 * 60 * 60 * 1000) return 0;
  if (state.cooldownUntilMs > nowMs) return 2_400;
  const inverseScore = Math.max(0, 100 - state.learnedScore);
  const congestionBonus = state.congested ? 160 : 0;
  return Math.round(inverseScore * 4 + congestionBonus);
}

export function isLearnedEntityInCooldown(
  domain: SignalLearningDomain,
  entityType: SignalLearningEntityType,
  entityKey: string,
  contextBucket: SignalLearningContextBucket = 'global',
  nowMs = Date.now()
): boolean {
  const state = getLearnedEntityState(domain, entityType, entityKey, contextBucket);
  return Boolean(state && state.cooldownUntilMs > nowMs);
}

export function getAdaptiveExtractorBudgetMs(
  sourceFamily: 'gnula' | 'movidy' | 'seriesmetro' | 'bingetrix',
  defaultMs: number,
  minMs = 2_400,
  maxMs = 6_800
): number {
  const samples = vodFamilyLatencyRingMap.get(sourceFamily) || [];
  return computeAdaptiveBudgetMs(samples, defaultMs, minMs, maxMs);
}

// ---------------------------------------------------------------------------
// VOD Identity Memory (learned TMDB -> Gnula / Movidy / SeriesMetro URLs)
// ---------------------------------------------------------------------------

export function rememberVodIdentity(opts: {
  mediaType: 'movie' | 'tv';
  tmdbId: string | number | null | undefined;
  sourceFamily: VodIdentityMemoryRecord['sourceFamily'];
  canonicalUrl: string;
  slug?: string;
  verifiedLangs?: string[];
  nowMs?: number;
}): void {
  const cleanTmdb = String(opts.tmdbId || '').replace(/\D/g, '');
  const cleanUrl = String(opts.canonicalUrl || '').trim();
  if (!cleanTmdb || !cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return;
  const nowMs = opts.nowMs ?? Date.now();
  const key = makeIdentityKey(opts.mediaType, cleanTmdb, opts.sourceFamily);
  const prev = vodIdentityMap.get(key);
  if (!prev && vodIdentityMap.size >= MAX_VOD_IDENTITIES) {
    const oldest = vodIdentityMap.keys().next().value;
    if (oldest) vodIdentityMap.delete(oldest);
  }
  const mergedLangs = Array.from(
    new Set([
      ...(prev?.canonicalUrl === cleanUrl ? prev.verifiedLangs : []),
      ...(opts.verifiedLangs || []).map((l) => String(l || '').toUpperCase()).filter(Boolean),
    ])
  ).slice(0, 6);

  vodIdentityMap.set(key, {
    mediaType: opts.mediaType,
    tmdbId: cleanTmdb,
    sourceFamily: opts.sourceFamily,
    canonicalUrl: cleanUrl.slice(0, 600),
    slug: String(opts.slug || prev?.slug || '').slice(0, 180),
    verifiedLangs: mergedLangs,
    okCount: (prev?.canonicalUrl === cleanUrl ? prev.okCount : 0) + 1,
    failCount: prev?.canonicalUrl === cleanUrl ? prev.failCount : 0,
    consecutiveFails: 0,
    lastVerifiedAtMs: nowMs,
    updatedAtMs: nowMs,
  });
  dirtyIdentityKeys.add(key);
  scheduleFlush();
}

export function lookupVodIdentity(opts: {
  mediaType: 'movie' | 'tv';
  tmdbId: string | number | null | undefined;
  sourceFamily: VodIdentityMemoryRecord['sourceFamily'];
}): VodIdentityMemoryRecord | null {
  const cleanTmdb = String(opts.tmdbId || '').replace(/\D/g, '');
  if (!cleanTmdb) return null;
  const rec = vodIdentityMap.get(makeIdentityKey(opts.mediaType, cleanTmdb, opts.sourceFamily));
  if (!rec || rec.consecutiveFails >= 2) return null;
  return rec;
}

export function recordVodIdentityOutcome(opts: {
  mediaType: 'movie' | 'tv';
  tmdbId: string | number | null | undefined;
  sourceFamily: VodIdentityMemoryRecord['sourceFamily'];
  ok: boolean;
  nowMs?: number;
}): void {
  const cleanTmdb = String(opts.tmdbId || '').replace(/\D/g, '');
  if (!cleanTmdb) return;
  const key = makeIdentityKey(opts.mediaType, cleanTmdb, opts.sourceFamily);
  const prev = vodIdentityMap.get(key);
  if (!prev) return;
  const nowMs = opts.nowMs ?? Date.now();
  if (opts.ok) {
    prev.okCount += 1;
    prev.consecutiveFails = 0;
    prev.lastVerifiedAtMs = nowMs;
  } else {
    prev.failCount += 1;
    prev.consecutiveFails += 1;
  }
  prev.updatedAtMs = nowMs;
  dirtyIdentityKeys.add(key);
  scheduleFlush();
}

// ---------------------------------------------------------------------------
// Regression Detection, Half-Open Queue & Reporting
// ---------------------------------------------------------------------------

export function detectLearningRegressions(nowMs = Date.now()): LearningRegressionAlert[] {
  const alerts: LearningRegressionAlert[] = [];
  for (const state of entityStateMap.values()) {
    if (nowMs - state.updatedAtMs > 6 * 60 * 60 * 1000) continue;
    const total = state.totalOk + state.totalFail;
    if (total < 2 && state.consecutiveFails < 2) continue;

    const cooldownRemSec =
      state.cooldownUntilMs > nowMs ? Math.ceil((state.cooldownUntilMs - nowMs) / 1000) : 0;

    if (state.lastErrorClass === 'waf_cloudflare_challenge' && state.consecutiveFails >= 2) {
      alerts.push({
        severity: 'critical',
        domain: state.domain,
        entityType: state.entityType,
        entityKey: state.entityKey,
        reason: `WAF/Cloudflare bloqueando origen (${state.consecutiveFails} fallos seguidos)`,
        learnedScore: state.learnedScore,
        consecutiveFails: state.consecutiveFails,
        ewmaFastMs: state.ewmaFastMs,
        ewmaSlowMs: state.ewmaSlowMs,
        lastErrorClass: state.lastErrorClass,
        cooldownRemainingSec: cooldownRemSec,
      });
      continue;
    }

    if (cooldownRemSec > 0 || state.learnedScore < 35) {
      alerts.push({
        severity: state.learnedScore < 25 || state.consecutiveFails >= 4 ? 'critical' : 'warning',
        domain: state.domain,
        entityType: state.entityType,
        entityKey: state.entityKey,
        reason: `Fiabilidad degradada (score ${state.learnedScore}/100 · ${state.lastErrorClass})`,
        learnedScore: state.learnedScore,
        consecutiveFails: state.consecutiveFails,
        ewmaFastMs: state.ewmaFastMs,
        ewmaSlowMs: state.ewmaSlowMs,
        lastErrorClass: state.lastErrorClass,
        cooldownRemainingSec: cooldownRemSec,
      });
      continue;
    }

    if (state.congested) {
      alerts.push({
        severity: 'warning',
        domain: state.domain,
        entityType: state.entityType,
        entityKey: state.entityKey,
        reason: `Congestión detectada (latencia rápida ${state.ewmaFastMs}ms vs base ${state.ewmaSlowMs}ms)`,
        learnedScore: state.learnedScore,
        consecutiveFails: state.consecutiveFails,
        ewmaFastMs: state.ewmaFastMs,
        ewmaSlowMs: state.ewmaSlowMs,
        lastErrorClass: state.lastErrorClass,
        cooldownRemainingSec: 0,
      });
    }
  }

  return alerts
    .sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === 'critical' ? -1 : 1;
      return a.learnedScore - b.learnedScore;
    })
    .slice(0, 30);
}

export function getHalfOpenRecoveryCandidates(
  domain?: SignalLearningDomain,
  limit = 12,
  nowMs = Date.now()
): LearnedEntityState[] {
  const out: LearnedEntityState[] = [];
  for (const state of entityStateMap.values()) {
    if (domain && state.domain !== domain) continue;
    if (state.cooldownUntilMs > 0 && state.cooldownUntilMs <= nowMs && state.consecutiveFails > 0) {
      out.push(state);
    }
  }
  return out
    .sort((a, b) => a.cooldownUntilMs - b.cooldownUntilMs)
    .slice(0, Math.max(1, limit));
}

export function getSignalLearningSnapshot(nowMs = Date.now()): SignalLearningSnapshot {
  const allStates = Array.from(entityStateMap.values());
  const families: Array<{ key: 'gnula' | 'movidy' | 'seriesmetro' | 'bingetrix'; def: number }> = [
    { key: 'movidy', def: 4_800 },
    { key: 'gnula', def: 5_200 },
    { key: 'seriesmetro', def: 4_800 },
    { key: 'bingetrix', def: 5_400 },
  ];

  const adaptiveBudgets: AdaptiveBudgetSummary[] = families.map(({ key, def }) => {
    const samples = vodFamilyLatencyRingMap.get(key) || [];
    return {
      family: key,
      sampleCount: samples.length,
      p50Ms: computePercentile(samples, 0.5),
      p90Ms: computePercentile(samples, 0.9),
      recommendedBudgetMs: computeAdaptiveBudgetMs(samples, def, 2_600, 6_800),
    };
  });

  const topHealthy = [...allStates]
    .filter((s) => s.totalOk >= 1)
    .sort((a, b) => b.learnedScore - a.learnedScore || a.ewmaFastMs - b.ewmaFastMs)
    .slice(0, 15);

  const topDegraded = [...allStates]
    .filter((s) => s.totalFail >= 1 && (s.learnedScore < 70 || s.consecutiveFails >= 2))
    .sort((a, b) => a.learnedScore - b.learnedScore || b.consecutiveFails - a.consecutiveFails)
    .slice(0, 15);

  const halfOpenCandidates = getHalfOpenRecoveryCandidates(undefined, 12, nowMs).map((s) => ({
    domain: s.domain,
    entityType: s.entityType,
    entityKey: s.entityKey,
    lastErrorClass: s.lastErrorClass,
    backoffLevel: s.backoffLevel,
  }));

  return {
    generatedAtMs: nowMs,
    globalOutageFreezeActive: isGlobalOutageFreezeActive(nowMs),
    trackedEntities: allStates.length,
    vodIdentityMemoryCount: vodIdentityMap.size,
    adaptiveBudgets,
    regressions: detectLearningRegressions(nowMs),
    halfOpenCandidates,
    topHealthy,
    topDegraded,
    recentEventBufferSize: pendingEvents.length,
  };
}

export function formatSignalLearningMarkdown(snapshot: SignalLearningSnapshot): string {
  const lines: string[] = [
    `# RiffanTV · Motor de Diagnóstico Adaptativo`,
    `- Generado: ${new Date(snapshot.generatedAtMs).toISOString()}`,
    `- Entidades aprendidas: ${snapshot.trackedEntities} · Memoria VOD (TMDB→URL): ${snapshot.vodIdentityMemoryCount}`,
    `- Protección de apagón global: ${snapshot.globalOutageFreezeActive ? 'ACTIVA (penalizaciones congeladas)' : 'inactiva'}`,
    '',
    '## Presupuestos Adaptativos VOD (p50 / p90)',
    '| Extractor | Muestras | p50 | p90 | Budget Dinámico |',
    '|---|---:|---:|---:|---:|',
  ];
  for (const b of snapshot.adaptiveBudgets) {
    lines.push(
      `| ${b.family} | ${b.sampleCount} | ${b.p50Ms ?? '—'} ms | ${b.p90Ms ?? '—'} ms | ${b.recommendedBudgetMs} ms |`
    );
  }
  lines.push('', '## Regresiones y Alertas Activas');
  if (snapshot.regressions.length === 0) {
    lines.push('- Sin regresiones críticas detectadas.');
  } else {
    for (const r of snapshot.regressions.slice(0, 15)) {
      lines.push(
        `- [${r.severity.toUpperCase()}] (${r.domain}/${r.entityType}) \`${r.entityKey}\`: ${r.reason}${
          r.cooldownRemainingSec > 0 ? ` · cooldown ${r.cooldownRemainingSec}s` : ''
        }`
      );
    }
  }
  if (snapshot.topDegraded.length > 0) {
    lines.push('', '## Entidades Más Degradadas', '| Dominio | Tipo | Entidad | Score | Fallos Seguidos | Latencia | Último Error |', '|---|---|---|---:|---:|---:|---|');
    for (const d of snapshot.topDegraded.slice(0, 12)) {
      lines.push(
        `| ${d.domain} | ${d.entityType} | \`${d.entityKey}\` | ${d.learnedScore} | ${d.consecutiveFails} | ${d.ewmaFastMs} ms | ${d.lastErrorClass} |`
      );
    }
  }
  return lines.join('\n') + '\n';
}

// ---------------------------------------------------------------------------
// Hydration & Persistence (Redis 8 + PostgreSQL 18)
// ---------------------------------------------------------------------------

export async function hydrateSignalLearningFromPersistence(): Promise<void> {
  if (hydratedOnce || process.env.NODE_ENV === 'test' || process.env.VITEST) return;
  hydratedOnce = true;

  try {
    const [savedStates, savedIdentities] = await Promise.all([
      redisGetRawJson<LearnedEntityState[]>(REDIS_LEARNING_STATE_KEY).catch(() => null),
      redisGetRawJson<VodIdentityMemoryRecord[]>(REDIS_VOD_IDENTITY_KEY).catch(() => null),
    ]);
    if (Array.isArray(savedStates)) {
      for (const s of savedStates) {
        if (!s || !s.entityKey || !s.domain || !s.entityType) continue;
        entityStateMap.set(makeStateKey(s.domain, s.entityType, s.entityKey, s.contextBucket || 'global'), s);
      }
    }
    if (Array.isArray(savedIdentities)) {
      for (const rec of savedIdentities) {
        if (!rec || !rec.tmdbId || !rec.canonicalUrl) continue;
        vodIdentityMap.set(makeIdentityKey(rec.mediaType, rec.tmdbId, rec.sourceFamily), rec);
      }
    }
  } catch {
    // Redis optional; continue to Postgres
  }

  if (isPostgresReady()) {
    try {
      const stateRes = await pgQuery<{
        domain: SignalLearningDomain;
        entity_type: SignalLearningEntityType;
        entity_key: string;
        context_bucket: SignalLearningContextBucket;
        alpha_ok: number;
        beta_fail: number;
        ewma_fast_ms: number;
        ewma_slow_ms: number;
        p95_ms: number;
        consecutive_fails: number;
        total_ok: number;
        total_fail: number;
        cooldown_until_ms: string;
        backoff_level: number;
        last_error_class: SignalLearningErrorClass;
        last_success_at_ms: string;
        last_failure_at_ms: string;
        learned_score: number;
        updated_at_ms: string;
      }>(
        `SELECT domain, entity_type, entity_key, context_bucket,
                alpha_ok, beta_fail, ewma_fast_ms, ewma_slow_ms, p95_ms,
                consecutive_fails, total_ok, total_fail, cooldown_until_ms::text,
                backoff_level, last_error_class, last_success_at_ms::text,
                last_failure_at_ms::text, learned_score, updated_at_ms::text
         FROM signal_learning_state
         ORDER BY updated_at_ms DESC
         LIMIT 1000`,
        [],
        'signal_learning_hydrate_state'
      );
      for (const row of stateRes?.rows || []) {
        const key = makeStateKey(row.domain, row.entity_type, row.entity_key, row.context_bucket);
        const existing = entityStateMap.get(key);
        const rowUpdated = Number.parseInt(row.updated_at_ms, 10) || 0;
        if (existing && existing.updatedAtMs >= rowUpdated) continue;
        entityStateMap.set(key, {
          domain: row.domain,
          entityType: row.entity_type,
          entityKey: row.entity_key,
          contextBucket: row.context_bucket,
          alphaOk: Number(row.alpha_ok) || 0,
          betaFail: Number(row.beta_fail) || 0,
          ewmaFastMs: Number(row.ewma_fast_ms) || 350,
          ewmaSlowMs: Number(row.ewma_slow_ms) || 350,
          p95Ms: Number(row.p95_ms) || 350,
          consecutiveFails: Number(row.consecutive_fails) || 0,
          totalOk: Number(row.total_ok) || 0,
          totalFail: Number(row.total_fail) || 0,
          cooldownUntilMs: Number.parseInt(row.cooldown_until_ms, 10) || 0,
          backoffLevel: Number(row.backoff_level) || 0,
          lastErrorClass: row.last_error_class || 'none',
          lastSuccessAtMs: Number.parseInt(row.last_success_at_ms, 10) || 0,
          lastFailureAtMs: Number.parseInt(row.last_failure_at_ms, 10) || 0,
          learnedScore: Number(row.learned_score) || 50,
          congested: row.ewma_slow_ms >= 150 && row.ewma_fast_ms > row.ewma_slow_ms * 2.2,
          updatedAtMs: rowUpdated,
        });
      }

      const idRes = await pgQuery<{
        media_type: 'movie' | 'tv';
        tmdb_id: string;
        source_family: VodIdentityMemoryRecord['sourceFamily'];
        canonical_url: string;
        slug: string;
        verified_langs: string[] | null;
        ok_count: number;
        fail_count: number;
        consecutive_fails: number;
        last_verified_at_ms: string;
        updated_at_ms: string;
      }>(
        `SELECT media_type, tmdb_id, source_family, canonical_url, slug, verified_langs,
                ok_count, fail_count, consecutive_fails, last_verified_at_ms::text, updated_at_ms::text
         FROM vod_identity_memory
         WHERE consecutive_fails < 2
         ORDER BY updated_at_ms DESC
         LIMIT 1000`,
        [],
        'signal_learning_hydrate_vod_identity'
      );
      for (const row of idRes?.rows || []) {
        const key = makeIdentityKey(row.media_type, row.tmdb_id, row.source_family);
        if (vodIdentityMap.has(key)) continue;
        vodIdentityMap.set(key, {
          mediaType: row.media_type,
          tmdbId: row.tmdb_id,
          sourceFamily: row.source_family,
          canonicalUrl: row.canonical_url,
          slug: row.slug || '',
          verifiedLangs: Array.isArray(row.verified_langs) ? row.verified_langs : [],
          okCount: Number(row.ok_count) || 0,
          failCount: Number(row.fail_count) || 0,
          consecutiveFails: Number(row.consecutive_fails) || 0,
          lastVerifiedAtMs: Number.parseInt(row.last_verified_at_ms, 10) || 0,
          updatedAtMs: Number.parseInt(row.updated_at_ms, 10) || 0,
        });
      }
    } catch (err) {
      logger.debug({ err }, 'signal_learning_pg_hydrate_failed');
    }
  }
}

export async function flushSignalLearningToPersistence(): Promise<void> {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) return;

  const statesToFlush: LearnedEntityState[] = [];
  for (const key of dirtyEntityKeys) {
    const st = entityStateMap.get(key);
    if (st) statesToFlush.push(st);
  }
  dirtyEntityKeys.clear();

  const identitiesToFlush: VodIdentityMemoryRecord[] = [];
  for (const key of dirtyIdentityKeys) {
    const rec = vodIdentityMap.get(key);
    if (rec) identitiesToFlush.push(rec);
  }
  dirtyIdentityKeys.clear();

  const eventsBatch = pendingEvents.splice(0, 200);

  if (statesToFlush.length > 0) {
    void redisSetRawJson(
      REDIS_LEARNING_STATE_KEY,
      Array.from(entityStateMap.values()).slice(-800),
      6 * 3600
    ).catch(() => {});
  }
  if (identitiesToFlush.length > 0) {
    void redisSetRawJson(
      REDIS_VOD_IDENTITY_KEY,
      Array.from(vodIdentityMap.values()).slice(-800),
      24 * 3600
    ).catch(() => {});
  }

  if (!isPostgresReady()) return;

  for (const st of statesToFlush.slice(0, 120)) {
    await pgExec(
      `INSERT INTO signal_learning_state (
         domain, entity_type, entity_key, context_bucket,
         alpha_ok, beta_fail, ewma_fast_ms, ewma_slow_ms, p95_ms,
         consecutive_fails, total_ok, total_fail, cooldown_until_ms,
         backoff_level, last_error_class, last_success_at_ms,
         last_failure_at_ms, learned_score, updated_at_ms
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19
       )
       ON CONFLICT (domain, entity_type, entity_key, context_bucket) DO UPDATE SET
         alpha_ok = EXCLUDED.alpha_ok,
         beta_fail = EXCLUDED.beta_fail,
         ewma_fast_ms = EXCLUDED.ewma_fast_ms,
         ewma_slow_ms = EXCLUDED.ewma_slow_ms,
         p95_ms = EXCLUDED.p95_ms,
         consecutive_fails = EXCLUDED.consecutive_fails,
         total_ok = EXCLUDED.total_ok,
         total_fail = EXCLUDED.total_fail,
         cooldown_until_ms = EXCLUDED.cooldown_until_ms,
         backoff_level = EXCLUDED.backoff_level,
         last_error_class = EXCLUDED.last_error_class,
         last_success_at_ms = EXCLUDED.last_success_at_ms,
         last_failure_at_ms = EXCLUDED.last_failure_at_ms,
         learned_score = EXCLUDED.learned_score,
         updated_at_ms = EXCLUDED.updated_at_ms`,
      [
        st.domain,
        st.entityType,
        st.entityKey,
        st.contextBucket,
        st.alphaOk,
        st.betaFail,
        st.ewmaFastMs,
        st.ewmaSlowMs,
        st.p95Ms,
        st.consecutiveFails,
        st.totalOk,
        st.totalFail,
        st.cooldownUntilMs,
        st.backoffLevel,
        st.lastErrorClass,
        st.lastSuccessAtMs,
        st.lastFailureAtMs,
        st.learnedScore,
        st.updatedAtMs,
      ],
      'signal_learning_upsert_state'
    ).catch(() => {});
  }

  for (const rec of identitiesToFlush.slice(0, 80)) {
    await pgExec(
      `INSERT INTO vod_identity_memory (
         media_type, tmdb_id, source_family, canonical_url, slug, verified_langs,
         ok_count, fail_count, consecutive_fails, last_verified_at_ms, updated_at_ms
       ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11)
       ON CONFLICT (media_type, tmdb_id, source_family) DO UPDATE SET
         canonical_url = EXCLUDED.canonical_url,
         slug = EXCLUDED.slug,
         verified_langs = EXCLUDED.verified_langs,
         ok_count = EXCLUDED.ok_count,
         fail_count = EXCLUDED.fail_count,
         consecutive_fails = EXCLUDED.consecutive_fails,
         last_verified_at_ms = EXCLUDED.last_verified_at_ms,
         updated_at_ms = EXCLUDED.updated_at_ms`,
      [
        rec.mediaType,
        rec.tmdbId,
        rec.sourceFamily,
        rec.canonicalUrl,
        rec.slug,
        JSON.stringify(rec.verifiedLangs),
        rec.okCount,
        rec.failCount,
        rec.consecutiveFails,
        rec.lastVerifiedAtMs,
        rec.updatedAtMs,
      ],
      'signal_learning_upsert_vod_identity'
    ).catch(() => {});
  }

  for (const ev of eventsBatch.slice(0, 120)) {
    await pgExec(
      `INSERT INTO signal_learning_events (
         source, domain, entity_type, entity_key, phase, ok,
         latency_ms, http_status, error_class, deploy_id, context_bucket, created_at_ms
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        ev.source,
        ev.domain,
        ev.entityType,
        ev.entityKey,
        ev.phase,
        ev.ok,
        ev.latencyMs,
        ev.httpStatus,
        ev.errorClass,
        ev.deployId,
        ev.contextBucket,
        ev.createdAtMs,
      ],
      'signal_learning_insert_event'
    ).catch(() => {});
  }
}

export async function pruneOldSignalLearningEvents(retentionDays = 14): Promise<void> {
  if (!isPostgresReady()) return;
  const cutoffMs = Date.now() - Math.max(1, retentionDays) * 24 * 60 * 60 * 1000;
  await pgExec(
    `DELETE FROM signal_learning_events WHERE created_at_ms < $1`,
    [cutoffMs],
    'signal_learning_prune_events'
  ).catch(() => {});
}

export function stopSignalLearningEngine(): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
}

export function resetSignalLearningEngineForTest(): void {
  stopSignalLearningEngine();
  entityStateMap.clear();
  entityLatencyRingMap.clear();
  vodFamilyLatencyRingMap.clear();
  vodIdentityMap.clear();
  dirtyEntityKeys.clear();
  dirtyIdentityKeys.clear();
  pendingEvents.length = 0;
  outageWindow.length = 0;
  hydratedOnce = false;
}
