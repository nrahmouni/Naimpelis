import { detectVodAudioLanguage } from '../../shared/vodAudioLanguage.ts';
import crypto from 'crypto';
import { VOD_SERVER_SEARCH_TIMEOUT_MS, DEFAULT_STREAM_SEARCH_TIMEOUT_MS, SECONDARY_SOURCE_PROBE_TIMEOUT_MS, isVodSearch } from '../../shared/playbackRequestTiming.ts';
import express from 'express';
import { LruTtlCache } from '../utils/lruCache.ts';
import { logger } from '../utils/logger.ts';
import type { TrackHealthInfo } from '../services/channelHealthMonitor.ts';
import {
  isDistributedStoreEnabled,
  loadDistributedKey,
  saveDistributedKey,
} from '../services/distributedStore.ts';
import { type ExtractedStreamResult, type TrackRecord } from '../extractors/httpHelpers.ts';
import { handleDirectExtractCases } from './streamExtractHelpers/directCasesHandler.ts';
import { handleCatalogMediaExtract } from './streamExtractHelpers/catalogMediaExtractor.ts';
import {
  formatExtractResponseForClient,
  handleExternalSportsExtract,
} from './streamExtractHelpers/externalSportsExtractor.ts';
import { registerPrePlaybackRoutes } from '../services/prePlaybackVerifier.ts';
import {
  loadPersistedVodOptionTree,
  quarantineVodSourceUrl,
} from '../services/vodSourceMapService.ts';
import { getCatalogRefreshStatus } from '../services/catalogRefreshService.ts';
import { isVestMirrorUrl } from '../services/vestMirrorService.ts';
import { shouldSkipExternalSportsFallback } from '../services/crossLanguageTitleResolver.ts';

const extractionCache = new LruTtlCache<string, ExtractedStreamResult>(400, 15 * 60 * 1000);

function hashExtractKey(cacheKey: string): string {
  return `ext_${crypto.createHash('sha1').update(cacheKey).digest('hex').slice(0, 20)}`;
}

type CoalescedExtractOutcome =
  | { ok: true; payload: ExtractedStreamResult }
  | { ok: false; status: number; body: Record<string, any> };

const inFlightExtractMap = new Map<string, Promise<CoalescedExtractOutcome>>();
// Short-lived in-memory handles for a single client search across proxy requests.
const pollJobs = new LruTtlCache<string, Promise<CoalescedExtractOutcome>>(400, 60_000);
const POLL_PENDING = Symbol('pending');
async function waitForSearchSlice(task: Promise<CoalescedExtractOutcome>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([task, new Promise<typeof POLL_PENDING>(resolve => { timer = setTimeout(()=>resolve(POLL_PENDING), 3000); })]); }
  finally { if(timer) clearTimeout(timer); }
}

export interface RankCandidateTracksInput {
  allDiscovered: TrackRecord[];
  preferLang: string;
  isVestLink: boolean;
  hasExplicitMovidyUrl: boolean;
  hasExplicitGnulaUrl: boolean;
  healthMap: Record<string, TrackHealthInfo>;
}

export interface RankCandidateTracksOutput {
  orderedTracks: TrackRecord[];
  getLangScore: (trackLang: string) => number;
  sourcePriority: (tr: TrackRecord) => number;
  getTrackHealthScore: (tr: TrackRecord) => number;
}

export type RankCandidateTracksFn = (input: RankCandidateTracksInput) => RankCandidateTracksOutput;

// #13 (SSRF): las URLs de usuario de /api/extract/stream (url, movidyUrl, gnulaUrl,
// vestUrl, directUrl) deben validarse en el borde con assertSafeProxyUrl. Cualquier
// rama nueva que fetchee una de estas entradas sin pasar por este helper reabriria SSRF.
// Las rutas internas de la propia API (/api/...) no son URLs de salida y se omiten:
// siguen protegidas por sus propios handlers.
const INTERNAL_API_URL_RE = /^\/api\//i;
export const SSRF_EDGE_VALIDATED_QUERY_PARAMS = [
  'url',
  'movidyUrl',
  'gnulaUrl',
  'vestUrl',
  'directUrl',
] as const;

/**
 * Valida en el borde todas las URLs de entrada de /api/extract/stream.
 * Devuelve { ok: true } si todas son seguras (o estan ausentes), o { ok: false,
 * status, reason } con un motivo claro para responder 400/403 al cliente.
 */
export async function validateExtractEdgeUrls(
  params: Record<string, string | undefined>
): Promise<{ ok: true } | { ok: false; status: number; reason: string }> {
  const { assertSafeProxyUrl } = await import('../utils/ssrfGuard.ts');
  for (const [key, rawValue] of Object.entries(params)) {
    const trimmed = String(rawValue || '').trim();
    if (!trimmed) continue;
    // Las rutas internas /api/... no son objetivos de fetch saliente.
    if (INTERNAL_API_URL_RE.test(trimmed)) continue;
    try {
      // new URL rechaza esquemas no absolutos y entradas malformadas antes del check SSRF.
      new URL(trimmed);
      await assertSafeProxyUrl(trimmed);
    } catch (err) {
      const statusCode = (err as { statusCode?: number })?.statusCode;
      const status = statusCode === 403 || statusCode === 502 ? statusCode : 400;
      const reason =
        status === 403
          ? 'Enlace bloqueado por seguridad de red.'
          : status === 502
          ? 'No se pudo verificar el enlace proporcionado.'
          : 'Enlace invalido.';
      return {
        ok: false,
        status,
        reason: `${key}: ${reason} (${(err as Error)?.message || 'unsafe URL'})`,
      };
    }
  }
  return { ok: true };
}

export function registerStreamExtractRoute(
  app: express.Express,
  deps: {
    getPublicOrigin: (r: express.Request) => string;
    rankCandidateTracks: RankCandidateTracksFn;
  }
) {
  registerPrePlaybackRoutes(app);

  const formatResp = (req: express.Request, payload: ExtractedStreamResult) =>
    formatExtractResponseForClient(req, payload, deps.getPublicOrigin);

  const handleVodSourcesRequest = async (req: express.Request, res: express.Response) => {
    const mediaTypeParam =
      String(req.query.mediaType || req.query.type || 'movie').toLowerCase() === 'tv'
        ? 'tv'
        : 'movie';
    const tmdbIdParam = String(req.query.tmdbId || '').replace(/\D/g, '');
    const titleHint = String(req.query.title || req.query.q || req.query.query || '').trim();
    if (!tmdbIdParam && !titleHint) {
      const status = getCatalogRefreshStatus();
      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        success: true,
        schedulerRunning: status.schedulerRunning,
        totalIndexed: status.totalIndexed,
        sources: status.sources,
      });
    }
    const seasonParam = parseInt(String(req.query.season || '1'), 10) || 1;
    const episodeParam = parseInt(String(req.query.episode || '1'), 10) || 1;
    const preferLang = detectVodAudioLanguage(String(req.query.preferLang || req.query.lang || 'ES')) || 'ES';
    const rawExclude = String(req.query.excludeUrls || '').trim();
    const excludeUrls = rawExclude
      ? rawExclude
          .split('|')
          .map((u) => u.trim())
          .filter((u) => u.length > 0 && u.length <= 16384)
          .slice(0, 16)
      : [];

    const tree = await loadPersistedVodOptionTree({
      mediaType: mediaTypeParam,
      tmdbId: tmdbIdParam || undefined,
      title: titleHint || undefined,
      season: mediaTypeParam === 'tv' ? seasonParam : undefined,
      episode: mediaTypeParam === 'tv' ? episodeParam : undefined,
      preferLang,
      excludeUrls,
    });

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      preferLang,
      ...tree,
    });
  };

  app.get('/api/vod/options', handleVodSourcesRequest);
  app.get('/api/catalog/sources', handleVodSourcesRequest);

  app.post('/api/stream/quarantine', (req, res) => {
    const body =
      req.body && typeof req.body === 'object'
        ? (req.body as {
            url?: unknown;
            sourceUrl?: unknown;
            reason?: unknown;
          })
        : {};
    const targetUrls = [String(body.url || '').trim(), String(body.sourceUrl || '').trim()].filter(
      (u) => u.length > 0 && u.length <= 1500
    );
    if (targetUrls.length === 0) {
      return res.status(400).json({ success: false, error: 'Missing url or sourceUrl.' });
    }
    const reason = String(body.reason || 'playback_error').trim().slice(0, 80) || 'playback_error';
    const uniqueUrls = Array.from(new Set(targetUrls));
    for (const u of uniqueUrls) {
      quarantineVodSourceUrl(u, reason);
    }

    // Evict any cached extraction whose primary streamUrl was just quarantined so retries fail over cleanly
    const quarantinedSet = new Set<string>(uniqueUrls);
    for (const [k, cachedVal] of extractionCache.entries()) {
      if (quarantinedSet.has(cachedVal.streamUrl)) {
        extractionCache.delete(k);
      }
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      quarantinedCount: uniqueUrls.length,
      reason,
    });
  });

  app.get('/api/extract/stream', async (req, res) => {
    const rawInput = String(req.query.url || '').trim();
    const movidyUrlParam = String(req.query.movidyUrl || '').trim();
    const gnulaUrlParam = String(req.query.gnulaUrl || '').trim();
    const vestUrlParam = String(req.query.vestUrl || '').trim();
    const directPlaybackUrlParam = String(req.query.directUrl || '').trim();
    const resolverType = String(req.query.resolverType || '').trim();
    const preferLang = detectVodAudioLanguage(String(req.query.preferLang || req.query.lang || 'ES')) || 'ES';
    const sourceLangParam = String(req.query.sourceLang || '').trim().toUpperCase();
    const sourceCategoryParam = String(req.query.sourceCategory || '').trim();
    const titleHint = String(req.query.title || '').trim();
    const channelIdParam = String(req.query.channelId || '').trim();
    const expectedProgramParam = String(req.query.expectedProgram || '').trim();
    const origTitleHint = String(req.query.origTitle || '').trim();
    const rawYearParam = String(req.query.year || '').trim();
    const yearParam = /^(?:19|20)\d{2}$/.test(rawYearParam) ? rawYearParam : '';
    const mediaTypeParam = String(req.query.mediaType || req.query.type || '').toLowerCase();
    const tmdbIdParam = String(req.query.tmdbId || '').replace(/\D/g, '');
    const seasonParam = parseInt(String(req.query.season || '0'), 10) || undefined;
    const episodeParam = parseInt(String(req.query.episode || '0'), 10) || undefined;
    const episodeTitleHint = String(req.query.episodeTitle || '').trim();
    const isSandboxedFrame = String(req.query.sandboxed || '').trim() === '1';
    const forceExtract = String(req.query.force || req.query.forceSpanish || '') === '1';
    const directOnly = String(req.query.directOnly || '').trim() === '1';
    const skipSubtitlesWait = String(req.query.prefetch || '').trim() === '1';
    const rawExclude = String(req.query.excludeUrls || '').trim();
    const excludeUrls = rawExclude
      ? rawExclude
          .split('|')
          .map((u) => u.trim())
          .filter((u) => u.length > 0 && u.length <= 16384)
          .slice(0, 10)
      : [];
    const effectiveForceExtract = forceExtract || excludeUrls.length > 0;

    if (
      !rawInput &&
      !movidyUrlParam &&
      !gnulaUrlParam &&
      !vestUrlParam &&
      !directPlaybackUrlParam &&
      !titleHint &&
      !tmdbIdParam
    ) {
      return res.status(400).json({ success: false, error: 'Falta el enlace o título del contenido.' });
    }

    // #13 (SSRF): validación centralizada en el borde de TODAS las URLs de usuario antes
    // de que cualquier rama (direct cases, catálogo, deportes o cualquier fetch futuro)
    // las use. La guardia final de /api/stream/diagnose se mantiene como defensa en profundidad.
    const edgeUrlCheck = await validateExtractEdgeUrls({
      url: rawInput,
      movidyUrl: movidyUrlParam,
      gnulaUrl: gnulaUrlParam,
      vestUrl: vestUrlParam,
      directUrl: directPlaybackUrlParam,
    });
    if (!edgeUrlCheck.ok) {
      logger.warn(
        {
          status: edgeUrlCheck.status,
          tmdbId: tmdbIdParam || undefined,
          mediaType: mediaTypeParam,
          title: titleHint || undefined,
        },
        'extract_stream_edge_url_blocked'
      );
      return res.status(edgeUrlCheck.status).json({
        success: false,
        code: 'blocked_origin',
        retryable: false,
        canUseCloudBrowser: false,
        error: edgeUrlCheck.reason,
      });
    }

    const vodConfig = crypto.createHash('sha256').update([process.env.AUTHORIZED_VOD_FEED_URL||'', process.env.AUTHORIZED_VOD_MEDIA_HOSTS||'', process.env.AUTHORIZED_VOD_FEED_TOKEN||''].join('\0')).digest('hex').slice(0,16);
    const vodAudioCacheVersion = 'vod-audio-v2|';
    const cacheKey = `${vodAudioCacheVersion}v8|${vodConfig}|${mediaTypeParam}|${tmdbIdParam}|${yearParam}|${seasonParam || ''}|${episodeParam || ''}|${resolverType}|${preferLang}|${sourceLangParam}|${isSandboxedFrame ? 'sb1' : 'sb0'}|${directOnly ? 'do1' : 'do0'}|${rawInput}|${movidyUrlParam}|${gnulaUrlParam}|${vestUrlParam}|${directPlaybackUrlParam}|${titleHint}|${origTitleHint}`;
    const canonicalTmdbCacheKey =
      tmdbIdParam && !rawInput && (mediaTypeParam === 'movie' || mediaTypeParam === 'tv')
        ? `${vodAudioCacheVersion}v6-tmdb|${vodConfig}|${mediaTypeParam}|${tmdbIdParam}|${seasonParam || ''}|${episodeParam || ''}|${preferLang}|${isSandboxedFrame ? 'sb1' : 'sb0'}|${directOnly ? 'do1' : 'do0'}`
        : '';
    if(req.query.pollId) res.set('Cache-Control','no-store');
    const cached = !effectiveForceExtract
      ? extractionCache.get(cacheKey) ||
        (canonicalTmdbCacheKey ? extractionCache.get(canonicalTmdbCacheKey) : undefined)
      : undefined;
    if (cached && cached.expiresAt > Date.now()) {
      return res.json(formatResp(req, cached));
    }

    const belixSidMatch = String(req.headers.cookie || '').match(/(?:^|;\s*)belix_sid=([^;]+)/);
    const belixSessionKey =
      String(req.headers['x-belix-session'] || '').trim() ||
      (belixSidMatch ? decodeURIComponent(belixSidMatch[1].trim()) : '') ||
      'default';

    const coalesceKey = `${belixSessionKey}|${cacheKey}`;
    const canonicalCoalesceKey = canonicalTmdbCacheKey ? `${belixSessionKey}|${canonicalTmdbCacheKey}` : '';
    const pollId = String(req.query.pollId || '');
    const polling = /^[a-f0-9]{32}$/.test(pollId) && isVodSearch(mediaTypeParam,tmdbIdParam,rawInput,titleHint,resolverType);
    const pollKey = polling ? crypto.createHash('sha256').update(coalesceKey+'|'+pollId+'|'+Number(effectiveForceExtract)+'|'+excludeUrls.join(',')).digest('hex') : '';
    if(polling) res.set('Cache-Control','no-store');
    const replyToSearch = async (task: Promise<CoalescedExtractOutcome>) => {
      const outcome = polling ? await waitForSearchSlice(task) : await task;
      if(outcome === POLL_PENDING) return res.status(202).json({success:false,pending:true,retryAfterMs:300});
      if(outcome.ok) return res.json(formatResp(req,outcome.payload));
      return res.status(outcome.status).json(outcome.body);
    };
    const existingPoll = polling ? pollJobs.get(pollKey) : undefined;
    if(existingPoll) return replyToSearch(existingPoll);
    if (!effectiveForceExtract) {
      const existingInFlight =
        inFlightExtractMap.get(coalesceKey) ||
        (canonicalCoalesceKey ? inFlightExtractMap.get(canonicalCoalesceKey) : undefined);
      if (existingInFlight) {
        if(polling) pollJobs.set(pollKey,existingInFlight);
        return replyToSearch(existingInFlight);
      }
    }

    const requestDeadlineMs = isVodSearch(mediaTypeParam,tmdbIdParam,rawInput,titleHint,resolverType) ? VOD_SERVER_SEARCH_TIMEOUT_MS : DEFAULT_STREAM_SEARCH_TIMEOUT_MS;
    const runExtraction = async (): Promise<CoalescedExtractOutcome> => {
      // Attach followers and polls before touching Redis: one lookup per extraction.
      if (!effectiveForceExtract && isDistributedStoreEnabled() && !rawInput.startsWith('/api/belix/')) {
        const remoteCached = await Promise.race([
          loadDistributedKey<ExtractedStreamResult>(hashExtractKey(cacheKey)).catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), 90)),
        ]);
        if (remoteCached && remoteCached.expiresAt > Date.now()) {
          extractionCache.set(cacheKey, remoteCached);
          if (canonicalTmdbCacheKey) extractionCache.set(canonicalTmdbCacheKey, remoteCached);
          return { ok: true, payload: remoteCached };
        }
      }
      let outcome: CoalescedExtractOutcome | null = null;
      const setCache = (k: string, val: ExtractedStreamResult) => {
        // Rescue results reflect one device's exclusions. Do not replace the shared primary.
        if (excludeUrls.length) return;
        extractionCache.set(k, val);
        if (canonicalTmdbCacheKey && val.success) {
          extractionCache.set(canonicalTmdbCacheKey, val);
        }
        if (
          isDistributedStoreEnabled() &&
          val.success &&
          val.mode !== 'embed' &&
          !val.streamUrl.startsWith('/api/belix/')
        ) {
          const ttlSec = Math.min(480, Math.floor((val.expiresAt - Date.now()) / 1000));
          if(ttlSec < 5) return;
          // Provider URLs can be short-lived signed URLs. Do not write those to durable storage.
          if(val.tracks?.some(t=>t.id.startsWith('authorized-vod-')) || val.subtitles?.some(t=>t.id.startsWith('authorized-vod-'))) return;
          void saveDistributedKey(hashExtractKey(k), val, ttlSec).catch(() => {});
        }
      };
      const sendOk = (payload: ExtractedStreamResult): express.Response => {
        outcome = { ok: true, payload };
        return null as unknown as express.Response;
      };
      const sendErr = (status: number, error: string): express.Response => {
        outcome = { ok: false, status, body: { success: false, error } };
        return null as unknown as express.Response;
      };
      const sendJsonStatus = (status: number, body: Record<string, any>): express.Response => {
        outcome = { ok: false, status, body };
        return null as unknown as express.Response;
      };

      try {
        await handleDirectExtractCases({
          rawInput,
          resolverType,
          preferLang,
          titleHint,
          channelId: channelIdParam,
          expectedProgram: expectedProgramParam,
          isSandboxedFrame,
          belixSessionKey,
          cacheKey,
          setCache,
          sendOk,
          sendErr,
        });
        if (outcome) return outcome;

        await handleCatalogMediaExtract({
          rawInput,
          movidyUrlParam,
          gnulaUrlParam,
          vestUrlParam,
          directPlaybackUrlParam,
          resolverType,
          preferLang,
          sourceLangParam,
          sourceCategoryParam,
          titleHint,
          origTitleHint,
          yearParam,
          mediaTypeParam,
          tmdbIdParam,
          seasonParam,
          episodeParam,
          episodeTitleHint,
          isSandboxedFrame,
          forceExtract: effectiveForceExtract,
          moreSources: forceExtract && req.query.moreSources === '1',
          excludeUrls,
          directOnly,
          skipSubtitlesWait,
          cacheKey,
          rankCandidateTracks: deps.rankCandidateTracks,
          setCache,
          sendOk,
          sendUnavailable: sendJsonStatus,
        });
        if (outcome) return outcome;

        const skipSportsFallback = shouldSkipExternalSportsFallback({
          mediaTypeParam,
          tmdbIdParam,
          resolverType,
          rawInput,
          movidyUrlParam,
          gnulaUrlParam,
          vestUrlParam,
          directPlaybackUrlParam,
          isVestUrl: isVestMirrorUrl(rawInput) || isVestMirrorUrl(vestUrlParam),
        });

        if (rawInput && !skipSportsFallback) {
          await handleExternalSportsExtract({
            rawInput,
            resolverType,
            preferLang,
            titleHint,
            cacheKey,
            setCache,
            sendOk,
            sendJsonStatus,
          });
          if (outcome) return outcome;
        }

        return {
          ok: false,
          status: 503,
          body: {
            success: false,
            code: 'SOURCE_UNCONFIRMED',
            retryable: true,
            canUseCloudBrowser: false,
            error: 'No hemos encontrado un enlace activo ahora mismo. Prueba otra versión o inténtalo de nuevo.',
          },
        };
      } catch (err) {
        const errName = (err as { name?: string })?.name || '';
        const isAbortOrTimeout =
          errName === 'AbortError' ||
          errName === 'TimeoutError' ||
          /aborted|timeout/i.test(String((err as { message?: string })?.message || ''));
        if (isAbortOrTimeout) {
          logger.debug({ tmdbIdParam, mediaTypeParam, titleHint }, 'extract_stream_timeout');
          return {
            ok: false,
            status: 504,
            body: {
              success: false,
              code: 'SOURCE_SEARCH_TIMEOUT',
              retryable: true,
              canUseCloudBrowser: false,
              error: 'La búsqueda de fuentes agotó el tiempo de espera. No significa que el contenido no esté disponible.',
            },
          };
        }
        logger.error({ err, tmdbIdParam, mediaTypeParam, titleHint }, 'extract_stream_error');
        return {
          ok: false,
          status: 502,
          body: {
            success: false,
            canUseCloudBrowser: false,
            error: 'Esta señal no responde de forma estable en este momento.',
          },
        };
      }
    };

    const extractPromise = runExtraction();
    let deadlineTimer: ReturnType<typeof setTimeout> | null = null;
    const timeoutOutcome: CoalescedExtractOutcome = {
      ok: false,
      status: 504,
      body: { success:false,code:'SOURCE_SEARCH_TIMEOUT',retryable:true,canUseCloudBrowser:false,error:'La búsqueda de fuentes agotó el tiempo de espera. Puedes reintentar.' },
    };
    // Joined requests must share the same bounded result, not wait indefinitely.
    const boundedExtraction = Promise.race([
      extractPromise,
      new Promise<CoalescedExtractOutcome>(resolve=>{
        deadlineTimer=setTimeout(()=>resolve(timeoutOutcome),requestDeadlineMs);
      }),
    ]);
    if(!effectiveForceExtract) {
      inFlightExtractMap.set(coalesceKey, boundedExtraction);
      if (canonicalCoalesceKey) inFlightExtractMap.set(canonicalCoalesceKey, boundedExtraction);
    }
    // Cleanup belongs to the job, not the HTTP response, which may return 202 early.
    const cleanupSearch = (outcome?: CoalescedExtractOutcome) => {
      if (deadlineTimer) clearTimeout(deadlineTimer);
      if (!forceExtract && inFlightExtractMap.get(coalesceKey) === boundedExtraction) inFlightExtractMap.delete(coalesceKey);
      if (!forceExtract && canonicalCoalesceKey && inFlightExtractMap.get(canonicalCoalesceKey) === boundedExtraction) {
        inFlightExtractMap.delete(canonicalCoalesceKey);
      }
      // Preserve terminal errors between HTTP polls. A fresh attempt gets a new
      // pollId, but a delayed poll must never launch a duplicate search.
      if (polling && pollKey && !outcome && pollJobs.get(pollKey) === boundedExtraction) {
        pollJobs.delete(pollKey);
      }
    };
    void boundedExtraction.then(cleanupSearch, () => cleanupSearch());
    if(polling){pollJobs.set(pollKey,boundedExtraction);return replyToSearch(boundedExtraction);}
    try {
      const finalOutcome = await boundedExtraction;
      if (finalOutcome.ok) {
        logger.info(
          {
            tmdbId: tmdbIdParam || undefined,
            mediaType: mediaTypeParam,
            title: titleHint || undefined,
            season: seasonParam || undefined,
            episode: episodeParam || undefined,
            mode: finalOutcome.payload.mode,
            resolvedLang: finalOutcome.payload.resolvedLang,
            hasStreamUrl: Boolean(finalOutcome.payload.streamUrl),
            trackCount: finalOutcome.payload.tracks?.length || 0,
          },
          'extract_stream_completed'
        );
        return res.json(formatResp(req, finalOutcome.payload));
      }
      logger.warn(
        {
          status: finalOutcome.status,
          tmdbId: tmdbIdParam || undefined,
          mediaType: mediaTypeParam,
          title: titleHint || undefined,
          season: seasonParam || undefined,
          episode: episodeParam || undefined,
          hasRawUrl: Boolean(rawInput),
          error: (finalOutcome.body as { error?: string })?.error,
        },
        'extract_stream_failed'
      );
      return res.status(finalOutcome.status).json(finalOutcome.body);
    } finally {
      if (deadlineTimer) clearTimeout(deadlineTimer);
      if (!forceExtract && inFlightExtractMap.get(coalesceKey) === boundedExtraction) {
        inFlightExtractMap.delete(coalesceKey);
      }
      if (!forceExtract && canonicalCoalesceKey && inFlightExtractMap.get(canonicalCoalesceKey) === boundedExtraction) {
        inFlightExtractMap.delete(canonicalCoalesceKey);
      }
    }
  });

  app.post('/api/stream/diagnose', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      url?: unknown;
      rawSourceUrl?: unknown;
    };
    const rawCandidate = String(body.rawSourceUrl || body.url || '').trim();
    if (!rawCandidate) {
      return res.status(400).json({ success: false, error: 'Missing url' });
    }
    let effectiveTarget = rawCandidate;
    if (/^\/api\/providers\/(?:vod|series-stream|live)\//i.test(rawCandidate)) {
      const startedProv = Date.now();
      try {
        const { probeProviderStreamAlive } = await import('../services/providers/xtreamMultiProviderService.ts');
        const alive = await probeProviderStreamAlive(rawCandidate);
        const latencyMs = Date.now() - startedProv;
        const isMkvOrAvi = /\.(?:mkv|avi)(?:$|\?)/i.test(rawCandidate);
        return res.json({
          success: true,
          reachable: alive,
          httpStatus: alive ? 200 : 503,
          latencyMs,
          hasVideoCodec: alive,
          hasAudioCodec: alive,
          diagnosisCode: !alive
            ? 'upstream_offline'
            : isMkvOrAvi
            ? 'container_remux_risk'
            : 'healthy',
          recommendationEs: !alive
            ? 'El proveedor no respondió para esta fuente. Cambia automáticamente a un espejo alternativo.'
            : isMkvOrAvi
            ? `Proveedor operativo (${latencyMs} ms), pero el contenedor MKV/AVI puede requerir remux o un espejo HLS en móvil.`
            : `Proveedor operativo (${latencyMs} ms).`,
        });
      } catch {
        return res.json({
          success: true,
          reachable: false,
          httpStatus: 0,
          latencyMs: Date.now() - startedProv,
          diagnosisCode: 'network_unreachable',
          recommendationEs: 'No se pudo comprobar el proveedor remoto. Prueba otra fuente.',
        });
      }
    }
    if (/^\/api\/(?:hls-proxy|ts-proxy)/i.test(rawCandidate)) {
      try {
        const parsedProxy = new URL(rawCandidate, 'http://localhost');
        const unwrappedUrl = String(parsedProxy.searchParams.get('url') || '').trim();
        if (unwrappedUrl && /^https?:\/\//i.test(unwrappedUrl)) {
          effectiveTarget = unwrappedUrl;
        }
      } catch {
        // fallback to local_proxy response below
      }
    }
    if (effectiveTarget.startsWith('/api/')) {
      return res.json({
        success: true,
        reachable: true,
        httpStatus: 200,
        latencyMs: 12,
        diagnosisCode: 'local_proxy',
        recommendationEs: 'La señal pasa por el proxy local de RiffanTV. Si falla, cambia a otro servidor debajo del vídeo.',
      });
    }
    const { assertSafeProxyUrl } = await import('../utils/ssrfGuard.ts');
    try {
      await assertSafeProxyUrl(effectiveTarget);
    } catch {
      return res.status(400).json({
        success: false,
        diagnosisCode: 'blocked_origin',
        recommendationEs: 'Origen bloqueado por seguridad de red.',
      });
    }
    const started = Date.now();
    try {
      const { streamingFetch } = await import('../utils/tlsFetch.ts');
      const probeRes = await streamingFetch(effectiveTarget, {
        method: 'GET',
        headers: { Range: 'bytes=0-4095', 'User-Agent': 'VLC/3.0.20 LibVLC/3.0.20' },
        // #11: sondeo de fuente secundaria en la franja 2.5–3.5s (antes 5500ms).
        timeoutMs: SECONDARY_SOURCE_PROBE_TIMEOUT_MS,
      });
      const latencyMs = Date.now() - started;
      const contentType = String(probeRes.headers.get('content-type') || '').toLowerCase();
      let hasVideoCodec = true;
      let hasAudioCodec = true;
      let sampleText = '';
      if (contentType.includes('mpegurl') || /\.m3u8(\?|$)/i.test(effectiveTarget)) {
        sampleText = await probeRes.text().catch(() => '');
        if (/CODECS=/i.test(sampleText) && !/avc1|hev1|hvc1|av01|vp09/i.test(sampleText)) {
          hasVideoCodec = false;
        }
        if (/CODECS=/i.test(sampleText) && !/mp4a|ac-3|ec-3|opus|flac/i.test(sampleText)) {
          hasAudioCodec = false;
        }
      } else {
        void probeRes.body?.cancel().catch(() => {});
      }

      const httpStatus = probeRes.status;
      let diagnosisCode = 'healthy';
      let recommendationEs = `Señal operativa (${httpStatus} · ${latencyMs} ms).`;
      if (httpStatus === 403 || httpStatus === 401) {
        diagnosisCode = 'geo_or_token_denied';
        recommendationEs = 'El servidor origen devolvió 403/401 (enlace caducado o bloqueo geográfico). Prueba otra fuente.';
        quarantineVodSourceUrl(effectiveTarget, diagnosisCode);
      } else if (httpStatus >= 500 || httpStatus === 404) {
        diagnosisCode = 'upstream_offline';
        recommendationEs = `El servidor remoto devolvió HTTP ${httpStatus}. Cambia al siguiente canal espejo.`;
        quarantineVodSourceUrl(effectiveTarget, `http_${httpStatus}`);
      } else if (!hasVideoCodec) {
        diagnosisCode = 'audio_only_codec';
        recommendationEs = 'El manifiesto no anuncia pista de vídeo (solo audio/HEVC no soportado). Cambia de señal.';
        quarantineVodSourceUrl(effectiveTarget, diagnosisCode);
      } else if (latencyMs > 3000) {
        diagnosisCode = 'high_latency';
        recommendationEs = `Respuesta lenta (${latencyMs} ms). Recomendado cambiar a un espejo más rápido.`;
      }

      return res.json({
        success: true,
        reachable: httpStatus >= 200 && httpStatus < 400,
        httpStatus,
        latencyMs,
        contentType,
        hasVideoCodec,
        hasAudioCodec,
        diagnosisCode,
        recommendationEs,
      });
    } catch (err) {
      const latencyMs = Date.now() - started;
      const msg = String((err as Error)?.message || '');
      const isTimeout = /timeout|abort/i.test(msg);
      quarantineVodSourceUrl(effectiveTarget, isTimeout ? 'timeout' : 'network_unreachable');
      return res.json({
        success: true,
        reachable: false,
        httpStatus: 0,
        latencyMs,
        diagnosisCode: isTimeout ? 'timeout' : 'network_unreachable',
        recommendationEs: isTimeout
          ? 'Tiempo de espera agotado (>5.5s). El servidor está saturado; conmutando a señal alternativa.'
          : 'No se pudo conectar con el servidor de streaming. Selecciona otro canal.',
      });
    }
  });
}
