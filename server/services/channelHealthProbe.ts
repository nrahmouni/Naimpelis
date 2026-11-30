import { streamingFetch } from '../utils/tlsFetch.ts';
import { isAnyBelixConnected, probeBelixTrackHealth } from './belix/belixXtreamClient.ts';
import { isDvbUpstreamCoolingDown } from '../routes/proxies/dvbTranscoder.ts';
import { probeDvbStreamCodec } from '../routes/proxies/dvbCodecProbe.ts';
import { probeProviderLiveHealth } from './providers/xtreamMultiProviderService.ts';
import {
  extractLiveSportsHlsDirect,
  fetchSportsHtmlHop,
} from '../extractors/sportsExtractor.ts';
import { verifyM3u8AudioAndVideo } from '../extractors/h264FrameValidator.ts';

export type ChannelHealthStatus = 'up' | 'degraded' | 'down' | 'unknown';

export interface TrackHealthInfo {
  status: ChannelHealthStatus;
  latencyMs?: number;
  failCount?: number;
  checkedAt?: number;
  statusCode?: number;
  qoeRebuffers?: number;
  qoeFailures?: number;
  hasVideo?: boolean;
  hasAudio?: boolean;
  audioOnly?: boolean;
  videoCodec?: string;
  audioCodec?: string;
  width?: number;
  height?: number;
  fps?: number;
  bitrateKbps?: number;
  qualityScore?: number;
  macroblockErrors?: number;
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
  resolverType: string;
  resolvedStreamUrl?: string;
  health?: TrackHealthInfo;
}

export interface HealthProbeChannel<T extends HealthProbeTrack = HealthProbeTrack> {
  id: string;
  name?: string;
  title?: string;
  category?: string;
  channels: T[];
  healthSummary?: ChannelHealthSummary;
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

export const DEGRADED_LATENCY_MS = 1800;
export const PROBE_TIMEOUT_MS = 3500;
export const DEFAULT_STALE_MS = 150_000;

export function normalizeTrackUrl(sourceUrl: string): string {
  return String(sourceUrl || '')
    .trim()
    .replace(/[?&]profile=(hd|fast)\b/gi, '');
}

export function unwrapProxyTargetUrl(sourceUrl: string): string {
  const clean = normalizeTrackUrl(sourceUrl);
  if (clean.startsWith('/api/hls-proxy')) {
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

export async function probeChannelTrack(
  track: Pick<HealthProbeTrack, 'sourceUrl' | 'resolverType' | 'referer'>,
  options?: {
    timeoutMs?: number;
    fetchImpl?: FetchLike;
    previous?: TrackHealthInfo;
    belixConnected?: boolean;
  }
): Promise<TrackHealthInfo> {
  const cleanUrl = normalizeTrackUrl(track.sourceUrl);
  const now = Date.now();
  const prevFails = options?.previous?.failCount || 0;

  if (cleanUrl.startsWith('/api/belix/stream/')) {
    if (options?.belixConnected !== undefined || options?.fetchImpl || process.env.VITEST) {
      const belixReady = options?.belixConnected ?? isAnyBelixConnected();
      return belixReady
        ? { status: 'up', latencyMs: 650, checkedAt: now, failCount: 0 }
        : { status: 'down', statusCode: 503, latencyMs: 0, checkedAt: now, failCount: prevFails + 1 };
    }
    if (!isAnyBelixConnected()) {
      return { status: 'down', statusCode: 503, latencyMs: 0, checkedAt: now, failCount: prevFails + 1 };
    }
    const streamId = cleanUrl.replace(/^\/api\/belix\/stream\//, '').replace(/\.m3u8$/i, '');
    const probeRes = await probeBelixTrackHealth(streamId).catch(() => ({
      ok: false,
      latencyMs: Date.now() - now,
      reason: 'belix_probe_error',
      hasVideo: false,
      hasAudio: false,
    }));
    if (!probeRes.ok) {
      return {
        status: 'down',
        statusCode: 502,
        latencyMs: probeRes.latencyMs,
        failCount: prevFails + 1,
        checkedAt: Date.now(),
        hasVideo: probeRes.hasVideo,
        hasAudio: probeRes.hasAudio,
      };
    }
    return {
      status: probeRes.latencyMs > DEGRADED_LATENCY_MS ? 'degraded' : 'up',
      latencyMs: probeRes.latencyMs,
      statusCode: 200,
      failCount: 0,
      checkedAt: Date.now(),
      hasVideo: probeRes.hasVideo ?? true,
      hasAudio: probeRes.hasAudio ?? true,
    };
  }

  const providerLiveMatch = cleanUrl.match(/^\/api\/providers\/live\/([^/]+)\/([a-zA-Z0-9_-]+)/i);
  if (providerLiveMatch && !options?.fetchImpl && !process.env.VITEST) {
    const probeRes = await probeProviderLiveHealth(
      decodeURIComponent(providerLiveMatch[1]),
      decodeURIComponent(providerLiveMatch[2])
    ).catch(() => ({
      ok: false,
      latencyMs: Date.now() - now,
      reason: 'provider_probe_error',
      hasVideo: false,
      hasAudio: false,
      width: undefined,
      height: undefined,
      fps: undefined,
      bitrateKbps: undefined,
      qualityScore: undefined,
      macroblockErrors: undefined,
    }));
    if (!probeRes.ok) {
      return {
        status: 'down',
        statusCode: 502,
        latencyMs: probeRes.latencyMs,
        failCount: prevFails + 1,
        checkedAt: Date.now(),
        hasVideo: probeRes.hasVideo,
        hasAudio: probeRes.hasAudio,
        width: probeRes.width,
        height: probeRes.height,
        fps: probeRes.fps,
        bitrateKbps: probeRes.bitrateKbps,
        qualityScore: probeRes.qualityScore,
        macroblockErrors: probeRes.macroblockErrors,
      };
    }
    const degradedByQuality =
      (probeRes.qualityScore !== undefined && probeRes.qualityScore < 45) ||
      (probeRes.macroblockErrors || 0) > 0;
    return {
      status: probeRes.latencyMs > DEGRADED_LATENCY_MS || degradedByQuality ? 'degraded' : 'up',
      latencyMs: probeRes.latencyMs,
      statusCode: 200,
      failCount: 0,
      checkedAt: Date.now(),
      hasVideo: probeRes.hasVideo ?? true,
      hasAudio: probeRes.hasAudio ?? true,
      width: probeRes.width,
      height: probeRes.height,
      fps: probeRes.fps,
      bitrateKbps: probeRes.bitrateKbps,
      qualityScore: probeRes.qualityScore,
      macroblockErrors: probeRes.macroblockErrors,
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

  if (track.resolverType === 'sports_channel' && !isHlsManifest && !options?.fetchImpl && !process.env.VITEST) {
    const t0 = Date.now();
    try {
      const extracted = await extractLiveSportsHlsDirect(
        cleanUrl,
        AbortSignal.timeout(options?.timeoutMs ?? 3_800)
      );
      const latencyMs = Math.max(1, Date.now() - t0);
      if (extracted?.isBrokenGreenFeed) {
        return {
          status: 'down',
          statusCode: 422,
          latencyMs,
          failCount: prevFails + 1,
          checkedAt: Date.now(),
          hasVideo: false,
        };
      }
      if (!extracted || !extracted.streamUrl) {
        return {
          status: 'down',
          statusCode: 502,
          latencyMs,
          failCount: prevFails + 1,
          checkedAt: Date.now(),
        };
      }
      let sportsQualityMeta: Partial<TrackHealthInfo> = {};
      if (!extracted.isDirectMp4 && !extracted.verifiedClean) {
        const innerM3u = await fetchSportsHtmlHop(extracted.streamUrl, extracted.referer).catch(() => '');
        if (!innerM3u.includes('#EXTM3U')) {
          return {
            status: 'down',
            statusCode: 502,
            latencyMs: Math.max(1, Date.now() - t0),
            failCount: prevFails + 1,
            checkedAt: Date.now(),
          };
        }
        const avRes = await verifyM3u8AudioAndVideo(
          innerM3u,
          extracted.streamUrl,
          extracted.referer
        ).catch(() => ({
          ok: true,
          hasVideo: true,
          hasAudio: true,
          audible: true,
          width: undefined,
          height: undefined,
          fps: undefined,
          bitrateKbps: undefined,
          qualityScore: undefined,
          macroblockErrors: undefined,
        }));
        if (!avRes.ok) {
          return {
            status: 'down',
            statusCode: 422,
            latencyMs: Math.max(1, Date.now() - t0),
            failCount: prevFails + 1,
            checkedAt: Date.now(),
            hasVideo: avRes.hasVideo,
            hasAudio: avRes.hasAudio && avRes.audible,
            width: avRes.width,
            height: avRes.height,
            qualityScore: avRes.qualityScore,
            macroblockErrors: avRes.macroblockErrors,
          };
        }
        sportsQualityMeta = {
          width: avRes.width,
          height: avRes.height,
          fps: avRes.fps,
          bitrateKbps: avRes.bitrateKbps,
          qualityScore: avRes.qualityScore,
          macroblockErrors: avRes.macroblockErrors,
        };
      }
      const degradedSports =
        (sportsQualityMeta.qualityScore !== undefined && sportsQualityMeta.qualityScore < 45) ||
        (sportsQualityMeta.macroblockErrors || 0) > 0;
      return {
        status: latencyMs > DEGRADED_LATENCY_MS || degradedSports ? 'degraded' : 'up',
        latencyMs,
        statusCode: 200,
        failCount: 0,
        checkedAt: Date.now(),
        hasVideo: true,
        hasAudio: true,
        ...sportsQualityMeta,
      };
    } catch {
      return {
        status: 'down',
        statusCode: 502,
        latencyMs: Math.max(1, Date.now() - t0),
        failCount: prevFails + 1,
        checkedAt: Date.now(),
      };
    }
  }

  const isDvbHeadend = effectiveTargetUrl.includes('90.163.85.113:8093');
  if (isDvbHeadend && process.env.DISABLE_DVB_PROBE === '1' && !options?.fetchImpl) {
    return { status: 'down', latencyMs: 0, checkedAt: now, failCount: prevFails + 1 };
  }
  const timeoutMs = options?.timeoutMs ?? (isDvbHeadend ? 4500 : PROBE_TIMEOUT_MS);
  const fetchFn: FetchLike =
    options?.fetchImpl ?? ((input, init) => streamingFetch(String(input), { ...init, timeoutMs }));
  const isCnStream =
    cleanUrl.includes('38.75.136.137') ||
    cleanUrl.includes('63.141.230.178') ||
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

  const startedAt = Date.now();
  try {
    const res = await fetchFn(cleanUrl, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const latencyMs = Math.max(1, Date.now() - startedAt);

    if (isHlsManifest) {
      if (!res.ok) {
        return {
          status: 'down',
          latencyMs,
          statusCode: res.status,
          failCount: prevFails + 1,
          checkedAt: Date.now(),
        };
      }
      const bodyText = await res.text();
      const validManifest = bodyText.includes('#EXTM3U') && !/nosignal/i.test(bodyText);
      if (!validManifest) {
        return {
          status: 'down',
          latencyMs,
          statusCode: res.status,
          failCount: prevFails + 1,
          checkedAt: Date.now(),
        };
      }

      const codecInfo = inspectHlsCodecManifest(bodyText);
      const hasExternalAudioMedia = /#EXT-X-MEDIA:[^\r\n]*TYPE\s*=\s*AUDIO/i.test(bodyText);
      if (codecInfo.hasCodecAttr && !codecInfo.hasAudio && !hasExternalAudioMedia) {
        return {
          status: 'down',
          statusCode: 422,
          latencyMs,
          failCount: prevFails + 1,
          checkedAt: Date.now(),
          hasVideo: codecInfo.hasVideo,
          hasAudio: false,
          audioOnly: codecInfo.audioOnly,
          ...(codecInfo.videoCodec ? { videoCodec: codecInfo.videoCodec } : {}),
        };
      }

      let effectiveStatus: ChannelHealthStatus =
        latencyMs <= DEGRADED_LATENCY_MS ? 'up' : 'degraded';
      if (codecInfo.audioOnly) {
        effectiveStatus = 'degraded';
      }

      let verifiedHasVideo = codecInfo.hasVideo;
      let verifiedHasAudio = codecInfo.hasAudio || hasExternalAudioMedia;
      let verifiedVideoCodec = codecInfo.videoCodec;
      let verifiedAudioCodec = codecInfo.audioCodec;
      let verifiedQualityMeta: Partial<TrackHealthInfo> = {};

      if (!options?.fetchImpl && !process.env.VITEST) {
        if (isDvbHeadend) {
          const dvbProbe = await probeDvbStreamCodec(effectiveTargetUrl, referer, false).catch(
            () => null
          );
          if (
            dvbProbe &&
            (!dvbProbe.hasAudio ||
              (dvbProbe.audioSampleRate !== undefined && dvbProbe.audioSampleRate <= 0) ||
              (dvbProbe.audioChannels !== undefined && dvbProbe.audioChannels <= 0))
          ) {
            return {
              status: 'down',
              statusCode: 422,
              latencyMs,
              failCount: prevFails + 1,
              checkedAt: Date.now(),
              hasVideo: true,
              hasAudio: false,
              videoCodec: dvbProbe.videoCodec,
              audioCodec: dvbProbe.audioCodec,
            };
          }
          if (dvbProbe) {
            verifiedHasVideo = true;
            verifiedHasAudio = dvbProbe.hasAudio;
            verifiedVideoCodec = dvbProbe.videoCodec || verifiedVideoCodec;
            verifiedAudioCodec = dvbProbe.audioCodec || verifiedAudioCodec;
          }
        } else {
          const avRes = await verifyM3u8AudioAndVideo(bodyText, cleanUrl, referer).catch(() => ({
            ok: true,
            hasVideo: true,
            hasAudio: true,
            audible: true,
            videoCodec: codecInfo.videoCodec,
            audioCodec: codecInfo.audioCodec,
            width: undefined,
            height: undefined,
            fps: undefined,
            bitrateKbps: undefined,
            qualityScore: undefined,
            macroblockErrors: undefined,
            detectedAudioLangs: [],
          }));
          if (!avRes.ok) {
            return {
              status: 'down',
              statusCode: 422,
              latencyMs,
              failCount: prevFails + 1,
              checkedAt: Date.now(),
              hasVideo: avRes.hasVideo,
              hasAudio: avRes.hasAudio && avRes.audible,
              width: avRes.width,
              height: avRes.height,
              fps: avRes.fps,
              bitrateKbps: avRes.bitrateKbps,
              qualityScore: avRes.qualityScore,
              macroblockErrors: avRes.macroblockErrors,
              ...(avRes.videoCodec ? { videoCodec: avRes.videoCodec } : {}),
              ...(avRes.audioCodec ? { audioCodec: avRes.audioCodec } : {}),
            };
          }
          verifiedHasVideo = avRes.hasVideo;
          verifiedHasAudio = avRes.hasAudio && avRes.audible;
          verifiedVideoCodec = avRes.videoCodec || verifiedVideoCodec;
          verifiedAudioCodec = avRes.audioCodec || verifiedAudioCodec;
          verifiedQualityMeta = {
            width: avRes.width,
            height: avRes.height,
            fps: avRes.fps,
            bitrateKbps: avRes.bitrateKbps,
            qualityScore: avRes.qualityScore,
            macroblockErrors: avRes.macroblockErrors,
          };
        }
      }

      if (
        (verifiedQualityMeta.qualityScore !== undefined && verifiedQualityMeta.qualityScore < 45) ||
        (verifiedQualityMeta.macroblockErrors || 0) > 0
      ) {
        effectiveStatus = 'degraded';
      }

      return {
        status: effectiveStatus,
        latencyMs,
        statusCode: res.status,
        failCount: 0,
        checkedAt: Date.now(),
        hasVideo: verifiedHasVideo,
        hasAudio: verifiedHasAudio,
        audioOnly: codecInfo.audioOnly,
        ...verifiedQualityMeta,
        ...(verifiedVideoCodec ? { videoCodec: verifiedVideoCodec } : {}),
        ...(verifiedAudioCodec ? { audioCodec: verifiedAudioCodec } : {}),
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
  } catch {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    return {
      status: 'down',
      latencyMs,
      failCount: prevFails + 1,
      checkedAt: Date.now(),
    };
  }
}
