import { streamingFetch } from '../utils/tlsFetch.ts';
import { isAnyBelixConnected, resolveBelixManifest } from './belix/belixXtreamClient.ts';
import {
  fetchProviderOpaqueSegment,
  isKnownDeadOrBrokenProviderStream,
  isProviderViewerActive,
  resolveProviderLiveManifest,
  resolveProviderSubPlaylist,
  wasProviderSkippedActiveViewer,
} from './providers/xtreamMultiProviderService.ts';

export { isKnownDeadOrBrokenProviderStream, isProviderViewerActive, wasProviderSkippedActiveViewer };
import { isDvbUpstreamCoolingDown } from '../routes/proxies/dvbTranscoder.ts';
import { classifyStreamErrorReason } from '../routes/proxies/proxyUtils.ts';
import { canAttemptProvider, isProviderCircuitOpen, recordProviderOutcome } from './providerCircuitBreaker.ts';
import { enforceRangePolicy } from '../routes/proxies/domainHeaderProfiles.ts';
import {
  fetchFutbolVivoSegment,
  resolveFutbolVivoManifest,
  resolveFutbolVivoSubPlaylist,
} from './futbolVivoService.ts';
import { isPromoTrapStream, quarantinePromoTrapStream } from './streamStabilityTracker.ts';

export type ChannelHealthStatus = 'up' | 'degraded' | 'down' | 'unknown';

export interface TrackHealthInfo {
  status: ChannelHealthStatus;
  latencyMs?: number;
  failCount?: number;
  checkedAt?: number;
  statusCode?: number;
  failureReason?: string;
  qoeRebuffers?: number;
  qoeFailures?: number;
  hasVideo?: boolean;
  audioOnly?: boolean;
  videoCodec?: string;
  audioCodec?: string;
}

export interface HlsCodecInspection {
  hasCodecAttr: boolean;
  hasVideo: boolean;
  hasAudio: boolean;
  audioOnly: boolean;
  isVodEnded: boolean;
  videoCodec?: string;
  audioCodec?: string;
}

export function inspectHlsCodecManifest(manifestText: string): HlsCodecInspection {
  const text = String(manifestText || '');
  const isVodEnded = /#EXT-X-ENDLIST/i.test(text);
  const codecsMatches = Array.from(text.matchAll(/CODECS="([^"]+)"/gi));
  if (codecsMatches.length === 0) {
    return {
      hasCodecAttr: false,
      hasVideo: true,
      hasAudio: true,
      audioOnly: false,
      isVodEnded,
    };
  }

  let videoCodec: string | undefined;
  let audioCodec: string | undefined;
  for (const match of codecsMatches) {
    const tokens = match[1].split(',').map((t) => t.trim()).filter(Boolean);
    for (const token of tokens) {
      if (!videoCodec && /^(avc1|hev1|hvc1|vp09|vp9|vp8|av01|mp4v)/i.test(token)) {
        videoCodec = token;
      } else if (!audioCodec && /^(mp4a|ec-3|ac-3|opus|flac|vorbis)/i.test(token)) {
        audioCodec = token;
      }
    }
  }

  const hasVideo = Boolean(videoCodec);
  const hasAudio = Boolean(audioCodec);
  return {
    hasCodecAttr: true,
    hasVideo,
    hasAudio,
    audioOnly: !hasVideo && hasAudio,
    isVodEnded,
    ...(videoCodec ? { videoCodec } : {}),
    ...(audioCodec ? { audioCodec } : {}),
  };
}

export interface ChannelHealthSummary {
  bestStatus: ChannelHealthStatus;
  upCount: number;
  totalCount: number;
  bestLatencyMs?: number;
}

export interface HealthProbeTrack {
  id: string;
  label: string;
  lang: string;
  quality?: string;
  sourceUrl: string;
  referer?: string;
  resolverType?: string;
  resolvedStreamUrl?: string;
  health?: Omit<TrackHealthInfo, 'status'> & { status: ChannelHealthStatus | 'healthy' };
}

export interface HealthProbeChannel<T extends HealthProbeTrack = HealthProbeTrack> {
  id: string;
  name?: string;
  title?: string;
  category?: string;
  channels: T[];
  healthSummary?: Omit<Partial<ChannelHealthSummary>, 'bestStatus'> & {
    bestStatus?: ChannelHealthStatus | 'healthy';
    status?: ChannelHealthStatus | 'healthy';
  };
}

const DEFAULT_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const TDT_DVB_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36';

export const STATUS_RANK: Record<ChannelHealthStatus, number> = {
  up: 0,
  degraded: 1,
  unknown: 2,
  down: 3,
};

export const DEGRADED_LATENCY_MS = 2600;
export const PROBE_TIMEOUT_MS = 3000;
export const DEFAULT_STALE_MS = 150_000;

export function normalizeTrackUrl(sourceUrl: string): string {
  return String(sourceUrl || '')
    .trim()
    .replace(/[?&]profile=(hd|fast)\b/gi, '');
}

export function isSharedCdnOrMultiTenantHost(hostname: string): boolean {
  const h = String(hostname || '').toLowerCase();
  return (
    h.endsWith('.easybroadcast.io') ||
    h === 'easybroadcast.io' ||
    h.endsWith('.jmp2.uk') ||
    h === 'jmp2.uk' ||
    h.endsWith('.amagi.tv') ||
    h === 'amagi.tv' ||
    h.endsWith('.gestec-video.com') ||
    h === 'gestec-video.com' ||
    h.endsWith('.akamaized.net') ||
    h.endsWith('.akamaihd.net') ||
    h.endsWith('.cloudfront.net') ||
    h.endsWith('.fastly.net') ||
    h.endsWith('rtve.es') ||
    h.endsWith('3catdirectes.cat') ||
    h.endsWith('eitb.eus') ||
    h.endsWith('cdnmedia.tv') ||
    h.endsWith('tv5monde.com') ||
    h.endsWith('xurvani.cfd') ||
    h.endsWith('emisoras.tv') ||
    h.endsWith('tuyapro.es')
  );
}

export function resolveProbeCircuitBucket(cleanUrl: string): string {
  try {
    const parsedUrl = new URL(cleanUrl);
    const host = parsedUrl.hostname.toLowerCase();
    if (isSharedCdnOrMultiTenantHost(host)) {
      // Multi-tenant CDNs host dozens of independent channels under shared prefixes like
      // /abr_corp/<channel>/playlist.m3u8 or /rtvesec/<channel>/<channel>_main.m3u8.
      // Scope to up to 2 path segments so 1 geo-blocked or offline channel never trips siblings.
      const segments = parsedUrl.pathname
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean);
      const scope = segments.slice(0, 2).join('/') || 'root';
      return `probe:${host}:${scope}`;
    }
    return `probe:${host}`;
  } catch {
    return '';
  }
}

export function unwrapProxyTargetUrl(sourceUrl: string): string {
  const clean = normalizeTrackUrl(sourceUrl);
  if (clean.startsWith('/api/hls-proxy') || clean.startsWith('/api/dvb-live')) {
    try {
      const inner = new URL(clean, 'http://localhost').searchParams.get('url');
      if (inner) return normalizeTrackUrl(inner);
    } catch {
      // ignore parse errors
    }
  }
  return clean;
}

function resolveUpstreamReferer(urlStr: string, explicitReferer?: string): string {
  const cleanExplicit = String(explicitReferer || '').trim();
  if (/^https?:\/\//i.test(cleanExplicit)) return cleanExplicit;
  try {
    const u = new URL(urlStr);
    if (/(\.|^)stmify\.com$/i.test(u.hostname)) return 'https://stmify.com/';
    if (/(\.|^)footunder\.online$/i.test(u.hostname)) return 'https://footunder.online/';
    return `${u.origin}/`;
  } catch {
    return '';
  }
}

export type FetchLike = (
  input: string | URL,
  init?: RequestInit
) => Promise<{
  ok: boolean;
  status: number;
  text: () => Promise<string>;
  body?: { cancel?: () => Promise<void> } | null;
}>;

async function raceWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback: T
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), Math.max(1, timeoutMs));
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function probeChannelTrack(
  track: Pick<HealthProbeTrack, 'sourceUrl' | 'resolverType' | 'referer'>,
  options?: {
    timeoutMs?: number;
    fetchImpl?: FetchLike;
    previous?: TrackHealthInfo;
    belixConnected?: boolean;
    signal?: AbortSignal;
  }
): Promise<TrackHealthInfo> {
  const cleanUrl = normalizeTrackUrl(track.sourceUrl);
  const now = Date.now();
  const prevFails = options?.previous?.failCount || 0;

  if (isPromoTrapStream(cleanUrl)) {
    return {
      status: 'down',
      statusCode: 410,
      failureReason: 'promo_trap_1001',
      latencyMs: 0,
      checkedAt: now,
      failCount: prevFails + 1,
    };
  }

  if (cleanUrl.startsWith('/api/belix/stream/')) {
    const belixId = cleanUrl.replace(/^\/api\/belix\/stream\//i, '').replace(/\.m3u8$/i, '').trim();
    if (isPromoTrapStream(`belix:${belixId}`) || isPromoTrapStream(cleanUrl)) {
      return {
        status: 'down',
        statusCode: 410,
        failureReason: 'promo_trap_1001',
        latencyMs: 0,
        checkedAt: now,
        failCount: prevFails + 1,
      };
    }
    const belixReady = options?.belixConnected ?? isAnyBelixConnected();
    if (!belixReady) {
      return { status: 'down', statusCode: 503, latencyMs: 0, checkedAt: now, failCount: prevFails + 1 };
    }
    const streamId = belixId;
    const belixCacheWindowMs = options?.previous?.status === 'up' ? 90_000 : 45_000;
    if (
      options?.previous?.checkedAt &&
      now - options.previous.checkedAt < belixCacheWindowMs &&
      typeof options.previous.latencyMs === 'number'
    ) {
      // A cached result must retain its original observation time.
      return { ...options.previous };
    }
    if (options?.fetchImpl) {
      return { status: 'up', latencyMs: options?.previous?.latencyMs ?? 650, checkedAt: now, failCount: 0 };
    }
    if (isProviderViewerActive('belix')) {
      return options?.previous
        ? { ...options.previous }
        : { status: 'unknown', checkedAt: now, failCount: prevFails };
    }
    const probeStart = Date.now();
    try {
      const res = await resolveBelixManifest(streamId, '', 'health_probe', '', {
        allowDvbTranscode: false,
        maxBudgetMs: Math.min(5_500, Math.max(4_500, options?.timeoutMs ?? 5_500)),
        isBackgroundProbe: true,
      });
      const probeLat = Math.max(1, Date.now() - probeStart);
      if (res && res.length > 20) {
        return {
          status: probeLat <= DEGRADED_LATENCY_MS ? 'up' : 'degraded',
          latencyMs: probeLat,
          statusCode: 200,
          checkedAt: now,
          failCount: 0,
          qoeFailures: 0,
        };
      }
    } catch {
      // stream unavailable
    }
    if (isProviderViewerActive('belix')) {
      return options?.previous
        ? { ...options.previous }
        : { status: 'unknown', checkedAt: now, failCount: prevFails };
    }
    return {
      status: 'down',
      statusCode: 503,
      failureReason: 'belix_manifest_unavailable',
      latencyMs: Math.max(1, Date.now() - probeStart),
      checkedAt: now,
      failCount: prevFails + 1,
    };
  }

  const fvMatch = cleanUrl.match(/^\/api\/futbolvivo\/live\/([a-zA-Z0-9_-]{8,64})(?:\.m3u8)?/i);
  if (fvMatch) {
    const fvCacheWindowMs = options?.previous?.status === 'up' ? 90_000 : 45_000;
    if (
      options?.previous?.checkedAt &&
      now - options.previous.checkedAt < fvCacheWindowMs &&
      typeof options.previous.latencyMs === 'number'
    ) {
      return { ...options.previous };
    }
    const t0 = Date.now();
    const probeBudget = options?.timeoutMs ?? 3800;
    try {
      let manifest = await raceWithTimeout(
        resolveFutbolVivoManifest(fvMatch[1]),
        probeBudget,
        null
      );
      if (!manifest || !manifest.includes('#EXTM3U')) {
        return {
          status: 'down',
          latencyMs: Math.max(1, Date.now() - t0),
          statusCode: 503,
          failureReason: 'futbolvivo_manifest_unavailable',
          failCount: prevFails + 1,
          checkedAt: Date.now(),
        };
      }
      if (manifest.includes('#EXT-X-STREAM-INF')) {
        const subMatch = manifest.match(/\/api\/futbolvivo\/sub\/([a-zA-Z0-9_-]+)\.m3u8/i);
        if (!subMatch?.[1]) {
          return {
            status: 'down',
            latencyMs: Math.max(1, Date.now() - t0),
            statusCode: 502,
            failureReason: 'futbolvivo_sub_unreachable',
            failCount: prevFails + 1,
            checkedAt: Date.now(),
          };
        }
        const sub = await Promise.race([
          resolveFutbolVivoSubPlaylist(subMatch[1]),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 2400)),
        ]);
        if (!sub || !sub.includes('#EXTM3U')) {
          return {
            status: 'down',
            latencyMs: Math.max(1, Date.now() - t0),
            statusCode: 502,
            failureReason: 'futbolvivo_sub_unreachable',
            failCount: prevFails + 1,
            checkedAt: Date.now(),
          };
        }
        manifest = sub;
      }
      const segMatch = manifest.match(/\/api\/futbolvivo\/seg\/([a-zA-Z0-9_-]+)\.[a-z0-9]+/i);
      if (!segMatch?.[1] && !/#EXTINF:/i.test(manifest)) {
        return {
          status: 'down',
          latencyMs: Math.max(1, Date.now() - t0),
          statusCode: 502,
          failureReason: 'futbolvivo_empty_playlist',
          failCount: prevFails + 1,
          checkedAt: Date.now(),
        };
      }
      if (!options?.fetchImpl && segMatch?.[1]) {
        const seg = await Promise.race([
          fetchFutbolVivoSegment(segMatch[1]),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 3200)),
        ]);
        if (!seg || !seg.buffer || seg.buffer.length < 188) {
          return {
            status: 'down',
            latencyMs: Math.max(1, Date.now() - t0),
            statusCode: 502,
            failureReason: 'futbolvivo_segment_unavailable',
            failCount: prevFails + 1,
            checkedAt: Date.now(),
          };
        }
        const headText = seg.buffer
          .subarray(0, Math.min(64, seg.buffer.length))
          .toString('utf8')
          .trimStart()
          .toLowerCase();
        if (headText.startsWith('<!doc') || headText.startsWith('<html') || headText.startsWith('{"')) {
          return {
            status: 'down',
            latencyMs: Math.max(1, Date.now() - t0),
            statusCode: 502,
            failureReason: 'futbolvivo_segment_html_error',
            failCount: prevFails + 1,
            checkedAt: Date.now(),
          };
        }
      }
      const codecInfo = inspectHlsCodecManifest(manifest);
      const latencyMs = Math.max(1, Date.now() - t0);
      return {
        status: codecInfo.audioOnly
          ? 'degraded'
          : latencyMs <= DEGRADED_LATENCY_MS
            ? 'up'
            : 'degraded',
        latencyMs,
        statusCode: 200,
        failCount: 0,
        hasVideo: codecInfo.hasVideo,
        audioOnly: codecInfo.audioOnly,
        videoCodec: codecInfo.videoCodec || 'h264',
        audioCodec: codecInfo.audioCodec || 'aac',
        checkedAt: Date.now(),
      };
    } catch {
      return {
        status: 'down',
        latencyMs: Math.max(1, Date.now() - t0),
        statusCode: 503,
        failureReason: 'futbolvivo_probe_error',
        failCount: prevFails + 1,
        checkedAt: Date.now(),
      };
    }
  }

  if (/^\/api\/(?:xtream\/stream\/|providers\/(?:stream|live)\/[^/]+\/|stream\b)/i.test(cleanUrl)) {
    const providerCacheWindowMs = options?.previous?.status === 'up' ? 90_000 : 45_000;
    if (
      options?.previous?.checkedAt &&
      now - options.previous.checkedAt < providerCacheWindowMs &&
      typeof options.previous.latencyMs === 'number'
    ) {
      return { ...options.previous };
    }

    const verifyProviderManifestPlayable = async (
      manifest: string,
      t0: number,
      segTimeoutMs: number
    ): Promise<TrackHealthInfo> => {
      let mediaManifest = manifest;
      if (mediaManifest.includes('#EXT-X-STREAM-INF')) {
        const subMatch = mediaManifest.match(/\/api\/providers\/sub\/([a-f0-9]+)\.m3u8/i);
        if (subMatch?.[1]) {
          const subManifest = await raceWithTimeout(
            resolveProviderSubPlaylist(subMatch[1], '', { markViewerActive: false }).catch(() => null),
            Math.min(2500, segTimeoutMs),
            null
          );
          if (subManifest && subManifest.includes('#EXTM3U')) {
            mediaManifest = subManifest;
          } else {
            return {
              status: 'down',
              latencyMs: Math.max(1, Date.now() - t0),
              statusCode: 502,
              failureReason: 'provider_sub_unreachable',
              failCount: prevFails + 1,
              checkedAt: Date.now(),
            };
          }
        }
      }

      if (!/\/api\/dvb-live\//i.test(mediaManifest)) {
        const segMatch = mediaManifest.match(/\/api\/providers\/seg\/([a-f0-9]+)\.[a-z0-9]+/i);
        if (segMatch?.[1]) {
          const seg = await raceWithTimeout(
            fetchProviderOpaqueSegment(segMatch[1], 'bytes=0-4095', {
              maxBytes: 4096,
              timeoutMs: segTimeoutMs,
              skipCurl: true,
            }).catch(() => null),
            segTimeoutMs + 100,
            null
          );
          const validSeg = Boolean(seg && seg.buffer && seg.buffer.length >= 188);
          if (!validSeg) {
            return {
              status: 'down',
              latencyMs: Math.max(1, Date.now() - t0),
              statusCode: 502,
              failureReason: 'provider_segment_unreachable',
              failCount: prevFails + 1,
              checkedAt: Date.now(),
            };
          }
          const headText = seg!.buffer
            .subarray(0, Math.min(64, seg!.buffer.length))
            .toString('utf8')
            .trimStart()
            .toLowerCase();
          if (headText.startsWith('<!doc') || headText.startsWith('<html') || headText.startsWith('{"')) {
            return {
              status: 'down',
              latencyMs: Math.max(1, Date.now() - t0),
              statusCode: 502,
              failureReason: 'provider_segment_html_error',
              failCount: prevFails + 1,
              checkedAt: Date.now(),
            };
          }
        }
      }

      const latencyMs = Math.max(1, Date.now() - t0);
      return {
        status: latencyMs <= DEGRADED_LATENCY_MS ? 'up' : 'degraded',
        latencyMs,
        statusCode: 200,
        failCount: 0,
        checkedAt: Date.now(),
      };
    };

    const provMatch = cleanUrl.match(/^\/api\/providers\/(?:stream|live)\/([^/]+)\/(?:live\/)?([^.?/]+)/i);
    if (provMatch) {
      const targetProviderId = decodeURIComponent(provMatch[1]);
      const targetStreamId = decodeURIComponent(provMatch[2]);
      const streamKey = `${targetProviderId}:${targetStreamId}`;
      if (!options?.fetchImpl && isKnownDeadOrBrokenProviderStream(targetProviderId, targetStreamId)) {
        return {
          status: 'down',
          latencyMs: 0,
          statusCode: 404,
          failureReason: 'provider_stream_offline',
          failCount: Math.max(12, prevFails + 1),
          checkedAt: now,
        };
      }
      if (
        !options?.fetchImpl &&
        (isProviderViewerActive(targetProviderId) ||
          wasProviderSkippedActiveViewer(streamKey) ||
          isProviderCircuitOpen(targetProviderId) ||
          isProviderCircuitOpen(`${targetProviderId}:live`))
      ) {
        return options?.previous
          ? { ...options.previous }
          : { status: 'unknown', checkedAt: now, failCount: prevFails };
      }
      const t0 = Date.now();
      const probeBudget = options?.timeoutMs ?? 3600;
      const manifest = await raceWithTimeout(
        resolveProviderLiveManifest(targetProviderId, targetStreamId, '', {
          allowDvbTranscode: false,
          maxBudgetMs: probeBudget,
          isBackgroundProbe: true,
        }).catch(() => null),
        probeBudget + 150,
        null
      );
      if (manifest && manifest.includes('#EXTM3U')) {
        if (options?.fetchImpl) {
          const latencyMs = Math.max(1, Date.now() - t0);
          return {
            status: latencyMs <= DEGRADED_LATENCY_MS ? 'up' : 'degraded',
            latencyMs,
            statusCode: 200,
            failCount: 0,
            checkedAt: Date.now(),
          };
        }
        return verifyProviderManifestPlayable(manifest, t0, 2800);
      }
      const wasSkippedOrProtected =
        wasProviderSkippedActiveViewer(streamKey) ||
        isProviderViewerActive(targetProviderId) ||
        isProviderCircuitOpen(targetProviderId) ||
        isProviderCircuitOpen(`${targetProviderId}:live`);
      if (wasSkippedOrProtected) {
        return options?.previous
          ? { ...options.previous }
          : { status: 'unknown', latencyMs: options?.previous?.latencyMs, checkedAt: now, failCount: prevFails };
      }
      return {
        status: 'down',
        latencyMs: Math.max(1, Date.now() - t0),
        statusCode: 503,
        failureReason: 'provider_manifest_unavailable',
        failCount: prevFails + 1,
        checkedAt: Date.now(),
      };
    }

    let streamId = '';
    let providerId = 'primary';
    try {
      const parsed = new URL(cleanUrl, 'http://localhost');
      const mediaType = (parsed.searchParams.get('type') || 'live').toLowerCase();
      if (mediaType !== 'live') {
        return { status: 'unknown', checkedAt: now, failCount: prevFails };
      }
      if (cleanUrl.startsWith('/api/xtream/stream/')) {
        streamId = parsed.pathname.split('/').pop()?.replace(/\.m3u8$/i, '') || '';
      } else {
        streamId = (parsed.searchParams.get('id') || '').replace(/\.m3u8$/i, '').trim();
      }
      providerId = parsed.searchParams.get('provider') || 'primary';
    } catch {
      streamId = '';
    }
    if (!streamId) {
      return { status: 'unknown', checkedAt: now, failCount: prevFails };
    }
    const streamKey = `${providerId}:${streamId}`;
    if (
      !options?.fetchImpl &&
      (isProviderViewerActive(providerId) ||
        wasProviderSkippedActiveViewer(streamKey) ||
        isProviderCircuitOpen(providerId) ||
        isProviderCircuitOpen(`${providerId}:live`))
    ) {
      return options?.previous
        ? { ...options.previous }
        : { status: 'unknown', checkedAt: now, failCount: prevFails };
    }
    const t0 = Date.now();
    const probeBudget = options?.timeoutMs ?? 3400;
    const manifest = await raceWithTimeout(
      resolveProviderLiveManifest(providerId, streamId, '', {
        allowDvbTranscode: false,
        maxBudgetMs: probeBudget,
        isBackgroundProbe: true,
      }).catch(() => null),
      probeBudget + 150,
      null
    );
    if (manifest && manifest.includes('#EXTM3U')) {
      if (options?.fetchImpl) {
        const latencyMs = Math.max(1, Date.now() - t0);
        return {
          status: latencyMs <= DEGRADED_LATENCY_MS ? 'up' : 'degraded',
          latencyMs,
          statusCode: 200,
          failCount: 0,
          checkedAt: Date.now(),
        };
      }
      return verifyProviderManifestPlayable(manifest, t0, 2800);
    }
    const wasSkippedOrProtected =
      wasProviderSkippedActiveViewer(streamKey) ||
      isProviderViewerActive(providerId) ||
      isProviderCircuitOpen(providerId) ||
      isProviderCircuitOpen(`${providerId}:live`);
    if (wasSkippedOrProtected) {
      return options?.previous
        ? { ...options.previous }
        : { status: 'unknown', latencyMs: options?.previous?.latencyMs, checkedAt: now, failCount: prevFails };
    }
    return {
      status: 'down',
      latencyMs: Math.max(1, Date.now() - t0),
      statusCode: 503,
      failureReason: 'provider_manifest_unavailable',
      failCount: prevFails + 1,
      checkedAt: Date.now(),
    };
  }

  const effectiveTargetUrl = unwrapProxyTargetUrl(cleanUrl);
  if (effectiveTargetUrl.includes('90.163.85.113:8093') && isDvbUpstreamCoolingDown(effectiveTargetUrl)) {
    return { status: 'down', statusCode: 502, latencyMs: 0, checkedAt: now, failCount: prevFails + 1 };
  }

  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
    return { status: 'unknown', checkedAt: now, failCount: prevFails };
  }

  const isProbableResolver =
    track.resolverType === 'tdt_hls' ||
    track.resolverType === 'direct_hls' ||
    track.resolverType === 'sports_channel' ||
    track.resolverType === 'web_embed' ||
    /\.m3u8(\?|$)/i.test(cleanUrl);

  if (!isProbableResolver) {
    return { status: 'unknown', checkedAt: now, failCount: prevFails };
  }

  const isHlsManifest =
    track.resolverType === 'tdt_hls' ||
    track.resolverType === 'direct_hls' ||
    /\.m3u8(\?|$)/i.test(cleanUrl);

  const isDvbHeadend = effectiveTargetUrl.includes('90.163.85.113:8093');
  if (isDvbHeadend && process.env.DISABLE_DVB_PROBE === '1' && !options?.fetchImpl) {
    return { status: 'down', latencyMs: 0, checkedAt: now, failCount: prevFails + 1 };
  }
  const timeoutMs = options?.timeoutMs ?? (isDvbHeadend ? 4500 : PROBE_TIMEOUT_MS);
  const fetchFn: FetchLike =
    options?.fetchImpl ?? ((input, init) => streamingFetch(String(input), { ...init, timeoutMs }));
  const isCnStream =
    cleanUrl.includes('74.91.26.218') ||
    cleanUrl.includes('69.30.245.50') ||
    cleanUrl.includes('120.76.248.139') ||
    cleanUrl.includes('153.0.171.163') ||
    cleanUrl.includes('223.112.114.228') ||
    cleanUrl.includes('gmxw.7766.org') ||
    cleanUrl.includes('epg.pw/stream/');
  const referer = resolveUpstreamReferer(cleanUrl, track.referer);
  const headers: Record<string, string> = {
    'User-Agent': isDvbHeadend ? TDT_DVB_UA : isCnStream ? 'okhttp/4.12.0' : DEFAULT_CHROME_UA,
    Accept: '*/*',
  };
  if (referer) {
    headers['Referer'] = referer;
    try {
      headers['Origin'] = new URL(referer).origin;
    } catch {
      // ignore invalid origin
    }
  }

  let probeHostBucket = '';
  if (!options?.fetchImpl) {
    probeHostBucket = resolveProbeCircuitBucket(cleanUrl);
    if (probeHostBucket && !canAttemptProvider(probeHostBucket)) {
      return options?.previous
        ? { ...options.previous }
        : { status: 'unknown', checkedAt: now, failCount: prevFails };
    }
  }

  const startedAt = Date.now();
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const combinedSignal = options?.signal
    ? AbortSignal.any([timeoutSignal, options.signal])
    : timeoutSignal;
  try {
    const res = await fetchFn(cleanUrl, {
      method: 'GET',
      headers,
      signal: combinedSignal,
    });
    const latencyMs = Math.max(1, Date.now() - startedAt);
    if (probeHostBucket) {
      recordProviderOutcome(probeHostBucket, res.ok || res.status === 416, latencyMs, res.ok ? undefined : `http_${res.status}`);
    }

    if (isHlsManifest) {
      if (!res.ok) {
        return {
          status: 'down',
          latencyMs,
          statusCode: res.status,
          failureReason: classifyStreamErrorReason(null, res.status),
          failCount: prevFails + 1,
          checkedAt: Date.now(),
        };
      }
      const bodyText = await res.text();
      const isPromoTrapManifest = /(?:promo[_-]?1001|channel[_-]?1001|\/1001\.ts\b)/i.test(bodyText);
      const validManifest = bodyText.includes('#EXTM3U') && !/nosignal/i.test(bodyText) && !isPromoTrapManifest;
      if (!validManifest) {
        if (isPromoTrapManifest) {
          quarantinePromoTrapStream(cleanUrl, 'manifest_promo_1001', { sourceUrl: cleanUrl });
        }
        return {
          status: 'down',
          latencyMs,
          statusCode: isPromoTrapManifest ? 410 : res.status,
          failureReason: isPromoTrapManifest
            ? 'promo_trap_1001'
            : /nosignal/i.test(bodyText)
              ? 'nosignal_placeholder'
              : 'invalid_manifest_html',
          failCount: prevFails + 1,
          checkedAt: Date.now(),
        };
      }

      const codecInfo = inspectHlsCodecManifest(bodyText);
      let effectiveStatus: ChannelHealthStatus =
        latencyMs <= DEGRADED_LATENCY_MS ? 'up' : 'degraded';
      if (codecInfo.audioOnly) {
        effectiveStatus = 'degraded';
      }

      if (!options?.fetchImpl && !isDvbHeadend) {
        // Keep deep variant + segment checks strictly inside timeoutMs so runBoundedTrackProbe
        // never hits probe_wall_timeout after the primary manifest already succeeded with HTTP 200.
        const wallDeadlineAt = startedAt + Math.max(2_400, timeoutMs - 200);
        const remainingMs = () => Math.max(0, wallDeadlineAt - Date.now());
        try {
          let mediaText = bodyText;
          let mediaBase = cleanUrl;
          if (mediaText.includes('#EXT-X-STREAM-INF') && remainingMs() >= 650) {
            const subLines = mediaText.split(/\r?\n/);
            let nextIsVar = false;
            let pickedVar = '';
            let varAttempts = 0;
            let sawExplicitVariant4xx = false;
            for (const sl of subLines) {
              if (remainingMs() < 450 || varAttempts >= 1) break;
              const st = sl.trim();
              if (!st) continue;
              if (st.startsWith('#EXT-X-STREAM-INF')) {
                nextIsVar = true;
              } else if (nextIsVar && !st.startsWith('#')) {
                nextIsVar = false;
                varAttempts += 1;
                try {
                  const candidate = new URL(st, mediaBase).href;
                  const stepTimeout = Math.max(400, Math.min(1_800, remainingMs()));
                  const vRes = await fetchFn(candidate, {
                    method: 'GET',
                    headers,
                    signal: AbortSignal.timeout(stepTimeout),
                  });
                  if (vRes.ok) {
                    const vTxt = await vRes.text();
                    if (vTxt.includes('#EXTM3U') && !/nosignal/i.test(vTxt)) {
                      mediaText = vTxt;
                      mediaBase = candidate;
                      pickedVar = candidate;
                      break;
                    }
                  } else {
                    if (vRes.status === 403 || vRes.status === 404 || vRes.status === 410) {
                      sawExplicitVariant4xx = true;
                    }
                    await vRes.body?.cancel?.().catch(() => {});
                  }
                } catch {
                  // budget exhausted; trust verified master manifest
                }
              }
            }
            if (!pickedVar && sawExplicitVariant4xx) {
              return {
                status: 'down',
                latencyMs: Math.max(latencyMs, Date.now() - startedAt),
                statusCode: 404,
                failureReason: 'sub_http_404_offline',
                failCount: prevFails + 1,
                checkedAt: Date.now(),
              };
            }
          }

          if (!mediaText.includes('#EXT-X-STREAM-INF') && remainingMs() >= 650) {
            const mLines = mediaText.split(/\r?\n/);
            let segUrl = '';
            for (let i = mLines.length - 1; i >= 0; i--) {
              const tr = mLines[i].trim();
              if (!tr || tr.startsWith('#')) continue;
              try {
                segUrl = new URL(tr, mediaBase).href;
                break;
              } catch {
                // skip
              }
            }
            if (segUrl) {
              const segStepTimeout = Math.max(400, Math.min(1_600, remainingMs()));
              const isTsSegment = /\.ts(\?|$)/i.test(segUrl);
              const rawSegHeaders: Record<string, string> = { ...headers };
              if (!isTsSegment) {
                rawSegHeaders['Range'] = 'bytes=0-4095';
              }
              const segHeaders = enforceRangePolicy(segUrl, rawSegHeaders);
              let segRes = await fetchFn(segUrl, {
                method: 'GET',
                headers: segHeaders,
                signal: AbortSignal.timeout(segStepTimeout),
              });
              let segStatus = segRes.status;
              await segRes.body?.cancel?.().catch(() => {});
              if (segStatus === 403 && remainingMs() >= 450) {
                const retryTimeout = Math.max(350, Math.min(1_200, remainingMs()));
                const retryHeaders: Record<string, string> = {
                  'User-Agent': headers['User-Agent'] || 'VLC/3.0.20 LibVLC/3.0.20',
                  Accept: '*/*',
                };
                if (headers['Referer']) {
                  retryHeaders['Referer'] = headers['Referer'];
                }
                segRes = await fetchFn(segUrl, {
                  method: 'GET',
                  headers: retryHeaders,
                  signal: AbortSignal.timeout(retryTimeout),
                });
                segStatus = segRes.status;
                await segRes.body?.cancel?.().catch(() => {});
              }
              if (!segRes.ok && segStatus !== 416) {
                return {
                  status: 'down',
                  latencyMs: Math.max(latencyMs, Date.now() - startedAt),
                  statusCode: segStatus,
                  failureReason: `seg_${classifyStreamErrorReason(null, segStatus)}`,
                  failCount: prevFails + 1,
                  checkedAt: Date.now(),
                };
              }
            } else if (!codecInfo.isVodEnded) {
              return {
                status: 'degraded',
                latencyMs,
                statusCode: res.status,
                failureReason: 'empty_playlist',
                failCount: prevFails + 1,
                checkedAt: Date.now(),
              };
            }
          }
        } catch (segErr) {
          const segReason = classifyStreamErrorReason(segErr);
          // If the master/media manifest already returned 200 OK with valid #EXTM3U, a sub-probe
          // timeout only degrades latency rather than falsely killing a healthy CDN channel.
          if (segReason === 'timeout') {
            effectiveStatus = 'degraded';
          } else {
            return {
              status: 'down',
              latencyMs: Math.max(latencyMs, Date.now() - startedAt),
              failureReason: `seg_${segReason}`,
              failCount: prevFails + 1,
              checkedAt: Date.now(),
            };
          }
        }
      }

      return {
        status: effectiveStatus,
        latencyMs,
        statusCode: res.status,
        failCount: 0,
        checkedAt: Date.now(),
        hasVideo: codecInfo.hasVideo,
        audioOnly: codecInfo.audioOnly,
        ...(codecInfo.videoCodec ? { videoCodec: codecInfo.videoCodec } : {}),
        ...(codecInfo.audioCodec ? { audioCodec: codecInfo.audioCodec } : {}),
      };
    }

    try {
      await res.body?.cancel?.();
    } catch {
      // ignore stream cancellation issues
    }
    if (res.status >= 400 || res.status === 0) {
      return {
        status: 'down',
        latencyMs,
        statusCode: res.status,
        failureReason: classifyStreamErrorReason(null, res.status),
        failCount: prevFails + 1,
        checkedAt: Date.now(),
      };
    }
    return {
      status: latencyMs <= DEGRADED_LATENCY_MS ? 'up' : 'degraded',
      latencyMs,
      statusCode: res.status,
      failCount: 0,
      checkedAt: Date.now(),
    };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const reason = classifyStreamErrorReason(err);
    if (probeHostBucket) {
      recordProviderOutcome(probeHostBucket, false, latencyMs, reason);
    }
    return {
      status: 'down',
      latencyMs,
      failureReason: reason,
      failCount: prevFails + 1,
      checkedAt: Date.now(),
    };
  }
}
