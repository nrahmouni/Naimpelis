import type { SpanishTdtChannel } from '../../src/typesMediaAndSports.ts';
import type {
  BenchmarkChannelGroup,
  BenchmarkRunMode,
  ChannelBenchmarkEntry,
  ChannelBenchmarkSnapshot,
  TrackBenchmarkMetrics,
} from '../../src/shared/channelBenchmarkTypes.ts';
import { ENV } from '../config/env.ts';
import { isPostgresReady } from '../db/postgresClient.ts';
import {
  loadAppKvFromPostgres,
  loadRecentStreamInterruptions,
  upsertAppKvInPostgres,
} from '../db/repositories.ts';
import { getDefaultProviderById } from '../config/defaultProviders.ts';
import { maybeSignEasyBroadcastUrl, resolveKnownUpstreamReferer } from '../extractors/httpHelpers.ts';
import { streamingFetch } from '../utils/tlsFetch.ts';
import { logger } from '../utils/logger.ts';
import { isAnyBelixConnected, resolveBelixManifest } from './belix/belixXtreamClient.ts';
import { channelHealthMonitor } from './channelHealthMonitor.ts';
import {
  inspectHlsCodecManifest,
  normalizeTrackUrl,
  unwrapProxyTargetUrl,
} from './channelHealthProbe.ts';
import {
  buildGroupSummaries,
  classifyBenchmarkChannelGroup,
  computeLatencyJitterAndP95,
  extractProviderMetaFromUrl,
  inspectSegmentContainerValidity,
  scoreTrackBenchmark,
  sortTracksForBenchmarkRecommendation,
} from './channelBenchmarkScoring.ts';
import {
  getChannelTrackPriorities,
  getChannelTrackPriority,
} from './channelPriorityStore.ts';
import { applySyncedStreamsToChannels } from './iptvPlaylistService.ts';
import { getLiveChannelsFromRegistry } from './liveChannelsRepository.ts';
import { readJsonFileSync, writeJsonFileAtomic } from './localDataStore.ts';
import { observability } from './observabilityService.ts';
import { isDvbUpstreamCoolingDown } from '../routes/proxies/dvbTranscoder.ts';
import { classifyStreamErrorReason } from '../routes/proxies/proxyUtils.ts';
import {
  fetchProviderOpaqueSegment,
  injectPriorityXtreamTracksIntoChannels,
  isKnownDeadOrBrokenProviderStream,
  isProviderViewerActive,
  resolveProviderLiveManifest,
  resolveProviderSubPlaylist,
} from './providers/xtreamMultiProviderService.ts';
import { isPromoTrapStream } from './streamStabilityTracker.ts';
import { withConcurrencyLimit } from './channelBenchmarkHttp.ts';
import { recordProviderOutcome } from './providerCircuitBreaker.ts';
import { isRemovedLaligaTrackSignal, sortTdtTracksForProfile } from '../routes/iptv.ts';
import { inferLiveContextBucket, recordSignalOutcome } from './signalLearningEngine.ts';

const BENCHMARK_FILE_REL_PATH = 'channel-benchmarks.json';
const BENCHMARK_PG_KV_KEY = 'channel_benchmarks_v1';
const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

interface ActiveTrackProbeResult {
  sourceUrl: string;
  status: 'up' | 'degraded' | 'down' | 'unknown';
  httpStatus?: number;
  failureReason?: string;
  manifestMs?: number;
  segmentMs?: number;
  segmentBytes?: number;
  throughputKbps?: number;
  estimatedBitrateKbps?: number;
  bufferMarginRatio?: number;
  targetDurationSec?: number;
  segmentCount?: number;
  continuityProbes: number;
  continuityOk: number;
  probeRounds?: number;
  probeRoundsOk?: number;
  jitterMs?: number;
  p95LatencyMs?: number;
  mediaSequence?: number;
  tailSegmentUri?: string;
  sequenceAdvanced?: boolean | null;
  sequenceStalled?: boolean;
  containerValid?: boolean;
  videoCodec?: string;
  audioCodec?: string;
  audioOnly: boolean;
  measuredAt: number;
}

interface StoredBenchmarkState {
  lastRunAt: number | null;
  lastRunDurationMs: number | null;
  lastRunGroup: BenchmarkChannelGroup | 'all' | null;
  lastRunMode?: BenchmarkRunMode | null;
  probesByUrl: Record<string, ActiveTrackProbeResult>;
}

interface CutAggregation {
  cuts: number;
  stableDurations: number[];
}

let benchmarkState: StoredBenchmarkState = loadInitialBenchmarksFromDisk();
let runningBenchmarkPromise: Promise<ChannelBenchmarkSnapshot> | null = null;
let runningGroup: BenchmarkChannelGroup | 'all' | null = null;
let runningMode: BenchmarkRunMode | null = null;
let progressDone = 0;
let progressTotal = 0;

function loadInitialBenchmarksFromDisk(): StoredBenchmarkState {
  try {
    const raw = readJsonFileSync<Partial<StoredBenchmarkState> | null>(BENCHMARK_FILE_REL_PATH, null);
    if (raw && typeof raw === 'object' && raw.probesByUrl && typeof raw.probesByUrl === 'object') {
      return {
        lastRunAt: typeof raw.lastRunAt === 'number' ? raw.lastRunAt : null,
        lastRunDurationMs: typeof raw.lastRunDurationMs === 'number' ? raw.lastRunDurationMs : null,
        lastRunGroup: raw.lastRunGroup || null,
        lastRunMode: raw.lastRunMode || null,
        probesByUrl: raw.probesByUrl,
      };
    }
  } catch {
    // ignore corrupt disk snapshot
  }
  return {
    lastRunAt: null,
    lastRunDurationMs: null,
    lastRunGroup: null,
    lastRunMode: null,
    probesByUrl: {},
  };
}

export async function hydrateChannelBenchmarksFromStore(): Promise<void> {
  if (!isPostgresReady()) return;
  try {
    const remote = await loadAppKvFromPostgres<Partial<StoredBenchmarkState>>(BENCHMARK_PG_KV_KEY);
    if (remote && remote.probesByUrl && typeof remote.probesByUrl === 'object') {
      benchmarkState = {
        lastRunAt: typeof remote.lastRunAt === 'number' ? remote.lastRunAt : benchmarkState.lastRunAt,
        lastRunDurationMs:
          typeof remote.lastRunDurationMs === 'number'
            ? remote.lastRunDurationMs
            : benchmarkState.lastRunDurationMs,
        lastRunGroup: remote.lastRunGroup || benchmarkState.lastRunGroup,
        lastRunMode: remote.lastRunMode || benchmarkState.lastRunMode || null,
        probesByUrl: {
          ...benchmarkState.probesByUrl,
          ...remote.probesByUrl,
        },
      };
      await writeJsonFileAtomic(BENCHMARK_FILE_REL_PATH, benchmarkState, { pretty: false }).catch(() => {});
    }
  } catch (err) {
    logger.warn({ err }, 'channel_benchmarks_pg_hydrate_failed');
  }
}

async function persistBenchmarkState(): Promise<void> {
  await writeJsonFileAtomic(BENCHMARK_FILE_REL_PATH, benchmarkState, { pretty: false }).catch((err) => {
    logger.warn({ err }, 'channel_benchmarks_disk_persist_failed');
  });
  if (isPostgresReady()) {
    await upsertAppKvInPostgres(BENCHMARK_PG_KV_KEY, benchmarkState).catch((err) => {
      logger.warn({ err }, 'channel_benchmarks_pg_persist_failed');
    });
  }
}

function getTargetChannels(groupFilter: BenchmarkChannelGroup | 'all' = 'all'): Array<{
  channel: SpanishTdtChannel;
  group: BenchmarkChannelGroup;
}> {
  const belixActive = isAnyBelixConnected('default');
  const merged = injectPriorityXtreamTracksIntoChannels(
    applySyncedStreamsToChannels(getLiveChannelsFromRegistry(), belixActive)
  );
  const out: Array<{ channel: SpanishTdtChannel; group: BenchmarkChannelGroup }> = [];
  const seenIds = new Set<string>();
  for (const ch of merged) {
    if (!ch?.id || seenIds.has(ch.id)) continue;
    const grp = classifyBenchmarkChannelGroup(ch);
    if (!grp) continue;
    if (groupFilter !== 'all' && grp !== groupFilter) continue;
    seenIds.add(ch.id);
    out.push({ channel: ch, group: grp });
  }
  return out;
}

function parseHlsMediaMetadata(manifestText: string): {
  targetDurationSec?: number;
  mediaSequence?: number;
  segmentCount: number;
  segmentPaths: string[];
} {
  const targetMatch = manifestText.match(/#EXT-X-TARGETDURATION:(\d+(?:\.\d+)?)/i);
  const seqMatch = manifestText.match(/#EXT-X-MEDIA-SEQUENCE:(\d+)/i);
  const targetDurationSec = targetMatch ? Number(targetMatch[1]) : undefined;
  const mediaSequence = seqMatch ? Number(seqMatch[1]) : undefined;
  const lines = manifestText.split(/\r?\n/);
  const segmentPaths: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    segmentPaths.push(trimmed);
  }
  return {
    targetDurationSec: Number.isFinite(targetDurationSec) ? targetDurationSec : undefined,
    mediaSequence: Number.isFinite(mediaSequence) ? mediaSequence : undefined,
    segmentCount: segmentPaths.length,
    segmentPaths,
  };
}

function parseContentLengthFromHeader(res: Response): number | undefined {
  const raw = res.headers.get('content-length');
  if (!raw) return undefined;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

async function readUpToBytes(
  res: Response,
  maxBytes = 262144
): Promise<{ bytes: number; headText: string; buffer: Uint8Array; contentLength?: number }> {
  const contentLength = parseContentLengthFromHeader(res);
  if (!res.body) {
    return { bytes: 0, headText: '', buffer: new Uint8Array(0), contentLength };
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (chunks.length === 0) {
    return { bytes: 0, headText: '', buffer: new Uint8Array(0), contentLength };
  }
  const merged = Buffer.concat(chunks.map((c) => Buffer.from(c)));
  const headText = merged
    .subarray(0, Math.min(80, merged.length))
    .toString('utf8')
    .trimStart()
    .toLowerCase();
  return { bytes: total, headText, buffer: merged, contentLength };
}

function computeBitrateAndMargin(options: {
  segmentBytesRead: number;
  segmentHeaderLength?: number;
  segmentDurationSec?: number;
  throughputKbps?: number;
}): { estimatedBitrateKbps?: number; bufferMarginRatio?: number } {
  const effectiveSegBytes = options.segmentHeaderLength || options.segmentBytesRead;
  const dur =
    options.segmentDurationSec && options.segmentDurationSec > 0
      ? options.segmentDurationSec
      : 4;
  if (!effectiveSegBytes || effectiveSegBytes <= 0) return {};
  const estimatedBitrateKbps = Math.round((effectiveSegBytes * 8) / (dur * 1000));
  const bufferMarginRatio =
    options.throughputKbps && estimatedBitrateKbps > 0
      ? Number((options.throughputKbps / estimatedBitrateKbps).toFixed(2))
      : undefined;
  return { estimatedBitrateKbps, bufferMarginRatio };
}

async function probeSingleTrackForBenchmark(
  track: SpanishTdtChannel['channels'][number]
): Promise<ActiveTrackProbeResult> {
  const cleanUrl = normalizeTrackUrl(track.sourceUrl);
  const now = Date.now();
  const prevHealth = channelHealthMonitor.getTrackHealth(cleanUrl);

  if (!cleanUrl) {
    return {
      sourceUrl: cleanUrl,
      status: 'down',
      failureReason: 'empty_url',
      continuityProbes: 0,
      continuityOk: 0,
      audioOnly: false,
      measuredAt: now,
    };
  }

  if (isPromoTrapStream(cleanUrl)) {
    return {
      sourceUrl: cleanUrl,
      status: 'down',
      httpStatus: 410,
      failureReason: 'promo_trap_1001',
      continuityProbes: 1,
      continuityOk: 0,
      audioOnly: false,
      measuredAt: now,
    };
  }

  // 1. Belix stream
  if (cleanUrl.startsWith('/api/belix/stream/')) {
    const belixId = cleanUrl.replace(/^\/api\/belix\/stream\//i, '').replace(/\.m3u8$/i, '').trim();
    if (!isAnyBelixConnected('default')) {
      return {
        sourceUrl: cleanUrl,
        status: 'down',
        httpStatus: 503,
        failureReason: 'belix_disconnected',
        continuityProbes: 1,
        continuityOk: 0,
        audioOnly: false,
        measuredAt: now,
      };
    }
    const t0 = Date.now();
    try {
      const manifest = await resolveBelixManifest(belixId, '', 'benchmark_probe', '', {
        allowDvbTranscode: false,
        maxBudgetMs: 5200,
        isBackgroundProbe: true,
      });
      const manifestMs = Math.max(1, Date.now() - t0);
      if (!manifest || !manifest.includes('#EXTM3U')) {
        channelHealthMonitor.setTrackHealth(cleanUrl, {
          status: 'down',
          latencyMs: manifestMs,
          statusCode: 503,
          failureReason: 'belix_manifest_unavailable',
          failCount: (prevHealth?.failCount || 0) + 1,
          checkedAt: Date.now(),
        });
        return {
          sourceUrl: cleanUrl,
          status: 'down',
          httpStatus: 503,
          manifestMs,
          failureReason: 'belix_manifest_unavailable',
          continuityProbes: 1,
          continuityOk: 0,
          audioOnly: false,
          measuredAt: Date.now(),
        };
      }
      const meta = parseHlsMediaMetadata(manifest);
      const codec = inspectHlsCodecManifest(manifest);
      const belixStatus: 'up' | 'degraded' =
        codec.audioOnly ? 'degraded' : manifestMs <= 2600 ? 'up' : 'degraded';
      channelHealthMonitor.setTrackHealth(cleanUrl, {
        status: belixStatus,
        latencyMs: manifestMs,
        statusCode: 200,
        failCount: 0,
        checkedAt: Date.now(),
        hasVideo: codec.hasVideo,
        audioOnly: codec.audioOnly,
        videoCodec: codec.videoCodec || prevHealth?.videoCodec || 'h264',
        audioCodec: codec.audioCodec || prevHealth?.audioCodec || 'aac',
      });
      recordSignalOutcome({
        domain: 'live',
        entityType: 'live_provider',
        entityKey: 'belix',
        ok: belixStatus === 'up' || belixStatus === 'degraded',
        latencyMs: manifestMs,
        httpStatus: 200,
        contextBucket: inferLiveContextBucket(),
        source: 'audit',
      });
      return {
        sourceUrl: cleanUrl,
        status: belixStatus,
        httpStatus: 200,
        manifestMs,
        targetDurationSec: meta.targetDurationSec,
        segmentCount: meta.segmentCount,
        continuityProbes: 1,
        continuityOk: 1,
        videoCodec: codec.videoCodec || prevHealth?.videoCodec || 'h264',
        audioCodec: codec.audioCodec || prevHealth?.audioCodec || 'aac',
        audioOnly: codec.audioOnly,
        measuredAt: Date.now(),
      };
    } catch (err) {
      const reason = classifyStreamErrorReason(err);
      const manifestMs = Math.max(1, Date.now() - t0);
      channelHealthMonitor.setTrackHealth(cleanUrl, {
        status: 'down',
        latencyMs: manifestMs,
        failureReason: reason,
        failCount: (prevHealth?.failCount || 0) + 1,
        checkedAt: Date.now(),
      });
      recordSignalOutcome({
        domain: 'live',
        entityType: 'live_provider',
        entityKey: 'belix',
        ok: false,
        latencyMs: manifestMs,
        errorMessage: reason,
        contextBucket: inferLiveContextBucket(),
        source: 'audit',
      });
      return {
        sourceUrl: cleanUrl,
        status: 'down',
        manifestMs,
        failureReason: reason,
        continuityProbes: 1,
        continuityOk: 0,
        audioOnly: false,
        measuredAt: Date.now(),
      };
    }
  }

  // 2. Xtream Providers (/api/providers/live/<providerId>/<streamId>)
  const provMatch = cleanUrl.match(/^\/api\/providers\/(?:stream|live)\/([^/]+)\/(?:live\/)?([^.?/]+)/i);
  if (provMatch?.[1] && provMatch?.[2]) {
    const providerId = decodeURIComponent(provMatch[1]).toLowerCase();
    const streamId = decodeURIComponent(provMatch[2]).trim();
    const cfg = getDefaultProviderById(providerId);
    if (!cfg || cfg.enabled === false) {
      return {
        sourceUrl: cleanUrl,
        status: 'down',
        httpStatus: 503,
        failureReason: 'provider_disabled',
        continuityProbes: 1,
        continuityOk: 0,
        audioOnly: false,
        measuredAt: now,
      };
    }
    if (isKnownDeadOrBrokenProviderStream(providerId, streamId)) {
      return {
        sourceUrl: cleanUrl,
        status: 'down',
        httpStatus: 404,
        failureReason: 'provider_stream_offline',
        continuityProbes: 1,
        continuityOk: 0,
        audioOnly: false,
        measuredAt: now,
      };
    }
    if (isProviderViewerActive(providerId)) {
      return {
        sourceUrl: cleanUrl,
        status: prevHealth?.status || 'unknown',
        manifestMs: prevHealth?.latencyMs,
        failureReason: 'viewer_active_protected',
        continuityProbes: 0,
        continuityOk: 0,
        videoCodec: prevHealth?.videoCodec,
        audioCodec: prevHealth?.audioCodec,
        audioOnly: Boolean(prevHealth?.audioOnly),
        measuredAt: now,
      };
    }

    const t0 = Date.now();
    try {
      const manifest = await resolveProviderLiveManifest(providerId, streamId, '', {
        allowDvbTranscode: false,
        manualSelection: true,
        isBackgroundProbe: true,
        maxBudgetMs: 6500,
      });
      const manifestMs = Math.max(1, Date.now() - t0);
      if (!manifest || !manifest.includes('#EXTM3U')) {
        channelHealthMonitor.setTrackHealth(cleanUrl, {
          status: 'down',
          latencyMs: manifestMs,
          statusCode: 503,
          failureReason: 'provider_manifest_unavailable',
          failCount: (prevHealth?.failCount || 0) + 1,
          checkedAt: Date.now(),
        });
        return {
          sourceUrl: cleanUrl,
          status: 'down',
          httpStatus: 503,
          manifestMs,
          failureReason: 'provider_manifest_unavailable',
          continuityProbes: 1,
          continuityOk: 0,
          audioOnly: false,
          measuredAt: Date.now(),
        };
      }

      let mediaManifest = manifest;
      if (mediaManifest.includes('#EXT-X-STREAM-INF')) {
        const subMatch = mediaManifest.match(/\/api\/providers\/sub\/([a-f0-9]+)\.m3u8/i);
        if (subMatch?.[1]) {
          const sub = await resolveProviderSubPlaylist(subMatch[1], '', {
            markViewerActive: false,
          }).catch(() => null);
          if (!sub || !sub.includes('#EXTM3U')) {
            return {
              sourceUrl: cleanUrl,
              status: 'down',
              httpStatus: 502,
              manifestMs,
              failureReason: 'provider_sub_unreachable',
              continuityProbes: 1,
              continuityOk: 0,
              audioOnly: false,
              measuredAt: Date.now(),
            };
          }
          mediaManifest = sub;
        }
      }

      const codec = inspectHlsCodecManifest(mediaManifest);
      const meta = parseHlsMediaMetadata(mediaManifest);
      const segTokens = Array.from(
        mediaManifest.matchAll(/\/api\/providers\/seg\/([a-f0-9]+)\.[a-z0-9]+/gi)
      ).map((m) => m[1]);

      const pickedTokens =
        segTokens.length >= 2
          ? [segTokens[0], segTokens[segTokens.length - 1]]
          : segTokens.slice(0, 1);

      let continuityProbes = 0;
      let continuityOk = 0;
      let totalSegBytes = 0;
      let totalSegMs = 0;
      let validContainerChecks = 0;
      let totalContainerChecks = 0;

      for (const token of pickedTokens) {
        continuityProbes += 1;
        const st0 = Date.now();
        const seg = await fetchProviderOpaqueSegment(token, 'bytes=0-262143', {
          maxBytes: 262144,
          timeoutMs: 3600,
          skipCurl: true,
        }).catch(() => null);
        const segElapsed = Math.max(1, Date.now() - st0);
        if (seg && seg.buffer && seg.buffer.length >= 188) {
          const headText = seg.buffer
            .subarray(0, Math.min(64, seg.buffer.length))
            .toString('utf8')
            .trimStart()
            .toLowerCase();
          if (!headText.startsWith('<!doc') && !headText.startsWith('<html') && !headText.startsWith('{"')) {
            totalContainerChecks += 1;
            const binValid = inspectSegmentContainerValidity(seg.buffer);
            if (binValid) validContainerChecks += 1;
            continuityOk += 1;
            totalSegBytes += seg.buffer.length;
            totalSegMs += segElapsed;
          }
        }
      }

      const avgSegMs = continuityOk > 0 ? Math.round(totalSegMs / continuityOk) : undefined;
      const throughputKbps =
        continuityOk > 0 && totalSegMs > 0
          ? Math.round((totalSegBytes * 8) / totalSegMs)
          : undefined;
      const containerValid =
        totalContainerChecks > 0 ? validContainerChecks === totalContainerChecks : undefined;
      const bitrateMeta = computeBitrateAndMargin({
        segmentBytesRead: continuityOk > 0 ? Math.round(totalSegBytes / continuityOk) : 0,
        segmentDurationSec: meta.targetDurationSec,
        throughputKbps,
      });

      const effectiveStatus: 'up' | 'degraded' | 'down' =
        continuityProbes > 0 && continuityOk === 0
          ? 'down'
          : containerValid === false
            ? 'down'
            : codec.audioOnly || continuityOk < continuityProbes || manifestMs > 2600
              ? 'degraded'
              : 'up';

      channelHealthMonitor.setTrackHealth(cleanUrl, {
        status: effectiveStatus,
        latencyMs: manifestMs,
        statusCode: effectiveStatus === 'down' ? 502 : 200,
        failCount: effectiveStatus === 'down' ? (prevHealth?.failCount || 0) + 1 : 0,
        checkedAt: Date.now(),
        hasVideo: codec.hasVideo,
        audioOnly: codec.audioOnly,
        videoCodec: codec.videoCodec || prevHealth?.videoCodec,
        audioCodec: codec.audioCodec || prevHealth?.audioCodec,
      });

      const isUp = effectiveStatus === 'up' || effectiveStatus === 'degraded';
      const provFailureReason =
        effectiveStatus === 'down'
          ? containerValid === false
            ? 'invalid_segment_binary'
            : 'provider_segment_unreachable'
          : undefined;
      recordSignalOutcome({
        domain: 'live',
        entityType: 'live_provider',
        entityKey: providerId,
        ok: isUp,
        latencyMs: manifestMs,
        httpStatus: isUp ? 200 : 502,
        errorMessage: provFailureReason,
        contextBucket: inferLiveContextBucket(),
        source: 'audit',
      });

      return {
        sourceUrl: cleanUrl,
        status: effectiveStatus,
        httpStatus: effectiveStatus === 'down' ? 502 : 200,
        ...(effectiveStatus === 'down'
          ? {
              failureReason:
                containerValid === false ? 'invalid_segment_binary' : 'provider_segment_unreachable',
            }
          : {}),
        manifestMs,
        segmentMs: avgSegMs,
        segmentBytes: continuityOk > 0 ? Math.round(totalSegBytes / continuityOk) : undefined,
        throughputKbps,
        estimatedBitrateKbps: bitrateMeta.estimatedBitrateKbps,
        bufferMarginRatio: bitrateMeta.bufferMarginRatio,
        targetDurationSec: meta.targetDurationSec,
        segmentCount: meta.segmentCount,
        mediaSequence: meta.mediaSequence,
        tailSegmentUri: meta.segmentPaths[meta.segmentPaths.length - 1],
        containerValid,
        continuityProbes,
        continuityOk,
        videoCodec: codec.videoCodec || prevHealth?.videoCodec || 'h264',
        audioCodec: codec.audioCodec || prevHealth?.audioCodec || 'aac',
        audioOnly: codec.audioOnly,
        measuredAt: Date.now(),
      };
    } catch (err) {
      const reason = classifyStreamErrorReason(err);
      const elapsed = Math.max(1, Date.now() - t0);
      recordSignalOutcome({
        domain: 'live',
        entityType: 'live_provider',
        entityKey: providerId,
        ok: false,
        latencyMs: elapsed,
        errorMessage: reason,
        contextBucket: inferLiveContextBucket(),
        source: 'audit',
      });
      return {
        sourceUrl: cleanUrl,
        status: 'down',
        manifestMs: elapsed,
        failureReason: reason,
        continuityProbes: 1,
        continuityOk: 0,
        audioOnly: false,
        measuredAt: Date.now(),
      };
    }
  }

  // 3. Direct HLS / Proxy / DVB
  const targetUrl = unwrapProxyTargetUrl(cleanUrl);
  if (!/^https?:\/\//i.test(targetUrl)) {
    return {
      sourceUrl: cleanUrl,
      status: prevHealth?.status || 'unknown',
      continuityProbes: 0,
      continuityOk: 0,
      videoCodec: prevHealth?.videoCodec,
      audioCodec: prevHealth?.audioCodec,
      audioOnly: Boolean(prevHealth?.audioOnly),
      measuredAt: now,
    };
  }

  const isDvbHeadend = targetUrl.includes('90.163.85.113:8093');
  if (isDvbHeadend && (process.env.DISABLE_DVB_PROBE === '1' || isDvbUpstreamCoolingDown(targetUrl))) {
    return {
      sourceUrl: cleanUrl,
      status: 'down',
      httpStatus: 502,
      failureReason: 'dvb_headend_cooldown',
      continuityProbes: 1,
      continuityOk: 0,
      audioOnly: false,
      measuredAt: now,
    };
  }

  const t0 = Date.now();
  try {
    const signedUrl = await maybeSignEasyBroadcastUrl(targetUrl);
    const referer =
      resolveKnownUpstreamReferer(signedUrl, track.referer) ||
      (() => {
        try {
          return `${new URL(signedUrl).origin}/`;
        } catch {
          return '';
        }
      })();
    const headers: Record<string, string> = {
      'User-Agent': CHROME_UA,
      Accept: '*/*',
    };
    if (referer) {
      headers.Referer = referer;
    }
    const res = await streamingFetch(signedUrl, {
      method: 'GET',
      headers,
      timeoutMs: 4200,
    });
    const manifestMs = Math.max(1, Date.now() - t0);
    if (!res.ok) {
      await res.body?.cancel?.().catch(() => {});
      const reason = classifyStreamErrorReason(null, res.status);
      channelHealthMonitor.setTrackHealth(cleanUrl, {
        status: 'down',
        latencyMs: manifestMs,
        statusCode: res.status,
        failureReason: reason,
        failCount: (prevHealth?.failCount || 0) + 1,
        checkedAt: Date.now(),
      });
      return {
        sourceUrl: cleanUrl,
        status: 'down',
        httpStatus: res.status,
        manifestMs,
        failureReason: reason,
        continuityProbes: 1,
        continuityOk: 0,
        audioOnly: false,
        measuredAt: Date.now(),
      };
    }

    const bodyText = await res.text();
    if (!bodyText.includes('#EXTM3U') || /nosignal|promo[_-]?1001|channel[_-]?1001/i.test(bodyText)) {
      return {
        sourceUrl: cleanUrl,
        status: 'down',
        httpStatus: res.status,
        manifestMs,
        failureReason: /promo[_-]?1001|channel[_-]?1001/i.test(bodyText)
          ? 'promo_trap_1001'
          : 'invalid_manifest_html',
        continuityProbes: 1,
        continuityOk: 0,
        audioOnly: false,
        measuredAt: Date.now(),
      };
    }

    let mediaText = bodyText;
    let mediaBase = signedUrl;
    if (mediaText.includes('#EXT-X-STREAM-INF')) {
      const lines = mediaText.split(/\r?\n/);
      let nextVar = false;
      for (const line of lines) {
        const st = line.trim();
        if (!st) continue;
        if (st.startsWith('#EXT-X-STREAM-INF')) {
          nextVar = true;
        } else if (nextVar && !st.startsWith('#')) {
          try {
            const varUrl = new URL(st, mediaBase).href;
            const vRes = await streamingFetch(varUrl, {
              method: 'GET',
              headers,
              timeoutMs: 3200,
            });
            if (vRes.ok) {
              const vTxt = await vRes.text();
              if (vTxt.includes('#EXTM3U')) {
                mediaText = vTxt;
                mediaBase = varUrl;
              }
            } else {
              await vRes.body?.cancel?.().catch(() => {});
            }
          } catch {
            // keep master manifest
          }
          break;
        }
      }
    }

    const codec = inspectHlsCodecManifest(mediaText);
    const meta = parseHlsMediaMetadata(mediaText);
    const segTargets =
      meta.segmentPaths.length >= 2
        ? [meta.segmentPaths[0], meta.segmentPaths[meta.segmentPaths.length - 1]]
        : meta.segmentPaths.slice(0, 1);

    let continuityProbes = 0;
    let continuityOk = 0;
    let totalSegBytes = 0;
    let totalSegMs = 0;
    let validContainerChecks = 0;
    let totalContainerChecks = 0;
    let observedHeaderSegLen: number | undefined;

    for (const segPath of segTargets) {
      let fullSegUrl = '';
      try {
        fullSegUrl = new URL(segPath, mediaBase).href;
      } catch {
        continue;
      }
      continuityProbes += 1;
      const st0 = Date.now();
      try {
        const segHeaders: Record<string, string> = {
          ...headers,
          Range: 'bytes=0-262143',
        };
        const segRes = await streamingFetch(fullSegUrl, {
          method: 'GET',
          headers: segHeaders,
          timeoutMs: 3600,
        });
        const segElapsed = Math.max(1, Date.now() - st0);
        if (segRes.ok || segRes.status === 206 || segRes.status === 416) {
          const readInfo = await readUpToBytes(segRes, 262144);
          if (
            readInfo.bytes >= 188 &&
            !readInfo.headText.startsWith('<!doc') &&
            !readInfo.headText.startsWith('<html')
          ) {
            totalContainerChecks += 1;
            if (inspectSegmentContainerValidity(readInfo.buffer)) {
              validContainerChecks += 1;
            }
            if (readInfo.contentLength && !observedHeaderSegLen) {
              observedHeaderSegLen = readInfo.contentLength;
            }
            continuityOk += 1;
            totalSegBytes += readInfo.bytes;
            totalSegMs += segElapsed;
          }
        } else {
          await segRes.body?.cancel?.().catch(() => {});
        }
      } catch {
        // segment failed
      }
    }

    const avgSegMs = continuityOk > 0 ? Math.round(totalSegMs / continuityOk) : undefined;
    const throughputKbps =
      continuityOk > 0 && totalSegMs > 0
        ? Math.round((totalSegBytes * 8) / totalSegMs)
        : undefined;
    const containerValid =
      totalContainerChecks > 0 ? validContainerChecks === totalContainerChecks : undefined;
    const bitrateMeta = computeBitrateAndMargin({
      segmentBytesRead: continuityOk > 0 ? Math.round(totalSegBytes / continuityOk) : 0,
      segmentHeaderLength: observedHeaderSegLen,
      segmentDurationSec: meta.targetDurationSec,
      throughputKbps,
    });

    const effectiveStatus: 'up' | 'degraded' | 'down' =
      continuityProbes > 0 && continuityOk === 0
        ? 'down'
        : containerValid === false
          ? 'down'
          : codec.audioOnly || continuityOk < continuityProbes || manifestMs > 2600
            ? 'degraded'
            : 'up';

    channelHealthMonitor.setTrackHealth(cleanUrl, {
      status: effectiveStatus,
      latencyMs: manifestMs,
      statusCode: effectiveStatus === 'down' ? 502 : 200,
      failCount: effectiveStatus === 'down' ? (prevHealth?.failCount || 0) + 1 : 0,
      checkedAt: Date.now(),
      hasVideo: codec.hasVideo,
      audioOnly: codec.audioOnly,
      videoCodec: codec.videoCodec || prevHealth?.videoCodec,
      audioCodec: codec.audioCodec || prevHealth?.audioCodec,
    });

    return {
      sourceUrl: cleanUrl,
      status: effectiveStatus,
      httpStatus: effectiveStatus === 'down' ? 502 : 200,
      ...(effectiveStatus === 'down'
        ? {
            failureReason:
              containerValid === false ? 'invalid_segment_binary' : 'segment_fetch_failed',
          }
        : {}),
      manifestMs,
      segmentMs: avgSegMs,
      segmentBytes: continuityOk > 0 ? Math.round(totalSegBytes / continuityOk) : undefined,
      throughputKbps,
      estimatedBitrateKbps: bitrateMeta.estimatedBitrateKbps,
      bufferMarginRatio: bitrateMeta.bufferMarginRatio,
      targetDurationSec: meta.targetDurationSec,
      segmentCount: meta.segmentCount,
      mediaSequence: meta.mediaSequence,
      tailSegmentUri: meta.segmentPaths[meta.segmentPaths.length - 1],
      containerValid,
      continuityProbes,
      continuityOk,
      videoCodec: codec.videoCodec || prevHealth?.videoCodec,
      audioCodec: codec.audioCodec || prevHealth?.audioCodec,
      audioOnly: codec.audioOnly,
      measuredAt: Date.now(),
    };
  } catch (err) {
    return {
      sourceUrl: cleanUrl,
      status: 'down',
      manifestMs: Math.max(1, Date.now() - t0),
      failureReason: classifyStreamErrorReason(err),
      continuityProbes: 1,
      continuityOk: 0,
      audioOnly: false,
      measuredAt: Date.now(),
    };
  }
}

async function buildCutAggregations(): Promise<{
  byStreamKey: Map<string, CutAggregation>;
  byUrl: Map<string, CutAggregation>;
  byChannelId: Map<string, CutAggregation>;
}> {
  const byStreamKey = new Map<string, CutAggregation>();
  const byUrl = new Map<string, CutAggregation>();
  const byChannelId = new Map<string, CutAggregation>();

  const bump = (map: Map<string, CutAggregation>, key: string, stableMs?: number) => {
    const clean = key.trim().toLowerCase();
    if (!clean) return;
    const cur = map.get(clean) || { cuts: 0, stableDurations: [] };
    cur.cuts += 1;
    if (typeof stableMs === 'number' && stableMs > 0) {
      cur.stableDurations.push(stableMs);
    }
    map.set(clean, cur);
  };

  const pgCuts = await loadRecentStreamInterruptions(250).catch(() => null);
  if (pgCuts) {
    for (const c of pgCuts) {
      if (c.providerId && c.streamId) {
        bump(byStreamKey, `${c.providerId}:${c.streamId}`, c.stableDurationMs);
      }
      if (c.channelId) {
        bump(byChannelId, c.channelId, c.stableDurationMs);
      }
    }
  }

  const events = observability.getRecentEvents(250);
  for (const ev of events) {
    if (
      ev.message !== 'stream_sudden_stop_after_healthy' &&
      ev.message !== 'stream_playback_interrupted' &&
      ev.message !== 'channel_healthy_to_down' &&
      ev.message !== 'channel_playback_qoe_down' &&
      ev.message !== 'provider_live_resolve_failed'
    ) {
      continue;
    }
    const ctx = ev.context || {};
    const prov = typeof ctx.providerId === 'string' ? ctx.providerId : '';
    const sid = typeof ctx.streamId === 'string' ? ctx.streamId : '';
    const chId = typeof ctx.channelId === 'string' ? ctx.channelId : '';
    const url = typeof ctx.url === 'string' ? normalizeTrackUrl(ctx.url) : '';
    const stableMs =
      typeof ctx.stableDurationMs === 'number'
        ? ctx.stableDurationMs
        : typeof ctx.healthyDurationMs === 'number'
          ? ctx.healthyDurationMs
          : ev.durationMs;

    if (prov && sid) bump(byStreamKey, `${prov}:${sid}`, stableMs);
    if (url) bump(byUrl, url, stableMs);
    if (chId) bump(byChannelId, chId, stableMs);
  }

  return { byStreamKey, byUrl, byChannelId };
}

export async function getChannelBenchmarkSnapshot(): Promise<ChannelBenchmarkSnapshot> {
  const targetChannels = getTargetChannels('all');
  const priorities = getChannelTrackPriorities();
  const belixActive = isAnyBelixConnected('default');
  const cutsData = await buildCutAggregations();

  const entries: ChannelBenchmarkEntry[] = [];
  let totalTracks = 0;
  let upTracks = 0;
  let degradedTracks = 0;
  let downTracks = 0;
  let betterAlternativesCount = 0;

  for (const { channel, group } of targetChannels) {
    const rawTracks = (Array.isArray(channel.channels) ? channel.channels : []).filter(
      (tr) => !isRemovedLaligaTrackSignal(channel.id, tr)
    );
    if (rawTracks.length === 0) continue;

    // Order tracks using the live playback sort + manual override so index 0 matches active #1
    const prioritized = sortTdtTracksForProfile(
      channelHealthMonitor.prioritizeTracks(rawTracks),
      channel.id,
      { isTvClient: false, belixActive }
    );
    const manualRule = getChannelTrackPriority(channel.id);
    let orderedCurrent = prioritized;
    if (manualRule) {
      const idx = orderedCurrent.findIndex(
        (tr) =>
          normalizeTrackUrl(tr.sourceUrl) === manualRule.trackUrl &&
          tr.health?.status !== 'down' &&
          !isPromoTrapStream(tr.sourceUrl)
      );
      if (idx > 0) {
        const copy = [...orderedCurrent];
        const [picked] = copy.splice(idx, 1);
        copy.unshift(picked);
        orderedCurrent = copy;
      }
    }

    const currentPrimaryUrl = normalizeTrackUrl(orderedCurrent[0]?.sourceUrl || '');
    const trackMetrics: TrackBenchmarkMetrics[] = [];

    for (let i = 0; i < orderedCurrent.length; i += 1) {
      const tr = orderedCurrent[i];
      const cleanUrl = normalizeTrackUrl(tr.sourceUrl);
      const probe = benchmarkState.probesByUrl[cleanUrl];
      const monitorHealth = channelHealthMonitor.getTrackHealth(cleanUrl);
      const health = monitorHealth || tr.health;
      const provMeta = extractProviderMetaFromUrl(cleanUrl, tr.label);

      const provMatch = cleanUrl.match(/^\/api\/providers\/(?:stream|live)\/([^/]+)\/(?:live\/)?([^.?/]+)/i);
      const streamKey = provMatch ? `${provMatch[1].toLowerCase()}:${provMatch[2].toLowerCase()}` : '';
      const cutEntry =
        (streamKey ? cutsData.byStreamKey.get(streamKey) : undefined) ||
        cutsData.byUrl.get(cleanUrl);
      const historicalCuts = cutEntry?.cuts || 0;
      const avgStableDurationMs =
        cutEntry && cutEntry.stableDurations.length > 0
          ? Math.round(
              cutEntry.stableDurations.reduce((a, b) => a + b, 0) / cutEntry.stableDurations.length
            )
          : undefined;

      const rawStatus = probe?.status || (health?.status === 'healthy' ? 'up' : health?.status) || 'unknown';
      const status: TrackBenchmarkMetrics['status'] =
        rawStatus === 'up' || rawStatus === 'degraded' || rawStatus === 'down'
          ? rawStatus
          : 'unknown';

      const cleanLabel = String(tr.label || '').toLowerCase();
      const cleanQuality = String(tr.quality || '').toLowerCase();
      const videoCodec = probe?.videoCodec || monitorHealth?.videoCodec;
      const audioCodec = probe?.audioCodec || monitorHealth?.audioCodec;
      const audioOnly = Boolean(probe?.audioOnly ?? monitorHealth?.audioOnly);
      const qoeRebuffers = monitorHealth?.qoeRebuffers || 0;
      const qoeFailures = monitorHealth?.qoeFailures || 0;
      const isHevc =
        /\b(?:hevc|h\.?265|x265|4k|uhd|2160)\b/i.test(`${cleanQuality} ${cleanLabel}`) ||
        /^(?:hev1|hvc1)/i.test(videoCodec || '') ||
        /\/live\/ultra-vip\/(?:738727|738728|720483)\b/i.test(cleanUrl);

      const scored = scoreTrackBenchmark({
        status,
        manifestMs: probe?.manifestMs ?? health?.latencyMs,
        segmentMs: probe?.segmentMs,
        throughputKbps: probe?.throughputKbps,
        estimatedBitrateKbps: probe?.estimatedBitrateKbps,
        bufferMarginRatio: probe?.bufferMarginRatio,
        continuityProbes: probe?.continuityProbes ?? 0,
        continuityOk: probe?.continuityOk ?? 0,
        probeRounds: probe?.probeRounds,
        probeRoundsOk: probe?.probeRoundsOk,
        jitterMs: probe?.jitterMs,
        sequenceAdvanced: probe?.sequenceAdvanced,
        sequenceStalled: probe?.sequenceStalled,
        containerValid: probe?.containerValid,
        failCount: health?.failCount || 0,
        qoeRebuffers,
        qoeFailures,
        historicalCuts,
        audioOnly,
        isHevc,
        failureReason: probe?.failureReason || monitorHealth?.failureReason,
        httpStatus: probe?.httpStatus || monitorHealth?.statusCode,
        quality: tr.quality,
      });

      totalTracks += 1;
      if (status === 'up') upTracks += 1;
      else if (status === 'degraded') degradedTracks += 1;
      else if (status === 'down') downTracks += 1;

      trackMetrics.push({
        trackId: tr.id,
        label: tr.label,
        quality: tr.quality || '1080p',
        lang: tr.lang || 'ES',
        sourceUrl: cleanUrl,
        providerId: provMeta.providerId,
        providerName: provMeta.providerName,
        isCurrentPrimary: cleanUrl === currentPrimaryUrl && i === 0,
        isManualPriority: Boolean(manualRule && manualRule.trackUrl === cleanUrl),
        recommendedRank: 0,
        score: scored.score,
        status,
        httpStatus: probe?.httpStatus || monitorHealth?.statusCode,
        failureReason: probe?.failureReason || monitorHealth?.failureReason,
        manifestMs: probe?.manifestMs ?? health?.latencyMs,
        segmentMs: probe?.segmentMs,
        segmentBytes: probe?.segmentBytes,
        throughputKbps: probe?.throughputKbps,
        estimatedBitrateKbps: probe?.estimatedBitrateKbps,
        bufferMarginRatio: probe?.bufferMarginRatio,
        targetDurationSec: probe?.targetDurationSec,
        segmentCount: probe?.segmentCount,
        continuityScore: scored.continuityScore,
        continuityProbes: probe?.continuityProbes ?? 0,
        continuityOk: probe?.continuityOk ?? 0,
        probeRounds: probe?.probeRounds,
        probeRoundsOk: probe?.probeRoundsOk,
        jitterMs: probe?.jitterMs,
        p95LatencyMs: probe?.p95LatencyMs,
        sequenceAdvanced: probe?.sequenceAdvanced,
        sequenceStalled: probe?.sequenceStalled,
        containerValid: probe?.containerValid,
        failCount: health?.failCount || 0,
        qoeRebuffers,
        qoeFailures,
        historicalCuts,
        avgStableDurationMs,
        videoCodec,
        audioCodec,
        audioOnly,
        isHevc,
        verdict: scored.verdict,
        measuredAt: probe?.measuredAt || health?.checkedAt || 0,
      });
    }

    const rankedTracks = sortTracksForBenchmarkRecommendation(trackMetrics).map((tr, idx) => ({
      ...tr,
      recommendedRank: idx + 1,
    }));

    const currentPrimaryMetric =
      rankedTracks.find((t) => t.isCurrentPrimary) || rankedTracks[0];
    const recommendedMetric = rankedTracks[0];

    const chUpTracks = rankedTracks.filter((t) => t.status === 'up').length;
    const chDegTracks = rankedTracks.filter((t) => t.status === 'degraded').length;
    const chDownTracks = rankedTracks.filter((t) => t.status === 'down').length;
    const channelTotalCuts =
      rankedTracks.reduce((sum, t) => sum + t.historicalCuts, 0) ||
      cutsData.byChannelId.get(channel.id)?.cuts ||
      0;

    const latencies = rankedTracks
      .filter((t) => t.status !== 'down')
      .map((t) => t.manifestMs ?? t.segmentMs)
      .filter((n): n is number => typeof n === 'number' && n > 0);
    const bestTrackLatencyMs = latencies.length > 0 ? Math.min(...latencies) : undefined;

    const hasBetterAlternative = Boolean(
      recommendedMetric &&
        currentPrimaryMetric &&
        recommendedMetric.status === 'up' &&
        recommendedMetric.sourceUrl !== currentPrimaryMetric.sourceUrl &&
        recommendedMetric.score - currentPrimaryMetric.score >= 5
    );
    if (hasBetterAlternative) betterAlternativesCount += 1;

    entries.push({
      channelId: channel.id,
      dial: Number(channel.dial) || 999,
      name: channel.name,
      network: channel.network || '',
      category: channel.category || 'generalistas',
      group,
      currentPrimaryUrl: currentPrimaryMetric?.sourceUrl || '',
      currentPrimaryLabel: currentPrimaryMetric?.label || '',
      currentPrimaryScore: currentPrimaryMetric?.score || 0,
      recommendedUrl: recommendedMetric?.sourceUrl || '',
      recommendedLabel: recommendedMetric?.label || '',
      recommendedScore: recommendedMetric?.score || 0,
      hasBetterAlternative,
      manualPriorityUrl: manualRule?.trackUrl,
      totalTracks: rankedTracks.length,
      upTracks: chUpTracks,
      degradedTracks: chDegTracks,
      downTracks: chDownTracks,
      totalCuts: channelTotalCuts,
      bestTrackLatencyMs,
      tracks: rankedTracks,
      measuredAt: Math.max(0, ...rankedTracks.map((t) => t.measuredAt)),
    });
  }

  entries.sort((a, b) => {
    const groupOrder: Record<BenchmarkChannelGroup, number> = {
      laliga_movistar: 0,
      champions: 1,
      dazn: 2,
      tdt: 3,
    };
    const gd = groupOrder[a.group] - groupOrder[b.group];
    if (gd !== 0) return gd;
    return a.dial - b.dial;
  });

  return {
    ok: true,
    running: Boolean(runningBenchmarkPromise),
    runningGroup,
    runningMode,
    progressDone,
    progressTotal,
    lastRunAt: benchmarkState.lastRunAt,
    lastRunDurationMs: benchmarkState.lastRunDurationMs,
    lastRunGroup: benchmarkState.lastRunGroup,
    lastRunMode: benchmarkState.lastRunMode || 'standard',
    totalChannels: entries.length,
    totalTracks,
    upTracks,
    degradedTracks,
    downTracks,
    betterAlternativesCount,
    priorities,
    groupSummaries: buildGroupSummaries(entries),
    channels: entries,
  };
}

async function runConcurrentTrackPass(
  queue: Array<[string, SpanishTdtChannel['channels'][number]]>,
  onTrackDone?: () => void
): Promise<Map<string, ActiveTrackProbeResult>> {
  const results = new Map<string, ActiveTrackProbeResult>();
  const inFlightByProvider = new Map<string, number>();
  const lastFinishedByProvider = new Map<string, number>();
  const providerStats = new Map<string, { ok: number; fail: number }>();
  const deadProvidersFastSkipped = new Set<string>();
  const viewerDeferStartedAt = new Map<string, number>();
  const MAX_PER_PROVIDER = 1;
  const XTREAM_PROVIDER_COOLDOWN_MS = 1_100;
  const DIRECT_PROVIDER_COOLDOWN_MS = 220;
  const VIEWER_DEFER_MAX_WAIT_MS = 55_000;
  const DEAD_PROVIDER_FAIL_THRESHOLD = 4;
  const MAX_WORKERS = 6;
  const unprobed = new Set<number>(queue.map((_, i) => i));
  const isDirectProvider = (pId: string): boolean =>
    pId === 'external' || pId === 'dvb-es' || pId === 'official-cdn';

  const worker = async () => {
    while (unprobed.size > 0) {
      let pickedIdx: number | null = null;
      let pickedProvider = 'external';
      let fastSkipDead = false;
      const now = Date.now();

      for (const idx of unprobed) {
        const [url, tr] = queue[idx];
        const pId = extractProviderMetaFromUrl(url, tr.label).providerId;
        if (deadProvidersFastSkipped.has(pId)) {
          pickedIdx = idx;
          pickedProvider = pId;
          fastSkipDead = true;
          break;
        }
        const direct = isDirectProvider(pId);
        // Defer probing Xtream providers while a real viewer is active (up to 55s > 45s TTL)
        // instead of discarding 100+ football/TDT tracks as unknown.
        if (!direct && isProviderViewerActive(pId)) {
          const deferSince = viewerDeferStartedAt.get(pId) ?? now;
          if (!viewerDeferStartedAt.has(pId)) {
            viewerDeferStartedAt.set(pId, deferSince);
          }
          if (now - deferSince < VIEWER_DEFER_MAX_WAIT_MS) {
            continue;
          }
        } else {
          viewerDeferStartedAt.delete(pId);
        }

        const cooldownMs = direct ? DIRECT_PROVIDER_COOLDOWN_MS : XTREAM_PROVIDER_COOLDOWN_MS;
        const active = inFlightByProvider.get(pId) || 0;
        const lastDone = lastFinishedByProvider.get(pId) || 0;
        if (active < MAX_PER_PROVIDER && now - lastDone >= cooldownMs) {
          pickedIdx = idx;
          pickedProvider = pId;
          break;
        }
      }

      if (pickedIdx === null) {
        await new Promise((r) => setTimeout(r, 120));
        continue;
      }

      unprobed.delete(pickedIdx);
      const [cleanUrl, track] = queue[pickedIdx];

      if (fastSkipDead) {
        const prevHealth = channelHealthMonitor.getTrackHealth(cleanUrl);
        channelHealthMonitor.setTrackHealth(cleanUrl, {
          status: 'down',
          latencyMs: 0,
          statusCode: 503,
          failureReason: 'provider_dead_fast_skip',
          failCount: (prevHealth?.failCount || 0) + 1,
          checkedAt: Date.now(),
        });
        results.set(cleanUrl, {
          sourceUrl: cleanUrl,
          status: 'down',
          httpStatus: 503,
          failureReason: 'provider_dead_fast_skip',
          continuityProbes: 1,
          continuityOk: 0,
          audioOnly: false,
          measuredAt: Date.now(),
        });
        onTrackDone?.();
        continue;
      }

      inFlightByProvider.set(pickedProvider, (inFlightByProvider.get(pickedProvider) || 0) + 1);

      try {
        // Cap concurrent probe HTTP work through the shared benchmark
        // semaphore (keep-alive agents + max 4 in-flight probes) so deep
        // multi-pass runs never flood upstream panels/CDNs.
        const result = await withConcurrencyLimit(() => probeSingleTrackForBenchmark(track));
        results.set(cleanUrl, result);

        if (!isDirectProvider(pickedProvider) && result.failureReason !== 'viewer_active_protected') {
          const st = providerStats.get(pickedProvider) || { ok: 0, fail: 0 };
          if (result.status === 'up' || result.status === 'degraded') {
            st.ok += 1;
          } else if (result.status === 'down') {
            st.fail += 1;
          }
          providerStats.set(pickedProvider, st);

          if (
            st.ok === 0 &&
            st.fail >= DEAD_PROVIDER_FAIL_THRESHOLD &&
            !deadProvidersFastSkipped.has(pickedProvider)
          ) {
            deadProvidersFastSkipped.add(pickedProvider);
            // Immediately trip provider circuit breaker so live viewers skip dead 0%-up panels in 0ms
            for (let t = 0; t < 3; t += 1) {
              recordProviderOutcome(pickedProvider, false, result.manifestMs || 800, 'audit_provider_dead');
              recordProviderOutcome(
                `${pickedProvider}:live`,
                false,
                result.manifestMs || 800,
                'audit_provider_dead'
              );
            }
          }
        }
      } finally {
        lastFinishedByProvider.set(pickedProvider, Date.now());
        onTrackDone?.();
        const cur = inFlightByProvider.get(pickedProvider) || 1;
        if (cur <= 1) inFlightByProvider.delete(pickedProvider);
        else inFlightByProvider.set(pickedProvider, cur - 1);
      }
    }
  };

  const workers: Promise<void>[] = [];
  const count = Math.min(MAX_WORKERS, Math.max(1, queue.length));
  for (let i = 0; i < count; i += 1) {
    workers.push(worker());
  }
  if (queue.length > 0) {
    await Promise.all(workers);
  }
  return results;
}

function aggregateDeepProbeRounds(
  cleanUrl: string,
  passes: ActiveTrackProbeResult[]
): ActiveTrackProbeResult {
  const okPasses = passes.filter((p) => p.status !== 'down');
  const first = passes[0];
  const last = passes[passes.length - 1];
  const primary = okPasses[okPasses.length - 1] || last || first;

  const manifestSamples = passes
    .map((p) => p.manifestMs)
    .filter((n): n is number => typeof n === 'number' && n > 0);
  const segSamples = okPasses
    .map((p) => p.segmentMs)
    .filter((n): n is number => typeof n === 'number' && n > 0);
  const throughputSamples = okPasses
    .map((p) => p.throughputKbps)
    .filter((n): n is number => typeof n === 'number' && n > 0);
  const marginSamples = okPasses
    .map((p) => p.bufferMarginRatio)
    .filter((n): n is number => typeof n === 'number' && n > 0);

  const avg = (arr: number[]): number | undefined =>
    arr.length > 0 ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : undefined;

  const manifestStats = computeLatencyJitterAndP95(manifestSamples);
  const segStats = computeLatencyJitterAndP95(segSamples);
  const realJitterMs = Math.max(manifestStats.jitterMs, segStats.jitterMs);

  let sequenceAdvanced: boolean | null = null;
  let sequenceStalled = false;
  if (okPasses.length >= 2) {
    const firstOk = okPasses[0];
    const lastOk = okPasses[okPasses.length - 1];
    const elapsedBetweenMs = lastOk.measuredAt - firstOk.measuredAt;
    const seqChanged =
      typeof firstOk.mediaSequence === 'number' &&
      typeof lastOk.mediaSequence === 'number' &&
      lastOk.mediaSequence > firstOk.mediaSequence;
    const tailChanged =
      Boolean(firstOk.tailSegmentUri) &&
      Boolean(lastOk.tailSegmentUri) &&
      firstOk.tailSegmentUri !== lastOk.tailSegmentUri;

    if (seqChanged || tailChanged) {
      sequenceAdvanced = true;
    } else if (
      elapsedBetweenMs >= 3200 &&
      (typeof firstOk.mediaSequence === 'number' || Boolean(firstOk.tailSegmentUri))
    ) {
      sequenceAdvanced = false;
      sequenceStalled = true;
    }
  }

  const totalContProbes = passes.reduce((s, p) => s + (p.continuityProbes || 0), 0);
  const totalContOk = passes.reduce((s, p) => s + (p.continuityOk || 0), 0);

  const roundsOk = okPasses.length;
  const totalRounds = passes.length;
  const containerValid =
    okPasses.length > 0 ? okPasses.every((p) => p.containerValid !== false) : first?.containerValid;

  const effectiveStatus: 'up' | 'degraded' | 'down' =
    roundsOk === 0
      ? 'down'
      : sequenceStalled || roundsOk < totalRounds || primary.audioOnly || containerValid === false
        ? 'degraded'
        : 'up';

  return {
    ...primary,
    sourceUrl: cleanUrl,
    status: effectiveStatus,
    manifestMs: avg(manifestSamples) ?? primary.manifestMs,
    segmentMs: avg(segSamples) ?? primary.segmentMs,
    throughputKbps: avg(throughputSamples) ?? primary.throughputKbps,
    bufferMarginRatio:
      marginSamples.length > 0
        ? Number((marginSamples.reduce((a, b) => a + b, 0) / marginSamples.length).toFixed(2))
        : primary.bufferMarginRatio,
    continuityProbes: totalContProbes,
    continuityOk: totalContOk,
    probeRounds: totalRounds,
    probeRoundsOk: roundsOk,
    jitterMs: realJitterMs,
    p95LatencyMs: manifestStats.p95LatencyMs,
    sequenceAdvanced,
    sequenceStalled,
    containerValid,
    measuredAt: Date.now(),
  };
}

export async function runChannelQualityBenchmark(options?: {
  group?: BenchmarkChannelGroup | 'all';
  channelId?: string;
  mode?: BenchmarkRunMode;
}): Promise<ChannelBenchmarkSnapshot> {
  if (runningBenchmarkPromise) {
    return runningBenchmarkPromise;
  }

  const group: BenchmarkChannelGroup | 'all' = options?.group || 'all';
  const mode: BenchmarkRunMode = options?.mode === 'deep' ? 'deep' : 'standard';
  const channelIdFilter = String(options?.channelId || '').trim().toLowerCase();

  const execute = async (): Promise<ChannelBenchmarkSnapshot> => {
    const startedAt = Date.now();
    runningGroup = group;
    runningMode = mode;
    progressDone = 0;

    let targets = getTargetChannels(group);
    if (channelIdFilter) {
      targets = targets.filter((t) => t.channel.id.toLowerCase() === channelIdFilter);
    }

    const uniqueTrackMap = new Map<string, SpanishTdtChannel['channels'][number]>();
    for (const { channel } of targets) {
      for (const tr of channel.channels || []) {
        if (isRemovedLaligaTrackSignal(channel.id, tr)) continue;
        const cleanUrl = normalizeTrackUrl(tr.sourceUrl);
        if (!cleanUrl || uniqueTrackMap.has(cleanUrl)) continue;
        uniqueTrackMap.set(cleanUrl, tr);
      }
    }

    const queue = Array.from(uniqueTrackMap.entries());
    progressTotal = queue.length;

    const pass1Results = await runConcurrentTrackPass(queue, () => {
      progressDone += 1;
    });

    for (const [cleanUrl, res] of pass1Results.entries()) {
      benchmarkState.probesByUrl[cleanUrl] = res;
    }

    if (mode === 'deep' && queue.length > 0) {
      // Only perform timed multi-round endurance passes on tracks that responded in pass 1
      const activeQueue = queue.filter(([url]) => {
        const r = pass1Results.get(url);
        return r && r.status !== 'down';
      });

      if (activeQueue.length > 0) {
        progressTotal = queue.length + activeQueue.length * 2;

        await new Promise((r) => setTimeout(r, 2400));
        const pass2Results = await runConcurrentTrackPass(activeQueue, () => {
          progressDone += 1;
        });

        await new Promise((r) => setTimeout(r, 2400));
        const pass3Results = await runConcurrentTrackPass(activeQueue, () => {
          progressDone += 1;
        });

        for (const [cleanUrl] of activeQueue) {
          const passes = [
            pass1Results.get(cleanUrl),
            pass2Results.get(cleanUrl),
            pass3Results.get(cleanUrl),
          ].filter((p): p is ActiveTrackProbeResult => Boolean(p));

          if (passes.length >= 2) {
            benchmarkState.probesByUrl[cleanUrl] = aggregateDeepProbeRounds(cleanUrl, passes);
          }
        }
      }
    }

    benchmarkState.lastRunAt = Date.now();
    benchmarkState.lastRunDurationMs = benchmarkState.lastRunAt - startedAt;
    benchmarkState.lastRunGroup = group;
    benchmarkState.lastRunMode = mode;

    await persistBenchmarkState();
    return getChannelBenchmarkSnapshot();
  };

  runningBenchmarkPromise = execute().finally(() => {
    runningBenchmarkPromise = null;
    runningGroup = null;
    runningMode = null;
  });
  return runningBenchmarkPromise;
}

export function isChannelBenchmarkRunning(): boolean {
  return Boolean(runningBenchmarkPromise);
}

export interface BenchmarkTrackScoreHint {
  status: 'up' | 'degraded' | 'down' | 'unknown';
  manifestMs?: number;
  segmentMs?: number;
  throughputKbps?: number;
  measuredAt: number;
  failureReason?: string;
}

export function getBenchmarkTrackScoreHint(
  sourceUrl: string,
  maxAgeMs = 6 * 60 * 60 * 1000
): BenchmarkTrackScoreHint | null {
  const cleanUrl = normalizeTrackUrl(sourceUrl);
  if (!cleanUrl) return null;
  const probe = benchmarkState.probesByUrl[cleanUrl];
  if (!probe || !probe.measuredAt) return null;
  if (Date.now() - probe.measuredAt > maxAgeMs) return null;
  return {
    status: probe.status,
    manifestMs: probe.manifestMs,
    segmentMs: probe.segmentMs,
    throughputKbps: probe.throughputKbps,
    measuredAt: probe.measuredAt,
    failureReason: probe.failureReason,
  };
}

export function getLastBenchmarkRunTimestamp(): number | null {
  return benchmarkState.lastRunAt;
}

export function getBenchmarkDirInfo(): string {
  return ENV.dataDir;
}
