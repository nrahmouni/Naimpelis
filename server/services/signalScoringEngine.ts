/**
 * @module server/services/signalScoringEngine
 * @description Continuous 0-100 intelligent signal scoring engine & sub-50ms Redis-backed
 * best-signal + backup-queue selector for `web`, `apk`, `tv-es5`, `tizen`, and `lg`.
 *
 * Strictly protects Movistar LaLiga TV / DIAL 54 (`mplus-laliga`, `mlaliga-vod4k`) as Priority #1.
 */
import {
  extractProviderIdFromSourceUrl,
  isDial54ProtectedSource,
  listMasterStreamSources,
  parseResolutionHeight,
  upsertStreamHealth,
  type MasterStreamHealthRecord,
  type MasterStreamSourceRecord,
  type PriorityMode,
} from '../db/masterCatalogRepository.ts';
import { isPostgresReady } from '../db/postgresClient.ts';
import { channelHealthMonitor } from './channelHealthMonitor.ts';
import { getLiveChannelByIdFromRegistry, getLiveChannelsFromRegistry } from './liveChannelsRepository.ts';
import { providerCircuitRegistry } from './liveSignalOrchestrator.ts';
import {
  getOrRevalidateV1,
  invalidateRedisCatalogDomain,
  REDIS_V1_KEYS,
  REDIS_V1_TTL_SECONDS,
} from './redisCatalogCache.ts';
import { MOVISTAR_LALIGA_CHANNEL_ID } from './streamWarmupService.ts';

export type SignalDeviceProfile = 'web' | 'apk' | 'tv-es5' | 'tizen' | 'lg';

export interface SignalScoreBreakdown {
  availability: number;
  ttff: number;
  stability: number;
  deviceCompat: number;
  resolution: number;
  errorPenalty: number;
  providerCapacity: number;
  manualBoost: number;
}

export interface ScoredSignalCandidate {
  sourceId: string;
  channelId: string;
  providerId: string | null;
  label: string;
  sourceUrl: string;
  protocol: string;
  lang: string;
  quality: string;
  status: 'up' | 'degraded' | 'down' | 'unknown';
  score: number;
  ttffMs: number | null;
  resolutionHeight: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  priorityMode: PriorityMode;
  manualPriority: number;
  priorityLocked: boolean;
  compatible: boolean;
  breakdown: SignalScoreBreakdown;
}

export interface SignalSelectionResult {
  channelId: string;
  device: SignalDeviceProfile;
  best: ScoredSignalCandidate | null;
  backups: ScoredSignalCandidate[];
  totalCandidates: number;
  priorityLocked: boolean;
  cacheStatus: 'hit-fresh' | 'hit-stale' | 'miss' | 'l1-hit';
  selectionLatencyMs: number;
  evaluatedAt: number;
}

export interface ScoreComputationInput {
  sourceId: string;
  channelId: string;
  providerId?: string | null;
  label: string;
  sourceUrl: string;
  protocol?: string;
  lang?: string;
  quality?: string;
  drmType?: string;
  priorityMode?: PriorityMode;
  manualPriority?: number;
  priorityLocked?: boolean;
  status?: 'up' | 'degraded' | 'down' | 'unknown';
  ttffMs?: number | null;
  latencyMs?: number | null;
  successRate?: number;
  failCount?: number;
  recentErrors?: number;
  stabilityScore?: number;
  resolutionHeight?: number | null;
  videoCodec?: string | null;
  audioCodec?: string | null;
  audioOnly?: boolean;
  providerHealthScore?: number;
  providerCircuitState?: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
  device: SignalDeviceProfile;
}

// Ultra-fast L1 micro-cache (5s TTL) on top of Redis v1 (30s TTL) for <5ms hot reads
const l1SelectionCache = new Map<string, { value: SignalSelectionResult; expiresAt: number }>();
const L1_TTL_MS = 5_000;

export function normalizeSignalDeviceProfile(raw?: string | null, ua?: string | null): SignalDeviceProfile {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean === 'tizen' || clean === 'samsung') return 'tizen';
  if (clean === 'lg' || clean === 'webos' || clean === 'web0s') return 'lg';
  if (clean === 'tv-es5' || clean === 'tv' || clean === 'smart-tv' || clean === 'smarttv') return 'tv-es5';
  if (clean === 'apk' || clean === 'android' || clean === 'android-tv' || clean === 'android_tv' || clean === 'android-mobile') {
    return 'apk';
  }
  if (clean === 'web' || clean === 'desktop' || clean === 'mobile') return 'web';

  const userAgent = String(ua || '');
  if (/Tizen/i.test(userAgent)) return 'tizen';
  if (/Web0S|webOS|LGE|NetCast/i.test(userAgent)) return 'lg';
  if (/SMART-TV|SmartTV|VIDAA|HbbTV/i.test(userAgent)) return 'tv-es5';
  if (/Android|RiffanTV-APK|ExoPlayer/i.test(userAgent)) return 'apk';
  return 'web';
}

function isHevc(codec?: string | null, label?: string | null, quality?: string | null): boolean {
  const hay = `${codec || ''} ${label || ''} ${quality || ''}`.toLowerCase();
  return /\b(?:hevc|h\.?265|x265|hvc1|hev1)\b/.test(hay);
}

function isAc3Audio(codec?: string | null, label?: string | null): boolean {
  const hay = `${codec || ''} ${label || ''}`.toLowerCase();
  return /\b(?:ac-?3|ec-?3|eac3|dts|truehd|5\.1)\b/.test(hay);
}

export function computeDeviceCompatibilityMap(input: {
  protocol?: string;
  drmType?: string;
  videoCodec?: string | null;
  audioCodec?: string | null;
  label?: string;
  quality?: string;
  audioOnly?: boolean;
}): Record<SignalDeviceProfile, boolean> {
  const drm = String(input.drmType || 'none').toLowerCase();
  const hasDrm = drm === 'widevine' || drm === 'clearkey';
  const hevc = isHevc(input.videoCodec, input.label, input.quality);
  const ac3 = isAc3Audio(input.audioCodec, input.label);
  const proto = String(input.protocol || 'hls').toLowerCase();
  const audioOnly = Boolean(input.audioOnly);

  if (audioOnly) {
    return { web: false, apk: false, 'tv-es5': false, tizen: false, lg: false };
  }

  return {
    web: !hasDrm && proto !== 'dash',
    apk: !hasDrm,
    'tv-es5': !hasDrm && proto !== 'dash' && !hevc && !ac3,
    tizen: !hasDrm && proto !== 'dash' && !hevc && !ac3,
    lg: !hasDrm && proto !== 'dash' && !hevc && !ac3,
  };
}

/**
 * Pure deterministic 0-100 scoring function for a single stream candidate on a target device.
 */
export function computeSignalScore(input: ScoreComputationInput): ScoredSignalCandidate {
  const status = input.status || 'unknown';
  const ttffMs = input.ttffMs ?? input.latencyMs ?? null;
  const resolutionHeight = input.resolutionHeight ?? parseResolutionHeight(input.quality, input.label);
  const drm = String(input.drmType || 'none').toLowerCase();
  const proto = String(input.protocol || 'hls').toLowerCase();
  const hevc = isHevc(input.videoCodec, input.label, input.quality);
  const ac3 = isAc3Audio(input.audioCodec, input.label);
  const isTvStrict = input.device === 'tv-es5' || input.device === 'tizen' || input.device === 'lg';
  const priorityLocked =
    Boolean(input.priorityLocked) ||
    isDial54ProtectedSource(input.channelId, input.sourceUrl, input.sourceId);

  // 1. Availability (0..30)
  const availability =
    status === 'up' ? 30 : status === 'unknown' ? 18 : status === 'degraded' ? 10 : 0;

  // 2. Measured TTFF / latency (0..22)
  let ttff = 12;
  if (typeof ttffMs === 'number' && Number.isFinite(ttffMs)) {
    if (ttffMs <= 350) ttff = 22;
    else if (ttffMs <= 750) ttff = 19;
    else if (ttffMs <= 1400) ttff = 14;
    else if (ttffMs <= 2600) ttff = 8;
    else ttff = 3;
  }

  // 3. Stability & success rate (0..18)
  const stabilityNorm = Math.max(0, Math.min(100, input.stabilityScore ?? (status === 'up' ? 88 : 65)));
  const successRate = Math.max(0, Math.min(1, input.successRate ?? (status === 'down' ? 0.1 : 0.9)));
  const stability = Number(((stabilityNorm / 100) * 12 + successRate * 6).toFixed(2));

  // 4. Device compatibility (-35..+12)
  let deviceCompat = 8;
  let compatible = true;
  if (drm === 'widevine' || drm === 'clearkey') {
    deviceCompat = -35;
    compatible = false;
  } else if (isTvStrict) {
    deviceCompat = proto === 'hls' ? 12 : proto === 'mp4' ? 8 : 2;
    if (hevc) {
      deviceCompat -= 24;
      compatible = false;
    }
    if (ac3) {
      deviceCompat -= 18;
      compatible = false;
    }
    if (proto === 'dash' || proto === 'embed') {
      deviceCompat -= 20;
      compatible = false;
    }
  } else if (input.device === 'apk') {
    deviceCompat = proto === 'hls' || proto === 'mp4' ? 10 : 4;
  } else {
    deviceCompat = proto === 'hls' ? 10 : proto === 'mp4' ? 8 : 2;
    if (hevc) deviceCompat -= 14;
    if (proto === 'dash') deviceCompat -= 16;
  }

  // 5. Real resolution (0..12)
  let resolution = 6;
  if (resolutionHeight) {
    if (resolutionHeight >= 2160) resolution = isTvStrict && hevc ? 4 : 12;
    else if (resolutionHeight >= 1080) resolution = 11;
    else if (resolutionHeight >= 720) resolution = 8;
    else resolution = 4;
  }

  // 6. Recent error penalty (0..-35)
  const fails = Math.max(0, input.failCount ?? 0);
  const recentErrs = Math.max(0, input.recentErrors ?? 0);
  const audioOnlyPenalty = input.audioOnly ? 24 : 0;
  const errorPenalty = -Math.min(35, fails * 7 + recentErrs * 5 + audioOnlyPenalty);
  if (input.audioOnly) compatible = false;

  // 7. Provider capacity & circuit breaker (-30..+6)
  let providerCapacity = 4;
  const circuit = input.providerCircuitState || 'CLOSED';
  if (circuit === 'OPEN') {
    providerCapacity = -30;
  } else if (circuit === 'HALF_OPEN') {
    providerCapacity = -10;
  } else if (typeof input.providerHealthScore === 'number') {
    providerCapacity = Number(((Math.max(0, Math.min(100, input.providerHealthScore)) / 100) * 6).toFixed(2));
  }

  // 8. Manual priority boost (0..15)
  const manualPriority = Math.max(1, Math.min(999, Math.round(input.manualPriority ?? 100)));
  const priorityMode: PriorityMode = priorityLocked ? 'manual' : input.priorityMode === 'manual' ? 'manual' : 'auto';
  const manualBoost =
    status !== 'down' && priorityMode === 'manual'
      ? Math.max(4, 15 - Math.min(11, Math.floor((manualPriority - 1) / 2)))
      : 0;

  const rawSum =
    availability +
    ttff +
    stability +
    deviceCompat +
    resolution +
    errorPenalty +
    providerCapacity +
    manualBoost;

  let score = Math.max(0, Math.min(100, Number(rawSum.toFixed(1))));
  if (status === 'down') {
    score = Math.min(score, 12);
  }
  // DIAL 54 / Movistar LaLiga TV Priority #1 exclusive lock
  if (priorityLocked && status !== 'down') {
    score = 100;
  }

  return {
    sourceId: input.sourceId,
    channelId: input.channelId,
    providerId: input.providerId ?? extractProviderIdFromSourceUrl(input.sourceUrl),
    label: input.label,
    sourceUrl: input.sourceUrl,
    protocol: proto,
    lang: input.lang || 'ES',
    quality: input.quality || '1080p',
    status,
    score,
    ttffMs,
    resolutionHeight,
    videoCodec: input.videoCodec ?? null,
    audioCodec: input.audioCodec ?? null,
    priorityMode,
    manualPriority,
    priorityLocked,
    compatible,
    breakdown: {
      availability,
      ttff,
      stability,
      deviceCompat,
      resolution,
      errorPenalty,
      providerCapacity,
      manualBoost,
    },
  };
}

function rankScoredCandidates(candidates: ScoredSignalCandidate[]): ScoredSignalCandidate[] {
  return [...candidates].sort((a, b) => {
    const aLocked = a.priorityLocked && a.status !== 'down' ? 1 : 0;
    const bLocked = b.priorityLocked && b.status !== 'down' ? 1 : 0;
    if (aLocked !== bLocked) return bLocked - aLocked;
    if ((a.status === 'down') !== (b.status === 'down')) return a.status === 'down' ? 1 : -1;
    if (a.compatible !== b.compatible) return a.compatible ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    return a.manualPriority - b.manualPriority;
  });
}

async function computeChannelSignalSelectionFromSource(
  channelId: string,
  device: SignalDeviceProfile
): Promise<SignalSelectionResult> {
  const t0 = Date.now();
  const cleanChannelId = channelId.trim().toLowerCase();
  let candidates: ScoredSignalCandidate[] = [];

  // 1. Try PostgreSQL master `stream_sources` + `stream_health`
  if (isPostgresReady()) {
    const pgSources = await listMasterStreamSources({
      entityType: 'channel',
      entityId: cleanChannelId,
      activeOnly: true,
      limit: 32,
    });
    if (pgSources.length > 0) {
      candidates = pgSources.map((src) => scoreMasterSourceRecord(src, device));
    }
  }

  // 2. Fallback / merge with live RAM channel registry if PG has no sources yet
  if (candidates.length === 0) {
    const regChannel = getLiveChannelByIdFromRegistry(cleanChannelId);
    if (regChannel && Array.isArray(regChannel.channels)) {
      candidates = regChannel.channels.map((tr, idx) => {
        const observation = channelHealthMonitor.getTrackHealth(tr.sourceUrl);
        const liveHealth = freshObservation(observation?.checkedAt) ? observation : null;
        const providerId = extractProviderIdFromSourceUrl(tr.sourceUrl);
        const circuit = providerId ? providerCircuitRegistry.getState(providerId).state : 'CLOSED';
        return computeSignalScore({
          sourceId: tr.id || `${cleanChannelId}-tr-${idx + 1}`,
          channelId: cleanChannelId,
          providerId,
          label: tr.label || 'HD',
          sourceUrl: tr.sourceUrl,
          protocol: tr.resolverType === 'web_embed' ? 'embed' : 'hls',
          lang: tr.lang || 'ES',
          quality: tr.quality || '',
          priorityMode: isDial54ProtectedSource(cleanChannelId, tr.sourceUrl, tr.id) ? 'manual' : 'auto',
          manualPriority: isDial54ProtectedSource(cleanChannelId, tr.sourceUrl, tr.id) ? 1 : idx + 2,
          priorityLocked: isDial54ProtectedSource(cleanChannelId, tr.sourceUrl, tr.id),
          status: liveHealth?.status || 'unknown',
          ttffMs: liveHealth?.latencyMs ?? null,
          failCount: liveHealth?.failCount ?? 0,
          recentErrors: liveHealth?.qoeFailures ?? 0,
          resolutionHeight: parseResolutionHeight(tr.quality, tr.label),
          videoCodec: liveHealth?.videoCodec ?? null,
          audioCodec: liveHealth?.audioCodec ?? null,
          audioOnly: liveHealth?.audioOnly ?? false,
          providerCircuitState: circuit,
          device,
        });
      });
    }
  }

  const ranked = rankScoredCandidates(candidates);
  const best = ranked[0] || null;
  return {
    channelId: cleanChannelId,
    device,
    best,
    backups: ranked.slice(1, 8),
    totalCandidates: ranked.length,
    priorityLocked: Boolean(
      cleanChannelId === MOVISTAR_LALIGA_CHANNEL_ID && best?.priorityLocked
    ),
    cacheStatus: 'miss',
    selectionLatencyMs: Date.now() - t0,
    evaluatedAt: Date.now(),
  };
}

function freshObservation(at?: number) {
  const now = Date.now();
  return at && at >= now - 300_000 && at <= now + 60_000;
}

function scoreMasterSourceRecord(
  src: MasterStreamSourceRecord & { health: MasterStreamHealthRecord | null },
  device: SignalDeviceProfile
): ScoredSignalCandidate {
  const observed = channelHealthMonitor.getTrackHealth(src.sourceUrl);
  const h = freshObservation(src.health?.checkedAt) ? src.health : null;
  const liveHealth = freshObservation(observed?.checkedAt) && (observed?.checkedAt ?? 0) >= (h?.checkedAt ?? 0)
    ? observed : null;
  const providerId = src.providerId || extractProviderIdFromSourceUrl(src.sourceUrl);
  const circuit = providerId ? providerCircuitRegistry.getState(providerId).state : 'CLOSED';

  return computeSignalScore({
    sourceId: src.id,
    channelId: src.entityId,
    providerId,
    label: src.label,
    sourceUrl: src.sourceUrl,
    protocol: src.protocol,
    lang: src.lang,
    quality: src.quality,
    drmType: src.drmType,
    priorityMode: src.priorityMode,
    manualPriority: src.manualPriority,
    priorityLocked: src.priorityLocked,
    status: liveHealth?.status || h?.status || 'unknown',
    ttffMs: liveHealth?.latencyMs ?? h?.ttffMs ?? h?.latencyMs ?? null,
    successRate: h?.successRate ?? 0.9,
    failCount: Math.max(liveHealth?.failCount ?? 0, h?.failCount ?? 0),
    recentErrors: Math.max(liveHealth?.qoeFailures ?? 0, h?.recentErrors ?? 0),
    stabilityScore: h?.stabilityScore ?? 82,
    resolutionHeight: h?.resolutionHeight ?? src.resolutionHeight,
    videoCodec: liveHealth?.videoCodec || h?.videoCodec || src.videoCodec,
    audioCodec: liveHealth?.audioCodec || h?.audioCodec || src.audioCodec,
    audioOnly: Boolean(liveHealth?.audioOnly || h?.audioOnly),
    providerCircuitState: circuit,
    device,
  });
}

/**
 * Selects the best signal + ordered backup queue for a channel & device in `< 50 ms`
 * using L1 RAM micro-cache + Redis `riffantv:v1:signals:score:<channelId>:<device>` SWR.
 */
export async function selectBestSignalWithBackups(
  channelId: string,
  device: SignalDeviceProfile = 'web',
  opts?: { skipCache?: boolean; excludeUrl?: string }
): Promise<SignalSelectionResult> {
  const t0 = Date.now();
  const cleanChannelId = String(channelId || '').trim().toLowerCase();
  const cacheKey = REDIS_V1_KEYS.signalScore(cleanChannelId, device);

  const applyExclusion = (res: SignalSelectionResult, status: SignalSelectionResult['cacheStatus']): SignalSelectionResult => {
    if (!opts?.excludeUrl) {
      return { ...res, cacheStatus: status, selectionLatencyMs: Date.now() - t0 };
    }
    const all = [res.best, ...res.backups].filter(
      (c): c is ScoredSignalCandidate => Boolean(c && c.sourceUrl !== opts.excludeUrl)
    );
    return {
      ...res,
      best: all[0] || null,
      backups: all.slice(1),
      totalCandidates: all.length,
      cacheStatus: status,
      selectionLatencyMs: Date.now() - t0,
    };
  };

  if (!opts?.skipCache) {
    const l1 = l1SelectionCache.get(cacheKey);
    if (l1 && l1.expiresAt > Date.now()) {
      return applyExclusion(l1.value, 'l1-hit');
    }
  }

  const swr = await getOrRevalidateV1<SignalSelectionResult>({
    key: cacheKey,
    ttlSeconds: REDIS_V1_TTL_SECONDS.signalScores,
    staleSeconds: 120,
    skipCache: opts?.skipCache,
    fetcher: () => computeChannelSignalSelectionFromSource(cleanChannelId, device),
  });

  l1SelectionCache.set(cacheKey, {
    value: swr.data,
    expiresAt: Date.now() + L1_TTL_MS,
  });
  if (l1SelectionCache.size > 400) {
    const first = l1SelectionCache.keys().next().value;
    if (first) l1SelectionCache.delete(first);
  }

  return applyExclusion(swr.data, swr.cacheStatus);
}

/**
 * Syncs live health telemetry from `channelHealthMonitor` into PostgreSQL `stream_health`
 * and pre-warms Redis `riffantv:v1:signals:score:*` for fast `< 50 ms` selection before play.
 */
export async function refreshStreamHealthAndSignalScores(opts?: {
  channelIds?: string[];
  devices?: SignalDeviceProfile[];
}): Promise<{ sourcesScored: number; channelsWarmed: number; durationMs: number }> {
  const t0 = Date.now();
  const devices: SignalDeviceProfile[] = opts?.devices || ['web', 'apk', 'tv-es5', 'tizen', 'lg'];
  let sourcesScored = 0;

  if (isPostgresReady()) {
    let afterId = '';
    for (;;) {
      const sources = await listMasterStreamSources({ activeOnly: true, limit: 400, afterId });
      const now = Date.now();
      for (const src of sources) {
        const liveHealth = channelHealthMonitor.getTrackHealth(src.sourceUrl);
        if (!liveHealth?.checkedAt || liveHealth.checkedAt <= (src.health?.checkedAt ?? 0) ||
            liveHealth.checkedAt > now + 60_000 || liveHealth.checkedAt < now - 300_000 ||
            liveHealth.status === 'unknown') continue;
        const status = liveHealth.status;
        const ttffMs = liveHealth?.latencyMs ?? src.health?.ttffMs ?? null;
        const failCount = (src.health?.failCount ?? 0) + (status === 'down' ? 1 : 0);
        const recentErrors = liveHealth.qoeFailures ?? 0;
        const prevSucc = src.health?.successCount ?? 0;
        const successCount = status === 'up' ? prevSucc + 1 : prevSucc;
        const total = Math.max(1, successCount + failCount);
        const successRate = Number((successCount / total).toFixed(3));
        const stabilityScore = Math.max(10, Math.min(100, Math.round(successRate * 100 - recentErrors * 8)));
        const deviceCompat = computeDeviceCompatibilityMap({
          protocol: src.protocol,
          drmType: src.drmType,
          videoCodec: liveHealth?.videoCodec || src.videoCodec,
          audioCodec: liveHealth?.audioCodec || src.audioCodec,
          label: src.label,
          quality: src.quality,
          audioOnly: liveHealth?.audioOnly,
        });

        const webScore = computeSignalScore({
          sourceId: src.id,
          channelId: src.entityId,
          providerId: src.providerId,
          label: src.label,
          sourceUrl: src.sourceUrl,
          protocol: src.protocol,
          lang: src.lang,
          quality: src.quality,
          drmType: src.drmType,
          priorityMode: src.priorityMode,
          manualPriority: src.manualPriority,
          priorityLocked: src.priorityLocked,
          status,
          ttffMs,
          successRate,
          failCount,
          recentErrors,
          stabilityScore,
          resolutionHeight: src.resolutionHeight,
          videoCodec: liveHealth?.videoCodec || src.videoCodec,
          audioCodec: liveHealth?.audioCodec || src.audioCodec,
          audioOnly: liveHealth?.audioOnly,
          device: 'web',
        }).score;

        const ok = await upsertStreamHealth({
          sourceId: src.id,
          status,
          healthScore: webScore,
          ttffMs,
          latencyMs: ttffMs,
          successRate,
          successCount,
          failCount,
          recentErrors,
          stabilityScore,
          resolutionWidth: null,
          resolutionHeight: src.resolutionHeight,
          videoCodec: liveHealth?.videoCodec || src.videoCodec,
          audioCodec: liveHealth?.audioCodec || src.audioCodec,
          audioOnly: Boolean(liveHealth?.audioOnly),
          deviceCompat,
          lastHttpStatus: liveHealth?.statusCode ?? null,
          lastError: liveHealth?.failureReason ?? null,
          checkedAt: liveHealth.checkedAt,
        });
        if (ok) sourcesScored += 1;
      }
      if (sources.length < 400) break;
      afterId = sources[sources.length - 1].id;
      await new Promise<void>(resolve => setImmediate(resolve));
    }
  }

  l1SelectionCache.clear();
  await invalidateRedisCatalogDomain('signals').catch(() => 0);

  // Pre-warm flagship channels (always including DIAL 54 `mplus-laliga` first!)
  const targetChannelIds = Array.from(
    new Set<string>([
      MOVISTAR_LALIGA_CHANNEL_ID,
      ...(opts?.channelIds ||
        getLiveChannelsFromRegistry()
          .slice(0, 24)
          .map((c) => c.id)),
    ])
  );

  let channelsWarmed = 0;
  for (const chId of targetChannelIds) {
    await Promise.all(devices.map((dev) => selectBestSignalWithBackups(chId, dev, { skipCache: true })));
    channelsWarmed += 1;
  }

  return {
    sourcesScored,
    channelsWarmed,
    durationMs: Date.now() - t0,
  };
}

export function clearSignalScoreL1Cache(): void {
  l1SelectionCache.clear();
}
