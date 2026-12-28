import { isRetiredMovistarLaLigaOctopusSignal } from '../../shared/retiredLiveSignals.ts';
import { emitStructuredLog, logger } from '../utils/logger.ts';
import { observability, redactSensitiveText } from './observabilityService.ts';
import { loadDistributedKey, saveDistributedKey } from './distributedStore.ts';
import { readJsonFileSync, writeJsonFileAtomic } from './localDataStore.ts';
import { getActiveDvbSessionCount } from './dvbLiveSessionStore.ts';
import { isDvbUpstreamCoolingDown } from '../routes/proxies/dvbTranscoder.ts';
import {
  type ChannelHealthStatus,
  type ChannelHealthSummary,
  DEFAULT_STALE_MS,
  DEGRADED_LATENCY_MS,
  type FetchLike,
  type HealthProbeChannel,
  type HealthProbeTrack,
  type HlsCodecInspection,
  inspectHlsCodecManifest,
  isKnownDeadOrBrokenProviderStream,
  isProviderViewerActive,
  normalizeTrackUrl,
  PROBE_TIMEOUT_MS,
  probeChannelTrack,
  STATUS_RANK,
  type TrackHealthInfo,
  unwrapProxyTargetUrl,
} from './channelHealthProbe.ts';
import { isPromoTrapStream } from './streamStabilityTracker.ts';
import { getDefaultProviderById } from '../config/defaultProviders.ts';
import { acquireHostTrafficSlot } from './hostTrafficController.ts';
import { getSpainGatewayPublicConfig } from './spainVpnGatewayService.ts';

export {
  type ChannelHealthStatus,
  type ChannelHealthSummary,
  type FetchLike,
  type HealthProbeChannel,
  type HealthProbeTrack,
  type HlsCodecInspection,
  inspectHlsCodecManifest,
  normalizeTrackUrl,
  probeChannelTrack,
  type TrackHealthInfo,
};

const CHANNEL_HEALTH_SNAPSHOT_REL_PATH = 'channel-health.json';
const HEALTH_HYDRATE_MAX_AGE_MS = 20 * 60 * 1000;
const MAX_TRACK_HEALTH_ENTRIES = 1000;
const MAX_NORMAL_PROBES_PER_SWEEP = 48;
const TRACK_HEALTH_STALE_PRUNE_MS = 6 * 60 * 60 * 1000;
const PERSIST_DEBOUNCE_MS = 45_000;

function hasConfiguredSpainProxy(): boolean {
  try {
    if (getSpainGatewayPublicConfig().enabled) return true;
  } catch {
    // ignore startup circular fallback
  }
  return Boolean(
    String(
      process.env.RIFFAN_SPAIN_PROXY_URL ||
        process.env.SPAIN_VPN_PROXY_URL ||
        process.env.SPAIN_PROXY_URL ||
        process.env.STREAM_EGRESS_PROXY_URL ||
        ''
    ).trim()
  );
}

const EXPECTED_ES_GEOBLOCK_HOST_RE =
  /rtvelivestream\.rtve\.es|cdn-redge\.media|atresplayer\.com|mediaset\.es|mitele\.es|3catdirectes\.cat|energytv\.es|bemad\.es|divinity\.es|cuatro\.com|telecinco\.es|rmtv\.akamaized\.net|easybroadcast\.io|xurvani\.com/i;

function isExpectedGeoBlockedHttp403(trackUrl: string, statusCode?: number): boolean {
  if (statusCode !== 403 || hasConfiguredSpainProxy()) return false;
  const unwrapped = unwrapProxyTargetUrl(trackUrl);
  return (
    EXPECTED_ES_GEOBLOCK_HOST_RE.test(unwrapped) ||
    EXPECTED_ES_GEOBLOCK_HOST_RE.test(String(trackUrl || ''))
  );
}

export class ChannelHealthMonitor {
  private readonly trackHealth = new Map<string, TrackHealthInfo>();
  private readonly listeners = new Set<() => void>();
  private readonly lastTrackAlertAt = new Map<string, number>();
  private readonly healthySinceMap = new Map<string, number>();
  private readonly channelQuarantineMap = new Map<
    string,
    { until: number; failCount: number; backoffMs: number; reason: string }
  >();
  private sweepPromise: Promise<void> | null = null;
  private schedulerTimer: ReturnType<typeof setTimeout> | null = null;
  private initialTimer: ReturnType<typeof setTimeout> | null = null;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private schedulerStopped = true;
  private normalSweepCursor = 0;
  private lastSweepAt: number | null = null;
  private lastSweepDurationMs = 0;

  onHealthChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitHealthChange(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // ignore listener failure
      }
    }
  }

  constructor() {
    this.hydrateFromDisk();
  }

  private hydrateFromDisk(): void {
    if (process.env.VITEST) return;
    try {
      const parsed = readJsonFileSync<Record<string, TrackHealthInfo> | null>(
        CHANNEL_HEALTH_SNAPSHOT_REL_PATH,
        null
      );
      if (parsed) {
        this.importTrackStatuses(parsed);
      }
    } catch {
      // ignore corrupt health snapshot
    }
    void loadDistributedKey<Record<string, TrackHealthInfo>>('channel-health:v1')
      .then((remote) => {
        if (remote && this.trackHealth.size === 0) {
          this.importTrackStatuses(remote);
        }
      })
      .catch(() => {});
  }

  importTrackStatuses(statuses: Record<string, TrackHealthInfo> | null | undefined): void {
    if (!statuses || typeof statuses !== 'object') return;
    const now = Date.now();
    for (const [key, info] of Object.entries(statuses)) {
      if (!key || !info || typeof info.status !== 'string') continue;
      if (info.checkedAt && now - info.checkedAt > HEALTH_HYDRATE_MAX_AGE_MS) continue;
      this.trackHealth.set(key, info);
    }
  }

  private pruneBoundedMaps(): void {
    const now = Date.now();
    if (this.trackHealth.size > MAX_TRACK_HEALTH_ENTRIES) {
      for (const [k, v] of this.trackHealth.entries()) {
        if (now - (v.checkedAt || 0) > TRACK_HEALTH_STALE_PRUNE_MS) {
          this.trackHealth.delete(k);
        }
        if (this.trackHealth.size <= MAX_TRACK_HEALTH_ENTRIES) break;
      }
      while (this.trackHealth.size > MAX_TRACK_HEALTH_ENTRIES) {
        const oldestKey = this.trackHealth.keys().next().value;
        if (!oldestKey) break;
        this.trackHealth.delete(oldestKey);
      }
    }
    if (this.lastTrackAlertAt.size > MAX_TRACK_HEALTH_ENTRIES) {
      for (const [k, ts] of this.lastTrackAlertAt.entries()) {
        if (now - ts > 60 * 60 * 1000) this.lastTrackAlertAt.delete(k);
      }
      while (this.lastTrackAlertAt.size > MAX_TRACK_HEALTH_ENTRIES) {
        const oldestKey = this.lastTrackAlertAt.keys().next().value;
        if (!oldestKey) break;
        this.lastTrackAlertAt.delete(oldestKey);
      }
    }
    if (this.healthySinceMap.size > MAX_TRACK_HEALTH_ENTRIES) {
      while (this.healthySinceMap.size > MAX_TRACK_HEALTH_ENTRIES) {
        const oldestKey = this.healthySinceMap.keys().next().value;
        if (!oldestKey) break;
        this.healthySinceMap.delete(oldestKey);
      }
    }
    if (this.channelQuarantineMap.size > MAX_TRACK_HEALTH_ENTRIES) {
      for (const [k, entry] of this.channelQuarantineMap.entries()) {
        if (entry.until <= now) this.channelQuarantineMap.delete(k);
      }
      while (this.channelQuarantineMap.size > MAX_TRACK_HEALTH_ENTRIES) {
        const oldestKey = this.channelQuarantineMap.keys().next().value;
        if (!oldestKey) break;
        this.channelQuarantineMap.delete(oldestKey);
      }
    }
  }

  private schedulePersist(): void {
    if (process.env.VITEST || this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.pruneBoundedMaps();
      const snapshot = this.getAllTrackStatuses();
      if (Object.keys(snapshot).length === 0) return;
      void writeJsonFileAtomic(CHANNEL_HEALTH_SNAPSHOT_REL_PATH, snapshot).catch(() => {});
      void saveDistributedKey('channel-health:v1', snapshot, 1800).catch(() => {});
    }, PERSIST_DEBOUNCE_MS);
    this.persistTimer.unref?.();
  }

  getTrackHealth(sourceUrl: string): TrackHealthInfo | undefined {
    const key = normalizeTrackUrl(sourceUrl);
    return key ? this.trackHealth.get(key) : undefined;
  }

  /** Read existing observations without probing, renewing timestamps or returning source URLs. */
  readTrackHealthSnapshot(sourceUrls: readonly string[]): Array<TrackHealthInfo | null> {
    return sourceUrls.map((url) => {
      const current = this.getTrackHealth(url);
      if (!current) return null;
      const { status, latencyMs, checkedAt, failCount, statusCode, qoeFailures, qoeRebuffers } = current;
      // Do not expose provider error details or credentials in this public response.
      return { status, latencyMs, checkedAt, failCount, statusCode, qoeFailures, qoeRebuffers };
    });
  }

  setTrackHealth(sourceUrl: string, info: TrackHealthInfo): void {
    const key = normalizeTrackUrl(sourceUrl);
    if (key) {
      this.trackHealth.set(key, info);
      if (this.trackHealth.size > MAX_TRACK_HEALTH_ENTRIES) {
        this.pruneBoundedMaps();
      }
    }
  }

  clear(): void {
    this.trackHealth.clear();
    this.lastTrackAlertAt.clear();
    this.healthySinceMap.clear();
    this.channelQuarantineMap.clear();
    this.normalSweepCursor = 0;
    this.lastSweepAt = null;
    this.lastSweepDurationMs = 0;
  }

  recordPlaybackFeedback(
    sourceUrl: string,
    feedback: { startupMs?: number; rebufferCount?: number; failed?: boolean }
  ): void {
    const key = normalizeTrackUrl(sourceUrl);
    if (!key) return;
    const prev = this.trackHealth.get(key);
    const prevRebuffers = prev?.qoeRebuffers || 0;
    const prevQoeFails = prev?.qoeFailures || 0;
    const qoeFailures = feedback.failed ? prevQoeFails + 1 : Math.max(0, prevQoeFails - 1);
    // Retire old penalties as subsequent sustained sessions succeed.
    const qoeRebuffers = Math.min(12, Math.max(0, prevRebuffers -
      (feedback.failed || feedback.rebufferCount ? 0 : 1)) + (feedback.rebufferCount || 0));
    const nextStatus: ChannelHealthStatus =
      feedback.failed && qoeFailures >= 2
        ? 'down'
        : feedback.failed || (feedback.startupMs && feedback.startupMs > DEGRADED_LATENCY_MS) || (feedback.rebufferCount || 0) >= 2
          ? 'degraded'
          : qoeFailures > 0 ? 'degraded' : 'up';

    this.trackHealth.set(key, {
      status: nextStatus,
      latencyMs: feedback.startupMs ?? prev?.latencyMs,
      failCount: feedback.failed ? (prev?.failCount || 0) + 1 : 0,
      checkedAt: Date.now(),
      statusCode: prev?.statusCode,
      qoeRebuffers,
      qoeFailures,
    });
    if (this.trackHealth.size > MAX_TRACK_HEALTH_ENTRIES) {
      this.pruneBoundedMaps();
    }
    if (feedback.failed && nextStatus === 'down') {
      const now = Date.now();
      const lastAlert = this.lastTrackAlertAt.get(key) || 0;
      if (now - lastAlert >= 300_000) {
        this.lastTrackAlertAt.set(key, now);
        emitStructuredLog({
          level: 'warn',
          component: 'stream',
          durationMs: feedback.startupMs,
          message: 'channel_playback_qoe_down',
          context: {
            url: redactSensitiveText(key),
            qoeFailures,
            qoeRebuffers,
          },
        });
      }
    }
    this.schedulePersist();
    this.emitHealthChange();
  }

  markLiveFailover(sourceUrl: string): void {
    this.recordPlaybackFeedback(sourceUrl, { failed: true });
  }

  prioritizeTracks<T extends HealthProbeTrack>(
    tracks: T[],
    opts?: { discardDownTracks?: boolean }
  ): T[] {
    if (!Array.isArray(tracks) || tracks.length === 0) return [];
    const indexed = tracks.filter(track => !isRetiredMovistarLaLigaOctopusSignal(track)).map((track, originalIndex) => {
      const unwrapped = unwrapProxyTargetUrl(track.sourceUrl);
      const rawHealthCandidate =
        this.getTrackHealth(track.sourceUrl) ??
        (unwrapped !== track.sourceUrl ? this.getTrackHealth(unwrapped) : undefined) ??
        track.health;
      const rawHealth: TrackHealthInfo | undefined = rawHealthCandidate
        ? {
            ...rawHealthCandidate,
            status:
              rawHealthCandidate.status === 'healthy'
                ? 'up'
                : (rawHealthCandidate.status as ChannelHealthStatus),
          }
        : undefined;
      const isCoolingDvb =
        unwrapped.includes('90.163.85.113:8093') && isDvbUpstreamCoolingDown(unwrapped);
      const isTrap = isPromoTrapStream(track.sourceUrl) || isPromoTrapStream(unwrapped);
      const health: TrackHealthInfo | undefined = isTrap
        ? {
            status: 'down',
            statusCode: 410,
            failureReason: 'promo_trap_1001',
            latencyMs: rawHealth?.latencyMs ?? 0,
            failCount: (rawHealth?.failCount || 0) + 1,
            checkedAt: Date.now(),
          }
        : isCoolingDvb
        ? {
            status: 'down',
            statusCode: 502,
            latencyMs: rawHealth?.latencyMs ?? 0,
            failCount: (rawHealth?.failCount || 0) + 1,
            checkedAt: Date.now(),
          }
        : rawHealth;
      const src = String(track.sourceUrl || '');
      const q = String(track.quality || '').toLowerCase();
      const resolver = String(track.resolverType || '').toLowerCase();
      const cleanLabelForUhd = String(track.label || '')
        .replace(/\b(?:vod\s*4k|dana\s*4k(?:\s*pro)?|shark\s*pro|octopus\s*tv|ultra\s*vip|24tv|sult[\s-]*vo)\b/gi, ' ')
        .toLowerCase();
      const isUhdHevc =
        /90\.163\.85\.113:8093\/stream\/6[4568]\//i.test(unwrapped) ||
        /\b(?:hevc|h\.?265|x265|4k|uhd)\b/i.test(`${q} ${cleanLabelForUhd}`) ||
        /\/live\/ultra-vip\/(?:738727|738728|720483)\b/i.test(unwrapped);
      const isResidentialDvb = unwrapped.includes('90.163.85.113:8093');
      const isProvidersLive = src.startsWith('/api/providers/live/');
      const isBelix = src.startsWith('/api/belix/stream/');
      const isFutbolVivo = src.startsWith('/api/futbolvivo/live/');
      const isWebEmbed =
        (resolver === 'web_embed' || resolver === 'sports_channel') &&
        !/\.m3u8(\?|$)/i.test(unwrapped) &&
        !isProvidersLive &&
        !isBelix &&
        !isFutbolVivo;
      const isGeoBlockedDirectCdn =
        !hasConfiguredSpainProxy() &&
        /rtvelivestream\.rtve\.es|cdn-redge\.media|atresplayer\.com|mediaset\.es|mitele\.es|3catdirectes\.cat|energytv\.es|bemad\.es|divinity\.es|rmtv\.akamaized\.net/i.test(
          unwrapped
        );
      const isHttpsCdn =
        /^https:\/\//i.test(unwrapped) &&
        !isResidentialDvb &&
        !isWebEmbed &&
        !isGeoBlockedDirectCdn;
      const qualityTier = isUhdHevc
        ? 4
        : /576p|480p|360p/.test(q) || /azotosolutions\.com/i.test(src)
        ? 3
        : /720p/.test(q)
        ? 2
        : 0;
      const transportPenalty = /interactvty\.pro/i.test(src)
        ? 1500
        : isGeoBlockedDirectCdn
        ? 1800
        : isWebEmbed
        ? 2500
        : 0;
      const penaltyMs = (health?.qoeFailures || 0) * 1500 + (health?.qoeRebuffers || 0) * 350 + transportPenalty;
      const effectiveLatency = Math.max(
        1,
        (health?.latencyMs ?? (health?.status === 'unknown' ? 1200 : 800)) + penaltyMs
      );
      const status = health?.status ?? ('unknown' as ChannelHealthStatus);
      const isNativePrimary = isFutbolVivo || isResidentialDvb;
      const effectiveStatusRank =
        status === 'unknown' && isNativePrimary ? STATUS_RANK.up : STATUS_RANK[status];
      const isSlowHealthyTrack = status === 'up' && effectiveLatency > 2000;
      return {
        track: health ? { ...track, health } : { ...track },
        originalIndex,
        isUhdHevc,
        isResidentialDvb,
        isHttpsCdn,
        isGeoBlockedDirectCdn,
        isWebEmbed,
        isBelix,
        isFutbolVivo,
        isProvidersLive,
        status,
        effectiveStatusRank,
        isSlowHealthyTrack,
        qualityTier,
        latencyBucket: Math.floor(effectiveLatency / 750),
      };
    });

    const filtered = opts?.discardDownTracks
      ? indexed.filter((entry) => entry.status !== 'down')
      : indexed;

    filtered.sort((a, b) => {
      if (a.status !== 'down' && b.status !== 'down' && a.isUhdHevc !== b.isUhdHevc) {
        return a.isUhdHevc ? 1 : -1;
      }
      if (a.status !== 'down' && b.status !== 'down' && a.isWebEmbed !== b.isWebEmbed) {
        return a.isWebEmbed ? 1 : -1;
      }
      if (
        a.status !== 'down' &&
        b.status !== 'down' &&
        a.isGeoBlockedDirectCdn !== b.isGeoBlockedDirectCdn
      ) {
        return a.isGeoBlockedDirectCdn ? 1 : -1;
      }
      const rankDiff = a.effectiveStatusRank - b.effectiveStatusRank;
      if (rankDiff !== 0) return rankDiff;
      if (
        a.effectiveStatusRank === 0 &&
        b.effectiveStatusRank === 0 &&
        a.isSlowHealthyTrack !== b.isSlowHealthyTrack
      ) {
        return a.isSlowHealthyTrack ? 1 : -1;
      }
      if (a.isBelix && b.isBelix && a.effectiveStatusRank === b.effectiveStatusRank) {
        return a.originalIndex - b.originalIndex;
      }
      if (a.isFutbolVivo && b.isFutbolVivo && a.effectiveStatusRank === b.effectiveStatusRank) {
        return a.originalIndex - b.originalIndex;
      }
      if (a.effectiveStatusRank === 0 && b.effectiveStatusRank === 0) {
        if (a.isHttpsCdn !== b.isHttpsCdn) {
          return a.isHttpsCdn ? -1 : 1;
        }
        if (a.isProvidersLive !== b.isProvidersLive) {
          return a.isProvidersLive ? 1 : -1;
        }
        if (a.isBelix !== b.isBelix) {
          return a.isBelix ? -1 : 1;
        }
        if (a.isFutbolVivo !== b.isFutbolVivo) {
          return a.isFutbolVivo ? -1 : 1;
        }
        if (a.isResidentialDvb !== b.isResidentialDvb) {
          return a.isResidentialDvb ? -1 : 1;
        }
      }
      if (a.status !== 'unknown') {
        if (a.qualityTier !== b.qualityTier) return a.qualityTier - b.qualityTier;
        if (a.latencyBucket !== b.latencyBucket) return a.latencyBucket - b.latencyBucket;
      }
      return a.originalIndex - b.originalIndex;
    });

    return filtered.map((entry) => entry.track);
  }

  prioritizeChannels<C extends HealthProbeChannel>(channels: C[]): C[] {
    if (!Array.isArray(channels)) return [];
    return channels.map((ch) => {
      const sortedTracks = this.prioritizeTracks((ch.channels || []).filter(track => !isRetiredMovistarLaLigaOctopusSignal(track, String((ch as {id?: string}).id || ''))));
      let bestStatus: ChannelHealthStatus = 'unknown';
      let upCount = 0;
      let bestLatencyMs: number | undefined;

      for (const tr of sortedTracks) {
        const rawSt = tr.health?.status ?? 'unknown';
        const st: ChannelHealthStatus = rawSt === 'healthy' ? 'up' : rawSt;
        if (st === 'up') upCount += 1;
        if (STATUS_RANK[st] < STATUS_RANK[bestStatus]) {
          bestStatus = st;
        }
        if (
          typeof tr.health?.latencyMs === 'number' &&
          (st === 'up' || st === 'degraded') &&
          (bestLatencyMs === undefined || tr.health.latencyMs < bestLatencyMs)
        ) {
          bestLatencyMs = tr.health.latencyMs;
        }
      }

      return {
        ...ch,
        channels: sortedTracks,
        healthSummary: {
          bestStatus,
          upCount,
          totalCount: sortedTracks.length,
          ...(bestLatencyMs !== undefined ? { bestLatencyMs } : {}),
        },
      };
    });
  }

  async runSweep(
    channels: HealthProbeChannel[],
    options?: {
      force?: boolean;
      concurrency?: number;
      staleMs?: number;
      timeoutMs?: number;
      fetchImpl?: FetchLike;
    }
  ): Promise<void> {
    if (this.sweepPromise) {
      return this.sweepPromise;
    }

    const execute = async () => {
      const startedAt = Date.now();
      const staleMs = options?.staleMs ?? DEFAULT_STALE_MS;
      const isLiveProductionSweep = !options?.fetchImpl;
      const maxSweepConcurrency = isLiveProductionSweep ? 6 : 16;
      const concurrency = Math.max(1, Math.min(maxSweepConcurrency, options?.concurrency ?? 4));

      const uniqueTracks = new Map<string, HealthProbeTrack>();
      const sweepCheckNow = Date.now();
      for (const ch of channels) {
        for (const tr of ch.channels || []) {
          const key = normalizeTrackUrl(tr.sourceUrl);
          if (!key || uniqueTracks.has(key)) continue;
          if (!options?.force && !options?.fetchImpl) {
            const qEntry = this.channelQuarantineMap.get(key);
            if (qEntry && qEntry.until > sweepCheckNow) {
              continue;
            }
            const existing = this.trackHealth.get(key);
            if (existing?.checkedAt && sweepCheckNow - existing.checkedAt < staleMs) {
              continue;
            }
          }
          uniqueTracks.set(key, tr);
        }
      }

      const resolveProviderMirrorGroup = (provId: string): string => {
        if (provId === 'shark-pro' || provId === 'octopus-tv') return 'mirror:shark-octopus';
        if (provId === 'vod-4k' || provId === 'sult-vo') return 'mirror:vod-sult';
        return `prov:${provId}`;
      };

      const normalQueue: Array<[string, HealthProbeTrack]> = [];
      const dvbQueue: Array<[string, HealthProbeTrack]> = [];
      const futbolVivoQueue: Array<[string, HealthProbeTrack]> = [];
      const providerQueues = new Map<string, Array<[string, HealthProbeTrack]>>();
      for (const entry of uniqueTracks.entries()) {
        const provMatch = entry[0].match(/^\/api\/providers\/(?:stream|live)\/([^/]+)\/(?:live\/)?([^.?/]+)/i);
        if (provMatch) {
          const provId = decodeURIComponent(provMatch[1]).toLowerCase();
          const streamId = decodeURIComponent(provMatch[2]).trim();
          if (!options?.fetchImpl) {
            const provCfg = getDefaultProviderById(provId);
            if (!provCfg || provCfg.enabled === false) {
              this.trackHealth.set(entry[0], {
                status: 'down',
                statusCode: 503,
                failureReason: 'unregistered_provider',
                latencyMs: 0,
                failCount: 12,
                checkedAt: sweepCheckNow,
              });
              continue;
            }
            if (process.env.ENABLE_XTREAM_BACKGROUND_PROBE !== '1') {
              continue;
            }
          }
          if (!options?.fetchImpl && isKnownDeadOrBrokenProviderStream(provId, streamId)) {
            const existing = this.trackHealth.get(entry[0]);
            const deadInfo: TrackHealthInfo = {
              status: 'down',
              statusCode: 404,
              failureReason: 'provider_stream_offline',
              latencyMs: 0,
              failCount: Math.max(12, (existing?.failCount || 0) + 1),
              checkedAt: sweepCheckNow,
            };
            this.trackHealth.set(entry[0], deadInfo);
            this.channelQuarantineMap.set(entry[0], {
              until: sweepCheckNow + 120 * 60_000,
              failCount: deadInfo.failCount || 12,
              backoffMs: 120 * 60_000,
              reason: 'provider_stream_offline',
            });
            continue;
          }
          if (!options?.fetchImpl && isProviderViewerActive(provId)) {
            // A deferred probe is not a new observation. Preserve the last actual check.
            continue;
          }
          const groupKey = resolveProviderMirrorGroup(provId);
          let q = providerQueues.get(groupKey);
          if (!q) {
            q = [];
            providerQueues.set(groupKey, q);
          }
          // Cap mirror-group probes per sweep so shared-panel Xtream portals stay fast without exhausting max_connections
          if (q.length < 4 || Boolean(options?.fetchImpl)) {
            q.push(entry);
          }
        } else if (entry[0].startsWith('/api/belix/stream/')) {
          if (!options?.fetchImpl && isProviderViewerActive('belix')) {
            // Preserve the original check timestamp when playback takes priority.
            continue;
          }
          let q = providerQueues.get('belix');
          if (!q) {
            q = [];
            providerQueues.set('belix', q);
          }
          // Probe Belix sequentially and cap per sweep to respect Xtream max_connections
          if (q.length < 4 || Boolean(options?.fetchImpl)) {
            q.push(entry);
          }
        } else if (entry[0].startsWith('/api/futbolvivo/live/')) {
          if (futbolVivoQueue.length < 6 || Boolean(options?.fetchImpl)) {
            futbolVivoQueue.push(entry);
          }
        } else if (entry[0].includes('90.163.85.113:8093')) {
          if (process.env.DISABLE_DVB_PROBE !== '1' || Boolean(options?.fetchImpl)) {
            dvbQueue.push(entry);
          }
        } else {
          normalQueue.push(entry);
        }
      }

      // Rotate and cap normalQueue per live production sweep to prevent synchronized probe bursts across CDNs
      let activeNormalQueue = normalQueue;
      if (isLiveProductionSweep && normalQueue.length > MAX_NORMAL_PROBES_PER_SWEEP) {
        const startOffset = this.normalSweepCursor % normalQueue.length;
        activeNormalQueue = [];
        for (let i = 0; i < MAX_NORMAL_PROBES_PER_SWEEP; i += 1) {
          activeNormalQueue.push(normalQueue[(startOffset + i) % normalQueue.length]);
        }
        this.normalSweepCursor = (startOffset + MAX_NORMAL_PROBES_PER_SWEEP) % normalQueue.length;
      }

      const recordProbeOutcome = (key: string, previous: TrackHealthInfo | undefined, rawResult: TrackHealthInfo) => {
        const isFirstTransientTimeoutOnHealthy =
          !options?.fetchImpl &&
          rawResult.status === 'down' &&
          (rawResult.failCount || 1) === 1 &&
          ((previous?.status === 'up' &&
            !rawResult.statusCode &&
            (rawResult.failureReason === 'timeout' ||
              rawResult.failureReason === 'probe_wall_timeout' ||
              rawResult.failureReason === 'seg_timeout')) ||
            ((previous?.status === 'up' || previous?.status === 'degraded') &&
              rawResult.failureReason === 'belix_manifest_unavailable'));
        const result: TrackHealthInfo = isFirstTransientTimeoutOnHealthy
          ? {
              ...rawResult,
              status: 'degraded',
            }
          : rawResult;
        this.trackHealth.set(key, result);
        const now = Date.now();
        if (result.status === 'up' || result.status === 'degraded') {
          if (this.channelQuarantineMap.has(key)) {
            this.channelQuarantineMap.delete(key);
            emitStructuredLog({
              level: 'info',
              component: 'stream',
              durationMs: result.latencyMs,
              message: 'channel_quarantine_released',
              context: {
                url: redactSensitiveText(key),
                status: result.status,
              },
            });
          }
        }
        if (result.status === 'up' && !this.healthySinceMap.has(key)) {
          this.healthySinceMap.set(key, previous?.checkedAt ?? now);
        } else if (
          previous &&
          (previous.status === 'up' || previous.status === 'degraded') &&
          result.status === 'down'
        ) {
          const healthyDurationMs = Math.max(0, now - (this.healthySinceMap.get(key) ?? previous.checkedAt ?? now));
          this.healthySinceMap.delete(key);
          const lastAlert = this.lastTrackAlertAt.get(key) || 0;
          if (now - lastAlert >= 60_000) {
            this.lastTrackAlertAt.set(key, now);
            const expectedGeo403 = isExpectedGeoBlockedHttp403(key, result.statusCode);
            const dropContext = {
              url: redactSensitiveText(key),
              previousStatus: previous.status,
              healthyDurationMs,
              stableDurationMs: healthyDurationMs,
              statusCode: result.statusCode,
              reason: expectedGeo403 ? 'geo_403_expected' : result.failureReason || 'probe_failed',
              failCount: result.failCount || 1,
            };
            if (expectedGeo403) {
              logger.debug({ component: 'stream', durationMs: healthyDurationMs, ...dropContext }, 'channel_healthy_to_down');
            } else {
              emitStructuredLog({
                level: 'error',
                component: 'stream',
                durationMs: healthyDurationMs,
                message: 'channel_healthy_to_down',
                context: dropContext,
              });
            }
          }
        } else if (result.status === 'down') {
          this.healthySinceMap.delete(key);
        }

        const failCount = result.failCount || 0;
        const reason = result.failureReason || (result.statusCode ? `http_${result.statusCode}` : 'probe_failed');
        const isCircuitCooldown = result.failureReason === 'circuit_cooldown';
        const shouldQuarantine =
          !isCircuitCooldown &&
          result.status === 'down' &&
          failCount >= 2 &&
          (result.statusCode === 400 ||
            result.statusCode === 403 ||
            result.statusCode === 404 ||
            result.statusCode === 410 ||
            result.statusCode === 424 ||
            result.statusCode === 429 ||
            result.statusCode === 502 ||
            result.statusCode === 503 ||
            result.statusCode === 504 ||
            result.statusCode === 512 ||
            /timeout|bytes_zero|connection_refused|high_latency|promo_trap|unavailable|unreachable/i.test(reason));
        if (shouldQuarantine) {
          const expectedGeo403 = isExpectedGeoBlockedHttp403(key, result.statusCode);
          const isPermanentReject =
            result.statusCode === 400 ||
            result.statusCode === 403 ||
            result.statusCode === 404 ||
            result.statusCode === 410;
          const baseBackoffMs =
            failCount >= 12 && isPermanentReject
              ? 120 * 60_000
              : failCount >= 6
                ? Math.min(60 * 60_000, 15 * 60_000 * Math.pow(2, Math.min(2, failCount - 6)))
                : Math.min(15 * 60_000, 60_000 * Math.pow(2, Math.min(4, Math.max(0, failCount - 2))));
          const backoffMs = expectedGeo403 ? Math.max(baseBackoffMs, 60 * 60_000) : baseBackoffMs;
          const existingQ = this.channelQuarantineMap.get(key);
          this.channelQuarantineMap.set(key, {
            until: now + backoffMs,
            failCount,
            backoffMs,
            reason: expectedGeo403 ? 'geo_403_expected' : reason,
          });
          if (!existingQ || existingQ.until <= now) {
            const quarantineContext = {
              url: redactSensitiveText(key),
              failCount,
              backoffMs,
              statusCode: result.statusCode,
              reason: expectedGeo403 ? 'geo_403_expected' : reason,
            };
            if (expectedGeo403) {
              logger.debug({ component: 'stream', durationMs: result.latencyMs, ...quarantineContext }, 'channel_quarantine_activated');
            } else {
              emitStructuredLog({
                level: 'info',
                component: 'stream',
                durationMs: result.latencyMs,
                message: 'channel_quarantine_activated',
                context: quarantineContext,
              });
            }
          }
        }
      };

      const runBoundedTrackProbe = async (
        track: HealthProbeTrack,
        previous: TrackHealthInfo | undefined,
        probeTimeoutMs: number
      ): Promise<TrackHealthInfo> => {
        const wallDeadlineMs = Math.min(4_800, probeTimeoutMs + 1_600);
        const slotController = new AbortController();
        let wallTimer: ReturnType<typeof setTimeout> | null = null;
        const executeProbe = async (): Promise<TrackHealthInfo> => {
          if (options?.fetchImpl) {
            return probeChannelTrack(track, {
              timeoutMs: probeTimeoutMs,
              fetchImpl: options.fetchImpl,
              previous,
              signal: slotController.signal,
            });
          }
          try {
            const release = await acquireHostTrafficSlot(track.sourceUrl, {
              priority: 'background',
              jitterMs: 80,
              signal: slotController.signal,
            });
            try {
              return await probeChannelTrack(track, {
                timeoutMs: probeTimeoutMs,
                previous,
                signal: slotController.signal,
              });
            } finally {
              release();
            }
          } catch {
            return {
              status: 'down',
              latencyMs: wallDeadlineMs,
              failureReason: 'probe_wall_timeout',
              failCount: (previous?.failCount || 0) + 1,
              checkedAt: Date.now(),
            };
          }
        };
        try {
          return await Promise.race([
            executeProbe(),
            new Promise<TrackHealthInfo>((resolve) => {
              wallTimer = setTimeout(() => {
                slotController.abort();
                resolve({
                  status: 'down',
                  latencyMs: wallDeadlineMs,
                  failureReason: 'probe_wall_timeout',
                  failCount: (previous?.failCount || 0) + 1,
                  checkedAt: Date.now(),
                });
              }, wallDeadlineMs);
              wallTimer.unref?.();
            }),
          ]);
        } finally {
          if (wallTimer) clearTimeout(wallTimer);
          if (!slotController.signal.aborted) {
            slotController.abort();
          }
        }
      };

      const sweepWallDeadline = isLiveProductionSweep ? startedAt + 18_000 : Number.POSITIVE_INFINITY;
      const hostFailuresInSweep = new Map<string, number>();
      const MAX_HOST_FAILS_PER_SWEEP = 2;

      const shouldYieldSweep = (): boolean => {
        if (!isLiveProductionSweep) return false;
        if (Date.now() >= sweepWallDeadline) return true;
        if (getActiveDvbSessionCount() > 0 && Date.now() - startedAt > 2_500) return true;
        return false;
      };

      const isTransientHostDownReason = (res: TrackHealthInfo): boolean => {
        if (res.status !== 'down') return false;
        if (res.statusCode === 502 || res.statusCode === 503 || res.statusCode === 504 || res.statusCode === 512) {
          return true;
        }
        return /timeout|unreachable|unavailable|network|reset|refused|wall_timeout/i.test(
          res.failureReason || ''
        );
      };

      const inFlightByHost = new Map<string, number>();
      const MAX_CONCURRENT_PER_HOST = 2;
      const unprobed = new Set<number>(activeNormalQueue.map((_, idx) => idx));

      const extractHost = (u: string): string => {
        try {
          if (u.startsWith('http://') || u.startsWith('https://')) {
            return new URL(u).hostname.toLowerCase();
          }
        } catch {
          // ignore
        }
        return 'other';
      };

      const worker = async () => {
        while (unprobed.size > 0) {
          if (shouldYieldSweep()) break;
          let selectedIdx: number | null = null;
          let selectedHost = '';
          for (const idx of unprobed) {
            const [key] = activeNormalQueue[idx];
            const host = extractHost(key);
            if (isLiveProductionSweep && (hostFailuresInSweep.get(host) || 0) >= MAX_HOST_FAILS_PER_SWEEP) {
              unprobed.delete(idx);
              continue;
            }
            const inFlight = inFlightByHost.get(host) || 0;
            if (inFlight < MAX_CONCURRENT_PER_HOST) {
              selectedIdx = idx;
              selectedHost = host;
              break;
            }
          }

          if (selectedIdx === null) {
            if (unprobed.size === 0) break;
            await new Promise((r) => setTimeout(r, 60));
            continue;
          }

          unprobed.delete(selectedIdx);
          inFlightByHost.set(selectedHost, (inFlightByHost.get(selectedHost) || 0) + 1);

          try {
            const [key, track] = activeNormalQueue[selectedIdx];
            const previous = this.trackHealth.get(key);
            const result = await runBoundedTrackProbe(
              track,
              previous,
              options?.timeoutMs ?? PROBE_TIMEOUT_MS
            );
            recordProbeOutcome(key, previous, result);
            if (selectedHost !== 'other') {
              if (isTransientHostDownReason(result)) {
                hostFailuresInSweep.set(selectedHost, (hostFailuresInSweep.get(selectedHost) || 0) + 1);
              } else if (result.status === 'up') {
                hostFailuresInSweep.set(selectedHost, 0);
              }
            }
          } finally {
            const current = inFlightByHost.get(selectedHost) || 1;
            if (current <= 1) {
              inFlightByHost.delete(selectedHost);
            } else {
              inFlightByHost.set(selectedHost, current - 1);
            }
          }
          if (isLiveProductionSweep && unprobed.size > 0 && !shouldYieldSweep()) {
            const jitterMs = 120 + Math.floor(Math.random() * 230);
            await new Promise((r) => setTimeout(r, jitterMs));
          }
        }
      };

      let fvCursor = 0;
      const futbolVivoWorker = async () => {
        while (fvCursor < futbolVivoQueue.length) {
          if (shouldYieldSweep()) break;
          const currentIndex = fvCursor++;
          const [key, track] = futbolVivoQueue[currentIndex];
          const previous = this.trackHealth.get(key);
          const result = await runBoundedTrackProbe(
            track,
            previous,
            options?.timeoutMs ?? 3_600
          );
          recordProbeOutcome(key, previous, result);
        }
      };

      const dvbWorker = async () => {
        let consecutiveDvbFails = 0;
        for (const [key, track] of dvbQueue) {
          if (shouldYieldSweep()) break;
          if (isLiveProductionSweep && consecutiveDvbFails >= MAX_HOST_FAILS_PER_SWEEP) {
            break;
          }
          const previous = this.trackHealth.get(key);
          const result = await runBoundedTrackProbe(
            track,
            previous,
            options?.timeoutMs ?? 4_200
          );
          recordProbeOutcome(key, previous, result);
          if (isTransientHostDownReason(result)) {
            consecutiveDvbFails += 1;
          } else if (result.status === 'up') {
            consecutiveDvbFails = 0;
          }
        }
      };

      const providerWorker = async (queue: Array<[string, HealthProbeTrack]>) => {
        let consecutiveProviderFails = 0;
        for (let i = 0; i < queue.length; i++) {
          if (shouldYieldSweep()) break;
          if (isLiveProductionSweep && consecutiveProviderFails >= MAX_HOST_FAILS_PER_SWEEP) {
            break;
          }
          const [key, track] = queue[i];
          const previous = this.trackHealth.get(key);
          const result = await runBoundedTrackProbe(
            track,
            previous,
            options?.timeoutMs ?? 3_800
          );
          recordProbeOutcome(key, previous, result);
          if (isTransientHostDownReason(result)) {
            consecutiveProviderFails += 1;
          } else if (result.status === 'up') {
            consecutiveProviderFails = 0;
          }
          if (!options?.fetchImpl && i + 1 < queue.length) {
            await new Promise((r) => setTimeout(r, 90));
          }
        }
      };

      const tasks: Promise<void>[] = [];
      const workerCount = Math.min(concurrency, normalQueue.length);
      for (let i = 0; i < workerCount; i++) {
        tasks.push(worker());
      }
      const fvWorkerCount = Math.min(2, futbolVivoQueue.length);
      for (let i = 0; i < fvWorkerCount; i++) {
        tasks.push(futbolVivoWorker());
      }
      if (dvbQueue.length > 0) {
        tasks.push(dvbWorker());
      }
      for (const queue of providerQueues.values()) {
        if (queue.length > 0) {
          tasks.push(providerWorker(queue));
        }
      }
      if (tasks.length > 0) {
        await Promise.all(tasks);
      }

      let totalProviderProbed = futbolVivoQueue.length;
      for (const queue of providerQueues.values()) {
        totalProviderProbed += queue.length;
      }

      const probedCount = normalQueue.length + dvbQueue.length + totalProviderProbed;
      this.lastSweepAt = Date.now();
      this.lastSweepDurationMs = this.lastSweepAt - startedAt;
      this.schedulePersist();
      this.emitHealthChange();

      const summary = this.getSummary();
      const failureBreakdown: Record<string, number> = {};
      const problemAlerts: Array<{ url: string; info: TrackHealthInfo }> = [];
      const nowTs = Date.now();
      for (const [urlKey, info] of this.trackHealth.entries()) {
        const expectedGeo403 = isExpectedGeoBlockedHttp403(urlKey, info.statusCode);
        const isSlowOrAudio =
          info.status === 'degraded' && ((info.latencyMs ?? 0) >= 3500 || Boolean(info.audioOnly));
        if (info.status === 'down' || info.status === 'degraded') {
          const reasonKey = expectedGeo403
            ? 'geo_403_expected'
            : info.failureReason ||
              (info.statusCode ? `http_${info.statusCode}` : info.status === 'degraded' ? 'high_latency' : 'unknown');
          failureBreakdown[reasonKey] = (failureBreakdown[reasonKey] || 0) + 1;
        }
        if (
          !expectedGeo403 &&
          (info.status === 'down' || isSlowOrAudio) &&
          info.failureReason !== 'circuit_cooldown' &&
          info.failureReason !== 'provider_stream_offline' &&
          info.checkedAt &&
          nowTs - info.checkedAt < 60_000
        ) {
          const lastAlert = this.lastTrackAlertAt.get(urlKey) || 0;
          const isChronicDead = (info.failCount || 0) >= 10;
          const minAlertIntervalMs = isChronicDead ? 60 * 60_000 : 300_000;
          if (nowTs - lastAlert >= minAlertIntervalMs) {
            problemAlerts.push({ url: urlKey, info });
          }
        }
      }

      problemAlerts
        .sort((a, b) => (a.info.failCount || 0) - (b.info.failCount || 0))
        .slice(0, 8)
        .forEach(({ url, info }) => {
          this.lastTrackAlertAt.set(url, nowTs);
          emitStructuredLog({
            level: 'info',
            component: 'stream',
            durationMs: info.latencyMs,
            message: info.status === 'down' ? 'channel_track_down' : 'channel_track_degraded_latency',
            context: {
              url: redactSensitiveText(url),
              status: info.status,
              statusCode: info.statusCode,
              reason: info.failureReason || (info.audioOnly ? 'audio_only' : 'high_latency'),
              failCount: info.failCount || 0,
            },
          });
        });

      observability.recordLatency('stream', this.lastSweepDurationMs);
      if (probedCount > 0) {
        const isTotalOutage = summary.counts.up === 0 && probedCount > 0;
        emitStructuredLog({
          level: isTotalOutage ? 'warn' : 'info',
          component: 'stream',
          durationMs: this.lastSweepDurationMs,
          message: isTotalOutage ? 'channel_health_sweep_total_outage' : 'channel_health_sweep_complete',
          context: {
            probed: probedCount,
            up: summary.counts.up,
            degraded: summary.counts.degraded,
            down: summary.counts.down,
            failureBreakdown,
          },
        });
      }
      this.pruneBoundedMaps();
    };

    this.sweepPromise = execute().finally(() => {
      this.sweepPromise = null;
    });
    return this.sweepPromise;
  }

  getSummary() {
    const counts: Record<ChannelHealthStatus, number> = {
      up: 0,
      degraded: 0,
      down: 0,
      unknown: 0,
    };
    for (const info of this.trackHealth.values()) {
      counts[info.status] = (counts[info.status] || 0) + 1;
    }
    return {
      isSweeping: Boolean(this.sweepPromise),
      lastSweepAt: this.lastSweepAt,
      lastSweepDurationMs: this.lastSweepDurationMs,
      totalTracked: this.trackHealth.size,
      counts,
    };
  }

  getActiveQuarantines(): Array<{ url: string; until: number; failCount: number; backoffMs: number; reason: string }> {
    const now = Date.now();
    const active: Array<{ url: string; until: number; failCount: number; backoffMs: number; reason: string }> = [];
    for (const [url, entry] of this.channelQuarantineMap.entries()) {
      if (entry.until > now) {
        active.push({ url: redactSensitiveText(url), ...entry });
      }
    }
    return active;
  }

  getAllTrackStatuses(): Record<string, TrackHealthInfo> {
    const out: Record<string, TrackHealthInfo> = {};
    for (const [k, v] of this.trackHealth.entries()) {
      out[k] = v;
    }
    return out;
  }

  startScheduler(
    getChannels: () => HealthProbeChannel[] | Promise<HealthProbeChannel[]>,
    intervalMs = 5 * 60 * 1000,
    initialDelayMs = 8_000
  ): void {
    this.stopScheduler();
    this.schedulerStopped = false;

    const nextJitteredDelay = (): number => {
      const jitterRange = Math.round(intervalMs * 0.15);
      const offset = Math.round((Math.random() * 2 - 1) * jitterRange);
      return Math.max(30_000, intervalMs + offset);
    };

    const runAndScheduleNext = async (): Promise<void> => {
      if (this.schedulerStopped) return;
      try {
        const list = await getChannels();
        if (Array.isArray(list) && list.length > 0) {
          await this.runSweep(list);
        }
      } catch (err) {
        logger.warn({ err }, 'channel_health_sweep_failed');
      } finally {
        if (!this.schedulerStopped) {
          this.schedulerTimer = setTimeout(() => {
            this.schedulerTimer = null;
            void runAndScheduleNext();
          }, nextJitteredDelay());
          this.schedulerTimer.unref?.();
        }
      }
    };

    this.initialTimer = setTimeout(() => {
      this.initialTimer = null;
      void runAndScheduleNext();
    }, initialDelayMs);
    this.initialTimer.unref?.();
  }

  async prewarmFlagshipSignals(
    channels: HealthProbeChannel[],
    limit = 36,
    options?: { fetchImpl?: FetchLike; force?: boolean }
  ): Promise<void> {
    if (!Array.isArray(channels) || channels.length === 0) return;
    const skipPaidProviders =
      !options?.fetchImpl && process.env.ENABLE_XTREAM_BACKGROUND_PROBE !== '1';
    const subset = channels.slice(0, Math.max(1, limit)).map((ch) => ({
      ...ch,
      channels: (ch.channels || []).filter((tr) => {
        const u = String(tr.sourceUrl || '');
        if (u.includes('90.163.85.113:8093')) return false;
        if (skipPaidProviders && u.startsWith('/api/providers/')) return false;
        return true;
      }),
    }));
    await this.runSweep(subset, {
      concurrency: 4,
      timeoutMs: 3_000,
      force: options?.force,
      fetchImpl: options?.fetchImpl,
    });
  }

  stopScheduler(): void {
    this.schedulerStopped = true;
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }
    if (this.schedulerTimer) {
      clearTimeout(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
  }
}

export const channelHealthMonitor = new ChannelHealthMonitor();
