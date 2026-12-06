/**
 * @module server/routes/iptv
 * @description TDT catalog API + Smart TV IPTV suite (.m3u playlists, live HLS resolver, PNG channel badges, and XMLTV /epg.xml).
 */
import crypto from 'crypto';
import zlib from 'zlib';
import type { Express, Request, Response } from 'express';
import type { SpanishTdtChannel } from '../../src/typesMediaAndSports.ts';
import { resolveOfficialChannelLogoUrl } from '../../src/shared/channelLogos.ts';
import { logger } from '../utils/logger.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import {
  isDvbHeadendStream,
  maybeSignEasyBroadcastUrl,
  resolveKnownUpstreamReferer,
} from '../extractors/httpHelpers.ts';
import { extractLiveSportsHlsDirect, sniffStreamWithHeadless, verifyM3u8HasCleanVideoFrame } from '../extractors/sportsExtractor.ts';
import { isElahmadUrl, resolveElahmadChannelToHls } from '../extractors/elahmadExtractor.ts';
import { SPANISH_TDT_CHANNELS } from '../data/tdtChannels.ts';
import {
  applySyncedStreamsToChannels,
  getIptvSyncMeta,
  refreshLiveIptvRegistry,
} from '../services/iptvPlaylistService.ts';
import { channelHealthMonitor } from '../services/channelHealthMonitor.ts';
import { livePushHub } from '../services/livePushHub.ts';
import { loadSpanishEpgSchedule } from '../services/epgService.ts';
import {
  getAllIptvChannels,
  getIptvChannelById,
  invalidateIptvChannelCache,
  onIptvCacheInvalidated,
} from './iptvHelpers/iptvChannelRegistry.ts';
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
  waitForWarmCatalogs,
} from '../services/providers/xtreamMultiProviderService.ts';
import {
  getCachedVisualStatus,
  probeVisualStreamHealth,
  setCachedVisualStatus,
} from '../services/visualStreamVerifier.ts';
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
import {
  createCanonicalChannelSeal,
  enforceStrictChannelSelection,
} from '../services/canonicalChannelSeal.ts';
import { channelRingBuffer } from '../services/channelRingBuffer.ts';
import { warmChannelIntoRingBuffer } from '../services/channelStreamSupervisor.ts';

export function getLiveVoiceChannels() {
  const merged = applySyncedStreamsToChannels(SPANISH_TDT_CHANNELS);
  return channelHealthMonitor.prioritizeChannels(merged).map((ch) => ({
    ...ch,
    logoUrl: ch.logoUrl || resolveOfficialChannelLogoUrl(ch) || undefined,
  }));
}

interface IptvChannelResolveCacheEntry {
  rawM3u8Url: string;
  sourceUrl?: string;
  providerId?: string;
  streamId?: string;
  referer: string;
  forceAac: boolean;
  isPublicCorsCdn: boolean;
  isDvb?: boolean;
  ts: number;
}

const iptvChannelResolveCache = new LruTtlCache<string, IptvChannelResolveCacheEntry>(
  250,
  20 * 60 * 1000
);

const iptvRenderedManifestCache = new LruTtlCache<
  string,
  { body: string; isDvb: boolean; sourceUrl: string; ts: number }
>(250, 4_500);

const m3uResponseCache = new LruTtlCache<
  string,
  { body: string; gzip: Buffer; etag: string; warmCount: number; builtAt: number }
>(24, 60_000);

const epgXmlResponseCache = new LruTtlCache<string, string>(6, 5 * 60 * 1000);
const tdtCatalogResponseCache = new LruTtlCache<string, { success: boolean; iptvMeta: unknown; channels: SpanishTdtChannel[] }>(8, 120 * 1000);
const iptvRingRefreshDebounce = new LruTtlCache<string, boolean>(200, 2_500);

onIptvCacheInvalidated(() => {
  tdtCatalogResponseCache.clear();
  m3uResponseCache.clear();
  iptvRenderedManifestCache.clear();
});

const SPORTS_SLATE_CATEGORIES = new Set([
  'movistar',
  'dazn',
  'uk_sports',
  'china_football',
  'beinsports',
  'bein_arabic',
  'espn',
  'dsports',
  'tnt_space',
  'world_cricket',
  'noticias_deportes',
  'rbtv_sports',
]);

export function isSportsOrSlateProneChannel(ch: {
  id?: string;
  name?: string;
  category?: string;
}): boolean {
  const cat = String(ch.category || '').toLowerCase();
  if (SPORTS_SLATE_CATEGORIES.has(cat)) return true;
  const blob = `${ch.id || ''} ${ch.name || ''}`;
  return /(?:dazn|laliga|la\s*liga|movistar|m\+\s*(?:liga|deportes|campeones|vamos|plus)|campeones|champions|f1|motogp|deportes|vamos|hypermotion|fut-|mux-|live-sports)/i.test(
    blob
  );
}

function unwrapIptvProxyTrackUrl(rawUrl: string): {
  targetUrl: string;
  proxyReferer?: string;
  proxyForceAac: boolean;
} {
  const trimmed = String(rawUrl || '').trim();
  if (!/^\/api\/(?:hls-proxy|ts-proxy)\b/i.test(trimmed)) {
    return { targetUrl: trimmed, proxyForceAac: false };
  }
  try {
    const parsed = new URL(trimmed, 'http://localhost');
    const inner = parsed.searchParams.get('url');
    const ref = parsed.searchParams.get('referer') || undefined;
    const proxyForceAac = parsed.searchParams.get('aac') === '1';
    if (inner && /^https?:\/\//i.test(inner)) {
      return { targetUrl: inner, proxyReferer: ref, proxyForceAac };
    }
  } catch {
    // ignore malformed proxy URL
  }
  return { targetUrl: trimmed, proxyForceAac: false };
}

function parseProviderLiveRouteUrl(rawUrl: string): { providerId: string; streamId: string } | null {
  const match = String(rawUrl || '')
    .trim()
    .match(/^\/api\/providers\/live\/([^/]+)\/([^/?#]+?)(?:\.m3u8)?(?:\?.*)?$/i);
  if (!match) return null;
  try {
    return {
      providerId: decodeURIComponent(match[1]),
      streamId: decodeURIComponent(match[2]),
    };
  } catch {
    return { providerId: match[1], streamId: match[2] };
  }
}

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
  res.setHeader('Cache-Control', 'public, max-age=1, s-maxage=1, stale-while-revalidate=2');
  res.setHeader('CDN-Cache-Control', 'public, s-maxage=1, stale-while-revalidate=2');
  res.setHeader('Content-Length', String(Buffer.byteLength(cleanBody, 'utf8')));
  return res.send(cleanBody);
}



const TOP_FLAGSHIP_TDT_IDS = [
  'tdt-la1',
  'tdt-la2',
  'tdt-antena3',
  'tdt-cuatro',
  'tdt-telecinco',
  'tdt-lasexta',
  'tdt-boing',
  'tdt-teledeporte',
  'tdt-gol',
  'dazn-laliga',
  'dazn-laliga2',
  'mplus-laliga',
  'mplus-champions',
  'dazn-1',
  'dazn-f1',
  'mplus-canal',
  'mplus-vamos',
  'mplus-hypermotion',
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
  if (channelId === 'tdt-antena3') {
    if (options?.isTvClient) return false;
    const isShark = /shark\s*pro/i.test(lbl) || /\/api\/providers\/live\/shark-pro\//i.test(src);
    return (
      isShark &&
      (/720p/i.test(lbl) || (/\bhd\b/i.test(lbl) && !/\b(?:1080|fhd|4k|uhd|2160|sd)\b/i.test(lbl)))
    );
  }
  if (channelId === 'tdt-lasexta') {
    if (options?.isTvClient) return false;
    const isUltra = /ultra\s*vip/i.test(lbl) || /\/api\/providers\/live\/ultra-vip\//i.test(src);
    return isUltra && /\b(?:4k|uhd|2160)\b/i.test(lbl);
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
  return [...tracks].sort((a, b) => {
    const score = (tr: T) => {
      const src = String(tr.sourceUrl || '');
      const cleanQ = String(tr.quality || '').trim();
      const strippedLbl = String(tr.label || '')
        .replace(/\b(?:vod\s*4k|dana\s*4k(?:\s*pro)?|shark\s*pro|octopus\s*tv|ultra\s*vip|24tv|sult[\s-]*vo)\b/gi, ' ');
      const metaScore = inferProviderQualityMeta(cleanQ || strippedLbl).score;
      const isBelix = src.startsWith('/api/belix/');
      if (isBelix && !belixActive) return -50_000;
      const visualStatus = getCachedVisualStatus(src);
      if (visualStatus?.status === 'slate_waiting') return -45_000;
      const healthStatus = tr.health?.status || channelHealthMonitor.getTrackHealth(src)?.status;
      if (healthStatus === 'down') return -20_000;
      const degradedPenalty = healthStatus === 'degraded' ? -800 : 0;
      const isHevcTrack =
        /\b(?:hevc|h\.?265|x265|4k|uhd|2160)\b/i.test(`${cleanQ} ${strippedLbl}`) ||
        /\/live\/ultra-vip\/(?:738727|738728|720483)\b/i.test(src);
      if (isExplicitPriorityChannelTrack(channelId, tr, { isTvClient })) return 100_000;
      const isEs = String(tr.lang || '').toUpperCase() === 'ES' ? 10_000 : 0;
      const isProviderFeed = src.startsWith('/api/providers/');
      const isNativeTdt =
        isBelix ||
        src.includes('90.163.85.113:8093') ||
        src.startsWith('/api/dvb-live') ||
        (tr.resolverType === 'tdt_hls' &&
          /(?:rtvelivestream\.rtve\.es|3catdirectes\.cat|eitb\.eus|rmtv\.akamaized\.net|atresmedia|mediaset|dvb-live)/i.test(
            src
          ));
      const isScraper =
        tr.resolverType === 'sports_channel' ||
        /streamxhd|footunder|rojadirectv|tilinhd/i.test(src);
      const trustBonus = !isScraper && (isProviderFeed || isNativeTdt) ? 5_000 : 0;
      if (isHevcTrack) return isTvClient ? isEs - 2_000 : isEs + trustBonus + 150 + degradedPenalty;
      const isSultVo =
        /\/api\/providers\/live\/sult-vo\//i.test(src) || /sult[\s-]*vo/i.test(tr.label || '');
      const isPrimaryReliable =
        /\/api\/providers\/live\/(?:ultra-vip|vod-4k|shark-pro|octopus-tv)\//i.test(src);
      const providerStabilityBonus = isPrimaryReliable ? 220 : isSultVo ? -180 : 0;
      return isEs + trustBonus + metaScore + (isNativeTdt ? 80 : 0) + providerStabilityBonus + degradedPenalty;
    };
    return score(b) - score(a);
  });
}

let topTdtPrewarmPromise: Promise<void> | null = null;

export async function prewarmTopTdtLiveChannels(): Promise<void> {
  if (topTdtPrewarmPromise) return topTdtPrewarmPromise;
  const run = async () => {
    try {
      const merged = getAllIptvChannels();
      const flagshipSet = new Set<string>(TOP_FLAGSHIP_TDT_IDS);
      const targets = merged.filter((ch) => flagshipSet.has(ch.id));
      if (targets.length === 0) return;

      await channelHealthMonitor.prewarmFlagshipSignals(targets, targets.length, { force: true }).catch(() => {});

      const visualSlateCandidates: Array<{ sourceUrl: string; resolverType?: string }> = [];
      const warmQueue = [...targets];
      const concurrency = 4;

      await Promise.all(
        Array.from({ length: Math.min(concurrency, warmQueue.length) }, async () => {
          while (warmQueue.length > 0) {
            const ch = warmQueue.shift();
            if (!ch) break;
            const cached = iptvChannelResolveCache.get(ch.id);
            if (cached && Date.now() - cached.ts < 90_000) continue;

            const isSports = isSportsOrSlateProneChannel(ch);
            const sortedTracks = sortTdtTracksForProfile(ch.channels || [], ch.id, {
              isTvClient: true,
              belixActive: false,
            });
            const xtreamCandidate = sortedTracks.find((tr) =>
              Boolean(parseProviderLiveRouteUrl(String(tr?.sourceUrl || '')))
            );
            if (xtreamCandidate) {
              const pInfo = parseProviderLiveRouteUrl(String(xtreamCandidate.sourceUrl || ''));
              if (pInfo) {
                try {
                  const manifest = await resolveProviderLiveManifest(pInfo.providerId, pInfo.streamId, '', {
                    allowDvbTranscode: false,
                    preferAac: true,
                    maxBudgetMs: 3_500,
                  });
                  if (manifest && manifest.includes('#EXTM3U')) {
                    iptvChannelResolveCache.set(ch.id, {
                      rawM3u8Url: xtreamCandidate.sourceUrl,
                      sourceUrl: xtreamCandidate.sourceUrl,
                      providerId: pInfo.providerId,
                      streamId: pInfo.streamId,
                      referer: '',
                      forceAac: true,
                      isPublicCorsCdn: false,
                      isDvb: false,
                      ts: Date.now(),
                    });
                    if (isSports && !getCachedVisualStatus(xtreamCandidate.sourceUrl)) {
                      visualSlateCandidates.push({
                        sourceUrl: xtreamCandidate.sourceUrl,
                        resolverType: xtreamCandidate.resolverType,
                      });
                    }
                    continue;
                  }
                } catch {
                  // fall through to direct HLS candidate
                }
              }
            }

            const directCandidate = sortedTracks.find((tr) => {
              const src = String(tr?.sourceUrl || '').trim();
              return (
                src &&
                !src.startsWith('/api/belix/') &&
                !src.startsWith('/api/providers/') &&
                !isDvbHeadendStream(src) &&
                (tr.resolverType === 'tdt_hls' || tr.resolverType === 'direct_hls' || /\.m3u8(\?|$)/i.test(src))
              );
            });
            if (!directCandidate) continue;
            try {
              const unwrappedProxy = unwrapIptvProxyTrackUrl(directCandidate.sourceUrl);
              const cleanUrl = unwrappedProxy.targetUrl;
              if (!/^https?:\/\//i.test(cleanUrl) || isDvbHeadendStream(cleanUrl)) continue;
              const signedUrl = await maybeSignEasyBroadcastUrl(cleanUrl);
              const referer =
                resolveKnownUpstreamReferer(
                  signedUrl,
                  unwrappedProxy.proxyReferer || (directCandidate as { referer?: string }).referer
                ) || new URL(signedUrl).origin + '/';
              const manifestObj = await fetchUpstreamManifestText(signedUrl, referer, false);
              if (!manifestObj) continue;
              const unwrapped = await unwrapMasterPlaylistForIptv(manifestObj, referer, false);
              if (!unwrapped) continue;
              iptvChannelResolveCache.set(ch.id, {
                rawM3u8Url: unwrapped.finalUrl,
                sourceUrl: directCandidate.sourceUrl,
                referer,
                forceAac: false,
                isPublicCorsCdn: false,
                isDvb: false,
                ts: Date.now(),
              });
              if (isSports && !getCachedVisualStatus(directCandidate.sourceUrl)) {
                visualSlateCandidates.push({
                  sourceUrl: directCandidate.sourceUrl,
                  resolverType: directCandidate.resolverType,
                });
              }
            } catch {
              // non-fatal background warmup
            }
          }
        })
      );

      // Proactive low-concurrency visual slate purge for DAZN/LaLiga/Movistar so waiting slates never reach Smart TVs
      if (!process.env.VITEST && visualSlateCandidates.length > 0) {
        for (const cand of visualSlateCandidates.slice(0, 6)) {
          await probeVisualStreamHealth({
            sourceUrl: cand.sourceUrl,
            resolverType: cand.resolverType,
          }).catch(() => undefined);
        }
      }
      tdtCatalogResponseCache.clear();
      m3uResponseCache.clear();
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

  channelHealthMonitor.onHealthChange(() => {
    invalidateIptvChannelCache();
    tdtCatalogResponseCache.clear();
    livePushHub.broadcastPublic('channels:health', { updatedAt: Date.now() });
  });

  onWarmCatalogUpdated(() => {
    invalidateIptvChannelCache();
    tdtCatalogResponseCache.clear();
    livePushHub.broadcastPublic('channels:health', { updatedAt: Date.now() });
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
    if (!forceRefresh) {
      const cachedPayload = tdtCatalogResponseCache.get(cacheKey);
      const cachedWarmCount = Number(
        (cachedPayload?.iptvMeta as { warmProviderCount?: number } | undefined)?.warmProviderCount || 0
      );
      if (cachedPayload && cachedWarmCount > 0) {
        res.setHeader('Cache-Control', 'public, max-age=60');
        return res.json(cachedPayload);
      }
    }
    if (getAllWarmProviderCatalogs().length === 0) {
      await waitForWarmCatalogs(3_500).catch(() => []);
    }
    const baseMerged: SpanishTdtChannel[] = [
      ...applySyncedStreamsToChannels(SPANISH_TDT_CHANNELS, belixActive),
      ...getBelixLiveChannels({ sessionKey: belixSessionKey }),
      ...getCuratedRbtvChannels(),
    ];

    const [hkTwChannels, chinaChannels] = await Promise.all([
      Promise.race([
        getAllServerHkTwLiveChannels({ ensureWarm: false }).catch(() => []),
        new Promise<SpanishTdtChannel[]>((resolve) => setTimeout(() => resolve([]), 300)),
      ]),
      Promise.race([
        getHydratedChinaLiveChannels({ ensureWarm: false }).catch(() => []),
        new Promise<SpanishTdtChannel[]>((resolve) => setTimeout(() => resolve([]), 300)),
      ]),
    ]);

    const unifiedProviderChannels: SpanishTdtChannel[] = [
      ...hkTwChannels,
      ...chinaChannels,
      ...getUnifiedBestQualityLiveChannels({
        query: String(req.query.q || '').trim(),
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

    for (const pCh of unifiedProviderChannels) {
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
        target.channels = sortTdtTracksForProfile(target.channels, target.id, {
          isTvClient,
          belixActive,
        });
        if (!isTvClient && /4k/i.test(pCh.quality || '') && !/4k/i.test(target.quality || '')) {
          target.quality = pCh.quality;
        }
        continue;
      }
      if (scopedKey) mergedByNormName.set(scopedKey, merged.length);
      merged.push(pCh);
    }

    const withPriorityXtream = injectPriorityXtreamTracksIntoChannels(merged)
      .filter((ch) => !EXCLUDED_NON_ASIAN_NOW_RE.test(String(ch.name || '')))
      .map((ch) => ({
        ...ch,
        channels: sortTdtTracksForProfile(ch.channels || [], ch.id, {
          isTvClient,
          belixActive,
        }),
      }));

    const warmProviderCount = getAllWarmProviderCatalogs().length;
    const payload = {
      success: true,
      iptvMeta: {
        ...getIptvSyncMeta(),
        warmProviderCount,
      },
      channels: channelHealthMonitor.prioritizeChannels(withPriorityXtream).map((ch) => {
        let nextChannels = sortTdtTracksForProfile(ch.channels || [], ch.id, {
          isTvClient,
          belixActive,
        });
        if (ch.id === 'tdt-antena3' || (!isTvClient && ch.id === 'tdt-lasexta')) {
          const prefIdx = nextChannels.findIndex(
            (tr) =>
              tr.health?.status !== 'down' &&
              (belixActive || !String(tr.sourceUrl || '').startsWith('/api/belix/')) &&
              isExplicitPriorityChannelTrack(ch.id, tr, { isTvClient })
          );
          if (prefIdx > 0) {
            const copy = [...nextChannels];
            const [picked] = copy.splice(prefIdx, 1);
            copy.unshift(picked);
            nextChannels = copy;
          }
        }
        return {
          ...ch,
          channels: nextChannels,
          logoUrl: ch.logoUrl || resolveOfficialChannelLogoUrl(ch) || undefined,
        };
      }),
    };
    if (warmProviderCount > 0) {
      tdtCatalogResponseCache.set(cacheKey, payload);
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
        m3uResponseCache.clear();
      } else {
        void refreshLiveIptvRegistry(false).catch(() => undefined);
        void refreshFamelackAndWorldCatalog(false).catch(() => undefined);
      }

      const publicOrigin = getPublicOrigin(req);
      const groupFilter = String(req.query.group || '').trim().toLowerCase();
      const countryFilter = String(req.query.country || '').trim().toLowerCase();
      const forceDownload = req.query.download === '1';
      const warmCountNow = getAllWarmProviderCatalogs().length;
      const m3uCacheKey = `${publicOrigin}::${groupFilter || 'all'}::${countryFilter || 'all'}`;

      let cachedM3u = !forceRefresh ? m3uResponseCache.get(m3uCacheKey) : undefined;
      if (cachedM3u && cachedM3u.warmCount !== warmCountNow) {
        cachedM3u = undefined;
      }

      if (!cachedM3u) {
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

        for (let idx = 0; idx < channels.length; idx++) {
          const ch = channels[idx];
          const groupTitle = IPTV_GROUP_TITLES[ch.category] || 'TDT y Directo';
          const epgId = getIptvEpgId(ch.id);
          const chno = ch.dial ? String(ch.dial) : String(idx + 1);
          const officialLogo = ch.logoUrl || resolveOfficialChannelLogoUrl(ch);
          const logoUrl =
            officialLogo && /^https?:\/\//i.test(officialLogo)
              ? officialLogo
              : `${publicOrigin}/api/iptv/logo/${encodeURIComponent(ch.id)}.png`;
          const streamUrl = `${publicOrigin}/api/iptv/live/${encodeURIComponent(ch.id)}.m3u8`;
          const safeName = String(ch.name || ch.id).replace(/[\r\n,]+/g, ' ').trim();

          lines.push(
            `#EXTINF:-1 tvg-id="${epgId}" tvg-name="${safeName}" tvg-chno="${chno}" tvg-logo="${logoUrl}" group-title="${groupTitle}",${safeName}`
          );
          lines.push(streamUrl);
        }

        const playlistBody = lines.join('\n') + '\n';
        const etag = `"${crypto.createHash('sha1').update(playlistBody).digest('hex').slice(0, 16)}"`;
        const gzip = zlib.gzipSync(Buffer.from(playlistBody, 'utf8'), { level: 6 });
        cachedM3u = {
          body: playlistBody,
          gzip,
          etag,
          warmCount: warmCountNow,
          builtAt: Date.now(),
        };
        m3uResponseCache.set(m3uCacheKey, cachedM3u);
      }

      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', '*');
      res.setHeader('Content-Type', 'audio/x-mpegurl; charset=utf-8');
      res.setHeader('ETag', cachedM3u.etag);
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader(
        'Cache-Control',
        forceRefresh ? 'no-cache, must-revalidate' : 'public, max-age=15, stale-while-revalidate=60'
      );

      if (forceDownload) {
        res.setHeader('Content-Disposition', 'attachment; filename="RIFFANTV-IPTV.m3u"');
      }

      const ifNoneMatch = String(req.headers['if-none-match'] || '').trim();
      if (!forceDownload && !forceRefresh && ifNoneMatch && ifNoneMatch === cachedM3u.etag) {
        return res.status(304).end();
      }

      const acceptsGzip = !forceDownload && /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
      if (acceptsGzip) {
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Content-Length', String(cachedM3u.gzip.length));
        return res.send(cachedM3u.gzip);
      }

      res.setHeader('Content-Length', String(Buffer.byteLength(cachedM3u.body, 'utf8')));
      return res.send(cachedM3u.body);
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
    const channel = getIptvChannelById(rawId);
    if (!channel) {
      return res.status(404).send('Channel not found');
    }

    const publicOrigin = getPublicOrigin(req);
    const forceAacOverride = req.query.aac === '1';
    const isTvLiveReq = isSmartTvRequest(req);
    const isSlateProne = isSportsOrSlateProneChannel(channel);
    const isProbeReq =
      req.method === 'HEAD' ||
      req.query.probe === '1' ||
      req.headers['x-riffan-probe'] === '1';

    const channelSeal = createCanonicalChannelSeal({
      channelId: channel.id,
      channelName: channel.name,
    });

    if (!forceAacOverride && !isProbeReq && channelRingBuffer.hasWarmBuffer(channel.id)) {
      const ringPlaylist = channelRingBuffer.getPlaylistM3u8(channel.id, {
        publicOrigin: isTvLiveReq || req.query.abs === '1' ? publicOrigin : '',
        windowSize: 4,
      });
      if (ringPlaylist) {
        if (!iptvRingRefreshDebounce.get(channel.id)) {
          iptvRingRefreshDebounce.set(channel.id, true, 2_500);
          const cachedWarm = iptvChannelResolveCache.get(channel.id);
          const rawRingCandidate =
            cachedWarm?.rawM3u8Url ||
            (Array.isArray(channel.channels)
              ? String((channel.channels[0] as { sourceUrl?: string } | undefined)?.sourceUrl || '')
              : '');
          const unwrappedWarm = unwrapIptvProxyTrackUrl(rawRingCandidate).targetUrl;
          if (/^https?:\/\//i.test(unwrappedWarm) && !isDvbHeadendStream(unwrappedWarm)) {
            const warmReferer =
              cachedWarm?.referer || resolveKnownUpstreamReferer(unwrappedWarm, 'https://www.google.com/');
            setImmediate(() => {
              void warmChannelIntoRingBuffer({
                channelId: channel.id,
                playlistUrl: unwrappedWarm,
                referer: warmReferer,
                canonicalSlug: channelSeal.canonicalSlug,
                maxSegmentsToIngest: 2,
              }).catch(() => undefined);
            });
          }
        }
        res.setHeader('X-Ring-Buffer-Hit', '1');
        return sendIptvM3u8Response(res, ringPlaylist);
      }
    }

    const manifestCacheKey = `${channel.id}::${isTvLiveReq ? 'tv' : 'std'}::${forceAacOverride ? 'aac' : 'raw'}::${publicOrigin}`;
    const renderedHit = !isProbeReq ? iptvRenderedManifestCache.get(manifestCacheKey) : undefined;
    if (
      renderedHit &&
      Date.now() - renderedHit.ts < (renderedHit.isDvb ? 2_000 : 4_000)
    ) {
      const renderedVis = renderedHit.sourceUrl ? getCachedVisualStatus(renderedHit.sourceUrl) : null;
      if (isSlateProne && renderedVis?.status === 'slate_waiting') {
        iptvRenderedManifestCache.delete(manifestCacheKey);
        iptvChannelResolveCache.delete(channel.id);
      } else {
        return sendIptvM3u8Response(res, renderedHit.body);
      }
    }

    const cached = iptvChannelResolveCache.get(channel.id);
    if (
      cached &&
      (!forceAacOverride || cached.forceAac) &&
      Date.now() - cached.ts < (cached.isDvb ? 10 * 60 * 1000 : 45_000)
    ) {
      const cachedVisKey = cached.sourceUrl || cached.rawM3u8Url;
      const cachedVis = cachedVisKey ? getCachedVisualStatus(cachedVisKey) : null;
      if (isSlateProne && cachedVis?.status === 'slate_waiting') {
        iptvChannelResolveCache.delete(channel.id);
      } else {
        if (
          isSlateProne &&
          !process.env.VITEST &&
          !isProbeReq &&
          cachedVisKey &&
          (!cachedVis || Date.now() - cachedVis.checkedAt > 25_000)
        ) {
          void probeVisualStreamHealth({ sourceUrl: cachedVisKey }).then((resVis) => {
            if (resVis.status === 'slate_waiting') {
              iptvChannelResolveCache.delete(channel.id);
              iptvRenderedManifestCache.delete(manifestCacheKey);
            }
          }).catch(() => undefined);
        }

        if (cached.providerId && cached.streamId) {
          const providerManifest = await resolveProviderLiveManifest(
            cached.providerId,
            cached.streamId,
            publicOrigin,
            {
              allowDvbTranscode: !isProbeReq,
              preferAac: isTvLiveReq || forceAacOverride,
              forceTranscode: forceAacOverride,
              maxBudgetMs: 4_000,
            }
          );
          if (providerManifest && providerManifest.includes('#EXTM3U')) {
            const isDvbResp = providerManifest.includes('/api/dvb-live/');
            iptvRenderedManifestCache.set(manifestCacheKey, {
              body: providerManifest,
              isDvb: isDvbResp,
              sourceUrl: cachedVisKey,
              ts: Date.now(),
            });
            return sendIptvM3u8Response(res, providerManifest);
          }
          iptvChannelResolveCache.delete(channel.id);
        } else if (cached.isDvb) {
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
            iptvRenderedManifestCache.set(manifestCacheKey, {
              body: dvbText,
              isDvb: true,
              sourceUrl: cachedVisKey,
              ts: Date.now(),
            });
            return sendIptvM3u8Response(res, dvbText);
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
                publicOrigin
              );
              iptvRenderedManifestCache.set(manifestCacheKey, {
                body: rewritten,
                isDvb: false,
                sourceUrl: cachedVisKey,
                ts: Date.now(),
              });
              return sendIptvM3u8Response(res, rewritten);
            }
          }
          iptvChannelResolveCache.delete(channel.id);
        }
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

    const markTrackSlateWaiting = (trackUrl: string, resolvedUrl?: string) => {
      const result = {
        status: 'slate_waiting' as const,
        confidence: 0.96,
        reason: 'Señal en cartel de espera («La transmisión comenzará pronto») rechazada para IPTV',
        checkedAt: Date.now(),
        latencyMs: 0,
      };
      if (trackUrl) setCachedVisualStatus(trackUrl, result);
      if (resolvedUrl && resolvedUrl !== trackUrl) setCachedVisualStatus(resolvedUrl, result);
      const prev = channelHealthMonitor.getTrackHealth(trackUrl);
      channelHealthMonitor.setTrackHealth(trackUrl, {
        status: 'degraded',
        statusCode: 422,
        failCount: (prev?.failCount || 0) + 1,
        checkedAt: Date.now(),
      });
    };

    const verifyTrackNotWaitingSlate = async (
      trackUrl: string,
      resolvedUrl: string,
      resolverType?: string
    ): Promise<boolean> => {
      const cachedVis =
        getCachedVisualStatus(trackUrl) ||
        (resolvedUrl && resolvedUrl !== trackUrl ? getCachedVisualStatus(resolvedUrl) : null);
      if (cachedVis?.status === 'slate_waiting') {
        return false;
      }
      if (
        process.env.VITEST ||
        isProbeReq ||
        (!isSlateProne && resolverType !== 'sports_channel')
      ) {
        return true;
      }
      if (cachedVis && (cachedVis.status === 'live_match' || cachedVis.status === 'live_broadcast_other')) {
        return true;
      }
      const visRes = await Promise.race([
        probeVisualStreamHealth({
          sourceUrl: trackUrl,
          resolvedStreamUrl: resolvedUrl || trackUrl,
          resolverType,
        }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3_300)),
      ]).catch(() => null);
      if (visRes?.status === 'slate_waiting') {
        markTrackSlateWaiting(trackUrl, resolvedUrl);
        return false;
      }
      return true;
    };

    const rawTracks: SpanishTdtChannel['channels'] = Array.isArray(channel.channels)
      ? (channel.channels as SpanishTdtChannel['channels'])
      : [];
    const strictSealed = enforceStrictChannelSelection(
      channelSeal,
      rawTracks as unknown as import('../../src/shared/canonicalChannelSeal.ts').SealTrackCandidate[]
    );
    const verifiedRawTracks = strictSealed.accepted as unknown as SpanishTdtChannel['channels'];
    const triedDvbUrls = new Set<string>();
    const belixSidMatch = String(req.headers.cookie || '').match(/(?:^|;\s*)belix_sid=([^;]+)/);
    const belixSessionKey =
      String(req.headers['x-belix-session'] || '').trim() ||
      (belixSidMatch ? decodeURIComponent(belixSidMatch[1].trim()) : '') ||
      'default';
    const belixLiveConnected = isAnyBelixConnected(belixSessionKey);
    const prioritizedRaw = channelHealthMonitor.prioritizeTracks(verifiedRawTracks) as SpanishTdtChannel['channels'];
    const sortedTracks: SpanishTdtChannel['channels'] = sortTdtTracksForProfile(
      prioritizedRaw,
      channel.id,
      { isTvClient: isTvLiveReq, belixActive: belixLiveConnected }
    );
    const nonSlateTracks = sortedTracks.filter((tr) => {
      const src = String(tr?.sourceUrl || '').trim();
      if (!src) return false;
      return getCachedVisualStatus(src)?.status !== 'slate_waiting';
    });
    const tracks: SpanishTdtChannel['channels'] =
      nonSlateTracks.length > 0 ? nonSlateTracks : isSlateProne ? [] : sortedTracks;

    const resolveSingleIptvTrack = async (
      track: SpanishTdtChannel['channels'][number]
    ): Promise<{
      rewritten: string;
      sourceUrl: string;
      isDvb?: boolean;
      cacheEntry?: IptvChannelResolveCacheEntry;
    } | null> => {
      try {
        const sourceUrl = String(track?.sourceUrl || '').trim();
        if (!sourceUrl) return null;

        if (getCachedVisualStatus(sourceUrl)?.status === 'slate_waiting') {
          return null;
        }

        const providerRoute = parseProviderLiveRouteUrl(sourceUrl);
        if (providerRoute) {
          const providerManifest = await resolveProviderLiveManifest(
            providerRoute.providerId,
            providerRoute.streamId,
            publicOrigin,
            {
              allowDvbTranscode: !isProbeReq,
              preferAac: isTvLiveReq || forceAacOverride,
              forceTranscode: forceAacOverride,
              maxBudgetMs: 4_500,
            }
          );
          if (!providerManifest || !providerManifest.includes('#EXTM3U')) {
            markTrackDown(sourceUrl, 502);
            return null;
          }
          const isClean = await verifyTrackNotWaitingSlate(
            sourceUrl,
            sourceUrl,
            track.resolverType
          );
          if (!isClean) return null;

          return {
            rewritten: providerManifest,
            sourceUrl,
            isDvb: providerManifest.includes('/api/dvb-live/'),
            cacheEntry: {
              rawM3u8Url: sourceUrl,
              sourceUrl,
              providerId: providerRoute.providerId,
              streamId: providerRoute.streamId,
              referer: '',
              forceAac: isTvLiveReq || forceAacOverride,
              isPublicCorsCdn: false,
              isDvb: false,
              ts: Date.now(),
            },
          };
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
          const isClean = await verifyTrackNotWaitingSlate(
            sourceUrl,
            unwrapped.finalUrl,
            track.resolverType
          );
          if (!isClean) return null;
          const trimmedText = trimLiveDvrManifestForIptv(unwrapped.text, 6);
          const rewritten = rewriteManifestForSamsungIptv(
            trimmedText,
            unwrapped.finalUrl,
            elResolved.referer,
            forceAacOverride,
            false,
            publicOrigin
          );
          return {
            rewritten,
            sourceUrl,
            cacheEntry: {
              rawM3u8Url: unwrapped.finalUrl,
              sourceUrl,
              referer: elResolved.referer,
              forceAac: forceAacOverride,
              isPublicCorsCdn: false,
              isDvb: false,
              ts: Date.now(),
            },
          };
        }

        if (sourceUrl.startsWith('/api/belix/stream/')) {
          if (!belixLiveConnected) {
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
          const isClean = await verifyTrackNotWaitingSlate(sourceUrl, sourceUrl, track.resolverType);
          if (!isClean) return null;
          return { rewritten: belixManifest, sourceUrl };
        }

        const unwrappedProxy = unwrapIptvProxyTrackUrl(sourceUrl);
        const unwrappedTargetUrl = unwrappedProxy.targetUrl;
        const isProxyTrack = unwrappedTargetUrl !== sourceUrl;

        const isDirectHls =
          isProxyTrack ||
          track.resolverType === 'tdt_hls' ||
          track.resolverType === 'direct_hls' ||
          /\.m3u8(\?|$)/i.test(unwrappedTargetUrl);

        if (isDirectHls && /^https?:\/\//i.test(unwrappedTargetUrl)) {
          const cleanUrl = await maybeSignEasyBroadcastUrl(
            unwrappedTargetUrl.replace(/[?&]profile=(hd|fast)\b/gi, '')
          );
          let originFallback = '';
          try {
            originFallback = new URL(cleanUrl).origin + '/';
          } catch {
            originFallback = '';
          }
          const referer =
            resolveKnownUpstreamReferer(
              cleanUrl,
              unwrappedProxy.proxyReferer || (track as { referer?: string }).referer
            ) || originFallback;
          const forceAac = forceAacOverride || unwrappedProxy.proxyForceAac;

          if (isDvbHeadendStream(cleanUrl)) {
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
              const isClean = await verifyTrackNotWaitingSlate(
                sourceUrl,
                cleanUrl,
                track.resolverType
              );
              if (!isClean) return null;
              return {
                rewritten: dvbPlaylist,
                sourceUrl,
                isDvb: true,
                cacheEntry: {
                  rawM3u8Url: cleanUrl,
                  sourceUrl,
                  referer,
                  forceAac: false,
                  isPublicCorsCdn: false,
                  isDvb: true,
                  ts: Date.now(),
                },
              };
            }
            const probeManifest = await fetchUpstreamManifestText(cleanUrl, referer, true);
            if (!probeManifest) {
              markTrackDown(sourceUrl, 502);
              return null;
            }
            const isCleanProbe = await verifyTrackNotWaitingSlate(
              sourceUrl,
              probeManifest.finalUrl,
              track.resolverType
            );
            if (!isCleanProbe) return null;
            const trimmedFallback = trimLiveDvrManifestForIptv(probeManifest.text, 6);
            const rewrittenFallback = rewriteManifestForSamsungIptv(
              trimmedFallback,
              probeManifest.finalUrl,
              referer,
              true,
              false,
              publicOrigin
            );
            return { rewritten: rewrittenFallback, sourceUrl, isDvb: true };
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
          const isClean = await verifyTrackNotWaitingSlate(
            sourceUrl,
            unwrapped.finalUrl,
            track.resolverType
          );
          if (!isClean) return null;
          const trimmedText = trimLiveDvrManifestForIptv(unwrapped.text, 6);
          const rewritten = rewriteManifestForSamsungIptv(
            trimmedText,
            unwrapped.finalUrl,
            referer,
            forceAac,
            false,
            publicOrigin
          );
          return {
            rewritten,
            sourceUrl,
            cacheEntry: {
              rawM3u8Url: unwrapped.finalUrl,
              sourceUrl,
              referer,
              forceAac,
              isPublicCorsCdn: false,
              isDvb: false,
              ts: Date.now(),
            },
          };
        }

        if (unwrappedTargetUrl.startsWith('/api/')) {
          return null;
        }

        const fullTarget = /^https?:\/\//i.test(unwrappedTargetUrl)
          ? unwrappedTargetUrl
          : `https://${unwrappedTargetUrl}`;
        let directSports = await extractLiveSportsHlsDirect(fullTarget);
        if (directSports?.isBrokenGreenFeed) {
          markTrackSlateWaiting(sourceUrl, directSports.streamUrl);
          return null;
        }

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
        if (!clean) {
          markTrackSlateWaiting(sourceUrl, unwrapped.finalUrl);
          return null;
        }

        const isVisualClean = await verifyTrackNotWaitingSlate(
          sourceUrl,
          unwrapped.finalUrl,
          track.resolverType
        );
        if (!isVisualClean) return null;

        const trimmedText = trimLiveDvrManifestForIptv(unwrapped.text, 6);
        const rewritten = rewriteManifestForSamsungIptv(
          trimmedText,
          unwrapped.finalUrl,
          directSports.referer,
          forceAacOverride,
          false,
          publicOrigin
        );
        return {
          rewritten,
          sourceUrl,
          cacheEntry: {
            rawM3u8Url: unwrapped.finalUrl,
            sourceUrl,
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

    for (let i = 0; i < tracks.length; i += 4) {
      const batch = tracks.slice(i, i + 4);
      const settled = await Promise.all(batch.map((tr) => resolveSingleIptvTrack(tr)));
      const hit = settled.find((item): item is NonNullable<typeof item> => Boolean(item?.rewritten));
      if (hit) {
        if (hit.cacheEntry) {
          iptvChannelResolveCache.set(channel.id, hit.cacheEntry);
          if (
            !isProbeReq &&
            !hit.isDvb &&
            !hit.cacheEntry.providerId &&
            /^https?:\/\//i.test(hit.cacheEntry.rawM3u8Url) &&
            !isDvbHeadendStream(hit.cacheEntry.rawM3u8Url) &&
            !iptvRingRefreshDebounce.get(channel.id)
          ) {
            iptvRingRefreshDebounce.set(channel.id, true, 2_500);
            const warmUrl = hit.cacheEntry.rawM3u8Url;
            const warmReferer = hit.cacheEntry.referer;
            setImmediate(() => {
              void warmChannelIntoRingBuffer({
                channelId: channel.id,
                playlistUrl: warmUrl,
                referer: warmReferer,
                canonicalSlug: channelSeal.canonicalSlug,
                maxSegmentsToIngest: 2,
              }).catch(() => undefined);
            });
          }
        }
        iptvRenderedManifestCache.set(manifestCacheKey, {
          body: hit.rewritten,
          isDvb: Boolean(hit.isDvb),
          sourceUrl: hit.sourceUrl,
          ts: Date.now(),
        });
        return sendIptvM3u8Response(res, hit.rewritten);
      }
    }

    return res.status(503).send('Canal temporalmente sin señal disponible');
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
