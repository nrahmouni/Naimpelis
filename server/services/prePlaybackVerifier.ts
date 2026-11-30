import type { Express, Request, Response } from 'express';
import {
  curlGetText,
  getPreferredUpstreamUa,
  isChineseIptvStream,
  isDvbHeadendStream,
  maybeSignEasyBroadcastUrl,
  resolveKnownUpstreamReferer,
} from '../extractors/httpHelpers.ts';
import {
  EPG_CHANNEL_MAPPING,
  EPG_CHANNEL_STREAM_INFO,
  findEpgVerifiedBroadcastersForFixture,
  formatMadridHHMM,
  getCachedEpgStore,
} from './epgService.ts';
import { ensureEpgScheduleReady } from './tvScheduleVerifier.ts';
import { SPANISH_TDT_CHANNELS } from '../data/tdtChannels.ts';
import { CATALA_LIVE_CHANNELS } from '../data/catalaRegistry.ts';
import { isAnyBelixConnected } from './belix/belixXtreamClient.ts';
import { isDvbUpstreamCoolingDown } from '../routes/proxies/dvbTranscoder.ts';

export interface PrePlaybackVerificationResult {
  signalVerified: boolean;
  signalReason?: string;
  signalLatencyMs: number;
  langVerified: boolean;
  requestedLang: string;
  resolvedLang: string;
  detectedAudioLangs: string[];
  languageFallbackUsed: boolean;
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
      SPANISH_TDT_CHANNELS.find((c) => c.id === rawId) ||
      CATALA_LIVE_CHANNELS.find((c) => c.id === rawId);
    return {
      epgChannelId: rawId,
      channelName: def?.name || EPG_CHANNEL_STREAM_INFO[rawId]?.label || opts.channelName || rawId,
    };
  }

  const hay = normStr(`${opts.channelName || ''} ${opts.titleHint || ''}`);
  if (!hay) return { epgChannelId: null, channelName: opts.channelName || null };

  const allDefs = [...SPANISH_TDT_CHANNELS, ...CATALA_LIVE_CHANNELS];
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
    [/\bm\s*laliga\b|\bmovistar\s*laliga\b/, 'mplus-laliga', 'M+ LaLiga'],
    [/\bdazn\s*laliga\b/, 'dazn-laliga', 'DAZN LaLiga'],
    [/\bcampeones\b|\bchampions\b/, 'mplus-champions', 'M+ Liga de Campeones'],
    [/\bdazn\s*f1\b/, 'dazn-f1', 'DAZN F1'],
    [/\bdazn\s*1\b/, 'dazn-1', 'DAZN 1'],
    [/\bdazn\s*2\b/, 'dazn-2', 'DAZN 2'],
    [/\bteledeporte\b|\btdp\b/, 'tdt-teledeporte', 'Teledeporte'],
    [/\besport3\b|\besport\s*3\b/, 'cat-esport3-live', 'Esport3'],
    [/\btv3\b|\b3cat\b/, 'tdt-3cat', 'TV3 (3Cat)'],
    [/\bmovistar\s*vamos\b|\bvamos\b/, 'mplus-vamos', 'M+ Vamos'],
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
}): Promise<{
  alive: boolean;
  reason?: string;
  latencyMs: number;
  detectedAudioLangs: string[];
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
    return {
      alive: connected,
      reason: connected ? undefined : 'Belix TV no conectado en esta sesión',
      latencyMs: Date.now() - t0,
      detectedAudioLangs: ['ES'],
    };
  }

  // Unwrap /api/hls-proxy?url=... so we actually verify the real upstream stream before emitting
  let targetUrl = raw;
  let explicitRef = '';
  if (raw.startsWith('/api/hls-proxy')) {
    try {
      const parsed = new URL(raw, 'http://localhost');
      const inner = parsed.searchParams.get('url') || '';
      explicitRef = parsed.searchParams.get('referer') || '';
      if (inner) targetUrl = inner;
    } catch {
      // keep raw
    }
  } else if (/^\/api\/(?:providers|iptv|dvb-live|vod-manifest)\//i.test(raw)) {
    // Internal server-managed manifest/proxy route (already verified at catalog load or dynamic)
    return { alive: true, latencyMs: Date.now() - t0, detectedAudioLangs: [] };
  }

  if (resolver === 'sports_channel' && !/\.m3u8(\?|$)/i.test(targetUrl)) {
    // External sports HTML extractor — quick reachability check if HTTP
    try {
      const r = await fetch(targetUrl, {
        method: 'HEAD',
        headers: { 'User-Agent': getPreferredUpstreamUa(targetUrl) },
        signal: AbortSignal.timeout(2200),
      });
      return {
        alive: r.status < 500 && r.status !== 404,
        reason: r.status === 404 ? 'Emisión no encontrada (404)' : undefined,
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

    if (/\.mp4(\?|$)/i.test(cleanUrl) || resolver === 'direct_mp4') {
      const headRes = await fetch(cleanUrl, {
        method: 'HEAD',
        headers,
        signal: AbortSignal.timeout(2400),
      });
      const ct = String(headRes.headers.get('content-type') || '').toLowerCase();
      const alive = headRes.ok && !ct.includes('text/html');
      return {
        alive,
        reason: alive ? undefined : `HTTP ${headRes.status} sin flujo de vídeo válido`,
        latencyMs: Date.now() - t0,
        detectedAudioLangs: [],
      };
    }

    let manifestText = '';
    let explicitDead = false;
    try {
      const res = await fetch(cleanUrl, { headers, signal: AbortSignal.timeout(2400) });
      if (res.status === 401 || res.status === 403 || res.status === 404 || res.status === 410) {
        explicitDead = true;
      } else if (res.ok) {
        manifestText = await res.text();
      }
    } catch {
      // fallback to curl
    }

    if (!manifestText && !explicitDead) {
      const fb = await curlGetText(cleanUrl, headers, 3, isChineseIptvStream(cleanUrl)).catch(() => ({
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

    return {
      alive: true,
      latencyMs: Date.now() - t0,
      detectedAudioLangs: parseHlsAudioLanguages(manifestText),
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
    const epgHay = normStr(`${activeEv.title} ${activeEv.subtitle || ''} ${activeEv.description || ''}`);
    const t1 = normStr(vsParts[0]).split(' ').find((w) => w.length >= 3) || normStr(vsParts[0]);
    const t2 = normStr(vsParts[1]).split(' ').find((w) => w.length >= 3) || normStr(vsParts[1]);
    const isNonLiveReplay = /\b(resumen|highlights|classic|retro|repeat|diferido)\b/i.test(
      activeEv.title
    );

    if (epgHay.includes(t1) && epgHay.includes(t2) && !isNonLiveReplay) {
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
  app.post('/api/verify/preplay', async (req: Request, res: Response) => {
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

      const tracks: Array<{
        id?: string;
        label?: string;
        lang?: string;
        sourceUrl: string;
        resolverType?: string;
      }> = Array.isArray(body.tracks)
        ? body.tracks.filter((t: any) => t && typeof t.sourceUrl === 'string' && t.sourceUrl.trim())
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

      if (tracks.length === 0) {
        return res.status(400).json({ success: false, error: 'Faltan pistas de emisión para verificar.' });
      }

      await ensureEpgScheduleReady(1800);
      const epgRes = verifyEpgProgramMatch({
        channelId,
        channelName,
        titleHint: channelName,
        expectedProgram,
      });

      let firstSignalFail: PrePlaybackVerificationResult | null = null;
      for (let i = 0; i < Math.min(tracks.length, 6); i++) {
        const tr = tracks[i];
        const sig = await verifySignalHealth({
          sourceUrl: tr.sourceUrl,
          resolverType: tr.resolverType || 'tdt_hls',
          belixSessionKey,
        });
        const detected =
          sig.detectedAudioLangs.length > 0
            ? sig.detectedAudioLangs
            : [normalizeLangCode(tr.lang || (isChineseIptvStream(tr.sourceUrl) ? 'ZH' : 'ES'))];
        const langVerified = detected.includes(preferLang) || normalizeLangCode(tr.lang || '') === preferLang;
        const resolvedLang = detected.includes(preferLang) ? preferLang : detected[0];

        const verification: PrePlaybackVerificationResult = {
          signalVerified: sig.alive,
          signalReason: sig.reason,
          signalLatencyMs: sig.latencyMs,
          langVerified,
          requestedLang: preferLang,
          resolvedLang,
          detectedAudioLangs: detected,
          languageFallbackUsed: !langVerified,
          ...epgRes,
        };

        if (sig.alive) {
          return res.json({
            success: true,
            selectedTrackIndex: i,
            verification,
          });
        }
        if (!firstSignalFail) firstSignalFail = verification;
      }

      return res.status(404).json({
        success: false,
        error: firstSignalFail?.signalReason || 'Ninguna señal superó la comprobación previa.',
        verification: firstSignalFail,
      });
    } catch {
      return res.status(500).json({ success: false, error: 'Error al verificar la señal y la guía TV.' });
    }
  });
}
