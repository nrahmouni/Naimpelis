import { emitStructuredLog, logger } from '../utils/logger.ts';
import { observability, redactSensitiveText } from './observabilityService.ts';
import { loadDistributedKey, saveDistributedKey } from './distributedStore.ts';
import { readJsonFileSync, writeJsonFileAtomic } from './localDataStore.ts';
import {
  getActiveDvbSessionCount,
  isDvbUpstreamCoolingDown,
} from '../routes/proxies/dvbTranscoder.ts';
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
import { isAnyBelixConnected } from './belix/belixXtreamClient.ts';
import { acquireHostTrafficSlot } from './hostTrafficController.ts';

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

export function isObsoleteHealthTrackKey(key: string): boolean {
  const lower = String(key || '').toLowerCase();
  return (
    lower.includes('ultra-vip') ||
    lower.includes('sult-vo') ||
    lower.includes('38.75.136.137') ||
    lower.includes('63.141.230.178') ||
    lower.includes('212.5.144.156') ||
    lower.includes('45.134.141.161') ||
    lower.includes('45.184.109.10') ||
    lower.includes('177.10.184.193') ||
    lower.includes('stream.ads.ottera.tv') ||
    lower.includes('bein-xtra-bein.amagi.tv') ||
    lower.includes('a3live-lh.akamaihd.net') ||
    lower.includes('livehlsdai-i.akamaihd.net') ||
    lower.includes('mdslivehls-i.akamaihd.net')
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
  private schedulerTimer: ReturnType<typeof setInterval> | null = null;
  private initialTimer: ReturnType<typeof setTimeout> | null = null;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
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
      if (isObsoleteHealthTrackKey(key)) continue;
      if (info.checkedAt && now - info.checkedAt > HEALTH_HYDRATE_MAX_AGE_MS) continue;
      this.trackHealth.set(key, info);
    }
  }

  private schedulePersist(): void {
    if (process.env.VITEST || this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      const snapshot = this.getAllTrackStatuses();
      if (Object.keys(snapshot).length === 0) return;
      void writeJsonFileAtomic(CHANNEL_HEALTH_SNAPSHOT_REL_PATH, snapshot).catch(() => {});
      void saveDistributedKey('channel-health:v1', snapshot, 1800).catch(() => {});
    }, 20_000);
    this.persistTimer.unref?.();
  }

  getTrackHealth(sourceUrl: string): TrackHealthInfo | undefined {
    const key = normalizeTrackUrl(sourceUrl);
    return key ? this.trackHealth.get(key) : undefined;
  }

  setTrackHealth(sourceUrl: string, info: TrackHealthInfo): void {
    const key = normalizeTrackUrl(sourceUrl);
    if (key) {
      this.trackHealth.set(key, info);
    }
  }

  clear(): void {
    this.trackHealth.clear();
    this.lastTrackAlertAt.clear();
    this.healthySinceMap.clear();
    this.channelQuarantineMap.clear();
    this.lastSweepAt = null;
    this.lastSweepDurationMs = 0;
  }

  recordPlaybackFeedback(
    sourceUrl: string,
    feedback: {
      startupMs?: number;
      rebufferCount?: number;
      failed?: boolean;
      reason?: string;
      statusCode?: number;
    }
  ): void {
    const key = normalizeTrackUrl(sourceUrl);
    if (!key) return;
    const prev = this.trackHealth.get(key);
    const prevRebuffers = prev?.qoeRebuffers || 0;
    const prevQoeFails = prev?.qoeFailures || 0;
    const qoeFailures = feedback.failed ? prevQoeFails + 1 : Math.max(0, prevQoeFails - 1);
    const qoeRebuffers = prevRebuffers + (feedback.rebufferCount || 0);
    const nextStatus: ChannelHealthStatus =
      feedback.failed && qoeFailures >= 3
        ? 'down'
        : feedback.failed ||
            (feedback.startupMs && feedback.startupMs > DEGRADED_LATENCY_MS) ||
            (feedback.rebufferCount || 0) >= 2
          ? 'degraded'
          : prev?.status || 'up';

    this.trackHealth.set(key, {
      status: nextStatus,
      latencyMs: feedback.startupMs ?? prev?.latencyMs,
      failCount: feedback.failed ? (prev?.failCount || 0) + 1 : 0,
      checkedAt: Date.now(),
      statusCode: feedback.statusCode ?? prev?.statusCode,
      failureReason:
        feedback.reason ??
        (feedback.failed
          ? prev?.failureReason || 'qoe_playback_failure'
          : prev?.failureReason),
      qoeRebuffers,
      qoeFailures,
    });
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
    const indexed = tracks.map((track, originalIndex) => {
      const unwrapped = unwrapProxyTargetUrl(track.sourceUrl);
      const rawHealth =
        this.getTrackHealth(track.sourceUrl) ??
        (unwrapped !== track.sourceUrl ? this.getTrackHealth(unwrapped) : undefined) ??
        track.health;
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
        .replace(/\b(?:vod\s*4k|dana\s*4k(?:\s*pro)?|shark\s*pro|octopus\s*tv|24tv|2m2h|activecdns)\b/gi, ' ')
        .toLowerCase();
      const isUhdHevc =
        /90\.163\.85\.113:8093\/stream\/6[4568]\//i.test(unwrapped) ||
        /\b(?:hevc|h\.?265|x265|4k|uhd)\b/i.test(`${q} ${cleanLabelForUhd}`);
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
      const isHttpsCdn = /^https:\/\//i.test(unwrapped) && !isResidentialDvb && !isWebEmbed;
      const qualityTier = isUhdHevc
        ? 4
        : /576p|480p|360p/.test(q) || /azotosolutions\.com/i.test(src)
        ? 3
        : /720p/.test(q)
        ? 2
        : 0;
      const transportPenalty = /interactvty\.pro/i.test(src)
        ? 1500
        : isWebEmbed
        ? 2500
        : 0;
      const penaltyMs = (health?.qoeFailures || 0) * 1500 + (health?.qoeRebuffers || 0) * 250 + transportPenalty;
      const effectiveLatency = Math.max(
        1,
        (health?.latencyMs ?? (health?.status === 'unknown' ? 1200 : 800)) + penaltyMs
      );
      const status = health?.status ?? ('unknown' as ChannelHealthStatus);
      const belixConnected = isAnyBelixConnected();
      const isNativePrimary =
        (isBelix && belixConnected) || isFutbolVivo || isResidentialDvb;
      const effectiveStatusRank =
        status === 'unknown' && isNativePrimary ? STATUS_RANK.up : STATUS_RANK[status];
      return {
        track: health ? { ...track, health } : { ...track },
        originalIndex,
        isUhdHevc,
        isResidentialDvb,
        isHttpsCdn,
        isWebEmbed,
        isBelix,
        isFutbolVivo,
        isProvidersLive,
        status,
        effectiveStatusRank,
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
      const rankDiff = a.effectiveStatusRank - b.effectiveStatusRank;
      if (rankDiff !== 0) return rankDiff;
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
      const sortedTracks = this.prioritizeTracks(ch.channels || []);
      let bestStatus: ChannelHealthStatus = 'unknown';
      let upCount = 0;
      let bestLatencyMs: number | undefined;

      for (const tr of sortedTracks) {
        const st = tr.health?.status ?? 'unknown';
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
      const concurrency = Math.max(1, Math.min(16, options?.concurrency ?? 8));

      // Prune dead obsolete tracks from health state
      for (const k of this.trackHealth.keys()) {
        if (isObsoleteHealthTrackKey(k)) {
          this.trackHealth.delete(k);
          this.channelQuarantineMap.delete(k);
          this.lastTrackAlertAt.delete(k);
        }
      }

      const uniqueTracks = new Map<string, HealthProbeTrack>();
      const sweepCheckNow = Date.now();
      for (const ch of channels) {
        for (const tr of ch.channels || []) {
          const key = normalizeTrackUrl(tr.sourceUrl);
          if (!key || isObsoleteHealthTrackKey(key) || uniqueTracks.has(key)) continue;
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
            // Keep existing health info without probing during active viewing to protect max_connections
            const existing = this.trackHealth.get(entry[0]);
            if (existing) {
              this.trackHealth.set(entry[0], { ...existing, checkedAt: sweepCheckNow });
            }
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

      const recordProbeOutcome = (key: string, previous: TrackHealthInfo | undefined, rawResult: TrackHealthInfo) => {
        const isFirstTransientTimeoutOnHealthy =
          !options?.fetchImpl &&
          previous?.status === 'up' &&
          rawResult.status === 'down' &&
          (rawResult.failCount || 1) === 1 &&
          !rawResult.statusCode &&
          (rawResult.failureReason === 'timeout' ||
            rawResult.failureReason === 'probe_wall_timeout' ||
            rawResult.failureReason === 'seg_timeout');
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
            emitStructuredLog({
              level: 'error',
              component: 'stream',
              durationMs: healthyDurationMs,
              message: 'channel_healthy_to_down',
              context: {
                url: redactSensitiveText(key),
                previousStatus: previous.status,
                healthyDurationMs,
                stableDurationMs: healthyDurationMs,
                statusCode: result.statusCode,
                reason: result.failureReason || 'probe_failed',
                failCount: result.failCount || 1,
              },
            });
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
          failCount >= 3 &&
          (result.statusCode === 403 ||
            result.statusCode === 404 ||
            result.statusCode === 503 ||
            result.statusCode === 512 ||
            result.statusCode === 410 ||
            /timeout|promo_trap|unavailable|unreachable/i.test(reason));
        if (shouldQuarantine) {
          const isPermanentReject =
            result.statusCode === 403 || result.statusCode === 404 || result.statusCode === 410;
          const backoffMs =
            failCount >= 12 && isPermanentReject
              ? 120 * 60_000
              : failCount >= 6
                ? Math.min(60 * 60_000, 15 * 60_000 * Math.pow(2, Math.min(2, failCount - 6)))
                : Math.min(15 * 60_000, 60_000 * Math.pow(2, Math.min(4, failCount - 3)));
          const existingQ = this.channelQuarantineMap.get(key);
          this.channelQuarantineMap.set(key, {
            until: now + backoffMs,
            failCount,
            backoffMs,
            reason,
          });
          if (!existingQ || existingQ.until <= now) {
            emitStructuredLog({
              level: 'warn',
              component: 'stream',
              durationMs: result.latencyMs,
              message: 'channel_quarantine_activated',
              context: {
                url: redactSensitiveText(key),
                failCount,
                backoffMs,
                statusCode: result.statusCode,
                reason,
              },
            });
          }
        }
      };

      const runBoundedTrackProbe = async (
        track: HealthProbeTrack,
        previous: TrackHealthInfo | undefined,
        probeTimeoutMs: number
      ): Promise<TrackHealthInfo> => {
        const wallDeadlineMs = Math.max(8_500, probeTimeoutMs + 4_000);
        const executeProbe = async (): Promise<TrackHealthInfo> => {
          if (options?.fetchImpl) {
            return probeChannelTrack(track, {
              timeoutMs: probeTimeoutMs,
              fetchImpl: options.fetchImpl,
              previous,
            });
          }
          const slotController = new AbortController();
          const slotTimer = setTimeout(() => slotController.abort(), wallDeadlineMs);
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
          } finally {
            clearTimeout(slotTimer);
          }
        };
        return Promise.race([
          executeProbe(),
          new Promise<TrackHealthInfo>((resolve) =>
            setTimeout(
              () =>
                resolve({
                  status: 'down',
                  latencyMs: wallDeadlineMs,
                  failureReason: 'probe_wall_timeout',
                  failCount: (previous?.failCount || 0) + 1,
                  checkedAt: Date.now(),
                }),
              wallDeadlineMs
            )
          ),
        ]);
      };

      const isLiveProductionSweep = !options?.fetchImpl;
      const sweepWallDeadline = isLiveProductionSweep ? startedAt + 22_000 : Number.POSITIVE_INFINITY;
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
      const unprobed = new Set<number>(normalQueue.map((_, idx) => idx));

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
            const [key] = normalQueue[idx];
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
            const [key, track] = normalQueue[selectedIdx];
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
        const isSlowOrAudio =
          info.status === 'degraded' && ((info.latencyMs ?? 0) >= 3500 || Boolean(info.audioOnly));
        if (info.status === 'down' || info.status === 'degraded') {
          const reasonKey =
            info.failureReason ||
            (info.statusCode ? `http_${info.statusCode}` : info.status === 'degraded' ? 'high_latency' : 'unknown');
          failureBreakdown[reasonKey] = (failureBreakdown[reasonKey] || 0) + 1;
        }
        if (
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
          const isChronicDead = (info.failCount || 0) >= 10;
          emitStructuredLog({
            level: info.status === 'down' && !isChronicDead ? 'error' : 'warn',
            component: 'stream',
            durationMs: info.latencyMs,
            message: info.status === 'down' ? 'channel_track_down' : 'channel_track_degraded_latency',
            context: {
              url: redactSensitiveText(url),
              status: info.status,
              statusCode: info.statusCode,
              reason:
                info.failureReason ||
                (info.audioOnly
                  ? 'audio_only'
                  : info.status === 'down'
                    ? 'unreachable'
                    : 'high_latency'),
              failCount: info.failCount || 0,
            },
          });
        });

      observability.recordLatency('stream', this.lastSweepDurationMs);
      if (probedCount > 0) {
        emitStructuredLog({
          level: summary.counts.down > 0 ? 'warn' : 'info',
          component: 'stream',
          durationMs: this.lastSweepDurationMs,
          message: summary.counts.down > 0 ? 'channel_health_sweep_degraded' : 'channel_health_sweep_complete',
          context: {
            probed: probedCount,
            up: summary.counts.up,
            degraded: summary.counts.degraded,
            down: summary.counts.down,
            failureBreakdown,
          },
        });
      }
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

  getAllTrackStatuses(): Record<string, TrackHealthInfo> {
    const out: Record<string, TrackHealthInfo> = {};
    for (const [k, v] of this.trackHealth.entries()) {
      out[k] = v;
    }
    return out;
  }

  startScheduler(
    getChannels: () => HealthProbeChannel[] | Promise<HealthProbeChannel[]>,
    intervalMs = 3 * 60 * 1000,
    initialDelayMs = 8_000
  ): void {
    this.stopScheduler();

    const triggerSweep = async () => {
      try {
        const list = await getChannels();
        if (Array.isArray(list) && list.length > 0) {
          await this.runSweep(list);
        }
      } catch (err) {
        logger.warn({ err }, 'channel_health_sweep_failed');
      }
    };

    this.initialTimer = setTimeout(() => {
      triggerSweep();
    }, initialDelayMs);
    this.initialTimer.unref?.();

    this.schedulerTimer = setInterval(() => {
      triggerSweep();
    }, intervalMs);
    this.schedulerTimer.unref?.();
  }

  async prewarmFlagshipSignals(
    channels: HealthProbeChannel[],
    limit = 36,
    options?: { fetchImpl?: FetchLike; force?: boolean }
  ): Promise<void> {
    if (!Array.isArray(channels) || channels.length === 0) return;
    const subset = channels.slice(0, Math.max(1, limit)).map((ch) => ({
      ...ch,
      channels: (ch.channels || []).filter(
        (tr) => !String(tr.sourceUrl || '').includes('90.163.85.113:8093')
      ),
    }));
    await this.runSweep(subset, {
      concurrency: 8,
      timeoutMs: 3_000,
      force: options?.force,
      fetchImpl: options?.fetchImpl,
    });
  }

  stopScheduler(): void {
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }
}

export const channelHealthMonitor = new ChannelHealthMonitor();
