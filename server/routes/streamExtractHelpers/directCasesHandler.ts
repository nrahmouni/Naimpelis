import type express from 'express';
import { parseYouTubeVideoId } from '../youtubeCatalog.ts';
import { logger } from '../../utils/logger.ts';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import {
  classifyStreamErrorReason,
  sanitizeUrlForDiagnosticLog,
} from '../proxies/proxyUtils.ts';
import {
  buildHlsProxyUrl,
  buildTsProxyUrl,
  curlGetText,
  getPreferredUpstreamUa,
  isChineseIptvStream,
  isDvbHeadendStream,
  maybeSignEasyBroadcastUrl,
  resolveKnownUpstreamReferer,
  type ExtractedStreamResult,
} from '../../extractors/httpHelpers.ts';
import { unpackVidhideToHls } from '../../extractors/vidhideEmbed69.ts';
import { isMovidyVerUrl, resolveMovidyEmbedTrack } from '../../extractors/bingetrixMovidy.ts';
import { sniffStreamWithHeadless } from '../../extractors/sportsExtractor.ts';
import {
  isElahmadUrl,
  resolveElahmadChannelToHls,
} from '../../extractors/elahmadExtractor.ts';
import {
  ensureLiveDvbCleanHlsSession,
  getActiveDvbSessionPath,
  isDvbUpstreamCoolingDown,
} from '../proxies/dvbTranscoder.ts';
import {
  MEGA_CHIRINGUITO_TV_URL,
  resolveChiringuitoLiveStream,
} from '../../services/chiringuitoLiveService.ts';
import { isAnyBelixConnected, resolveBelixManifest } from '../../services/belix/belixXtreamClient.ts';
import {
  prefetchSegmentToWarmCache,
  setWarmRawManifest,
} from '../proxies/liveManifestWarmCache.ts';
import {
  normalizeLangCode,
  parseHlsAudioLanguages,
  verifyEpgProgramMatch,
  verifySignalHealth,
} from '../../services/prePlaybackVerifier.ts';
import { ensureEpgScheduleReady } from '../../services/tvScheduleVerifier.ts';
import { SPANISH_TDT_CHANNELS } from '../../data/tdtChannels.ts';
import { applySyncedStreamsToChannels } from '../../services/iptvPlaylistService.ts';
import { resolveProviderLiveManifest } from '../../services/providers/xtreamMultiProviderService.ts';
import type { TrackRecord } from '../../extractors/httpHelpers.ts';

export function extractCleanTitleAndYear(rawTitle: string): {
  cleanTitle: string;
  year: string;
} {
  const input = String(rawTitle || '').trim();
  if (!input) return { cleanTitle: '', year: '' };

  let year = '';
  const yearParenMatch = input.match(/\((19\d{2}|20\d{2})\)/);
  if (yearParenMatch) {
    year = yearParenMatch[1];
  } else {
    const yearBareMatch = input.match(/\b(19\d{2}|20\d{2})\b/);
    if (yearBareMatch) {
      year = yearBareMatch[1];
    }
  }

  let clean = input
    // Strip episode suffixes like "- S01E01 Lazarus", "S01E01 ...", "14x03 ...", "T1 E2 ..."
    .replace(/\s*[-–—|:]?\s*\bS\d{1,2}\s*E\d{1,3}\b.*$/i, '')
    .replace(/\s*[-–—|:]?\s*\b\d{1,2}x\d{1,3}\b.*$/i, '')
    .replace(/\s*[-–—|:]?\s*\bT\d{1,2}\s*E\d{1,3}\b.*$/i, '')
    // Strip parenthesized / bracketed year
    .replace(/\s*[\(\[]\s*(?:19\d{2}|20\d{2})\s*[\)\]]\s*/g, ' ')
    // Clean trailing separators & extra whitespace
    .replace(/[\s\-–—|:]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!clean) {
    clean = input.replace(/\s{2,}/g, ' ').trim();
  }

  return { cleanTitle: clean, year };
}

export interface ProviderVodFailoverResult {
  chosenTrack: (TrackRecord & { resolvedStreamUrl: string }) | null;
  tracks: Array<TrackRecord & { resolvedStreamUrl: string }>;
}

function appendTranscodeQuery(rawUrl: string): string {
  if (!rawUrl) return rawUrl;
  if (/[?&]transcode=1(?:&|$)/i.test(rawUrl)) return rawUrl;
  return `${rawUrl}${rawUrl.includes('?') ? '&' : '?'}transcode=1`;
}

export function buildProviderVodFailoverTracks(params: {
  rawInput: string;
  preferLang: string;
  primaryAlive: boolean;
  aliveMirrorUrls: Set<string>;
  warmMirrors: TrackRecord[];
  primaryLabel?: string;
  primaryQuality?: string;
}): ProviderVodFailoverResult {
  const {
    rawInput,
    preferLang,
    primaryAlive,
    aliveMirrorUrls,
    warmMirrors,
    primaryLabel,
    primaryQuality,
  } = params;

  const lang = String(preferLang || 'ES').toUpperCase();
  const tracks: Array<TrackRecord & { resolvedStreamUrl: string }> = [];
  const seenUrls = new Set<string>();

  const pushUnique = (tr: TrackRecord & { resolvedStreamUrl: string }) => {
    const key = tr.sourceUrl.trim();
    if (!key || seenUrls.has(key)) return;
    seenUrls.add(key);
    tracks.push(tr);
  };

  if (primaryAlive && rawInput) {
    pushUnique({
      id: 'provider-primary',
      label: primaryLabel || 'Señal Principal · HD',
      lang,
      quality: primaryQuality || '1080p',
      sourceUrl: rawInput,
      resolvedStreamUrl: rawInput,
      resolverType: /\.m3u8(\?|$)/i.test(rawInput) ? 'direct_hls' : 'direct_mp4',
    });
  }

  const orderedMirrors = [...(warmMirrors || [])].sort((a, b) => {
    const aAlive = aliveMirrorUrls.has(a.sourceUrl) ? 0 : 1;
    const bAlive = aliveMirrorUrls.has(b.sourceUrl) ? 0 : 1;
    return aAlive - bAlive;
  });

  for (const mirror of orderedMirrors) {
    const url = String(mirror.sourceUrl || '').trim();
    if (!url || !aliveMirrorUrls.has(url)) continue;
    pushUnique({
      ...mirror,
      sourceUrl: url,
      resolvedStreamUrl: mirror.resolvedStreamUrl || url,
    });
  }

  const chosenTrack = tracks[0] ?? null;

  if (chosenTrack && !/\.m3u8(\?|$)/i.test(chosenTrack.sourceUrl)) {
    const transcodeUrl = appendTranscodeQuery(chosenTrack.sourceUrl);
    pushUnique({
      id: `${chosenTrack.id}-h264-compat`,
      label: `${chosenTrack.label} · H.264 Compat`,
      lang: chosenTrack.lang || lang,
      quality: chosenTrack.quality || '1080p',
      sourceUrl: transcodeUrl,
      resolvedStreamUrl: transcodeUrl,
      resolverType: 'direct_mp4',
    });
  }

  return { chosenTrack, tracks };
}

export async function handleDirectExtractCases(params: {
  rawInput: string;
  resolverType: string;
  preferLang: string;
  titleHint: string;
  channelId?: string;
  expectedProgram?: string;
  isSandboxedFrame: boolean;
  belixSessionKey?: string;
  cacheKey: string;
  setCache: (key: string, val: ExtractedStreamResult) => void;
  sendOk: (payload: ExtractedStreamResult) => express.Response;
  sendErr: (status: number, error: string) => express.Response;
}): Promise<express.Response | null> {
  const {
    rawInput,
    resolverType,
    preferLang,
    titleHint,
    channelId,
    expectedProgram,
    belixSessionKey,
    cacheKey,
    setCache,
    sendOk,
    sendErr,
  } = params;

  // CASE -2: Dynamic El Chiringuito de Jugones / Chiringuito Inside Live Resolver
  if (rawInput.startsWith('chiringuito://')) {
    const prefer = rawInput.includes('inside') ? 'inside' : 'live';
    const resolved = await resolveChiringuitoLiveStream({
      prefer,
      matchHint: titleHint,
      forceRefresh: false,
    }).catch(() => null);
    if (resolved?.activeStream?.videoId) {
      const ytResult: ExtractedStreamResult = {
        success: true,
        mode: 'youtube',
        streamUrl: resolved.activeStream.videoId,
        youtubeId: resolved.activeStream.videoId,
        title: resolved.activeStream.title || titleHint || 'Chiringuito Inside · Directo',
        requestedLang: 'ES',
        resolvedLang: 'ES',
        expiresAt: Date.now() + 60 * 1000,
      };
      setCache(cacheKey, ytResult);
      return sendOk(ytResult);
    }
    const megaUrl = MEGA_CHIRINGUITO_TV_URL.startsWith('/api/')
      ? MEGA_CHIRINGUITO_TV_URL
      : buildHlsProxyUrl(MEGA_CHIRINGUITO_TV_URL, new URL(MEGA_CHIRINGUITO_TV_URL).origin + '/', true);
    const megaResult: ExtractedStreamResult = {
      success: true,
      mode: 'hls',
      streamUrl: megaUrl,
      rawStreamUrl: MEGA_CHIRINGUITO_TV_URL,
      title: titleHint || 'El Chiringuito de Jugones · MEGA HD',
      requestedLang: 'ES',
      resolvedLang: 'ES',
      expiresAt: Date.now() + 60 * 1000,
    };
    setCache(cacheKey, megaResult);
    return sendOk(megaResult);
  }

  // CASE -1: Internal proxy / Belix / FutbolVivo / Providers stream URLs must never pass through external host resolvers
  if (
    /^\/api\/(?:vod-manifest|hls-proxy|belix\/stream|belix\/xtream\/play|futbolvivo\/live|providers\/(?:live|vod|series-stream))\//i.test(
      rawInput
    ) ||
    rawInput.startsWith('/api/hls-proxy?')
  ) {
    const belixStreamMatch = rawInput.match(/^\/api\/belix\/stream\/([a-zA-Z0-9_-]+)(?:\.m3u8)?/i);
    if (/^\/api\/belix\/(?:stream|xtream\/play)\//i.test(rawInput) && !isAnyBelixConnected(belixSessionKey)) {
      return sendErr(
        404,
        'Señal Belix no conectada; cambiando automáticamente a señal TDT en directo.'
      );
    }
    if (belixStreamMatch && process.env.NODE_ENV !== 'test') {
      const warmed = await resolveBelixManifest(
        belixStreamMatch[1],
        '',
        belixSessionKey,
        titleHint
      ).catch(() => null);
      if (!warmed) {
        return sendErr(
          404,
          'Señal Belix temporalmente sin respuesta; cambiando automáticamente a señal alternativa.'
        );
      }
    }
    if (rawInput.startsWith('/api/hls-proxy')) {
      try {
        const parsedInner = new URL(rawInput, 'http://localhost').searchParams.get('url') || '';
        if (parsedInner && isDvbHeadendStream(parsedInner) && isDvbUpstreamCoolingDown(parsedInner)) {
          return sendErr(404, 'Cabecera TDT en enfriamiento; cambiando automáticamente de fuente.');
        }
      } catch {
        // ignore parse error
      }
    }
    const isDirectFile = /\.(mp4|mkv|webm)(\?|$)/i.test(rawInput);
    const [sigCheck] = await Promise.all([
      verifySignalHealth({
        sourceUrl: rawInput,
        resolverType: resolverType || (isDirectFile ? 'direct_mp4' : 'tdt_hls'),
        belixSessionKey,
      }),
      ensureEpgScheduleReady(1500),
    ]);
    if (!sigCheck.alive) {
      return sendErr(
        404,
        sigCheck.reason || 'Señal temporalmente sin emisión; cambiando automáticamente.'
      );
    }
    const reqLang = normalizeLangCode(preferLang || 'ES');
    const detectedLangs =
      sigCheck.detectedAudioLangs.length > 0 ? sigCheck.detectedAudioLangs : [reqLang];
    const resolvedLang = detectedLangs.includes(reqLang) ? reqLang : detectedLangs[0];
    const epgRes = verifyEpgProgramMatch({
      channelId,
      channelName: titleHint,
      titleHint,
      expectedProgram,
    });
    const result: ExtractedStreamResult = {
      success: true,
      mode: isDirectFile ? 'direct' : 'hls',
      streamUrl: rawInput,
      rawStreamUrl: rawInput,
      title: titleHint || 'Stream en Directo',
      requestedLang: reqLang,
      resolvedLang,
      languageFallbackUsed: resolvedLang !== reqLang,
      availableLanguages: detectedLangs,
      verification: {
        signalVerified: true,
        signalLatencyMs: sigCheck.latencyMs,
        langVerified: resolvedLang === reqLang,
        requestedLang: reqLang,
        resolvedLang,
        detectedAudioLangs: detectedLangs,
        languageFallbackUsed: resolvedLang !== reqLang,
        ...epgRes,
      },
      expiresAt: Date.now() + (belixStreamMatch ? 8_000 : 15 * 60 * 1000),
    };
    setCache(cacheKey, result);
    return sendOk(result);
  }

  // CASE -0.5: Direct Atresplayer web URLs (https://www.atresplayer.com/directos/antena3/, etc.)
  const atresMatch = rawInput.match(
    /^https?:\/\/(?:www\.)?atresplayer\.com\/directos\/([a-z0-9-]+)/i
  );
  if (atresMatch) {
    const slug = atresMatch[1].toLowerCase();
    const ATRES_DIRECTO_MAP: Record<
      string,
      { dvbUrl: string; streamUrl: string; title: string; rawUrl: string }
    > = {
      antena3: {
        dvbUrl: 'http://90.163.85.113:8093/stream/20/index.m3u8',
        streamUrl: '/api/belix/stream/531071.m3u8?name=Antena%203',
        title: 'Antena 3 · Directo HD',
        rawUrl: 'https://www.atresplayer.com/directos/antena3/',
      },
      'antena3-internacional': {
        dvbUrl: 'http://90.163.85.113:8093/stream/20/index.m3u8',
        streamUrl: '/api/belix/stream/531071.m3u8?name=Antena%203',
        title: 'Antena 3 · Directo HD',
        rawUrl: 'https://www.atresplayer.com/directos/antena3/',
      },
      lasexta: {
        dvbUrl: 'http://90.163.85.113:8093/stream/21/index.m3u8',
        streamUrl: '/api/belix/stream/743035.m3u8?name=laSexta',
        title: 'laSexta · Directo HD',
        rawUrl: 'https://www.atresplayer.com/directos/lasexta/',
      },
      neox: {
        dvbUrl: 'http://90.163.85.113:8093/stream/22/index.m3u8',
        streamUrl: '/api/belix/stream/742985.m3u8?name=Neox',
        title: 'Neox · Directo HD',
        rawUrl: 'https://www.atresplayer.com/directos/neox/',
      },
      nova: {
        dvbUrl: 'http://90.163.85.113:8093/stream/23/index.m3u8',
        streamUrl: '/api/belix/stream/742954.m3u8?name=Nova',
        title: 'Nova · Directo HD',
        rawUrl: 'https://www.atresplayer.com/directos/nova/',
      },
      mega: {
        dvbUrl: 'http://90.163.85.113:8093/stream/11/index.m3u8',
        streamUrl: '/api/belix/stream/743032.m3u8?name=Mega',
        title: 'Mega · Directo HD',
        rawUrl: 'https://www.atresplayer.com/directos/mega/',
      },
      atreseries: {
        dvbUrl: 'http://90.163.85.113:8093/stream/24/index.m3u8',
        streamUrl: '/api/belix/stream/743033.m3u8?name=Atreseries',
        title: 'Atreseries · Directo HD',
        rawUrl: 'https://www.atresplayer.com/directos/atreseries/',
      },
    };
    const mapped = ATRES_DIRECTO_MAP[slug] || ATRES_DIRECTO_MAP.antena3;
    const dvbReferer = 'http://90.163.85.113:8093/';
    if (process.env.NODE_ENV !== 'test' && !isDvbUpstreamCoolingDown(mapped.dvbUrl)) {
      const activeDvb =
        getActiveDvbSessionPath(mapped.dvbUrl, 'hd') ||
        (await ensureLiveDvbCleanHlsSession(mapped.dvbUrl, 'hd', dvbReferer).catch(() => null));
      if (activeDvb) {
        const dvbResult: ExtractedStreamResult = {
          success: true,
          mode: 'hls',
          streamUrl: activeDvb,
          rawStreamUrl: mapped.dvbUrl,
          referer: dvbReferer,
          title: titleHint || mapped.title,
          requestedLang: 'ES',
          resolvedLang: 'ES',
          expiresAt: Date.now() + 30_000,
        };
        setCache(cacheKey, dvbResult);
        return sendOk(dvbResult);
      }
    }
    const mappedBelixId = mapped.streamUrl.match(/\/api\/belix\/stream\/([a-zA-Z0-9_-]+)/i)?.[1];
    if (mappedBelixId && process.env.NODE_ENV !== 'test') {
      const warmed = isAnyBelixConnected(belixSessionKey)
        ? await resolveBelixManifest(
            mappedBelixId,
            '',
            belixSessionKey,
            titleHint || mapped.title
          ).catch(() => null)
        : null;
      if (!warmed) {
        const tdtId = slug === 'antena3-internacional' ? 'tdt-antena3' : `tdt-${slug}`;
        const tdtEntry = applySyncedStreamsToChannels(SPANISH_TDT_CHANNELS).find(
          (ch) => ch.id === tdtId
        );
        for (const altTrack of tdtEntry?.channels || []) {
          const altUrl = String(altTrack.sourceUrl || '').trim();
          if (!altUrl || altUrl.startsWith('/api/belix/') || altUrl.includes('90.163.85.113:8093')) {
            continue;
          }
          const provMatch = altUrl.match(/^\/api\/providers\/live\/([^/]+)\/([^/?#]+?)(?:\.m3u8)?$/i);
          if (provMatch) {
            const okManifest = await resolveProviderLiveManifest(
              decodeURIComponent(provMatch[1]),
              decodeURIComponent(provMatch[2]),
              '',
              { allowDvbTranscode: false, maxBudgetMs: 3_200 }
            ).catch(() => null);
            if (okManifest) {
              const provFallback: ExtractedStreamResult = {
                success: true,
                mode: 'hls',
                streamUrl: altUrl,
                rawStreamUrl: altUrl,
                title: titleHint || mapped.title,
                requestedLang: 'ES',
                resolvedLang: 'ES',
                expiresAt: Date.now() + 20_000,
              };
              setCache(cacheKey, provFallback);
              return sendOk(provFallback);
            }
            continue;
          }
          if (/^https?:\/\//i.test(altUrl) && /\.m3u8(\?|$)/i.test(altUrl)) {
            const directCheck = await verifySignalHealth({
              sourceUrl: altUrl,
              resolverType: altTrack.resolverType,
              timeoutMs: 4_500,
            }).catch(() => null);
            if (directCheck?.alive) {
              const directFallback: ExtractedStreamResult = {
                success: true,
                mode: 'hls',
                streamUrl: buildHlsProxyUrl(altUrl, altTrack.referer || ''),
                rawStreamUrl: altUrl,
                referer: altTrack.referer,
                title: titleHint || mapped.title,
                requestedLang: 'ES',
                resolvedLang: 'ES',
                expiresAt: Date.now() + 20_000,
              };
              setCache(cacheKey, directFallback);
              return sendOk(directFallback);
            }
          }
        }
        return sendErr(
          404,
          `Señal de ${mapped.title} temporalmente sin respuesta; prueba otra señal disponible.`
        );
      }
    }
    const result: ExtractedStreamResult = {
      success: true,
      mode: 'hls',
      streamUrl: mapped.streamUrl,
      rawStreamUrl: mapped.rawUrl,
      title: titleHint || mapped.title,
      requestedLang: 'ES',
      resolvedLang: 'ES',
      expiresAt: Date.now() + 10_000,
    };
    setCache(cacheKey, result);
    return sendOk(result);
  }

  // CASE 0: Live Spanish TDT Channel (`tdt_hls`)
  if (resolverType === 'tdt_hls' && rawInput) {
    const dvbProfile: 'hd' | 'fast' = /[?&]profile=fast\b/i.test(rawInput) ? 'fast' : 'hd';
    const strippedCheckUrl = rawInput.replace(/[?&]profile=(hd|fast)\b/gi, '');
    const cleanCheckUrl = await maybeSignEasyBroadcastUrl(strippedCheckUrl);
    const knownReferer = resolveKnownUpstreamReferer(cleanCheckUrl);
    const originRef = knownReferer || new URL(cleanCheckUrl).origin + '/';
    const isCnStream = isChineseIptvStream(cleanCheckUrl);
    const isUdpxyRelay =
      /\/(?:udp|rtp)\/\d{1,3}(?:\.\d{1,3}){3}:\d{1,5}(?:[/?#]|$)/i.test(cleanCheckUrl);
    const isDirectMpegTs = /\.ts(?:\?|$)/i.test(cleanCheckUrl) || isUdpxyRelay;
    const isDvb = isDvbHeadendStream(cleanCheckUrl) || isDirectMpegTs;

    if (isDvb) {
      if (isDirectMpegTs && !isDvbHeadendStream(cleanCheckUrl)) {
        const allowLocalUdpxy = isUdpxyRelay && process.env.ALLOW_LOCAL_UDPXY === '1';
        if (!allowLocalUdpxy) {
          try {
            await assertSafeProxyUrl(cleanCheckUrl);
          } catch {
            return sendErr(403, 'URL de señal directa bloqueada por política de seguridad.');
          }
        }
      }
      const existingDvbPath = getActiveDvbSessionPath(cleanCheckUrl, dvbProfile);
      if (existingDvbPath) {
        const fastResult: ExtractedStreamResult = {
          success: true,
          mode: 'hls',
          streamUrl: existingDvbPath,
          rawStreamUrl: cleanCheckUrl,
          referer: originRef,
          title: titleHint || 'TV España en Directo',
          requestedLang: 'ES',
          resolvedLang: 'ES',
          expiresAt: Date.now() + 30 * 1000,
        };
        setCache(cacheKey, fastResult);
        return sendOk(fastResult);
      }

      const dvbLiveUrl = await ensureLiveDvbCleanHlsSession(
        cleanCheckUrl,
        dvbProfile,
        originRef
      ).catch(() => null);
      if (dvbLiveUrl) {
        const dvbResult: ExtractedStreamResult = {
          success: true,
          mode: 'hls',
          streamUrl: dvbLiveUrl,
          rawStreamUrl: cleanCheckUrl,
          referer: originRef,
          title: titleHint || 'TV España en Directo',
          requestedLang: 'ES',
          resolvedLang: 'ES',
          expiresAt: Date.now() + 30 * 1000,
        };
        setCache(cacheKey, dvbResult);
        return sendOk(dvbResult);
      }
      if (isDirectMpegTs && !isDvbHeadendStream(cleanCheckUrl)) {
        return sendErr(502, 'Señal MPEG-TS directa no accesible desde servidor.');
      }
      if (isDvbUpstreamCoolingDown(cleanCheckUrl)) {
        return sendErr(404, 'Señal TDT directa temporalmente no accesible desde servidor.');
      }
    }

    const checkHeaders: Record<string, string> = {
      'User-Agent': getPreferredUpstreamUa(cleanCheckUrl),
      Accept: '*/*',
    };
    if (knownReferer) {
      checkHeaders['Referer'] = knownReferer;
      try {
        checkHeaders['Origin'] = new URL(knownReferer).origin;
      } catch {
        // ignore
      }
    }
    const isDirectBrowserCorsPublicCdn =
      /^https:\/\/([^/]*\.)?(rtvelivestream\.rtve\.es|3catdirectes\.cat|eitb\.eus)\//i.test(
        cleanCheckUrl
      );
    const isFastTrustedCdn =
      isDirectBrowserCorsPublicCdn ||
      /otteravision\.com|stream\.ads\.ottera\.tv|pluto\.tv|samsungtvplus|amagi\.tv/i.test(
        cleanCheckUrl
      );

    const checkStartedAt = Date.now();
    let isAlive = false;
    let isExplicitDeadStatus = false;
    let manifestText = '';
    let lastHttpStatus = 0;
    let lastReason = 'upstream_hls_error';
    try {
      const checkTimeoutMs = isDvb ? 5500 : 3500;
      const chk = await streamingFetch(cleanCheckUrl, {
        headers: checkHeaders,
        timeoutMs: checkTimeoutMs,
      });
      lastHttpStatus = chk.status;
      if (chk.status === 401 || chk.status === 404 || chk.status === 410) {
        isExplicitDeadStatus = true;
        lastReason = classifyStreamErrorReason(null, chk.status);
        void chk.body?.cancel?.().catch(() => {});
      } else if (chk.status === 403 || chk.status === 429) {
        // Allow curl fallback for WAF/TLS fingerprint 403/429 responses on datacenter IPs
        lastReason = classifyStreamErrorReason(null, chk.status);
        void chk.body?.cancel?.().catch(() => {});
      } else if (chk.ok) {
        const txt = await chk.text();
        if (txt.includes('#EXTM3U') && !/nosignal/i.test(txt)) {
          isAlive = true;
          manifestText = txt;
        } else {
          lastReason = /nosignal/i.test(txt) ? 'nosignal_placeholder' : 'invalid_manifest_html';
        }
      } else {
        lastReason = classifyStreamErrorReason(null, chk.status);
        void chk.body?.cancel?.().catch(() => {});
      }
    } catch (err) {
      lastReason = classifyStreamErrorReason(err);
    }
    if (!isAlive && !isExplicitDeadStatus) {
      const fb = await curlGetText(cleanCheckUrl, checkHeaders, isCnStream || isDvb ? 5 : 4, isCnStream).catch(() => ({
        text: '',
      }));
      if (fb.text && fb.text.includes('#EXTM3U') && !/nosignal/i.test(fb.text)) {
        isAlive = true;
        manifestText = fb.text;
      }
    }
    if (!isAlive && isCnStream && !isExplicitDeadStatus) {
      await new Promise((r) => setTimeout(r, 150));
      const fb2 = await curlGetText(cleanCheckUrl, checkHeaders, 5, true).catch(() => ({
        text: '',
      }));
      if (fb2.text && fb2.text.includes('#EXTM3U') && !/nosignal/i.test(fb2.text)) {
        isAlive = true;
        manifestText = fb2.text;
      }
    }

    if (
      isAlive &&
      !isDvb &&
      !isCnStream &&
      !isFastTrustedCdn &&
      manifestText &&
      !manifestText.includes('#EXTINF:') &&
      !manifestText.includes('#EXT-X-STREAM-INF')
    ) {
      isAlive = false;
      lastReason = 'empty_playlist';
    }

    if (!isAlive) {
      const target = sanitizeUrlForDiagnosticLog(cleanCheckUrl);
      logger.warn(
        {
          host: target.host,
          path: target.path,
          httpStatus: lastHttpStatus,
          reason: lastReason,
          isDvb,
          elapsedMs: Date.now() - checkStartedAt,
        },
        'direct_tdt_extract_failed'
      );
      return sendErr(
        404,
        'Esta señal TDT está temporalmente sin emisión. Prueba la señal alternativa.'
      );
    }

    if (!isDvb && manifestText && !isDirectBrowserCorsPublicCdn) {
      setWarmRawManifest(cleanCheckUrl, {
        text: manifestText,
        baseUrl: cleanCheckUrl,
        referer: originRef,
      });
      if (!manifestText.includes('#EXT-X-STREAM-INF')) {
        const segLines = manifestText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l && !l.startsWith('#') && !/\.m3u8(\?|$)/i.test(l));
        const lastSeg = segLines[segLines.length - 1];
        if (lastSeg) {
          try {
            const absSeg = new URL(lastSeg, cleanCheckUrl).href;
            prefetchSegmentToWarmCache(absSeg, originRef).catch(() => {});
          } catch {
            // ignore invalid segment URL
          }
        }
      }
    }

    const finalStreamUrl = isDirectBrowserCorsPublicCdn
      ? cleanCheckUrl
      : buildHlsProxyUrl(cleanCheckUrl, originRef, isDvb);

    await ensureEpgScheduleReady(1500);
    const parsedLangs = parseHlsAudioLanguages(manifestText);
    const defaultChLang = normalizeLangCode(isCnStream ? 'ZH' : preferLang || 'ES');
    const detectedLangs = parsedLangs.length > 0 ? parsedLangs : [isCnStream ? 'ZH' : 'ES'];
    const resolvedChLang = detectedLangs.includes(defaultChLang)
      ? defaultChLang
      : detectedLangs[0];
    const epgRes = verifyEpgProgramMatch({
      channelId,
      channelName: titleHint,
      titleHint,
      expectedProgram,
    });
    const result: ExtractedStreamResult = {
      success: true,
      mode: 'hls',
      streamUrl: finalStreamUrl,
      rawStreamUrl: cleanCheckUrl,
      referer: originRef,
      title: titleHint || (isCnStream ? 'Fútbol China en Directo (中文)' : 'TV España en Directo'),
      requestedLang: defaultChLang,
      resolvedLang: resolvedChLang,
      languageFallbackUsed: resolvedChLang !== defaultChLang,
      availableLanguages: detectedLangs,
      verification: {
        signalVerified: true,
        signalLatencyMs: 0,
        langVerified: resolvedChLang === defaultChLang,
        requestedLang: defaultChLang,
        resolvedLang: resolvedChLang,
        detectedAudioLangs: detectedLangs,
        languageFallbackUsed: resolvedChLang !== defaultChLang,
        ...epgRes,
      },
      expiresAt: Date.now() + 4 * 60 * 1000,
    };
    setCache(cacheKey, result);
    return sendOk(result);
  }

  // CASE 0B: Elahmad TV dynamic encrypted live HLS channel (`elahmad_live`)
  if ((resolverType === 'elahmad_live' || isElahmadUrl(rawInput)) && rawInput) {
    const resolved = await resolveElahmadChannelToHls(rawInput);
    if (!resolved) {
      return sendErr(404, 'Señal de Elahmad TV temporalmente sin emisión disponible.');
    }
    if (resolved.isYoutube && resolved.youtubeId) {
      const ytResult: ExtractedStreamResult = {
        success: true,
        mode: 'youtube',
        streamUrl: resolved.youtubeId,
        youtubeId: resolved.youtubeId,
        title: titleHint || 'Elahmad Live TV',
        requestedLang: preferLang || 'AR',
        resolvedLang: 'AR',
        expiresAt: Date.now() + 10 * 60 * 1000,
      };
      setCache(cacheKey, ytResult);
      return sendOk(ytResult);
    }
    const signedUrl = await maybeSignEasyBroadcastUrl(resolved.streamUrl);
    const result: ExtractedStreamResult = {
      success: true,
      mode: 'hls',
      streamUrl: buildHlsProxyUrl(signedUrl, resolved.referer),
      rawStreamUrl: signedUrl,
      referer: resolved.referer,
      title: titleHint || 'Elahmad Live TV',
      requestedLang: preferLang || 'AR',
      resolvedLang: 'AR',
      expiresAt: Date.now() + 3 * 60 * 1000,
    };
    setCache(cacheKey, result);
    return sendOk(result);
  }

  // CASE 1A-0: Already resolved direct_hls track switch
  if (resolverType === 'direct_hls' && rawInput) {
    const streamUrl = rawInput.startsWith('/api/')
      ? rawInput
      : buildHlsProxyUrl(rawInput, new URL(rawInput).origin + '/');
    const result: ExtractedStreamResult = {
      success: true,
      mode: 'hls',
      streamUrl,
      rawStreamUrl: rawInput,
      requestedLang: preferLang,
      resolvedLang: preferLang,
      expiresAt: Date.now() + 15 * 60 * 1000,
    };
    setCache(cacheKey, result);
    return sendOk(result);
  }

  // CASE 1A: Direct Vidhide / Embed69 / Byse / Vidara / Fastream / FileLions / StreamWish track switch
  if (
    resolverType === 'vidhide_hls' ||
    (rawInput &&
      /^https?:\/\/[^/]*(?:byse|bysevepoin|vidaraa?\.|fastream\.|vidhide|smoothpre|earnvids|morencius|filelions|streamwish|hglink|hlswish|wishembed|dood|luluvdo)/i.test(
        rawInput
      ))
  ) {
    const unpacked = await unpackVidhideToHls(rawInput);
    if (!unpacked) {
      return sendErr(404, 'La pista seleccionada no está activa.');
    }
    const result: ExtractedStreamResult = {
      success: true,
      mode: 'hls',
      streamUrl: unpacked.proxyUrl,
      rawStreamUrl: unpacked.rawM3u8,
      requestedLang: preferLang,
      resolvedLang: preferLang,
      expiresAt: Date.now() + 12 * 60 * 1000,
    };
    setCache(cacheKey, result);
    return sendOk(result);
  }

  // CASE 1A-2: Moe / Embed Sniff track switch
  if (resolverType === 'embed_sniff' && rawInput) {
    const sniffed = await sniffStreamWithHeadless(rawInput);
    if (!sniffed) {
      return sendErr(404, 'La pista alternativa no está activa.');
    }
    const proxiedUrl = sniffed.isDirectMp4
      ? buildTsProxyUrl(sniffed.streamUrl, sniffed.referer)
      : buildHlsProxyUrl(sniffed.streamUrl, sniffed.referer);
    const result: ExtractedStreamResult = {
      success: true,
      mode: sniffed.isDirectMp4 ? 'direct' : 'hls',
      streamUrl: proxiedUrl,
      rawStreamUrl: sniffed.streamUrl,
      requestedLang: preferLang,
      resolvedLang: preferLang,
      expiresAt: Date.now() + 12 * 60 * 1000,
    };
    setCache(cacheKey, result);
    return sendOk(result);
  }

  // CASE 1B: Direct Movidy base64/embed track
  if (
    (resolverType === 'movidy_embed' || rawInput.includes('nupload.')) &&
    !isMovidyVerUrl(rawInput)
  ) {
    const resolvedMv = await resolveMovidyEmbedTrack(rawInput);
    if (resolvedMv?.mode === 'hls') {
      const result: ExtractedStreamResult = {
        success: true,
        mode: 'hls',
        streamUrl: resolvedMv.proxyUrl,
        rawStreamUrl: resolvedMv.rawM3u8,
        requestedLang: preferLang,
        resolvedLang: preferLang,
        expiresAt: Date.now() + 15 * 60 * 1000,
      };
      setCache(cacheKey, result);
      return sendOk(result);
    }
    return sendErr(404, 'El servidor de esta pista Movidy no dispone de emisión directa HLS activa.');
  }

  // CASE 1B-VEST: Direct Vest/Groot track switch
  if (resolverType === 'vest_hls' && rawInput) {
    try {
      const originRef = new URL(rawInput).origin + '/';
      const result: ExtractedStreamResult = {
        success: true,
        mode: 'hls',
        streamUrl: buildHlsProxyUrl(rawInput, originRef),
        rawStreamUrl: rawInput,
        referer: originRef,
        requestedLang: preferLang,
        resolvedLang: preferLang,
        expiresAt: Date.now() + 15 * 60 * 1000,
      };
      setCache(cacheKey, result);
      return sendOk(result);
    } catch {
      return sendErr(404, 'La pista seleccionada no está activa.');
    }
  }

  // CASE 1C: Web Embed / VidRock / VidLink / VidSrc / 2Embed players strictly blocked
  const isBlockedEmbedHost =
    /(?:^|\.)(vidlink\.pro|player\.videasy\.net|player\.vidzee\.wtf|vixsrc\.to|vidrock\.net|vidnest\.io|moviesapi\.club|2embed\.[a-z.]+|megaplay\.buzz|vidfast\.[a-z.]+|vidsrc\.[a-z.]+|videm\.buzz|primesrc\.me|vidbolt\.[a-z.]+|ghostflix\.[a-z.]+|vsembed\.[a-z.]+)/i.test(
      rawInput
    );
  if ((resolverType === 'web_embed' || isBlockedEmbedHost) && rawInput) {
    return sendErr(
      404,
      'Reproductores web externos desactivados; usa una señal directa nativa estable.'
    );
  }

  // CASE 2: YouTube URL
  const ytId = parseYouTubeVideoId(rawInput);
  if (ytId) {
    const result: ExtractedStreamResult = {
      success: true,
      mode: 'youtube',
      streamUrl: ytId,
      youtubeId: ytId,
      title: titleHint || 'YouTube Video',
      expiresAt: Date.now() + 60 * 60 * 1000,
    };
    setCache(cacheKey, result);
    return sendOk(result);
  }

  // CASE 3: Direct .m3u8, .mp4, or internal proxy URL
  if (/^\/api\/(?:vod-manifest|hls-proxy|belix\/xtream\/play|cinestudio\/)\//i.test(rawInput) || rawInput.startsWith('/api/cinestudio/')) {
    const isDirectFile = /\.(mp4|mkv|webm)(\?|$)/i.test(rawInput);
    const result: ExtractedStreamResult = {
      success: true,
      mode: isDirectFile ? 'direct' : 'hls',
      streamUrl: rawInput,
      rawStreamUrl: rawInput,
      requestedLang: preferLang,
      resolvedLang: preferLang,
      expiresAt: Date.now() + 15 * 60 * 1000,
    };
    setCache(cacheKey, result);
    return sendOk(result);
  }
  if (/\.m3u8(\?|$)/i.test(rawInput)) {
    const originRef = /^https?:\/\//i.test(rawInput) ? new URL(rawInput).origin + '/' : '';
    const result: ExtractedStreamResult = {
      success: true,
      mode: 'hls',
      streamUrl: rawInput.startsWith('/api/') ? rawInput : buildHlsProxyUrl(rawInput, originRef),
      rawStreamUrl: rawInput,
      expiresAt: Date.now() + 15 * 60 * 1000,
    };
    setCache(cacheKey, result);
    return sendOk(result);
  }

  if (resolverType === 'direct_mp4' || /\.(mp4|webm|mkv)(\?|$)/i.test(rawInput)) {
    const isInternalOrCorsCdn =
      rawInput.startsWith('/api/') ||
      /archive\.org\/download\/|3catvideos\.cat\//i.test(rawInput);
    const originRef = /^https?:\/\//i.test(rawInput) ? new URL(rawInput).origin + '/' : '';
    const result: ExtractedStreamResult = {
      success: true,
      mode: 'direct',
      streamUrl: isInternalOrCorsCdn ? rawInput : buildTsProxyUrl(rawInput, originRef),
      rawStreamUrl: rawInput,
      requestedLang: preferLang,
      resolvedLang: preferLang,
      expiresAt: Date.now() + 20 * 60 * 1000,
    };
    setCache(cacheKey, result);
    return sendOk(result);
  }

  return null;
}
