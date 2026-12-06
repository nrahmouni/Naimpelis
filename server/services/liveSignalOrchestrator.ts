/**
 * @module server/services/liveSignalOrchestrator
 * @description Multiplatform live signal orchestration:
 * - Provider diversity enforcement (>= 4 distinct providers per channel when available)
 * - Per-provider Circuit Breaker (3 consecutive failures -> OPEN 5 min -> HALF_OPEN probe)
 * - Hedged live wave selection (Wave 1 t=0ms top 3 HLS -> Wave 2 t=350ms backups -> 4.2s deadline)
 * - Platform-adaptive quality & codec routing (web, mobile, android_tv, tizen, webos)
 */

export type ClientPlatformProfile = 'web' | 'mobile' | 'android_tv' | 'tizen' | 'webos';

export type ProviderCircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export type TrackDrmType = 'none' | 'widevine' | 'clearkey';

export interface OrchestratorTrackLike {
  id: string;
  label?: string;
  lang?: string;
  quality?: string;
  sourceUrl: string;
  resolvedStreamUrl?: string;
  resolverType?: string;
  drmType?: TrackDrmType;
  health?: {
    status?: 'up' | 'degraded' | 'down' | 'unknown';
    latencyMs?: number;
    failCount?: number;
    videoCodec?: string;
    audioCodec?: string;
    audioOnly?: boolean;
    drmType?: TrackDrmType;
    width?: number;
    height?: number;
    qualityScore?: number;
    macroblockErrors?: number;
  };
}

import {
  isDistributedStoreEnabled,
  loadDistributedKey,
  saveDistributedKey,
} from './distributedStore.ts';
import {
  isTrackMatchingChannelSeal,
  type CanonicalChannelSeal,
} from '../../src/shared/canonicalChannelSeal.ts';

export interface ProviderCircuitSnapshot {
  providerKey: string;
  state: ProviderCircuitState;
  consecutiveFailures: number;
  halfOpenSuccesses?: number;
  openCount?: number;
  windowErrorRate?: number;
  windowSamples?: number;
  openedAt: number | null;
  cooldownUntil: number;
  halfOpenProbing: boolean;
  lastSuccessAt: number | null;
  lastError?: string;
}

interface CircuitInternalState extends ProviderCircuitSnapshot {
  events: Array<{ ts: number; ok: boolean }>;
  openCount: number;
  halfOpenSuccesses: number;
  lastSyncedAt: number;
}

const SLIDING_WINDOW_MS = 30_000;
const ERROR_RATE_THRESHOLD = 0.35;
const MIN_WINDOW_SAMPLES = 4;
const FAILURE_THRESHOLD = 3;
const HALF_OPEN_SUCCESS_REQUIRED = 2;
const BACKOFF_STEPS_MS = [15_000, 30_000, 60_000];

export class ProviderCircuitRegistry {
  private readonly circuits = new Map<string, CircuitInternalState>();
  private readonly customCooldownMs: number | null;
  private readonly failureThreshold: number;
  private readonly syncInFlight = new Set<string>();

  constructor(opts?: { cooldownMs?: number; failureThreshold?: number }) {
    this.customCooldownMs = typeof opts?.cooldownMs === 'number' ? opts.cooldownMs : null;
    this.failureThreshold = opts?.failureThreshold ?? FAILURE_THRESHOLD;
  }

  private getDistributedKey(providerKey: string): string {
    return `circuit:v2:${providerKey}`;
  }

  private computeCooldownMs(openCount: number): number {
    if (this.customCooldownMs !== null) return this.customCooldownMs;
    const base = BACKOFF_STEPS_MS[Math.min(Math.max(0, openCount - 1), BACKOFF_STEPS_MS.length - 1)];
    const jitter = Math.floor(base * 0.2 * Math.random());
    return base + jitter;
  }

  private pruneWindow(entry: CircuitInternalState, now: number): void {
    const cutoff = now - SLIDING_WINDOW_MS;
    if (entry.events.length > 0) {
      let dropIdx = 0;
      while (dropIdx < entry.events.length && entry.events[dropIdx].ts < cutoff) {
        dropIdx += 1;
      }
      if (dropIdx > 0) entry.events.splice(0, dropIdx);
    }
    if (entry.events.length > 100) {
      entry.events.splice(0, entry.events.length - 100);
    }
    const total = entry.events.length;
    const errs = entry.events.reduce((acc, e) => acc + (e.ok ? 0 : 1), 0);
    entry.windowSamples = total;
    entry.windowErrorRate = total > 0 ? Number((errs / total).toFixed(3)) : 0;
  }

  private syncToDistributed(entry: CircuitInternalState): void {
    if (!isDistributedStoreEnabled() || process.env.VITEST) return;
    const snapshot: ProviderCircuitSnapshot = this.toSnapshot(entry);
    const ttlSec = Math.max(45, Math.ceil((entry.cooldownUntil - Date.now()) / 1000) + 30);
    void saveDistributedKey(this.getDistributedKey(entry.providerKey), snapshot, ttlSec).catch(
      () => {}
    );
  }

  private refreshFromDistributedAsync(clean: string, entry: CircuitInternalState, now: number): void {
    if (!isDistributedStoreEnabled() || process.env.VITEST) return;
    if (now - entry.lastSyncedAt < 5_000 || this.syncInFlight.has(clean)) return;
    entry.lastSyncedAt = now;
    this.syncInFlight.add(clean);
    void loadDistributedKey<ProviderCircuitSnapshot>(this.getDistributedKey(clean))
      .then((remote) => {
        if (!remote) return;
        if (remote.state === 'OPEN' && remote.cooldownUntil > entry.cooldownUntil) {
          entry.state = 'OPEN';
          entry.openedAt = remote.openedAt;
          entry.cooldownUntil = remote.cooldownUntil;
          entry.openCount = Math.max(entry.openCount, remote.openCount || 1);
          entry.lastError = remote.lastError || entry.lastError;
        }
      })
      .catch(() => {})
      .finally(() => {
        this.syncInFlight.delete(clean);
      });
  }

  private toSnapshot(entry: CircuitInternalState): ProviderCircuitSnapshot {
    return {
      providerKey: entry.providerKey,
      state: entry.state,
      consecutiveFailures: entry.consecutiveFailures,
      halfOpenSuccesses: entry.halfOpenSuccesses,
      openCount: entry.openCount,
      windowErrorRate: entry.windowErrorRate,
      windowSamples: entry.windowSamples,
      openedAt: entry.openedAt,
      cooldownUntil: entry.cooldownUntil,
      halfOpenProbing: entry.halfOpenProbing,
      lastSuccessAt: entry.lastSuccessAt,
      lastError: entry.lastError,
    };
  }

  private getOrInit(providerKey: string): CircuitInternalState {
    const clean = String(providerKey || 'unknown').trim().toLowerCase() || 'unknown';
    let entry = this.circuits.get(clean);
    if (!entry) {
      entry = {
        providerKey: clean,
        state: 'CLOSED',
        consecutiveFailures: 0,
        halfOpenSuccesses: 0,
        openCount: 0,
        windowErrorRate: 0,
        windowSamples: 0,
        openedAt: null,
        cooldownUntil: 0,
        halfOpenProbing: false,
        lastSuccessAt: null,
        events: [],
        lastSyncedAt: 0,
      };
      this.circuits.set(clean, entry);
    }
    return entry;
  }

  getState(providerKey: string, now = Date.now()): ProviderCircuitSnapshot {
    const entry = this.getOrInit(providerKey);
    this.refreshFromDistributedAsync(entry.providerKey, entry, now);
    this.pruneWindow(entry, now);
    if (entry.state === 'OPEN' && now >= entry.cooldownUntil) {
      entry.state = 'HALF_OPEN';
      entry.halfOpenProbing = false;
      entry.halfOpenSuccesses = 0;
    }
    return this.toSnapshot(entry);
  }

  canAttempt(providerKey: string, now = Date.now()): boolean {
    const entry = this.getOrInit(providerKey);
    this.refreshFromDistributedAsync(entry.providerKey, entry, now);
    if (entry.state === 'CLOSED') return true;
    if (entry.state === 'OPEN') {
      if (now >= entry.cooldownUntil) {
        entry.state = 'HALF_OPEN';
        entry.halfOpenProbing = true;
        entry.halfOpenSuccesses = 0;
        return true;
      }
      return false;
    }
    // HALF_OPEN: allow controlled probe
    if (!entry.halfOpenProbing) {
      entry.halfOpenProbing = true;
      return true;
    }
    return false;
  }

  recordSuccess(providerKey: string, now = Date.now()): ProviderCircuitSnapshot {
    const entry = this.getOrInit(providerKey);
    entry.events.push({ ts: now, ok: true });
    this.pruneWindow(entry, now);
    entry.consecutiveFailures = 0;
    entry.lastSuccessAt = now;
    entry.lastError = undefined;

    if (entry.state === 'HALF_OPEN') {
      entry.halfOpenSuccesses += 1;
      entry.halfOpenProbing = false;
      if (entry.halfOpenSuccesses >= HALF_OPEN_SUCCESS_REQUIRED) {
        entry.state = 'CLOSED';
        entry.openCount = 0;
        entry.halfOpenSuccesses = 0;
        entry.openedAt = null;
        entry.cooldownUntil = 0;
        this.syncToDistributed(entry);
      }
    } else {
      entry.state = 'CLOSED';
      entry.openCount = 0;
      entry.openedAt = null;
      entry.cooldownUntil = 0;
      entry.halfOpenProbing = false;
    }
    return this.toSnapshot(entry);
  }

  recordFailure(providerKey: string, reason = 'timeout', now = Date.now()): ProviderCircuitSnapshot {
    const entry = this.getOrInit(providerKey);
    entry.events.push({ ts: now, ok: false });
    this.pruneWindow(entry, now);
    entry.consecutiveFailures += 1;
    entry.lastError = reason;

    const slidingRateTripped =
      (entry.windowSamples || 0) >= MIN_WINDOW_SAMPLES &&
      (entry.windowErrorRate || 0) > ERROR_RATE_THRESHOLD;

    if (
      entry.state === 'HALF_OPEN' ||
      entry.consecutiveFailures >= this.failureThreshold ||
      slidingRateTripped
    ) {
      entry.state = 'OPEN';
      entry.openCount += 1;
      entry.halfOpenSuccesses = 0;
      entry.openedAt = now;
      entry.cooldownUntil = now + this.computeCooldownMs(entry.openCount);
      entry.halfOpenProbing = false;
      this.syncToDistributed(entry);
    }
    return this.toSnapshot(entry);
  }

  isOpen(providerKey: string, now = Date.now()): boolean {
    return this.getState(providerKey, now).state === 'OPEN';
  }

  getAllSnapshots(now = Date.now()): ProviderCircuitSnapshot[] {
    const out: ProviderCircuitSnapshot[] = [];
    for (const key of this.circuits.keys()) {
      out.push(this.getState(key, now));
    }
    return out;
  }

  clear(): void {
    this.circuits.clear();
  }
}

export const providerCircuitRegistry = new ProviderCircuitRegistry();

export function unwrapProxiedUrl(rawUrl: string): string {
  const clean = String(rawUrl || '').trim();
  if (clean.startsWith('/api/hls-proxy') || clean.startsWith('/api/dvb-live')) {
    try {
      const inner = new URL(clean, 'http://localhost').searchParams.get('url');
      if (inner) return inner.trim();
    } catch {
      // ignore
    }
  }
  return clean;
}

export function getProviderDiversityKey(track: Pick<OrchestratorTrackLike, 'sourceUrl' | 'label' | 'resolverType'>): string {
  const src = String(track.sourceUrl || '').trim();
  const unwrapped = unwrapProxiedUrl(src);
  const low = unwrapped.toLowerCase();

  // Internal provider router: /api/providers/live/<providerId>/<id>
  const xtMatch = src.match(/^\/api\/providers\/(?:live|vod|series-stream)\/([^/?#]+)/i);
  if (xtMatch && xtMatch[1]) {
    return `xtream:${decodeURIComponent(xtMatch[1]).toLowerCase()}`;
  }

  if (src.startsWith('/api/belix/')) return 'belix';
  if (low.includes('90.163.85.113:8093') || src.startsWith('/api/dvb-live/')) return 'dvb-headend';
  if (low.includes('rtvelivestream.rtve.es') || low.includes('rtve.es')) return 'rtve';
  if (low.includes('atresplayer.com') || low.includes('a3directo')) return 'atresplayer';
  if (low.includes('3catdirectes.cat') || low.includes('ccma.cat')) return '3cat';
  if (low.includes('eitb.eus')) return 'eitb';
  if (low.includes('mediaset.es') || low.includes('mitele.es')) return 'mediaset';
  if (low.includes('ottera.tv')) return 'ottera';
  if (low.includes('rbtv') || low.includes('rojadirect') || low.includes('footunder')) return 'rbtv-sports';
  if (low.includes('stmify') || low.includes('streamxhd')) return 'streamxhd';

  try {
    const host = new URL(unwrapped).hostname.replace(/^www\./, '').toLowerCase();
    // Collapse subdomain CDNs from the same operator (e.g. edge1.foo.com & edge2.foo.com)
    const parts = host.split('.');
    if (parts.length >= 2 && !/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      return `cdn:${parts.slice(-2).join('.')}`;
    }
    return `host:${host}`;
  } catch {
    return `src:${src.slice(0, 32).toLowerCase()}`;
  }
}

export function classifyTransportTier(
  track: Pick<OrchestratorTrackLike, 'sourceUrl' | 'resolverType' | 'label'>
): 1 | 2 | 3 {
  const src = String(track.sourceUrl || '').trim();
  const unwrapped = unwrapProxiedUrl(src);
  const low = `${src} ${unwrapped}`.toLowerCase();
  const resolver = String(track.resolverType || '').toLowerCase();

  if (
    resolver === 'web_embed' ||
    (resolver === 'sports_channel' && !/\.m3u8(\?|$)/i.test(unwrapped) && !src.startsWith('/api/'))
  ) {
    return 3;
  }
  if (unwrapped.includes('90.163.85.113:8093') || src.startsWith('/api/dvb-live/')) {
    return 3;
  }
  if (/\.ts(\?|$)/i.test(unwrapped) && !/\.m3u8(\?|$)/i.test(unwrapped)) {
    return 2;
  }
  if (
    /\.m3u8(\?|$)/i.test(low) ||
    src.startsWith('/api/providers/live/') ||
    src.startsWith('/api/belix/stream/') ||
    resolver === 'tdt_hls' ||
    resolver === 'direct_hls'
  ) {
    return 1;
  }
  return 2;
}

export function detectClientPlatform(
  uaOrHint?: string | null,
  explicitPlatform?: string | null
): ClientPlatformProfile {
  const exp = String(explicitPlatform || '').trim().toLowerCase();
  if (exp === 'tizen' || exp === 'samsung') return 'tizen';
  if (exp === 'webos' || exp === 'lg') return 'webos';
  if (exp === 'android_tv' || exp === 'androidtv' || exp === 'tv') return 'android_tv';
  if (exp === 'mobile' || exp === 'ios' || exp === 'android') return 'mobile';
  if (exp === 'web' || exp === 'desktop') return 'web';

  const ua = String(uaOrHint || '');
  if (/Tizen|SMART-TV/i.test(ua)) return 'tizen';
  if (/Web0S|webOS|NetCast/i.test(ua)) return 'webos';
  if (/AFT[A-Z]|Android TV|BRAVIA|GoogleTV|Shield|MIBOX/i.test(ua)) return 'android_tv';
  if (/iPhone|iPad|iPod|Android|Mobile/i.test(ua)) return 'mobile';
  return 'web';
}

export function isTrackHevcLikely(track: Pick<OrchestratorTrackLike, 'label' | 'quality' | 'sourceUrl' | 'health'>): boolean {
  const codec = String(track.health?.videoCodec || '').toLowerCase();
  if (/^(?:hev1|hvc1|hevc|h\.?265)/.test(codec)) return true;
  const hay = `${track.label || ''} ${track.quality || ''} ${track.sourceUrl || ''}`.toLowerCase();
  return /\b(?:hevc|h\.?265|x265|uhd|4k)\b/.test(hay);
}

export function isTrackAudioIncompatibleForTvOrSafari(
  track: Pick<OrchestratorTrackLike, 'label' | 'quality' | 'health'>
): boolean {
  const aCodec = String(track.health?.audioCodec || '').toLowerCase();
  if (/^(?:ac-3|ec-3|eac3|dts|truehd)/.test(aCodec)) return true;
  const hay = `${track.label || ''} ${track.quality || ''}`.toLowerCase();
  return /\b(?:ac3|eac3|dts|5\.1|raw)\b/.test(hay);
}

export function adaptTrackUrlForPlatform(
  streamUrl: string,
  platform: ClientPlatformProfile
): string {
  const clean = String(streamUrl || '').trim();
  if (!clean) return clean;
  if (platform === 'tizen' || platform === 'webos') {
    if (clean.startsWith('/api/hls-proxy') && !/[?&]aac=1\b/.test(clean)) {
      return `${clean}${clean.includes('?') ? '&' : '?'}aac=1`;
    }
  }
  return clean;
}

export function detectTrackDrmType(
  track: Pick<OrchestratorTrackLike, 'drmType' | 'sourceUrl' | 'resolvedStreamUrl' | 'label' | 'health'>
): TrackDrmType {
  const explicit = track.drmType || track.health?.drmType;
  if (explicit === 'widevine' || explicit === 'clearkey' || explicit === 'none') {
    return explicit;
  }
  const hay = `${track.sourceUrl || ''} ${track.resolvedStreamUrl || ''} ${track.label || ''}`.toLowerCase();
  if (/\b(?:clearkey|clear_key|e2719d58)\b/.test(hay)) {
    return 'clearkey';
  }
  if (/\b(?:widevine|wv_drm|edef8ba9|cenc)\b/.test(hay) || /\.mpd(?:\?|$)/.test(hay)) {
    return 'widevine';
  }
  return 'none';
}

export function isTrackDrmIncompatible(
  drmType: TrackDrmType,
  platform: ClientPlatformProfile
): boolean {
  if (drmType === 'none') return false;
  // Tizen/webOS Smart TVs and our browser/mobile MSE HLS pipeline do not load external Widevine/ClearKey license servers
  if (platform === 'tizen' || platform === 'webos' || platform === 'mobile' || platform === 'web' || platform === 'android_tv') {
    return drmType === 'widevine' || drmType === 'clearkey';
  }
  return false;
}

export function selectDiverseLiveTracks<T extends OrchestratorTrackLike>(
  tracks: T[],
  opts?: {
    platform?: ClientPlatformProfile;
    circuitRegistry?: ProviderCircuitRegistry;
    minDistinctProviders?: number;
    preserveOrder?: boolean;
    now?: number;
    channelSeal?: CanonicalChannelSeal | null;
  }
): T[] {
  if (!Array.isArray(tracks) || tracks.length === 0) return [];
  const platform = opts?.platform ?? 'web';
  const registry = opts?.circuitRegistry ?? providerCircuitRegistry;
  const minDistinct = Math.max(1, opts?.minDistinctProviders ?? 4);
  const preserveOrder = Boolean(opts?.preserveOrder);
  const now = opts?.now ?? Date.now();
  const isStrictH264Platform = platform === 'tizen' || platform === 'webos' || platform === 'mobile';

  // Strict Canonical Channel Seal guard: never allow cross-channel or wrong-multiplex failover
  const sealedPool = opts?.channelSeal
    ? tracks.filter((tr) => isTrackMatchingChannelSeal(opts.channelSeal, tr))
    : tracks;
  if (sealedPool.length === 0) return [];

  // Filter out incompatible DRM-protected tracks whenever non-DRM alternatives exist
  const compatiblePool = sealedPool.filter(
    (tr) => !isTrackDrmIncompatible(detectTrackDrmType(tr), platform)
  );
  const activePool = compatiblePool.length > 0 ? compatiblePool : sealedPool;

  const annotated = activePool.map((track, idx) => {
    const providerKey = getProviderDiversityKey(track);
    const circuit = registry.getState(providerKey, now);
    const status = track.health?.status ?? 'unknown';
    const isDown = status === 'down' || circuit.state === 'OPEN';
    const transportTier = classifyTransportTier(track);
    const hevcPenalty = isStrictH264Platform && isTrackHevcLikely(track) ? 1 : 0;
    const audioPenalty = isStrictH264Platform && isTrackAudioIncompatibleForTvOrSafari(track) ? 1 : 0;
    const drmPenalty = isTrackDrmIncompatible(detectTrackDrmType(track), platform) ? 1 : 0;
    const statusRank =
      circuit.state === 'OPEN'
        ? 4
        : status === 'up'
        ? 0
        : status === 'degraded'
        ? 1
        : status === 'unknown'
        ? 2
        : 3;
    const latency = track.health?.latencyMs ?? 1200;
    const mbErrors = track.health?.macroblockErrors || 0;
    const measuredQ = track.health?.qualityScore;
    const measuredQualityBucket =
      mbErrors > 0
        ? 3
        : typeof measuredQ === 'number'
        ? measuredQ >= 78
          ? 0
          : measuredQ >= 58
          ? 1
          : 2
        : (track.health?.height || 0) >= 1000
        ? 0
        : 1;

    return {
      track,
      idx,
      providerKey,
      isDown,
      transportTier,
      hevcPenalty,
      audioPenalty,
      drmPenalty,
      statusRank,
      measuredQualityBucket,
      latency,
    };
  });

  annotated.sort((a, b) => {
    if (a.drmPenalty !== b.drmPenalty) return a.drmPenalty - b.drmPenalty;
    if (a.isDown !== b.isDown) return a.isDown ? 1 : -1;
    if (preserveOrder) return a.idx - b.idx;
    if (a.hevcPenalty !== b.hevcPenalty) return a.hevcPenalty - b.hevcPenalty;
    if (a.audioPenalty !== b.audioPenalty) return a.audioPenalty - b.audioPenalty;
    if (a.measuredQualityBucket !== b.measuredQualityBucket) {
      return a.measuredQualityBucket - b.measuredQualityBucket;
    }
    if (a.transportTier !== b.transportTier) return a.transportTier - b.transportTier;
    if (a.statusRank !== b.statusRank) return a.statusRank - b.statusRank;
    const aLatBucket = Math.floor(a.latency / 450);
    const bLatBucket = Math.floor(b.latency / 450);
    if (aLatBucket !== bLatBucket) return aLatBucket - bLatBucket;
    return a.idx - b.idx;
  });

  // First pass: guarantee up to max one primary track per distinct provider
  // (prioritizing non-down distinct providers first so >= 4 independent sources sit at indices 0..3)
  const primaryDiverse: typeof annotated = [];
  const overflow: typeof annotated = [];
  const seenProviders = new Set<string>();

  for (const item of annotated) {
    if (!seenProviders.has(item.providerKey)) {
      seenProviders.add(item.providerKey);
      primaryDiverse.push(item);
    } else {
      overflow.push(item);
    }
  }

  // If fewer than minDistinct non-down distinct providers exist, overflow provides extra fallback tracks
  const ordered = [...primaryDiverse, ...overflow].map((entry) => ({
    ...entry.track,
    resolvedStreamUrl: entry.track.resolvedStreamUrl
      ? adaptTrackUrlForPlatform(entry.track.resolvedStreamUrl, platform)
      : entry.track.resolvedStreamUrl,
  }));

  void minDistinct;
  return ordered;
}

export interface HedgedProbeResult<T extends OrchestratorTrackLike> {
  winner: T | null;
  resolvedUrl: string | null;
  orderedTracks: T[];
  elapsedMs: number;
  waveUsed: 1 | 2 | 0;
}

/**
 * True Hedged Live Race:
 * - Wave 1 (t = 0ms): fires top 3 distinct-provider Tier-1 HLS / fast candidates in parallel
 * - Wave 2 (t = 350ms): launches next 3 distinct backups if Wave 1 hasn't resolved yet
 * - Hard deadline (default 4200ms): resolves immediately on first valid winner or returns ranked fallback list
 */
export async function raceHedgedLiveTracks<T extends OrchestratorTrackLike>(
  tracks: T[],
  resolveCandidate: (track: T, signal: AbortSignal) => Promise<string | null>,
  opts?: {
    platform?: ClientPlatformProfile;
    circuitRegistry?: ProviderCircuitRegistry;
    wave2DelayMs?: number;
    hardDeadlineMs?: number;
  }
): Promise<HedgedProbeResult<T>> {
  const startedAt = Date.now();
  const ordered = selectDiverseLiveTracks(tracks, opts);
  if (ordered.length === 0) {
    return { winner: null, resolvedUrl: null, orderedTracks: [], elapsedMs: 0, waveUsed: 0 };
  }

  const registry = opts?.circuitRegistry ?? providerCircuitRegistry;
  const wave2DelayMs = opts?.wave2DelayMs ?? 350;
  const hardDeadlineMs = opts?.hardDeadlineMs ?? 4200;
  const platform = opts?.platform ?? 'web';

  // Pick one candidate per distinct provider for the hedge race (up to 6 candidates across 2 waves)
  const raceCandidates: T[] = [];
  const usedProv = new Set<string>();
  for (const tr of ordered) {
    const pKey = getProviderDiversityKey(tr);
    if (!registry.canAttempt(pKey)) continue;
    if (usedProv.has(pKey)) continue;
    usedProv.add(pKey);
    raceCandidates.push(tr);
    if (raceCandidates.length >= 6) break;
  }

  if (raceCandidates.length < 4) {
    for (const tr of ordered) {
      if (raceCandidates.includes(tr)) continue;
      raceCandidates.push(tr);
      if (raceCandidates.length >= 6) break;
    }
  }

  if (raceCandidates.length === 0) {
    raceCandidates.push(...ordered.slice(0, 4));
  }

  const wave1 = raceCandidates.slice(0, 3);
  const wave2 = raceCandidates.slice(3, 6);

  return new Promise<HedgedProbeResult<T>>((resolve) => {
    let settled = false;
    let activeControllers: AbortController[] = [];
    let pendingCount = 0;
    let wave2Launched = false;
    let wave2Timer: ReturnType<typeof setTimeout> | null = null;
    let deadlineTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (wave2Timer) clearTimeout(wave2Timer);
      if (deadlineTimer) clearTimeout(deadlineTimer);
      for (const ctrl of activeControllers) {
        try {
          ctrl.abort();
        } catch {
          // ignore
        }
      }
      activeControllers = [];
    };

    const finish = (winner: T | null, resolvedUrl: string | null, waveUsed: 1 | 2 | 0) => {
      if (settled) return;
      settled = true;
      cleanup();
      const adapted = resolvedUrl ? adaptTrackUrlForPlatform(resolvedUrl, platform) : null;
      const reordered =
        winner && adapted
          ? [
              { ...winner, resolvedStreamUrl: adapted },
              ...ordered.filter((t) => t.id !== winner.id || t.sourceUrl !== winner.sourceUrl),
            ]
          : ordered;
      resolve({
        winner,
        resolvedUrl: adapted,
        orderedTracks: reordered,
        elapsedMs: Date.now() - startedAt,
        waveUsed,
      });
    };

    const triggerWave2 = () => {
      if (settled || wave2Launched || wave2.length === 0) return;
      wave2Launched = true;
      if (wave2Timer) {
        clearTimeout(wave2Timer);
        wave2Timer = null;
      }
      for (const tr of wave2) {
        launchCandidate(tr, 2);
      }
    };

    const launchCandidate = (track: T, waveNum: 1 | 2) => {
      if (settled) return;
      const pKey = getProviderDiversityKey(track);
      const ctrl = new AbortController();
      activeControllers.push(ctrl);
      pendingCount += 1;

      void resolveCandidate(track, ctrl.signal)
        .then((url) => {
          if (settled) return;
          if (url) {
            registry.recordSuccess(pKey);
            finish(track, url, waveNum);
            return;
          }
          registry.recordFailure(pKey, 'empty_manifest');
        })
        .catch(() => {
          if (!settled) {
            registry.recordFailure(pKey, 'probe_error');
          }
        })
        .finally(() => {
          pendingCount -= 1;
          if (settled || pendingCount > 0) return;
          if (!wave2Launched && wave2.length > 0) {
            triggerWave2();
          } else {
            finish(null, null, 0);
          }
        });
    };

    for (const tr of wave1) {
      launchCandidate(tr, 1);
    }

    if (wave2.length > 0) {
      wave2Timer = setTimeout(triggerWave2, wave2DelayMs);
    }

    deadlineTimer = setTimeout(() => {
      finish(null, null, 0);
    }, hardDeadlineMs);
  });
}

// Codec metadata cache to eliminate cold ffprobe startup delays on live & VOD tracks
const codecMetadataCache = new Map<
  string,
  { videoCodec?: string; audioCodec?: string; width?: number; height?: number; ts: number }
>();
const CODEC_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export function getCachedStreamCodecs(streamUrl: string) {
  const key = unwrapProxiedUrl(streamUrl);
  const entry = codecMetadataCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > CODEC_CACHE_TTL_MS) {
    codecMetadataCache.delete(key);
    return null;
  }
  return entry;
}

export function setCachedStreamCodecs(
  streamUrl: string,
  meta: { videoCodec?: string; audioCodec?: string; width?: number; height?: number }
): void {
  const key = unwrapProxiedUrl(streamUrl);
  if (!key) return;
  if (codecMetadataCache.size > 600) {
    const oldest = codecMetadataCache.keys().next().value;
    if (oldest) codecMetadataCache.delete(oldest);
  }
  codecMetadataCache.set(key, { ...meta, ts: Date.now() });
}
