import fs from 'fs';
import os from 'node:os';
import { createHash } from 'node:crypto';
import path from 'path';
import type express from 'express';
import { z } from 'zod';
import { ENV, ROOT_DIR } from '../config/env.ts';
import { createSlidingWindowRateLimiter, validateBody } from '../middleware/errorHandler.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import { emitStructuredLog, logger } from '../utils/logger.ts';
import { serviceMesh } from '../gateway/serviceMesh.ts';
import {
  buildSignedApkBuffer,
  getApkSigningCertSha256,
} from '../services/apkBuilderService.ts';
import { channelHealthMonitor } from '../services/channelHealthMonitor.ts';
import {
  runtimeMetrics,
  type AppFeatureVertical,
  type AppPlatformVertical,
} from '../services/runtimeMetricsCollector.ts';
import { getTelemetryStorageStatus, persistQoeSample } from '../services/telemetryStore.ts';
import { livePushHub } from '../services/livePushHub.ts';
import { getMediaPlaneSnapshot } from '../services/mediaPlaneRouter.ts';
import { getWorkerPlaneMode } from '../services/backgroundLoadGuard.ts';
import {
  getSyntheticHealthSnapshot,
  runSyntheticHealthProbe,
} from '../services/syntheticHealthMonitor.ts';
import {
  getSelfHealingSnapshot,
  runSelfHealingCycle,
} from '../services/selfHealingSupervisor.ts';
import { getTvBuildSignature } from '../utils/tvBuildSignature.ts';
import {
  formatPlaybackDiagnosticsMarkdown,
  playbackTraceBodySchema,
  recordClientPlaybackTrace,
} from '../services/playbackDiagnosticLog.ts';
import {
  generateAndSavePlaybackDiagnosticReport,
  getLatestSavedPlaybackReport,
  getSavedPlaybackReportById,
  listSavedPlaybackReports,
  persistPlaybackTraceToPostgres,
  queryPlaybackDiagnosticsWithDatabase,
} from '../services/playbackDiagnosticReportsStore.ts';
import {
  getDeploySignalAuditById,
  getLatestDeploySignalAudit,
  isDeploySignalAuditRunning,
  listDeploySignalAudits,
  runDeploySignalAudit,
  runVodCanaryProbe,
} from '../services/deploySignalAuditService.ts';
import {
  formatSignalLearningMarkdown,
  getSignalLearningSnapshot,
  inferLiveContextBucket,
  recordSignalOutcome,
} from '../services/signalLearningEngine.ts';
import { extractVodHostKey } from '../services/vodHostCircuitBreaker.ts';

export const clientErrorReportSchema = z.object({
  message: z.string().trim().min(1).max(400),
  stack: z.string().max(1200).optional(),
  source: z.string().max(240).optional(),
  platform: z.string().max(32).optional(),
  vertical: z.string().max(32).optional(),
  appVersion: z.string().max(32).optional(),
  component: z.enum(['frontend', 'stream']).optional(),
  severity: z.enum(['warn', 'error']).optional(),
  durationMs: z.number().finite().min(0).max(600_000).optional(),
});

const qoeBodySchema = z.object({
  vertical: z.enum(['tv', 'cine']).optional(),
  platform: z.enum(['web', 'android-mobile', 'android-tv', 'smart-tv']).optional(),
  startupMs: z.number().finite().min(0).max(60_000),
  rebufferCount: z.number().finite().min(0).max(100).optional(),
  rebufferMs: z.number().finite().min(0).max(600_000).optional(),
  resolution: z.string().max(24).optional(),
  stallFailoverUsed: z.boolean().optional(),
  sourceUrl: z.string().max(600).optional(),
  requestId: z.string().max(64).optional(),
  failed: z.boolean().optional(),
});

const rumBodySchema = z.object({
  lcp: z.number().finite().min(0).max(600_000),
  cls: z.number().finite().min(0).max(10),
  inp: z.number().finite().min(0).max(600_000),
  ua: z.string().max(300).optional(),
});

export interface RumSample {
  ts: number;
  lcp: number;
  cls: number;
  inp: number;
  ua?: string;
}

const rumRingBuffer: RumSample[] = [];
const MAX_RUM_SAMPLES = 100;

export function getRumSummary(): {
  count: number;
  latest: Omit<RumSample, 'ua'> | null;
} {
  const latest = rumRingBuffer[rumRingBuffer.length - 1];
  return {
    count: rumRingBuffer.length,
    latest: latest ? { ts: latest.ts, lcp: latest.lcp, cls: latest.cls, inp: latest.inp } : null,
  };
}

const clientVitalsBodySchema = z.object({
  platform: z.string().max(32).optional(),
  vertical: z.string().max(32).optional(),
  ttfbMs: z.number().finite().min(0).max(120_000).optional(),
  fcpMs: z.number().finite().min(0).max(120_000).optional(),
  lcpMs: z.number().finite().min(0).max(120_000).optional(),
  cls: z.number().finite().min(0).max(10).optional(),
  domInteractiveMs: z.number().finite().min(0).max(120_000).optional(),
  effectiveNetworkType: z.string().max(16).optional(),
  downlinkMbps: z.number().finite().min(0).max(1000).optional(),
  rttMs: z.number().finite().min(0).max(30_000).optional(),
  swActive: z.boolean().optional(),
  standalonePwa: z.boolean().optional(),
  jsHeapMb: z.number().finite().min(0).max(8192).optional(),
  appVersion: z.string().max(32).optional(),
});

export interface QoeSample {
  id: string;
  ts: number;
  platform: 'web' | 'android-mobile' | 'android-tv' | 'smart-tv';
  startupMs: number;
  rebufferCount: number;
  rebufferMs: number;
  resolution?: string;
  stallFailoverUsed?: boolean;
  sourceUrl?: string;
  requestId?: string;
  failed?: boolean;
}

const qoeRingBuffer: QoeSample[] = [];
const MAX_QOE_SAMPLES = 250;
const appReleaseCache = new LruTtlCache<string, Record<string, unknown>>(10, 60_000);
const refreshCooldownByIp = new LruTtlCache<string, number>(500, 45_000);
const qoeRateByIp = new LruTtlCache<string, { count: number; resetAt: number }>(1000, 60_000);
const VALID_CLIENT_PLATFORMS = new Set<AppPlatformVertical>([
  'web',
  'pwa',
  'android-mobile',
  'android-tv',
  'smart-tv',
  'music-app',
]);
const VALID_CLIENT_VERTICALS = new Set<AppFeatureVertical>([
  'cine',
  'futbol',
  'tv',
  'iptv',
  'music',
  'kids',
  'juegos',
  'admin',
]);

function getClientIp(req: express.Request): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function hasValidInternalMetricsToken(req: express.Request): boolean {
  const expected = process.env.INTERNAL_METRICS_TOKEN || '';
  if (!expected) return true;
  const provided = String(
    req.headers['x-internal-token'] || req.query.token || ''
  ).trim();
  return provided === expected;
}

export interface HealthRouteDeps {
  getStats: () => {
    roomsCount: number;
    connectedClientsCount: number;
    uptimeSec: number;
    activeDvbSessions?: number;
  };
  getPublicOrigin: (req: express.Request) => string;
  refreshChannelHealth?: (force?: boolean) => Promise<void>;
  isShuttingDown?: () => boolean;
}

// ── Improvement #27: deep health resources (memory + disk) ─────────────────
// Thresholds are intentionally conservative: /health stays a cheap liveness
// probe (no external calls) but exposes enough signal for external monitors
// to flip an alert before the process or the disk actually dies.
const MEM_HEAP_USED_WARN_PCT = Number(process.env.HEALTH_MEM_HEAP_USED_WARN_PCT || 85);
const MEM_RSS_WARN_PCT = Number(process.env.HEALTH_MEM_RSS_WARN_PCT || 90);
const DISK_USED_WARN_PCT = Number(process.env.HEALTH_DISK_USED_WARN_PCT || 85);
const DISK_USED_CRIT_PCT = Number(process.env.HEALTH_DISK_USED_CRIT_PCT || 95);
const HEALTH_DISK_PATH = process.env.HEALTH_DISK_PATH || ROOT_DIR;

interface DiskUsageSnapshot {
  available: boolean;
  totalBytes: number;
  freeBytes: number;
  usedPct: number;
}

// statfs is a single syscall — safe to run on every health probe. Cached only
// briefly to avoid blocking the event loop if the underlying FS stalls (e.g.
// a hung network mount); the cached value is at most 5 seconds old.
let diskSnapshotCache: { at: number; value: DiskUsageSnapshot } | null = null;
const DISK_SNAPSHOT_TTL_MS = 5_000;

function readDiskUsageSnapshot(): DiskUsageSnapshot {
  const now = Date.now();
  if (diskSnapshotCache && now - diskSnapshotCache.at < DISK_SNAPSHOT_TTL_MS) {
    return diskSnapshotCache.value;
  }
  let value: DiskUsageSnapshot;
  try {
    const s = fs.statfsSync(HEALTH_DISK_PATH);
    const totalBytes = s.blocks * s.bsize;
    // bavail = free blocks available to unprivileged users (the honest number
    // for "can we still write logs / caches here").
    const freeBytes = s.bavail * s.bsize;
    const usedPct =
      totalBytes > 0 ? Math.round((1 - s.bavail / s.blocks) * 1000) / 10 : 0;
    value = { available: true, totalBytes, freeBytes, usedPct };
  } catch {
    // statfs can fail on exotic mounts — degrade gracefully, never 500.
    value = { available: false, totalBytes: 0, freeBytes: 0, usedPct: 0 };
  }
  diskSnapshotCache = { at: now, value };
  return value;
}

type OverallStatus = 'ok' | 'degraded' | 'down';

interface ResourceHealthReport {
  status: OverallStatus;
  reasons: string[];
  memory: {
    heapUsedMb: number;
    heapTotalMb: number;
    rssMb: number;
    heapUsedPct: number;
    rssPct: number;
  };
  disk: {
    available: boolean;
    totalGb: number;
    freeGb: number;
    usedPct: number;
  };
}

function buildResourceHealthReport(deps: HealthRouteDeps): ResourceHealthReport {
  const reasons: string[] = [];
  const mem = process.memoryUsage();
  const heapTotal = Math.max(1, mem.heapTotal);
  const heapUsedPct = Math.round((mem.heapUsed / heapTotal) * 1000) / 10;
  // rssPct uses os.totalmem() so the number is meaningful on containers where
  // the cgroup limit differs from host RAM. Falls back to heapTotal if os
  // cannot report total memory (never expected on Linux).
  const totalMemBytes = os.totalmem() || heapTotal;
  const rssPct = Math.round((mem.rss / totalMemBytes) * 1000) / 10;
  const disk = readDiskUsageSnapshot();

  if (heapUsedPct >= MEM_HEAP_USED_WARN_PCT) reasons.push('heap_used_high');
  if (rssPct >= MEM_RSS_WARN_PCT) reasons.push('rss_high');
  if (disk.available) {
    if (disk.usedPct >= DISK_USED_CRIT_PCT) reasons.push('disk_critical');
    else if (disk.usedPct >= DISK_USED_WARN_PCT) reasons.push('disk_used_high');
  }

  let status: OverallStatus = 'ok';
  if (reasons.length > 0) status = 'degraded';
  // A configured-but-dead primary datastore means the app is serving degraded
  // content at best; 'down' is reserved for the process being unable to serve
  // at all (which this handler, by definition, is not doing).
  const storage = getTelemetryStorageStatus();
  const postgresDown = storage.postgresConfigured && !storage.postgresReady;
  if (postgresDown) reasons.push('postgres_not_ready');

  return {
    status,
    reasons,
    memory: {
      heapUsedMb: Math.round(mem.heapUsed / 1048576),
      heapTotalMb: Math.round(mem.heapTotal / 1048576),
      rssMb: Math.round(mem.rss / 1048576),
      heapUsedPct,
      rssPct,
    },
    disk: {
      available: disk.available,
      totalGb: Math.round((disk.totalBytes / 1073741824) * 10) / 10,
      freeGb: Math.round((disk.freeBytes / 1073741824) * 10) / 10,
      usedPct: disk.usedPct,
    },
  };
}

export function getQoeRingBufferSnapshot(): QoeSample[] {
  return [...qoeRingBuffer];
}

export function registerOperationalRoutes(
  app: express.Express,
  deps: HealthRouteDeps
): void {
  // Health & Readiness endpoints (Docker / Dokploy / Traefik healthchecks, zero external calls)
  app.get(['/health', '/healthz', '/_ah/health', '/api/health'], (_req, res) => {
    const stats = deps.getStats();
    const snap = runtimeMetrics.getSnapshot();
    const storage = getTelemetryStorageStatus();
    const mediaPlane = getMediaPlaneSnapshot();
    // Improvement #27: aggregate status + memory/disk signals for monitors.
    const resources = buildResourceHealthReport(deps);
    res.json({
      ok: true,
      status: resources.status,
      statusReasons: resources.reasons,
      memory: resources.memory,
      disk: resources.disk,
      appName: 'Riffan TV',
      service: 'riffantv-engine',
      version: ENV.appVersionName,
      tag: `v${ENV.appVersionName}`,
      channel: 'stable',
      uptimeSec: stats.uptimeSec,
      rooms: stats.roomsCount,
      clients: stats.connectedClientsCount,
      eventLoopP95Ms: snap.eventLoop.p95Ms,
      storageDriver: storage.activeDriver,
      postgres: {
        configured: storage.postgresConfigured,
        ready: storage.postgresReady,
        latencyMs: storage.postgres?.lastQueryLatencyMs ?? null,
      },
      redis: {
        configured: storage.redisConfigured,
        ready: storage.redisReady,
        mode: storage.redis?.mode ?? 'memory-fallback',
        latencyMs: storage.redis?.lastLatencyMs ?? null,
      },
      worker: snap.worker,
      workerPlane: getWorkerPlaneMode(),
      synthetic: getSyntheticHealthSnapshot().latest,
      sse: livePushHub.getStats(),
      mediaPlane: {
        deploymentMode: mediaPlane.deploymentMode,
        activeDvbFfmpegSessions: mediaPlane.activeDvbFfmpegSessions,
        directPlayEligiblePct: mediaPlane.directPlayEligiblePct,
        turboStream: {
          enabled: mediaPlane.turboStream.enabled,
          edgeRedirect: mediaPlane.turboStream.edgeRedirect,
          approvedRoutes: mediaPlane.turboStream.approvedRoutes,
          active: mediaPlane.turboStream.active,
          coolingRoutes: mediaPlane.turboStream.coolingRoutes,
          redisBreakerSyncReady: mediaPlane.turboStream.redisBreakerSyncReady,
          cacheHitRatioPct: mediaPlane.turboStream.cache.hitRatioPct,
          rustSharePct: mediaPlane.turboStream.performance.transportShare.rustSharePct,
          verifiedMediaSegments:
            mediaPlane.turboStream.performance.mediaDelivery.verifiedMediaSegments,
          verifiedMediaBytes: mediaPlane.turboStream.performance.mediaDelivery.verifiedMediaBytes,
          ttfbP95Ms: mediaPlane.turboStream.performance.latencies.ttfb.p95Ms,
        },
      },
      microservices: serviceMesh.getAllStatuses().map((s) => ({
        id: s.id,
        status: s.status,
        avgLatencyMs: s.avgLatencyMs,
        requestsTotal: s.requestsTotal,
      })),
      channelHealth: channelHealthMonitor.getSummary(),
      rum: getRumSummary(),
      ts: Date.now(),
    });
  });

  // Lightweight RUM ingestion (LCP/CLS/INP) — in-memory ring buffer, no persistence
  app.post(
    '/api/rum',
    createSlidingWindowRateLimiter({
      maxRequests: 20,
      windowMs: 60_000,
      keyPrefix: 'rum-ingest',
    }),
    validateBody(rumBodySchema),
    (req, res) => {
      const body = req.body as z.infer<typeof rumBodySchema>;
      const sample: RumSample = {
        ts: Date.now(),
        lcp: Math.round(body.lcp),
        cls: Number(body.cls.toFixed(4)),
        inp: Math.round(body.inp),
        ua: body.ua ? body.ua.slice(0, 300) : undefined,
      };
      rumRingBuffer.push(sample);
      if (rumRingBuffer.length > MAX_RUM_SAMPLES) {
        rumRingBuffer.shift();
      }
      return res.json({ success: true });
    }
  );

  app.get('/api/health/synthetic', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (String(req.query.run || '') === '1') {
      await runSyntheticHealthProbe().catch(() => {});
    }
    const snapshot = getSyntheticHealthSnapshot();
    res.json({ ok: true, ...snapshot, ts: Date.now() });
  });

  app.get('/api/health/self-healing', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (String(req.query.run || '') === '1') {
      await runSelfHealingCycle({ force: true }).catch(() => {});
    }
    res.json({ ok: true, ...getSelfHealingSnapshot(), ts: Date.now() });
  });

  app.get('/api/channels/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      summary: channelHealthMonitor.getSummary(),
      tracks: channelHealthMonitor.getAllTrackStatuses(),
      ts: Date.now(),
    });
  });

  app.post('/api/channels/health/refresh', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (process.env.INTERNAL_METRICS_TOKEN && !hasValidInternalMetricsToken(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized metrics refresh' });
    }
    const clientIp = getClientIp(req);
    const lastTrigger = refreshCooldownByIp.get(clientIp);
    const now = Date.now();
    if (lastTrigger && now - lastTrigger < 45_000) {
      const retryAfterSec = Math.ceil((45_000 - (now - lastTrigger)) / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        ok: false,
        error: 'Channel health probe cooldown active',
        retryAfterSec,
      });
    }
    refreshCooldownByIp.set(clientIp, now);
    if (deps.refreshChannelHealth) {
      await deps.refreshChannelHealth(true);
    }
    return res.json({
      ok: true,
      summary: channelHealthMonitor.getSummary(),
      ts: Date.now(),
    });
  });

  app.get('/api/services/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      services: serviceMesh.getAllStatuses(),
      ts: Date.now(),
    });
  });

  app.get(['/ready', '/api/ready'], (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const shuttingDown = Boolean(deps.isShuttingDown?.());
    const storage = getTelemetryStorageStatus();
    const snap = runtimeMetrics.getSnapshot();
    const eventLoopMaxMs = Number(process.env.READY_MAX_EVENT_LOOP_P95_MS || 500);
    const eventLoopHealthy = snap.eventLoop.p95Ms <= eventLoopMaxMs;
    const postgresHealthy = !storage.postgresConfigured || storage.postgresReady;
    const redisHealthy = !storage.redisConfigured || storage.redisReady;

    const reasons: string[] = [];
    if (shuttingDown) reasons.push('shutting_down');
    if (!postgresHealthy) reasons.push('postgres_not_ready');
    if (!redisHealthy) reasons.push('redis_not_ready');
    if (!eventLoopHealthy) reasons.push('event_loop_overloaded');

    const ready = reasons.length === 0;
    return res.status(ready ? 200 : 503).json({
      ready,
      reasons,
      checks: {
        shuttingDown,
        postgres: storage.postgresConfigured ? (storage.postgresReady ? 'ready' : 'degraded') : 'unconfigured',
        redis: storage.redisConfigured ? (storage.redisReady ? 'ready' : 'degraded') : 'unconfigured',
        eventLoopP95Ms: snap.eventLoop.p95Ms,
        eventLoopHealthy,
      },
      ts: Date.now(),
    });
  });

  app.get('/metrics', (req, res) => {
    if (process.env.INTERNAL_METRICS_TOKEN && !hasValidInternalMetricsToken(req)) {
      return res.status(401).send('# Unauthorized\n');
    }
    const stats = deps.getStats();
    const snap = runtimeMetrics.getSnapshot();
    const storage = getTelemetryStorageStatus();
    const mediaPlane = getMediaPlaneSnapshot();
    const services = serviceMesh.getAllStatuses();
    const channelSummary = channelHealthMonitor.getSummary();
    const mem = process.memoryUsage();
    const lines = [
      '# HELP riffan_uptime_seconds Process uptime in seconds',
      '# TYPE riffan_uptime_seconds gauge',
      `riffan_uptime_seconds ${stats.uptimeSec}`,
      '# HELP riffan_process_resident_memory_bytes Process RSS memory in bytes',
      '# TYPE riffan_process_resident_memory_bytes gauge',
      `riffan_process_resident_memory_bytes ${mem.rss}`,
      '# HELP riffan_process_heap_used_bytes V8 heap used in bytes',
      '# TYPE riffan_process_heap_used_bytes gauge',
      `riffan_process_heap_used_bytes ${mem.heapUsed}`,
      '# HELP riffan_connected_clients Current WebSocket connected clients',
      '# TYPE riffan_connected_clients gauge',
      `riffan_connected_clients ${stats.connectedClientsCount}`,
      '# HELP riffan_active_rooms Active watch-party rooms',
      '# TYPE riffan_active_rooms gauge',
      `riffan_active_rooms ${stats.roomsCount}`,
      '# HELP riffan_event_loop_p95_ms Node.js event loop delay p95 in ms',
      '# TYPE riffan_event_loop_p95_ms gauge',
      `riffan_event_loop_p95_ms ${snap.eventLoop.p95Ms}`,
      '# HELP riffan_postgres_ready PostgreSQL 18 connection readiness (1=ready, 0=fallback)',
      '# TYPE riffan_postgres_ready gauge',
      `riffan_postgres_ready ${storage.postgresReady ? 1 : 0}`,
      '# HELP riffan_redis_ready Redis 8 connection readiness (1=ready, 0=memory-fallback)',
      '# TYPE riffan_redis_ready gauge',
      `riffan_redis_ready ${storage.redisReady ? 1 : 0}`,
      '# HELP riffan_cine_render_active Active CinePro FFmpeg render jobs',
      '# TYPE riffan_cine_render_active gauge',
      '# HELP riffan_cine_render_queued Queued CinePro FFmpeg render jobs',
      '# TYPE riffan_cine_render_queued gauge',
      '# HELP riffan_http_requests_total Total API HTTP requests recorded',
      '# TYPE riffan_http_requests_total counter',
      `riffan_http_requests_total ${snap.http.totalRequests}`,
      '# HELP riffan_http_errors_5xx_total Total API 5xx responses recorded',
      '# TYPE riffan_http_errors_5xx_total counter',
      `riffan_http_errors_5xx_total ${snap.http.errors5xx}`,
      '# HELP riffan_http_rate_limited_429_total Total HTTP 429 rate-limited responses',
      '# TYPE riffan_http_rate_limited_429_total counter',
      `riffan_http_rate_limited_429_total ${snap.http.rateLimited429}`,
      '# HELP riffan_http_avg_latency_ms Rolling average API latency in ms',
      '# TYPE riffan_http_avg_latency_ms gauge',
      `riffan_http_avg_latency_ms ${snap.http.avgLatencyMs}`,
      '# HELP riffan_active_dvb_sessions Active FFmpeg DVB transcoding sessions',
      '# TYPE riffan_active_dvb_sessions gauge',
      `riffan_active_dvb_sessions ${mediaPlane.activeDvbFfmpegSessions}`,
      '# HELP riffan_direct_play_eligible_pct Percentage of media streams eligible for direct play',
      '# TYPE riffan_direct_play_eligible_pct gauge',
      `riffan_direct_play_eligible_pct ${mediaPlane.directPlayEligiblePct}`,
      '# HELP riffan_turbo_approved_routes Number of operator-approved TurboStream routes',
      '# TYPE riffan_turbo_approved_routes gauge',
      `riffan_turbo_approved_routes ${mediaPlane.turboStream.approvedRoutes}`,
      '# HELP riffan_turbo_active_connections Current active TurboStream gateway requests',
      '# TYPE riffan_turbo_active_connections gauge',
      `riffan_turbo_active_connections ${mediaPlane.turboStream.active}`,
      '# HELP riffan_turbo_cooling_routes Routes currently in adaptive TurboStream cooldown',
      '# TYPE riffan_turbo_cooling_routes gauge',
      `riffan_turbo_cooling_routes ${mediaPlane.turboStream.coolingRoutes}`,
      '# HELP riffan_turbo_cache_hit_ratio_pct TurboStream L1 cache hit ratio percentage',
      '# TYPE riffan_turbo_cache_hit_ratio_pct gauge',
      `riffan_turbo_cache_hit_ratio_pct ${mediaPlane.turboStream.cache.hitRatioPct}`,
      '# HELP riffan_turbo_verified_media_segments_total Verified media segments streamed via TurboStream',
      '# TYPE riffan_turbo_verified_media_segments_total counter',
      `riffan_turbo_verified_media_segments_total ${mediaPlane.turboStream.performance.mediaDelivery.verifiedMediaSegments}`,
      '# HELP riffan_turbo_verified_media_bytes_total Verified media bytes streamed via TurboStream',
      '# TYPE riffan_turbo_verified_media_bytes_total counter',
      `riffan_turbo_verified_media_bytes_total ${mediaPlane.turboStream.performance.mediaDelivery.verifiedMediaBytes}`,
      '# HELP riffan_turbo_initial_fallbacks_total TurboStream requests that fell back to Node legacy proxy',
      '# TYPE riffan_turbo_initial_fallbacks_total counter',
      `riffan_turbo_initial_fallbacks_total ${mediaPlane.turboStream.initialFallbacks}`,
      '# HELP riffan_turbo_rust_share_pct Share of media deliveries served through TurboStream',
      '# TYPE riffan_turbo_rust_share_pct gauge',
      `riffan_turbo_rust_share_pct ${mediaPlane.turboStream.performance.transportShare.rustSharePct}`,
      '# HELP riffan_channel_health_tracks Channel track count grouped by health status',
      '# TYPE riffan_channel_health_tracks gauge',
      ...Object.entries(channelSummary.counts).map(
        ([status, count]) => `riffan_channel_health_tracks{status="${status}"} ${count}`
      ),
      '# HELP riffan_microservice_requests_total Requests processed per microservice node',
      '# TYPE riffan_microservice_requests_total counter',
      ...services.map(
        (s) =>
          `riffan_microservice_requests_total{service="${s.id}",status="${s.status}"} ${s.requestsTotal}`
      ),
      '# HELP riffan_microservice_errors_total Errors recorded per microservice node',
      '# TYPE riffan_microservice_errors_total counter',
      ...services.map((s) => `riffan_microservice_errors_total{service="${s.id}"} ${s.errorsTotal}`),
    ];
    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(lines.join('\n') + '\n');
  });

  // Dynamic Digital Asset Links covering mobile, tv, and legacy Android packages
  // Includes both configured env SHA-256 and active server APK signing certificate SHA-256
  app.get('/.well-known/assetlinks.json', (_req, res) => {
    const packages = Array.from(
      new Set([
        ENV.androidMobilePkg,
        ENV.androidTvPkg,
        ENV.androidMusicPkg,
        ENV.legacyAndroidPkg,
      ])
    );
    const fingerprints = Array.from(
      new Set([getApkSigningCertSha256(), ENV.androidCertSha256].filter(Boolean))
    );
    const statements = packages.map((packageName) => ({
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: packageName,
        sha256_cert_fingerprints: fingerprints,
      },
    }));
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json(statements);
  });

  // Canonical Semantic Version Endpoint (/api/version) — never cached so clients detect releases immediately
  app.get('/api/version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    const cleanVer = String(ENV.appVersionName || '1.0.0').replace(/^v/i, '');
    const parts = cleanVer.split('.').map((n) => parseInt(n, 10) || 0);
    const build = getTvBuildSignature(ROOT_DIR);
    return res.json({
      ok: true,
      success: true,
      app: 'Riffan TV',
      version: cleanVer,
      tag: `v${cleanVer}`,
      channel: 'stable',
      semver: {
        major: parts[0] ?? 1,
        minor: parts[1] ?? 0,
        patch: parts[2] ?? 0,
      },
      build,
      releasedAt: new Date().toISOString().slice(0, 10) + 'T12:00:00Z',
    });
  });

  // In-App & Android Native OTA Manifest Endpoint (/api/app/latest)
  app.get('/api/app/latest', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    const platformParam = String(req.query.platform || 'all').toLowerCase();
    const origin = deps.getPublicOrigin(req);
    const tvBuild = getTvBuildSignature(ROOT_DIR);
    const cacheKey = `${origin}:${platformParam}:${tvBuild}`;
    const cached = appReleaseCache.get(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    const mobileApkPath = path.join(ROOT_DIR, 'public', 'RIFFAN-TV.apk');
    const tvApkPath = path.join(ROOT_DIR, 'public', 'RIFFAN-TV-TV.apk');
    const musicApkPath = path.join(ROOT_DIR, 'public', 'RIFFAN-MUSIC.apk');
    const getStatBytes = async (p: string) =>
      fs.promises
        .stat(p)
        .then((s) => s.size)
        .catch(() => 0);

    let [mobileBytes, tvBytes, musicBytes] = await Promise.all([
      getStatBytes(mobileApkPath),
      getStatBytes(tvApkPath),
      getStatBytes(musicApkPath),
    ]);
    if (!mobileBytes) {
      try {
        mobileBytes = buildSignedApkBuffer('mobile', origin).length;
      } catch {
        mobileBytes = 0;
      }
    }
    if (!tvBytes) {
      try {
        tvBytes = buildSignedApkBuffer('tv', origin).length;
      } catch {
        tvBytes = 0;
      }
    }
    if (!musicBytes) {
      try {
        musicBytes = buildSignedApkBuffer('music', origin).length;
      } catch {
        musicBytes = 0;
      }
    }

    const payload = {
      success: true,
      app: 'Riffan TV',
      channel: 'stable',
      versionName: ENV.appVersionName,
      tag: `v${ENV.appVersionName}`,
      releasedAt: new Date().toISOString().slice(0, 10) + 'T12:00:00Z',
      web: {
        version: ENV.appVersionName,
        build: tvBuild,
        minReloadPrompt: false,
      },
      tvWeb: {
        version: ENV.appVersionName,
        build: tvBuild,
        checkIntervalMs: 45_000,
        autoUpdate: true,
      },
      mobile: {
        packageName: ENV.androidMobilePkg,
        versionCode: ENV.appVersionCodeMobile,
        versionName: ENV.appVersionName,
        minSupportedVersionCode: 100,
        forceUpdate: false,
        apkUrl: `${origin}/RIFFAN-TV.apk?v=${ENV.appVersionCodeMobile}`,
        sizeBytes: mobileBytes,
        changelog: {
          es: 'Riffan TV 1.0: Catálogo maestro en PostgreSQL + caché Redis ultra rápida, Deportes estilo Sofascore con clasificaciones/previas/Match Center, prioridad DIAL 54 y actualizaciones estables sin cortes.',
          ca: 'Riffan TV 1.0: Catàleg mestre en PostgreSQL + memòria cau Redis ultra ràpida, Esports estil Sofascore amb classificacions/prèvies/Match Center, prioritat DIAL 54 i actualitzacions estables sense talls.',
          en: 'Riffan TV 1.0: PostgreSQL master catalog + ultra-fast Redis cache, Sofascore-style Sports with live standings/news/Match Center, DIAL 54 priority, and seamless non-disruptive updates.',
        },
      },
      tv: {
        packageName: ENV.androidTvPkg,
        versionCode: ENV.appVersionCodeTv,
        versionName: ENV.appVersionName,
        minSupportedVersionCode: 100,
        forceUpdate: false,
        apkUrl: `${origin}/RIFFAN-TV-TV.apk?v=${ENV.appVersionCodeTv}`,
        sizeBytes: tvBytes,
        changelog: {
          es: 'Riffan TV 1.0 Smart TV: Receptor ES5 ultra estable para Tizen, webOS y Google TV, zapping instantáneo con scoring de señal, agenda deportiva completa y actualización OTA segura.',
          ca: 'Riffan TV 1.0 Smart TV: Receptor ES5 ultra estable per a Tizen, webOS i Google TV, zàping instantani amb puntuació de senyal, agenda esportiva completa i actualització OTA segura.',
          en: 'Riffan TV 1.0 Smart TV: Rock-solid ES5 receiver for Tizen, webOS and Google TV, instant zapping with live signal scoring, complete sports schedule, and safe OTA updates.',
        },
      },
      music: {
        packageName: ENV.androidMusicPkg,
        versionCode: ENV.appVersionCodeMusic,
        versionName: ENV.appVersionName,
        minSupportedVersionCode: 100,
        forceUpdate: false,
        apkUrl: `${origin}/RIFFAN-MUSIC.apk?v=${ENV.appVersionCodeMusic}`,
        sizeBytes: musicBytes,
        changelog: {
          es: 'Riffan Music 1.0: Audio 8D HRTF continuo en segundo plano, ecualizador Hi-Fi de 10 bandas, letras sincronizadas y actualización automática estable.',
          ca: 'Riffan Music 1.0: Àudio 8D HRTF continu en segon pla, equalitzador Hi-Fi de 10 bandes, lletres sincronitzades i actualització automàtica estable.',
          en: 'Riffan Music 1.0: Continuous background 8D HRTF playback, 10-band Hi-Fi equalizer, synced lyrics, and stable automatic updates.',
        },
      },
    };

    appReleaseCache.set(cacheKey, payload);
    return res.json(payload);
  });

  // RUM (Real User Metrics) - LCP/CLS/INP lightweight ingestion
  app.post('/api/rum', validateBody(rumBodySchema), (req, res) => {
    const body = req.body as z.infer<typeof rumBodySchema>;
    const sample: RumSample = {
      ts: Date.now(),
      lcp: body.lcp,
      cls: body.cls,
      inp: body.inp,
      ua: body.ua,
    };
    rumRingBuffer.push(sample);
    if (rumRingBuffer.length > MAX_RUM_SAMPLES) rumRingBuffer.shift();
    res.json({ success: true, count: rumRingBuffer.length });
  });

  // Playback Quality-of-Experience (QoE) Telemetry Ingestion (F8.7)
  app.post('/api/metrics/qoe', validateBody(qoeBodySchema), (req, res) => {
    const clientIp = getClientIp(req);
    const now = Date.now();
    const bucket = qoeRateByIp.get(clientIp);
    if (bucket && now < bucket.resetAt && bucket.count >= 40) {
      return res.status(429).json({ success: false, error: 'QoE rate limit exceeded' });
    }
    qoeRateByIp.set(
      clientIp,
      bucket && now < bucket.resetAt
        ? { count: bucket.count + 1, resetAt: bucket.resetAt }
        : { count: 1, resetAt: now + 60_000 }
    );

    const body = req.body as z.infer<typeof qoeBodySchema>;
    const sample: QoeSample = {
      id: `qoe-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ts: Date.now(),
      platform: body.platform || 'web',
      startupMs: Math.round(body.startupMs),
      rebufferCount: Math.round(body.rebufferCount || 0),
      rebufferMs: Math.round(body.rebufferMs || 0),
      resolution: body.resolution,
      stallFailoverUsed: Boolean(body.stallFailoverUsed),
      sourceUrl: body.sourceUrl,
      requestId: body.requestId,
      failed: Boolean(body.failed),
    };

    if (sample.sourceUrl) {
      channelHealthMonitor.recordPlaybackFeedback(sample.sourceUrl, {
        startupMs: sample.startupMs,
        rebufferCount: sample.rebufferCount,
        failed: sample.failed || sample.stallFailoverUsed,
      });
      const provMatch = sample.sourceUrl.match(/\/api\/providers\/(?:stream|live|vod|series-stream)\/([^/]+)/i);
      const isLiveProv = /\/api\/providers\/(?:stream|live)\//i.test(sample.sourceUrl);
      const isVodProv = /\/api\/providers\/(?:vod|series-stream)\//i.test(sample.sourceUrl);
      const qoeOk = !sample.failed && !sample.stallFailoverUsed &&
        sample.rebufferCount < 2 && (sample.rebufferMs || 0) < 5000;
      if (provMatch?.[1]) {
        recordSignalOutcome({
          domain: isVodProv ? 'vod' : 'live',
          entityType: isLiveProv ? 'live_provider' : 'vod_host',
          entityKey: provMatch[1].toLowerCase(),
          ok: qoeOk,
          latencyMs: sample.startupMs,
          contextBucket: isLiveProv ? inferLiveContextBucket() : 'global',
          errorClass: qoeOk ? 'none' : sample.stallFailoverUsed ? 'timeout' : 'network_error',
          source: 'user_qoe',
        });
      } else {
        const hostKey = extractVodHostKey(sample.sourceUrl);
        if (hostKey) {
          recordSignalOutcome({
            domain: 'vod',
            entityType: 'vod_host',
            entityKey: hostKey,
            ok: qoeOk,
            latencyMs: sample.startupMs,
            errorClass: qoeOk ? 'none' : sample.stallFailoverUsed ? 'timeout' : 'network_error',
            source: 'user_qoe',
          });
        }
      }
    }

    // Never persist provider credentials, query tokens or signed playback URLs.
    if (sample.sourceUrl) {
      sample.sourceUrl = 'source:' + createHash('sha256').update(sample.sourceUrl.split(/[?#]/, 1)[0]).digest('hex').slice(0, 32);
    }
    qoeRingBuffer.push(sample);
    if (qoeRingBuffer.length > MAX_QOE_SAMPLES) {
      qoeRingBuffer.shift();
    }
    void persistQoeSample({ ...sample, vertical: body.vertical || 'tv' });
    return res.json({ success: true, requestId: sample.requestId });
  });

  app.post('/api/metrics/client-vitals', validateBody(clientVitalsBodySchema), (req, res) => {
    const clientIp = getClientIp(req);
    const now = Date.now();
    const bucket = qoeRateByIp.get(clientIp);
    if (bucket && now < bucket.resetAt && bucket.count >= 40) {
      return res.status(429).json({ success: false, error: 'Rate limit exceeded' });
    }
    qoeRateByIp.set(
      clientIp,
      bucket && now < bucket.resetAt
        ? { count: bucket.count + 1, resetAt: bucket.resetAt }
        : { count: 1, resetAt: now + 60_000 }
    );

    const body = req.body as z.infer<typeof clientVitalsBodySchema>;
    const rawPlatform = String(body.platform || 'web') as AppPlatformVertical;
    const rawVertical = String(body.vertical || 'tv') as AppFeatureVertical;
    const roundOpt = (n: number | undefined): number | undefined =>
      typeof n === 'number' ? Math.round(n) : undefined;

    const recorded = runtimeMetrics.recordClientVitals({
      platform: VALID_CLIENT_PLATFORMS.has(rawPlatform) ? rawPlatform : 'web',
      vertical: VALID_CLIENT_VERTICALS.has(rawVertical) ? rawVertical : 'tv',
      ttfbMs: roundOpt(body.ttfbMs),
      fcpMs: roundOpt(body.fcpMs),
      lcpMs: roundOpt(body.lcpMs),
      cls: typeof body.cls === 'number' ? Number(body.cls.toFixed(4)) : undefined,
      domInteractiveMs: roundOpt(body.domInteractiveMs),
      effectiveNetworkType: body.effectiveNetworkType,
      downlinkMbps:
        typeof body.downlinkMbps === 'number' ? Number(body.downlinkMbps.toFixed(1)) : undefined,
      rttMs: roundOpt(body.rttMs),
      swActive: Boolean(body.swActive),
      standalonePwa: Boolean(body.standalonePwa),
      jsHeapMb: roundOpt(body.jsHeapMb),
      appVersion: body.appVersion,
    });

    return res.json({ success: true, id: recorded.id });
  });

  const clientErrorRateLimit = createSlidingWindowRateLimiter({
    maxRequests: 25,
    windowMs: 60_000,
    keyPrefix: 'client-errors',
  });

  app.post(
    '/api/metrics/client-errors',
    clientErrorRateLimit,
    validateBody(clientErrorReportSchema),
    (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const body = req.body as z.infer<typeof clientErrorReportSchema>;
      const severity = body.severity === 'warn' ? 'warn' : 'error';
      const obsComponent = body.component === 'stream' ? 'stream' : 'frontend';
      const requestId =
        (typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id']) || undefined;

      const event = runtimeMetrics.pushAdminEvent({
        severity,
        category: obsComponent === 'stream' ? 'media' : 'system',
        message: `[Client:${obsComponent}] ${body.message}`,
        meta: {
          source: body.source,
          platform: body.platform || 'web',
          vertical: body.vertical || 'tv',
          appVersion: body.appVersion,
          stack: body.stack,
        },
      });
      emitStructuredLog({
        level: severity,
        component: obsComponent,
        requestId,
        durationMs: body.durationMs,
        message: body.message,
        context: {
          eventId: event.id,
          platform: body.platform || 'web',
          vertical: body.vertical || 'tv',
          source: body.source,
          appVersion: body.appVersion,
        },
      });
      return res.json({ success: true, id: event.id });
    }
  );

  app.get('/api/metrics/qoe/summary', (req, res) => {
    if (process.env.INTERNAL_METRICS_TOKEN && !hasValidInternalMetricsToken(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized metrics read' });
    }
    if (qoeRingBuffer.length === 0) {
      return res.json({ count: 0, p50StartupMs: 0, p95StartupMs: 0, avgRebuffers: 0 });
    }
    const sorted = [...qoeRingBuffer].map((s) => s.startupMs).sort((a, b) => a - b);
    const p50 = sorted[Math.floor(sorted.length * 0.5)] || 0;
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] || 0;
    const avgRebuffers =
      qoeRingBuffer.reduce((acc, s) => acc + s.rebufferCount, 0) / qoeRingBuffer.length;
    logger.debug({ count: qoeRingBuffer.length, p50, p95 }, 'qoe_summary_queried');
    return res.json({
      count: qoeRingBuffer.length,
      p50StartupMs: p50,
      p95StartupMs: p95,
      avgRebuffers: Number(avgRebuffers.toFixed(2)),
    });
  });

  const playbackTraceRateLimit = createSlidingWindowRateLimiter({
    maxRequests: 60,
    windowMs: 60_000,
    keyPrefix: 'playback-trace',
  });

  app.post(
    '/api/metrics/playback-trace',
    playbackTraceRateLimit,
    validateBody(playbackTraceBodySchema),
    (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const body = req.body as z.infer<typeof playbackTraceBodySchema>;
      const saved = recordClientPlaybackTrace(body);
      void persistPlaybackTraceToPostgres(saved);
      if (saved.outcome === 'playing' || saved.outcome === 'failed' || saved.outcome === 'abandoned') {
        const proxyPath = String(saved.proxyEndpoint || '');
        const provMatch = proxyPath.match(/\/api\/providers\/(?:stream|live|vod|series-stream)\/([^/?#]+)/i);
        const entityKey = (provMatch?.[1] || saved.sourceHost || '').trim().toLowerCase();
        if (entityKey && entityKey !== 'localhost' && entityKey !== '127.0.0.1') {
          const isOk = saved.outcome === 'playing';
          const isAbort = saved.outcome === 'abandoned';
          recordSignalOutcome({
            domain: saved.contentType === 'vod' ? 'vod' : 'live',
            entityType: saved.contentType === 'live' ? (provMatch ? 'live_provider' : 'live_track') : 'vod_host',
            entityKey,
            ok: isOk,
            latencyMs: saved.ttffFromClickMs ?? saved.manifestLoadMs ?? 500,
            errorMessage: saved.failureReason || undefined,
            errorClass: isOk ? 'none' : isAbort ? 'client_abort' : undefined,
            contextBucket:
              saved.contentType === 'live'
                ? saved.platform === 'mobile'
                  ? 'mobile'
                  : inferLiveContextBucket()
                : 'global',
            source: 'user_qoe',
          });
        }
      }
      return res.json({ success: true, traceId: saved.traceId });
    }
  );

  app.get('/api/metrics/playback-traces', async (req, res) => {
    if (process.env.INTERNAL_METRICS_TOKEN && !hasValidInternalMetricsToken(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized metrics read' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const hours = Number(req.query.hours) || 24;
    const limit = Number(req.query.limit) || 40;
    const channelFilter = typeof req.query.channel === 'string' ? req.query.channel : undefined;
    const contentType =
      req.query.type === 'live' || req.query.type === 'vod' ? req.query.type : undefined;
    const minTtffMs = Number(req.query.minTtffMs) || 0;
    const onlyIssues = req.query.issues === '1' || req.query.issues === 'true';
    const report = await queryPlaybackDiagnosticsWithDatabase({
      hours,
      limit,
      channelFilter,
      contentType,
      minTtffMs,
      onlyIssues,
    });
    if (req.query.format === 'markdown' || req.query.format === 'md') {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      return res.send(formatPlaybackDiagnosticsMarkdown(report));
    }
    return res.json(report);
  });

  app.get('/api/metrics/playback-traces/report', async (req, res) => {
    if (process.env.INTERNAL_METRICS_TOKEN && !hasValidInternalMetricsToken(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized metrics read' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const hours = Number(req.query.hours) || 24;
    const limit = Number(req.query.limit) || 40;
    const channelFilter = typeof req.query.channel === 'string' ? req.query.channel : undefined;
    const contentType =
      req.query.type === 'live' || req.query.type === 'vod' ? req.query.type : undefined;
    const onlyIssues = req.query.issues === '1' || req.query.issues === 'true';
    const report = await queryPlaybackDiagnosticsWithDatabase({
      hours,
      limit,
      channelFilter,
      contentType,
      onlyIssues,
    });
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    return res.send(formatPlaybackDiagnosticsMarkdown(report));
  });

  app.get('/api/metrics/playback-traces/reports', async (req, res) => {
    if (process.env.INTERNAL_METRICS_TOKEN && !hasValidInternalMetricsToken(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized metrics read' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 30));
    const reports = await listSavedPlaybackReports(limit);
    return res.json({ ok: true, count: reports.length, reports });
  });

  app.get('/api/metrics/playback-traces/reports/latest', async (req, res) => {
    if (process.env.INTERNAL_METRICS_TOKEN && !hasValidInternalMetricsToken(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized metrics read' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const latest = await getLatestSavedPlaybackReport();
    if (!latest) {
      return res.status(404).json({ ok: false, error: 'No saved playback diagnostic reports yet' });
    }
    if (req.query.format === 'markdown' || req.query.format === 'md') {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      return res.send(latest.markdown);
    }
    return res.json({ ok: true, ...latest });
  });

  app.get('/api/metrics/playback-traces/reports/:id', async (req, res) => {
    if (process.env.INTERNAL_METRICS_TOKEN && !hasValidInternalMetricsToken(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized metrics read' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const reportId = String(req.params.id || '').trim();
    const saved = await getSavedPlaybackReportById(reportId);
    if (!saved) {
      return res.status(404).json({ ok: false, error: 'Saved report not found' });
    }
    if (req.query.format === 'markdown' || req.query.format === 'md') {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      return res.send(saved.markdown);
    }
    return res.json({ ok: true, ...saved });
  });

  app.post('/api/metrics/playback-traces/reports/snapshot', async (req, res) => {
    if (process.env.INTERNAL_METRICS_TOKEN && !hasValidInternalMetricsToken(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized metrics write' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const hours = Math.max(1, Math.min(168, Number(req.body?.hours ?? req.query.hours) || 24));
    const limit = Math.max(10, Math.min(100, Number(req.body?.limit ?? req.query.limit) || 40));
    const saved = await generateAndSavePlaybackDiagnosticReport({
      triggerType: 'manual',
      windowHours: hours,
      limit,
      onlyIfTracesPresent: false,
    });
    return res.json({ ok: true, report: saved });
  });

  app.get('/api/metrics/deploy-audits', async (req, res) => {
    if (process.env.INTERNAL_METRICS_TOKEN && !hasValidInternalMetricsToken(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized metrics read' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 20));
    const audits = await listDeploySignalAudits(limit);
    return res.json({
      ok: true,
      running: isDeploySignalAuditRunning(),
      count: audits.length,
      audits,
    });
  });

  app.get('/api/metrics/deploy-audits/latest', async (req, res) => {
    if (process.env.INTERNAL_METRICS_TOKEN && !hasValidInternalMetricsToken(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized metrics read' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const includeTracks = req.query.tracks === '1' || req.query.tracks === 'true';
    const group = typeof req.query.group === 'string' ? req.query.group : undefined;
    const onlyIssues = req.query.issues === '1' || req.query.issues === 'true';
    const latest = await getLatestDeploySignalAudit({ includeTracks, group, onlyIssues });
    if (!latest) {
      return res.status(404).json({ ok: false, error: 'No deploy signal audits recorded yet' });
    }
    if (req.query.format === 'markdown' || req.query.format === 'md') {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      return res.send(latest.markdownReport);
    }
    return res.json({ ok: true, running: isDeploySignalAuditRunning(), audit: latest });
  });

  app.get('/api/metrics/deploy-audits/:id', async (req, res) => {
    if (process.env.INTERNAL_METRICS_TOKEN && !hasValidInternalMetricsToken(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized metrics read' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const includeTracks = req.query.tracks === '1' || req.query.tracks === 'true';
    const group = typeof req.query.group === 'string' ? req.query.group : undefined;
    const onlyIssues = req.query.issues === '1' || req.query.issues === 'true';
    const audit = await getDeploySignalAuditById(String(req.params.id || ''), {
      includeTracks,
      group,
      onlyIssues,
    });
    if (!audit) {
      return res.status(404).json({ ok: false, error: 'Deploy signal audit not found' });
    }
    if (req.query.format === 'markdown' || req.query.format === 'md') {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      return res.send(audit.markdownReport);
    }
    return res.json({ ok: true, audit });
  });

  app.post('/api/metrics/deploy-audits/run', async (req, res) => {
    if (process.env.INTERNAL_METRICS_TOKEN && !hasValidInternalMetricsToken(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized metrics write' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const rawGroup = String(req.body?.group ?? req.query.group ?? 'all');
    const group =
      rawGroup === 'tdt' ||
      rawGroup === 'laliga_movistar' ||
      rawGroup === 'champions' ||
      rawGroup === 'dazn'
        ? rawGroup
        : 'all';
    const runAsync = req.body?.async !== false && req.query.async !== '0';
    if (isDeploySignalAuditRunning()) {
      return res.status(202).json({ ok: true, running: true, message: 'Deploy audit already running' });
    }
    const task = runDeploySignalAudit({ triggerType: 'manual', group, force: true });
    if (runAsync) {
      void task.catch(() => {});
      return res.status(202).json({ ok: true, running: true, group });
    }
    const audit = await task;
    return res.json({ ok: Boolean(audit), audit });
  });

  app.get('/api/metrics/signal-learning', (req, res) => {
    if (process.env.INTERNAL_METRICS_TOKEN && !hasValidInternalMetricsToken(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized metrics read' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const snapshot = getSignalLearningSnapshot();
    if (req.query.format === 'markdown' || req.query.format === 'md') {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      return res.send(formatSignalLearningMarkdown(snapshot));
    }
    return res.json({ ok: true, snapshot, ts: Date.now() });
  });

  app.get('/api/metrics/signal-learning/report.md', (req, res) => {
    if (process.env.INTERNAL_METRICS_TOKEN && !hasValidInternalMetricsToken(req)) {
      return res.status(401).send('# Unauthorized\n');
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    return res.send(formatSignalLearningMarkdown(getSignalLearningSnapshot()));
  });

  app.post('/api/metrics/signal-learning/canary-vod', async (req, res) => {
    if (process.env.INTERNAL_METRICS_TOKEN && !hasValidInternalMetricsToken(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized metrics write' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const report = await runVodCanaryProbe();
    const snapshot = getSignalLearningSnapshot();
    return res.json({ ok: true, report, snapshot, ts: Date.now() });
  });
}
