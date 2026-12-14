import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { ENV } from '../config/env.ts';
import { serviceMesh } from '../gateway/serviceMesh.ts';
import { asyncHandler, createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';
import { logger } from '../utils/logger.ts';
import {
  deleteLiveChannelInRegistry,
  getLiveChannelsFromRegistry,
  listLiveChannelsForAdmin,
  upsertLiveChannelInRegistry,
} from '../services/liveChannelsRepository.ts';
import { CATALA_LIVE_CHANNELS } from '../data/catalaRegistry.ts';
import { getQoeRingBufferSnapshot } from './health.ts';
import { clearAiModelCooldowns } from './aiStudio/shared.ts';
import {
  destroyAllLiveDvbSessions,
  dvbAacSegmentCache,
  dvbRollingPlaylistMap,
  getActiveDvbSessionCount,
} from './proxies/dvbTranscoder.ts';
import { vodHlsManifestCache } from './proxies/vodManifestManager.ts';
import {
  getCachedFootballBoardSnapshot,
  getCachedSportsMatches,
  getPermanent247SportsMatches,
  prewarmTodayFootballBoard,
} from './sports.ts';
import { getIptvSyncMeta, refreshLiveIptvRegistry } from '../services/iptvPlaylistService.ts';
import { getCatalogRefreshStatus, runRefreshCycle } from '../services/catalogRefreshService.ts';
import { channelHealthMonitor } from '../services/channelHealthMonitor.ts';
import { getImprovementsSummary } from '../services/improvementsRegistry.ts';
import { runtimeMetrics, type AdminEventRecord } from '../services/runtimeMetricsCollector.ts';
import { getTelemetryStorageStatus, loadRecentAdminAuditEvents, persistAdminAuditEvent } from '../services/telemetryStore.ts';
import { livePushHub } from '../services/livePushHub.ts';
import { getMediaPlaneSnapshot } from '../services/mediaPlaneRouter.ts';
import { roomPubSubBridge } from '../services/roomPubSubBridge.ts';
import {
  disconnectBelixSession,
  getBelixLiveChannels,
  initBelixFromEnv,
} from '../services/belix/belixXtreamClient.ts';
import { getCuratedRbtvChannels } from '../services/rbtv/rbtvLiveCurator.ts';
import { getCachedFamelackWorldChannels } from '../services/famelackIptvService.ts';
import {
  claimInitialAdminPasscode,
  getAdminAuthStatus,
  requireAdminRequest,
  verifyAdminEmailPassword,
  verifyAdminPasscode,
  verifyFirebaseAdminIdToken,
  type AdminSessionClaims,
} from '../services/adminAuthService.ts';
import {
  getAllFeatureFlags,
  getFeatureFlagMap,
  isFeatureFlagKey,
  setFeatureFlag,
} from '../services/featureFlags.ts';
import {
  observability,
  redactSensitiveText,
  type ObservabilityComponent,
  type ObservabilityLevel,
} from '../services/observabilityService.ts';
import { ollamaService } from '../services/ollamaService.ts';
import {
  normalizeCatalogQueryWithOllama,
  summarizeOrSuggestWithOllama,
} from '../services/ollamaSearchAssist.ts';
import {
  deleteManagedDataFile,
  generatePromoCardSvgAsset,
  listManagedDataFiles,
} from '../services/dataAssetsService.ts';
import { pingRedisAndRefreshInfo } from '../db/redisClient.ts';
import { getUsersStatsFromPostgres } from '../db/repositories.ts';
import { getInMemoryUsersSummary } from '../services/localAuthService.ts';
import { getCineStudioRuntimeSummary } from '../services/cineStudioProjectService.ts';
import { serverMetricsCollector } from '../services/serverMetricsService.ts';
import {
  queryDokployAndContainerLogs,
  type DokployServiceTag,
} from '../services/dokployLogsService.ts';
import { getStreamStageTelemetrySnapshot } from '../services/hostTrafficController.ts';
import { getEgressProxySummary } from '../services/spainVpnGatewayService.ts';
import {
  listProvidersForAdmin,
  upsertProviderFromAdmin,
} from '../services/providers/xtreamProvidersRepository.ts';
import {
  getProvidersCatalogSummary,
  purgeProviderFromCache,
  syncProviderCatalog,
} from '../services/providers/xtreamMultiProviderService.ts';
import { assertSafeProxyUrl } from '../utils/ssrfGuard.ts';
import { registerAdminChannelBenchmarkRoutes } from './adminChannelBenchmarkRoutes.ts';
import { registerAdminMasterCatalogRoutes } from './adminMasterCatalogRoutes.ts';

export interface AdminRouteDeps {
  getRoomStats: () => { roomsCount: number; connectedClientsCount: number };
  getPublicOrigin: (req: Request) => string;
}

function summarizeQoeByPlatform() {
  const samples = getQoeRingBufferSnapshot();
  const platforms: Record<string, { count: number; startups: number[]; totalRebuffers: number; failures: number; failovers: number }> = {};

  for (const s of samples) {
    const key = s.platform || 'web';
    const cur = platforms[key] || { count: 0, startups: [], totalRebuffers: 0, failures: 0, failovers: 0 };
    cur.count += 1;
    cur.startups.push(s.startupMs);
    cur.totalRebuffers += s.rebufferCount;
    if (s.failed) cur.failures += 1;
    if (s.stallFailoverUsed) cur.failovers += 1;
    platforms[key] = cur;
  }

  const out: Record<string, { count: number; p50StartupMs: number; p95StartupMs: number; avgRebuffers: number; failovers: number; failures: number }> = {};
  for (const [k, v] of Object.entries(platforms)) {
    const sorted = [...v.startups].sort((a, b) => a - b);
    const p50 = sorted[Math.floor(sorted.length * 0.5)] || 0;
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] || 0;
    out[k] = {
      count: v.count,
      p50StartupMs: p50,
      p95StartupMs: p95,
      avgRebuffers: Number((v.totalRebuffers / Math.max(1, v.count)).toFixed(2)),
      failovers: v.failovers,
      failures: v.failures,
    };
  }
  return { totalSamples: samples.length, byPlatform: out, recent: samples.slice(-20).reverse() };
}

function mapObservabilityComponentToAdminCategory(
  component: ObservabilityComponent
): AdminEventRecord['category'] {
  if (component === 'stream' || component === 'hls-proxy') return 'iptv';
  if (component === 'ffmpeg') return 'media';
  if (component === 'catalog') return 'sports';
  if (component === 'ollama') return 'ai';
  return 'system';
}

export async function buildAdminOverviewSnapshot(deps: AdminRouteDeps) {
  runtimeMetrics.sampleSystemTick();
  const [storageDisk, , , auditEvents, featureFlags, logFiles, pgUsersStats] = await Promise.all([
    runtimeMetrics.refreshDiskSnapshot(false),
    ollamaService.checkHealth(false),
    pingRedisAndRefreshInfo(false).catch(() => null),
    loadRecentAdminAuditEvents(45),
    getAllFeatureFlags(),
    observability.getLogFilesStats(),
    getUsersStatsFromPostgres().catch(() => null),
  ]);
  const usersSummary = pgUsersStats || getInMemoryUsersSummary();
  const cineStudio = getCineStudioRuntimeSummary();
  const runtime = runtimeMetrics.getSnapshot();
  const channelSummary = channelHealthMonitor.getSummary();
  const allTrackStatuses = channelHealthMonitor.getAllTrackStatuses();
  const trackEntries = Object.entries(allTrackStatuses).map(([url, info]) => ({
    ...info,
    url: redactSensitiveText(url),
    ...(info.failureReason ? { failureReason: redactSensitiveText(info.failureReason) } : {}),
  }));
  const degradedOrDown = trackEntries
    .filter((t) => t.status === 'down' || t.status === 'degraded' || t.audioOnly)
    .sort((a, b) => (b.failCount || 0) - (a.failCount || 0))
    .slice(0, 40);

  const iptvMeta = getIptvSyncMeta();
  const catalogRefresh = getCatalogRefreshStatus();
  const footballBoardSnap = getCachedFootballBoardSnapshot();
  const roomStats = deps.getRoomStats();
  const storageStatus = getTelemetryStorageStatus();
  const mediaPlane = getMediaPlaneSnapshot();
  const pubSub = roomPubSubBridge.getStats();
  const sseStats = livePushHub.getStats();
  const qoeSummary = summarizeQoeByPlatform();
  const improvements = getImprovementsSummary();
  const ollamaSnapshot = ollamaService.getStatusSnapshot();
  const subsystems = observability.getSubsystemSummaries();

  const obsEvents = observability.getRecentEvents(80);
  const mergedEventsMap = new Map<string, AdminEventRecord>();
  for (const ev of runtime.recentEvents) {
    mergedEventsMap.set(`${ev.ts}:${ev.message}`, ev);
  }
  for (const obs of obsEvents) {
    const durationSuffix = typeof obs.durationMs === 'number' ? ` (${obs.durationMs} ms)` : '';
    const mapped: AdminEventRecord = {
      id: obs.id,
      ts: obs.ts,
      severity: obs.level,
      category: mapObservabilityComponentToAdminCategory(obs.component),
      message: `[${obs.component}] ${obs.message}${durationSuffix}`,
      ...(obs.requestId ? { actor: obs.requestId } : {}),
    };
    const dedupeKey = `${obs.ts}:${obs.message}`;
    if (!mergedEventsMap.has(dedupeKey)) {
      mergedEventsMap.set(dedupeKey, mapped);
    }
  }
  const unifiedRuntimeEvents = Array.from(mergedEventsMap.values())
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 120);

  return {
    ts: Date.now(),
    service: 'riffantv-engine',
    version: ENV.appVersionName,
    architecture: {
      controlPlane: {
        uptimeSec: runtime.uptimeSec,
        nodeVersion: runtime.nodeVersion,
        pid: runtime.pid,
        cpuPercent: runtime.cpuPercent,
        cpuCores: runtime.cpuCores,
        memory: runtime.memory,
        storageDisk,
        eventLoop: runtime.eventLoop,
        http: runtime.http,
      },
      mediaPlane: {
        ...mediaPlane,
        activeDvbSessions: getActiveDvbSessionCount(),
      },
      worker: runtime.worker,
      storage: storageStatus,
      pubSub,
      sse: sseStats,
      servicesMesh: serviceMesh.getAllStatuses(),
    },
    verticals: {
      riffanTvWeb: {
        status: runtime.http.errors5xx > 20 ? 'degraded' : 'healthy',
        httpRequests: runtime.http.totalRequests,
        avgLatencyMs: runtime.http.avgLatencyMs,
        errors5xx: runtime.http.errors5xx,
        rateLimited429: runtime.http.rateLimited429,
        pwaCachingEnabled: true,
        qoe: qoeSummary.byPlatform['web'] || null,
      },
      googleTv: {
        packageName: ENV.androidTvPkg,
        versionName: ENV.appVersionName,
        versionCode: ENV.appVersionCodeTv,
        receiverRoute: '/tv',
        qoe: qoeSummary.byPlatform['android-tv'] || qoeSummary.byPlatform['smart-tv'] || null,
      },
      androidMobile: {
        packageName: ENV.androidMobilePkg,
        versionName: ENV.appVersionName,
        versionCode: ENV.appVersionCodeMobile,
        qoe: qoeSummary.byPlatform['android-mobile'] || null,
      },
      riffanMusic: {
        packageName: ENV.androidMusicPkg,
        versionName: ENV.appVersionName,
        versionCode: ENV.appVersionCodeMusic,
        musicProxyRequests: runtime.media.musicProxyRequests,
      },
      iptvAndChannels: {
        tdtChannelsCount: getLiveChannelsFromRegistry().length,
        catalaChannelsCount: CATALA_LIVE_CHANNELS.length,
        belixChannelsCount: getBelixLiveChannels().length,
        rbtvChannelsCount: getCuratedRbtvChannels().length,
        worldChannelsCount: getCachedFamelackWorldChannels().length,
        iptvMeta,
        healthSummary: channelSummary,
        problemTracks: degradedOrDown,
        allTracksCount: trackEntries.length,
      },
      sportsAndFootball: {
        cachedMatchesCount: footballBoardSnap?.matches?.length || 0,
        lastBoardRefreshAt: footballBoardSnap?.ts || 0,
        liveAgendaCount: getCachedSportsMatches().length,
        permanent247Count: getPermanent247SportsMatches().length,
      },
      vodCatalog: {
        ...catalogRefresh,
      },
      watchParty: {
        ...roomStats,
        pubSubNodeId: pubSub.nodeId,
        pubSubMode: pubSub.mode,
      },
      aiEngine: {
        ...runtime.ai,
        geminiKeyConfigured: Boolean(String(process.env.GEMINI_API_KEY || '').trim()),
        ollama: ollamaSnapshot,
      },
    },
    subsystems,
    logFiles,
    ollama: ollamaSnapshot,
    qoe: qoeSummary,
    clientVitals: runtime.clientVitals,
    latencyHistory: runtime.latencyHistory,
    runtimeEvents: unifiedRuntimeEvents,
    auditEvents,
    improvementsTotal: improvements.total,
    improvementsByPhase: improvements.byPhase,
    featureFlags,
    cineStudio,
    usersSummary,
    streamStageTelemetry: getStreamStageTelemetrySnapshot(),
    egressProxy: getEgressProxySummary(),
  };
}

export function registerAdminRoutes(app: Express, deps: AdminRouteDeps): void {
  livePushHub.setAdminSnapshotProvider(() => buildAdminOverviewSnapshot(deps));

  const authRateLimit = createSlidingWindowRateLimiter({
    maxRequests: 20,
    windowMs: 60_000,
    keyPrefix: 'admin-auth',
  });

  app.get('/api/feature-flags', asyncHandler(async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache');
    const [flags, descriptors] = await Promise.all([getFeatureFlagMap(), getAllFeatureFlags()]);
    res.json({ ok: true, flags, descriptors });
  }));

  app.get('/api/admin/auth/status', asyncHandler(async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const status = await getAdminAuthStatus();
    res.json({ ok: true, ...status });
  }));

  app.post('/api/admin/auth/login', authRateLimit, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const email = String(req.body?.email || '').trim();
    const password = String(req.body?.password || '');
    const result = await verifyAdminEmailPassword(email, password);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    await persistAdminAuditEvent({
      actor: result.claims.email,
      action: 'admin_login_local',
      target: '/admin',
      severity: 'info',
      details: { method: result.claims.method },
    });
    res.json({ ok: true, token: result.token, claims: result.claims });
  }));

  app.post('/api/admin/auth/firebase', authRateLimit, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const idToken = String(req.body?.idToken || '').trim();
    const result = await verifyFirebaseAdminIdToken(idToken);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    await persistAdminAuditEvent({
      actor: result.claims.email,
      action: 'admin_login_jwt',
      target: '/admin',
      severity: 'info',
      details: { method: result.claims.method },
    });
    res.json({ ok: true, token: result.token, claims: result.claims });
  }));

  app.post('/api/admin/auth/passcode', authRateLimit, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const passcode = String(req.body?.passcode || '');
    const result = await verifyAdminPasscode(passcode);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    await persistAdminAuditEvent({
      actor: result.claims.email,
      action: 'admin_login_passcode',
      target: '/admin',
      severity: 'info',
      details: { method: result.claims.method },
    });
    res.json({ ok: true, token: result.token, claims: result.claims });
  }));

  app.post('/api/admin/auth/claim', authRateLimit, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const passcode = String(req.body?.passcode || '');
    const label = String(req.body?.label || 'admin');
    const result = await claimInitialAdminPasscode(passcode, label);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    await persistAdminAuditEvent({
      actor: result.claims.email,
      action: 'admin_passcode_claimed',
      target: '/admin',
      severity: 'warn',
      details: { method: result.claims.method },
    });
    res.status(201).json({ ok: true, token: result.token, claims: result.claims });
  }));

  app.get('/api/admin/overview', requireAdminRequest, async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const snapshot = await buildAdminOverviewSnapshot(deps);
      res.json({ ok: true, ...snapshot });
    } catch (err) {
      logger.error({ err }, 'admin_overview_error');
      res.status(500).json({ ok: false, error: 'No se pudo generar el resumen de telemetría.' });
    }
  });

  app.get('/api/admin/stream', requireAdminRequest, (req: Request, res: Response) => {
    livePushHub.attachAdminClient(req, res);
  });

  app.post('/api/admin/actions/probe-channels', requireAdminRequest, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const actor = (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
    const channels = [
      ...getLiveChannelsFromRegistry(),
      ...CATALA_LIVE_CHANNELS,
      ...getPermanent247SportsMatches(),
      ...getCachedSportsMatches(),
    ];
    await channelHealthMonitor.runSweep(channels, { force: true });
    const summary = channelHealthMonitor.getSummary();
    livePushHub.broadcastPublic('channels:health', { summary, ts: Date.now() });
    await persistAdminAuditEvent({
      actor,
      action: 'probe_channels_sweep',
      target: 'channelHealthMonitor',
      severity: 'info',
      details: summary,
    });
    runtimeMetrics.pushAdminEvent({
      severity: 'info',
      category: 'iptv',
      message: `Barrido completo de canales ejecutado (${summary.counts.up} UP / ${summary.counts.down} DOWN)`,
      actor,
    });
    res.json({ ok: true, summary });
  }));

  app.post('/api/admin/actions/refresh-catalog', requireAdminRequest, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const actor = (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
    await Promise.allSettled([
      refreshLiveIptvRegistry(true),
      prewarmTodayFootballBoard(),
      runRefreshCycle(true),
    ]);
    livePushHub.broadcastPublic('football-board:update', { ts: Date.now(), source: 'admin-refresh' });
    await persistAdminAuditEvent({
      actor,
      action: 'refresh_catalog_and_sports',
      target: 'catalog+sports+iptv',
      severity: 'info',
      details: getCatalogRefreshStatus(),
    });
    runtimeMetrics.pushAdminEvent({
      severity: 'info',
      category: 'sports',
      message: 'Refresco forzado de catálogos VOD, IPTV y tablero de fútbol completado',
      actor,
    });
    res.json({ ok: true, catalog: getCatalogRefreshStatus() });
  }));

  app.post('/api/admin/actions/cleanup-dvb', requireAdminRequest, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const actor = (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
    const before = getActiveDvbSessionCount();
    destroyAllLiveDvbSessions();
    await persistAdminAuditEvent({
      actor,
      action: 'cleanup_dvb_sessions',
      target: 'dvbTranscoder',
      severity: 'warn',
      details: { closedCount: before },
    });
    runtimeMetrics.pushAdminEvent({
      severity: 'warn',
      category: 'media',
      message: `Sesiones FFmpeg DVB limpiadas (${before} activas cerradas)`,
      actor,
    });
    res.json({ ok: true, closedCount: before, activeDvbSessions: getActiveDvbSessionCount() });
  }));

  app.post('/api/admin/actions/clear-caches', requireAdminRequest, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const actor = (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
    clearAiModelCooldowns();
    vodHlsManifestCache.clear();
    dvbAacSegmentCache.clear();
    dvbRollingPlaylistMap.clear();
    await persistAdminAuditEvent({
      actor,
      action: 'clear_runtime_caches',
      target: 'ai-cooldowns+vod-manifests+dvb-segments',
      severity: 'warn',
      details: {},
    });
    runtimeMetrics.pushAdminEvent({
      severity: 'warn',
      category: 'system',
      message: 'Cachés volátiles de IA, manifiestos VOD y segmentos DVB purgadas',
      actor,
    });
    res.json({ ok: true });
  }));

  app.get('/api/admin/feature-flags', requireAdminRequest, asyncHandler(async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const [flags, descriptors] = await Promise.all([getFeatureFlagMap(), getAllFeatureFlags()]);
    res.json({ ok: true, flags, descriptors });
  }));

  app.post('/api/admin/feature-flags', requireAdminRequest, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const key = String(req.body?.key || '').trim();
    if (!isFeatureFlagKey(key)) {
      res.status(400).json({ ok: false, error: `Feature flag desconocida: ${key}` });
      return;
    }
    const enabled = Boolean(req.body?.enabled);
    const actor = (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
    const updated = await setFeatureFlag(key, enabled, actor);
    const [flags, descriptors] = await Promise.all([getFeatureFlagMap(), getAllFeatureFlags()]);
    livePushHub.broadcastPublic('feature-flags:update', { flags, descriptors, ts: Date.now() });
    await persistAdminAuditEvent({
      actor,
      action: 'toggle_feature_flag',
      target: key,
      severity: 'info',
      details: { enabled },
    });
    runtimeMetrics.pushAdminEvent({
      severity: 'info',
      category: 'system',
      message: `Feature flag "${key}" ${enabled ? 'ACTIVADA' : 'DESACTIVADA'}`,
      actor,
    });
    res.json({ ok: true, updated, flags, descriptors });
  }));

  app.get('/api/admin/observability/logs', requireAdminRequest, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawLevel = String(req.query.level || 'all').toLowerCase();
    const level: ObservabilityLevel | 'all' =
      rawLevel === 'info' || rawLevel === 'warn' || rawLevel === 'error' ? rawLevel : 'all';
    const rawComp = String(req.query.component || 'all').toLowerCase();
    const validComps = new Set<ObservabilityComponent>([
      'stream',
      'hls-proxy',
      'ffmpeg',
      'catalog',
      'ollama',
      'storage',
      'database',
      'redis',
      'http',
      'frontend',
    ]);
    const component: ObservabilityComponent | 'all' = validComps.has(rawComp as ObservabilityComponent)
      ? (rawComp as ObservabilityComponent)
      : 'all';
    const q = String(req.query.q || '').trim().slice(0, 120);
    const limit = Math.max(10, Math.min(300, Number(req.query.limit) || 150));
    const source = req.query.source === 'disk' ? 'disk' : 'memory';

    const [logs, logFiles] = await Promise.all([
      observability.queryLogs({ level, component, q, limit, source }),
      observability.getLogFilesStats(),
    ]);
    res.json({
      ok: true,
      logs,
      subsystems: observability.getSubsystemSummaries(),
      logFiles,
    });
  }));

  app.get('/api/admin/metrics', requireAdminRequest, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const windowMinutes = Math.max(5, Math.min(360, Number(req.query.windowMinutes) || 30));
    const snapshot = await serverMetricsCollector.getMetricsSnapshot(windowMinutes);
    res.json(snapshot);
  }));

  app.get('/api/admin/dokploy-logs', requireAdminRequest, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawService = String(req.query.service || 'all').toLowerCase();
    const validServices = new Set<DokployServiceTag>([
      'riffantv',
      'postgres',
      'redis',
      'ollama',
      'dokploy',
      'other',
    ]);
    const service: DokployServiceTag | 'all' = validServices.has(rawService as DokployServiceTag)
      ? (rawService as DokployServiceTag)
      : 'all';
    const rawLevel = String(req.query.level || 'all').toLowerCase();
    const level: 'all' | 'error' | 'warn' =
      rawLevel === 'error' || rawLevel === 'warn' ? rawLevel : 'all';
    const q = String(req.query.q || '').trim().slice(0, 120);
    const limit = Math.max(10, Math.min(250, Number(req.query.limit) || 120));
    const containerId = typeof req.query.containerId === 'string' ? req.query.containerId.trim().slice(0, 32) : undefined;

    const result = await queryDokployAndContainerLogs({
      service,
      level,
      q,
      limit,
      containerId,
    });
    res.json(result);
  }));

  app.post('/api/admin/observability/logs/clear', requireAdminRequest, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const actor = (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
    const cleared = await observability.clearLogs(actor);
    const logFiles = await observability.getLogFilesStats();
    await persistAdminAuditEvent({
      actor,
      action: 'clear_observability_logs',
      target: 'DATA_DIR/logs',
      severity: 'warn',
      details: cleared,
    });
    res.json({ ok: true, ...cleared, logFiles });
  }));

  app.get('/api/admin/ollama/status', requireAdminRequest, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const force = req.query.force === '1';
    await ollamaService.checkHealth(force);
    res.json({ ok: true, status: ollamaService.getStatusSnapshot() });
  }));

  app.post('/api/admin/ollama/test', requireAdminRequest, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const actor = (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
    const rawPrompt = String(req.body?.prompt || '').trim().slice(0, 400);
    const rawMode = String(req.body?.mode || 'chat').trim().toLowerCase();
    const mode: 'normalize' | 'chat' | 'summary' | 'capabilities' =
      rawMode === 'normalize' || rawMode === 'summary' || rawMode === 'capabilities'
        ? rawMode
        : 'chat';

    const prompt =
      rawPrompt ||
      (mode === 'capabilities'
        ? 'Resume qué tareas soportas actualmente en RiffanTV, qué usa fallback determinista y qué rutas de streaming excluyes.'
        : '');
    if (!prompt) {
      res.status(400).json({ ok: false, error: 'Escribe un texto o consulta para probar qwen2.5:1.5b.' });
      return;
    }

    const reqId = (typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id']) || undefined;

    if (mode === 'normalize') {
      const normalized = await normalizeCatalogQueryWithOllama(prompt, 'all', reqId, {
        allowQueue: false,
        timeoutMs: 24_000,
      });
      await persistAdminAuditEvent({
        actor,
        action: 'ollama_live_test_normalize',
        target: ENV.ollamaModel,
        severity: normalized.usedOllama ? 'info' : 'warn',
        details: { usedOllama: normalized.usedOllama, durationMs: normalized.durationMs },
      });
      res.json({
        ok: true,
        mode,
        model: ENV.ollamaModel,
        reply: JSON.stringify(normalized, null, 2),
        durationMs: normalized.durationMs,
        fallbackUsed: !normalized.usedOllama,
        status: ollamaService.getStatusSnapshot(),
      });
      return;
    }

    if (mode === 'summary') {
      const summaryRes = await summarizeOrSuggestWithOllama(prompt, 'es', reqId, {
        allowQueue: false,
        timeoutMs: 24_000,
      });
      await persistAdminAuditEvent({
        actor,
        action: 'ollama_live_test_summary',
        target: ENV.ollamaModel,
        severity: summaryRes.usedOllama ? 'info' : 'warn',
        details: { usedOllama: summaryRes.usedOllama, durationMs: summaryRes.durationMs },
      });
      res.json({
        ok: true,
        mode,
        model: ENV.ollamaModel,
        reply: JSON.stringify(summaryRes, null, 2),
        durationMs: summaryRes.durationMs,
        fallbackUsed: !summaryRes.usedOllama,
        status: ollamaService.getStatusSnapshot(),
      });
      return;
    }

    const capabilitiesContext = ollamaService.getSystemCapabilitiesPrompt();
    const systemPrompt =
      mode === 'capabilities'
        ? `Responde en 2 frases en español según:\n${capabilitiesContext}`
        : 'Asistente RiffanTV. Responde en 2 frases concisas en español.';

    const chatRes = await ollamaService.chatText({
      purpose: mode === 'capabilities' ? 'admin_capabilities_probe' : 'admin_live_test',
      requestId: reqId,
      maxTokens: 76,
      temperature: 0.2,
      allowQueue: false,
      timeoutMs: 24_000,
      messages: [
        {
          role: 'system',
          content: systemPrompt,
        },
        { role: 'user', content: prompt },
      ],
    });

    await persistAdminAuditEvent({
      actor,
      action: mode === 'capabilities' ? 'ollama_live_test_capabilities' : 'ollama_live_test',
      target: ENV.ollamaModel,
      severity: chatRes.ok ? 'info' : 'warn',
      details: { ok: chatRes.ok, durationMs: chatRes.durationMs },
    });

    res.json({
      ok: true,
      mode,
      model: ENV.ollamaModel,
      reply: chatRes.ok
        ? chatRes.data
        : mode === 'capabilities'
          ? `${capabilitiesContext}\n\n[Fallback determinista (${chatRes.reason}): ${chatRes.error}]`
          : `Fallback activado (${chatRes.reason}): ${chatRes.error}`,
      durationMs: chatRes.durationMs,
      fallbackUsed: !chatRes.ok,
      status: ollamaService.getStatusSnapshot(),
    });
  }));

  app.get('/api/admin/data-files', requireAdminRequest, asyncHandler(async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const [listing, disk] = await Promise.all([
      listManagedDataFiles(),
      runtimeMetrics.refreshDiskSnapshot(true),
    ]);
    res.json({ ok: true, ...listing, disk });
  }));

  app.post('/api/admin/data-files/generate-asset', requireAdminRequest, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const actor = (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
    const title = String(req.body?.title || '').trim().slice(0, 60);
    let subtitle = String(req.body?.subtitle || '').trim().slice(0, 80);
    const badge = String(req.body?.badge || 'LIVE HD').trim().slice(0, 18);
    if (!title) {
      res.status(400).json({ ok: false, error: 'Indica un título para generar la carátula.' });
      return;
    }
    if (!subtitle && req.body?.useOllamaSubtitle && ollamaService.isConfigured()) {
      const subRes = await ollamaService.chatText({
        purpose: 'asset_tagline',
        maxTokens: 32,
        temperature: 0.3,
        messages: [
          { role: 'system', content: 'Escribe un subtítulo promocional corto (máximo 8 palabras en español) para esta tarjeta de TV/cine, sin comillas.' },
          { role: 'user', content: title },
        ],
      });
      if (subRes.ok && subRes.data) {
        subtitle = subRes.data.slice(0, 72);
      }
    }
    const asset = await generatePromoCardSvgAsset({
      title,
      subtitle: subtitle || 'RiffanTV · Persistencia /app/data',
      badge,
    });
    await persistAdminAuditEvent({
      actor,
      action: 'generate_data_asset',
      target: asset.relativePath,
      severity: 'info',
      details: { sizeBytes: asset.sizeBytes },
    });
    res.status(201).json({ ok: true, asset });
  }));

  app.delete('/api/admin/data-files', requireAdminRequest, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const actor = (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
    const relativePath = String(req.body?.relativePath || req.query.path || '').trim();
    const deleted = await deleteManagedDataFile(relativePath);
    if (!deleted.ok) {
      res.status(400).json({ ok: false, error: deleted.error });
      return;
    }
    await persistAdminAuditEvent({
      actor,
      action: 'delete_data_file',
      target: relativePath,
      severity: 'warn',
      details: {},
    });
    res.json({ ok: true, relativePath });
  }));

  const adminProviderAccountSchema = z.object({
    username: z.string().min(1).max(160),
    password: z.string().max(160).optional().default(''),
    active: z.boolean().optional().default(true),
  });

  const adminProviderCreateSchema = z.object({
    id: z.string().trim().min(2).max(64),
    kind: z.enum(['belix', 'xtream']).optional().default('xtream'),
    name: z.string().trim().min(1).max(64),
    baseUrl: z.string().trim().min(4).max(512),
    accentColor: z.string().trim().regex(/^#[0-9a-fA-F]{3,8}$/).optional(),
    enabled: z.boolean().optional().default(true),
    accounts: z.array(adminProviderAccountSchema).min(1).max(24),
  });

  const adminProviderPatchSchema = z.object({
    kind: z.enum(['belix', 'xtream']).optional(),
    name: z.string().trim().min(1).max(64).optional(),
    baseUrl: z.string().trim().min(4).max(512).optional(),
    accentColor: z.string().trim().regex(/^#[0-9a-fA-F]{3,8}$/).optional(),
    enabled: z.boolean().optional(),
    accounts: z.array(adminProviderAccountSchema).min(1).max(24).optional(),
    toggleAccountIndex: z.number().int().min(0).max(50).optional(),
    toggleAccountActive: z.boolean().optional(),
  });

  app.get('/api/admin/providers', requireAdminRequest, asyncHandler(async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const [providers, summary] = await Promise.all([
      listProvidersForAdmin(),
      Promise.resolve(getProvidersCatalogSummary()),
    ]);
    res.json({
      ok: true,
      providers,
      summary,
    });
  }));

  app.post('/api/admin/providers', requireAdminRequest, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const parsed = adminProviderCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Datos de proveedor inválidos.' });
      return;
    }
    const actor = (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
    try {
      const normalizedUrl = /^https?:\/\//i.test(parsed.data.baseUrl)
        ? parsed.data.baseUrl
        : `http://${parsed.data.baseUrl}`;
      await assertSafeProxyUrl(normalizedUrl);
      const saved = await upsertProviderFromAdmin(parsed.data);
      await persistAdminAuditEvent({
        actor,
        action: 'admin_provider_upsert',
        target: saved.id,
        severity: 'info',
        details: {
          kind: saved.kind,
          enabled: saved.enabled,
          activeAccounts: saved.activeAccountCount,
        },
      });
      if (saved.enabled) {
        if (saved.kind === 'belix') {
          void initBelixFromEnv().catch(() => {});
        }
        void syncProviderCatalog(saved.id, true).catch(() => {});
      } else {
        purgeProviderFromCache(saved.id);
        if (saved.kind === 'belix') {
          disconnectBelixSession();
        }
      }
      res.status(201).json({ ok: true, provider: saved });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo guardar el proveedor.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.patch('/api/admin/providers/:id', requireAdminRequest, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const providerId = String(req.params.id || '').trim().toLowerCase();
    const parsed = adminProviderPatchSchema.safeParse(req.body);
    if (!providerId || !parsed.success) {
      res.status(400).json({ ok: false, error: 'Parámetros de actualización inválidos.' });
      return;
    }
    const actor = (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
    try {
      if (parsed.data.baseUrl) {
        const normalizedUrl = /^https?:\/\//i.test(parsed.data.baseUrl)
          ? parsed.data.baseUrl
          : `http://${parsed.data.baseUrl}`;
        await assertSafeProxyUrl(normalizedUrl);
      }
      const updated = await upsertProviderFromAdmin({
        id: providerId,
        ...parsed.data,
      });
      await persistAdminAuditEvent({
        actor,
        action: 'admin_provider_patch',
        target: updated.id,
        severity: updated.enabled ? 'info' : 'warn',
        details: {
          enabled: updated.enabled,
          activeAccounts: updated.activeAccountCount,
        },
      });
      if (!updated.enabled) {
        purgeProviderFromCache(updated.id);
        if (updated.kind === 'belix') {
          disconnectBelixSession();
        }
      } else {
        if (updated.kind === 'belix') {
          void initBelixFromEnv().catch(() => {});
        }
        if (parsed.data.baseUrl || parsed.data.accounts || typeof parsed.data.toggleAccountIndex === 'number') {
          void syncProviderCatalog(updated.id, true).catch(() => {});
        }
      }
      res.json({ ok: true, provider: updated });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo actualizar el proveedor.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.post('/api/admin/providers/:id/sync', requireAdminRequest, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const providerId = String(req.params.id || '').trim().toLowerCase();
    if (!providerId) {
      res.status(400).json({ ok: false, error: 'Proveedor inválido.' });
      return;
    }
    const actor = (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
    try {
      if (providerId === 'belix') {
        await initBelixFromEnv().catch(() => {});
      }
      const catalog = await syncProviderCatalog(providerId, true);
      if (!catalog) {
        res.status(404).json({ ok: false, error: 'Proveedor no encontrado o deshabilitado.' });
        return;
      }
      await persistAdminAuditEvent({
        actor,
        action: 'admin_provider_sync',
        target: providerId,
        severity: catalog.status === 'ready' ? 'info' : 'warn',
        details: {
          status: catalog.status,
          counts: catalog.counts,
        },
      });
      res.json({
        ok: true,
        providerId: catalog.providerId,
        status: catalog.status,
        counts: catalog.counts,
        syncedAt: catalog.syncedAt,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al sincronizar proveedor.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  const adminLiveChannelTrackSchema = z.object({
    id: z.string().min(1).max(96),
    label: z.string().min(1).max(120),
    lang: z.string().max(10).optional(),
    quality: z.string().max(24).optional(),
    sourceUrl: z.string().min(1).max(1000),
    resolverType: z.string().max(32).optional(),
    referer: z.string().max(500).optional(),
  });

  const adminLiveChannelUpsertSchema = z.object({
    id: z.string().min(2).max(96),
    dial: z.number().int().min(1).max(9999).optional(),
    name: z.string().min(1).max(140),
    shortMark: z.string().max(16).optional(),
    brandTone: z.string().max(16).optional(),
    network: z.string().max(80).optional(),
    category: z.string().max(48).optional(),
    quality: z.string().max(32).optional(),
    description: z.string().max(360).optional(),
    logoUrl: z.string().max(500).nullable().optional(),
    countryCode: z.string().max(8).nullable().optional(),
    sourceHub: z.string().max(32).nullable().optional(),
    enabled: z.boolean().optional(),
    tracks: z.array(adminLiveChannelTrackSchema).min(1).max(16),
  });

  app.get('/api/admin/live-channels', requireAdminRequest, async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const channels = await listLiveChannelsForAdmin();
      res.json({ ok: true, count: channels.length, channels });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo cargar el registro de canales.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.post('/api/admin/live-channels', requireAdminRequest, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const parsed = adminLiveChannelUpsertSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Datos de canal inválidos.' });
      return;
    }
    const actor = (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
    try {
      const saved = await upsertLiveChannelInRegistry(parsed.data);
      await persistAdminAuditEvent({
        actor,
        action: 'admin_live_channel_upsert',
        target: saved.id,
        severity: 'info',
        details: {
          name: saved.name,
          category: saved.category,
          enabled: saved.enabled,
          trackCount: saved.channels.length,
        },
      });
      res.status(201).json({ ok: true, channel: saved });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo guardar el canal.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.delete('/api/admin/live-channels/:id', requireAdminRequest, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const channelId = String(req.params.id || '').trim().toLowerCase();
    if (!channelId) {
      res.status(400).json({ ok: false, error: 'ID de canal inválido.' });
      return;
    }
    const actor = (req as Request & { adminClaims?: AdminSessionClaims }).adminClaims?.email || 'admin';
    try {
      const result = await deleteLiveChannelInRegistry(channelId);
      await persistAdminAuditEvent({
        actor,
        action: 'admin_live_channel_disable',
        target: channelId,
        severity: 'warn',
        details: { deleted: result.deleted },
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo deshabilitar el canal.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  registerAdminChannelBenchmarkRoutes(app);
  registerAdminMasterCatalogRoutes(app);
}
