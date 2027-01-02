import { isRetiredMovistarLaLigaOctopusSignal } from '../../shared/retiredLiveSignals.ts';
/**
 * @module server/routes/iptv
 * @description TDT catalog API + Smart TV IPTV suite (.m3u playlists, live HLS resolver, PNG channel badges, and XMLTV /epg.xml).
 */
import type { Express, Request, Response } from 'express';
import type { SpanishTdtChannel } from '../../src/typesMediaAndSports.ts';
import { resolveOfficialChannelLogoUrl } from '../../src/shared/channelLogos.ts';
import { logger } from '../utils/logger.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import {
  normalizeLiveSegmentKey,
  stabilizeLivePlaylistSequence,
} from '../services/providers/livePlaylistSequence.ts';
import { redisGetJson, redisSetJson } from '../db/redisClient.ts';
import {
  isDvbHeadendStream,
  maybeSignEasyBroadcastUrl,
  resolveKnownUpstreamReferer,
} from '../extractors/httpHelpers.ts';
import { extractLiveSportsHlsDirect, sniffStreamWithHeadless, verifyM3u8HasCleanVideoFrame } from '../extractors/sportsExtractor.ts';
import { isElahmadUrl, resolveElahmadChannelToHls } from '../extractors/elahmadExtractor.ts';
import {
  getLiveChannelsFromRegistry,
  onLiveChannelsRegistryChanged,
} from '../services/liveChannelsRepository.ts';
import {
  applySyncedStreamsToChannels,
  getIptvSyncMeta,
  onDirectMovistarChanged,
  refreshLiveIptvRegistry,
} from '../services/iptvPlaylistService.ts';
import { isDirectMovistarM3uTrack } from '../services/movistarDirectM3uService.ts';
import { assertSafeProxyUrl } from '../utils/ssrfGuard.ts';
import { channelHealthMonitor } from '../services/channelHealthMonitor.ts';
import {
  getSpainGatewayPublicConfig,
  shouldRouteThroughSpainProxy,
} from '../services/spainVpnGatewayService.ts';
import { normalizeTrackUrl } from '../services/channelHealthProbe.ts';
import {
  getChannelTrackPriority,
  isManualPriorityChannelTrack,
  onChannelPrioritiesChanged,
} from '../services/channelPriorityStore.ts';
import { getDefaultProviderById } from '../config/defaultProviders.ts';
import { isProviderCircuitOpen } from '../services/providerCircuitBreaker.ts';
import { isPromoTrapStream } from '../services/streamStabilityTracker.ts';
import { livePushHub } from '../services/livePushHub.ts';
import { loadSpanishEpgSchedule } from '../services/epgService.ts';
import { buildCatalogEtag } from './catalogCacheHeaders.ts';
import { getAllIptvChannels, getIptvChannelById, invalidateIptvChannelCache } from './iptvHelpers/iptvChannelRegistry.ts';
import {
  getCachedFamelackWorldChannels,
  refreshFamelackAndWorldCatalog,
} from '../services/famelackIptvService.ts';
import {
  getBelixLiveChannels,
  isAnyBelixConnected,
  resolveBelixManifest,
} from '../services/belix/belixXtreamClient.ts';
import { getCuratedRbtvChannels } from '../services/rbtv/rbtvLiveCurator.ts';
import {
  getAllWarmProviderCatalogs,
  getUnifiedBestQualityLiveChannels,
  inferProviderQualityMeta,
  injectPriorityXtreamTracksIntoChannels,
  normalizeAsianChannelGroupingKey,
  onWarmCatalogUpdated,
  resolveProviderLiveManifest,
  waitForWarmLiveCatalogs,
} from '../services/providers/xtreamMultiProviderService.ts';
import {
  EXCLUDED_NON_ASIAN_NOW_RE,
  getAllServerHkTwLiveChannels,
} from '../services/providers/asianSportsBroadcasters.ts';
import { getHydratedChinaLiveChannels } from '../extractors/chineseSports.ts';
import {
  ensureLiveDvbCleanHlsSession,
  getActiveDvbSessionPath,
  readLiveDvbPlaylistForIptv,
} from './proxies/dvbTranscoder.ts';
import {
  IPTV_GROUP_TITLES,
  IPTV_MACRO_GROUP_LABELS,
  escapeXmlText,
  fetchUpstreamManifestText,
  formatXmltvUtcTime,
  getIptvEpgId,
  getIptvMacroGroup,
  renderIptvChannelPng,
  rewriteManifestForSamsungIptv,
  trimLiveDvrManifestForIptv,
  unwrapMasterPlaylistForIptv,
  verifyIptvMediaManifestSegments,
} from './iptvHelpers/iptvMediaHelpers.ts';

export function getLiveVoiceChannels() {
  const merged = applySyncedStreamsToChannels(getLiveChannelsFromRegistry());
  return channelHealthMonitor.prioritizeChannels(merged).map((ch) => ({
    ...ch,
    logoUrl: ch.logoUrl || resolveOfficialChannelLogoUrl(ch) || undefined,
  }));
}

const iptvChannelResolveCache = new LruTtlCache<
  string,
  {
    rawM3u8Url: string;
    referer: string;
    forceAac: boolean;
    isPublicCorsCdn: boolean;
    isDvb?: boolean;
    ts: number;
  }
>(150, 20 * 60 * 1000);

type StickyIptvTarget =
  | { kind: 'provider'; providerId: string; streamId: string; ts: number }
  | { kind: 'belix'; belixStreamId: string; ts: number };

const stickyIptvProviderCache = new LruTtlCache<string, StickyIptvTarget>(150, 3 * 60 * 1000);

const epgXmlResponseCache = new LruTtlCache<string, string>(6, 5 * 60 * 1000);
const tdtCatalogResponseCache = new LruTtlCache<string, { success: boolean; iptvMeta: unknown; channels: SpanishTdtChannel[] }>(8, 120 * 1000);

async function resolveDvbIptvPlaylistText(
  cleanUrl: string,
  referer: string,
  publicOrigin: string
): Promise<string | null> {
  const sessionPath = await ensureLiveDvbCleanHlsSession(cleanUrl, 'hd', referer).catch(() => null);
  if (!sessionPath) return null;
  return readLiveDvbPlaylistForIptv(sessionPath, publicOrigin);
}

function sendIptvM3u8Response(res: Response, body: string): Response {
  const cleanBody = body.endsWith('\n') ? body : `${body}\n`;
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Content-Length', String(Buffer.byteLength(cleanBody, 'utf8')));
  return res.send(cleanBody);
}

function extractIptvLineSegmentKey(rawLine: string): string {
  const trimmed = rawLine.trim();
  try {
    const parsed = new URL(trimmed, 'http://local');
    const proxiedUrl = parsed.searchParams.get('url');
    if (proxiedUrl) return normalizeLiveSegmentKey(proxiedUrl, proxiedUrl);
  } catch {
    // Fallback below
  }
  return normalizeLiveSegmentKey(trimmed, trimmed);
}

function sendStabilizedIptvM3u8(
  res: Response,
  channelId: string,
  body: string,
  isProbeReq: boolean
): Response {
  if (isProbeReq || !body) {
    return sendIptvM3u8Response(res, body);
  }
  const lines = body.split(/\r?\n/);
  const segmentKeys: string[] = [];
  let nextIsPlaylist = false;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) {
      if (trimmed.startsWith('#EXT-X-STREAM-INF')) nextIsPlaylist = true;
      continue;
    }
    if (nextIsPlaylist) {
      nextIsPlaylist = false;
      continue;
    }
    segmentKeys.push(extractIptvLineSegmentKey(trimmed));
  }
  const stabilized = stabilizeLivePlaylistSequence(
    `iptv-channel:${channelId}`,
    lines,
    segmentKeys
  );
  return sendIptvM3u8Response(res, stabilized.join('\n'));
}



const TOP_FLAGSHIP_TDT_IDS = [
  'tdt-la1',
  'tdt-la2',
  'tdt-antena3',
  'tdt-cuatro',
  'tdt-telecinco',
  'tdt-lasexta',
  'tdt-boing',
] as const;

export function isSmartTvRequest(req: Pick<Request, 'query' | 'headers'>): boolean {
  const q = (req.query || {}) as Record<string, unknown>;
  const device = String(q.device || '').trim().toLowerCase();
  const platform = String(q.platform || '').trim().toLowerCase();
  const tvParam = String(q.tv || '').trim();
  if (
    device === 'tv' ||
    tvParam === '1' ||
    platform === 'tizen' ||
    platform === 'webos' ||
    platform === 'androidtv' ||
    platform === 'googletv'
  ) {
    return true;
  }
  const ua = String(req.headers?.['user-agent'] || '');
  return /\b(?:tizen|smart-tv|smarttv|web0s|webos|netcast|vidaa|hisense|google\s*tv|android\s*tv|bravia|philipstv)\b/i.test(
    ua
  );
}

export function isExplicitPriorityChannelTrack(
  channelId: string,
  tr: SpanishTdtChannel['channels'][number],
  options?: { isTvClient?: boolean }
): boolean {
  const src = String(tr.sourceUrl || '');
  const lbl = `${tr.label || ''} ${tr.quality || ''}`;
  if (src === `/api/iptv/live/${channelId}.m3u8`) return false;
  if (channelId === 'tdt-la1') {
    const isUhd = /\b(?:hevc|h\.?265|x265|4k(?:\s*uhd)?|2160)\b/i.test(`${lbl} ${tr.quality || ''}`);
    return (
      /\/api\/providers\/live\/(?:vod-4k\/(?:397609|397610)|shark-pro\/743037|octopus-tv\/743037)(?:\.m3u8)?$/i.test(
        src
      ) || (!options?.isTvClient && !isUhd && /\/api\/providers\/live\/vod-4k\/423829(?:\.m3u8)?$/i.test(src))
    );
  }
  if (channelId === 'tdt-antena3') {
    // Prefer verified Spanish VOD 4K 397606 or Octopus/Shark 743023; never prioritize vod-4k/397605 (Antena 3 Romania)
    return (
      (/\/api\/providers\/live\/vod-4k\/397606(?:\.m3u8)?$/i.test(src) ||
        (/\/api\/providers\/live\/(?:octopus-tv\/743023|shark-pro\/743023)/i.test(src) &&
          /1080|fhd/i.test(`${lbl} ${tr.quality || ''}`))) &&
      !/646564|397605/.test(src)
    );
  }
  if (channelId === 'tdt-cuatro') {
    return /\/api\/providers\/live\/vod-4k\/397603(?:\.m3u8)?$/i.test(src);
  }
  if (channelId === 'tdt-telecinco') {
    return /\/api\/providers\/live\/vod-4k\/397601(?:\.m3u8)?$/i.test(src);
  }
  if (channelId === 'tdt-teledeporte') {
    return /\/api\/providers\/live\/vod-4k\/(?:397527|397526)(?:\.m3u8)?$/i.test(src);
  }
  if (channelId === 'tdt-lasexta') {
    if (options?.isTvClient) {
      return (
        /\/api\/providers\/live\/vod-4k\//i.test(src) &&
        !/397604(?:\.m3u8)?$/i.test(src) &&
        !/\b(?:hevc|h\.?265|x265|4k(?:\s*uhd)?|2160)\b/i.test(`${lbl} ${tr.quality || ''}`)
      );
    }
    return /\/api\/providers\/live\/vod-4k\//i.test(src) && !/397604(?:\.m3u8)?$/i.test(src);
  }
  if (channelId === 'mplus-canal') {
    return /\/api\/providers\/live\/vod-4k\/(?:397611|397561)(?:\.m3u8)?$/i.test(src);
  }
  if (channelId === 'mplus-champions') {
    return /\/api\/providers\/live\/(?:vod-4k\/397489|24tv\/182817)(?:\.m3u8)?$/i.test(src);
  }
  if (channelId === 'mplus-laliga') {
    return /\/api\/providers\/live\/(?:24tv\/182848|vod-4k\/397519)(?:\.m3u8)?$/i.test(src);
  }
  if (channelId === 'mplus-hypermotion') {
    return /\/api\/providers\/live\/(?:octopus-tv\/729724|shark-pro\/729724)(?:\.m3u8)?$/i.test(
      src
    );
  }
  if (channelId === 'mplus-golf') {
    return /\/api\/providers\/live\/vod-4k\/(?:397496|397495)(?:\.m3u8)?$/i.test(src);
  }
  if (channelId === 'mplus-eurosport2') {
    return /\/api\/providers\/live\/vod-4k\/397522(?:\.m3u8)?$/i.test(src);
  }
  if (channelId === 'dazn-laliga') {
    return /\/api\/providers\/live\/24tv\/182838(?:\.m3u8)?$/i.test(src);
  }
  if (channelId === 'dazn-1') {
    return /\/api\/providers\/live\/(?:vod-4k\/397509|24tv\/182835)(?:\.m3u8)?$/i.test(src);
  }
  if (channelId === 'dazn-2') {
    return /\/api\/providers\/live\/vod-4k\/397506(?:\.m3u8)?$/i.test(src);
  }
  return false;
}

function isPrimaryMovistarLaLigaVod4kTrack(
  channelId: string,
  tr: { id?: string; label?: string; sourceUrl?: string }
): boolean {
  if (channelId !== 'mplus-laliga') return false;
  const src = String(tr.sourceUrl || '');
  const id = String(tr.id || '');
  const label = String(tr.label || '');
  return (
    /\/api\/providers\/live\/vod-4k\/397519(?:\.m3u8)?$/i.test(src) ||
    id === 'mlaliga-vod4k' ||
    /M\+\s*LaLiga\s*FHD\s*·\s*VOD\s*4K/i.test(label)
  );
}

export function isRemovedLaligaTrackSignal(
  channelId: string,
  tr: { id?: string; label?: string; sourceUrl?: string }
): boolean {
  if (isRetiredMovistarLaLigaOctopusSignal(tr, channelId)) return true;
  const src = String(tr.sourceUrl || '');
  const id = String(tr.id || '');
  const label = String(tr.label || '');
  if (channelId === 'mplus-laliga') {
    return (
      id === 'mlaliga-sharkpro' ||
      /\/api\/providers\/live\/shark-pro\/729724(?:\.m3u8)?$/i.test(src) ||
      /Señal Principal M\+\s*LaLiga\s*FHD\s*·\s*Belix/i.test(label)
    );
  }
  if (channelId === 'dazn-laliga') {
    return (
      id === 'daznll-sharkpro' ||
      /\/api\/providers\/live\/shark-pro\/729724(?:\.m3u8)?$/i.test(src) ||
      /Señal 3 LaLiga Directo FHD\s*·\s*Shark Pro/i.test(label)
    );
  }
  return false;
}

export function sortTdtTracksForProfile<T extends SpanishTdtChannel['channels'][number]>(
  tracks: T[],
  channelId: string,
  options?: { isTvClient?: boolean; belixActive?: boolean }
): T[] {
  const isTvClient = Boolean(options?.isTvClient);
  const belixActive = Boolean(options?.belixActive);
  const activeTracks = tracks.filter(tr => !isRetiredMovistarLaLigaOctopusSignal(tr, channelId));
  const resolveHealth = (tr: T) => {
    const src = String(tr.sourceUrl || '');
    const monitorHealth = src ? channelHealthMonitor.getTrackHealth(src) : undefined;
    if (
      monitorHealth &&
      (!tr.health || !tr.health.checkedAt || (monitorHealth.checkedAt ?? 0) >= tr.health.checkedAt)
    ) {
      return monitorHealth;
    }
    return tr.health || monitorHealth;
  };
  const hasVerifiedUpTrack = activeTracks.some((tr) => {
    const h = resolveHealth(tr);
    const st = h?.status === 'healthy' ? 'up' : h?.status;
    return st === 'up' && (h?.failCount ?? 0) === 0 && (h?.qoeFailures ?? 0) === 0;
  });
  const isDeadHeadendUrl = (u: string): boolean => /90\.163\.85\.113(?:%3a|:)8093/i.test(u);
  const isFastDirectTdtTrack = (tr: T): boolean => {
    const u = String(tr.sourceUrl || '');
    return (
      u.startsWith('/api/dvb-live') ||
      (tr.resolverType === 'tdt_hls' &&
        !isDeadHeadendUrl(u) &&
        !u.startsWith('/api/providers/') &&
        !u.startsWith('/api/belix/'))
    );
  };
  const hasFastVerifiedNativeTdt =
    channelId.startsWith('tdt-') &&
    activeTracks.some((tr) => {
      if (!isFastDirectTdtTrack(tr)) return false;
      const h = resolveHealth(tr);
      const st = h?.status === 'healthy' ? 'up' : h?.status;
      const isAudioOnly = Boolean(h && 'audioOnly' in h && h.audioOnly);
      return (
        st === 'up' &&
        (h?.failCount ?? 0) === 0 &&
        (h?.qoeFailures ?? 0) === 0 &&
        !isAudioOnly &&
        typeof h?.latencyMs === 'number' &&
        h.latencyMs > 0 &&
        h.latencyMs <= 800
      );
    });
  return activeTracks.sort((a, b) => {
    const score = (tr: T) => {
      const src = String(tr.sourceUrl || '');
      const labelAndSrc = `${src} ${tr.label || ''}`;
      if (src === `/api/iptv/live/${channelId}.m3u8`) return -60_000;
      if (isRemovedLaligaTrackSignal(channelId, tr)) return -95_000;
      if (isPromoTrapStream(src)) return -80_000;
      if (channelId === 'tdt-antena3' && /397605|antena3\.ro|antena\s*3\s*cnn/i.test(labelAndSrc)) {
        return -90_000;
      }
      if (channelId === 'tdt-lasexta' && /\/api\/providers\/live\/vod-4k\/397604(?:\.m3u8)?$/i.test(src)) {
        return -90_000;
      }
      if (
        (channelId.startsWith('mplus-') || channelId.startsWith('dazn-')) &&
        /769033|769035|\bbein\b/i.test(labelAndSrc)
      ) {
        return -90_000;
      }
      const cleanQ = String(tr.quality || '').trim();
      const strippedLbl = String(tr.label || '')
        .replace(/\b(?:vod\s*4k|dana\s*4k(?:\s*pro)?|shark\s*pro|octopus\s*tv|ultra\s*vip|24tv|sult[\s-]*vo)\b/gi, ' ');
      const metaScore = inferProviderQualityMeta(cleanQ || strippedLbl).score;
      const isBelix = src.startsWith('/api/belix/');
      if (isBelix && !belixActive) return -50_000;
      const healthInfo = resolveHealth(tr);
      const healthStatus = healthInfo?.status === 'healthy' ? 'up' : healthInfo?.status;
      if (healthStatus === 'down') return -20_000;
      const provMatch = src.match(/^\/api\/providers\/(?:live|stream)\/([^/]+)\//i);
      const providerId = provMatch ? decodeURIComponent(provMatch[1]).toLowerCase() : '';
      if (providerId) {
        const providerCfg = getDefaultProviderById(providerId);
        if (!providerCfg || providerCfg.enabled === false) {
          return -45_000;
        }
      }
      const providerCircuitTripped = Boolean(
        providerId &&
          (isProviderCircuitOpen(providerId) || isProviderCircuitOpen(`${providerId}:live`))
      );
      if (providerCircuitTripped) return -25_000;
      const recentFailCount = Math.max(healthInfo?.failCount ?? 0, healthInfo?.qoeFailures ?? 0);
      const measuredLatencyMs = healthInfo?.latencyMs ?? 0;
      const latencyPenalty =
        measuredLatencyMs > 2800
          ? -2_200
          : measuredLatencyMs > 1800
            ? -Math.min(1_200, Math.round((measuredLatencyMs - 1800) * 1.2))
            : 0;
      const rebufferPenalty = (healthInfo?.qoeRebuffers ?? 0) * -600;
      const degradedPenalty =
        healthStatus === 'degraded' ? -8_500 : recentFailCount > 0 ? -4_000 : 0;
      const upBonus =
        healthStatus === 'up' && recentFailCount === 0
          ? Math.max(80, 420 - Math.min(340, Math.floor((healthInfo?.latencyMs || 600) / 10)))
          : 0;
      const verifiedUpBonus =
        healthStatus === 'up' && recentFailCount === 0 ? 4_000 + upBonus : 0;
      if (
        isManualPriorityChannelTrack(channelId, src) &&
        healthStatus !== 'degraded' &&
        recentFailCount === 0 &&
        !isDeadHeadendUrl(src)
      ) {
        return 250_000 + upBonus + latencyPenalty + rebufferPenalty;
      }
      const isHevcTrack =
        /\b(?:hevc|h\.?265|x265|4k|uhd|2160)\b/i.test(`${cleanQ} ${strippedLbl}`) ||
        /\/live\/ultra-vip\/(?:738727|738728|720483)\b/i.test(src);
      if (
        isDirectMovistarM3uTrack(tr) &&
        !isHevcTrack &&
        healthStatus !== 'degraded' &&
        recentFailCount === 0
      ) {
        const isHls = /\.m3u8(?:\?|$)/i.test(src) || !/\.ts(?:\?|$)/i.test(src);
        return (
          160_000 +
          (isHls ? 500 : 0) +
          verifiedUpBonus +
          latencyPenalty +
          rebufferPenalty
        );
      }
      let unverifiedPriorityTie = 0;
      if (
        ((healthStatus !== 'degraded' && recentFailCount === 0) ||
          isPrimaryMovistarLaLigaVod4kTrack(channelId, tr)) &&
        !providerCircuitTripped &&
        isExplicitPriorityChannelTrack(channelId, tr, { isTvClient })
      ) {
        const channelSpecificTieBreak =
          channelId === 'tdt-la1' && /\/api\/providers\/live\/vod-4k\/397609/i.test(src)
            ? 900
            : channelId === 'tdt-la1' && /\/api\/providers\/live\/vod-4k\/397610/i.test(src)
              ? 750
              : channelId === 'tdt-la1' && /\/api\/providers\/live\/vod-4k\/423829/i.test(src)
                ? 650
                : channelId === 'tdt-la1' && /\/api\/providers\/live\/(?:shark-pro|octopus-tv)\/743037/i.test(src)
                  ? 400
                  : channelId === 'tdt-antena3' && /\/api\/providers\/live\/shark-pro\/743023/i.test(src)
                    ? 920
                    : channelId === 'tdt-antena3' && /\/api\/providers\/live\/vod-4k\/397606/i.test(src)
                      ? 780
                      : channelId === 'tdt-antena3' && /\/api\/providers\/live\/octopus-tv\/743023/i.test(src)
                        ? 250
                      : channelId === 'tdt-cuatro' && /\/api\/providers\/live\/vod-4k\/397603/i.test(src)
                        ? 900
                        : channelId === 'tdt-telecinco' && /\/api\/providers\/live\/vod-4k\/397601/i.test(src)
                          ? 900
                          : channelId === 'tdt-teledeporte' && /\/api\/providers\/live\/vod-4k\/397526/i.test(src)
                            ? 920
                            : channelId === 'tdt-teledeporte' && /\/api\/providers\/live\/vod-4k\/397527/i.test(src)
                              ? 880
                              : channelId === 'tdt-lasexta' && /\/api\/providers\/live\/vod-4k\/397599/i.test(src)
                                ? 900
                                : channelId === 'mplus-canal' && /\/api\/providers\/live\/vod-4k\/397611(?:\.m3u8)?$/i.test(src)
                                  ? 900
                                  : channelId === 'mplus-canal' && /\/api\/providers\/live\/vod-4k\/397561(?:\.m3u8)?$/i.test(src)
                                    ? 700
                                    : channelId === 'mplus-champions' && /\/api\/providers\/live\/vod-4k\/397489(?:\.m3u8)?$/i.test(src)
                                  ? 900
                                  : channelId === 'mplus-champions' && /\/api\/providers\/live\/24tv\/182817(?:\.m3u8)?$/i.test(src)
                                    ? 500
                                    : channelId === 'mplus-hypermotion' && /\/api\/providers\/live\/shark-pro\/729724(?:\.m3u8)?$/i.test(src)
                                      ? 900
                                      : channelId === 'mplus-hypermotion' && /\/api\/providers\/live\/vod-4k\/397468(?:\.m3u8)?$/i.test(src)
                                        ? 700
                                        : channelId === 'mplus-golf' && /\/api\/providers\/live\/vod-4k\/397496(?:\.m3u8)?$/i.test(src)
                                          ? 900
                                          : channelId === 'mplus-golf' && /\/api\/providers\/live\/vod-4k\/397495(?:\.m3u8)?$/i.test(src)
                                            ? 700
                                            : channelId === 'dazn-laliga' && /\/api\/providers\/live\/24tv\/182838(?:\.m3u8)?$/i.test(src)
                                              ? 900
                                                : isPrimaryMovistarLaLigaVod4kTrack(channelId, tr)
                                                  ? 1_500
                                                  : channelId === 'mplus-laliga' && /\/api\/providers\/live\/24tv\/182848(?:\.m3u8)?$/i.test(src)
                                                    ? 500
                                                    : channelId === 'dazn-1' && /\/api\/providers\/live\/vod-4k\/397509(?:\.m3u8)?$/i.test(src)
                                                      ? 800
                                                      : channelId === 'dazn-1' && /\/api\/providers\/live\/24tv\/182835(?:\.m3u8)?$/i.test(src)
                                                        ? 500
                                                        : 0;
        const tdtBlockedByFastNative =
          hasFastVerifiedNativeTdt &&
          (src.startsWith('/api/providers/') || src.startsWith('/api/belix/')) &&
          (healthStatus !== 'up' || measuredLatencyMs <= 0 || measuredLatencyMs > 1_500);
        const allowFullPriorityBoost =
          !tdtBlockedByFastNative &&
          (!hasVerifiedUpTrack ||
            (healthStatus === 'up' && recentFailCount === 0 && measuredLatencyMs <= 2800) ||
            channelId.startsWith('mplus-') ||
            channelId.startsWith('dazn-'));
        if (allowFullPriorityBoost) {
          const verifiedHealthTie =
            healthStatus === 'up' ? 3_000 : healthStatus === 'degraded' ? -500 : 0;
          return 100_000 + verifiedHealthTie + channelSpecificTieBreak + upBonus + latencyPenalty + rebufferPenalty;
        }
        unverifiedPriorityTie = tdtBlockedByFastNative ? 0 : 2_500 + channelSpecificTieBreak;
      }
      const isEs = String(tr.lang || '').toUpperCase() === 'ES' ? 10_000 : 0;
      const isProviderFeed = src.startsWith('/api/providers/');
      const isNativeTdt =
        isBelix ||
        src.startsWith('/api/dvb-live') ||
        (tr.resolverType === 'tdt_hls' &&
          !isDeadHeadendUrl(src) &&
          /(?:rtvelivestream\.rtve\.es|otteravision\.com|ottera\.tv|lovetv\.es|samsung\.wurl\.tv|plex\.tv|3catdirectes\.cat|eitb\.eus|rmtv\.akamaized\.net|atresmedia|mediaset|dvb-live)/i.test(
            src
          ));
      const isScraper =
        tr.resolverType === 'sports_channel' ||
        /streamxhd|footunder|rojadirectv|tilinhd/i.test(src);
      const trustBonus = !isScraper && (isProviderFeed || isNativeTdt) ? 5_000 : 0;
      if (isHevcTrack) {
        return isTvClient
          ? isEs - 2_000 + degradedPenalty
          : isEs + 150 + degradedPenalty;
      }
      const isSultVo =
        /\/api\/providers\/live\/sult-vo\//i.test(src) || /sult[\s-]*vo/i.test(tr.label || '');
      const is24Tv =
        /\/api\/providers\/live\/24tv\//i.test(src) || /\b24tv\b/i.test(tr.label || '');
      const isUltraVip = /\/api\/providers\/live\/ultra-vip\//i.test(src);
      const isFastPrimary =
        /\/api\/providers\/live\/(?:octopus-tv|vod-4k|shark-pro)\//i.test(src);
      const providerStabilityBonus =
        healthStatus === 'degraded' || recentFailCount > 0
          ? -400
          : isFastPrimary
          ? 260
          : is24Tv
          ? 240
          : isSultVo
          ? 120
          : isUltraVip
          ? healthStatus === 'up'
            ? 180
            : -320
          : 0;
      const dvrPenalty = /_dvr\.m3u8(?:\?|$)/i.test(src) ? -180 : 0;
      const spainVpnActive = getSpainGatewayPublicConfig().enabled;
      const spainVpnOfficialTdtBonus =
        spainVpnActive &&
        channelId.startsWith('tdt-') &&
        isFastDirectTdtTrack(tr) &&
        shouldRouteThroughSpainProxy(src) &&
        healthStatus !== 'degraded' &&
        recentFailCount === 0
          ? 6_000
          : 0;
      const ultraFastNativeTdtBonus =
        hasFastVerifiedNativeTdt &&
        isFastDirectTdtTrack(tr) &&
        healthStatus === 'up' &&
        recentFailCount === 0 &&
        measuredLatencyMs > 0 &&
        measuredLatencyMs <= 600
          ? 8_000
          : 0;
      return (
        isEs +
        trustBonus +
        metaScore +
        (isNativeTdt ? 140 : 0) +
        spainVpnOfficialTdtBonus +
        ultraFastNativeTdtBonus +
        providerStabilityBonus +
        unverifiedPriorityTie +
        verifiedUpBonus +
        degradedPenalty +
        latencyPenalty +
        rebufferPenalty +
        dvrPenalty
      );
    };
    return score(b) - score(a);
  });
}

let topTdtPrewarmPromise: Promise<void> | null = null;

export async function prewarmTopTdtLiveChannels(): Promise<void> {
  if (topTdtPrewarmPromise) return topTdtPrewarmPromise;
  const run = async () => {
    try {
      const merged = applySyncedStreamsToChannels(getLiveChannelsFromRegistry());
      const flagshipSet = new Set<string>(TOP_FLAGSHIP_TDT_IDS);
      const targets = merged.filter((ch) => flagshipSet.has(ch.id));
      if (targets.length === 0) return;

      await channelHealthMonitor.prewarmFlagshipSignals(targets, targets.length, { force: false }).catch(() => {});

      await Promise.all(
        targets.map(async (ch) => {
          const cached = iptvChannelResolveCache.get(ch.id);
          if (cached && Date.now() - cached.ts < 90_000) return;
          // Do not pre-cache lower-priority external CDN URLs when the channel has an explicit verified provider priority
          const hasExplicitPriority = (ch.channels || []).some((tr) =>
            isExplicitPriorityChannelTrack(ch.id, tr, { isTvClient: false })
          );
          if (hasExplicitPriority) return;
          const directCandidate = (ch.channels || []).find((tr) => {
            const src = String(tr.sourceUrl || '').trim();
            return (
              src &&
              !src.startsWith('/api/belix/') &&
              !src.startsWith('/api/providers/') &&
              !isDvbHeadendStream(src) &&
              (tr.resolverType === 'tdt_hls' || tr.resolverType === 'direct_hls' || /\.m3u8(\?|$)/i.test(src))
            );
          });
          if (!directCandidate) return;
          try {
            let cleanUrl = directCandidate.sourceUrl;
            if (cleanUrl.startsWith('/api/hls-proxy')) {
              const u = new URL(cleanUrl, 'http://localhost');
              const inner = u.searchParams.get('url');
              if (inner) cleanUrl = inner;
            }
            if (!/^https?:\/\//i.test(cleanUrl) || isDvbHeadendStream(cleanUrl)) return;
            const signedUrl = await maybeSignEasyBroadcastUrl(cleanUrl);
            const referer =
              resolveKnownUpstreamReferer(signedUrl, directCandidate.referer) ||
              new URL(signedUrl).origin + '/';
            const manifestObj = await fetchUpstreamManifestText(signedUrl, referer, false);
            if (!manifestObj) return;
            const unwrapped = await unwrapMasterPlaylistForIptv(manifestObj, referer, false);
            if (!unwrapped) return;
            iptvChannelResolveCache.set(ch.id, {
              rawM3u8Url: unwrapped.finalUrl,
              referer,
              forceAac: false,
              isPublicCorsCdn: false,
              isDvb: false,
              ts: Date.now(),
            });
          } catch {
            // non-fatal background warmup
          }
        })
      );
    } catch (err) {
      logger.warn({ err }, 'top_tdt_prewarm_failed');
    }
  };
  topTdtPrewarmPromise = run().finally(() => {
    topTdtPrewarmPromise = null;
  });
  return topTdtPrewarmPromise;
}

export function registerIptvAndTdtRoutes(
  app: Express,
  deps: { getPublicOrigin: (req: Request) => string }
): void {
  const { getPublicOrigin } = deps;

  const tdtLastGoodPayloadByKey = new LruTtlCache<
    string,
    { ts: number; warmCount: number; payload: { success: boolean; iptvMeta: unknown; channels: SpanishTdtChannel[] } }
  >(12, 15 * 60 * 1000);
  const inFlightTdtRebuilds = new Map<
    string,
    Promise<{ success: boolean; iptvMeta: unknown; channels: SpanishTdtChannel[] }>
  >();

  type TdtCatalogPayload = {
    success: boolean;
    iptvMeta: unknown;
    channels: SpanishTdtChannel[];
  };
  let tdtHealthEpoch = 0;
  const reprioritizedPayloadCache = new LruTtlCache<string, TdtCatalogPayload>(40, 2 * 60 * 1000);

  const reprioritizeCachedTdtPayload = (
    payload: TdtCatalogPayload,
    isTvClient: boolean,
    belixActive: boolean,
    memoKey?: string
  ): TdtCatalogPayload => {
    const fullMemoKey = memoKey
      ? `${tdtHealthEpoch}::${isTvClient ? 'tv' : 'std'}::${belixActive ? 'bx' : 'nb'}::${memoKey}`
      : '';
    if (fullMemoKey) {
      const memoized = reprioritizedPayloadCache.get(fullMemoKey);
      if (memoized) return memoized;
    }
    const prioritized = channelHealthMonitor.prioritizeChannels(payload.channels).map((ch): SpanishTdtChannel => {
      const activeOnly = (ch.channels || []).filter((tr) => {
        const src = String(tr.sourceUrl || '');
        const labelAndSrc = `${src} ${tr.label || ''}`;
        if (isRemovedLaligaTrackSignal(ch.id, tr)) {
          return false;
        }
        if (ch.id === 'tdt-antena3' && /397605|antena3\.ro|antena\s*3\s*cnn/i.test(labelAndSrc)) {
          return false;
        }
        if (
          (ch.id.startsWith('mplus-') || ch.id.startsWith('dazn-')) &&
          /769033|769035|\bbein\b/i.test(labelAndSrc)
        ) {
          return false;
        }
        const pm = src.match(/^\/api\/providers\/(?:live|stream)\/([^/]+)\//i);
        if (!pm?.[1]) return true;
        const cfg = getDefaultProviderById(decodeURIComponent(pm[1]).toLowerCase());
        return Boolean(cfg && cfg.enabled !== false);
      });
      const candidateTracks = activeOnly.length > 0 ? activeOnly : ch.channels || [];
      let nextChannels = sortTdtTracksForProfile(candidateTracks, ch.id, {
        isTvClient,
        belixActive,
      });
      const resolveLiveTrackHealth = (tr: SpanishTdtChannel['channels'][number]) => {
        const src = String(tr.sourceUrl || '');
        const monitorHealth = src ? channelHealthMonitor.getTrackHealth(src) : undefined;
        if (
          monitorHealth &&
          (!tr.health || !tr.health.checkedAt || (monitorHealth.checkedAt ?? 0) >= tr.health.checkedAt)
        ) {
          return monitorHealth;
        }
        return tr.health || monitorHealth;
      };
      const isHealthyTrackForHoist = (
        tr: SpanishTdtChannel['channels'][number],
        allowDegradedPrimary = false
      ) => {
        const h = resolveLiveTrackHealth(tr);
        const st = h?.status === 'healthy' ? 'up' : h?.status;
        if (st === 'down') return false;
        if (st === 'degraded' && !allowDegradedPrimary) return false;
        if ((h?.qoeFailures ?? 0) > 0 && !allowDegradedPrimary) return false;
        if ((h?.latencyMs ?? 0) > 3000 && !allowDegradedPrimary) return false;
        return true;
      };
      const manualRule = getChannelTrackPriority(ch.id);
      let appliedManualRule = false;
      if (manualRule) {
        const manualIdx = nextChannels.findIndex(
          (tr) =>
            normalizeTrackUrl(String(tr.sourceUrl || '')) === manualRule.trackUrl &&
            isHealthyTrackForHoist(tr, false) &&
            !isPromoTrapStream(String(tr.sourceUrl || '')) &&
            (belixActive || !String(tr.sourceUrl || '').startsWith('/api/belix/'))
        );
        if (manualIdx >= 0) {
          appliedManualRule = true;
          if (manualIdx > 0) {
            const copy = [...nextChannels];
            const [picked] = copy.splice(manualIdx, 1);
            copy.unshift(picked);
            nextChannels = copy;
          }
        }
      }
      const firstIsHealthyDirectMovistar =
        Boolean(nextChannels[0]) &&
        isDirectMovistarM3uTrack(nextChannels[0]) &&
        isHealthyTrackForHoist(nextChannels[0], false) &&
        !isPromoTrapStream(String(nextChannels[0].sourceUrl || ''));
      if (
        !appliedManualRule &&
        !firstIsHealthyDirectMovistar &&
        (ch.id === 'tdt-antena3' || (!isTvClient && ch.id === 'tdt-lasexta') ||
          ch.id === 'tdt-la1' ||
          ch.id === 'tdt-cuatro' ||
          ch.id === 'tdt-telecinco' ||
          ch.id === 'tdt-teledeporte' ||
          ch.id === 'mplus-canal' ||
          ch.id === 'mplus-champions' ||
          ch.id === 'mplus-laliga' ||
          ch.id === 'mplus-hypermotion' ||
          ch.id === 'mplus-golf' ||
          ch.id === 'mplus-eurosport2' ||
          ch.id === 'dazn-laliga' ||
          ch.id === 'dazn-1' ||
          ch.id === 'dazn-2')
      ) {
        const prefIdx =
          ch.id === 'mplus-laliga'
            ? (() => {
                const vod4kIdx = nextChannels.findIndex(
                  (tr) =>
                    isHealthyTrackForHoist(tr, isPrimaryMovistarLaLigaVod4kTrack(ch.id, tr)) &&
                    !isPromoTrapStream(String(tr.sourceUrl || '')) &&
                    isPrimaryMovistarLaLigaVod4kTrack(ch.id, tr)
                );
                if (vod4kIdx >= 0) return vod4kIdx;
                return nextChannels.findIndex(
                  (tr) =>
                    isHealthyTrackForHoist(tr, false) &&
                    !isPromoTrapStream(String(tr.sourceUrl || '')) &&
                    (belixActive || !String(tr.sourceUrl || '').startsWith('/api/belix/')) &&
                    isExplicitPriorityChannelTrack(ch.id, tr, { isTvClient })
                );
              })()
            : nextChannels.findIndex(
                (tr) =>
                  isHealthyTrackForHoist(tr, false) &&
                  !isPromoTrapStream(String(tr.sourceUrl || '')) &&
                  (belixActive || !String(tr.sourceUrl || '').startsWith('/api/belix/')) &&
                  isExplicitPriorityChannelTrack(ch.id, tr, { isTvClient })
              );
        const firstH = nextChannels[0] ? resolveLiveTrackHealth(nextChannels[0]) : undefined;
        const firstSt = firstH?.status === 'healthy' ? 'up' : firstH?.status;
        const firstIsVerifiedUp =
          firstSt === 'up' && (firstH?.failCount ?? 0) === 0 && (firstH?.qoeFailures ?? 0) === 0;
        const pickedH = prefIdx > 0 ? resolveLiveTrackHealth(nextChannels[prefIdx]) : undefined;
        const pickedSt = pickedH?.status === 'healthy' ? 'up' : pickedH?.status;
        const pickedIsVerifiedUp =
          pickedSt === 'up' && (pickedH?.failCount ?? 0) === 0 && (pickedH?.qoeFailures ?? 0) === 0;
        if (prefIdx > 0 && (!firstIsVerifiedUp || pickedIsVerifiedUp)) {
          const copy = [...nextChannels];
          const [picked] = copy.splice(prefIdx, 1);
          copy.unshift(picked);
          nextChannels = copy;
        }
      }
      return {
        ...ch,
        channels: nextChannels as SpanishTdtChannel['channels'],
      };
    });
    const out: TdtCatalogPayload = {
      ...payload,
      channels: prioritized,
    };
    if (fullMemoKey) {
      reprioritizedPayloadCache.set(fullMemoKey, out);
    }
    return out;
  };

  channelHealthMonitor.onHealthChange(() => {
    tdtHealthEpoch += 1;
    reprioritizedPayloadCache.clear();
    invalidateIptvChannelCache();
    livePushHub.broadcastPublic('channels:health', { updatedAt: Date.now() });
  });

  onWarmCatalogUpdated(() => {
    tdtHealthEpoch += 1;
    reprioritizedPayloadCache.clear();
    invalidateIptvChannelCache();
    tdtCatalogResponseCache.clear();
    livePushHub.broadcastPublic('channels:health', { updatedAt: Date.now() });
  });

  onLiveChannelsRegistryChanged(() => {
    tdtHealthEpoch += 1;
    reprioritizedPayloadCache.clear();
    invalidateIptvChannelCache();
    tdtCatalogResponseCache.clear();
    tdtLastGoodPayloadByKey.clear();
    livePushHub.broadcastPublic('channels:health', { updatedAt: Date.now() });
  });

  onChannelPrioritiesChanged(() => {
    tdtHealthEpoch += 1;
    reprioritizedPayloadCache.clear();
    invalidateIptvChannelCache();
    tdtCatalogResponseCache.clear();
    tdtLastGoodPayloadByKey.clear();
    iptvChannelResolveCache.clear();
    stickyIptvProviderCache.clear();
    livePushHub.broadcastPublic('channels:health', { updatedAt: Date.now() });
  });

  onDirectMovistarChanged(() => {
    tdtHealthEpoch += 1;
    reprioritizedPayloadCache.clear();
    invalidateIptvChannelCache();
    tdtCatalogResponseCache.clear();
    tdtLastGoodPayloadByKey.clear();
    iptvChannelResolveCache.clear();
    stickyIptvProviderCache.clear();
    livePushHub.broadcastPublic('channels:health', { updatedAt: Date.now() });
  });

  const buildFreshTdtCatalogPayload = async (opts: {
    cacheKey: string;
    isTvClient: boolean;
    belixActive: boolean;
    belixSessionKey: string;
    searchQuery: string;
  }) => {
    const existingFlight = inFlightTdtRebuilds.get(opts.cacheKey);
    if (existingFlight) return existingFlight;

    const task = (async () => {
      const currentWarmLiveCount = getAllWarmProviderCatalogs().filter(
        (c) => c.liveStreams.length > 0
      ).length;
      if (currentWarmLiveCount === 0 && !tdtLastGoodPayloadByKey.has(opts.cacheKey)) {
        await waitForWarmLiveCatalogs(350).catch(() => []);
      }

      const baseMerged: SpanishTdtChannel[] = [
        ...applySyncedStreamsToChannels(getLiveChannelsFromRegistry(), opts.belixActive),
        ...getBelixLiveChannels({ sessionKey: opts.belixSessionKey }),
        ...getCuratedRbtvChannels(),
      ];

      const [hkTwChannels, chinaChannels] = await Promise.all([
        Promise.race([
          getAllServerHkTwLiveChannels({ ensureWarm: false }).catch(() => []),
          new Promise<SpanishTdtChannel[]>((resolve) => setTimeout(() => resolve([]), 220)),
        ]),
        Promise.race([
          getHydratedChinaLiveChannels({ ensureWarm: false }).catch(() => []),
          new Promise<SpanishTdtChannel[]>((resolve) => setTimeout(() => resolve([]), 220)),
        ]),
      ]);

      const unifiedProviderChannels: SpanishTdtChannel[] = [
        ...hkTwChannels,
        ...chinaChannels,
        ...getUnifiedBestQualityLiveChannels({
          query: opts.searchQuery,
          limit: 420,
        }),
      ];

      const getChannelLangGroup = (ch: SpanishTdtChannel): string => {
        const firstLang = String(ch.channels?.[0]?.lang || '').trim().toUpperCase();
        const cc = String(ch.countryCode || '').trim().toUpperCase();
        if (
          /^(?:tdt|cat|mplus|dazn)-/.test(ch.id) ||
          cc === 'ES' ||
          firstLang === 'ES' ||
          firstLang === 'CAT' ||
          firstLang === 'VOSE'
        ) {
          return 'ES';
        }
        if (cc === 'HK' || cc === 'TW' || firstLang === 'HK' || firstLang === 'TW') return 'HK_TW';
        if (cc === 'CN' || firstLang === 'ZH') return 'ZH';
        return cc || firstLang || 'INT';
      };

      const mergedByNormName = new Map<string, number>();
      const merged: SpanishTdtChannel[] = baseMerged.map((ch, idx) => {
        const norm = normalizeAsianChannelGroupingKey(ch.name);
        const grp = getChannelLangGroup(ch);
        if (norm) {
          const scopedKey = `${grp}::${norm}`;
          if (!mergedByNormName.has(scopedKey)) mergedByNormName.set(scopedKey, idx);
        }
        return { ...ch, channels: [...ch.channels] };
      });

      let mergeProcessed = 0;
      for (const pCh of unifiedProviderChannels) {
        mergeProcessed += 1;
        if (mergeProcessed % 64 === 0) {
          await new Promise<void>((resolve) => setImmediate(resolve));
        }
        const norm = normalizeAsianChannelGroupingKey(pCh.name);
        const pGrp = getChannelLangGroup(pCh);
        const scopedKey = norm ? `${pGrp}::${norm}` : '';
        const matchIdx = scopedKey ? mergedByNormName.get(scopedKey) : undefined;
        if (matchIdx !== undefined) {
          const target = merged[matchIdx];
          const existingUrls = new Set(target.channels.map((tr) => tr.sourceUrl));
          const existingSlotKeys = new Set(
            target.channels.map((tr) => `${tr.label.toLowerCase()}|${(tr.lang || 'ES').toUpperCase()}`)
          );
          const extraTracks = pCh.channels.filter((tr) => {
            if (existingUrls.has(tr.sourceUrl)) return false;
            const slotKey = `${tr.label.toLowerCase()}|${(tr.lang || 'ES').toUpperCase()}`;
            if (existingSlotKeys.has(slotKey)) return false;
            existingUrls.add(tr.sourceUrl);
            existingSlotKeys.add(slotKey);
            return true;
          });
          if (extraTracks.length > 0) {
            target.channels.push(...extraTracks);
          }
          if (!opts.isTvClient && /4k/i.test(pCh.quality || '') && !/4k/i.test(target.quality || '')) {
            target.quality = pCh.quality;
          }
          continue;
        }
        if (scopedKey) mergedByNormName.set(scopedKey, merged.length);
        merged.push(pCh);
      }

      const priorityInjected = injectPriorityXtreamTracksIntoChannels(merged).filter(
        (ch) => !EXCLUDED_NON_ASIAN_NOW_RE.test(String(ch.name || ''))
      );
      const withPriorityXtream: SpanishTdtChannel[] = [];
      for (let idx = 0; idx < priorityInjected.length; idx += 1) {
        if (idx > 0 && idx % 64 === 0) {
          await new Promise<void>((resolve) => setImmediate(resolve));
        }
        const ch = priorityInjected[idx];
        withPriorityXtream.push({
          ...ch,
          logoUrl: ch.logoUrl || resolveOfficialChannelLogoUrl(ch) || undefined,
        });
      }

      const warmProviderCount = getAllWarmProviderCatalogs().length;
      const rawPayload: TdtCatalogPayload = {
        success: true,
        iptvMeta: {
          ...getIptvSyncMeta(),
          warmProviderCount,
        },
        channels: withPriorityXtream,
      };
      const payload = reprioritizeCachedTdtPayload(rawPayload, opts.isTvClient, opts.belixActive, opts.cacheKey);
      tdtCatalogResponseCache.set(opts.cacheKey, payload);
      if (!opts.searchQuery) {
        tdtLastGoodPayloadByKey.set(opts.cacheKey, {
          ts: Date.now(),
          warmCount: warmProviderCount,
          payload,
        });
      }
      if (!opts.searchQuery && !process.env.VITEST && process.env.NODE_ENV !== 'test') {
        void redisSetJson(`catalog:tdt:${opts.cacheKey}`, {
          ts: Date.now(),
          warmCount: warmProviderCount,
          payload,
        }, 300).catch(() => {});
      }
      return payload;
    })().finally(() => {
      if (inFlightTdtRebuilds.get(opts.cacheKey) === task) {
        inFlightTdtRebuilds.delete(opts.cacheKey);
      }
    });

    inFlightTdtRebuilds.set(opts.cacheKey, task);
    return task;
  };

  // Read only: expose existing health observations for the client's existing tracks.
  // Never resolve or fetch a user-supplied URL here. The monitor remains the source of truth.
  app.post('/api/tdt/track-health', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const urls: unknown = req.body?.sourceUrls;
    if (!Array.isArray(urls) || urls.length > 64 ||
        urls.some((url: unknown) => typeof url !== 'string' || url.length > 4096)) {
      return res.status(400).json({ ok: false, error: 'Invalid track list' });
    }
    const health = channelHealthMonitor.readTrackHealthSnapshot(urls as string[]);
    return res.json({ ok: true, health });
  });

  app.get(['/api/catalog/tdt', '/api/tdt/channels'], async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    if (forceRefresh) {
      await refreshLiveIptvRegistry(true).catch(() => undefined);
      invalidateIptvChannelCache();
      tdtCatalogResponseCache.clear();
    } else {
      void refreshLiveIptvRegistry(false).catch(() => undefined);
    }
    const belixSidMatch = String(req.headers.cookie || '').match(/(?:^|;\s*)belix_sid=([^;]+)/);
    const belixSessionKey =
      String(req.headers['x-belix-session'] || '').trim() ||
      (belixSidMatch ? decodeURIComponent(belixSidMatch[1].trim()) : '') ||
      'default';
    const belixActive = isAnyBelixConnected(belixSessionKey);
    const isTvClient = isSmartTvRequest(req);
    const searchQuery = String(req.query.q || '').trim();
    const cacheKey = `${isTvClient ? 'tv' : 'std'}::${belixActive ? belixSessionKey : 'anon'}::${searchQuery.toLowerCase()}`;
    const currentWarmLiveCount = getAllWarmProviderCatalogs().filter(
      (c) => c.liveStreams.length > 0
    ).length;

    if (!forceRefresh) {
      const cachedPayload = tdtCatalogResponseCache.get(cacheKey);
      const cachedWarmCount = Number(
        (cachedPayload?.iptvMeta as { warmProviderCount?: number } | undefined)?.warmProviderCount || 0
      );
      if (cachedPayload) {
        if (cachedWarmCount < currentWarmLiveCount) {
          void buildFreshTdtCatalogPayload({
            cacheKey,
            isTvClient,
            belixActive,
            belixSessionKey,
            searchQuery,
          }).catch(() => undefined);
        }
        res.setHeader('Cache-Control', 'public, max-age=60');
        return res.json(reprioritizeCachedTdtPayload(cachedPayload, isTvClient, belixActive, cacheKey));
      }
      const lastGood = tdtLastGoodPayloadByKey.get(cacheKey);
      if (lastGood && Date.now() - lastGood.ts < 15 * 60 * 1000) {
        void buildFreshTdtCatalogPayload({
          cacheKey,
          isTvClient,
          belixActive,
          belixSessionKey,
          searchQuery,
        }).catch(() => undefined);
        res.setHeader('Cache-Control', 'public, max-age=30');
        return res.json(reprioritizeCachedTdtPayload(lastGood.payload, isTvClient, belixActive, `${cacheKey}:stale`));
      }
      if (!searchQuery && !process.env.VITEST && process.env.NODE_ENV !== 'test') {
        const redisTdt = await redisGetJson<{
          ts: number;
          warmCount: number;
          payload: { success: boolean; iptvMeta: unknown; channels: SpanishTdtChannel[] };
        }>(`catalog:tdt:${cacheKey}`).catch(() => null);
        if (redisTdt?.payload && Array.isArray(redisTdt.payload.channels) && redisTdt.payload.channels.length > 0) {
          tdtLastGoodPayloadByKey.set(cacheKey, redisTdt);
          void buildFreshTdtCatalogPayload({
            cacheKey,
            isTvClient,
            belixActive,
            belixSessionKey,
            searchQuery,
          }).catch(() => undefined);
          res.setHeader('Cache-Control', 'public, max-age=30');
          return res.json(reprioritizeCachedTdtPayload(redisTdt.payload, isTvClient, belixActive, `${cacheKey}:redis`));
        }
      }
    }

    const payload = await buildFreshTdtCatalogPayload({
      cacheKey,
      isTvClient,
      belixActive,
      belixSessionKey,
      searchQuery,
    });
    const warmProviderCount = Number(
      (payload.iptvMeta as { warmProviderCount?: number } | undefined)?.warmProviderCount || 0
    );
    if (warmProviderCount > 0) {
      res.setHeader('Cache-Control', 'public, max-age=60');
    } else {
      res.setHeader('Cache-Control', 'no-store');
    }
    res.json(payload);
  });

  app.get(
    [
      '/naim-cine.m3u',
      '/naimcine.m3u',
      '/naimcine-smarttv.m3u',
      '/NAIM-CINE-Samsung-TV.m3u',
      '/NAIMCINE-Samsung-Tizen.m3u',
      '/riffantv.m3u',
      '/riffantv-smarttv.m3u',
      '/channels.m3u',
      '/playlist.m3u',
      '/iptv.m3u',
      '/naim-cine.m3u8',
      '/api/iptv/playlist.m3u',
    ],
    async (req, res) => {
      const forceRefresh = req.query.refresh === '1';
      if (forceRefresh) {
        await Promise.all([
          refreshLiveIptvRegistry(true).catch(() => undefined),
          refreshFamelackAndWorldCatalog(true).catch(() => undefined),
        ]);
        invalidateIptvChannelCache();
      } else {
        const tasks: Promise<unknown>[] = [refreshLiveIptvRegistry(false).catch(() => undefined)];
        if (getCachedFamelackWorldChannels().length === 0) {
          tasks.push(refreshFamelackAndWorldCatalog(false).catch(() => undefined));
        } else {
          void refreshFamelackAndWorldCatalog(false).catch(() => undefined);
        }
        await Promise.all(tasks);
      }

      const publicOrigin = getPublicOrigin(req);
      const groupFilter = String(req.query.group || '').trim().toLowerCase();
      const countryFilter = String(req.query.country || '').trim().toLowerCase();

      let channels = getAllIptvChannels();
      if (groupFilter && groupFilter !== 'all') {
        channels = channels.filter(
          (ch) =>
            (ch.category || '').toLowerCase() === groupFilter ||
            getIptvMacroGroup(ch.category || 'generalistas') === groupFilter
        );
      }
      if (countryFilter) {
        channels = channels.filter(
          (ch) => (ch.countryCode || '').toLowerCase() === countryFilter
        );
      }

      const lines: string[] = [
        `#EXTM3U x-tvg-url="${publicOrigin}/epg.xml" url-tvg="${publicOrigin}/epg.xml" refresh="3600"`,
      ];

      channels.forEach((ch, idx) => {
        const groupTitle = IPTV_GROUP_TITLES[ch.category] || 'TDT y Directo';
        const epgId = getIptvEpgId(ch.id);
        const chno = ch.dial ? String(ch.dial) : String(idx + 1);
        const officialLogo = ch.logoUrl || resolveOfficialChannelLogoUrl(ch);
        const logoUrl =
          officialLogo && /^https?:\/\//i.test(officialLogo)
            ? officialLogo
            : `${publicOrigin}/api/iptv/logo/${encodeURIComponent(ch.id)}.png`;
        const streamUrl = `${publicOrigin}/api/iptv/live/${encodeURIComponent(ch.id)}.m3u8?abs=1`;
        const safeName = String(ch.name || ch.id).replace(/[\r\n,]+/g, ' ').trim();

        lines.push(
          `#EXTINF:-1 tvg-id="${epgId}" tvg-name="${safeName}" tvg-chno="${chno}" tvg-logo="${logoUrl}" group-title="${groupTitle}",${safeName}`
        );
        lines.push(streamUrl);
      });

      const playlistBody = lines.join('\n') + '\n';
      const forceDownload = req.query.download === '1';

      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', '*');
      res.setHeader('Content-Type', 'audio/x-mpegurl; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Content-Length', String(Buffer.byteLength(playlistBody, 'utf8')));
      if (forceDownload) {
        res.setHeader('Content-Disposition', 'attachment; filename="RIFFANTV-IPTV.m3u"');
      }
      res.send(playlistBody);
    }
  );

  app.get('/api/iptv/status', async (req, res) => {
    if (req.query.refresh === '1') {
      await Promise.all([
        refreshLiveIptvRegistry(true).catch(() => undefined),
        refreshFamelackAndWorldCatalog(true).catch(() => undefined),
      ]);
      invalidateIptvChannelCache();
    } else if (getCachedFamelackWorldChannels().length === 0) {
      await refreshFamelackAndWorldCatalog(false).catch(() => undefined);
    }
    const channels = getAllIptvChannels();
    res.json({
      ok: true,
      totalChannels: channels.length,
      ...getIptvSyncMeta(),
    });
  });

  app.get('/api/iptv/summary', async (req, res) => {
    if (req.query.refresh === '1') {
      await Promise.all([
        refreshLiveIptvRegistry(true).catch(() => undefined),
        refreshFamelackAndWorldCatalog(true).catch(() => undefined),
      ]);
    } else if (getCachedFamelackWorldChannels().length === 0) {
      await refreshFamelackAndWorldCatalog(false).catch(() => undefined);
    }
    const publicOrigin = getPublicOrigin(req);
    const groupFilter = String(req.query.group || '').trim().toLowerCase();
    const countryFilter = String(req.query.country || '').trim().toLowerCase();
    let channels = getAllIptvChannels();
    if (groupFilter && groupFilter !== 'all') {
      channels = channels.filter(
        (ch) =>
          (ch.category || '').toLowerCase() === groupFilter ||
          getIptvMacroGroup(ch.category || 'generalistas') === groupFilter
      );
    }
    if (countryFilter) {
      channels = channels.filter(
        (ch) => (ch.countryCode || '').toLowerCase() === countryFilter
      );
    }

    const catMap: Record<string, { label: string; macroGroup: string; count: number; sampleChannels: string[] }> = {};
    const macroMap: Record<string, { id: string; label: string; count: number }> = {};

    channels.forEach((ch) => {
      const cat = ch.category || 'generalistas';
      const macro = getIptvMacroGroup(cat);
      const groupLabel = IPTV_GROUP_TITLES[cat] || 'TDT y Directo';
      if (!catMap[cat]) {
        catMap[cat] = { label: groupLabel, macroGroup: macro, count: 0, sampleChannels: [] };
      }
      catMap[cat].count++;
      if (catMap[cat].sampleChannels.length < 5) {
        catMap[cat].sampleChannels.push(ch.name);
      }
      if (!macroMap[macro]) {
        macroMap[macro] = {
          id: macro,
          label: IPTV_MACRO_GROUP_LABELS[macro] || macro,
          count: 0,
        };
      }
      macroMap[macro].count++;
    });

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=180');
    res.json({
      ok: true,
      totalChannels: channels.length,
      m3uUrl: `${publicOrigin}/riffantv.m3u`,
      epgUrl: `${publicOrigin}/epg.xml`,
      riffantvM3uUrl: `${publicOrigin}/riffantv.m3u`,
      riffantvEpgUrl: `${publicOrigin}/epg.xml`,
      tvUrl: `${publicOrigin}/tv`,
      legacyM3uUrl: `${publicOrigin}/naim-cine.m3u`,
      groups: Object.values(macroMap),
      categories: Object.entries(catMap).map(([id, info]) => ({
        id,
        label: info.label,
        macroGroup: info.macroGroup,
        count: info.count,
        sampleChannels: info.sampleChannels,
      })),
      channels: channels.map((c, idx) => ({
        id: c.id,
        dial: c.dial || idx + 1,
        name: c.name,
        category: c.category,
        macroGroup: getIptvMacroGroup(c.category || 'generalistas'),
        countryCode: c.countryCode || undefined,
        network: c.network || undefined,
        groupTitle: IPTV_GROUP_TITLES[c.category] || 'TDT y Directo',
        quality: c.quality || '1080p HD',
        shortMark: c.shortMark || c.name.slice(0, 4).toUpperCase(),
        brandTone: c.brandTone || '#7C3AED',
        logoUrl: c.logoUrl || `${publicOrigin}/api/iptv/logo/${encodeURIComponent(c.id)}.png`,
      })),
    });
  });

  app.get('/api/iptv/logo/:channelId', (req, res) => {
    const rawId = String(req.params.channelId || '').replace(/\.png$/i, '');
    const ch = getIptvChannelById(rawId);
    const png = renderIptvChannelPng(ch?.shortMark || rawId.slice(0, 3), ch?.brandTone || '#E11D48');

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Content-Length', String(png.length));
    res.end(png);
  });

  app.get('/api/iptv/live/:channelId', async (req, res) => {
    const rawId = String(req.params.channelId || '').replace(/\.m3u8$/i, '');
    if (getAllWarmProviderCatalogs().length === 0) {
      await waitForWarmLiveCatalogs(1500).catch(() => {});
      if (getAllWarmProviderCatalogs().length > 0) {
        invalidateIptvChannelCache();
      }
    }
    const channel = getIptvChannelById(rawId);
    if (!channel) {
      return res.status(404).send('Channel not found');
    }

    const publicOrigin = req.query.abs === '1' ? getPublicOrigin(req) : '';
    const forceAacOverride = req.query.aac === '1';
    const isProbeReq =
      req.method === 'HEAD' ||
      req.query.probe === '1' ||
      req.headers['x-riffan-probe'] === '1';
    const cached = iptvChannelResolveCache.get(channel.id);
    if (cached && isPromoTrapStream(cached.rawM3u8Url)) {
      iptvChannelResolveCache.delete(channel.id);
    } else if (cached && Date.now() - cached.ts < (cached.isDvb ? 10 * 60 * 1000 : 45_000)) {
      if (cached.isDvb) {
        const activeDvbPath = getActiveDvbSessionPath(cached.rawM3u8Url, 'hd', !isProbeReq);
        const dvbText =
          (activeDvbPath &&
            readLiveDvbPlaylistForIptv(activeDvbPath, publicOrigin, {
              touchSession: !isProbeReq,
            })) ||
          (!isProbeReq
            ? await resolveDvbIptvPlaylistText(cached.rawM3u8Url, cached.referer, publicOrigin)
            : null);
        if (dvbText) {
          cached.ts = Date.now();
          return sendStabilizedIptvM3u8(res, channel.id, dvbText, isProbeReq);
        }
        if (isProbeReq) {
          const probeManifest = await fetchUpstreamManifestText(cached.rawM3u8Url, cached.referer, true);
          if (probeManifest) {
            return sendIptvM3u8Response(
              res,
              rewriteManifestForSamsungIptv(
                trimLiveDvrManifestForIptv(probeManifest.text, 6),
                probeManifest.finalUrl,
                cached.referer,
                true,
                false,
                publicOrigin
              )
            );
          }
        }
        iptvChannelResolveCache.delete(channel.id);
      } else {
        const manifestObj = await fetchUpstreamManifestText(
          cached.rawM3u8Url,
          cached.referer,
          forceAacOverride || cached.forceAac
        );
        if (manifestObj) {
          const unwrapped = await unwrapMasterPlaylistForIptv(
            manifestObj,
            cached.referer,
            forceAacOverride || cached.forceAac
          );
          if (unwrapped) {
            const trimmedText = trimLiveDvrManifestForIptv(unwrapped.text, 6);
            const rewritten = rewriteManifestForSamsungIptv(
              trimmedText,
              unwrapped.finalUrl,
              cached.referer,
              forceAacOverride || cached.forceAac,
              false,
              publicOrigin,
              isProbeReq ? undefined : `iptv:${channel.id}`
            );
            if (!isProbeReq) {
              cached.ts = Date.now();
            }
            return sendStabilizedIptvM3u8(res, channel.id, rewritten, isProbeReq);
          }
        }
        iptvChannelResolveCache.delete(channel.id);
      }
    }

    const markTrackDown = (url: string, statusCode = 502) => {
      const prev = channelHealthMonitor.getTrackHealth(url);
      channelHealthMonitor.setTrackHealth(url, {
        status: 'down',
        statusCode,
        failCount: (prev?.failCount || 0) + 1,
        checkedAt: Date.now(),
      });
    };

    const rawTracks: SpanishTdtChannel['channels'] = (
      Array.isArray(channel.channels)
        ? (channel.channels as SpanishTdtChannel['channels'])
        : []
    ).filter((tr) => !isRemovedLaligaTrackSignal(channel.id, tr));
    const triedDvbUrls = new Set<string>();
    const belixSidMatch = String(req.headers.cookie || '').match(/(?:^|;\s*)belix_sid=([^;]+)/);
    const belixSessionKey =
      String(req.headers['x-belix-session'] || '').trim() ||
      (belixSidMatch ? decodeURIComponent(belixSidMatch[1].trim()) : '') ||
      'default';
    const isTvLiveReq = isSmartTvRequest(req);
    const belixLiveConnected = isAnyBelixConnected(belixSessionKey);
    // Keep playlist polls pinned to the last winning Xtream provider or Belix track so
    // hls.js never alternates between streams with unrelated media-sequences.
    if (!isProbeReq) {
      const sticky = stickyIptvProviderCache.get(channel.id);
      if (sticky && Date.now() - sticky.ts < 3 * 60 * 1000) {
        if (sticky.kind === 'provider') {
          const stickyManifest = await resolveProviderLiveManifest(
            sticky.providerId,
            sticky.streamId,
            publicOrigin,
            {
              allowDvbTranscode: true,
              preferAac: isTvLiveReq || forceAacOverride,
              maxBudgetMs: 4_000,
            }
          ).catch(() => null);
          if (stickyManifest) {
            sticky.ts = Date.now();
            return sendStabilizedIptvM3u8(res, channel.id, stickyManifest, isProbeReq);
          }
          stickyIptvProviderCache.delete(channel.id);
        } else if (sticky.kind === 'belix') {
          if (belixLiveConnected) {
            const stickyBelix = await resolveBelixManifest(
              sticky.belixStreamId,
              publicOrigin,
              belixSessionKey,
              channel.name,
              { allowDvbTranscode: true, maxBudgetMs: 4_000 }
            ).catch(() => null);
            if (stickyBelix) {
              sticky.ts = Date.now();
              return sendStabilizedIptvM3u8(res, channel.id, stickyBelix, isProbeReq);
            }
          }
          stickyIptvProviderCache.delete(channel.id);
        }
      }
    }
    const tracks: SpanishTdtChannel['channels'] = sortTdtTracksForProfile(
      channelHealthMonitor.prioritizeTracks(rawTracks) as SpanishTdtChannel['channels'],
      channel.id,
      { isTvClient: isTvLiveReq, belixActive: belixLiveConnected }
    );

    const resolveSingleIptvTrack = async (
      track: SpanishTdtChannel['channels'][number]
    ): Promise<{
      rewritten: string;
      cacheEntry?: {
        rawM3u8Url: string;
        referer: string;
        forceAac: boolean;
        isPublicCorsCdn: boolean;
        isDvb: boolean;
        ts: number;
      };
      providerRef?: { providerId: string; streamId: string };
      belixRef?: { belixStreamId: string };
    } | null> => {
      try {
        const sourceUrl = String(track?.sourceUrl || '').trim();
        if (!sourceUrl) return null;
        if (isRemovedLaligaTrackSignal(channel.id, track)) return null;
        if (isPromoTrapStream(sourceUrl)) return null;
        const labelAndSrc = `${sourceUrl} ${track?.label || ''}`;
        if (channel.id === 'tdt-antena3' && /397605|antena3\.ro|antena\s*3\s*cnn/i.test(labelAndSrc)) {
          return null;
        }
        if (
          (channel.id.startsWith('mplus-') || channel.id.startsWith('dazn-')) &&
          /769033|769035|\bbein\b/i.test(labelAndSrc)
        ) {
          return null;
        }

        const isElahmad = track.resolverType === 'elahmad_live' || isElahmadUrl(sourceUrl);
        if (isElahmad) {
          const elResolved = await resolveElahmadChannelToHls(sourceUrl);
          if (!elResolved || elResolved.isYoutube) return null;
          const signedElUrl = await maybeSignEasyBroadcastUrl(elResolved.streamUrl);
          const manifestObj = await fetchUpstreamManifestText(signedElUrl, elResolved.referer, forceAacOverride);
          if (!manifestObj) return null;
          const unwrapped = await unwrapMasterPlaylistForIptv(manifestObj, elResolved.referer, forceAacOverride);
          if (!unwrapped) return null;
          const segOk = await verifyIptvMediaManifestSegments(
            unwrapped.text,
            unwrapped.finalUrl,
            elResolved.referer
          );
          if (!segOk) return null;
          const trimmedText = trimLiveDvrManifestForIptv(unwrapped.text, 6);
          const rewritten = rewriteManifestForSamsungIptv(
            trimmedText,
            unwrapped.finalUrl,
            elResolved.referer,
            forceAacOverride,
            false,
            publicOrigin,
            isProbeReq ? undefined : `iptv:${channel.id}`
          );
          return {
            rewritten,
            cacheEntry: {
              rawM3u8Url: unwrapped.finalUrl,
              referer: elResolved.referer,
              forceAac: forceAacOverride,
              isPublicCorsCdn: false,
              isDvb: false,
              ts: Date.now(),
            },
          };
        }

        const isRawMpegTs =
          /\.ts(?:\?|$)|\/(?:udp|rtp)\/\d{1,3}(?:\.\d{1,3}){3}:\d{1,5}(?:[/?#]|$)/i.test(
            sourceUrl
          );
        const isDirectHls =
          track.resolverType === 'tdt_hls' ||
          track.resolverType === 'direct_hls' ||
          /\.m3u8(\?|$)/i.test(sourceUrl) ||
          isRawMpegTs;

        if (sourceUrl.startsWith('/api/belix/stream/')) {
          if (!isAnyBelixConnected(belixSessionKey)) {
            markTrackDown(sourceUrl, 503);
            return null;
          }
          const belixStreamId = sourceUrl.split('/').pop()?.replace(/\.m3u8.*$/i, '') || '';
          const belixManifest = await resolveBelixManifest(
            belixStreamId,
            publicOrigin,
            belixSessionKey,
            channel.name,
            { allowDvbTranscode: !isProbeReq }
          );
          if (!belixManifest) {
            markTrackDown(sourceUrl, 503);
            return null;
          }
          return { rewritten: belixManifest, belixRef: { belixStreamId } };
        }

        if (sourceUrl.startsWith('/api/providers/live/')) {
          const provMatch = sourceUrl.match(
            /^\/api\/providers\/live\/([^/]+)\/([^/?#]+?)(?:\.m3u8)?(?:[?#]|$)/i
          );
          if (!provMatch) {
            markTrackDown(sourceUrl, 400);
            return null;
          }
          const providerId = decodeURIComponent(provMatch[1]);
          const streamId = decodeURIComponent(provMatch[2]);
          const providerManifest = await resolveProviderLiveManifest(
            providerId,
            streamId,
            publicOrigin,
            {
              allowDvbTranscode: !isProbeReq,
              preferAac: isTvLiveReq || forceAacOverride,
            }
          );
          if (!providerManifest) {
            markTrackDown(sourceUrl, 503);
            return null;
          }
          return { rewritten: providerManifest, providerRef: { providerId, streamId } };
        }

        if (isDirectHls) {
          const cleanUrl = await maybeSignEasyBroadcastUrl(
            sourceUrl.replace(/[?&]profile=(hd|fast)\b/gi, '')
          );
          const referer =
            resolveKnownUpstreamReferer(cleanUrl, (track as { referer?: string }).referer) ||
            new URL(cleanUrl).origin + '/';
          const forceAac = forceAacOverride;

          const isUdpxyRelay =
            /\/(?:udp|rtp)\/\d{1,3}(?:\.\d{1,3}){3}:\d{1,5}(?:[/?#]|$)/i.test(cleanUrl);
          const isDirectMpegTs = /\.ts(?:\?|$)/i.test(cleanUrl) || isUdpxyRelay;
          if (isDvbHeadendStream(cleanUrl) || isDirectMpegTs) {
            if (isDirectMpegTs && !isDvbHeadendStream(cleanUrl)) {
              const allowLocalUdpxy = isUdpxyRelay && process.env.ALLOW_LOCAL_UDPXY === '1';
              if (!allowLocalUdpxy) {
                try {
                  await assertSafeProxyUrl(cleanUrl);
                } catch {
                  markTrackDown(sourceUrl, 403);
                  return null;
                }
              }
            }
            if (triedDvbUrls.has(cleanUrl)) return null;
            triedDvbUrls.add(cleanUrl);
            const activeDvbPath = getActiveDvbSessionPath(cleanUrl, 'hd', !isProbeReq);
            const dvbPlaylist =
              (activeDvbPath &&
                readLiveDvbPlaylistForIptv(activeDvbPath, publicOrigin, {
                  touchSession: !isProbeReq,
                })) ||
              (!isProbeReq ? await resolveDvbIptvPlaylistText(cleanUrl, referer, publicOrigin) : null);
            if (dvbPlaylist) {
              return {
                rewritten: dvbPlaylist,
                cacheEntry: {
                  rawM3u8Url: cleanUrl,
                  referer,
                  forceAac: false,
                  isPublicCorsCdn: false,
                  isDvb: true,
                  ts: Date.now(),
                },
              };
            }
            if (isDirectMpegTs && !isDvbHeadendStream(cleanUrl)) {
              if (!isProbeReq) markTrackDown(sourceUrl, 502);
              return null;
            }
            const probeManifest = await fetchUpstreamManifestText(cleanUrl, referer, true);
            if (!probeManifest) {
              markTrackDown(sourceUrl, 502);
              return null;
            }
            const trimmedFallback = trimLiveDvrManifestForIptv(probeManifest.text, 6);
            const rewrittenFallback = rewriteManifestForSamsungIptv(
              trimmedFallback,
              probeManifest.finalUrl,
              referer,
              true,
              false,
              publicOrigin
            );
            return { rewritten: rewrittenFallback };
          }

          const manifestObj = await fetchUpstreamManifestText(cleanUrl, referer, forceAac);
          if (!manifestObj) {
            markTrackDown(sourceUrl, 502);
            return null;
          }
          const unwrapped = await unwrapMasterPlaylistForIptv(manifestObj, referer, forceAac);
          if (!unwrapped) {
            markTrackDown(sourceUrl, 404);
            return null;
          }
          const segOk = await verifyIptvMediaManifestSegments(
            unwrapped.text,
            unwrapped.finalUrl,
            referer
          );
          if (!segOk) {
            markTrackDown(sourceUrl, 403);
            return null;
          }
          const trimmedText = trimLiveDvrManifestForIptv(unwrapped.text, 6);
          const rewritten = rewriteManifestForSamsungIptv(
            trimmedText,
            unwrapped.finalUrl,
            referer,
            forceAac,
            false,
            publicOrigin,
            isProbeReq ? undefined : `iptv:${channel.id}`
          );
          return {
            rewritten,
            cacheEntry: {
              rawM3u8Url: unwrapped.finalUrl,
              referer,
              forceAac,
              isPublicCorsCdn: false,
              isDvb: false,
              ts: Date.now(),
            },
          };
        }

        const fullTarget = /^https?:\/\//i.test(sourceUrl) ? sourceUrl : `https://${sourceUrl}`;
        let directSports = await extractLiveSportsHlsDirect(fullTarget);
        if (directSports?.isBrokenGreenFeed) return null;

        const isKnownDirectMirror = /footunder\.online|tilinhd\.|streamxhd\./i.test(fullTarget);
        if (!directSports && !isKnownDirectMirror) {
          directSports = await sniffStreamWithHeadless(fullTarget);
        }
        if (!directSports || !directSports.streamUrl || directSports.isDirectMp4) return null;

        const manifestObj = await fetchUpstreamManifestText(
          directSports.streamUrl,
          directSports.referer,
          false
        );
        if (!manifestObj) return null;

        const unwrapped = await unwrapMasterPlaylistForIptv(manifestObj, directSports.referer, false);
        if (!unwrapped) return null;

        const clean = await verifyM3u8HasCleanVideoFrame(
          unwrapped.text,
          unwrapped.finalUrl,
          directSports.referer
        );
        if (!clean) return null;

        const trimmedText = trimLiveDvrManifestForIptv(unwrapped.text, 6);
        const rewritten = rewriteManifestForSamsungIptv(
          trimmedText,
          unwrapped.finalUrl,
          directSports.referer,
          forceAacOverride,
          false,
          publicOrigin,
          isProbeReq ? undefined : `iptv:${channel.id}`
        );
        return {
          rewritten,
          cacheEntry: {
            rawM3u8Url: unwrapped.finalUrl,
            referer: directSports.referer,
            forceAac: forceAacOverride,
            isPublicCorsCdn: false,
            isDvb: false,
            ts: Date.now(),
          },
        };
      } catch {
        return null;
      }
    };

    for (let i = 0; i < tracks.length; i += 3) {
      const batch = tracks.slice(i, i + 3);
      let resolvedFirst = false;
      try {
        const hit = await Promise.any(
          batch.map(async (tr, idx) => {
            if (idx > 0) {
              await new Promise<void>((r) => setTimeout(r, idx * 280));
            }
            if (resolvedFirst) {
              throw new Error('Already resolved by faster track');
            }
            const resItem = await resolveSingleIptvTrack(tr);
            if (!resItem || !resItem.rewritten) {
              throw new Error('Track unresolved');
            }
            resolvedFirst = true;
            return resItem;
          })
        );
        if (hit) {
          if (hit.cacheEntry) {
            iptvChannelResolveCache.set(channel.id, hit.cacheEntry);
          } else if (hit.providerRef && !isProbeReq) {
            stickyIptvProviderCache.set(channel.id, {
              kind: 'provider',
              providerId: hit.providerRef.providerId,
              streamId: hit.providerRef.streamId,
              ts: Date.now(),
            });
          } else if (hit.belixRef && !isProbeReq) {
            stickyIptvProviderCache.set(channel.id, {
              kind: 'belix',
              belixStreamId: hit.belixRef.belixStreamId,
              ts: Date.now(),
            });
          }
          return sendStabilizedIptvM3u8(res, channel.id, hit.rewritten, isProbeReq);
        }
      } catch {
        // continue to next batch of alternatives
      }
    }

    // Last-resort dynamic lookup across warm Xtream catalogs by channel name before returning 424
    if (!isProbeReq) {
      const triedUrls = new Set(tracks.map((tr) => String(tr.sourceUrl || '').trim()));
      const targetNorm = normalizeAsianChannelGroupingKey(channel.name || channel.id);
      if (targetNorm && targetNorm.length >= 3) {
        const dynamicCandidates: Array<{ providerId: string; streamId: string; url: string }> = [];
        for (const cat of getAllWarmProviderCatalogs()) {
          if (isProviderCircuitOpen(cat.providerId) || isProviderCircuitOpen(`${cat.providerId}:live`)) {
            continue;
          }
          const match = cat.liveStreams.find((s) => {
            const sid = String(s.streamId || '').trim();
            if (!sid) return false;
            const candidateUrl = `/api/providers/live/${encodeURIComponent(cat.providerId)}/${encodeURIComponent(sid)}.m3u8`;
            if (triedUrls.has(candidateUrl)) return false;
            return normalizeAsianChannelGroupingKey(s.name || '') === targetNorm;
          });
          if (match) {
            const sid = String(match.streamId).trim();
            const candidateUrl = `/api/providers/live/${encodeURIComponent(cat.providerId)}/${encodeURIComponent(sid)}.m3u8`;
            triedUrls.add(candidateUrl);
            dynamicCandidates.push({ providerId: cat.providerId, streamId: sid, url: candidateUrl });
            if (dynamicCandidates.length >= 2) break;
          }
        }
        for (const cand of dynamicCandidates) {
          const manifest = await resolveProviderLiveManifest(
            cand.providerId,
            cand.streamId,
            publicOrigin,
            {
              allowDvbTranscode: true,
              preferAac: isTvLiveReq || forceAacOverride,
              maxBudgetMs: 4_500,
            }
          ).catch(() => null);
          if (manifest) {
            stickyIptvProviderCache.set(channel.id, {
              kind: 'provider',
              providerId: cand.providerId,
              streamId: cand.streamId,
              ts: Date.now(),
            });
            return sendStabilizedIptvM3u8(res, channel.id, manifest, isProbeReq);
          }
        }
      }
    }

    return res.status(424).send('Canal temporalmente sin señal disponible');
  });

  app.get(['/epg.xml', '/riffantv-epg.xml', '/api/iptv/epg.xml'], async (req, res) => {
    try {
      const publicOrigin = getPublicOrigin(req);
      const forceDownload = req.query.download === '1';
      let xmlPayload = epgXmlResponseCache.get(publicOrigin);
      if (!xmlPayload) {
        const store = await loadSpanishEpgSchedule();
        const channels = getAllIptvChannels();
        const xmlParts: string[] = [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<tv generator-info-name="RIFFANTV IPTV EPG" generator-info-url="' +
            escapeXmlText(publicOrigin) +
            '">',
        ];

        const emittedChannelIds = new Set<string>();
        for (const ch of channels) {
          const epgId = getIptvEpgId(ch.id);
          if (emittedChannelIds.has(epgId)) continue;
          emittedChannelIds.add(epgId);
          const officialLogo = ch.logoUrl || resolveOfficialChannelLogoUrl(ch);
          const logoUrl =
            officialLogo && /^https?:\/\//i.test(officialLogo)
              ? officialLogo
              : `${publicOrigin}/api/iptv/logo/${encodeURIComponent(ch.id)}.png`;
          xmlParts.push(`  <channel id="${escapeXmlText(epgId)}">`);
          xmlParts.push(`    <display-name lang="es">${escapeXmlText(ch.name)}</display-name>`);
          xmlParts.push(`    <icon src="${escapeXmlText(logoUrl)}" />`);
          xmlParts.push('  </channel>');
        }

        const now = Date.now();
        for (const ch of channels) {
          const epgId = getIptvEpgId(ch.id);
          const events = store.get(epgId) || [];
          if (events.length > 0) {
            for (const ev of events) {
              xmlParts.push(
                `  <programme start="${formatXmltvUtcTime(ev.startMs)}" stop="${formatXmltvUtcTime(
                  ev.stopMs
                )}" channel="${escapeXmlText(epgId)}">`
              );
              xmlParts.push(`    <title lang="es">${escapeXmlText(ev.title)}</title>`);
              if (ev.subtitle) {
                xmlParts.push(`    <sub-title lang="es">${escapeXmlText(ev.subtitle)}</sub-title>`);
              }
              if (ev.description) {
                xmlParts.push(`    <desc lang="es">${escapeXmlText(ev.description)}</desc>`);
              }
              if (ev.category) {
                xmlParts.push(`    <category lang="es">${escapeXmlText(ev.category)}</category>`);
              }
              xmlParts.push('  </programme>');
            }
          } else {
            const blockDuration = 4 * 60 * 60 * 1000;
            const currentBlockStart = Math.floor(now / blockDuration) * blockDuration;
            for (let b = 0; b < 6; b++) {
              const bStart = currentBlockStart + b * blockDuration;
              const bStop = bStart + blockDuration;
              const blockTitle = ch.category?.includes('futbol') || ch.category?.includes('movistar') || ch.category?.includes('dazn')
                ? `${ch.name} · Fútbol y Deportes en Directo HD`
                : ch.category === 'documentales'
                ? `${ch.name} · Documentales y Naturaleza HD`
                : ch.category === 'cine_series'
                ? `${ch.name} · Cine y Series en Emisión Continua`
                : `${ch.name} · Emisión en Directo HD`;

              xmlParts.push(
                `  <programme start="${formatXmltvUtcTime(bStart)}" stop="${formatXmltvUtcTime(bStop)}" channel="${escapeXmlText(epgId)}">`
              );
              xmlParts.push(`    <title lang="es">${escapeXmlText(blockTitle)}</title>`);
              xmlParts.push(`    <desc lang="es">${escapeXmlText(ch.description || `Transmisión oficial en directo de ${ch.name} sin cortes para Smart TV.`)}</desc>`);
              xmlParts.push(`    <category lang="es">${escapeXmlText(IPTV_GROUP_TITLES[ch.category] || 'Directo')}</category>`);
              xmlParts.push('  </programme>');
            }
          }
        }

        xmlParts.push('</tv>');
        xmlPayload = xmlParts.join('\n');
        epgXmlResponseCache.set(publicOrigin, xmlPayload);
      }

      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      // ETag estable por contenido: los clientes XMLTV que revalidan reciben 304
      // y ahorran la descarga completa de la guía.
      const epgEtag = buildCatalogEtag(xmlPayload);
      res.setHeader('ETag', epgEtag);
      const ifNoneMatch = String(req.headers['if-none-match'] || '').trim();
      if (ifNoneMatch && ifNoneMatch.split(',').some((t) => t.trim() === epgEtag || t.trim() === '*')) {
        res.status(304);
        res.end();
        return;
      }
      if (forceDownload) {
        res.setHeader('Content-Disposition', 'attachment; filename="RIFFANTV-EPG.xml"');
      }
      res.send(xmlPayload);
    } catch (err) {
      logger.warn({ err }, '/epg.xml error');
      res.status(500).type('application/xml').send('<tv></tv>');
    }
  });
}
