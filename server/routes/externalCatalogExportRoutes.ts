/**
 * @module server/routes/externalCatalogExportRoutes
 * @description Dynamic catalog export API (`POST /api/channel/get_list` & `POST /api/catalog/get_list`)
 * so external apps owned by the operator can consume live channels, movies, series, and sports
 * using public server URLs without exposing upstream provider credentials.
 */
import crypto from 'node:crypto';
import express, { type Express, type Request, type Response } from 'express';
import { z } from 'zod';
import { ENV } from '../config/env.ts';
import { asyncHandler, createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';
import { isPostgresReady } from '../db/postgresClient.ts';
import {
  listMasterMovies,
  listMasterSeries,
  listMasterSportsEvents,
} from '../db/masterCatalogRepository.ts';
import { getLiveChannelsFromRegistry } from '../services/liveChannelsRepository.ts';
import { getIndexedCatalogEntriesSnapshot } from '../services/catalogRefreshHelpers/catalogIndexAndScoring.ts';
import { resolveOfficialChannelLogoUrl } from '../../src/shared/channelLogos.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import type { SpanishTdtChannelDef } from '../data/tdtTypes.ts';

const PG_EXPORT_TIMEOUT_MS = 2500;
const EXPORT_CACHE_TTL_MS = 45_000;
const PLACEHOLDER_OVERVIEW_RE = /^disponible en streaming directo/i;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('export_pg_timeout')), ms);
    promise.then(
      (value) => {
        if (timer) clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        if (timer) clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function isPlaceholderVodItem(item: {
  tmdbId: number | null;
  year: string;
  overview: string;
}): boolean {
  if (item.tmdbId && item.tmdbId > 0) return false;
  return !item.year || PLACEHOLDER_OVERVIEW_RE.test(item.overview.trim());
}

const catalogExportRequestSchema = z.object({
  type: z
    .enum(['all', 'channels', 'channel', 'movies', 'movie', 'series', 'tv', 'sports'])
    .optional()
    .default('all'),
  category: z.string().trim().max(64).optional().default(''),
  q: z.string().trim().max(120).optional().default(''),
  query: z.string().trim().max(120).optional().default(''),
  page: z.coerce.number().int().min(1).max(500).optional().default(1),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  includeTracksCount: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional()
    .transform((v) => v === undefined || v === true || v === 'true' || v === '1'),
});

export interface ExternalExportChannel {
  id: string;
  dial: number;
  name: string;
  network: string;
  category: string;
  quality: string;
  description: string;
  countryCode: string | null;
  logoUrl: string | null;
  streamUrl: string;
  tracksCount?: number;
}

export interface ExternalExportVodItem {
  id: string;
  mediaType: 'movie' | 'tv';
  tmdbId: number | null;
  title: string;
  originalTitle: string | null;
  year: string;
  rating: string;
  overview: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  genres: string[];
  languages: string[];
  sources: string[];
  detailsUrl: string;
  extractUrl: string;
}

export interface ExternalExportSportItem {
  id: string;
  sport: string;
  competition: string;
  homeTeam: string;
  awayTeam: string;
  title: string;
  status: string;
  startTime: number;
  scoreHome: number | null;
  scoreAway: number | null;
}

export interface ExternalCatalogExportDeps {
  getPublicOrigin: (req: Request) => string;
  getApiKey?: () => string;
  getChannels?: () => SpanishTdtChannelDef[];
}

function sha256Buffer(input: string): Buffer {
  return crypto.createHash('sha256').update(input, 'utf8').digest();
}

function verifyExternalApiKey(req: Request, configuredKey: string): boolean {
  if (!configuredKey) return true;
  const headerKey = String(req.headers['x-api-key'] || '').trim();
  const authHeader = String(req.headers.authorization || '').trim();
  const bearerKey = /^bearer\s+/i.test(authHeader)
    ? authHeader.replace(/^bearer\s+/i, '').trim()
    : '';
  const candidate = headerKey || bearerKey;
  if (!candidate) return false;
  return crypto.timingSafeEqual(sha256Buffer(candidate), sha256Buffer(configuredKey));
}

function toSafeAbsoluteUrl(rawUrl: string | null | undefined, origin: string): string | null {
  const value = String(rawUrl || '').trim();
  if (!value) return null;
  if (value.startsWith('/')) {
    return `${origin}${value}`;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function buildVodUrls(
  origin: string,
  mediaType: 'movie' | 'tv',
  tmdbId: number | null,
  title: string,
  year: string
): { detailsUrl: string; extractUrl: string } {
  const safeId = tmdbId && tmdbId > 0 ? String(tmdbId) : '0';
  const detailsParams = new URLSearchParams();
  if (title) detailsParams.set('title', title);
  if (/^\d{4}$/.test(year)) detailsParams.set('year', year);
  const detailsQs = detailsParams.toString();
  const detailsUrl = `${origin}/api/catalog/details/${mediaType}/${safeId}${detailsQs ? `?${detailsQs}` : ''}`;

  const extractParams = new URLSearchParams({
    mediaType,
    preferLang: 'ES',
    directOnly: '1',
  });
  if (tmdbId && tmdbId > 0) extractParams.set('tmdbId', String(tmdbId));
  if (title) extractParams.set('title', title);
  if (/^\d{4}$/.test(year)) extractParams.set('year', year);
  if (mediaType === 'tv') {
    extractParams.set('season', '1');
    extractParams.set('episode', '1');
  }
  return {
    detailsUrl,
    extractUrl: `${origin}/api/extract/stream?${extractParams.toString()}`,
  };
}

function buildSafeChannelItem(
  ch: SpanishTdtChannelDef,
  origin: string,
  includeTracksCount: boolean
): ExternalExportChannel {
  const resolvedLogo = resolveOfficialChannelLogoUrl({
    id: ch.id,
    logoUrl: ch.logoUrl,
  });
  const logoUrl =
    toSafeAbsoluteUrl(resolvedLogo, origin) ||
    `${origin}/api/iptv/logo/${encodeURIComponent(ch.id)}`;

  const item: ExternalExportChannel = {
    id: ch.id,
    dial: Number(ch.dial || 0),
    name: ch.name,
    network: ch.network,
    category: ch.category,
    quality: ch.quality,
    description: ch.description,
    countryCode: ch.countryCode || null,
    logoUrl,
    streamUrl: `${origin}/api/iptv/live/${encodeURIComponent(ch.id)}`,
  };
  if (includeTracksCount) {
    item.tracksCount = Array.isArray(ch.channels) ? ch.channels.length : 0;
  }
  return item;
}

async function collectExportVodItems(opts: {
  mediaType: 'movie' | 'tv';
  origin: string;
  searchNorm: string;
  page: number;
  limit: number;
  indexedEntries: ReturnType<typeof getIndexedCatalogEntriesSnapshot>;
  verifiedOppositeTitles: Set<string>;
}): Promise<{ items: ExternalExportVodItem[]; total: number }> {
  const { mediaType, origin, searchNorm, page, limit, indexedEntries, verifiedOppositeTitles } = opts;
  const deduped = new Map<string, ExternalExportVodItem>();

  const makeKey = (tmdbId: number | null, title: string, year: string): string => {
    if (tmdbId && tmdbId > 0) return `tmdb:${tmdbId}`;
    return `t:${normalizeSearch(title)}|${year}`;
  };

  if (isPostgresReady()) {
    try {
      const fetchLimit = Math.min(500, Math.max(limit * page + 1, 60));
      const pgRes =
        mediaType === 'movie'
          ? await withTimeout(
              listMasterMovies({
                q: searchNorm || undefined,
                limit: fetchLimit,
                offset: 0,
                skipCount: true,
              }),
              PG_EXPORT_TIMEOUT_MS
            )
          : await withTimeout(
              listMasterSeries({
                q: searchNorm || undefined,
                limit: fetchLimit,
                offset: 0,
                skipCount: true,
              }),
              PG_EXPORT_TIMEOUT_MS
            );
      for (const row of pgRes.items) {
        const year = row.year ? String(row.year) : '';
        const tmdbId = row.tmdbId && row.tmdbId > 0 ? row.tmdbId : null;
        const overview = row.overview || '';
        const normTitle = normalizeSearch(row.title);
        if (
          isPlaceholderVodItem({ tmdbId, year, overview }) &&
          verifiedOppositeTitles.has(normTitle)
        ) {
          continue;
        }
        const key = makeKey(tmdbId, row.title, year);
        if (deduped.has(key)) continue;
        const urls = buildVodUrls(origin, mediaType, tmdbId, row.title, year);
        deduped.set(key, {
          id: row.id,
          mediaType,
          tmdbId,
          title: row.title,
          originalTitle: row.originalTitle || null,
          year,
          rating: row.rating > 0 ? row.rating.toFixed(1) : '',
          overview,
          posterUrl: toSafeAbsoluteUrl(row.posterUrl, origin),
          backdropUrl: toSafeAbsoluteUrl(row.backdropUrl || row.posterUrl, origin),
          genres: Array.isArray(row.genres) ? row.genres : [],
          languages: Array.isArray(row.languages) ? row.languages : [],
          sources: ['master_catalog'],
          detailsUrl: urls.detailsUrl,
          extractUrl: urls.extractUrl,
        });
      }
    } catch {
      // Fall through cleanly to RAM indexed catalog on PG error or timeout
    }
  }

  for (const entry of indexedEntries) {
    if (entry.mediaType !== mediaType) continue;
    if (searchNorm) {
      const haystack = normalizeSearch(
        `${entry.title} ${entry.originalTitle || ''} ${entry.altTitle || ''}`
      );
      if (!haystack.includes(searchNorm)) continue;
    }
    const year = /^\d{4}$/.test(String(entry.year || '')) ? String(entry.year) : '';
    const tmdbId = entry.tmdbId && entry.tmdbId > 0 ? entry.tmdbId : null;
    const overview = String(entry.overview || '');
    const normTitle = normalizeSearch(entry.title);
    if (
      isPlaceholderVodItem({ tmdbId, year, overview }) &&
      verifiedOppositeTitles.has(normTitle)
    ) {
      continue;
    }
    const key = makeKey(tmdbId, entry.title, year);
    if (deduped.has(key)) continue;
    const urls = buildVodUrls(origin, mediaType, tmdbId, entry.title, year);
    deduped.set(key, {
      id: entry.id,
      mediaType,
      tmdbId,
      title: entry.title,
      originalTitle: entry.originalTitle || null,
      year,
      rating: String(entry.rating || ''),
      overview,
      posterUrl: toSafeAbsoluteUrl(entry.poster, origin),
      backdropUrl: toSafeAbsoluteUrl(entry.backdrop || entry.poster, origin),
      genres: Array.isArray(entry.genres) ? entry.genres : [],
      languages: Array.isArray(entry.languages) ? entry.languages : [],
      sources: Array.isArray(entry.sources) ? entry.sources : [],
      detailsUrl: urls.detailsUrl,
      extractUrl: urls.extractUrl,
    });
  }

  const allItems = Array.from(deduped.values());
  const start = (page - 1) * limit;
  return {
    items: allItems.slice(start, start + limit),
    total: allItems.length,
  };
}

export function registerExternalCatalogExportRoutes(
  app: Express,
  deps: ExternalCatalogExportDeps
): void {
  const rateLimiter = createSlidingWindowRateLimiter({
    maxRequests: 60,
    windowMs: 60_000,
    keyPrefix: 'external-catalog-export',
  });
  const formParser = express.urlencoded({ extended: false, limit: '32kb' });
  const responseCache = new LruTtlCache<string, Record<string, unknown>>(120, EXPORT_CACHE_TTL_MS);

  const handleGetList = asyncHandler(async (req: Request, res: Response) => {
    const configuredKey = deps.getApiKey ? deps.getApiKey() : ENV.externalCatalogApiKey;
    if (!verifyExternalApiKey(req, configuredKey)) {
      res.status(401).json({
        ok: false,
        success: false,
        error: 'No autorizado. Envía una clave válida en x-api-key o Authorization: Bearer.',
      });
      return;
    }

    const rawInput: Record<string, unknown> = {
      ...(req.query && typeof req.query === 'object' ? req.query : {}),
      ...(req.body && typeof req.body === 'object' ? req.body : {}),
    };
    const parsed = catalogExportRequestSchema.safeParse(rawInput);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        success: false,
        error: 'Parámetros inválidos.',
      });
      return;
    }

    const { type, category, q, query, page, includeTracksCount } = parsed.data;
    const rawLimit = parsed.data.limit;
    const searchNorm = normalizeSearch(q || query);
    const categoryNorm = normalizeSearch(category);
    const origin = deps.getPublicOrigin(req).replace(/\/+$/, '');
    const cacheKey = `${origin}|${type}|${categoryNorm}|${searchNorm}|${page}|${rawLimit ?? ''}|${includeTracksCount ? 1 : 0}`;

    const cachedPayload = responseCache.get(cacheKey);
    if (cachedPayload) {
      res.setHeader('Cache-Control', configuredKey ? 'private, no-store' : 'public, max-age=45');
      res.json(cachedPayload);
      return;
    }

    const wantChannels = type === 'all' || type === 'channels' || type === 'channel';
    const wantMovies = type === 'all' || type === 'movies' || type === 'movie';
    const wantSeries = type === 'all' || type === 'series' || type === 'tv';
    const wantSports = type === 'all' || type === 'sports';

    const channelLimit = rawLimit ?? (type === 'all' ? 200 : 300);
    const vodLimit = rawLimit ?? (type === 'all' ? 60 : 100);
    const sportsLimit = rawLimit ?? 60;

    let channels: ExternalExportChannel[] = [];
    let channelsTotal = 0;
    if (wantChannels) {
      const registry = deps.getChannels ? deps.getChannels() : getLiveChannelsFromRegistry();
      const filtered = registry.filter((ch) => {
        if (categoryNorm) {
          const catMatch =
            normalizeSearch(ch.category).includes(categoryNorm) ||
            normalizeSearch(ch.network).includes(categoryNorm);
          if (!catMatch) return false;
        }
        if (searchNorm) {
          const hay = normalizeSearch(`${ch.name} ${ch.network} ${ch.category} ${ch.id}`);
          if (!hay.includes(searchNorm)) return false;
        }
        return true;
      });
      channelsTotal = filtered.length;
      const start = (page - 1) * channelLimit;
      channels = filtered
        .slice(start, start + channelLimit)
        .map((ch) => buildSafeChannelItem(ch, origin, includeTracksCount));
    }

    const indexedEntries = wantMovies || wantSeries ? getIndexedCatalogEntriesSnapshot(4000) : [];
    const verifiedMovieTitles = new Set<string>();
    const verifiedSeriesTitles = new Set<string>();
    for (const entry of indexedEntries) {
      if (!(entry.tmdbId && entry.tmdbId > 0)) continue;
      const normTitle = normalizeSearch(entry.title);
      if (!normTitle) continue;
      if (entry.mediaType === 'movie') verifiedMovieTitles.add(normTitle);
      else if (entry.mediaType === 'tv') verifiedSeriesTitles.add(normTitle);
    }

    try {
      const [moviesResult, seriesResult, sportsList] = await Promise.all([
        wantMovies
          ? collectExportVodItems({
              mediaType: 'movie',
              origin,
              searchNorm,
              page,
              limit: vodLimit,
              indexedEntries,
              verifiedOppositeTitles: verifiedSeriesTitles,
            })
          : Promise.resolve({ items: [] as ExternalExportVodItem[], total: 0 }),
        wantSeries
          ? collectExportVodItems({
              mediaType: 'tv',
              origin,
              searchNorm,
              page,
              limit: vodLimit,
              indexedEntries,
              verifiedOppositeTitles: verifiedMovieTitles,
            })
          : Promise.resolve({ items: [] as ExternalExportVodItem[], total: 0 }),
        wantSports && isPostgresReady()
          ? withTimeout(listMasterSportsEvents({ limit: Math.min(150, sportsLimit) }), PG_EXPORT_TIMEOUT_MS)
              .then((rows): ExternalExportSportItem[] =>
                rows
                  .filter((ev) => {
                    if (!searchNorm) return true;
                    const hay = normalizeSearch(
                      `${ev.title} ${ev.competition} ${ev.homeTeam} ${ev.awayTeam} ${ev.sport}`
                    );
                    return hay.includes(searchNorm);
                  })
                  .map((ev) => ({
                    id: ev.id,
                    sport: ev.sport,
                    competition: ev.competition,
                    homeTeam: ev.homeTeam,
                    awayTeam: ev.awayTeam,
                    title: ev.title,
                    status: ev.status,
                    startTime: ev.startTime,
                    scoreHome: ev.scoreHome,
                    scoreAway: ev.scoreAway,
                  }))
              )
              .catch(() => [] as ExternalExportSportItem[])
          : Promise.resolve([] as ExternalExportSportItem[]),
      ]);

      const payload: Record<string, unknown> = {
        ok: true,
        success: true,
        server: origin,
        type,
        page,
        updatedAt: new Date().toISOString(),
        counts: {
          channels: channelsTotal,
          movies: moviesResult.total,
          series: seriesResult.total,
          sports: sportsList.length,
        },
        pagination: {
          channels: {
            page,
            limit: channelLimit,
            total: channelsTotal,
            hasMore: page * channelLimit < channelsTotal,
          },
          movies: {
            page,
            limit: vodLimit,
            total: moviesResult.total,
            hasMore: page * vodLimit < moviesResult.total,
          },
          series: {
            page,
            limit: vodLimit,
            total: seriesResult.total,
            hasMore: page * vodLimit < seriesResult.total,
          },
        },
        channels,
        movies: moviesResult.items,
        series: seriesResult.items,
        sports: sportsList,
      };

      responseCache.set(cacheKey, payload);
      res.setHeader('Cache-Control', configuredKey ? 'private, no-store' : 'public, max-age=45');
      res.json(payload);
    } catch {
      res.status(503).json({
        ok: false,
        success: false,
        error: 'Catálogo temporalmente ocupado. Inténtalo de nuevo en unos segundos.',
      });
    }
  });

  app.post('/api/channel/get_list', rateLimiter, formParser, handleGetList);
  app.post('/api/catalog/get_list', rateLimiter, formParser, handleGetList);
}
