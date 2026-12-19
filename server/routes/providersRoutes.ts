import { liveBudgetsMs } from '../../shared/liveManifestTiming.ts';
import type express from 'express';
import { z } from 'zod';
import { getDefaultProviderById } from '../config/defaultProviders.ts';
import { validateBody, validateQuery } from '../middleware/errorHandler.ts';
import { logger } from '../utils/logger.ts';
import { assertSafeProxyUrl } from '../utils/ssrfGuard.ts';
import { streamingFetch } from '../utils/tlsFetch.ts';
import { applyProxyCorsHeaders, getOrCreateRequestId } from './proxies/proxyUtils.ts';
import { runtimeMetrics } from '../services/runtimeMetricsCollector.ts';
import {
  browseWarmProviderCatalog,
  buildLiteProviderCatalogSnapshot,
  decryptOpaqueArtworkToken,
  fetchProviderSeriesInfo,
  fetchXtreamJsonAction,
  getAllWarmProviderCatalogs,
  getProviderServerOverview,
  getProvidersCatalogSummary,
  getRotatedAccountOrder,
  getUnifiedBestQualityLiveChannels,
  getWarmProviderServerSummaries,
  markProviderViewerActive,
  resolveProviderLiveManifest,
  resolveProviderSubPlaylist,
  searchWarmProviderCatalog,
  streamProviderOpaqueSegment,
  streamProviderVodOrSeries,
  syncProviderCatalog,
} from '../services/providers/xtreamMultiProviderService.ts';
import {
  getAllServerHkTwLiveChannels,
  getUnifiedChinaSportChannels,
} from '../services/providers/asianSportsBroadcasters.ts';
import { getHydratedChinaLiveChannels } from '../extractors/chineseSports.ts';
import {
  listProviderHistoricalScores,
  recordProviderModeOutcome,
} from '../services/providerCircuitBreaker.ts';
import { parseUniversalSearchQuery } from '../../src/shared/universalSearch.ts';
import { channelHealthMonitor } from '../services/channelHealthMonitor.ts';

const ALLOWED_PROXY_ACTIONS = new Set([
  'get_live_categories',
  'get_live_streams',
  'get_vod_categories',
  'get_vod_streams',
  'get_series_categories',
  'get_series',
  'get_series_info',
]);

const providerSyncSchema = z.object({
  providerId: z.string().trim().min(1).max(64),
  forceRefresh: z.boolean().optional(),
  lite: z.boolean().optional(),
});

const providerBrowseQuerySchema = z.object({
  scope: z.string().max(64).optional(),
  tab: z.string().max(24).optional(),
  q: z.string().max(120).optional(),
  category: z.string().max(120).optional(),
  lang: z.string().max(16).optional(),
  sort: z.string().max(24).optional(),
  offset: z.string().max(12).optional(),
  limit: z.string().max(12).optional(),
  grouped: z.string().max(8).optional(),
});

const providerProxyBodySchema = z.object({
  providerId: z.string().trim().min(1).max(64),
  action: z.enum([
    'get_live_categories',
    'get_live_streams',
    'get_vod_categories',
    'get_vod_streams',
    'get_series_categories',
    'get_series',
    'get_series_info',
  ]),
  seriesId: z.union([z.string().max(64), z.number()]).optional(),
});

const artworkQuerySchema = z.object({
  k: z.string().trim().min(1).max(4096),
});

export function registerProvidersRoutes(
  app: express.Application,
  opts: { getPublicOrigin: (req: express.Request) => string }
): void {
  const { getPublicOrigin } = opts;

  app.post('/api/providers/xtream/sync', validateBody(providerSyncSchema), async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId);
    res.setHeader('Cache-Control', 'no-store');

    const providerId = String(req.body?.providerId || '').trim();
    const forceRefresh = Boolean(req.body?.forceRefresh);
    const lite = Boolean(req.body?.lite);
    const providerCfg = providerId ? getDefaultProviderById(providerId) : undefined;
    if (!providerCfg || providerCfg.enabled === false) {
      res.status(404).json({ success: false, error: 'Proveedor no encontrado' });
      return;
    }

    const catalog = await syncProviderCatalog(providerId, forceRefresh);
    if (!catalog) {
      res.status(404).json({ success: false, error: 'Proveedor no encontrado' });
      return;
    }

    res.json({
      success: true,
      catalog: lite ? buildLiteProviderCatalogSnapshot(catalog, 80) : catalog,
    });
  });

  app.get('/api/catalog/providers-summary', (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId);
    res.setHeader('Cache-Control', 'no-store');
    const summary = getProvidersCatalogSummary();
    res.json({
      success: true,
      ...summary,
    });
  });

  app.get('/api/providers/warm-summary', (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId);
    res.setHeader('Cache-Control', 'no-store');
    const summary = getWarmProviderServerSummaries();
    res.json({
      success: true,
      ...summary,
    });
  });

  app.get('/api/providers/hktw-live', async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId);
    res.setHeader('Cache-Control', 'private, max-age=60');
    const q = String(req.query.q || '').trim();
    const regionFilter = String(req.query.region || 'ALL').trim().toUpperCase();

    const allChannels = await getAllServerHkTwLiveChannels({ query: q, ensureWarm: true });
    const channels = allChannels.filter((ch) => {
      if (regionFilter === 'HK' && (ch.countryCode || '').toUpperCase() !== 'HK') return false;
      if (regionFilter === 'TW' && (ch.countryCode || '').toUpperCase() !== 'TW') return false;
      return true;
    });

    res.json({
      success: true,
      total: channels.length,
      channels,
    });
  });

  app.get('/api/providers/china-live', async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId);
    res.setHeader('Cache-Control', 'private, max-age=60');
    const q = String(req.query.q || '').trim();

    const channels = await getHydratedChinaLiveChannels({ query: q, ensureWarm: true });
    res.json({
      success: true,
      total: channels.length,
      channels,
    });
  });

  app.get('/api/providers/china-sport', async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId);
    res.setHeader('Cache-Control', 'private, max-age=60');
    const q = String(req.query.q || '').trim();
    const rawRegion = String(req.query.region || 'ALL').trim().toUpperCase();
    const region = rawRegion === 'HK' || rawRegion === 'TW' || rawRegion === 'CN' ? rawRegion : 'ALL';

    const data = await getUnifiedChinaSportChannels({ query: q, region, ensureWarm: true });
    res.json({
      success: true,
      total: data.channels.length,
      counts: data.counts,
      channels: data.channels,
      hk: data.hk,
      tw: data.tw,
      cn: data.cn,
    });
  });

  app.get('/api/providers/server-overview/:providerId', async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId);
    const forceRefresh = req.query.refresh === '1';
    res.setHeader('Cache-Control', forceRefresh ? 'no-store' : 'private, max-age=120');

    const providerId = String(req.params.providerId || '').trim();
    const overview = await getProviderServerOverview(providerId, forceRefresh);
    if (!overview) {
      res.status(404).json({ success: false, error: 'Servidor no encontrado' });
      return;
    }

    res.json({
      success: true,
      overview,
    });
  });

  app.get('/api/providers/browse', validateQuery(providerBrowseQuerySchema), async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId);
    res.setHeader('Cache-Control', 'private, max-age=60');

    const scope = String(req.query.scope || 'all').trim();
    const rawTab = String(req.query.tab || 'live').trim().toLowerCase();
    const tab = rawTab === 'movies' || rawTab === 'series' ? rawTab : 'live';
    const q = String(req.query.q || '').trim();
    const category = String(req.query.category || 'all').trim();
    const lang = String(req.query.lang || 'ALL').trim();
    const sort = String(req.query.sort || 'quality').trim() === 'castellano' ? 'castellano' : 'quality';
    const offset = Math.max(0, parseInt(String(req.query.offset || '0'), 10) || 0);
    const limit = Math.max(12, Math.min(120, parseInt(String(req.query.limit || '48'), 10) || 48));
    const grouped = String(req.query.grouped || '1').trim() !== '0';

    const scopedProvider = scope !== 'all' ? getDefaultProviderById(scope) : undefined;
    if (scopedProvider && scopedProvider.enabled !== false) {
      await syncProviderCatalog(scope, false).catch(() => null);
    }

    const result = browseWarmProviderCatalog({
      scope,
      tab,
      q,
      category,
      lang,
      sort,
      offset,
      limit,
      grouped,
    });

    res.json({
      success: true,
      ...result,
    });
  });

  app.get('/api/providers/search', (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId);
    res.setHeader('Cache-Control', 'private, max-age=30');

    const q = String(req.query.q || '').trim();
    const rawType = String(req.query.type || 'all').trim().toLowerCase();
    const type: 'all' | 'live' | 'movie' | 'series' =
      rawType === 'live'
        ? 'live'
        : rawType === 'movies' || rawType === 'movie'
        ? 'movie'
        : rawType === 'series'
        ? 'series'
        : 'all';
    const limit = Math.max(8, Math.min(80, parseInt(String(req.query.limit || '30'), 10) || 30));

    const parsed = parseUniversalSearchQuery(q);
    const terms = Array.from(
      new Set(
        [
          parsed.cleanQuery,
          parsed.correctedQuery,
          ...parsed.aliases.slice(0, 2),
          q,
        ].filter((t) => t && t.trim().length >= 2)
      )
    ).slice(0, 4);

    if (terms.length <= 1) {
      const results = searchWarmProviderCatalog(terms[0] || q, type, limit);
      res.json({
        success: true,
        ...results,
      });
      return;
    }

    const mergedLive = new Map<string, ReturnType<typeof searchWarmProviderCatalog>['live'][number]>();
    const mergedMovies = new Map<string, ReturnType<typeof searchWarmProviderCatalog>['movies'][number]>();
    const mergedSeries = new Map<string, ReturnType<typeof searchWarmProviderCatalog>['series'][number]>();

    for (const term of terms) {
      const partial = searchWarmProviderCatalog(term, type, limit);
      for (const item of partial.live) {
        const key = `${item.providerId}:${item.id}:${item.name.toLowerCase()}`;
        if (!mergedLive.has(key)) mergedLive.set(key, item);
      }
      for (const item of partial.movies) {
        const key = `${item.providerId}:${item.id}:${item.name.toLowerCase()}`;
        if (!mergedMovies.has(key)) mergedMovies.set(key, item);
      }
      for (const item of partial.series) {
        const key = `${item.providerId}:${item.id}:${item.name.toLowerCase()}`;
        if (!mergedSeries.has(key)) mergedSeries.set(key, item);
      }
    }

    res.json({
      success: true,
      live: Array.from(mergedLive.values()).slice(0, limit),
      movies: Array.from(mergedMovies.values()).slice(0, limit),
      series: Array.from(mergedSeries.values()).slice(0, limit),
    });
  });

  app.get('/api/providers/unified-live', (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId);
    res.setHeader('Cache-Control', 'private, max-age=120');

    const query = String(req.query.q || '').trim();
    const langFilter = String(req.query.lang || 'all').trim();
    const limit = Math.max(10, Math.min(2000, parseInt(String(req.query.limit || '400'), 10) || 400));

    const channels = getUnifiedBestQualityLiveChannels({
      query,
      langFilter,
      limit,
    });

    const warmCatalogs = getAllWarmProviderCatalogs();
    const totals = warmCatalogs.reduce(
      (acc, c) => {
        acc.live += c.counts.live;
        acc.movies += c.counts.movies;
        acc.series += c.counts.series;
        acc.servers += 1;
        return acc;
      },
      { live: 0, movies: 0, series: 0, servers: 0 }
    );

    res.json({
      success: true,
      totals,
      totalUnified: channels.length,
      channels,
    });
  });

  app.post('/api/providers/xtream/proxy', validateBody(providerProxyBodySchema), async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId);
    res.setHeader('Cache-Control', 'no-store');

    const providerId = String(req.body?.providerId || '').trim();
    const action = String(req.body?.action || '').trim();
    const seriesId = req.body?.seriesId ? String(req.body.seriesId).trim() : undefined;

    const provider = getDefaultProviderById(providerId);
    if (!provider || provider.enabled === false || !ALLOWED_PROXY_ACTIONS.has(action)) {
      res.status(400).json({ success: false, error: 'Solicitud inválida' });
      return;
    }

    const extra = seriesId ? { series_id: seriesId } : undefined;
    for (const { account } of getRotatedAccountOrder(provider)) {
      try {
        const result = await fetchXtreamJsonAction(provider.baseUrl, account, action, extra);
        if (result.ok) {
          res.json({ success: true, data: result.data });
          return;
        }
      } catch {
        // rotate cleanly without exposing credentials or hostnames
      }
    }

    res.status(424).json({ success: false, error: 'No disponible temporalmente' });
  });

  app.get('/api/providers/series-info/:providerId/:seriesId', async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId);
    res.setHeader('Cache-Control', 'private, max-age=300');

    const providerId = String(req.params.providerId || '').trim();
    const seriesId = String(req.params.seriesId || '').trim();
    const info = await fetchProviderSeriesInfo(providerId, seriesId);
    if (!info) {
      res.status(404).json({ success: false, error: 'Información de serie no disponible' });
      return;
    }
    res.json({ success: true, info });
  });

  app.all('/api/providers/live/:providerId/:streamId', async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    if (req.method === 'OPTIONS') {
      applyProxyCorsHeaders(res, reqId);
      res.status(204).end();
      return;
    }

    const providerId = String(req.params.providerId || '').trim();
    const streamId = String(req.params.streamId || '').trim();
    const absOrigin = req.query.abs === '1' ? getPublicOrigin(req) : '';

    if (req.method === 'HEAD') {
      applyProxyCorsHeaders(res, reqId);
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.status(200).end();
      return;
    }

    const isProbeReq =
      req.query.probe === '1' || req.headers['x-riffan-probe'] === '1';
    const isManualReq =
      !isProbeReq && (req.query.manual === '1' || req.query.direct === '1');
    const ua = String(req.headers['user-agent'] || '');
    const isSmartTvUa = /\b(?:Tizen|SMART-TV|SmartTV|Web0S|webOS|Android\s*TV|Google\s*TV|BRAVIA|VIDAA|NetCast)\b/i.test(
      ua
    );
    const isAppleNativeHlsUa =
      /\b(?:iPhone|iPad|iPod)\b/i.test(ua) ||
      (/Safari/i.test(ua) && !/Chrome|Chromium|Edg|Firefox|Android/i.test(ua));
    const isStrictClientUa = isSmartTvUa || isAppleNativeHlsUa;
    const preferAac = req.query.aac === '1' || isStrictClientUa;
    const forceTranscode = req.query.transcode === '1' || req.query.aac === '1';
    if (!isProbeReq) {
      markProviderViewerActive(providerId);
      runtimeMetrics.recordMediaRequest('hls');
      runtimeMetrics.adjustActiveMediaStreams(1);
    }
    try {
      const probeStarted = Date.now();
      const manifest = await resolveProviderLiveManifest(providerId, streamId, absOrigin, {
        allowDvbTranscode: !isProbeReq,
        preferAac,
        forceTranscode,
        skipReplacements: isManualReq,
        manualSelection: isManualReq,
        isBackgroundProbe: isProbeReq,
        maxBudgetMs: isProbeReq ? liveBudgetsMs.probe : isManualReq ? liveBudgetsMs.manual : liveBudgetsMs.automatic,
      });
      const elapsedMs = Date.now() - probeStarted;
      if (!isProbeReq || Boolean(manifest)) {
        recordProviderModeOutcome(
          providerId,
          'live',
          Boolean(manifest),
          elapsedMs,
          Date.now(),
          { skipCircuitUpdate: !manifest }
        );
      }
      if (!isProbeReq) {
        const trackHealthKey = `/api/providers/live/${providerId}/${streamId}`;
        if (manifest) {
          channelHealthMonitor.recordPlaybackFeedback(trackHealthKey, { startupMs: elapsedMs });
        } else {
          channelHealthMonitor.recordPlaybackFeedback(trackHealthKey, { failed: true });
        }
      }
      if (!manifest) {
        logger.warn(
          { reqId, providerId, streamId, isProbeReq, isManualReq, preferAac, forceTranscode, elapsedMs },
          'provider_live_route_failed'
        );
        applyProxyCorsHeaders(res, reqId);
        res.setHeader('X-Riffan-Failure-Reason', 'provider_live_unavailable');
        if (isManualReq) {
          res.setHeader('X-Riffan-Manual-Direct', '1');
        }
        res.status(424).json({ success: false, error: 'Canal no disponible temporalmente' });
        return;
      }

      if (!isProbeReq) {
        runtimeMetrics.recordUpstreamTransport(false, Buffer.byteLength(manifest));
      }
      applyProxyCorsHeaders(res, reqId);
      if (isManualReq) {
        res.setHeader('X-Riffan-Manual-Direct', '1');
      }
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.status(200).send(manifest);
    } finally {
      if (!isProbeReq) {
        runtimeMetrics.adjustActiveMediaStreams(-1);
      }
    }
  });

  app.get('/api/providers/health-scores', (_req, res) => {
    res.json({
      success: true,
      scores: listProviderHistoricalScores(),
      ts: Date.now(),
    });
  });

  app.all('/api/providers/sub/:token', async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    if (req.method === 'OPTIONS') {
      applyProxyCorsHeaders(res, reqId);
      res.status(204).end();
      return;
    }
    const token = String(req.params.token || '').trim();
    const absOrigin = req.query.abs === '1' ? getPublicOrigin(req) : '';
    const isProbeReq =
      req.query.probe === '1' || req.headers['x-riffan-probe'] === '1';
    const startedAt = Date.now();
    if (!isProbeReq) {
      runtimeMetrics.recordMediaRequest('hls');
    }
    const manifest = await resolveProviderSubPlaylist(token, absOrigin, {
      markViewerActive: !isProbeReq,
    });
    if (!manifest) {
      logger.warn(
        { reqId, tokenPrefix: token.slice(0, 10), elapsedMs: Date.now() - startedAt },
        'provider_sub_route_failed'
      );
      applyProxyCorsHeaders(res, reqId);
      res.setHeader('X-Riffan-Failure-Reason', 'provider_sub_unavailable');
      res.status(424).end();
      return;
    }
    if (!isProbeReq) {
      runtimeMetrics.recordUpstreamTransport(false, Buffer.byteLength(manifest));
    }
    applyProxyCorsHeaders(res, reqId);
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(manifest);
  });

  app.all('/api/providers/seg/:token', async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    if (req.method === 'OPTIONS') {
      applyProxyCorsHeaders(res, reqId);
      res.status(204).end();
      return;
    }
    const token = String(req.params.token || '').trim();
    const isProbeReq =
      req.query.probe === '1' || req.headers['x-riffan-probe'] === '1';
    const startedAt = Date.now();
    if (!isProbeReq) {
      runtimeMetrics.recordMediaRequest('ts');
      runtimeMetrics.adjustActiveMediaStreams(1);
    }
    try {
      const streamed = await streamProviderOpaqueSegment(req, res, token, reqId, {
        markViewerActive: !isProbeReq,
      });
      if (!streamed && !res.headersSent) {
        logger.warn(
          { reqId, tokenPrefix: token.slice(0, 10), elapsedMs: Date.now() - startedAt },
          'provider_seg_route_failed'
        );
        applyProxyCorsHeaders(res, reqId);
        res.setHeader('X-Riffan-Failure-Reason', 'provider_seg_unavailable');
        res.status(424).end();
      }
    } finally {
      if (!isProbeReq) {
        runtimeMetrics.adjustActiveMediaStreams(-1);
      }
    }
  });

  app.all('/api/providers/vod/:providerId/:streamIdExt', async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    if (req.method === 'OPTIONS') {
      applyProxyCorsHeaders(res, reqId);
      res.status(204).end();
      return;
    }
    const providerId = String(req.params.providerId || '').trim();
    const streamIdExt = String(req.params.streamIdExt || '').trim();
    const absOrigin = req.query.abs === '1' ? getPublicOrigin(req) : '';
    runtimeMetrics.recordMediaRequest('ts');
    runtimeMetrics.adjustActiveMediaStreams(1);
    try {
      await streamProviderVodOrSeries(req, res, 'movie', providerId, streamIdExt, absOrigin);
    } finally {
      runtimeMetrics.adjustActiveMediaStreams(-1);
    }
  });

  app.all('/api/providers/series-stream/:providerId/:episodeIdExt', async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    if (req.method === 'OPTIONS') {
      applyProxyCorsHeaders(res, reqId);
      res.status(204).end();
      return;
    }
    const providerId = String(req.params.providerId || '').trim();
    const episodeIdExt = String(req.params.episodeIdExt || '').trim();
    const absOrigin = req.query.abs === '1' ? getPublicOrigin(req) : '';
    runtimeMetrics.recordMediaRequest('ts');
    runtimeMetrics.adjustActiveMediaStreams(1);
    try {
      await streamProviderVodOrSeries(req, res, 'series', providerId, episodeIdExt, absOrigin);
    } finally {
      runtimeMetrics.adjustActiveMediaStreams(-1);
    }
  });

  app.get('/api/providers/artwork', validateQuery(artworkQuerySchema), async (req, res) => {
    const token = String(req.query.k || '').trim();
    const rawUrl = decryptOpaqueArtworkToken(token);
    if (!rawUrl) {
      res.status(404).end();
      return;
    }
    try {
      await assertSafeProxyUrl(rawUrl);
      const upstream = await streamingFetch(rawUrl, {
        headers: { 'User-Agent': 'IPTVSmartersPlayer', Accept: 'image/*,*/*;q=0.8' },
        timeoutMs: 6000,
      });
      if (!upstream.ok) {
        void upstream.body?.cancel().catch(() => {});
        res.status(404).end();
        return;
      }
      const ct = (upstream.headers.get('content-type') || 'image/jpeg').toLowerCase();
      if (!ct.startsWith('image/') && !ct.includes('octet-stream')) {
        void upstream.body?.cancel().catch(() => {});
        res.status(404).end();
        return;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length === 0 || buf.length > 5 * 1024 * 1024) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', ct.startsWith('image/') ? ct : 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=21600');
      res.status(200).send(buf);
    } catch {
      res.status(404).end();
    }
  });
}
