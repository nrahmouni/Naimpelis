import { isServerUnderMediaLoad } from './backgroundLoadGuard.ts';
import { collectVisualRound } from './visualStartup';
import { createPreplayLimiter } from './preplayConcurrency.ts';

const foregroundPreplayLimiter = createPreplayLimiter(12);
import type { Express, Request, Response } from 'express';
import { streamingFetch } from '../utils/tlsFetch.ts';
import {
  buildHlsProxyUrl,
  curlGetText,
  getPreferredUpstreamUa,
  isChineseIptvStream,
  isCleanAacPublicCdnUrl,
  isDvbHeadendStream,
  maybeSignEasyBroadcastUrl,
  resolveKnownUpstreamReferer,
} from '../extractors/httpHelpers.ts';
import {
  doesEpgTextMatchFixture,
  EPG_CHANNEL_MAPPING,
  EPG_CHANNEL_STREAM_INFO,
  findEpgVerifiedBroadcastersForFixture,
  formatMadridHHMM,
  getCachedEpgStore,
} from './epgService.ts';
import { ensureEpgScheduleReady } from './tvScheduleVerifier.ts';
import { getLiveChannelsFromRegistry } from './liveChannelsRepository.ts';
import { CATALA_LIVE_CHANNELS } from '../data/catalaRegistry.ts';
import { isAnyBelixConnected, probeBelixTrackHealth } from './belix/belixXtreamClient.ts';
import {
  getActiveDvbSessionPath,
  hasLiveDvbSessionReady,
} from './dvbLiveSessionStore.ts';
import { isDvbUpstreamCoolingDown } from '../routes/proxies/dvbTranscoder.ts';
import { registeredVodManifestCache } from '../routes/proxies/vodManifestManager.ts';
import { getIptvChannelById } from '../routes/iptvHelpers/iptvChannelRegistry.ts';
import {
  probeProviderLiveHealth,
  probeProviderStreamAlive,
} from './providers/xtreamMultiProviderService.ts';
import { extractLiveSportsHlsDirect, fetchSportsHtmlHop } from '../extractors/sportsExtractor.ts';
import { verifyM3u8AudioAndVideo } from '../extractors/h264FrameValidator.ts';
import { probeDvbStreamCodec } from '../routes/proxies/dvbCodecProbe.ts';
import { channelHealthMonitor } from './channelHealthMonitor.ts';
import { getDefaultProviderById } from '../config/defaultProviders.ts';
import { isProviderCircuitOpen } from './providerCircuitBreaker.ts';
import {
  rankVerifiedSignals,
  sanitizeSignalErrorReason,
} from './signalQualityEngine.ts';
import {
  getCachedVisualStatus,
  probeVisualStreamHealth,
  type VisualVerifyResult,
} from './visualStreamVerifier.ts';
import { isPromoTrapStream } from './streamStabilityTracker.ts';
import {
  fetchFutbolVivoSegment,
  resolveFutbolVivoManifest,
  resolveFutbolVivoSubPlaylist,
} from './futbolVivoService.ts';

export interface PrePlaybackVerificationResult {
  signalVerified: boolean;
  signalReason?: string;
  signalLatencyMs: number;
  langVerified: boolean;
  requestedLang: string;
  resolvedLang: string;
  detectedAudioLangs: string[];
  languageFallbackUsed: boolean;
  width?: number;
  height?: number;
  fps?: number;
  bitrateKbps?: number;
  qualityScore?: number;
  macroblockErrors?: number;
  mseIncompatible?: boolean;
  videoCodec?: string;
  audioCodec?: string;
  epgVerified: boolean;
  epgMatched: boolean;
  epgChannelId: string | null;
  epgChannelName: string | null;
  epgCurrentProgram: string | null;
  epgNextProgram: string | null;
  epgTimeWindow: string | null;
  epgMismatchReason?: string;
  epgSuggestedChannelId?: string | null;
  epgSuggestedChannelName?: string | null;
}

function normStr(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeLangCode(raw: string): string {
  const clean = String(raw || '').trim().toUpperCase();
  if (!clean) return 'ES';
  if (clean === 'SPA' || clean === 'ESP' || clean === 'CASTELLANO' || clean === 'ES-ES') return 'ES';
  if (clean === 'CA' || clean === 'CAT' || clean === 'CATALAN' || clean === 'CATALÀ') return 'CAT';
  if (clean === 'ENG' || clean === 'EN' || clean === 'ENGLISH') return 'EN';
  if (clean === 'LAT' || clean === 'LATINO' || clean === 'ES-419' || clean === 'ES-MX') return 'LAT';
  if (clean === 'ZHO' || clean === 'CHI' || clean === 'ZH' || clean === 'CN') return 'ZH';
  if (clean === 'ARA' || clean === 'AR') return 'AR';
  if (clean === 'FRA' || clean === 'FRE' || clean === 'FR') return 'FR';
  if (clean === 'POR' || clean === 'PT') return 'PT';
  if (clean === 'VOSE' || clean === 'SUB') return 'VOSE';
  return clean.slice(0, 4);
}

export function parseHlsAudioLanguages(manifestText: string): string[] {
  if (!manifestText) return [];
  const langs = new Set<string>();
  const mediaLines = manifestText.match(/#EXT-X-MEDIA:[^\r\n]+/gi) || [];
  for (const line of mediaLines) {
    if (!/TYPE\s*=\s*AUDIO/i.test(line)) continue;
    const langMatch = line.match(/LANGUAGE\s*=\s*"([^"]+)"/i);
    const nameMatch = line.match(/NAME\s*=\s*"([^"]+)"/i);
    if (langMatch?.[1]) {
      langs.add(normalizeLangCode(langMatch[1]));
    } else if (nameMatch?.[1]) {
      langs.add(normalizeLangCode(nameMatch[1]));
    }
  }
  return Array.from(langs);
}

export function resolveCanonicalEpgChannelId(opts: {
  channelId?: string;
  channelName?: string;
  titleHint?: string;
}): { epgChannelId: string | null; channelName: string | null } {
  const rawId = String(opts.channelId || '').trim().toLowerCase();
  if (rawId && EPG_CHANNEL_MAPPING[rawId]) {
    const def =
      getLiveChannelsFromRegistry().find((c) => c.id === rawId) ||
      CATALA_LIVE_CHANNELS.find((c) => c.id === rawId);
    return {
      epgChannelId: rawId,
      channelName: def?.name || EPG_CHANNEL_STREAM_INFO[rawId]?.label || opts.channelName || rawId,
    };
  }

  const hay = normStr(`${opts.channelName || ''} ${opts.titleHint || ''}`);
  if (!hay) return { epgChannelId: null, channelName: opts.channelName || null };

  const allDefs = [...getLiveChannelsFromRegistry(), ...CATALA_LIVE_CHANNELS];
  for (const ch of allDefs) {
    if (!EPG_CHANNEL_MAPPING[ch.id]) continue;
    const nName = normStr(ch.name);
    const nShort = normStr(ch.shortMark || '');
    if (nName && (hay === nName || hay.includes(nName) || nName.includes(hay))) {
      return { epgChannelId: ch.id, channelName: ch.name };
    }
    if (nShort && nShort.length >= 3 && hay.split(' ').includes(nShort)) {
      return { epgChannelId: ch.id, channelName: ch.name };
    }
  }

  const aliasRules: Array<[RegExp, string, string]> = [
    [/\bla\s*1\b|\btve\s*1\b/, 'tdt-la1', 'La 1 RTVE'],
    [/\bla\s*2\b|\btve\s*2\b/, 'tdt-la2', 'La 2 RTVE'],
    [/\bantena\s*3\b|\ba3\b/, 'tdt-antena3', 'Antena 3'],
    [/\bcuatro\b/, 'tdt-cuatro', 'Cuatro'],
    [/\btelecinco\b|\btele\s*5\b/, 'tdt-telecinco', 'Telecinco'],
    [/\bla\s*sexta\b|\blasexta\b/, 'tdt-lasexta', 'laSexta'],
    [/\bm\s*laliga\s*2\b|\bmovistar\s*laliga\s*2\b/, 'mplus-laliga2', 'M+ LaLiga 2'],
    [/\bm\s*laliga\s*3\b|\bmovistar\s*laliga\s*3\b/, 'mplus-laliga3', 'M+ LaLiga 3'],
    [/\bm\s*laliga\b|\bmovistar\s*laliga\b/, 'mplus-laliga', 'M+ LaLiga'],
    [/\bdazn\s*laliga\s*2\b/, 'dazn-laliga2', 'DAZN LaLiga 2'],
    [/\bdazn\s*laliga\b/, 'dazn-laliga', 'DAZN LaLiga'],
    [/\bcampeones\s*2\b|\bchampions\s*2\b/, 'mplus-champions2', 'M+ Liga de Campeones 2'],
    [/\bcampeones\s*3\b|\bchampions\s*3\b/, 'mplus-champions3', 'M+ Liga de Campeones 3'],
    [/\bcampeones\b|\bchampions\b/, 'mplus-champions', 'M+ Liga de Campeones'],
    [/\bdazn\s*f1\b/, 'dazn-f1', 'DAZN F1'],
    [/\bdazn\s*1\b/, 'dazn-1', 'DAZN 1'],
    [/\bdazn\s*2\b/, 'dazn-2', 'DAZN 2'],
    [/\bteledeporte\b|\btdp\b/, 'tdt-teledeporte', 'Teledeporte'],
    [/\besport3\b|\besport\s*3\b/, 'cat-esport3-live', 'Esport3'],
    [/\btv3\b|\b3cat\b/, 'tdt-3cat', 'TV3 (3Cat)'],
    [/\bmovistar\s*vamos\s*2\b|\bvamos\s*2\b/, 'mplus-vamos2', 'M+ Vamos 2'],
    [/\bmovistar\s*vamos\b|\bvamos\b/, 'mplus-vamos', 'M+ Vamos'],
    [/\bhypermotion\s*2\b/, 'mplus-hypermotion2', 'LaLiga Hypermotion 2'],
    [/\bhypermotion\b/, 'mplus-hypermotion', 'LaLiga Hypermotion'],
    [/\breal\s*madrid\s*tv\b|\brmtv\b/, 'tdt-rmtv', 'Real Madrid TV'],
  ];
  for (const [re, id, name] of aliasRules) {
    if (re.test(hay)) {
      return { epgChannelId: id, channelName: name };
    }
  }
  return { epgChannelId: null, channelName: opts.channelName || null };
}

export async function verifySignalHealth(opts: {
  sourceUrl: string;
  resolverType?: string;
  belixSessionKey?: string;
  timeoutMs?: number;
  foreground?: boolean;
}): Promise<{
  alive: boolean;
  deferred?: boolean;
  reason?: string;
  latencyMs: number;
  detectedAudioLangs: string[];
  resolvedStreamUrl?: string;
  width?: number;
  height?: number;
  fps?: number;
  bitrateKbps?: number;
  qualityScore?: number;
  macroblockErrors?: number;
  mseIncompatible?: boolean;
  videoCodec?: string;
  audioCodec?: string;
}> {
  const t0 = Date.now();
  const raw = String(opts.sourceUrl || '').trim();
  const resolver = String(opts.resolverType || '').trim();

  if (!raw) {
    return { alive: false, reason: 'URL de señal vacía', latencyMs: 0, detectedAudioLangs: [] };
  }

  if (resolver === 'youtube' || raw.startsWith('chiringuito://')) {
    return { alive: true, latencyMs: 1, detectedAudioLangs: ['ES'] };
  }

  if (/^\/api\/belix\/(?:stream|xtream\/play)\//i.test(raw)) {
    const connected = isAnyBelixConnected(opts.belixSessionKey);
    if (!connected) {
      return {
        alive: false,
        reason: 'Belix TV no conectado en esta sesión',
        latencyMs: Date.now() - t0,
        detectedAudioLangs: ['ES'],
      };
    }
    if (!process.env.VITEST && raw.startsWith('/api/belix/stream/')) {
      const sid = raw.replace(/^\/api\/belix\/stream\//, '').replace(/\.m3u8$/i, '');
      const probeRes = await probeBelixTrackHealth(sid, opts.belixSessionKey).catch(() => ({
        ok: false,
        latencyMs: Date.now() - t0,
        reason: 'Señal Belix sin respuesta',
      }));
      return {
        alive: probeRes.ok,
        reason: probeRes.ok ? undefined : sanitizeSignalErrorReason(probeRes.reason || 'Señal Belix inestable o caída'),
        latencyMs: probeRes.latencyMs,
        detectedAudioLangs: ['ES'],
      };
    }
    return {
      alive: true,
      latencyMs: Date.now() - t0,
      detectedAudioLangs: ['ES'],
    };
  }

  const futbolVivoMatch = raw.match(/^\/api\/futbolvivo\/live\/([a-zA-Z0-9_-]{8,64})(?:\.m3u8)?/i);
  if (futbolVivoMatch) {
    const fvToken = futbolVivoMatch[1];
    if (process.env.VITEST) {
      return { alive: true, latencyMs: 50, detectedAudioLangs: ['ES'] };
    }
    const fvTimeoutMs = Math.max(1500, Math.min(opts.timeoutMs ?? 4200, 4200));
    try {
      let manifest = await Promise.race([
        resolveFutbolVivoManifest(fvToken),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), fvTimeoutMs)),
      ]);
      if (!manifest || !manifest.includes('#EXTM3U')) {
        return {
          alive: false,
          reason: 'Señal FutbolVivo temporalmente no disponible',
          latencyMs: Date.now() - t0,
          detectedAudioLangs: [],
        };
      }
      if (manifest.includes('#EXT-X-STREAM-INF')) {
        const subMatch = manifest.match(/\/api\/futbolvivo\/sub\/([a-zA-Z0-9_-]+)\.m3u8/i);
        if (!subMatch?.[1]) {
          return {
            alive: false,
            reason: 'Variante HLS FutbolVivo no disponible',
            latencyMs: Date.now() - t0,
            detectedAudioLangs: [],
          };
        }
        const sub = await Promise.race([
          resolveFutbolVivoSubPlaylist(subMatch[1]),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 2600)),
        ]);
        if (!sub || !sub.includes('#EXTM3U')) {
          return {
            alive: false,
            reason: 'Sub-playlist FutbolVivo sin respuesta',
            latencyMs: Date.now() - t0,
            detectedAudioLangs: [],
          };
        }
        manifest = sub;
      }
      const segMatch = manifest.match(/\/api\/futbolvivo\/seg\/([a-zA-Z0-9_-]+)\.[a-z0-9]+/i);
      if (!segMatch?.[1]) {
        return {
          alive: false,
          reason: 'Manifiesto FutbolVivo sin segmentos activos',
          latencyMs: Date.now() - t0,
          detectedAudioLangs: [],
        };
      }
      const seg = await Promise.race([
        fetchFutbolVivoSegment(segMatch[1]),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500)),
      ]);
      if (!seg || !seg.buffer || seg.buffer.length < 188) {
        return {
          alive: false,
          reason: 'Segmento FutbolVivo sin datos',
          latencyMs: Date.now() - t0,
          detectedAudioLangs: [],
        };
      }
      const parsedLangs = parseHlsAudioLanguages(manifest);
      return {
        alive: true,
        latencyMs: Math.max(1, Date.now() - t0),
        detectedAudioLangs: parsedLangs.length > 0 ? parsedLangs : ['ES'],
        height: 720,
        qualityScore: 720,
        macroblockErrors: 0,
        mseIncompatible: false,
        videoCodec: 'h264',
        audioCodec: 'aac',
      };
    } catch {
      return {
        alive: false,
        reason: 'Error verificando señal FutbolVivo',
        latencyMs: Date.now() - t0,
        detectedAudioLangs: [],
      };
    }
  }

  const providerLiveMatch = raw.match(/^\/api\/providers\/live\/([^/?#]+)\/([^/?#]+)/i);
  if (providerLiveMatch) {
    const providerId = decodeURIComponent(providerLiveMatch[1]);
    const streamId = decodeURIComponent(providerLiveMatch[2]).replace(/\.m3u8$/i, '');
    const providerCfg = getDefaultProviderById(providerId);
    if (!providerId || !streamId || !providerCfg || providerCfg.enabled === false) {
      return {
        alive: false,
        reason: 'Proveedor no configurado o deshabilitado',
        latencyMs: Date.now() - t0,
        detectedAudioLangs: [],
      };
    }
    if (process.env.VITEST) {
      return {
        alive: true,
        latencyMs: Date.now() - t0,
        detectedAudioLangs: ['ES'],
      };
    }
    const probeRes = await probeProviderLiveHealth(providerId, streamId, {
      foreground: Boolean(opts.foreground),
    }).catch(() => ({
      ok: false,
      deferred: true,
      latencyMs: Date.now() - t0,
      width: undefined,
      height: undefined,
      fps: undefined,
      bitrateKbps: undefined,
      qualityScore: undefined,
      macroblockErrors: undefined,
      mseIncompatible: undefined,
      videoCodec: undefined,
      audioCodec: undefined,
      reason: 'Sin respuesta del servidor IPTV',
    }));
    return {
      alive: Boolean(probeRes.ok),
      deferred: probeRes.deferred,
      reason: probeRes.ok
        ? undefined
        : sanitizeSignalErrorReason(probeRes.reason || 'No se pudo confirmar la emisión del proveedor'),
      latencyMs: probeRes.latencyMs || Date.now() - t0,
      detectedAudioLangs: probeRes.ok ? ['ES'] : [],
      width: probeRes.width,
      height: probeRes.height,
      fps: probeRes.fps,
      bitrateKbps: probeRes.bitrateKbps,
      qualityScore: probeRes.qualityScore,
      macroblockErrors: probeRes.macroblockErrors,
      mseIncompatible: probeRes.mseIncompatible,
      videoCodec: probeRes.videoCodec,
      audioCodec: probeRes.audioCodec,
    };
  }

  const providerVodMatch = raw.match(/^\/api\/providers\/(?:vod|series-stream|stream)\//i);
  if (providerVodMatch) {
    if (!process.env.VITEST) {
      const vodAlive = await probeProviderStreamAlive(raw).catch(() => false);
      return {
        alive: vodAlive,
        reason: vodAlive ? undefined : 'Archivo o flujo del proveedor no disponible',
        latencyMs: Date.now() - t0,
        detectedAudioLangs: [],
      };
    }
    return { alive: true, latencyMs: Date.now() - t0, detectedAudioLangs: [] };
  }

  const vodManifestMatch = raw.match(/^\/api\/vod-manifest\/([a-zA-Z0-9_-]+)(?:\.m3u8)?/i);
  if (vodManifestMatch) {
    const manifestId = vodManifestMatch[1];
    const cachedManifest = registeredVodManifestCache.get(manifestId);
    if (!cachedManifest || !cachedManifest.includes('#EXTM3U')) {
      return {
        alive: false,
        reason: 'Manifiesto VOD expirado o incompleto',
        latencyMs: Date.now() - t0,
        detectedAudioLangs: [],
      };
    }
    return {
      alive: true,
      latencyMs: Date.now() - t0,
      detectedAudioLangs: parseHlsAudioLanguages(cachedManifest),
    };
  }

  const dvbLiveMatch = raw.match(/^\/api\/dvb-live\/([a-zA-Z0-9_-]+)\//i);
  if (dvbLiveMatch) {
    if (!process.env.VITEST && !hasLiveDvbSessionReady(dvbLiveMatch[1])) {
      return {
        alive: false,
        reason: 'Sesión DVB sin segmentos activos o expirada',
        latencyMs: Date.now() - t0,
        detectedAudioLangs: [],
      };
    }
    return { alive: true, latencyMs: Date.now() - t0, detectedAudioLangs: ['ES'] };
  }

  const iptvLiveMatch = raw.match(/^\/api\/iptv\/live\/([^/?#]+)/i);
  if (iptvLiveMatch) {
    const channelId = decodeURIComponent(iptvLiveMatch[1]).replace(/\.m3u8$/i, '');
    if (process.env.VITEST) {
      return { alive: true, latencyMs: Date.now() - t0, detectedAudioLangs: ['ES'] };
    }
    const iptvCh = getIptvChannelById(channelId);
    if (!iptvCh || !Array.isArray(iptvCh.channels) || iptvCh.channels.length === 0) {
      return {
        alive: false,
        reason: 'Canal IPTV no encontrado en el catálogo activo',
        latencyMs: Date.now() - t0,
        detectedAudioLangs: [],
      };
    }
    const subTracks = channelHealthMonitor
      .prioritizeTracks(iptvCh.channels, { discardDownTracks: true })
      .filter((tr) => tr.sourceUrl && !/^\/api\/iptv\/live\//i.test(tr.sourceUrl))
      .slice(0, 3);
    if (subTracks.length === 0) {
      return {
        alive: false,
        reason: 'Canal IPTV sin fuentes verificables activas',
        latencyMs: Date.now() - t0,
        detectedAudioLangs: [],
      };
    }
    try {
      const anyAlive = await Promise.any(
        subTracks.map(async (tr) => {
          const r = await verifySignalHealth({
            sourceUrl: tr.sourceUrl,
            resolverType: tr.resolverType || 'tdt_hls',
            belixSessionKey: opts.belixSessionKey,
          });
          if (!r.alive) throw new Error(r.reason || 'dead');
          return r;
        })
      );
      return {
        alive: true,
        latencyMs: Date.now() - t0,
        detectedAudioLangs: anyAlive.detectedAudioLangs,
      };
    } catch {
      return {
        alive: false,
        reason: 'Ninguna fuente del canal IPTV respondió a la comprobación',
        latencyMs: Date.now() - t0,
        detectedAudioLangs: [],
      };
    }
  }

  // Unwrap /api/hls-proxy?url=... or /api/ts-proxy?url=... so we verify the real upstream stream
  let targetUrl = raw;
  let explicitRef = '';
  let isWrappedTsDirect = false;
  if (raw.startsWith('/api/hls-proxy') || raw.startsWith('/api/ts-proxy')) {
    isWrappedTsDirect = raw.startsWith('/api/ts-proxy');
    try {
      const parsed = new URL(raw, 'http://localhost');
      const inner = parsed.searchParams.get('url') || '';
      explicitRef = parsed.searchParams.get('referer') || '';
      if (inner) targetUrl = inner;
    } catch {
      // keep raw
    }
  }

  if (resolver === 'sports_channel' && !/\.m3u8(\?|$)/i.test(targetUrl)) {
    if (!process.env.VITEST) {
      try {
        const extracted = await extractLiveSportsHlsDirect(targetUrl, AbortSignal.timeout(3_000));
        if (extracted?.isBrokenGreenFeed) {
          return {
            alive: false,
            reason: 'Señal descartada por fotogramas dañados.',
            latencyMs: Date.now() - t0,
            detectedAudioLangs: [],
          };
        }
        if (!extracted || !extracted.streamUrl) {
          return {
            alive: false,
            reason: 'Emisión deportiva fuera de línea o bloqueada.',
            latencyMs: Date.now() - t0,
            detectedAudioLangs: [],
          };
        }
        let sportsMetrics: Partial<Awaited<ReturnType<typeof verifyM3u8AudioAndVideo>>> = {};
        if (!extracted.isDirectMp4) {
          const m3uText = await fetchSportsHtmlHop(extracted.streamUrl, extracted.referer).catch(() => '');
          if (m3uText.includes('#EXTM3U')) {
            const avCheck = await Promise.race([
              verifyM3u8AudioAndVideo(m3uText, extracted.streamUrl, extracted.referer).catch(() => null),
              new Promise<null>((r) => setTimeout(() => r(null), 2_200)),
            ]);
            if (avCheck && !avCheck.ok) {
              return {
                alive: false,
                reason: sanitizeSignalErrorReason(avCheck.reason || 'macroblock_corruption'),
                latencyMs: Date.now() - t0,
                detectedAudioLangs: avCheck.detectedAudioLangs || [],
                width: avCheck.width,
                height: avCheck.height,
                fps: avCheck.fps,
                bitrateKbps: avCheck.bitrateKbps,
                qualityScore: avCheck.qualityScore,
                macroblockErrors: avCheck.macroblockErrors,
              };
            }
            if (avCheck) {
              sportsMetrics = avCheck;
            }
          }
        }
        const safeSportsUrl =
          !extracted.isDirectMp4 && /^https?:\/\//i.test(extracted.streamUrl)
            ? buildHlsProxyUrl(extracted.streamUrl, extracted.referer || targetUrl)
            : extracted.streamUrl;
        return {
          alive: true,
          latencyMs: Date.now() - t0,
          resolvedStreamUrl: safeSportsUrl,
          detectedAudioLangs: sportsMetrics.detectedAudioLangs || [],
          width: sportsMetrics.width,
          height: sportsMetrics.height,
          fps: sportsMetrics.fps,
          bitrateKbps: sportsMetrics.bitrateKbps,
          qualityScore: sportsMetrics.qualityScore,
          macroblockErrors: sportsMetrics.macroblockErrors,
        };
      } catch {
        return {
          alive: false,
          reason: 'Tiempo de espera agotado al comprobar señal deportiva.',
          latencyMs: Date.now() - t0,
          detectedAudioLangs: [],
        };
      }
    }
    try {
      const r = await fetch(targetUrl, {
        method: 'HEAD',
        headers: { 'User-Agent': getPreferredUpstreamUa(targetUrl) },
        signal: AbortSignal.timeout(2200),
      });
      return {
        alive: r.status < 500 && r.status !== 404,
        reason: r.status === 404 ? 'Este canal no está emitiendo en esa fuente en este momento.' : undefined,
        latencyMs: Date.now() - t0,
        detectedAudioLangs: [],
      };
    } catch {
      return { alive: true, latencyMs: Date.now() - t0, detectedAudioLangs: [] };
    }
  }

  if (isDvbHeadendStream(targetUrl) && isDvbUpstreamCoolingDown(targetUrl)) {
    return {
      alive: false,
      reason: 'Cabecera TDT en enfriamiento temporal',
      latencyMs: Date.now() - t0,
      detectedAudioLangs: [],
    };
  }

  try {
    const cleanUrl = await maybeSignEasyBroadcastUrl(targetUrl);
    const ref = explicitRef || resolveKnownUpstreamReferer(cleanUrl) || `${new URL(cleanUrl).origin}/`;
    const headers: Record<string, string> = {
      'User-Agent': getPreferredUpstreamUa(cleanUrl),
      Accept: '*/*',
      Referer: ref,
    };

    if (
      isWrappedTsDirect ||
      /\.(mp4|mkv|webm|mov)(\?|$)/i.test(cleanUrl) ||
      resolver === 'direct_mp4'
    ) {
      let okDirect = false;
      let statusCode = 0;
      let contentType = '';
      try {
        const rangeRes = await fetch(cleanUrl, {
          method: 'GET',
          headers: { ...headers, Range: 'bytes=0-4095' },
          signal: AbortSignal.timeout(2200),
        });
        statusCode = rangeRes.status;
        contentType = String(rangeRes.headers.get('content-type') || '').toLowerCase();
        okDirect =
          (rangeRes.ok || rangeRes.status === 206) &&
          !contentType.includes('text/html') &&
          !contentType.includes('application/json');
        void rangeRes.body?.cancel().catch(() => {});
      } catch {
        const headRes = await fetch(cleanUrl, {
          method: 'HEAD',
          headers,
          signal: AbortSignal.timeout(2000),
        });
        statusCode = headRes.status;
        contentType = String(headRes.headers.get('content-type') || '').toLowerCase();
        okDirect =
          headRes.ok &&
          !contentType.includes('text/html') &&
          !contentType.includes('application/json');
      }
      return {
        alive: okDirect,
        reason: okDirect ? undefined : `HTTP ${statusCode || 502} sin flujo de vídeo válido`,
        latencyMs: Date.now() - t0,
        detectedAudioLangs: [],
      };
    }

    let manifestText = '';
    let explicitDead = false;
    try {
      const res = await streamingFetch(cleanUrl, { headers, timeoutMs: 3600 });
      if (res.status === 401 || res.status === 404 || res.status === 410) {
        explicitDead = true;
        void res.body?.cancel?.().catch(() => {});
      } else if (res.ok) {
        manifestText = await res.text();
      } else {
        void res.body?.cancel?.().catch(() => {});
      }
    } catch {
      // fallback to curl
    }

    if (!manifestText && !explicitDead) {
      const fb = await curlGetText(cleanUrl, headers, 4, isChineseIptvStream(cleanUrl)).catch(() => ({
        text: '',
      }));
      manifestText = fb.text || '';
    }

    const isM3u = manifestText.includes('#EXTM3U') && !/nosignal/i.test(manifestText);
    const hasMediaContent =
      manifestText.includes('#EXTINF:') ||
      manifestText.includes('#EXT-X-STREAM-INF') ||
      isDvbHeadendStream(cleanUrl);

    if (!isM3u || !hasMediaContent) {
      return {
        alive: false,
        reason: explicitDead
          ? 'Señal rechazada por servidor de origen'
          : 'Manifiesto HLS sin segmentos activos',
        latencyMs: Date.now() - t0,
        detectedAudioLangs: [],
      };
    }

    let hlsMetrics: {
      width?: number;
      height?: number;
      fps?: number;
      bitrateKbps?: number;
      qualityScore?: number;
      macroblockErrors?: number;
      detectedAudioLangs?: string[];
    } = {};

    if (!process.env.VITEST) {
      if (isDvbHeadendStream(cleanUrl)) {
        const dvbProbe = await Promise.race([
          probeDvbStreamCodec(cleanUrl, ref, false).catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), 2_000)),
        ]);
        if (
          dvbProbe &&
          (!dvbProbe.hasAudio ||
            (dvbProbe.audioSampleRate !== undefined && dvbProbe.audioSampleRate <= 0) ||
            (dvbProbe.audioChannels !== undefined && dvbProbe.audioChannels <= 0))
        ) {
          return {
            alive: false,
            reason: 'Señal descartada por llegar sin pista de audio válida.',
            latencyMs: Date.now() - t0,
            detectedAudioLangs: parseHlsAudioLanguages(manifestText),
          };
        }
        // Raw DVB headend routes through /api/dvb-live transcoder to emit clean progressive H.264 + AAC
        hlsMetrics = {
          width: dvbProbe?.width || 1920,
          height: dvbProbe?.height || 1080,
          fps: 25,
          qualityScore: dvbProbe?.height && dvbProbe.height >= 1000 ? dvbProbe.height : 1080,
          macroblockErrors: 0,
          detectedAudioLangs: ['ES'],
        };
      } else {
        const avRes = await Promise.race([
          verifyM3u8AudioAndVideo(manifestText, cleanUrl, ref).catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), 2_000)),
        ]);
        if (avRes && typeof avRes === 'object') {
          if (!avRes.ok) {
            return {
              alive: false,
              reason: sanitizeSignalErrorReason(
                avRes.reason === 'silent_no_audio_track'
                  ? 'Señal descartada por llegar sin pista de audio válida.'
                  : avRes.reason || 'Señal descartada por vídeo dañado o inestable.'
              ),
              latencyMs: Date.now() - t0,
              detectedAudioLangs: avRes.detectedAudioLangs || parseHlsAudioLanguages(manifestText),
              width: avRes.width,
              height: avRes.height,
              fps: avRes.fps,
              bitrateKbps: avRes.bitrateKbps,
              qualityScore: avRes.qualityScore,
              macroblockErrors: avRes.macroblockErrors,
            };
          }
          hlsMetrics = avRes;
        }
      }
    }

    const parsedLangs = parseHlsAudioLanguages(manifestText);
    return {
      alive: true,
      latencyMs: Date.now() - t0,
      detectedAudioLangs:
        hlsMetrics.detectedAudioLangs && hlsMetrics.detectedAudioLangs.length > 0
          ? hlsMetrics.detectedAudioLangs
          : parsedLangs,
      width: hlsMetrics.width,
      height: hlsMetrics.height,
      fps: hlsMetrics.fps,
      bitrateKbps: hlsMetrics.bitrateKbps,
      qualityScore: hlsMetrics.qualityScore,
      macroblockErrors: hlsMetrics.macroblockErrors,
      ...(isDvbHeadendStream(cleanUrl)
        ? { videoCodec: 'h264', audioCodec: 'aac', mseIncompatible: false }
        : {}),
    };
  } catch {
    return {
      alive: false,
      reason: 'Tiempo de espera agotado al comprobar la señal',
      latencyMs: Date.now() - t0,
      detectedAudioLangs: [],
    };
  }
}

export async function verifyResolvedPlayableStream(
  streamUrl: string,
  opts: { resolverType?: string; belixSessionKey?: string } = {}
): Promise<boolean> {
  const res = await verifySignalHealth({
    sourceUrl: streamUrl,
    resolverType: opts.resolverType,
    belixSessionKey: opts.belixSessionKey,
  }).catch(() => ({ alive: false }));
  return Boolean(res.alive);
}

export function verifyEpgProgramMatch(opts: {
  channelId?: string;
  channelName?: string;
  titleHint?: string;
  expectedProgram?: string;
}): {
  epgVerified: boolean;
  epgMatched: boolean;
  epgChannelId: string | null;
  epgChannelName: string | null;
  epgCurrentProgram: string | null;
  epgNextProgram: string | null;
  epgTimeWindow: string | null;
  epgMismatchReason?: string;
  epgSuggestedChannelId?: string | null;
  epgSuggestedChannelName?: string | null;
} {
  const { epgChannelId, channelName } = resolveCanonicalEpgChannelId(opts);
  const store = getCachedEpgStore();
  if (!store || store.size === 0 || !epgChannelId) {
    return {
      epgVerified: false,
      epgMatched: true,
      epgChannelId,
      epgChannelName: channelName,
      epgCurrentProgram: null,
      epgNextProgram: null,
      epgTimeWindow: null,
    };
  }

  const events = store.get(epgChannelId) || [];
  const now = Date.now();
  const activeEv = events.find((e) => e.startMs <= now && e.stopMs > now) || null;
  const nextEv = events.find((e) => e.startMs > now) || null;

  const currentProgLabel = activeEv ? activeEv.title : null;
  const nextProgLabel = nextEv ? `${nextEv.title} (${formatMadridHHMM(nextEv.startMs)})` : null;
  const timeWindow = activeEv
    ? `${formatMadridHHMM(activeEv.startMs)} - ${formatMadridHHMM(activeEv.stopMs)}`
    : null;

  const expected = String(opts.expectedProgram || '').trim();
  const normExp = normStr(expected);
  const normCh = normStr(channelName || '');

  // If user clicked the channel directly without expecting a different specific program/match
  if (!expected || !normExp || normExp === normCh || normCh.includes(normExp)) {
    return {
      epgVerified: Boolean(activeEv),
      epgMatched: true,
      epgChannelId,
      epgChannelName: channelName,
      epgCurrentProgram: currentProgLabel,
      epgNextProgram: nextProgLabel,
      epgTimeWindow: timeWindow,
    };
  }

  // Check if expected is a football match "Home vs Away"
  const vsParts = expected
    .replace(/\s+·\s+.*$/, '')
    .split(/\s+(?:vs\.?|v)\s+/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  if (vsParts.length === 2 && activeEv) {
    const isNonLiveReplay = /\b(resumen|highlights|classic|retro|repeat|diferido)\b/i.test(
      activeEv.title
    );
    const matchesFixture =
      !isNonLiveReplay &&
      doesEpgTextMatchFixture(
        `${activeEv.title} ${activeEv.subtitle || ''} ${activeEv.description || ''}`,
        vsParts[0],
        vsParts[1]
      );

    if (matchesFixture) {
      return {
        epgVerified: true,
        epgMatched: true,
        epgChannelId,
        epgChannelName: channelName,
        epgCurrentProgram: currentProgLabel,
        epgNextProgram: nextProgLabel,
        epgTimeWindow: timeWindow,
      };
    }

    // Look for verified EPG broadcaster airing this exact match right now!
    const liveBroadcasters = findEpgVerifiedBroadcastersForFixture(vsParts[0], vsParts[1], now);
    const alt = liveBroadcasters.find((b) => b.channelId !== epgChannelId) || liveBroadcasters[0];
    return {
      epgVerified: true,
      epgMatched: false,
      epgChannelId,
      epgChannelName: channelName,
      epgCurrentProgram: currentProgLabel,
      epgNextProgram: nextProgLabel,
      epgTimeWindow: timeWindow,
      epgMismatchReason: `Guía TV (${channelName}) emite ahora "${currentProgLabel}" y no coincide con "${expected}".`,
      epgSuggestedChannelId: alt?.channelId || null,
      epgSuggestedChannelName: alt?.channelLabel || null,
    };
  }

  // Generic program/keyword match against live EPG event
  if (activeEv) {
    const epgHay = normStr(`${activeEv.title} ${activeEv.subtitle || ''} ${activeEv.description || ''}`);
    const keywords = normExp.split(' ').filter((w) => w.length >= 3);
    const hits = keywords.filter((kw) => epgHay.includes(kw));
    const matched = keywords.length === 0 || hits.length >= Math.max(1, Math.floor(keywords.length / 2));
    return {
      epgVerified: true,
      epgMatched: matched,
      epgChannelId,
      epgChannelName: channelName,
      epgCurrentProgram: currentProgLabel,
      epgNextProgram: nextProgLabel,
      epgTimeWindow: timeWindow,
      epgMismatchReason: matched
        ? undefined
        : `Guía TV (${channelName}) emite ahora "${currentProgLabel}" (${timeWindow}).`,
    };
  }

  return {
    epgVerified: false,
    epgMatched: true,
    epgChannelId,
    epgChannelName: channelName,
    epgCurrentProgram: currentProgLabel,
    epgNextProgram: nextProgLabel,
    epgTimeWindow: timeWindow,
  };
}

export async function runPrePlaybackVerification(opts: {
  sourceUrl: string;
  resolverType?: string;
  trackLang?: string;
  preferLang?: string;
  channelId?: string;
  channelName?: string;
  titleHint?: string;
  expectedProgram?: string;
  belixSessionKey?: string;
}): Promise<PrePlaybackVerificationResult> {
  const requestedLang = normalizeLangCode(opts.preferLang || opts.trackLang || 'ES');
  const defaultTrackLang = normalizeLangCode(
    opts.trackLang || (isChineseIptvStream(opts.sourceUrl) ? 'ZH' : 'ES')
  );

  const [signalRes] = await Promise.all([
    verifySignalHealth({
      sourceUrl: opts.sourceUrl,
      resolverType: opts.resolverType,
      belixSessionKey: opts.belixSessionKey,
    }),
    ensureEpgScheduleReady(2000),
  ]);

  const epgRes = verifyEpgProgramMatch({
    channelId: opts.channelId,
    channelName: opts.channelName,
    titleHint: opts.titleHint,
    expectedProgram: opts.expectedProgram,
  });

  const detected = signalRes.detectedAudioLangs.length > 0
    ? signalRes.detectedAudioLangs
    : [defaultTrackLang];
  const resolvedLang = detected.includes(requestedLang)
    ? requestedLang
    : defaultTrackLang;
  const langVerified = detected.includes(requestedLang) || defaultTrackLang === requestedLang;

  return {
    signalVerified: signalRes.alive,
    signalReason: signalRes.reason,
    signalLatencyMs: signalRes.latencyMs,
    langVerified,
    requestedLang,
    resolvedLang,
    detectedAudioLangs: detected,
    languageFallbackUsed: !langVerified,
    ...epgRes,
  };
}

export function registerPrePlaybackRoutes(app: Express): void {
  app.post(['/api/verify/preplay', '/api/live/resolve-best'], async (req: Request, res: Response) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const channelId = String(body.channelId || '').trim();
      const channelName = String(body.channelName || body.title || '').trim();
      const preferLang = normalizeLangCode(String(body.preferLang || 'ES'));
      const expectedProgram = String(body.expectedProgram || '').trim();
      const belixSidMatch = String(req.headers.cookie || '').match(/(?:^|;\s*)belix_sid=([^;]+)/);
      const belixSessionKey =
        String(req.headers['x-belix-session'] || '').trim() ||
        (belixSidMatch ? decodeURIComponent(belixSidMatch[1].trim()) : '') ||
        'default';

      interface PreplayTrackInput {
        id?: string;
        label?: string;
        lang?: string;
        sourceUrl: string;
        resolverType?: string;
      }

      const rawTracks: PreplayTrackInput[] = Array.isArray(body.tracks)
        ? body.tracks.filter(
            (t: unknown): t is PreplayTrackInput =>
              Boolean(
                t &&
                  typeof t === 'object' &&
                  typeof (t as { sourceUrl?: unknown }).sourceUrl === 'string' &&
                  String((t as { sourceUrl: string }).sourceUrl).trim()
              )
          )
        : body.sourceUrl
          ? [
              {
                id: 'primary',
                label: channelName || 'Señal Principal',
                lang: String(body.trackLang || preferLang),
                sourceUrl: String(body.sourceUrl),
                resolverType: String(body.resolverType || 'tdt_hls'),
              },
            ]
          : [];

      if (rawTracks.length === 0) {
        return res.status(400).json({ success: false, error: 'Faltan pistas de emisión para verificar.' });
      }

      const isTvClient =
        body.device === 'tv' ||
        body.tv === 1 ||
        body.tv === true ||
        body.platform === 'tizen' ||
        body.platform === 'webos' ||
        /\b(?:tizen|smart-tv|smarttv|web0s|webos|netcast|vidaa|google\s*tv|android\s*tv)\b/i.test(
          String(req.headers['user-agent'] || '')
        );
      const belixConnectedNow = isAnyBelixConnected(belixSessionKey);

      // Preserve source indexes. A stale failure demotes a track, never removes it.
      const candidateIndices = rawTracks.map((tr, origIdx) => ({ tr, origIdx }));
      const isWarmProviderTrack = (tr: PreplayTrackInput): boolean =>
        /^\/api\/(?:providers\/live|iptv\/live|futbolvivo\/live)\//i.test(String(tr.sourceUrl || ''));
      const isFutbolVivoTrack = (tr: PreplayTrackInput): boolean =>
        /^\/api\/futbolvivo\/live\//i.test(String(tr.sourceUrl || ''));
      const isOfficialTdtTrack = (tr: PreplayTrackInput): boolean =>
        tr.resolverType === 'tdt_hls' &&
        /(?:rtvelivestream\.rtve\.es|otteravision\.com|3catdirectes\.cat|eitb\.eus|rmtv\.akamaized\.net)/i.test(
          String(tr.sourceUrl || '')
        );
      const isDvbTdtTrack = (tr: PreplayTrackInput): boolean => {
        const src = String(tr.sourceUrl || '');
        if (src.startsWith('/api/dvb-live/') || isDvbHeadendStream(src)) return true;
        if (src.startsWith('/api/hls-proxy')) {
          try {
            return isDvbHeadendStream(decodeURIComponent(src));
          } catch {
            return false;
          }
        }
        return false;
      };
      const isScraperTrack = (tr: PreplayTrackInput): boolean =>
        /(?:footunder\.online|streamxhd\.sbs|streamxhd1\.com|tilinhd|rojadirecta)/i.test(
          String(tr.sourceUrl || '')
        ) || tr.resolverType === 'sports_channel';

      const workingBase = candidateIndices;
      const preferSelectedSignal = Boolean(body.preferSelectedSignal);
      const scoredWorking = [...workingBase].map((entry) => {
        const src = String(entry.tr.sourceUrl || '');
        const lbl = String(entry.tr.label || '');
        const cachedVis = getCachedVisualStatus(src);
        const isPromoTrap = cachedVis?.status === 'promo_trap' || isPromoTrapStream(src);
        let p = 0;
        if (preferSelectedSignal && entry.origIdx === 0) {
          p = isPromoTrap ? 2500 : cachedVis?.status === 'slate_waiting' ? 400 : -100;
          return { entry, penalty: p };
        }
        const health = channelHealthMonitor.getTrackHealth(src);
        const age = Date.now() - (health?.checkedAt || 0);
        if (health && age >= 0 && age < 90000) {
          if (health.status === 'down' || health.statusCode === 422 || (health.qoeFailures || 0) >= 2) p += 200;
          else if (health.status === 'degraded' || health.qoeRebuffers) p += 40;
          else if (health.status === 'up' && age < 30000) p -= 20;
        }
        if (isPromoTrap) p += 2500;
        else if (cachedVis?.status === 'slate_waiting') p += 400;
        if (isOfficialTdtTrack(entry.tr) || isDvbTdtTrack(entry.tr)) p -= 10;
        else if (isWarmProviderTrack(entry.tr)) p += 0;
        else if (isScraperTrack(entry.tr)) p += 30;
        else p += 15;
        if (!belixConnectedNow && src.startsWith('/api/belix/')) {
          p += 2500;
        }
        const provTrackMatch = src.match(/^\/api\/providers\/(?:live|stream)\/([^/]+)\//i);
        if (provTrackMatch?.[1]) {
          const provId = decodeURIComponent(provTrackMatch[1]).toLowerCase();
          const provCfg = getDefaultProviderById(provId);
          if (!provCfg || provCfg.enabled === false) {
            p += 5000;
          } else if (isProviderCircuitOpen(provId) || isProviderCircuitOpen(`${provId}:live`)) {
            p += 3000;
          }
        }
        if (isTvClient) {
          if (/\b(?:hevc|h\.?265|x265|4k|uhd|2160)\b/i.test(lbl)) {
            p += 50;
          }
        }
        return { entry, penalty: p };
      });
      scoredWorking.sort((a, b) => a.penalty - b.penalty || a.entry.origIdx - b.entry.origIdx);

      // Interleave warm IPTV server providers round-robin within identical penalty tiers
      // so Wave 1 tests diverse servers (e.g. vod-4k, shark-pro, 24tv, octopus-tv) immediately.
      const workingList: typeof workingBase = [];
      let wCursor = 0;
      while (wCursor < scoredWorking.length) {
        const headP = scoredWorking[wCursor].penalty;
        let wEnd = wCursor + 1;
        while (wEnd < scoredWorking.length && scoredWorking[wEnd].penalty === headP) {
          wEnd += 1;
        }
        if (wEnd - wCursor > 2 && headP === 0) {
          const provQueues = new Map<string, typeof workingBase>();
          const provOrder: string[] = [];
          for (let k = wCursor; k < wEnd; k++) {
            const item = scoredWorking[k].entry;
            const pm = String(item.tr.sourceUrl || '').match(/^\/api\/providers\/live\/([^/]+)\//);
            const pk = pm ? decodeURIComponent(pm[1]).toLowerCase() : `other-${k}`;
            let q = provQueues.get(pk);
            if (!q) {
              q = [];
              provQueues.set(pk, q);
              provOrder.push(pk);
            }
            q.push(item);
          }
          let pushed = true;
          while (pushed) {
            pushed = false;
            for (const pk of provOrder) {
              const next = provQueues.get(pk)!.shift();
              if (next) {
                workingList.push(next);
                pushed = true;
              }
            }
          }
        } else {
          for (let k = wCursor; k < wEnd; k++) {
            workingList.push(scoredWorking[k].entry);
          }
        }
        wCursor = wEnd;
      }

      const fastMode = Boolean(body.fastMode);
      const requireVisualSync = Boolean(body.requireVisualSync);
      const routeStartedAt = Date.now();
      const emptyEpgBase = verifyEpgProgramMatch({
        channelId,
        channelName,
        titleHint: channelName,
        expectedProgram,
      });

      // Instant fastMode (<50ms): return health-ranked diverse primary + backups immediately from RAM without blocking probes
      const isDirectPlayableFastUrl = (rawSrc: string, resolverType?: string): boolean => {
        const src = String(rawSrc || '').trim();
        if (!src) return false;
        if (src.startsWith('/api/')) return true;
        if (/\.(?:m3u8|mp4|mkv|webm)(?:\?|$)/i.test(src)) return true;
        if (/^https:\/\/([^/]*\.)?(rtvelivestream\.rtve\.es|3catdirectes\.cat|eitb\.eus|rmtv\.akamaized\.net)\//i.test(src)) {
          return true;
        }
        const rt = String(resolverType || '').toLowerCase();
        return rt === 'direct_hls' || rt === 'direct_mp4';
      };

      const recentlyPlayable = (url: string) => {
        const h = channelHealthMonitor.getTrackHealth(url);
        const age = Date.now() - (h?.checkedAt || 0);
        return h?.status === 'up' && age >= 0 && age < 30000 && !h.audioOnly &&
          h.hasVideo !== false && !h.qoeFailures && !h.qoeRebuffers;
      };
      // A page must be extracted by the client anyway. Hand it off once,
      // without claiming a positive probe or inventing a playable URL.
      const needsExtraction = (tr: PreplayTrackInput) =>
        tr.resolverType === 'sports_channel' && !isDirectPlayableFastUrl(tr.sourceUrl, tr.resolverType);
      const handoffOnly = workingList.length > 0 && needsExtraction(workingList[0].tr) &&
        (preferSelectedSignal || workingList.every(e => needsExtraction(e.tr)));
      const safeFastTrack = (entry: typeof workingList[number]) => {
        const src = entry.tr.sourceUrl;
        const vis = getCachedVisualStatus(src)?.status;
        return vis !== 'promo_trap' && vis !== 'slate_waiting' && !isPromoTrapStream(src);
      };
      const fastOrdered = fastMode && !isTvClient && !requireVisualSync
        ? scoredWorking.filter(({entry, penalty}) => penalty < 200 && safeFastTrack(entry) &&
            recentlyPlayable(entry.tr.sourceUrl) &&
            normalizeLangCode(entry.tr.lang || (isChineseIptvStream(entry.tr.sourceUrl) ? 'ZH' : 'ES')) === preferLang &&
            isDirectPlayableFastUrl(entry.tr.sourceUrl, entry.tr.resolverType)
          ).map(({entry}) => entry)
        : [];
      const useReady = fastOrdered.length > 0 && (!preferSelectedSignal || fastOrdered[0].origIdx === 0);
      if (fastMode && !isTvClient && !requireVisualSync && workingList.length > 0 &&
          (handoffOnly ? safeFastTrack(workingList[0]) : useReady)) {
        const pool = handoffOnly ? workingList.slice(0, 1) : fastOrdered;
        const primary = pool[0];
        const primarySrc = String(primary.tr.sourceUrl || '');
        const candidatePrimaryUrl =
          !process.env.VITEST && !primarySrc.startsWith('/api/providers/live/') && isDvbHeadendStream(primarySrc)
            ? getActiveDvbSessionPath(primarySrc, 'hd', false) || primarySrc
            : primarySrc;
        const resolvedUrl = !handoffOnly && isDirectPlayableFastUrl(candidatePrimaryUrl, primary.tr.resolverType)
          ? candidatePrimaryUrl
          : undefined;
        const healthyBackupUrls = pool
          .slice(1, 5)
          .filter((e) => isDirectPlayableFastUrl(String(e.tr.sourceUrl || ''), e.tr.resolverType))
          .map((e) => e.tr.sourceUrl)
          .filter(Boolean);
        const backupUrl = healthyBackupUrls[0] || null;
        const h = channelHealthMonitor.getTrackHealth(primarySrc);
        const detectedLang = normalizeLangCode(primary.tr.lang || (isChineseIptvStream(primarySrc) ? 'ZH' : 'ES'));
        const fastVerification: PrePlaybackVerificationResult = {
          signalVerified: !handoffOnly && recentlyPlayable(primarySrc),
          signalLatencyMs: typeof h?.latencyMs === 'number' ? h.latencyMs : 0,
          langVerified: detectedLang === preferLang,
          requestedLang: preferLang,
          resolvedLang: detectedLang,
          detectedAudioLangs: [detectedLang],
          languageFallbackUsed: detectedLang !== preferLang,
          ...emptyEpgBase,
        };
        return res.json({
          success: true,
          fastMode: true,
          selectedTrackIndex: primary.origIdx,
          resolvedStreamUrl: resolvedUrl,
          backupStreamUrl: backupUrl,
          healthyBackupUrls,
          discardedTrackUrls: workingList
            .filter((entry) => {
              const vis = getCachedVisualStatus(String(entry.tr.sourceUrl || ''));
              return vis?.status === 'promo_trap' || vis?.status === 'slate_waiting';
            })
            .map((e) => e.tr.sourceUrl),
          verification: fastVerification,
        });
      }

      const epgPromise = ensureEpgScheduleReady(650).catch(() => false);

      let belixProbeChain: Promise<unknown> = Promise.resolve();
      let preplayClosed = false;
      res.once('close', () => { preplayClosed = true; });

      const verifyOne = async (entry: { tr: typeof rawTracks[number]; origIdx: number }) => {
        const isBelix = entry.tr.sourceUrl.startsWith('/api/belix/');
        const doVerify = async () => {
          if (preplayClosed) return null;
          return foregroundPreplayLimiter.tryRun(() => verifySignalHealth({
            sourceUrl: entry.tr.sourceUrl,
            resolverType: entry.tr.resolverType || 'tdt_hls',
            belixSessionKey,
            foreground: true,
          }));
        };

        const sigPromise = isBelix
          ? (belixProbeChain = belixProbeChain.then(doVerify, doVerify))
          : doVerify();

        const isDvbOrOfficial = isDvbTdtTrack(entry.tr) || isOfficialTdtTrack(entry.tr);
        const timeoutMs = entry.tr.sourceUrl.startsWith('/api/providers/live/')
          ? 6_200
          : isDvbOrOfficial
            ? 4_500
            : isBelix
              ? 2_800
              : 2_600;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const outcome = await Promise.race([
          sigPromise.catch(() => null),
          new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); }),
        ]).finally(() => { if (timer) clearTimeout(timer); });
        const wrapperTimedOut = outcome === null || outcome.deferred === true;
        const sig: Awaited<ReturnType<typeof verifySignalHealth>> = outcome ?? {
          alive: false,
          reason: 'Comprobación pendiente o tiempo de espera agotado.',
          latencyMs: timeoutMs,
          detectedAudioLangs: [],
        };
        const detected =
          sig.detectedAudioLangs.length > 0
            ? sig.detectedAudioLangs
            : [normalizeLangCode(entry.tr.lang || (isChineseIptvStream(entry.tr.sourceUrl) ? 'ZH' : 'ES'))];
        const langVerified =
          detected.includes(preferLang) || normalizeLangCode(entry.tr.lang || '') === preferLang;
        const resolvedLang = detected.includes(preferLang) ? preferLang : detected[0];

        const trackEpg = expectedProgram
          ? verifyEpgProgramMatch({
              channelId: entry.tr.id || channelId,
              channelName: entry.tr.label || channelName,
              titleHint: entry.tr.label || channelName,
              expectedProgram,
            })
          : emptyEpgBase;

        const verification: PrePlaybackVerificationResult = {
          signalVerified: sig.alive,
          signalReason: sig.reason ? sanitizeSignalErrorReason(sig.reason) : undefined,
          signalLatencyMs: sig.latencyMs,
          langVerified,
          requestedLang: preferLang,
          resolvedLang,
          detectedAudioLangs: detected,
          languageFallbackUsed: !langVerified,
          width: sig.width,
          height: sig.height,
          fps: sig.fps,
          bitrateKbps: sig.bitrateKbps,
          qualityScore: sig.qualityScore,
          macroblockErrors: sig.macroblockErrors,
          mseIncompatible: sig.mseIncompatible,
          videoCodec: sig.videoCodec,
          audioCodec: sig.audioCodec,
          ...trackEpg,
        };
        if (!sig.alive && !wrapperTimedOut) {
          channelHealthMonitor.recordPlaybackFeedback(entry.tr.sourceUrl, {
            startupMs: sig.latencyMs,
            failed: true,
          });
        }
        // A probe is not a successful viewer playback. Do not reinforce
        // ranking with simulated successes or wrapper timeouts.
        return {
          ...entry,
          alive: sig.alive,
          wrapperTimedOut,
          deferred: outcome?.deferred === true,
          resolvedStreamUrl: sig.resolvedStreamUrl,
          verification,
        };
      };

      type EvaluatedEntry = Awaited<ReturnType<typeof verifyOne>>;
      const allEvaluated: EvaluatedEntry[] = [];
      const aliveMatches: EvaluatedEntry[] = [];
      let timedOutWithoutWinner = false;

      const pushEvaluated = (resEntry: EvaluatedEntry) => {
        allEvaluated.push(resEntry);
        if (resEntry.alive) {
          aliveMatches.push(resEntry);
        }
      };

      const isFlagshipAtresmedia =
        channelId === 'tdt-antena3' ||
        channelId === 'tdt-lasexta' ||
        /\b(?:antena\s*3|la\s*sexta|lasexta)\b/i.test(channelName);
      const isLiveSportsEvent =
        Boolean(expectedProgram) ||
        workingList.some((e) => isScraperTrack(e.tr) || isFutbolVivoTrack(e.tr)) ||
        /\b(laliga|dazn|movistar|m\+\s*(?:liga|deportes|campeones|vamos|plus)|espn|dsports|tnt\s*sports|sky\s*sports|bein|eurosport|rbtv|hypermotion|nhl|nba|nfl|mlb|gol\s*play|teledeporte|vamos|sport\s*tv|f1|motogp|ufc|combat)\b/i.test(
          `${channelId} ${channelName}`
        );

      const hasCleanHighDef = (list: EvaluatedEntry[]): boolean =>
        list.some(
          (r) =>
            r.verification.langVerified &&
            !r.verification.mseIncompatible &&
            (r.verification.macroblockErrors || 0) === 0 &&
            ((r.verification.qualityScore ?? 0) >= 720 || (r.verification.height ?? 0) >= 720)
        );

      const hasTrustedHighDef = (list: EvaluatedEntry[]): boolean =>
        list.some(
          (r) =>
            (isOfficialTdtTrack(r.tr) || isWarmProviderTrack(r.tr)) &&
            r.verification.langVerified &&
            !r.verification.mseIncompatible &&
            (r.verification.macroblockErrors || 0) === 0 &&
            ((r.verification.qualityScore ?? 0) >= 720 || (r.verification.height ?? 0) >= 720)
        );

      const isExplicitPreferredTrack = (
        tr: PreplayTrackInput
      ): boolean => preferSelectedSignal && tr === rawTracks[0];

      const isEligibleWinner = (r: EvaluatedEntry): boolean => {
        if (!r.alive || r.verification.mseIncompatible || (r.verification.macroblockErrors || 0) > 0) return false;
        const status = getCachedVisualStatus(r.resolvedStreamUrl || r.tr.sourceUrl) || getCachedVisualStatus(r.tr.sourceUrl);
        return status?.status !== 'promo_trap' && status?.status !== 'slate_waiting' &&
          !isPromoTrapStream(r.resolvedStreamUrl || r.tr.sourceUrl) && !isPromoTrapStream(r.tr.sourceUrl);
      };

      const getProviderClusterKey = (sourceUrl: string): string | null => {
        const m = sourceUrl.match(/^\/api\/providers\/live\/([^/]+)\//i);
        if (!m?.[1]) return null;
        const prov = decodeURIComponent(m[1]).toLowerCase();
        if (prov === 'shark-pro' || prov === 'belix' || prov === 'octopus-tv') {
          return 'xtream-belix-cluster';
        }
        if (prov === 'vod-4k' || prov === 'sult-vo') {
          return 'xtream-vod4k-cluster';
        }
        return `xtream-${prov}`;
      };

      const runWave = async (entries: typeof workingList) => {
        let waveResolved = false;
        let graceTimer: ReturnType<typeof setTimeout> | null = null;
        let pendingExplicitCount = entries.filter((entry) => isExplicitPreferredTrack(entry.tr)).length;
        let pendingTrustedCount = entries.filter(
          (entry) => isOfficialTdtTrack(entry.tr) || isDvbTdtTrack(entry.tr) || isWarmProviderTrack(entry.tr)
        ).length;
        await new Promise<void>((resolveWave) => {
          let pending = entries.length;
          if (pending === 0) {
            resolveWave();
            return;
          }
          const finishWave = () => {
            if (waveResolved) return;
            waveResolved = true;
            if (graceTimer) clearTimeout(graceTimer);
            resolveWave();
          };
          const remainingQueue = [...entries];
          const busyClusters = new Set<string>();
          let inFlight = 0;
          let launchedCount = 0;
          const workerCount = Math.min(5, entries.length);

          const pump = () => {
            if (waveResolved || preplayClosed) {
              finishWave();
              return;
            }
            while (inFlight < workerCount && remainingQueue.length > 0) {
              if (launchedCount >= 5 && aliveMatches.some(isEligibleWinner)) {
                if (!graceTimer && !pendingExplicitCount) graceTimer = setTimeout(finishWave, 150);
                return;
              }
              const nextIdx = remainingQueue.findIndex((item) => {
                const ck = getProviderClusterKey(item.tr.sourceUrl);
                return !ck || !busyClusters.has(ck);
              });
              if (nextIdx === -1) break;
              const [entry] = remainingQueue.splice(nextIdx, 1);
              const clusterKey = getProviderClusterKey(entry.tr.sourceUrl);
              if (clusterKey) busyClusters.add(clusterKey);
              inFlight += 1;
              launchedCount += 1;

              const isExplicitEntry = isExplicitPreferredTrack(entry.tr);
              const isTrustedEntry =
                isOfficialTdtTrack(entry.tr) || isDvbTdtTrack(entry.tr) || isWarmProviderTrack(entry.tr);

              void verifyOne(entry)
                .then((evaluated) => {
                  if (waveResolved || preplayClosed) return;
                  pushEvaluated(evaluated);
                  if (fastMode && !isTvClient && !requireVisualSync && !isFlagshipAtresmedia &&
                      (isExplicitEntry || !preferSelectedSignal) && isEligibleWinner(evaluated) &&
                      evaluated.verification.langVerified && evaluated.verification.signalVerified) {
                    // Collect near-simultaneous backups without waiting for a slow mirror.
                    if (!graceTimer) graceTimer = setTimeout(finishWave, 60);
                    return;
                  }
                  if (isTrustedEntry) {
                    pendingTrustedCount = Math.max(0, pendingTrustedCount - 1);
                  }
                  if (isExplicitEntry) {
                    pendingExplicitCount = Math.max(0, pendingExplicitCount - 1);
                    if (isEligibleWinner(evaluated) && !graceTimer) {
                      graceTimer = setTimeout(finishWave, 200);
                      return;
                    }
                  }
                  if (!preferSelectedSignal && !requireVisualSync && isEligibleWinner(evaluated) &&
                      evaluated.verification.langVerified && !graceTimer) {
                    if (!isFlagshipAtresmedia && !isLiveSportsEvent) {
                      graceTimer = setTimeout(finishWave, 180);
                    } else if (isLiveSportsEvent) {
                      // Allow brief window for a second concurrent cluster to arrive without stalling playback for 6.8s
                      graceTimer = setTimeout(finishWave, 450);
                    }
                  }
                  const enoughAlive = isFlagshipAtresmedia
                    ? aliveMatches.length >= 2 || pendingTrustedCount === 0
                    : true;
                  const trustedWinnerOrNoTrustedPending =
                    hasTrustedHighDef(aliveMatches) || pendingTrustedCount === 0;
                  if (
                    pendingExplicitCount === 0 &&
                    !graceTimer &&
                    enoughAlive &&
                    trustedWinnerOrNoTrustedPending &&
                    ((evaluated.alive && hasCleanHighDef([evaluated])) || hasCleanHighDef(aliveMatches))
                  ) {
                    graceTimer = setTimeout(finishWave, 140);
                  }
                })
                .catch(() => { /* unexpected probe failure is isolated */ })
                .finally(() => {
                  if (clusterKey) busyClusters.delete(clusterKey);
                  inFlight -= 1;
                  pending -= 1;
                  if (pending <= 0) {
                    finishWave();
                  } else {
                    pump();
                  }
                });
            }
          };

          pump();
        });
      };

      // Refill each free slot immediately instead of waiting for the slowest provider.
      const runBatchedPreplay = () => runWave(workingList.slice(0, 10));

      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          timedOutWithoutWinner = aliveMatches.length === 0;
          preplayClosed = true;
          resolve();
        }, workingList.some(e => e.tr.sourceUrl.startsWith('/api/providers/live/'))
          ? 6_800
          : workingList.some(e => {
              if (e.tr.sourceUrl.startsWith('/api/dvb-live/') || isDvbHeadendStream(e.tr.sourceUrl)) return true;
              try {
                return e.tr.sourceUrl.startsWith('/api/hls-proxy') && isDvbHeadendStream(decodeURIComponent(e.tr.sourceUrl));
              } catch {
                return false;
              }
            })
            ? 6_200
            : 4_800);
        void runBatchedPreplay()
          .then(() => {
            clearTimeout(timer);
            resolve();
          })
          .catch(() => {
            clearTimeout(timer);
            timedOutWithoutWinner = aliveMatches.length === 0;
            resolve();
          });
      });

      preplayClosed = true;
      if (res.destroyed || res.writableEnded) return;

      // Move heavy FFmpeg visual motion verification to non-blocking background by default so Play never stalls.
      // Cached visual results are still respected immediately during ranking below.
      if (
        !process.env.VITEST &&
        (isFlagshipAtresmedia || isLiveSportsEvent) &&
        aliveMatches.length > 0
      ) {
        const preVisPool = rankVerifiedSignals(
          aliveMatches.map((m) => ({
            ...m,
            langVerified: m.verification.langVerified,
            signalLatencyMs: m.verification.signalLatencyMs,
            qualityScore: m.verification.qualityScore,
            height: m.verification.height,
            macroblockErrors: m.verification.macroblockErrors,
            mseIncompatible: m.verification.mseIncompatible,
            videoCodec: m.verification.videoCodec,
            audioCodec: m.verification.audioCodec,
            epgVerified: m.verification.epgVerified,
            epgMatched: m.verification.epgMatched,
            isWarmServer: isWarmProviderTrack(m.tr),
            isOfficialTdt: isOfficialTdtTrack(m.tr),
            isScraperFallback: isScraperTrack(m.tr),
          })),
          { tvMode: isTvClient }
        );
        const preVisTargets = preVisPool.slice(0, isTvClient ? 3 : 4);
        const inspectMotion = (cand: (typeof preVisPool)[number]) =>
          probeVisualStreamHealth({
            sourceUrl: cand.tr.sourceUrl,
            resolvedStreamUrl: cand.resolvedStreamUrl || cand.tr.sourceUrl,
            resolverType: cand.tr.resolverType,
          }).catch(() => null);

        if (requireVisualSync) {
          const firstRoundBudgetMs = Math.max(
            2_200,
            Math.min(4_000, 7_500 - (Date.now() - routeStartedAt))
          );
          await collectVisualRound(preVisTargets.map(inspectMotion), firstRoundBudgetMs);
        } else {
          // Non-blocking background refresh of visual status cache
          // Do not open a second media session on single-slot IPTV accounts.
          const background = preVisTargets.filter(c => ![c.tr.sourceUrl, c.resolvedStreamUrl]
            .some(url => url?.startsWith('/api/providers/live/')));
          if (background.length && !isServerUnderMediaLoad()) void collectVisualRound(background.slice(0, 3).map(inspectMotion), 4_500).catch(() => {});
        }
      }

      await Promise.race([epgPromise, new Promise<void>((r) => setTimeout(r, 150))]);
      const finalEpgRes = verifyEpgProgramMatch({
        channelId,
        channelName,
        titleHint: channelName,
        expectedProgram,
      });

      if (aliveMatches.length === 0 && allEvaluated.length > 0 &&
          allEvaluated.every((entry) => entry.wrapperTimedOut)) {
        return res.status(503).json({
          success: false,
          code: 'verification_pending',
          discardedTrackUrls: [],
          error: 'No se ha podido confirmar una señal todavía.',
          verification: null,
        });
      }

      if (timedOutWithoutWinner && aliveMatches.length === 0) {
        if (allEvaluated.some((entry) => entry.deferred)) return res.status(503).json({success:false,code:'verification_pending',discardedTrackUrls:allEvaluated.filter(entry=>!entry.alive&&!entry.wrapperTimedOut).map(entry=>entry.tr.sourceUrl),error:'No se ha podido confirmar una señal todavía.',verification:null});
        const allTimedOut = allEvaluated.length === 0 || allEvaluated.every((r) => r.wrapperTimedOut);
        return res.status(allTimedOut ? 504 : 404).json({
          success: false,
          discardedTrackUrls: allEvaluated
            .filter((r) => !r.alive && !r.wrapperTimedOut)
            .map((r) => r.tr.sourceUrl),
          error: allTimedOut
            ? 'Tiempo de espera agotado al verificar la señal en origen.'
            : sanitizeSignalErrorReason(
                allEvaluated[0]?.verification.signalReason ||
                  'Ninguna señal superó la comprobación previa.'
              ),
          verification: null,
        });
      }

      const discardedSet = new Set<string>(
        allEvaluated.filter((r) => !r.alive && !r.wrapperTimedOut).map((r) => r.tr.sourceUrl)
      );

      const rankedAlive = rankVerifiedSignals(
        aliveMatches.map((m) => {
          const cachedVis =
            getCachedVisualStatus(m.resolvedStreamUrl || m.tr.sourceUrl) ||
            getCachedVisualStatus(m.tr.sourceUrl);
          const isPromoTrap =
            cachedVis?.status === 'promo_trap' ||
            isPromoTrapStream(m.resolvedStreamUrl || m.tr.sourceUrl) ||
            isPromoTrapStream(m.tr.sourceUrl);
          return {
            ...m,
            langVerified: m.verification.langVerified,
            signalLatencyMs: m.verification.signalLatencyMs,
            qualityScore: m.verification.qualityScore,
            height: m.verification.height,
            macroblockErrors: m.verification.macroblockErrors,
            mseIncompatible: m.verification.mseIncompatible,
            videoCodec: m.verification.videoCodec,
            audioCodec: m.verification.audioCodec,
            epgVerified: m.verification.epgVerified,
            epgMatched: m.verification.epgMatched,
            visualStatus: isPromoTrap ? 'promo_trap' : cachedVis?.status,
            isWarmServer: isWarmProviderTrack(m.tr),
            isOfficialTdt: isOfficialTdtTrack(m.tr),
            isScraperFallback: isScraperTrack(m.tr),
          };
        }),
        { tvMode: isTvClient }
      );

      const slateRejected = rankedAlive.filter(
        (m) => m.visualStatus === 'slate_waiting' || m.visualStatus === 'promo_trap'
      );
      for (const slateTrack of slateRejected) {
        discardedSet.add(slateTrack.tr.sourceUrl);
      }
      const discardedTrackUrls = Array.from(discardedSet);
      const playableAlive = rankedAlive.filter(
        (m) => m.visualStatus !== 'slate_waiting' && m.visualStatus !== 'promo_trap'
      );

      const explicitIdx = playableAlive.findIndex(
        (m) => !m.verification.mseIncompatible && isExplicitPreferredTrack(m.tr)
      );
      if (explicitIdx > 0) {
        const [preferredMatch] = playableAlive.splice(explicitIdx, 1);
        playableAlive.unshift(preferredMatch);
      } else if (preferSelectedSignal) {
        // Respect explicitly chosen / shared signal unless it is broken, MSE-incompatible, or a waiting slate
        const chosenIdx = playableAlive.findIndex(
          (m) =>
            m.origIdx === 0 &&
            !m.verification.mseIncompatible &&
            (m.verification.macroblockErrors || 0) === 0
        );
        if (chosenIdx > 0) {
          const [chosenMatch] = playableAlive.splice(chosenIdx, 1);
          playableAlive.unshift(chosenMatch);
        }
      }

      const primaryMatch = playableAlive[0];
      if (primaryMatch) {
        const primaryEpgRes =
          expectedProgram && primaryMatch.tr.label
            ? verifyEpgProgramMatch({
                channelId: primaryMatch.tr.id || channelId,
                channelName: primaryMatch.tr.label || channelName,
                titleHint: primaryMatch.tr.label || channelName,
                expectedProgram,
              })
            : finalEpgRes;
        primaryMatch.verification = {
          ...primaryMatch.verification,
          ...primaryEpgRes,
        };
        const adaptTvPlayableUrl = (
          rawPlayUrl: string,
          verMeta?: PrePlaybackVerificationResult
        ): string => {
          if (!rawPlayUrl || !isTvClient) return rawPlayUrl;
          if (rawPlayUrl.startsWith('/api/providers/live/')) {
            const codec = String(verMeta?.audioCodec || '').toLowerCase();
            const needsForceTranscode =
              Boolean(verMeta?.mseIncompatible) ||
              (Boolean(codec) && !['aac', 'mp3', 'mp4a'].includes(codec));
            let next = rawPlayUrl;
            if (needsForceTranscode) {
              if (!/[?&]aac=1\b/i.test(next)) {
                next += `${next.includes('?') ? '&' : '?'}aac=1`;
              }
              if (!/[?&]transcode=1\b/i.test(next)) {
                next += '&transcode=1';
              }
            }
            return next;
          }
          if (rawPlayUrl.startsWith('/api/hls-proxy') && !/[?&]aac=1\b/i.test(rawPlayUrl)) {
            const codec = String(verMeta?.audioCodec || '').toLowerCase();
            const isVerifiedCleanAudio =
              Boolean(codec) &&
              ['aac', 'mp3', 'mp4a'].includes(codec) &&
              !verMeta?.mseIncompatible;
            if (isCleanAacPublicCdnUrl(rawPlayUrl) || isVerifiedCleanAudio) {
              return rawPlayUrl;
            }
            return `${rawPlayUrl}${rawPlayUrl.includes('?') ? '&' : '?'}aac=1`;
          }
          return rawPlayUrl;
        };

        const rawBackupMatch =
          playableAlive[1]?.resolvedStreamUrl ||
          playableAlive[1]?.tr.sourceUrl ||
          null;
        const backupMatch = rawBackupMatch
          ? adaptTvPlayableUrl(rawBackupMatch, playableAlive[1]?.verification)
          : null;
        const healthyBackupUrls = playableAlive
          .slice(1, 6)
          .map((m) => adaptTvPlayableUrl(m.resolvedStreamUrl || m.tr.sourceUrl, m.verification))
          .filter(Boolean);

        let resolvedStreamUrl = adaptTvPlayableUrl(
          primaryMatch.resolvedStreamUrl || primaryMatch.tr.sourceUrl,
          primaryMatch.verification
        );
        if (!process.env.VITEST && !resolvedStreamUrl.startsWith('/api/providers/live/')) {
          let innerUrl = resolvedStreamUrl;
          if (resolvedStreamUrl.startsWith('/api/hls-proxy')) {
            try {
              const parsed = new URL(resolvedStreamUrl, 'http://localhost');
              innerUrl = parsed.searchParams.get('url') || resolvedStreamUrl;
            } catch {
              // keep resolvedStreamUrl
            }
          }
          if (isDvbHeadendStream(innerUrl)) {
            const warmedDvbPath = getActiveDvbSessionPath(innerUrl, 'hd', false);
            if (warmedDvbPath) {
              resolvedStreamUrl = warmedDvbPath;
            }
          }
        }

        return res.json({
          success: true,
          selectedTrackIndex: primaryMatch.origIdx,
          resolvedStreamUrl,
          backupStreamUrl: backupMatch,
          healthyBackupUrls,
          discardedTrackUrls,
          verification: primaryMatch.verification,
        });
      }

      if (slateRejected.length > 0) {
        const onlyPromoTraps = slateRejected.every((t) => t.visualStatus === 'promo_trap');
        return res.status(404).json({
          success: false,
          code: onlyPromoTraps ? 'promo_trap' : 'slate_waiting',
          discardedTrackUrls,
          error: onlyPromoTraps
            ? 'Todas las fuentes disponibles emitían un bucle promocional (1001) sin emisión en directo.'
            : 'Todas las fuentes están en cartel de espera («La transmisión comenzará pronto») sin emisión en directo activa.',
          verification: slateRejected[0]?.verification || null,
        });
      }

      if (allEvaluated.some((entry) => entry.wrapperTimedOut)) {
        return res.status(503).json({
          success: false,
          code: 'verification_pending',
          discardedTrackUrls,
          error: 'No se ha podido confirmar una señal todavía.',
          verification: null,
        });
      }
      const firstSignalFail = allEvaluated[0]?.verification || null;
      return res.status(404).json({
        success: false,
        discardedTrackUrls,
        error: sanitizeSignalErrorReason(
          firstSignalFail?.signalReason || 'Ninguna señal superó la comprobación previa.'
        ),
        verification: firstSignalFail,
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Error al verificar la señal y la guía TV.' });
    }
  });

  app.post('/api/verify/visual-health', async (req: Request, res: Response) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const activeUrl = typeof body.activeUrl === 'string' ? body.activeUrl.trim() : '';
      const force = Boolean(body.force);
      const rawTracks = Array.isArray(body.tracks) ? body.tracks : [];

      interface VisualTrackReq {
        sourceUrl: string;
        resolvedStreamUrl?: string;
        resolverType?: string;
        index: number;
      }

      const parsedTracks: VisualTrackReq[] = rawTracks
        .map((t: unknown, index: number) => {
          if (!t || typeof t !== 'object') return null;
          const obj = t as Record<string, unknown>;
          const sourceUrl = typeof obj.sourceUrl === 'string' ? obj.sourceUrl.trim() : '';
          const resolvedStreamUrl =
            typeof obj.resolvedStreamUrl === 'string' ? obj.resolvedStreamUrl.trim() : undefined;
          const resolverType =
            typeof obj.resolverType === 'string' ? obj.resolverType.trim() : undefined;
          if (!sourceUrl && !resolvedStreamUrl) return null;
          return { sourceUrl: sourceUrl || resolvedStreamUrl!, resolvedStreamUrl, resolverType, index };
        })
        .filter((x: VisualTrackReq | null): x is VisualTrackReq => Boolean(x));

      if (parsedTracks.length === 0 && activeUrl) {
        parsedTracks.push({ sourceUrl: activeUrl, resolvedStreamUrl: activeUrl, index: 0 });
      }

      if (parsedTracks.length === 0) {
        return res.status(400).json({ success: false, error: 'Missing tracks to inspect' });
      }

      // Always probe active track first + prioritize warm provider servers as alternatives
      const activeTrack =
        parsedTracks.find((t) => t.sourceUrl === activeUrl || t.resolvedStreamUrl === activeUrl) ||
        parsedTracks[0];
      const results: Record<string, VisualVerifyResult> = {};

      const activeRes = await probeVisualStreamHealth({
        sourceUrl: activeTrack.sourceUrl,
        resolvedStreamUrl: activeTrack.resolvedStreamUrl,
        resolverType: activeTrack.resolverType,
        force,
      });
      results[activeTrack.sourceUrl] = activeRes;
      if (activeTrack.resolvedStreamUrl && activeTrack.resolvedStreamUrl !== activeTrack.sourceUrl) {
        results[activeTrack.resolvedStreamUrl] = activeRes;
      }

      let recommendedSwitchUrl: string | null = null;
      let recommendedSwitchIndex: number | null = null;
      let fallbackOtherBroadcast: { url: string; index: number } | null = null;
      let fallbackCleanUnknown: { url: string; index: number } | null = null;
      const needsAlternativeSwitch =
        activeRes.status === 'slate_waiting' || activeRes.status === 'promo_trap';

      // Probe warm provider servers concurrently before scraper URLs when searching for a non-slate / non-promo live feed
      const altCandidates = parsedTracks
        .filter((t) => {
          if (t.index === activeTrack.index) return false;
          const tUrl = t.resolvedStreamUrl || t.sourceUrl;
          return !isPromoTrapStream(tUrl) && !isPromoTrapStream(t.sourceUrl);
        })
        .sort((a, b) => {
          const aWarm = /^\/api\/(?:providers\/live|iptv\/live|futbolvivo\/live)\//i.test(a.sourceUrl) ? 0 : 1;
          const bWarm = /^\/api\/(?:providers\/live|iptv\/live|futbolvivo\/live)\//i.test(b.sourceUrl) ? 0 : 1;
          return aWarm - bWarm || a.index - b.index;
        })
        .slice(0, needsAlternativeSwitch ? 4 : 2);

      const altResults = await Promise.all(
        altCandidates.map(async (alt) => {
          const cached = !force
            ? getCachedVisualStatus(alt.resolvedStreamUrl || alt.sourceUrl) ||
              getCachedVisualStatus(alt.sourceUrl)
            : null;
          const altRes =
            cached ||
            (needsAlternativeSwitch
              ? await probeVisualStreamHealth({
                  sourceUrl: alt.sourceUrl,
                  resolvedStreamUrl: alt.resolvedStreamUrl,
                  resolverType: alt.resolverType,
                  force,
                }).catch(() => null)
              : null);
          return { alt, altRes };
        })
      );

      for (const { alt, altRes } of altResults) {
        if (altRes) {
          results[alt.sourceUrl] = altRes;
          if (alt.resolvedStreamUrl && alt.resolvedStreamUrl !== alt.sourceUrl) {
            results[alt.resolvedStreamUrl] = altRes;
          }
        }
        if (!needsAlternativeSwitch) continue;
        if (altRes?.status === 'live_match' && recommendedSwitchIndex === null) {
          recommendedSwitchUrl = alt.resolvedStreamUrl || alt.sourceUrl;
          recommendedSwitchIndex = alt.index;
        } else if (altRes?.status === 'live_broadcast_other' && !fallbackOtherBroadcast) {
          fallbackOtherBroadcast = {
            url: alt.resolvedStreamUrl || alt.sourceUrl,
            index: alt.index,
          };
        } else if (
          activeRes.status === 'promo_trap' &&
          !fallbackCleanUnknown &&
          altRes?.status !== 'slate_waiting' &&
          altRes?.status !== 'promo_trap'
        ) {
          fallbackCleanUnknown = {
            url: alt.resolvedStreamUrl || alt.sourceUrl,
            index: alt.index,
          };
        }
      }

      if (needsAlternativeSwitch && recommendedSwitchIndex === null) {
        if (fallbackOtherBroadcast) {
          recommendedSwitchUrl = fallbackOtherBroadcast.url;
          recommendedSwitchIndex = fallbackOtherBroadcast.index;
        } else if (activeRes.status === 'promo_trap' && fallbackCleanUnknown) {
          recommendedSwitchUrl = fallbackCleanUnknown.url;
          recommendedSwitchIndex = fallbackCleanUnknown.index;
        }
      }

      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        success: true,
        activeStatus: activeRes.status,
        results,
        recommendedSwitchUrl,
        recommendedSwitchIndex,
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Visual health verification failed' });
    }
  });
}
