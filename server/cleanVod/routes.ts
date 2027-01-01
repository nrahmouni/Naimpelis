import { Readable } from 'node:stream';
import type express from 'express';
import { z } from 'zod';
import { ENV } from '../config/env.ts';
import { fetchTmdbJson } from '../services/tmdbService.ts';
import { fetchTvSeriesDetailsPayload } from '../routes/catalog/tvDetailsHandler.ts';
import { extractBingetrixEnglishTracks } from '../extractors/bingetrixHelpers/englishStreamExtractors.ts';
import { logger } from '../utils/logger.ts';
import { convertSrtToWebVtt, rewriteHlsManifest } from './manifestRewriter.ts';
import { cleanVodSessionStore, type CleanVodResourceKind } from './sessionStore.ts';
import {
  acquireCleanHostSlot,
  cleanSegmentCache,
  fetchCleanUpstream,
  markCleanVodHostNeedsStealth,
} from './upstreamFetch.ts';
import {
  assertSafeCleanVodUrl,
  extractHostnameLabel,
  inferMediaContentType,
  isRangeUnsafeHost,
  isStrictSocketHost,
  isValidHttpUrl,
  sanitizeHeaderValue,
  unwrapLegacyProxyUrl,
} from './urlSafety.ts';
import { BoundedPrewarmController } from '../services/turboDirectEngine.ts';
import {
  detectClientDeviceClass,
  detectStreamKind,
} from '../services/turboTransportRouter.ts';
import {
  getRecommendedVodLookahead,
  getVodHostHealthSnapshot,
  isVodHostThrottled,
  recordVodHostThroughput,
} from '../services/vodHostCircuitBreaker.ts';
import { getSpainGatewayPublicConfig } from '../services/spainVpnGatewayService.ts';
import { getStreamStageTelemetrySnapshot } from '../services/hostTrafficController.ts';
import {
  fetchRangeAcceleratedBuffer,
  isHostMarkedRangeUnsupported,
} from '../routes/proxies/rangeAcceleratedFetch.ts';
import { resolveDomainHeaderProfile } from '../routes/proxies/domainHeaderProfiles.ts';

interface LegacyTrackPayload {
  id?: string;
  label?: string;
  lang?: string;
  quality?: string;
  sourceUrl?: string;
  referer?: string;
  resolverType?: string;
  resolvedStreamUrl?: string;
}

interface LegacyExtractResponse {
  success?: boolean;
  mode?: string;
  streamUrl?: string;
  rawStreamUrl?: string;
  referer?: string;
  title?: string;
  poster?: string;
  backdrop?: string;
  tracks?: LegacyTrackPayload[];
  subtitles?: Array<{ id?: string; label?: string; lang?: string; url?: string }>;
  error?: string;
}

export interface CleanVodTrackDto {
  id: string;
  label: string;
  lang: string;
  quality?: string;
  host: string;
  kind: 'hls' | 'mp4';
  proxyUrl: string;
  directProxyUrl?: string;
  isPrimary: boolean;
}

export interface CleanVodSubtitleDto {
  id: string;
  label: string;
  lang: string;
  proxyUrl: string;
}

const sessionRequestSchema = z.object({
  directUrl: z.string().trim().max(4096).optional(),
  referer: z.string().trim().max(1024).optional(),
  origin: z.string().trim().max(1024).optional(),
  userAgent: z.string().trim().max(512).optional(),
  cookie: z.string().trim().max(2048).optional(),
  mediaType: z.enum(['movie', 'tv']).optional(),
  tmdbId: z.string().trim().regex(/^\d{1,12}$/).optional(),
  title: z.string().trim().max(300).optional(),
  origTitle: z.string().trim().max(300).optional(),
  year: z.string().trim().regex(/^(?:19|20)\d{2}$/).optional(),
  season: z.number().int().min(1).max(100).optional(),
  episode: z.number().int().min(1).max(2000).optional(),
  preferLang: z.enum(['ES', 'LAT', 'VOSE', 'EN']).optional(),
  excludeUrls: z.array(z.string().trim().max(4096)).max(12).optional(),
  excludeHosts: z.array(z.string().trim().max(255)).max(12).optional(),
  excludeSessionId: z.string().trim().max(64).optional(),
  force: z.boolean().optional(),
});

interface InFlightSegmentEntry {
  promise: Promise<{ data: Buffer; contentType: string }>;
  isPrefetch: boolean;
  controller?: AbortController;
}

const inFlightSegments = new Map<string, InFlightSegmentEntry>();

// Pause background lookahead on hosts that return 206 unexpectedly or serve slow segments (>4.5s).
const HOST_LOOKAHEAD_PAUSE_MS = 5 * 60 * 1000;
const SLOW_SEGMENT_THRESHOLD_MS = 4_500;
const PREFETCH_COALESCE_WAIT_MS = 4_500;
const pausedLookaheadHosts = new Map<string, number>();

function getNormalizedHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return 'unknown';
  }
}

function pauseHostLookahead(rawUrl: string): void {
  const host = getNormalizedHost(rawUrl);
  if (host === 'unknown') return;
  pausedLookaheadHosts.set(host, Date.now() + HOST_LOOKAHEAD_PAUSE_MS);
  if (pausedLookaheadHosts.size > 200) {
    const now = Date.now();
    for (const [k, until] of pausedLookaheadHosts.entries()) {
      if (until <= now) pausedLookaheadHosts.delete(k);
    }
  }
}

export function isHostLookaheadAllowed(rawUrl: string): boolean {
  if (isStrictSocketHost(rawUrl)) return false;
  const host = getNormalizedHost(rawUrl);
  const until = pausedLookaheadHosts.get(host);
  if (!until) return true;
  if (until <= Date.now()) {
    pausedLookaheadHosts.delete(host);
    return true;
  }
  return false;
}

interface ActivePrefetchHandle {
  url: string;
  controller: AbortController;
}

// Track active lookahead prefetches per session so seeking aborts obsolete downloads immediately.
const sessionPrefetches = new Map<string, Map<string, ActivePrefetchHandle>>();

function getSessionPrefetchMap(sid: string): Map<string, ActivePrefetchHandle> {
  let map = sessionPrefetches.get(sid);
  if (!map) {
    map = new Map();
    sessionPrefetches.set(sid, map);
  }
  return map;
}

function abortSessionPrefetches(sid: string, keepUrl?: string, desiredUrls?: Set<string>): void {
  const existingMap = sessionPrefetches.get(sid);
  if (!existingMap) return;
  for (const [url, handle] of existingMap.entries()) {
    if (url === keepUrl) continue;
    if (desiredUrls && desiredUrls.has(url)) continue;
    handle.controller.abort(new Error('Superseded by new seek/playback position'));
    existingMap.delete(url);
  }
  if (existingMap.size === 0) sessionPrefetches.delete(sid);
}

const cleanPrewarmController = new BoundedPrewarmController(4);

function runSegmentPrefetch(sid: string, token: string): void {
  const entry = cleanVodSessionStore.resolveResource(sid, token, 'seg');
  if (!entry || !isHostLookaheadAllowed(entry.url)) return;
  const cacheKey = entry.url;
  if (cleanSegmentCache.get(cacheKey) || inFlightSegments.has(cacheKey)) return;

  const prefetchMap = getSessionPrefetchMap(sid);
  if (prefetchMap.has(cacheKey)) return;

  const controller = new AbortController();
  prefetchMap.set(cacheKey, { url: cacheKey, controller });

  const startedAt = Date.now();
  let resolveTask!: (val: { data: Buffer; contentType: string }) => void;
  let rejectTask!: (err: unknown) => void;
  const task = new Promise<{ data: Buffer; contentType: string }>((resolve, reject) => {
    resolveTask = resolve;
    rejectTask = reject;
  });
  task.catch(() => {});
  inFlightSegments.set(cacheKey, { promise: task, isPrefetch: true, controller });

  const scheduled = cleanPrewarmController.schedule(async () => {
    let release: (() => void) | null = null;
    try {
      release = await acquireCleanHostSlot(entry.url, controller.signal, 'prefetch');
      const { response, finalUrl, transport } = await fetchCleanUpstream({
        url: entry.url,
        headerHint: entry.headers,
        isManifest: false,
        signal: controller.signal,
        timeoutMs: 18_000,
      });
      if (!response.ok || !response.body || response.status === 206) {
        if (response.status === 206) {
          pauseHostLookahead(entry.url);
        }
        await response.body?.cancel().catch(() => {});
        throw new Error(`Prefetch skipped (HTTP ${response.status})`);
      }
      const rawContentLen = Number(response.headers.get('content-length') || '0');
      const hasValidLen = Number.isFinite(rawContentLen) && rawContentLen > 0;
      if (hasValidLen && rawContentLen > 8 * 1024 * 1024) {
        await response.body.cancel().catch(() => {});
        throw new Error('Prefetch segment exceeds cache cap');
      }
      const contentType = inferMediaContentType(finalUrl, response.headers.get('content-type'));
      const reader = response.body.getReader();
      const chunks: Buffer[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (controller.signal.aborted) {
          await reader.cancel().catch(() => {});
          throw new Error('Prefetch aborted');
        }
        total += value.byteLength;
        if (total > 8 * 1024 * 1024) {
          await reader.cancel().catch(() => {});
          throw new Error('Prefetch segment exceeds cache cap');
        }
        chunks.push(Buffer.from(value));
      }
      if (hasValidLen && total !== rawContentLen) {
        throw new Error('Incomplete prefetch segment');
      }
      const elapsed = Math.max(1, Date.now() - startedAt);
      if (total >= 128 * 1024) {
        recordVodHostThroughput(entry.url, total, elapsed);
      }
      if (elapsed > SLOW_SEGMENT_THRESHOLD_MS) {
        pauseHostLookahead(entry.url);
        if (transport === 'streaming') {
          markCleanVodHostNeedsStealth(entry.url);
        }
      }
      const data = Buffer.concat(chunks, total);
      cleanSegmentCache.set(cacheKey, data, contentType);
      resolveTask?.({ data, contentType });
    } catch (err) {
      rejectTask?.(err);
    } finally {
      release?.();
      const current = inFlightSegments.get(cacheKey);
      if (current && current.controller === controller) {
        inFlightSegments.delete(cacheKey);
      }
      const map = sessionPrefetches.get(sid);
      if (map) {
        const handle = map.get(cacheKey);
        if (handle && handle.controller === controller) {
          map.delete(cacheKey);
        }
        if (map.size === 0) sessionPrefetches.delete(sid);
      }
    }
  }, inFlightSegments.size > 16);

  if (!scheduled) {
    rejectTask?.(new Error('Prefetch skipped under backpressure'));
    if (inFlightSegments.get(cacheKey)?.controller === controller) {
      inFlightSegments.delete(cacheKey);
    }
    prefetchMap.delete(cacheKey);
  }
}

function triggerLookahead(sid: string, currentToken: string, currentUrl: string): void {
  // Never compete with the active socket on strict/throttled hosts (e.g. 97bf1.com / vidara).
  if (!isHostLookaheadAllowed(currentUrl)) {
    abortSessionPrefetches(sid);
    return;
  }

  const lookaheadDepth = Math.max(1, Math.min(3, getRecommendedVodLookahead(currentUrl)));
  const nextTokens = cleanVodSessionStore.getNextTokens(sid, currentToken, lookaheadDepth);
  if (nextTokens.length === 0) return;

  const desiredUrls = new Set<string>();
  for (const tok of nextTokens) {
    const e = cleanVodSessionStore.resolveResource(sid, tok, 'seg');
    if (e) desiredUrls.add(e.url);
  }

  abortSessionPrefetches(sid, currentUrl, desiredUrls);

  for (const tok of nextTokens) {
    runSegmentPrefetch(sid, tok);
  }
}

function isProgressiveMediaUrl(rawUrl: string): boolean {
  try {
    const pathname = new URL(rawUrl).pathname.toLowerCase();
    return /\.(?:mp4|m4v|webm|mkv|mov)(?:$)/i.test(pathname);
  } catch {
    return /\.(?:mp4|m4v|webm|mkv|mov)(?:$|\?)/i.test(rawUrl);
  }
}

function buildResourceUrl(kind: CleanVodResourceKind, sid: string, token: string): string {
  const safeSid = encodeURIComponent(sid);
  const safeTok = encodeURIComponent(token);
  return `/api/clean-vod/${kind}?sid=${safeSid}&t=${safeTok}`;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

async function fetchManifestWithRetry(opts: {
  url: string;
  headerHint: { userAgent?: string; referer?: string; origin?: string; cookie?: string };
  signal?: AbortSignal;
}): Promise<{ ok: true; finalUrl: string; text: string; status: number } | { ok: false; status: number; error: string }> {
  let lastError = 'Manifest fetch failed';
  let lastStatus = 502;

  for (let attempt = 0; attempt < 2; attempt++) {
    let release: (() => void) | null = null;
    try {
      release = await acquireCleanHostSlot(opts.url, opts.signal);
      const { response, finalUrl } = await fetchCleanUpstream({
        url: opts.url,
        headerHint: opts.headerHint,
        isManifest: true,
        signal: opts.signal,
        timeoutMs: 12_000,
      });
      if (!response.ok) {
        const status = response.status;
        await response.body?.cancel().catch(() => {});
        lastStatus = status;
        lastError = `Upstream HTTP ${status}`;
        if (attempt === 0 && isRetryableStatus(status) && !opts.signal?.aborted) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        return { ok: false, status: status === 404 ? 404 : 502, error: lastError };
      }

      const text = await response.text();
      if (!text.includes('#EXTM3U')) {
        const contentType = response.headers.get('content-type') || 'unknown';
        return {
          ok: false,
          status: 502,
          error: `Upstream did not return an HLS playlist (content-type: ${contentType})`,
        };
      }
      return { ok: true, finalUrl, text, status: response.status };
    } catch (err) {
      if (opts.signal?.aborted) {
        return { ok: false, status: 499, error: 'Client closed request' };
      }
      lastError = err instanceof Error ? err.message : String(err);
      lastStatus = (err as { statusCode?: number })?.statusCode || 502;
      if (attempt === 0 && lastStatus >= 500) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      return { ok: false, status: lastStatus, error: lastError };
    } finally {
      release?.();
    }
  }
  return { ok: false, status: lastStatus, error: lastError };
}

function setNoCacheMediaHeaders(res: express.Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

export function registerCleanVodRoutes(app: express.Express): void {
  app.get('/api/clean-vod/health', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      deviceClass: detectClientDeviceClass(String(req.headers['user-agent'] || '')),
      sessions: cleanVodSessionStore.getStats(),
      cache: cleanSegmentCache.getStats(),
      prewarm: cleanPrewarmController.getStats(),
      vodHosts: getVodHostHealthSnapshot(),
      spainVpn: getSpainGatewayPublicConfig(),
      stageTelemetry: getStreamStageTelemetrySnapshot(),
      inFlightSegments: inFlightSegments.size,
    });
  });

  app.get('/api/clean-vod/search', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const q = String(req.query.q || '').trim().slice(0, 120);
    if (q.length < 2) {
      res.status(400).json({ success: false, error: 'Introduce al menos 2 caracteres.' });
      return;
    }

    interface TmdbMultiItem {
      id?: number;
      media_type?: string;
      title?: string;
      name?: string;
      original_title?: string;
      original_name?: string;
      release_date?: string;
      first_air_date?: string;
      poster_path?: string | null;
      backdrop_path?: string | null;
      overview?: string;
      vote_average?: number;
    }
    interface TmdbSearchRes {
      results?: TmdbMultiItem[];
    }

    const data = await fetchTmdbJson<TmdbSearchRes>(
      '/search/multi',
      { query: q, language: 'es-ES', include_adult: 'false', page: '1' },
      5 * 60 * 1000
    );

    let items = (data?.results || [])
      .filter((item) => item && (item.media_type === 'movie' || item.media_type === 'tv') && item.id)
      .slice(0, 18)
      .map((item) => {
        const isTv = item.media_type === 'tv';
        const date = (isTv ? item.first_air_date : item.release_date) || '';
        const year = /^\d{4}/.test(date) ? date.slice(0, 4) : '';
        return {
          tmdbId: String(item.id),
          mediaType: isTv ? ('tv' as const) : ('movie' as const),
          title: (isTv ? item.name : item.title) || (isTv ? item.original_name : item.original_title) || 'Sin título',
          origTitle: (isTv ? item.original_name : item.original_title) || '',
          year,
          poster: item.poster_path ? `https://image.tmdb.org/t/p/w342${item.poster_path}` : null,
          backdrop: item.backdrop_path ? `https://image.tmdb.org/t/p/w780${item.backdrop_path}` : null,
          overview: item.overview || '',
          rating: typeof item.vote_average === 'number' ? Number(item.vote_average.toFixed(1)) : null,
        };
      });

    if (items.length === 0) {
      interface LocalCatalogItem {
        tmdbId?: number | string;
        id?: string;
        mediaType?: string;
        title?: string;
        originalTitle?: string;
        year?: string;
        rating?: string | number;
        overview?: string;
        poster?: string | null;
        backdrop?: string | null;
      }
      const norm = (s: string) =>
        s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      const needle = norm(q);
      const [moviesRes, seriesRes] = await Promise.all([
        fetch(`http://127.0.0.1:${ENV.port}/api/catalog/movies`, { signal: AbortSignal.timeout(15000) })
          .then((r) => r.json())
          .catch(() => ({})),
        fetch(`http://127.0.0.1:${ENV.port}/api/catalog/series`, { signal: AbortSignal.timeout(15000) })
          .then((r) => r.json())
          .catch(() => ({})),
      ]);
      const combined: Array<LocalCatalogItem & { fallbackType: 'movie' | 'tv' }> = [
        ...(((moviesRes as { movies?: LocalCatalogItem[] }).movies || []).map((m) => ({
          ...m,
          fallbackType: 'movie' as const,
        }))),
        ...(((seriesRes as { series?: LocalCatalogItem[] }).series || []).map((s) => ({
          ...s,
          fallbackType: 'tv' as const,
        }))),
      ];
      items = combined
        .filter((entry) => {
          const hay = norm(`${entry.title || ''} ${entry.originalTitle || ''}`);
          return Boolean(entry.tmdbId) && hay.includes(needle);
        })
        .slice(0, 18)
        .map((entry) => ({
          tmdbId: String(entry.tmdbId),
          mediaType: entry.mediaType === 'tv' ? ('tv' as const) : entry.fallbackType,
          title: entry.title || entry.originalTitle || 'Sin título',
          origTitle: entry.originalTitle || '',
          year: entry.year ? String(entry.year) : '',
          poster: entry.poster || null,
          backdrop: entry.backdrop || null,
          overview: entry.overview || '',
          rating: entry.rating ? Number(Number(entry.rating).toFixed(1)) || null : null,
        }));
    }

    res.json({ success: true, items });
  });

  app.get('/api/clean-vod/tv/:tmdbId', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const tmdbId = String(req.params.tmdbId || '').trim();
    if (!/^[1-9]\d{0,9}$/.test(tmdbId)) {
      res.status(400).json({ success: false, error: 'ID de serie inválido.' });
      return;
    }
    const season = Math.max(1, parseInt(String(req.query.season || '1'), 10) || 1);
    const details = await fetchTvSeriesDetailsPayload({
      cleanId: tmdbId,
      season,
      lang: 'es',
    });
    if (!details) {
      res.status(404).json({ success: false, error: 'No se encontraron detalles de la serie.' });
      return;
    }
    res.json({ success: true, details });
  });

  app.post('/api/clean-vod/session', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const parsed = sessionRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Parámetros de sesión inválidos.' });
      return;
    }

    const body = parsed.data;
    const baseHeaders = {
      userAgent: sanitizeHeaderValue(body.userAgent),
      referer: sanitizeHeaderValue(body.referer),
      origin: sanitizeHeaderValue(body.origin),
      cookie: sanitizeHeaderValue(body.cookie),
    };

    if (body.directUrl) {
      const unwrapped = unwrapLegacyProxyUrl(body.directUrl, body.referer);
      if (!unwrapped) {
        res.status(400).json({ success: false, error: 'La URL directa no es válida.' });
        return;
      }
      try {
        await assertSafeCleanVodUrl(unwrapped.url);
      } catch (err) {
        const status = (err as { statusCode?: number })?.statusCode || 403;
        res.status(status).json({
          success: false,
          error: err instanceof Error ? err.message : 'Origen bloqueado.',
        });
        return;
      }

      const headers = {
        userAgent: baseHeaders.userAgent || unwrapped.userAgent,
        referer: baseHeaders.referer || unwrapped.referer,
        origin: baseHeaders.origin || unwrapped.origin,
        cookie: baseHeaders.cookie || unwrapped.cookie,
      };
      const session = cleanVodSessionStore.createSession(headers);
      const isMp4 = isProgressiveMediaUrl(unwrapped.url);
      const kind: CleanVodResourceKind = isMp4 ? 'mp4' : 'm3u8';
      const token = cleanVodSessionStore.registerResource(session.id, unwrapped.url, kind, headers);
      if (!token) {
        res.status(500).json({ success: false, error: 'No se pudo registrar la señal.' });
        return;
      }

      const proxyUrl = buildResourceUrl(kind, session.id, token);
      const track: CleanVodTrackDto = {
        id: 'direct-0',
        label: isMp4 ? 'Directo MP4' : 'Directo HLS',
        lang: body.preferLang || 'ES',
        host: extractHostnameLabel(unwrapped.url),
        kind: isMp4 ? 'mp4' : 'hls',
        proxyUrl,
        ...(!isMp4 ? { directProxyUrl: `${proxyUrl}&directSegs=1` } : {}),
        isPrimary: true,
      };

      res.json({
        success: true,
        sessionId: session.id,
        title: body.title || extractHostnameLabel(unwrapped.url),
        tracks: [track],
        subtitles: [],
      });
      return;
    }

    if (!body.tmdbId && !body.title) {
      res.status(400).json({ success: false, error: 'Indica una película, serie o URL directa.' });
      return;
    }

    const excludedHostSet = new Set(
      (body.excludeHosts || []).map((h) => h.trim().toLowerCase()).filter(Boolean)
    );
    const derivedExcludeUrls = new Set<string>(body.excludeUrls || []);
    if (body.excludeSessionId && excludedHostSet.size > 0) {
      for (const matchedUrl of cleanVodSessionStore.getTrackUrlsByHosts(
        body.excludeSessionId,
        Array.from(excludedHostSet)
      )) {
        derivedExcludeUrls.add(matchedUrl);
      }
    }

    const baseLang = body.preferLang || 'ES';
    const langSequence: Array<'ES' | 'LAT' | 'VOSE' | 'EN'> =
      excludedHostSet.size > 0
        ? [baseLang, ...(['ES', 'LAT', 'VOSE', 'EN'] as const).filter((l) => l !== baseLang)]
        : [baseLang];

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Resolver timeout')), 55_000);
    timer.unref?.();
    const onReqClose = () => {
      if (!res.writableEnded) controller.abort();
    };
    req.once('close', onReqClose);

    // Fetch distinct BingeTrix HLS mirrors in parallel so slow single-host ES sessions always have instant backups.
    const bingetrixMirrorsPromise = body.tmdbId
      ? Promise.race([
          extractBingetrixEnglishTracks({
            tmdbId: body.tmdbId,
            mediaType: body.mediaType === 'tv' ? 'tv' : 'movie',
            season: body.mediaType === 'tv' ? body.season || 1 : undefined,
            episode: body.mediaType === 'tv' ? body.episode || 1 : undefined,
          }).catch(() => [] as LegacyTrackPayload[]),
          new Promise<LegacyTrackPayload[]>((resolve) => {
            const t = setTimeout(() => resolve([]), 5_500);
            t.unref?.();
          }),
        ])
      : Promise.resolve([] as LegacyTrackPayload[]);

    try {
      const session = cleanVodSessionStore.createSession({});
      const tracks: CleanVodTrackDto[] = [];
      const seenUrls = new Set<string>();
      let lastPayload: LegacyExtractResponse | null = null;
      let lastExtractStatus = 503;

      const pushCandidate = (candidate: {
        id: string;
        label: string;
        lang: string;
        quality?: string;
        rawUrl?: string;
        sourceUrl?: string;
        fallbackReferer?: string;
        isPrimary: boolean;
      }) => {
        if (!candidate.rawUrl) return;
        const unwrapped = unwrapLegacyProxyUrl(candidate.rawUrl, candidate.fallbackReferer);
        if (!unwrapped || !isValidHttpUrl(unwrapped.url)) return;
        const candidateHost = extractHostnameLabel(unwrapped.url);
        if (excludedHostSet.has(candidateHost)) return;
        if (seenUrls.has(unwrapped.url)) return;
        seenUrls.add(unwrapped.url);

        const isMp4 = isProgressiveMediaUrl(unwrapped.url);
        const kind: CleanVodResourceKind = isMp4 ? 'mp4' : 'm3u8';
        const token = cleanVodSessionStore.registerResource(
          session.id,
          unwrapped.url,
          kind,
          {
            userAgent: unwrapped.userAgent,
            referer: unwrapped.referer,
            origin: unwrapped.origin,
            cookie: unwrapped.cookie,
          },
          candidate.sourceUrl
        );
        if (!token) return;

        const proxyUrl = buildResourceUrl(kind, session.id, token);
        tracks.push({
          id: candidate.id,
          label: candidate.label,
          lang: candidate.lang,
          quality: candidate.quality,
          host: candidateHost,
          kind: isMp4 ? 'mp4' : 'hls',
          proxyUrl,
          ...(!isMp4 ? { directProxyUrl: `${proxyUrl}&directSegs=1` } : {}),
          isPrimary: candidate.isPrimary,
        });
      };

      const appendTrackList = (list: LegacyTrackPayload[] | undefined, fallbackLang: string, fallbackReferer?: string) => {
        if (!Array.isArray(list)) return;
        for (let i = 0; i < list.length; i++) {
          const tr = list[i];
          if (!tr) continue;
          if (tr.resolverType === 'web_embed' || tr.resolverType === 'cloud_browser') continue;
          const rawCandidate =
            tr.resolvedStreamUrl ||
            (tr.sourceUrl && /\.m3u8|\.mp4/i.test(tr.sourceUrl) ? tr.sourceUrl : undefined);
          if (!rawCandidate) continue;
          if (/^https?:\/\/(?:www\.)?voe\.sx\/(?:e\/)?[a-z0-9]+/i.test(rawCandidate)) continue;
          pushCandidate({
            id: tr.id || `track-${fallbackLang}-${i}`,
            label: tr.label || `Servidor ${i + 1}`,
            lang: tr.lang || fallbackLang,
            quality: tr.quality,
            rawUrl: rawCandidate,
            sourceUrl: tr.sourceUrl,
            fallbackReferer: tr.referer || fallbackReferer,
            isPrimary: tracks.length === 0,
          });
        }
      };

      for (const attemptLang of langSequence) {
        if (controller.signal.aborted) break;
        const extractParams = new URLSearchParams();
        extractParams.set('mediaType', body.mediaType || 'movie');
        if (body.tmdbId) extractParams.set('tmdbId', body.tmdbId);
        if (body.title) extractParams.set('title', body.title);
        if (body.origTitle) extractParams.set('origTitle', body.origTitle);
        if (body.year) extractParams.set('year', body.year);
        if (body.mediaType === 'tv') {
          extractParams.set('season', String(body.season || 1));
          extractParams.set('episode', String(body.episode || 1));
        }
        extractParams.set('preferLang', attemptLang);
        extractParams.set('directOnly', '1');
        if (body.force || excludedHostSet.size > 0) extractParams.set('force', '1');
        if (derivedExcludeUrls.size > 0) {
          extractParams.set('excludeUrls', Array.from(derivedExcludeUrls).slice(0, 10).join('|'));
        }

        const internalExtractUrl = `http://127.0.0.1:${ENV.port}/api/extract/stream?${extractParams.toString()}`;
        const extractRes = await fetch(internalExtractUrl, {
          method: 'GET',
          signal: controller.signal,
        });
        lastExtractStatus = extractRes.status;
        const payload = (await extractRes.json().catch(() => ({}))) as LegacyExtractResponse;
        if (!extractRes.ok || !payload.success) {
          if (!lastPayload) lastPayload = payload;
          continue;
        }
        lastPayload = payload;

        pushCandidate({
          id: tracks.length === 0 ? 'primary' : `alt-${tracks.length}`,
          label: payload.tracks?.[0]?.label || 'Principal',
          lang: payload.tracks?.[0]?.lang || attemptLang,
          quality: payload.tracks?.[0]?.quality,
          rawUrl: payload.rawStreamUrl || payload.streamUrl,
          sourceUrl: payload.tracks?.[0]?.sourceUrl,
          fallbackReferer: payload.referer,
          isPrimary: tracks.length === 0,
        });

        appendTrackList(payload.tracks, attemptLang, payload.referer);

        if (tracks.length > 0) break;
      }

      // Always merge distinct-host BingeTrix mirrors that finished in parallel so backup failover is instant.
      const bingetrixMirrors = await bingetrixMirrorsPromise;
      if (bingetrixMirrors.length > 0) {
        appendTrackList(bingetrixMirrors as LegacyTrackPayload[], 'EN', lastPayload?.referer);
      }

      if (tracks.length === 0) {
        cleanVodSessionStore.deleteSession(session.id);
        const statusCode =
          excludedHostSet.size > 0
            ? 404
            : lastExtractStatus >= 400
              ? lastExtractStatus
              : 503;
        res.status(statusCode).json({
          success: false,
          error:
            excludedHostSet.size > 0
              ? 'No se encontraron otros servidores distintos para este título.'
              : lastPayload?.error || 'Los proveedores devolvieron solo iframes externos sin stream HLS/MP4 directo.',
        });
        return;
      }

      const payload = lastPayload || {};

      const subtitles: CleanVodSubtitleDto[] = [];
      if (Array.isArray(payload.subtitles)) {
        for (let i = 0; i < payload.subtitles.length; i++) {
          const sub = payload.subtitles[i];
          if (!sub?.url) continue;
          const unwrappedSub = unwrapLegacyProxyUrl(sub.url, payload.referer);
          if (!unwrappedSub) continue;
          const tok = cleanVodSessionStore.registerResource(session.id, unwrappedSub.url, 'sub', {
            referer: unwrappedSub.referer,
            userAgent: unwrappedSub.userAgent,
          });
          if (!tok) continue;
          subtitles.push({
            id: sub.id || `sub-${i}`,
            label: sub.label || sub.lang || `Subtítulo ${i + 1}`,
            lang: sub.lang || 'es',
            proxyUrl: buildResourceUrl('sub', session.id, tok),
          });
        }
      }

      res.json({
        success: true,
        sessionId: session.id,
        title: payload.title || body.title || 'Reproducción',
        poster: payload.poster,
        backdrop: payload.backdrop,
        tracks,
        subtitles,
      });
    } catch (err) {
      if (controller.signal.aborted && res.writableEnded) return;
      logger.warn({ err, tmdbId: body.tmdbId, title: body.title }, 'clean_vod_session_error');
      res.status(504).json({
        success: false,
        error: 'La búsqueda de fuentes tardó demasiado. Reintenta en unos segundos.',
      });
    } finally {
      clearTimeout(timer);
      req.removeListener('close', onReqClose);
    }
  });

  app.get('/api/clean-vod/m3u8', async (req, res) => {
    const sid = String(req.query.sid || '').trim();
    const token = String(req.query.t || '').trim();
    const entry = cleanVodSessionStore.resolveResource(sid, token, 'm3u8');
    if (!entry) {
      res.status(404).type('text/plain').send('CleanVOD playlist token expired or invalid');
      return;
    }

    const abortCtrl = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) abortCtrl.abort();
    };
    res.once('close', onClose);

    try {
      const started = Date.now();
      const fetched = await fetchManifestWithRetry({
        url: entry.url,
        headerHint: entry.headers,
        signal: abortCtrl.signal,
      });
      if (!fetched.ok) {
        if (!res.headersSent) {
          setNoCacheMediaHeaders(res);
          res.status(fetched.status === 499 ? 499 : fetched.status).type('text/plain').send(fetched.error);
        }
        return;
      }

      const directSegs = String(req.query.directSegs || '') === '1';
      const orderedSegTokens: string[] = [];
      const rewritten = rewriteHlsManifest({
        manifestText: fetched.text,
        baseUrl: fetched.finalUrl,
        registerUrl: (absUrl, kind, meta) => {
          // Selective playlist-only rewriting: keep manifests, keys, maps, and subs proxied while
          // letting the user's browser pull media segments straight from the CDN (zero server-IP bottleneck).
          if (directSegs && kind === 'seg' && !meta?.isTagUri) {
            return absUrl;
          }
          const childToken = cleanVodSessionStore.registerResource(sid, absUrl, kind, entry.headers);
          if (childToken && kind === 'seg') {
            orderedSegTokens.push(childToken);
          }
          if (!childToken) return null;
          const base = buildResourceUrl(kind, sid, childToken);
          return directSegs && kind === 'm3u8' ? `${base}&directSegs=1` : base;
        },
      });

      if (!directSegs && rewritten.isVod && orderedSegTokens.length > 1) {
        cleanVodSessionStore.recordPlaylistSequence(sid, token, orderedSegTokens);
      }

      const elapsedMs = Date.now() - started;
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-CleanVod-Ms', String(elapsedMs));
      res.setHeader('X-CleanVod-Mode', directSegs ? 'direct-segs' : 'proxy');
      res.setHeader('X-CleanVod-Segments', String(rewritten.segmentCount));
      res.setHeader('Cache-Control', rewritten.isVod ? 'private, max-age=60' : 'no-store');
      res.status(200).send(rewritten.rewritten);
    } finally {
      res.removeListener('close', onClose);
    }
  });

  app.get('/api/clean-vod/seg', async (req, res) => {
    const sid = String(req.query.sid || '').trim();
    const token = String(req.query.t || '').trim();
    const entry = cleanVodSessionStore.resolveResource(sid, token, 'seg');
    if (!entry) {
      res.status(404).type('text/plain').send('CleanVOD segment token expired or invalid');
      return;
    }

    const exposeHeader = String(res.getHeader('Access-Control-Expose-Headers') || '');
    const exposeParts = new Set(
      exposeHeader
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );
    exposeParts.add('X-CleanVod-Cache');
    exposeParts.add('X-CleanVod-Warning');
    exposeParts.add('X-CleanVod-Ms');
    exposeParts.add('X-CleanVod-Transport');
    res.setHeader('Access-Control-Expose-Headers', Array.from(exposeParts).join(', '));

    const started = Date.now();
    const cacheKey = `${entry.url}`;
    const cached = cleanSegmentCache.get(cacheKey);
    if (cached) {
      triggerLookahead(sid, token, entry.url);
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Content-Length', String(cached.data.byteLength));
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.setHeader('X-CleanVod-Cache', 'HIT');
      res.setHeader('X-CleanVod-Ms', String(Date.now() - started));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).end(cached.data);
      return;
    }

    const abortCtrl = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) abortCtrl.abort();
    };
    res.once('close', onClose);

    const existingInFlight = inFlightSegments.get(cacheKey);
    if (existingInFlight) {
      if (isHostLookaheadAllowed(entry.url)) {
        triggerLookahead(sid, token, entry.url);
      }
      // Prevent silent TTFB deadlocks: bound wait on background prefetches and abort them if slow/disconnected.
      let waitTimer: ReturnType<typeof setTimeout> | null = null;
      const onInteractiveAbort = () => {
        if (existingInFlight.isPrefetch && existingInFlight.controller) {
          existingInFlight.controller.abort(new Error('Interactive caller aborted'));
          if (inFlightSegments.get(cacheKey) === existingInFlight) {
            inFlightSegments.delete(cacheKey);
          }
        }
      };
      abortCtrl.signal.addEventListener('abort', onInteractiveAbort, { once: true });
      try {
        const result = await new Promise<{ data: Buffer; contentType: string }>((resolve, reject) => {
          if (existingInFlight.isPrefetch) {
            waitTimer = setTimeout(() => {
              pauseHostLookahead(entry.url);
              existingInFlight.controller?.abort(new Error('Prefetch wait timed out'));
              if (inFlightSegments.get(cacheKey) === existingInFlight) {
                inFlightSegments.delete(cacheKey);
              }
              reject(new Error('Prefetch wait exceeded limit'));
            }, PREFETCH_COALESCE_WAIT_MS);
            waitTimer.unref?.();
          }
          existingInFlight.promise.then(resolve, reject);
        });
        if (res.destroyed || res.writableEnded) return;
        res.setHeader('Content-Type', result.contentType);
        res.setHeader('Content-Length', String(result.data.byteLength));
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.setHeader('X-CleanVod-Cache', 'COALESCED');
        res.setHeader('X-CleanVod-Ms', String(Date.now() - started));
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.status(200).end(result.data);
        return;
      } catch {
        if (abortCtrl.signal.aborted || res.destroyed || res.writableEnded) return;
        // Fall through to a fresh direct streaming fetch emitting headers immediately.
      } finally {
        if (waitTimer) clearTimeout(waitTimer);
        abortCtrl.signal.removeEventListener('abort', onInteractiveAbort);
      }
    }

    let release: (() => void) | null = null;
    let ownInFlightEntry: InFlightSegmentEntry | null = null;
    try {
      release = await acquireCleanHostSlot(entry.url, abortCtrl.signal, 'interactive');
      // Only fill Socket #2 on hosts confirmed to benefit from concurrent lookahead.
      if (isHostLookaheadAllowed(entry.url)) {
        triggerLookahead(sid, token, entry.url);
      } else {
        abortSessionPrefetches(sid);
      }

      // Multi-range acceleration for throttled VOD CDNs that safely support HTTP 206 Range
      if (
        !isRangeUnsafeHost(entry.url) &&
        !isHostMarkedRangeUnsupported(entry.url) &&
        isVodHostThrottled(entry.url)
      ) {
        const accelProfile = resolveDomainHeaderProfile(
          entry.url,
          entry.headers.referer ? { Referer: entry.headers.referer } : undefined
        );
        const accel = await fetchRangeAcceleratedBuffer(entry.url, accelProfile.headers, {
          maxBytes: 8 * 1024 * 1024,
          additionalParts: 4,
          hedgeDelayMs: 2_000,
          chunkTimeoutMs: 12_000,
          signal: abortCtrl.signal,
        }).catch(() => null);
        if (abortCtrl.signal.aborted || res.destroyed || res.writableEnded) return;
        if (accel && accel.buffer.byteLength > 0) {
          const accelCt = inferMediaContentType(entry.url, accel.contentType);
          cleanSegmentCache.set(cacheKey, accel.buffer, accelCt);
          if (accel.buffer.byteLength >= 128 * 1024) {
            recordVodHostThroughput(entry.url, accel.buffer.byteLength, accel.elapsedMs);
          }
          res.setHeader('Content-Type', accelCt);
          res.setHeader('Content-Length', String(accel.buffer.byteLength));
          res.setHeader('Cache-Control', 'private, max-age=300');
          res.setHeader('X-CleanVod-Cache', 'ACCEL');
          res.setHeader('X-CleanVod-Transport', 'range_accel');
          res.setHeader('X-CleanVod-Ms', String(Date.now() - started));
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.status(200).end(accel.buffer);
          return;
        }
      }

      const { response, finalUrl, transport } = await fetchCleanUpstream({
        url: entry.url,
        headerHint: entry.headers,
        isManifest: false,
        signal: abortCtrl.signal,
        timeoutMs: 32_000,
      });

      if (!response.ok || !response.body) {
        await response.body?.cancel().catch(() => {});
        if (!res.headersSent) {
          setNoCacheMediaHeaders(res);
          res.status(response.status === 404 ? 404 : 502).type('text/plain').send(`Upstream HTTP ${response.status}`);
        }
        return;
      }

      const isUnexpected206 = response.status === 206;
      if (isUnexpected206) {
        pauseHostLookahead(entry.url);
      }
      const contentType = inferMediaContentType(finalUrl, response.headers.get('content-type'));
      const rawContentLen = Number(response.headers.get('content-length') || '0');
      const hasValidLen = Number.isFinite(rawContentLen) && rawContentLen > 0;
      const shouldCache = !isUnexpected206 && response.status === 200;

      res.setHeader('Content-Type', contentType);
      res.setHeader('X-CleanVod-Cache', 'MISS');
      res.setHeader('X-CleanVod-Transport', transport);
      res.setHeader('X-CleanVod-Kind', detectStreamKind(finalUrl, 'binary'));
      res.setHeader('X-CleanVod-Ms', String(Date.now() - started));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', shouldCache ? 'private, max-age=300' : 'no-store');
      if (isUnexpected206) {
        res.setHeader('X-CleanVod-Warning', 'unexpected_206');
      }
      if (hasValidLen && !isUnexpected206) {
        res.setHeader('Content-Length', String(rawContentLen));
      }
      res.status(200);

      let resolveCoalesce: ((val: { data: Buffer; contentType: string }) => void) | null = null;
      let rejectCoalesce: ((err: unknown) => void) | null = null;
      if (shouldCache && (!hasValidLen || rawContentLen <= 8 * 1024 * 1024)) {
        const p = new Promise<{ data: Buffer; contentType: string }>((resolve, reject) => {
          resolveCoalesce = resolve;
          rejectCoalesce = reject;
        });
        p.catch(() => {});
        ownInFlightEntry = { promise: p, isPrefetch: false };
        inFlightSegments.set(cacheKey, ownInFlightEntry);
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;
      let canBuffer = Boolean(resolveCoalesce);

      const nodeStream = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream<Uint8Array>);
      await new Promise<void>((resolve, reject) => {
        const removeOwnInFlight = () => {
          if (ownInFlightEntry && inFlightSegments.get(cacheKey) === ownInFlightEntry) {
            inFlightSegments.delete(cacheKey);
          }
        };
        const onStreamAbort = () => {
          rejectCoalesce?.(new Error('Leader aborted'));
          removeOwnInFlight();
          nodeStream.destroy();
          resolve();
        };
        if (abortCtrl.signal.aborted) {
          onStreamAbort();
          return;
        }
        abortCtrl.signal.addEventListener('abort', onStreamAbort, { once: true });

        const cleanupAbort = () => {
          abortCtrl.signal.removeEventListener('abort', onStreamAbort);
        };

        nodeStream.on('data', (chunk: Buffer) => {
          if (canBuffer) {
            totalBytes += chunk.byteLength;
            if (totalBytes <= 8 * 1024 * 1024) {
              chunks.push(chunk);
            } else {
              canBuffer = false;
              chunks.length = 0;
              rejectCoalesce?.(new Error('Segment exceeded cache cap'));
              removeOwnInFlight();
            }
          } else {
            totalBytes += chunk.byteLength;
          }
          if (!res.destroyed && !res.writableEnded) {
            const ok = res.write(chunk);
            if (!ok) {
              nodeStream.pause();
              res.once('drain', () => nodeStream.resume());
            }
          }
        });
        nodeStream.once('end', () => {
          cleanupAbort();
          if (!res.destroyed && !res.writableEnded) res.end();
          const elapsed = Math.max(1, Date.now() - started);
          if (totalBytes >= 128 * 1024) {
            recordVodHostThroughput(entry.url, totalBytes, elapsed);
          }
          if (elapsed > SLOW_SEGMENT_THRESHOLD_MS) {
            pauseHostLookahead(entry.url);
            if (transport === 'streaming') {
              markCleanVodHostNeedsStealth(entry.url);
            }
          }
          if (canBuffer && chunks.length > 0 && (!hasValidLen || totalBytes === rawContentLen)) {
            const data = Buffer.concat(chunks, totalBytes);
            cleanSegmentCache.set(cacheKey, data, contentType);
            resolveCoalesce?.({ data, contentType });
          } else {
            rejectCoalesce?.(new Error('Incomplete segment'));
          }
          removeOwnInFlight();
          resolve();
        });
        nodeStream.once('error', (err) => {
          cleanupAbort();
          rejectCoalesce?.(err);
          removeOwnInFlight();
          if (!res.destroyed && !res.writableEnded) res.destroy();
          reject(err);
        });
      });
    } catch (err) {
      if (ownInFlightEntry && inFlightSegments.get(cacheKey) === ownInFlightEntry) {
        inFlightSegments.delete(cacheKey);
      }
      if (!abortCtrl.signal.aborted && !res.headersSent) {
        setNoCacheMediaHeaders(res);
        res.status(502).type('text/plain').send(err instanceof Error ? err.message : 'Segment fetch error');
      }
    } finally {
      release?.();
      res.removeListener('close', onClose);
    }
  });

  app.get('/api/clean-vod/mp4', async (req, res) => {
    const sid = String(req.query.sid || '').trim();
    const token = String(req.query.t || '').trim();
    const entry = cleanVodSessionStore.resolveResource(sid, token, 'mp4');
    if (!entry) {
      res.status(404).type('text/plain').send('CleanVOD media token expired or invalid');
      return;
    }

    const abortCtrl = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) abortCtrl.abort();
    };
    res.once('close', onClose);

    try {
      const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;
      const { response, finalUrl } = await fetchCleanUpstream({
        url: entry.url,
        headerHint: entry.headers,
        isManifest: false,
        rangeHeader,
        signal: abortCtrl.signal,
        timeoutMs: 35_000,
        allowStealth: false,
      });

      if (!response.ok || !response.body) {
        await response.body?.cancel().catch(() => {});
        if (!res.headersSent) {
          setNoCacheMediaHeaders(res);
          res.status(response.status === 416 ? 416 : 502).type('text/plain').send(`Upstream HTTP ${response.status}`);
        }
        return;
      }

      const contentType = inferMediaContentType(finalUrl, response.headers.get('content-type'));
      res.setHeader('Content-Type', contentType === 'application/octet-stream' ? 'video/mp4' : contentType);
      res.setHeader('Accept-Ranges', 'bytes');
      const contentLen = response.headers.get('content-length');
      const contentRange = response.headers.get('content-range');
      if (contentLen) res.setHeader('Content-Length', contentLen);
      if (contentRange) res.setHeader('Content-Range', contentRange);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.status(response.status === 206 ? 206 : 200);

      const nodeStream = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream<Uint8Array>);
      nodeStream.on('error', () => {
        if (!res.destroyed && !res.writableEnded) res.destroy();
      });
      nodeStream.pipe(res);
    } catch (err) {
      if (!abortCtrl.signal.aborted && !res.headersSent) {
        setNoCacheMediaHeaders(res);
        res.status(502).type('text/plain').send(err instanceof Error ? err.message : 'MP4 fetch error');
      }
    } finally {
      res.removeListener('close', onClose);
    }
  });

  app.get('/api/clean-vod/sub', async (req, res) => {
    const sid = String(req.query.sid || '').trim();
    const token = String(req.query.t || '').trim();
    const entry = cleanVodSessionStore.resolveResource(sid, token, 'sub');
    if (!entry) {
      res.status(404).type('text/plain').send('CleanVOD subtitle token expired or invalid');
      return;
    }
    try {
      const { response } = await fetchCleanUpstream({
        url: entry.url,
        headerHint: entry.headers,
        isManifest: true,
        timeoutMs: 10_000,
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        res.status(502).type('text/plain').send(`Subtitle HTTP ${response.status}`);
        return;
      }
      const text = await response.text();
      res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      res.setHeader('Cache-Control', 'private, max-age=600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(convertSrtToWebVtt(text));
    } catch {
      if (!res.headersSent) {
        res.status(502).type('text/plain').send('Subtitle fetch error');
      }
    }
  });
}
