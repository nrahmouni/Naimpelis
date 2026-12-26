import { reviewAmdCatalogGroup } from '../services/amdAdminInsights.ts';
/**
 * @module server/routes/adminMasterCatalogRoutes
 * @description Protected `/api/admin/catalog/*` REST routes for centralized management of:
 * - Channels, dials, reorder, and locked Priority #1 (`DIAL 54` / `mplus-laliga`)
 * - Providers & stream sources (active/inactive, manual vs auto priority, health scores)
 * - VOD Catalog (`movies`, `series`, `seasons`, `episodes`) & visual duplicate detection/merge
 * - Sports events <-> channels linking, EPG inspection & manual sync worker triggers
 * - Real-time observability (PostgreSQL, Redis `riffantv:v1:*`, signal scores & `playback_metrics`)
 */
import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler.ts';
import { requireAdminRequest, type AdminSessionClaims } from '../services/adminAuthService.ts';
import { persistAdminAuditEvent } from '../services/telemetryStore.ts';
import {
  findDuplicateCatalogGroups,
  getMasterCatalogTableCounts,
  getMasterSeriesHierarchy,
  getPlaybackMetricsSummary,
  linkChannelToSportsEvent,
  listActiveEpgPrograms,
  listMasterChannels,
  listMasterMovies,
  listMasterProviders,
  listMasterSeries,
  listMasterSportsEvents,
  listMasterStreamSources,
  mergeDuplicateCatalogEntries,
  patchMasterProvider,
  patchMasterStreamSource,
  reorderMasterChannels,
  unlinkChannelFromSportsEvent,
  upsertMasterChannel,
  upsertMasterMovie,
  upsertMasterSeasonAndEpisode,
  upsertMasterSeries,
  upsertMasterStreamSource,
  type PriorityMode,
  type StreamEntityType,
  type StreamProtocol,
} from '../db/masterCatalogRepository.ts';
import { getPostgresHealthSnapshot } from '../db/postgresClient.ts';
import { getRedisHealthSnapshot, pingRedisAndRefreshInfo } from '../db/redisClient.ts';
import {
  getRedisCatalogCacheStats,
  invalidateRedisCatalogDomain,
} from '../services/redisCatalogCache.ts';
import {
  clearSignalScoreL1Cache,
  computeSignalScore,
  normalizeSignalDeviceProfile,
  refreshStreamHealthAndSignalScores,
  selectBestSignalWithBackups,
  type SignalDeviceProfile,
} from '../services/signalScoringEngine.ts';
import {
  getLastMasterSyncSummary,
  runMasterCatalogSync,
  type MasterSyncScope,
} from '../services/masterCatalogSyncWorker.ts';
import { upsertLiveChannelInRegistry } from '../services/liveChannelsRepository.ts';
import { assertSafeProxyUrl } from '../utils/ssrfGuard.ts';
import { MOVISTAR_LALIGA_CHANNEL_ID, MOVISTAR_LALIGA_DIAL } from '../services/streamWarmupService.ts';

function getActor(req: Request): string {
  return (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
}

const channelCreateSchema = z.object({
  id: z.string().trim().min(2).max(96),
  dial: z.number().int().min(1).max(9999).optional(),
  name: z.string().trim().min(1).max(140),
  shortMark: z.string().trim().max(16).optional(),
  brandTone: z.string().trim().max(16).optional(),
  network: z.string().trim().max(80).optional(),
  category: z.string().trim().max(48).optional(),
  quality: z.string().trim().max(32).optional(),
  description: z.string().trim().max(360).optional(),
  logoUrl: z.string().trim().max(500).nullable().optional(),
  priorityRank: z.number().int().min(1).max(9999).optional(),
  enabled: z.boolean().optional(),
  sourceUrl: z.string().trim().max(1500).optional(),
  sourceLabel: z.string().trim().max(140).optional(),
});

const channelPatchSchema = z.object({
  dial: z.number().int().min(1).max(9999).optional(),
  name: z.string().trim().min(1).max(140).optional(),
  category: z.string().trim().max(48).optional(),
  quality: z.string().trim().max(32).optional(),
  logoUrl: z.string().trim().max(500).nullable().optional(),
  priorityRank: z.number().int().min(1).max(9999).optional(),
  enabled: z.boolean().optional(),
});

const reorderSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(96),
        dial: z.number().int().min(1).max(9999),
        priorityRank: z.number().int().min(1).max(9999).optional(),
      })
    )
    .min(1)
    .max(200),
});

const sourceCreateSchema = z.object({
  entityType: z.enum(['channel', 'movie', 'episode']),
  entityId: z.string().trim().min(1).max(128),
  providerId: z.string().trim().max(64).nullable().optional(),
  protocol: z.enum(['hls', 'dash', 'mp4', 'dvb', 'embed']).optional(),
  sourceUrl: z.string().trim().min(3).max(1500),
  label: z.string().trim().max(140).optional(),
  lang: z.string().trim().max(16).optional(),
  quality: z.string().trim().max(32).optional(),
  priorityMode: z.enum(['auto', 'manual']).optional(),
  manualPriority: z.number().int().min(1).max(999).optional(),
  tokenTtlSec: z.number().int().min(5).max(86400).nullable().optional(),
  isActive: z.boolean().optional(),
});

const sourcePatchSchema = z.object({
  sourceUrl: z.string().trim().min(3).max(1500).optional(),
  label: z.string().trim().max(140).optional(),
  isActive: z.boolean().optional(),
  priorityMode: z.enum(['auto', 'manual']).optional(),
  manualPriority: z.number().int().min(1).max(999).optional(),
  tokenTtlSec: z.number().int().min(5).max(86400).nullable().optional(),
});

const providerPatchSchema = z.object({
  enabled: z.boolean().optional(),
  maxConcurrency: z.number().int().min(1).max(64).optional(),
  rateLimitRpm: z.number().int().min(10).max(2000).optional(),
  healthStatus: z.string().trim().max(32).optional(),
  healthScore: z.number().min(0).max(100).optional(),
  baseUrl: z.string().trim().max(512).optional(),
  name: z.string().trim().min(1).max(120).optional(),
});

const movieUpsertSchema = z.object({
  id: z.string().trim().max(96).optional(),
  tmdbId: z.number().int().positive().nullable().optional(),
  title: z.string().trim().min(1).max(220),
  originalTitle: z.string().trim().max(220).nullable().optional(),
  year: z.number().int().min(1900).max(2035).nullable().optional(),
  overview: z.string().max(2000).optional(),
  posterUrl: z.string().max(600).nullable().optional(),
  backdropUrl: z.string().max(600).nullable().optional(),
  popularity: z.number().min(0).max(100000).optional(),
  rating: z.number().min(0).max(10).optional(),
  genres: z.array(z.string().max(48)).max(12).optional(),
  languages: z.array(z.string().max(16)).max(12).optional(),
  isActive: z.boolean().optional(),
});

const seriesUpsertSchema = z.object({
  id: z.string().trim().max(96).optional(),
  tmdbId: z.number().int().positive().nullable().optional(),
  title: z.string().trim().min(1).max(220),
  originalTitle: z.string().trim().max(220).nullable().optional(),
  year: z.number().int().min(1900).max(2035).nullable().optional(),
  overview: z.string().max(2000).optional(),
  posterUrl: z.string().max(600).nullable().optional(),
  backdropUrl: z.string().max(600).nullable().optional(),
  popularity: z.number().min(0).max(100000).optional(),
  rating: z.number().min(0).max(10).optional(),
  status: z.string().max(32).optional(),
  genres: z.array(z.string().max(48)).max(12).optional(),
  languages: z.array(z.string().max(16)).max(12).optional(),
  isActive: z.boolean().optional(),
});

const episodeUpsertSchema = z.object({
  seriesId: z.string().trim().min(1).max(96),
  seasonNumber: z.number().int().min(0).max(99),
  episodeNumber: z.number().int().min(1).max(999),
  episodeTitle: z.string().trim().min(1).max(220),
  overview: z.string().max(2000).optional(),
  stillUrl: z.string().max(600).nullable().optional(),
  sourceUrl: z.string().trim().max(1500).optional(),
  lang: z.string().trim().max(16).optional(),
  quality: z.string().trim().max(32).optional(),
});

const mergeDuplicatesSchema = z.object({
  entityType: z.enum(['movie', 'series']),
  winnerId: z.string().trim().min(1).max(96),
  loserIds: z.array(z.string().trim().min(1).max(96)).min(1).max(25),
});

const sportsChannelLinkSchema = z.object({
  channelId: z.string().trim().min(1).max(96),
  priorityRank: z.number().int().min(1).max(999).optional(),
  manualPinned: z.boolean().optional().default(true),
  matchReason: z.string().trim().max(200).optional().default('Vinculado manualmente desde /admin'),
});

const syncTriggerSchema = z.object({
  scope: z
    .enum(['all', 'providers', 'channels', 'vod', 'sports', 'epg', 'health'])
    .optional()
    .default('all'),
  forceResync: z.boolean().optional().default(false),
});

async function validateExternalUrlIfHttp(url: string | null | undefined): Promise<void> {
  const clean = String(url || '').trim();
  if (clean && /^https?:\/\//i.test(clean)) {
    await assertSafeProxyUrl(clean);
  }
}

export function registerAdminMasterCatalogRoutes(app: Express): void {
  // ==========================================================================
  // 1. CHANNELS & DIALS (with immutable Priority #1 DIAL 54 protection)
  // ==========================================================================
  app.get(
    '/api/admin/catalog/channels',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const device = normalizeSignalDeviceProfile(String(req.query.device || 'web'));
      const q = String(req.query.q || '').trim() || undefined;
      const category = String(req.query.category || 'all').trim();
      const includeDisabled = req.query.includeDisabled !== '0';

      const [channels, sources] = await Promise.all([
        listMasterChannels({ includeDisabled, category, q, limit: 350 }),
        listMasterStreamSources({ entityType: 'channel', limit: 500 }),
      ]);

      const sourcesByChannel = new Map<string, typeof sources>();
      for (const s of sources) {
        const arr = sourcesByChannel.get(s.entityId) || [];
        arr.push(s);
        sourcesByChannel.set(s.entityId, arr);
      }

      const enriched = channels.map((ch) => {
        const chSources = sourcesByChannel.get(ch.id) || [];
        const scored = chSources.map((s) =>
          computeSignalScore({
            sourceId: s.id,
            channelId: ch.id,
            providerId: s.providerId,
            label: s.label,
            sourceUrl: s.sourceUrl,
            protocol: s.protocol,
            lang: s.lang,
            quality: s.quality,
            drmType: s.drmType,
            priorityMode: s.priorityMode,
            manualPriority: s.manualPriority,
            priorityLocked: s.priorityLocked,
            status: s.health?.status || 'unknown',
            ttffMs: s.health?.ttffMs ?? s.health?.latencyMs ?? null,
            successRate: s.health?.successRate ?? 0.9,
            failCount: s.health?.failCount ?? 0,
            recentErrors: s.health?.recentErrors ?? 0,
            stabilityScore: s.health?.stabilityScore ?? 80,
            resolutionHeight: s.health?.resolutionHeight ?? s.resolutionHeight,
            videoCodec: s.health?.videoCodec ?? s.videoCodec,
            audioCodec: s.health?.audioCodec ?? s.audioCodec,
            audioOnly: s.health?.audioOnly ?? false,
            device,
          })
        );
        scored.sort((a, b) => b.score - a.score);
        return {
          ...ch,
          sourceCount: chSources.length,
          activeSourceCount: chSources.filter((s) => s.isActive).length,
          topScore: scored[0]?.score ?? null,
          topSourceLabel: scored[0]?.label ?? null,
          topStatus: scored[0]?.status ?? 'unknown',
          sources: chSources.map((s) => {
            const matchedScore = scored.find((sc) => sc.sourceId === s.id);
            return { ...s, computedScore: matchedScore?.score ?? 50, compatible: matchedScore?.compatible ?? true };
          }),
        };
      });

      res.json({
        ok: true,
        device,
        protectedDial54Id: MOVISTAR_LALIGA_CHANNEL_ID,
        count: enriched.length,
        channels: enriched,
      });
    })
  );

  app.post(
    '/api/admin/catalog/channels',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const parsed = channelCreateSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ ok: false, error: 'Datos de canal inválidos.' });
        return;
      }
      const d = parsed.data;
      await validateExternalUrlIfHttp(d.logoUrl);
      await validateExternalUrlIfHttp(d.sourceUrl);

      const ok = await upsertMasterChannel({
        id: d.id,
        dial: d.dial,
        name: d.name,
        shortMark: d.shortMark,
        brandTone: d.brandTone,
        network: d.network,
        category: d.category,
        quality: d.quality,
        description: d.description,
        logoUrl: d.logoUrl,
        priorityRank: d.priorityRank,
        manualPriority: true,
        enabled: d.enabled,
      });

      if (d.sourceUrl) {
        await upsertMasterStreamSource({
          entityType: 'channel',
          entityId: d.id.toLowerCase(),
          sourceUrl: d.sourceUrl,
          label: d.sourceLabel || `${d.name} HD`,
          quality: d.quality || '1080p',
          priorityMode: 'manual',
          manualPriority: 2,
          isActive: true,
        });
        // Keep legacy live_channels_registry synced for instant playback compatibility
        await upsertLiveChannelInRegistry({
          id: d.id,
          dial: d.id.toLowerCase() === MOVISTAR_LALIGA_CHANNEL_ID ? MOVISTAR_LALIGA_DIAL : d.dial,
          name: d.name,
          shortMark: d.shortMark,
          brandTone: d.brandTone,
          network: d.network,
          category: d.category,
          quality: d.quality,
          description: d.description,
          logoUrl: d.logoUrl,
          enabled: d.enabled,
          tracks: [
            {
              id: `${d.id.toLowerCase()}-admin-1`,
              label: d.sourceLabel || `${d.name} HD`,
              sourceUrl: d.sourceUrl,
              quality: d.quality || '1080p',
              lang: 'ES',
            },
          ],
        }).catch(() => {});
      }

      clearSignalScoreL1Cache();
      await invalidateRedisCatalogDomain('channels');
      await persistAdminAuditEvent({
        actor: getActor(req),
        action: 'master_channel_upsert',
        target: d.id,
        severity: 'info',
        details: { dial: d.dial, name: d.name, ok },
      });
      res.status(201).json({ ok });
    })
  );

  app.patch(
    '/api/admin/catalog/channels/:id',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const channelId = String(req.params.id || '').trim().toLowerCase();
      const parsed = channelPatchSchema.safeParse(req.body || {});
      if (!channelId || !parsed.success) {
        res.status(400).json({ ok: false, error: 'Parámetros de actualización inválidos.' });
        return;
      }
      if (
        channelId === MOVISTAR_LALIGA_CHANNEL_ID &&
        (parsed.data.enabled === false ||
          (typeof parsed.data.dial === 'number' && parsed.data.dial !== MOVISTAR_LALIGA_DIAL) ||
          (typeof parsed.data.priorityRank === 'number' && parsed.data.priorityRank !== 1))
      ) {
        res.status(409).json({
          ok: false,
          error: 'Movistar LaLiga TV (DIAL 54) está protegido como Prioridad #1 y no puede desactivarse ni perder su dial.',
          protectedLocked: true,
        });
        return;
      }

      await validateExternalUrlIfHttp(parsed.data.logoUrl);
      const existingList = await listMasterChannels({ includeDisabled: true, q: channelId, limit: 10 });
      const existing = existingList.find((c) => c.id === channelId);
      if (!existing) {
        res.status(404).json({ ok: false, error: 'Canal no encontrado en el catálogo maestro.' });
        return;
      }

      const ok = await upsertMasterChannel({
        ...existing,
        ...parsed.data,
        id: channelId,
        manualPriority: true,
      });
      clearSignalScoreL1Cache();
      await invalidateRedisCatalogDomain('channels');
      await persistAdminAuditEvent({
        actor: getActor(req),
        action: 'master_channel_patch',
        target: channelId,
        severity: 'info',
        details: parsed.data,
      });
      res.json({ ok, channelId });
    })
  );

  app.post(
    '/api/admin/catalog/channels/reorder',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const parsed = reorderSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ ok: false, error: 'Lista de reordenación inválida.' });
        return;
      }
      const result = await reorderMasterChannels(parsed.data.items);
      clearSignalScoreL1Cache();
      await invalidateRedisCatalogDomain('channels');
      await persistAdminAuditEvent({
        actor: getActor(req),
        action: 'master_channels_reorder',
        target: 'channels',
        severity: 'info',
        details: result,
      });
      res.json({ ok: true, ...result });
    })
  );

  // ==========================================================================
  // 2. PROVIDERS & STREAM SOURCES (manual vs auto priority & live scoring)
  // ==========================================================================
  app.get(
    '/api/admin/catalog/providers',
    requireAdminRequest,
    asyncHandler(async (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const providers = await listMasterProviders();
      res.json({ ok: true, count: providers.length, providers });
    })
  );

  app.patch(
    '/api/admin/catalog/providers/:id',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const providerId = String(req.params.id || '').trim().toLowerCase();
      const parsed = providerPatchSchema.safeParse(req.body || {});
      if (!providerId || !parsed.success) {
        res.status(400).json({ ok: false, error: 'Parámetros de proveedor inválidos.' });
        return;
      }
      await validateExternalUrlIfHttp(parsed.data.baseUrl);
      const ok = await patchMasterProvider(providerId, parsed.data);
      clearSignalScoreL1Cache();
      await invalidateRedisCatalogDomain('providers');
      await persistAdminAuditEvent({
        actor: getActor(req),
        action: 'master_provider_patch',
        target: providerId,
        severity: 'info',
        details: parsed.data,
      });
      res.json({ ok, providerId });
    })
  );

  app.get(
    '/api/admin/catalog/sources',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const device = normalizeSignalDeviceProfile(String(req.query.device || 'web'));
      const entityType = req.query.entityType ? (String(req.query.entityType) as StreamEntityType) : undefined;
      const entityId = req.query.entityId ? String(req.query.entityId).trim() : undefined;
      const providerId = req.query.providerId ? String(req.query.providerId).trim().toLowerCase() : undefined;
      const limit = Math.max(10, Math.min(400, Number(req.query.limit) || 150));

      const sources = await listMasterStreamSources({ entityType, entityId, providerId, limit });
      const enriched = sources.map((s) => {
        const scored = computeSignalScore({
          sourceId: s.id,
          channelId: s.entityId,
          providerId: s.providerId,
          label: s.label,
          sourceUrl: s.sourceUrl,
          protocol: s.protocol,
          lang: s.lang,
          quality: s.quality,
          drmType: s.drmType,
          priorityMode: s.priorityMode,
          manualPriority: s.manualPriority,
          priorityLocked: s.priorityLocked,
          status: s.health?.status || 'unknown',
          ttffMs: s.health?.ttffMs ?? s.health?.latencyMs ?? null,
          successRate: s.health?.successRate ?? 0.9,
          failCount: s.health?.failCount ?? 0,
          recentErrors: s.health?.recentErrors ?? 0,
          stabilityScore: s.health?.stabilityScore ?? 80,
          resolutionHeight: s.health?.resolutionHeight ?? s.resolutionHeight,
          videoCodec: s.health?.videoCodec ?? s.videoCodec,
          audioCodec: s.health?.audioCodec ?? s.audioCodec,
          audioOnly: s.health?.audioOnly ?? false,
          device,
        });
        return {
          ...s,
          computedScore: scored.score,
          compatible: scored.compatible,
          breakdown: scored.breakdown,
        };
      });
      res.json({ ok: true, device, count: enriched.length, sources: enriched });
    })
  );

  app.post(
    '/api/admin/catalog/sources',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const parsed = sourceCreateSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ ok: false, error: 'Datos de señal inválidos.' });
        return;
      }
      await validateExternalUrlIfHttp(parsed.data.sourceUrl);
      const id = await upsertMasterStreamSource({
        ...parsed.data,
        protocol: parsed.data.protocol as StreamProtocol | undefined,
        priorityMode: parsed.data.priorityMode as PriorityMode | undefined,
      });
      clearSignalScoreL1Cache();
      await invalidateRedisCatalogDomain('signals');
      await persistAdminAuditEvent({
        actor: getActor(req),
        action: 'master_source_create',
        target: id || parsed.data.entityId,
        severity: 'info',
        details: { entityType: parsed.data.entityType, entityId: parsed.data.entityId },
      });
      res.status(201).json({ ok: Boolean(id), id });
    })
  );

  app.patch(
    '/api/admin/catalog/sources/:id',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const sourceId = String(req.params.id || '').trim();
      const parsed = sourcePatchSchema.safeParse(req.body || {});
      if (!sourceId || !parsed.success) {
        res.status(400).json({ ok: false, error: 'Parámetros de señal inválidos.' });
        return;
      }
      await validateExternalUrlIfHttp(parsed.data.sourceUrl);
      const result = await patchMasterStreamSource(sourceId, parsed.data);
      if (result.protectedLocked) {
        res.status(409).json({
          ok: false,
          error: 'La señal principal de Movistar LaLiga TV (DIAL 54) está bloqueada como Prioridad #1.',
          protectedLocked: true,
        });
        return;
      }
      clearSignalScoreL1Cache();
      await invalidateRedisCatalogDomain('signals');
      await persistAdminAuditEvent({
        actor: getActor(req),
        action: 'master_source_patch',
        target: sourceId,
        severity: 'info',
        details: parsed.data,
      });
      res.json({ ok: result.ok, sourceId });
    })
  );

  app.post(
    '/api/admin/catalog/sources/probe',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const channelId = typeof req.body?.channelId === 'string' ? req.body.channelId.trim() : undefined;
      const result = await refreshStreamHealthAndSignalScores({
        channelIds: channelId ? [channelId] : undefined,
      });
      await persistAdminAuditEvent({
        actor: getActor(req),
        action: 'master_sources_probe_and_score',
        target: channelId || 'all',
        severity: 'info',
        details: result,
      });
      res.json({ ok: true, ...result });
    })
  );

  // ==========================================================================
  // 3. VOD CATALOG (Movies, Series, Episodes) & VISUAL DEDUPLICATION
  // ==========================================================================
  app.get(
    '/api/admin/catalog/vod',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const type = String(req.query.type || 'all').toLowerCase();
      const q = String(req.query.q || '').trim() || undefined;
      const limit = Math.max(5, Math.min(120, Number(req.query.limit) || 40));
      const offset = Math.max(0, Number(req.query.offset) || 0);

      const [movies, series] = await Promise.all([
        type === 'series' ? Promise.resolve({ items: [], total: 0 }) : listMasterMovies({ q, limit, offset, includeInactive: req.query.includeInactive === '1' }),
        type === 'movies' ? Promise.resolve({ items: [], total: 0 }) : listMasterSeries({ q, limit, offset, includeInactive: req.query.includeInactive === '1' }),
      ]);
      res.json({ ok: true, movies, series });
    })
  );

  app.get(
    '/api/admin/catalog/vod/series/:id',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const data = await getMasterSeriesHierarchy(String(req.params.id || ''));
      if (!data.series) {
        res.status(404).json({ ok: false, error: 'Serie no encontrada.' });
        return;
      }
      res.json({ ok: true, ...data });
    })
  );

  app.post(
    '/api/admin/catalog/vod/movies',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const parsed = movieUpsertSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ ok: false, error: 'Datos de película inválidos.' });
        return;
      }
      await validateExternalUrlIfHttp(parsed.data.posterUrl);
      await validateExternalUrlIfHttp(parsed.data.backdropUrl);
      const id = await upsertMasterMovie(parsed.data);
      await invalidateRedisCatalogDomain('movies');
      await persistAdminAuditEvent({
        actor: getActor(req),
        action: 'master_movie_upsert',
        target: id || parsed.data.title,
        severity: 'info',
        details: { title: parsed.data.title, year: parsed.data.year },
      });
      res.status(201).json({ ok: Boolean(id), id });
    })
  );

  app.post(
    '/api/admin/catalog/vod/series',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const parsed = seriesUpsertSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ ok: false, error: 'Datos de serie inválidos.' });
        return;
      }
      await validateExternalUrlIfHttp(parsed.data.posterUrl);
      await validateExternalUrlIfHttp(parsed.data.backdropUrl);
      const id = await upsertMasterSeries(parsed.data);
      await invalidateRedisCatalogDomain('series');
      await persistAdminAuditEvent({
        actor: getActor(req),
        action: 'master_series_upsert',
        target: id || parsed.data.title,
        severity: 'info',
        details: { title: parsed.data.title, year: parsed.data.year },
      });
      res.status(201).json({ ok: Boolean(id), id });
    })
  );

  app.post(
    '/api/admin/catalog/vod/episodes',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const parsed = episodeUpsertSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ ok: false, error: 'Datos de episodio inválidos.' });
        return;
      }
      await validateExternalUrlIfHttp(parsed.data.stillUrl);
      await validateExternalUrlIfHttp(parsed.data.sourceUrl);
      const ep = await upsertMasterSeasonAndEpisode(parsed.data);
      if (ep && parsed.data.sourceUrl) {
        await upsertMasterStreamSource({
          entityType: 'episode',
          entityId: ep.episodeId,
          sourceUrl: parsed.data.sourceUrl,
          label: `${parsed.data.episodeTitle} (${parsed.data.lang || 'ES'})`,
          lang: parsed.data.lang || 'ES',
          quality: parsed.data.quality || '1080p',
        });
      }
      await invalidateRedisCatalogDomain('series');
      res.status(201).json({ ok: Boolean(ep), episode: ep });
    })
  );

  app.get(
    '/api/admin/catalog/duplicates',
    requireAdminRequest,
    asyncHandler(async (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const groups = await findDuplicateCatalogGroups(50);
      res.json({ ok: true, count: groups.length, groups });
    })
  );

  app.post('/api/admin/catalog/duplicates/amd-review', requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const { entityType, groupKey } = req.body || {};
      if ((entityType !== 'movie' && entityType !== 'series') || typeof groupKey !== 'string' || groupKey.length > 200) {
        return res.status(400).json({ ok: false, error: 'Grupo inválido.' });
      }
      try {
        const review = await reviewAmdCatalogGroup(entityType, groupKey);
        if (!review) return res.status(404).json({ ok: false, error: 'El grupo ya no está disponible.' });
        res.json({ ok: true, review });
      } catch {
        res.status(502).json({ ok: false, error: 'AMD no pudo revisar este grupo.' });
      }
    })
  );

  app.post(
    '/api/admin/catalog/duplicates/merge',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const parsed = mergeDuplicatesSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ ok: false, error: 'Parámetros de fusión de duplicados inválidos.' });
        return;
      }
      const result = await mergeDuplicateCatalogEntries(parsed.data);
      await invalidateRedisCatalogDomain(parsed.data.entityType === 'movie' ? 'movies' : 'series');
      await persistAdminAuditEvent({
        actor: getActor(req),
        action: 'master_catalog_merge_duplicates',
        target: parsed.data.winnerId,
        severity: 'warn',
        details: { ...parsed.data, ...result },
      });
      res.json({ ok: true, ...result });
    })
  );

  // ==========================================================================
  // 4. SPORTS EVENTS, EPG & MANUAL SYNC TRIGGERS
  // ==========================================================================
  app.get(
    '/api/admin/catalog/sports',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const status = String(req.query.status || 'all');
      const [events, channels] = await Promise.all([
        listMasterSportsEvents({ status, limit: 80 }),
        listMasterChannels({ limit: 200 }),
      ]);
      res.json({
        ok: true,
        count: events.length,
        events,
        availableChannels: channels.map((c) => ({
          id: c.id,
          dial: c.dial,
          name: c.name,
          category: c.category,
          priorityLocked: c.priorityLocked,
        })),
      });
    })
  );

  app.post(
    '/api/admin/catalog/sports/:eventId/channels',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const eventId = String(req.params.eventId || '').trim();
      const parsed = sportsChannelLinkSchema.safeParse(req.body || {});
      if (!eventId || !parsed.success) {
        res.status(400).json({ ok: false, error: 'Datos de vinculación deporte-canal inválidos.' });
        return;
      }
      const ok = await linkChannelToSportsEvent({
        eventId,
        channelId: parsed.data.channelId,
        priorityRank: parsed.data.priorityRank,
        manualPinned: parsed.data.manualPinned,
        confidence: 1.0,
        matchReason: parsed.data.matchReason,
      });
      await invalidateRedisCatalogDomain('sports');
      await persistAdminAuditEvent({
        actor: getActor(req),
        action: 'master_sports_channel_link',
        target: `${eventId}->${parsed.data.channelId}`,
        severity: 'info',
        details: parsed.data,
      });
      res.json({ ok, eventId, channelId: parsed.data.channelId });
    })
  );

  app.delete(
    '/api/admin/catalog/sports/:eventId/channels/:channelId',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const eventId = String(req.params.eventId || '').trim();
      const channelId = String(req.params.channelId || '').trim().toLowerCase();
      const ok = await unlinkChannelFromSportsEvent(eventId, channelId);
      await invalidateRedisCatalogDomain('sports');
      res.json({ ok, eventId, channelId });
    })
  );

  app.get(
    '/api/admin/catalog/epg',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const channelId = req.query.channelId ? String(req.query.channelId).trim() : undefined;
      const programs = await listActiveEpgPrograms({ channelId, windowHours: 24, limit: 150 });
      res.json({ ok: true, count: programs.length, programs });
    })
  );

  app.post(
    '/api/admin/catalog/sync',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const parsed = syncTriggerSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ ok: false, error: 'Alcance de sincronización inválido.' });
        return;
      }
      const summary = await runMasterCatalogSync(parsed.data.scope as MasterSyncScope, {
        forceResync: parsed.data.forceResync,
      });
      await persistAdminAuditEvent({
        actor: getActor(req),
        action: 'master_catalog_manual_sync',
        target: parsed.data.scope,
        severity: summary.ok ? 'info' : 'warn',
        details: { ...summary.counts, forceResync: parsed.data.forceResync },
      });
      res.json({ ...summary });
    })
  );

  // ==========================================================================
  // 5. REAL-TIME OBSERVABILITY (PG, Redis v1, Signals & Playback Metrics)
  // ==========================================================================
  app.get(
    '/api/admin/catalog/observability',
    requireAdminRequest,
    asyncHandler(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const device = normalizeSignalDeviceProfile(String(req.query.device || 'web'));
      const [
        tableCounts,
        redisCacheStats,
        playbackMetrics,
        sources,
        dial54Selection,
        ,
      ] = await Promise.all([
        getMasterCatalogTableCounts(),
        getRedisCatalogCacheStats(),
        getPlaybackMetricsSummary(24),
        listMasterStreamSources({ limit: 250 }),
        selectBestSignalWithBackups(MOVISTAR_LALIGA_CHANNEL_ID, device),
        pingRedisAndRefreshInfo(false).catch(() => null),
      ]);

      const scoredSources = sources
        .map((s) => {
          const sc = computeSignalScore({
            sourceId: s.id,
            channelId: s.entityId,
            providerId: s.providerId,
            label: s.label,
            sourceUrl: s.sourceUrl,
            protocol: s.protocol,
            lang: s.lang,
            quality: s.quality,
            drmType: s.drmType,
            priorityMode: s.priorityMode,
            manualPriority: s.manualPriority,
            priorityLocked: s.priorityLocked,
            status: s.health?.status || 'unknown',
            ttffMs: s.health?.ttffMs ?? s.health?.latencyMs ?? null,
            successRate: s.health?.successRate ?? 0.9,
            failCount: s.health?.failCount ?? 0,
            recentErrors: s.health?.recentErrors ?? 0,
            stabilityScore: s.health?.stabilityScore ?? 80,
            resolutionHeight: s.health?.resolutionHeight ?? s.resolutionHeight,
            videoCodec: s.health?.videoCodec ?? s.videoCodec,
            audioCodec: s.health?.audioCodec ?? s.audioCodec,
            audioOnly: s.health?.audioOnly ?? false,
            device,
          });
          return {
            sourceId: s.id,
            entityType: s.entityType,
            entityId: s.entityId,
            providerId: s.providerId,
            label: s.label,
            status: sc.status,
            score: sc.score,
            ttffMs: sc.ttffMs,
            failCount: s.health?.failCount ?? 0,
            lastError: s.health?.lastError ?? null,
            priorityMode: s.priorityMode,
            priorityLocked: s.priorityLocked,
            compatible: sc.compatible,
            checkedAt: s.health?.checkedAt ?? null,
          };
        })
        .sort((a, b) => b.score - a.score);

      const recentSourceErrors = scoredSources
        .filter((s) => s.status === 'down' || s.status === 'degraded' || s.failCount > 0 || s.lastError)
        .slice(0, 30);

      res.json({
        ok: true,
        ts: Date.now(),
        device,
        postgres: {
          ...getPostgresHealthSnapshot(),
          tableCounts,
        },
        redis: {
          ...getRedisHealthSnapshot(),
          cacheV1: redisCacheStats,
        },
        dial54PriorityOne: dial54Selection,
        signals: {
          total: scoredSources.length,
          up: scoredSources.filter((s) => s.status === 'up').length,
          degraded: scoredSources.filter((s) => s.status === 'degraded').length,
          down: scoredSources.filter((s) => s.status === 'down').length,
          avgScore:
            scoredSources.length > 0
              ? Number((scoredSources.reduce((acc, s) => acc + s.score, 0) / scoredSources.length).toFixed(1))
              : 0,
          topSignals: scoredSources.slice(0, 20),
          recentErrors: recentSourceErrors,
        },
        playbackMetrics,
        lastSync: getLastMasterSyncSummary(),
      });
    })
  );
}
