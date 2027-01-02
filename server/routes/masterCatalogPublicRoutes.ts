/**
 * @module server/routes/masterCatalogPublicRoutes
 * @description Ultra-fast Redis-v1 (`riffantv:v1:...`) backed public API routes for catalog,
 * search, sports, EPG, provider status, sub-50ms signal selection, and player telemetry (`playback_metrics`).
 */
import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler, createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';
import { sendCatalogJson } from './catalogCacheHeaders.ts';
import { buildCursorPage, buildLinkNextHeader, resolveCursorPage } from './catalogCursor.ts';
import {
  getMasterSeriesHierarchy,
  insertPlaybackMetric,
  listActiveEpgPrograms,
  listMasterChannels,
  listMasterMovies,
  listMasterProviders,
  listMasterSeries,
  listMasterSportsEvents,
} from '../db/masterCatalogRepository.ts';
import {
  getOrRevalidateV1,
  REDIS_V1_KEYS,
  REDIS_V1_TTL_SECONDS,
} from '../services/redisCatalogCache.ts';
import {
  normalizeSignalDeviceProfile,
  selectBestSignalWithBackups,
} from '../services/signalScoringEngine.ts';
import { channelHealthMonitor } from '../services/channelHealthMonitor.ts';
import { MOVISTAR_LALIGA_CHANNEL_ID } from '../services/streamWarmupService.ts';
import { executeUniversalSearch } from '../services/universalSearchService.ts';

const playbackTelemetrySchema = z.object({
  sampleId: z.string().trim().min(1).max(80).optional(),
  uid: z.string().trim().max(80).nullable().optional(),
  platform: z.string().trim().max(32).optional().default('web'),
  deviceProfile: z.string().trim().max(32).optional(),
  vertical: z.string().trim().max(32).optional().default('tv'),
  entityType: z.enum(['channel', 'movie', 'episode', 'sports_event']).optional().default('channel'),
  entityId: z.string().trim().max(128).nullable().optional(),
  channelId: z.string().trim().max(96).nullable().optional(),
  sourceId: z.string().trim().max(128).nullable().optional(),
  sourceUrl: z.string().trim().max(1024).nullable().optional(),
  ttffMs: z.number().finite().min(0).max(60_000).optional(),
  startupMs: z.number().finite().min(0).max(60_000),
  rebufferCount: z.number().int().min(0).max(200).optional().default(0),
  rebufferMs: z.number().int().min(0).max(600_000).optional().default(0),
  bitrateKbps: z.number().int().min(0).max(200_000).nullable().optional(),
  resolution: z.string().trim().max(32).nullable().optional(),
  failoverUsed: z.boolean().optional().default(false),
  failed: z.boolean().optional().default(false),
  errorCode: z.string().trim().max(80).nullable().optional(),
});

export function registerMasterCatalogPublicRoutes(app: Express): void {
  const telemetryLimiter = createSlidingWindowRateLimiter({
    maxRequests: 120,
    windowMs: 60_000,
    keyPrefix: 'v1-playback-telemetry',
  });

  // 1. Personalized Home (TTL: 5 min SWR)
  app.get(
    '/api/v1/catalog/home',
    asyncHandler(async (req: Request, res: Response) => {
      const uid = String(req.headers['x-riffan-user-id'] || req.query.uid || 'anon').trim().slice(0, 64) || 'anon';
      const device = normalizeSignalDeviceProfile(String(req.query.device || ''), String(req.headers['user-agent'] || ''));
      const result = await getOrRevalidateV1({
        key: REDIS_V1_KEYS.home(`shared:${device}`),
        ttlSeconds: REDIS_V1_TTL_SECONDS.homePersonalized,
        fetcher: async () => {
          const [channels, movies, series, sports, dial54] = await Promise.all([
            listMasterChannels({ limit: 30 }),
            listMasterMovies({ limit: 20, skipCount: true }),
            listMasterSeries({ limit: 20, skipCount: true }),
            listMasterSportsEvents({ limit: 15 }),
            selectBestSignalWithBackups(MOVISTAR_LALIGA_CHANNEL_ID, device),
          ]);
          return {
            uid,
            device,
            priorityOneDial54: dial54,
            channels,
            movies: movies.items,
            series: series.items,
            sportsEvents: sports,
            generatedAt: Date.now(),
          };
        },
      });
      res.setHeader('X-Cache-Status', result.cacheStatus);
      res.setHeader('X-Cache-Key', result.key);
      res.json({ ok: true, cacheStatus: result.cacheStatus, latencyMs: result.latencyMs, ...result.data });
    })
  );

  // 2. Movies Catalog (TTL: 30 min SWR) — soporta paginación por cursor opcional (?cursor=&limit=)
  app.get(
    '/api/v1/catalog/movies',
    asyncHandler(async (req: Request, res: Response) => {
      const page = resolveCursorPage(req.query as Record<string, unknown>, {
        defaultLimit: 40,
        minLimit: 5,
        maxLimit: 100,
      });
      const limit = page.limit;
      const offset = page.offset;
      const scope = `p${offset}_l${limit}`;
      const result = await getOrRevalidateV1({
        key: REDIS_V1_KEYS.moviesCatalog(scope),
        ttlSeconds: REDIS_V1_TTL_SECONDS.moviesCatalog,
        fetcher: () => listMasterMovies({ limit, offset }),
      });
      res.setHeader('X-Cache-Status', result.cacheStatus);
      const cursorPage = buildCursorPage(result.data.items, limit, offset + limit);
      const nextLink = cursorPage.nextCursor
        ? buildLinkNextHeader('/api/v1/catalog/movies', { cursor: cursorPage.nextCursor, limit })
        : null;
      if (nextLink) res.setHeader('Link', nextLink);
      const payload = {
        ok: true,
        cacheStatus: result.cacheStatus,
        latencyMs: result.latencyMs,
        ...result.data,
        ...(cursorPage.nextCursor
          ? { nextCursor: cursorPage.nextCursor, hasMore: true }
          : { hasMore: false }),
      };
      sendCatalogJson(req, res, payload);
    })
  );

  // 3. Series & Episodes (TTL: 30 min SWR) — soporta paginación por cursor opcional (?cursor=&limit=)
  app.get(
    '/api/v1/catalog/series',
    asyncHandler(async (req: Request, res: Response) => {
      const page = resolveCursorPage(req.query as Record<string, unknown>, {
        defaultLimit: 40,
        minLimit: 5,
        maxLimit: 100,
      });
      const limit = page.limit;
      const offset = page.offset;
      const scope = `p${offset}_l${limit}`;
      const result = await getOrRevalidateV1({
        key: REDIS_V1_KEYS.seriesCatalog(scope),
        ttlSeconds: REDIS_V1_TTL_SECONDS.seriesAndEpisodes,
        fetcher: () => listMasterSeries({ limit, offset }),
      });
      res.setHeader('X-Cache-Status', result.cacheStatus);
      const cursorPage = buildCursorPage(result.data.items, limit, offset + limit);
      const nextLink = cursorPage.nextCursor
        ? buildLinkNextHeader('/api/v1/catalog/series', { cursor: cursorPage.nextCursor, limit })
        : null;
      if (nextLink) res.setHeader('Link', nextLink);
      const payload = {
        ok: true,
        cacheStatus: result.cacheStatus,
        latencyMs: result.latencyMs,
        ...result.data,
        ...(cursorPage.nextCursor
          ? { nextCursor: cursorPage.nextCursor, hasMore: true }
          : { hasMore: false }),
      };
      sendCatalogJson(req, res, payload);
    })
  );

  app.get(
    '/api/v1/catalog/series/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const seriesId = String(req.params.id || '').trim();
      const result = await getOrRevalidateV1({
        key: REDIS_V1_KEYS.seriesEpisodes(seriesId),
        ttlSeconds: REDIS_V1_TTL_SECONDS.seriesAndEpisodes,
        fetcher: () => getMasterSeriesHierarchy(seriesId),
      });
      if (!result.data.series) {
        res.status(404).json({ ok: false, error: 'Serie no encontrada.' });
        return;
      }
      res.setHeader('X-Cache-Status', result.cacheStatus);
      res.json({ ok: true, cacheStatus: result.cacheStatus, latencyMs: result.latencyMs, ...result.data });
    })
  );

  // 4. Available & Ordered Channels (TTL: 2 min SWR)
  app.get(
    '/api/v1/catalog/channels',
    asyncHandler(async (req: Request, res: Response) => {
      const device = normalizeSignalDeviceProfile(String(req.query.device || ''), String(req.headers['user-agent'] || ''));
      const category = String(req.query.category || 'all').trim();
      const result = await getOrRevalidateV1({
        key: REDIS_V1_KEYS.channelsOrdered(`${device}:${category}`),
        ttlSeconds: REDIS_V1_TTL_SECONDS.channelsOrdered,
        fetcher: () => listMasterChannels({ category, limit: 300 }),
      });
      res.setHeader('X-Cache-Status', result.cacheStatus);
      res.json({
        ok: true,
        device,
        cacheStatus: result.cacheStatus,
        latencyMs: result.latencyMs,
        count: result.data.length,
        channels: result.data,
      });
    })
  );

  // 5. Unified Progressive Search (delegates to universalSearchService; never cuts off external sources or caches incomplete hits)
  app.get(
    '/api/v1/catalog/search',
    asyncHandler(async (req: Request, res: Response) => {
      const q = String(req.query.q || '').trim().slice(0, 120);
      if (q.length < 2) {
        res.setHeader('Cache-Control', 'no-store');
        res.json({
          ok: true,
          q,
          complete: true,
          degradedSources: [],
          movies: [],
          series: [],
          channels: [],
          latencyMs: 0,
        });
        return;
      }

      const rawPhase = String(req.query.phase || 'full').toLowerCase().trim();
      const phase = rawPhase === 'fast' ? 'fast' : 'full';
      const limit = Math.max(6, Math.min(40, parseInt(String(req.query.limit || '24'), 10) || 24));
      const lang = String(req.query.lang || 'es').toLowerCase() === 'en' ? 'en' : 'es';

      const searchRes = await executeUniversalSearch({
        query: q,
        type: 'all',
        lang,
        phase,
        limit,
      });

      const movies = searchRes.movies.map((m) => ({
        id: m.id,
        tmdbId: m.tmdbId ?? null,
        imdbId: m.imdbId ?? null,
        title: m.title,
        originalTitle: m.originalTitle || m.title,
        altTitle: m.altTitle ?? null,
        alternativeTitles: m.alternativeTitles ?? [],
        year: /^\d{4}$/.test(String(m.year || '')) ? Number(m.year) : null,
        releaseDate: m.releaseDate ?? null,
        overview: m.overview || '',
        posterUrl: m.poster || null,
        backdropUrl: m.backdrop || m.poster || null,
        rating: Number.parseFloat(String(m.rating || '0')) || 0,
        popularity: Number(m.popularity || 0),
        languages: m.languages,
        movidyUrl: m.movidyUrl,
        gnulaUrl: m.gnulaUrl,
        vestUrl: m.vestUrl,
        directPlaybackUrl: m.directPlaybackUrl,
        is4k: m.is4k,
        quality: m.quality,
        platform: m.platform,
        availabilityStatus: m.availabilityStatus,
        playableSources: m.playableSources,
        catalogSources: m.catalogSources,
      }));

      const series = searchRes.series.map((s) => ({
        id: s.id,
        tmdbId: s.tmdbId ?? null,
        imdbId: s.imdbId ?? null,
        title: s.title,
        originalTitle: s.originalTitle || s.title,
        altTitle: s.altTitle ?? null,
        alternativeTitles: s.alternativeTitles ?? [],
        year: /^\d{4}$/.test(String(s.year || '')) ? Number(s.year) : null,
        releaseDate: s.releaseDate ?? null,
        overview: s.overview || '',
        posterUrl: s.poster || null,
        backdropUrl: s.backdrop || s.poster || null,
        rating: Number.parseFloat(String(s.rating || '0')) || 0,
        popularity: Number(s.popularity || 0),
        languages: s.languages,
        movidyUrl: s.movidyUrl,
        gnulaUrl: s.gnulaUrl,
        vestUrl: s.vestUrl,
        xtreamProviderId: s.xtreamProviderId,
        xtreamSeriesId: s.xtreamSeriesId,
        is4k: s.is4k,
        quality: s.quality,
        platform: s.platform,
        availabilityStatus: s.availabilityStatus,
        playableSources: s.playableSources,
        catalogSources: s.catalogSources,
      }));

      res.setHeader('X-Cache-Status', searchRes.cached ? 'HIT' : 'MISS');
      res.setHeader('X-Search-Complete', searchRes.complete ? 'complete' : 'partial');
      res.setHeader(
        'Cache-Control',
        searchRes.cacheable ? 'public, max-age=60, stale-while-revalidate=120' : 'no-store'
      );
      res.json({
        ok: true,
        q,
        phase: searchRes.phase,
        complete: searchRes.complete,
        degradedSources: searchRes.degradedSources,
        pendingSources: searchRes.pendingSources,
        cacheStatus: searchRes.cached ? 'HIT' : 'MISS',
        latencyMs: searchRes.elapsedMs,
        movies,
        series,
        channels: searchRes.live,
      });
    })
  );

  // 6. Live Sports & Active Sports Signals (TTL: 15 s SWR)
  app.get(
    '/api/v1/sports/live',
    asyncHandler(async (_req: Request, res: Response) => {
      const result = await getOrRevalidateV1({
        key: REDIS_V1_KEYS.sportsLive('today'),
        ttlSeconds: REDIS_V1_TTL_SECONDS.sportsLiveMatches,
        fetcher: () => listMasterSportsEvents({ limit: 60 }),
      });
      res.setHeader('X-Cache-Status', result.cacheStatus);
      res.json({
        ok: true,
        cacheStatus: result.cacheStatus,
        latencyMs: result.latencyMs,
        count: result.data.length,
        events: result.data,
      });
    })
  );

  app.get(
    '/api/v1/sports/signals',
    asyncHandler(async (req: Request, res: Response) => {
      const device = normalizeSignalDeviceProfile(String(req.query.device || ''), String(req.headers['user-agent'] || ''));
      const result = await getOrRevalidateV1({
        key: REDIS_V1_KEYS.sportsSignals(device),
        ttlSeconds: REDIS_V1_TTL_SECONDS.sportsSignals,
        fetcher: async () => {
          const sportsChannelIds = [
            MOVISTAR_LALIGA_CHANNEL_ID,
            'dazn-laliga',
            'mplus-champions',
            'mplus-vamos',
            'dazn-1',
            'dazn-f1',
          ];
          const selections = await Promise.all(
            sportsChannelIds.map((id) => selectBestSignalWithBackups(id, device))
          );
          return selections.filter((s) => s.best !== null);
        },
      });
      res.setHeader('X-Cache-Status', result.cacheStatus);
      res.json({
        ok: true,
        device,
        cacheStatus: result.cacheStatus,
        latencyMs: result.latencyMs,
        signals: result.data,
      });
    })
  );

  // 7. Providers Status (TTL: 30 s SWR)
  app.get(
    '/api/v1/providers/status',
    asyncHandler(async (_req: Request, res: Response) => {
      const result = await getOrRevalidateV1({
        key: REDIS_V1_KEYS.providersStatus(),
        ttlSeconds: REDIS_V1_TTL_SECONDS.providersStatus,
        fetcher: async () => {
          const list = await listMasterProviders();
          return list.map((p) => ({
            id: p.id,
            kind: p.kind,
            name: p.name,
            enabled: p.enabled,
            healthStatus: p.healthStatus,
            healthScore: p.healthScore,
            maxConcurrency: p.maxConcurrency,
            rateLimitRpm: p.rateLimitRpm,
          }));
        },
      });
      res.setHeader('X-Cache-Status', result.cacheStatus);
      res.json({ ok: true, cacheStatus: result.cacheStatus, latencyMs: result.latencyMs, providers: result.data });
    })
  );

  // 8. Active EPG Guide (TTL: 10 min SWR) — soporta paginación por cursor opcional (?cursor=&limit=)
  app.get(
    '/api/v1/epg/active',
    asyncHandler(async (req: Request, res: Response) => {
      const channelId = req.query.channelId ? String(req.query.channelId).trim() : undefined;
      const page = resolveCursorPage(req.query as Record<string, unknown>, {
        defaultLimit: 160,
        minLimit: 10,
        maxLimit: 400,
      });
      const limit = page.limit;
      const offset = page.offset;
      const result = await getOrRevalidateV1({
        // Sin cursor: clave histórica 'all'/'<channelId>' (caché compartida intacta).
        key: REDIS_V1_KEYS.epgActive(
          page.cursor === undefined
            ? channelId || 'all'
            : `${channelId || 'all'}|o${offset}_l${limit}`
        ),
        ttlSeconds: REDIS_V1_TTL_SECONDS.epgActive,
        fetcher: () =>
          listActiveEpgPrograms({ channelId, windowHours: 12, limit: Math.min(400, offset + limit) }),
      });
      res.setHeader('X-Cache-Status', result.cacheStatus);
      const items = page.cursor === undefined ? result.data : result.data.slice(offset, offset + limit);
      const cursorPage = buildCursorPage(items, limit, offset + limit);
      const nextLink = cursorPage.nextCursor
        ? buildLinkNextHeader('/api/v1/epg/active', {
            ...(channelId ? { channelId } : {}),
            cursor: cursorPage.nextCursor,
            limit,
          })
        : null;
      if (nextLink) res.setHeader('Link', nextLink);
      const payload = {
        ok: true,
        cacheStatus: result.cacheStatus,
        latencyMs: result.latencyMs,
        count: items.length,
        programs: items,
        ...(cursorPage.nextCursor
          ? { nextCursor: cursorPage.nextCursor, hasMore: true }
          : { hasMore: false }),
      };
      if (page.cursor === undefined) {
        // Compatibilidad total con clientes antiguos: sin nextCursor/hasMore nuevos.
        res.json({
          ok: true,
          cacheStatus: result.cacheStatus,
          latencyMs: result.latencyMs,
          count: result.data.length,
          programs: result.data,
        });
        return;
      }
      sendCatalogJson(req, res, payload);
    })
  );

  // 9. Intelligent Signal Selection (< 50 ms from Redis) + Backup Queue for Silent Failover
  app.get(
    '/api/v1/signals/select/:channelId',
    asyncHandler(async (req: Request, res: Response) => {
      const channelId = String(req.params.channelId || '').trim().toLowerCase();
      const device = normalizeSignalDeviceProfile(
        String(req.query.device || req.query.platform || ''),
        String(req.headers['user-agent'] || '')
      );
      const excludeUrl = typeof req.query.excludeUrl === 'string' ? req.query.excludeUrl.trim() : undefined;
      const selection = await selectBestSignalWithBackups(channelId, device, { excludeUrl });
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Signal-Latency-Ms', String(selection.selectionLatencyMs));
      res.json({ ok: true, ...selection });
    })
  );

  // 10. Real Player Playback Metrics ingestion
  app.post(
    '/api/v1/telemetry/playback',
    telemetryLimiter,
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = playbackTelemetrySchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ ok: false, error: 'Payload de telemetría inválido.' });
        return;
      }
      const d = parsed.data;
      const sampleId = d.sampleId || `pm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const ok = await insertPlaybackMetric({
        ...d,
        sampleId,
        deviceProfile: normalizeSignalDeviceProfile(d.deviceProfile || d.platform, String(req.headers['user-agent'] || '')),
      });
      if (d.sourceUrl) {
        channelHealthMonitor.recordPlaybackFeedback(d.sourceUrl, {
          startupMs: d.ttffMs ?? d.startupMs,
          rebufferCount: d.rebufferCount,
          failed: d.failed,
        });
      }
      res.status(202).json({ ok: true, persisted: ok, sampleId });
    })
  );
}
