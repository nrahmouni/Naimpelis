/**
 * @module server/routes/masterCatalogPublicRoutes
 * @description Ultra-fast Redis-v1 (`riffantv:v1:...`) backed public API routes for catalog,
 * search, sports, EPG, provider status, sub-50ms signal selection, and player telemetry (`playback_metrics`).
 */
import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler, createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';
import {
  getMasterSeriesHierarchy,
  insertPlaybackMetric,
  listActiveEpgPrograms,
  listMasterChannels,
  listMasterMovies,
  listMasterProviders,
  listMasterSeries,
  listMasterSportsEvents,
  searchMasterCatalog,
  upsertMasterMovie,
  upsertMasterSeries,
  type MasterMovieRecord,
  type MasterSeriesRecord,
} from '../db/masterCatalogRepository.ts';
import { fetchTmdbJson } from '../services/tmdbService.ts';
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
import { searchIndexedCatalog } from '../services/catalogRefreshService.ts';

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

  // 2. Movies Catalog (TTL: 30 min SWR)
  app.get(
    '/api/v1/catalog/movies',
    asyncHandler(async (req: Request, res: Response) => {
      const limit = Math.max(5, Math.min(100, Number(req.query.limit) || 40));
      const offset = Math.max(0, Number(req.query.offset) || 0);
      const scope = `p${offset}_l${limit}`;
      const result = await getOrRevalidateV1({
        key: REDIS_V1_KEYS.moviesCatalog(scope),
        ttlSeconds: REDIS_V1_TTL_SECONDS.moviesCatalog,
        fetcher: () => listMasterMovies({ limit, offset }),
      });
      res.setHeader('X-Cache-Status', result.cacheStatus);
      res.json({ ok: true, cacheStatus: result.cacheStatus, latencyMs: result.latencyMs, ...result.data });
    })
  );

  // 3. Series & Episodes (TTL: 30 min SWR)
  app.get(
    '/api/v1/catalog/series',
    asyncHandler(async (req: Request, res: Response) => {
      const limit = Math.max(5, Math.min(100, Number(req.query.limit) || 40));
      const offset = Math.max(0, Number(req.query.offset) || 0);
      const scope = `p${offset}_l${limit}`;
      const result = await getOrRevalidateV1({
        key: REDIS_V1_KEYS.seriesCatalog(scope),
        ttlSeconds: REDIS_V1_TTL_SECONDS.seriesAndEpisodes,
        fetcher: () => listMasterSeries({ limit, offset }),
      });
      res.setHeader('X-Cache-Status', result.cacheStatus);
      res.json({ ok: true, cacheStatus: result.cacheStatus, latencyMs: result.latencyMs, ...result.data });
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

  // 5. Fast Unified Search (< 100 ms from Redis/PG, automatic TMDB fallback + write-through on sparse misses)
  app.get(
    '/api/v1/catalog/search',
    asyncHandler(async (req: Request, res: Response) => {
      const q = String(req.query.q || '').trim().slice(0, 120);
      if (q.length < 2) {
        res.json({ ok: true, q, movies: [], series: [], channels: [], latencyMs: 0 });
        return;
      }
      const result = await getOrRevalidateV1({
        key: REDIS_V1_KEYS.search(q),
        ttlSeconds: REDIS_V1_TTL_SECONDS.searchQuery,
        fetcher: async () => {
          const local = await searchMasterCatalog(q, 25);
          const nowInit = Date.now();
          const indexedMovies = searchIndexedCatalog(q, { mediaType: 'movie', limit: 12 });
          const indexedSeries = searchIndexedCatalog(q, { mediaType: 'tv', limit: 12 });

          const mergedLocalMovies: MasterMovieRecord[] = [...local.movies];
          const seenLocalMovieTmdb = new Set(
            mergedLocalMovies.map((m) => m.tmdbId).filter((id): id is number => Boolean(id))
          );
          const seenLocalMovieTitle = new Set(
            mergedLocalMovies.map((m) => m.title.toLowerCase().trim())
          );
          for (const entry of indexedMovies) {
            const tmdbId = Number(entry.tmdbId || 0) || null;
            const normTitle = String(entry.title || '').toLowerCase().trim();
            if (!normTitle) continue;
            if ((tmdbId && seenLocalMovieTmdb.has(tmdbId)) || seenLocalMovieTitle.has(normTitle)) continue;
            if (tmdbId) seenLocalMovieTmdb.add(tmdbId);
            seenLocalMovieTitle.add(normTitle);
            const yearNum = parseInt(String(entry.year || ''), 10);
            mergedLocalMovies.push({
              id: entry.id || (tmdbId ? `mov_tmdb_${tmdbId}` : `mov_idx_${mergedLocalMovies.length}`),
              externalId: tmdbId ? `tmdb:${tmdbId}` : entry.id,
              tmdbId,
              canonicalSlug: tmdbId ? `movie-${tmdbId}` : entry.id,
              dedupeHash: tmdbId ? `tmdb-${tmdbId}` : entry.id,
              title: entry.title,
              originalTitle: entry.originalTitle || entry.title,
              normalizedTitle: normTitle,
              year: Number.isFinite(yearNum) ? yearNum : null,
              overview: entry.overview || '',
              posterUrl: entry.poster || null,
              backdropUrl: entry.backdrop || entry.poster || null,
              popularity: Number(entry.popularity || 0),
              rating: parseFloat(String(entry.rating || '0')) || 0,
              runtimeMin: null,
              genres: [],
              languages: Array.isArray(entry.languages) && entry.languages.length > 0 ? entry.languages : ['ES'],
              audioTracks: [],
              aiEnriched: false,
              isActive: true,
              mergedIntoId: null,
              metadata: {},
              createdAt: nowInit,
              updatedAt: nowInit,
            });
          }

          const mergedLocalSeries: MasterSeriesRecord[] = [...local.series];
          const seenLocalSeriesTmdb = new Set(
            mergedLocalSeries.map((s) => s.tmdbId).filter((id): id is number => Boolean(id))
          );
          const seenLocalSeriesTitle = new Set(
            mergedLocalSeries.map((s) => s.title.toLowerCase().trim())
          );
          for (const entry of indexedSeries) {
            const tmdbId = Number(entry.tmdbId || 0) || null;
            const normTitle = String(entry.title || '').toLowerCase().trim();
            if (!normTitle) continue;
            if ((tmdbId && seenLocalSeriesTmdb.has(tmdbId)) || seenLocalSeriesTitle.has(normTitle)) continue;
            if (tmdbId) seenLocalSeriesTmdb.add(tmdbId);
            seenLocalSeriesTitle.add(normTitle);
            const yearNum = parseInt(String(entry.year || ''), 10);
            mergedLocalSeries.push({
              id: entry.id || (tmdbId ? `ser_tmdb_${tmdbId}` : `ser_idx_${mergedLocalSeries.length}`),
              externalId: tmdbId ? `tmdb:${tmdbId}` : entry.id,
              tmdbId,
              canonicalSlug: tmdbId ? `series-${tmdbId}` : entry.id,
              dedupeHash: tmdbId ? `tmdb-${tmdbId}` : entry.id,
              title: entry.title,
              originalTitle: entry.originalTitle || entry.title,
              normalizedTitle: normTitle,
              year: Number.isFinite(yearNum) ? yearNum : null,
              overview: entry.overview || '',
              posterUrl: entry.poster || null,
              backdropUrl: entry.backdrop || entry.poster || null,
              popularity: Number(entry.popularity || 0),
              rating: parseFloat(String(entry.rating || '0')) || 0,
              status: 'returning',
              genres: [],
              languages: Array.isArray(entry.languages) && entry.languages.length > 0 ? entry.languages : ['ES'],
              aiEnriched: false,
              isActive: true,
              mergedIntoId: null,
              metadata: {},
              createdAt: nowInit,
              updatedAt: nowInit,
            });
          }

          const needsMoviesFallback = mergedLocalMovies.length < 4;
          const needsSeriesFallback = mergedLocalSeries.length < 4;
          if (!needsMoviesFallback && !needsSeriesFallback) {
            return {
              ...local,
              movies: mergedLocalMovies,
              series: mergedLocalSeries,
            };
          }

          interface TmdbSearchRow {
            id?: number;
            title?: string;
            original_title?: string;
            name?: string;
            original_name?: string;
            release_date?: string;
            first_air_date?: string;
            overview?: string;
            poster_path?: string | null;
            backdrop_path?: string | null;
            popularity?: number;
            vote_average?: number;
          }

          const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> => {
            let timer: ReturnType<typeof setTimeout> | undefined;
            return Promise.race([
              p.catch(() => fallback),
              new Promise<T>((r) => {
                timer = setTimeout(() => r(fallback), ms);
              }),
            ]).finally(() => {
              if (timer) clearTimeout(timer);
            });
          };

          const [tmdbMoviesRes, tmdbSeriesRes] = await Promise.allSettled([
            needsMoviesFallback
              ? withTimeout(
                  fetchTmdbJson<{ results?: TmdbSearchRow[] }>(
                    '/search/movie',
                    { language: 'es-ES', query: q, page: 1, include_adult: false },
                    5 * 60 * 1000
                  ),
                  2000,
                  null
                )
              : Promise.resolve(null),
            needsSeriesFallback
              ? withTimeout(
                  fetchTmdbJson<{ results?: TmdbSearchRow[] }>(
                    '/search/tv',
                    { language: 'es-ES', query: q, page: 1, include_adult: false },
                    5 * 60 * 1000
                  ),
                  2000,
                  null
                )
              : Promise.resolve(null),
          ]);

          const now = Date.now();
          const movies: MasterMovieRecord[] = [...mergedLocalMovies];
          const seenMovieTmdb = new Set(movies.map((m) => m.tmdbId).filter((id): id is number => Boolean(id)));

          const moviesToPersist: MasterMovieRecord[] = [];
          if (tmdbMoviesRes.status === 'fulfilled' && Array.isArray(tmdbMoviesRes.value?.results)) {
            for (const row of tmdbMoviesRes.value.results.slice(0, 15)) {
              const tmdbId = Number(row.id || 0);
              const title = String(row.title || row.original_title || '').trim();
              if (!tmdbId || !title || seenMovieTmdb.has(tmdbId) || (!row.poster_path && !row.backdrop_path)) continue;
              seenMovieTmdb.add(tmdbId);
              const year = row.release_date ? parseInt(row.release_date.slice(0, 4), 10) || null : null;
              const rec: MasterMovieRecord = {
                id: `mov_tmdb_${tmdbId}`,
                externalId: `tmdb:${tmdbId}`,
                tmdbId,
                canonicalSlug: `movie-${tmdbId}`,
                dedupeHash: `tmdb-${tmdbId}`,
                title,
                originalTitle: row.original_title ? String(row.original_title).trim() : title,
                normalizedTitle: title.toLowerCase(),
                year,
                overview: String(row.overview || ''),
                posterUrl: row.poster_path ? `https://image.tmdb.org/t/p/w500${row.poster_path}` : null,
                backdropUrl: row.backdrop_path ? `https://image.tmdb.org/t/p/w1280${row.backdrop_path}` : null,
                popularity: Number(row.popularity || 0),
                rating: Number(row.vote_average || 0),
                runtimeMin: null,
                genres: [],
                languages: ['ES'],
                audioTracks: [],
                aiEnriched: false,
                isActive: true,
                mergedIntoId: null,
                metadata: {},
                createdAt: now,
                updatedAt: now,
              };
              movies.push(rec);
              moviesToPersist.push(rec);
            }
          }

          const series: MasterSeriesRecord[] = [...mergedLocalSeries];
          const seenSeriesTmdb = new Set(series.map((s) => s.tmdbId).filter((id): id is number => Boolean(id)));
          const seriesToPersist: MasterSeriesRecord[] = [];

          if (tmdbSeriesRes.status === 'fulfilled' && Array.isArray(tmdbSeriesRes.value?.results)) {
            for (const row of tmdbSeriesRes.value.results.slice(0, 15)) {
              const tmdbId = Number(row.id || 0);
              const title = String(row.name || row.original_name || '').trim();
              if (!tmdbId || !title || seenSeriesTmdb.has(tmdbId) || (!row.poster_path && !row.backdrop_path)) continue;
              seenSeriesTmdb.add(tmdbId);
              const year = row.first_air_date ? parseInt(row.first_air_date.slice(0, 4), 10) || null : null;
              const rec: MasterSeriesRecord = {
                id: `ser_tmdb_${tmdbId}`,
                externalId: `tmdb:${tmdbId}`,
                tmdbId,
                canonicalSlug: `series-${tmdbId}`,
                dedupeHash: `tmdb-${tmdbId}`,
                title,
                originalTitle: row.original_name ? String(row.original_name).trim() : title,
                normalizedTitle: title.toLowerCase(),
                year,
                overview: String(row.overview || ''),
                posterUrl: row.poster_path ? `https://image.tmdb.org/t/p/w500${row.poster_path}` : null,
                backdropUrl: row.backdrop_path ? `https://image.tmdb.org/t/p/w1280${row.backdrop_path}` : null,
                popularity: Number(row.popularity || 0),
                rating: Number(row.vote_average || 0),
                status: 'returning',
                genres: [],
                languages: ['ES'],
                aiEnriched: false,
                isActive: true,
                mergedIntoId: null,
                metadata: {},
                createdAt: now,
                updatedAt: now,
              };
              series.push(rec);
              seriesToPersist.push(rec);
            }
          }

          // Sequential background write-through so we never starve the PG pool
          if (moviesToPersist.length > 0 || seriesToPersist.length > 0) {
            void (async () => {
              for (const rec of moviesToPersist.slice(0, 12)) {
                await upsertMasterMovie({
                  tmdbId: rec.tmdbId,
                  title: rec.title,
                  originalTitle: rec.originalTitle,
                  year: rec.year,
                  overview: rec.overview,
                  posterUrl: rec.posterUrl,
                  backdropUrl: rec.backdropUrl,
                  popularity: rec.popularity,
                  rating: rec.rating,
                  languages: ['ES'],
                }).catch(() => {});
              }
              for (const rec of seriesToPersist.slice(0, 12)) {
                await upsertMasterSeries({
                  tmdbId: rec.tmdbId,
                  title: rec.title,
                  originalTitle: rec.originalTitle,
                  year: rec.year,
                  overview: rec.overview,
                  posterUrl: rec.posterUrl,
                  backdropUrl: rec.backdropUrl,
                  popularity: rec.popularity,
                  rating: rec.rating,
                  languages: ['ES'],
                }).catch(() => {});
              }
            })();
          }

          return {
            movies: movies.slice(0, 25),
            series: series.slice(0, 25),
            channels: local.channels,
          };
        },
      });
      res.setHeader('X-Cache-Status', result.cacheStatus);
      res.json({
        ok: true,
        q,
        cacheStatus: result.cacheStatus,
        latencyMs: result.latencyMs,
        ...result.data,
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

  // 8. Active EPG Guide (TTL: 10 min SWR)
  app.get(
    '/api/v1/epg/active',
    asyncHandler(async (req: Request, res: Response) => {
      const channelId = req.query.channelId ? String(req.query.channelId).trim() : undefined;
      const result = await getOrRevalidateV1({
        key: REDIS_V1_KEYS.epgActive(channelId || 'all'),
        ttlSeconds: REDIS_V1_TTL_SECONDS.epgActive,
        fetcher: () => listActiveEpgPrograms({ channelId, windowHours: 12, limit: 160 }),
      });
      res.setHeader('X-Cache-Status', result.cacheStatus);
      res.json({
        ok: true,
        cacheStatus: result.cacheStatus,
        latencyMs: result.latencyMs,
        count: result.data.length,
        programs: result.data,
      });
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
