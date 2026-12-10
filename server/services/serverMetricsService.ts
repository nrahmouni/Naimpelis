import os from 'os';
import { getPostgresHealthSnapshot, onPostgresReady, type PostgresHealthSnapshot } from '../db/postgresClient.ts';
import {
  getRedisHealthSnapshot,
  pingRedisAndRefreshInfo,
  type RedisHealthSnapshot,
} from '../db/redisClient.ts';
import {
  insertServerMetricsSample,
  loadRecentServerMetricsSamples,
  type PersistedServerMetricsPoint,
} from '../db/repositories.ts';
import { channelHealthMonitor } from './channelHealthMonitor.ts';
import { getCineStudioRuntimeSummary } from './cineStudioProjectService.ts';
import { getClipRenderQueueStats } from './clipFfmpegRenderer.ts';
import { getMediaPlaneSnapshot } from './mediaPlaneRouter.ts';
import { ollamaService } from './ollamaService.ts';
import { runtimeMetrics } from './runtimeMetricsCollector.ts';
import { getActiveDvbSessionCount } from '../routes/proxies/dvbTranscoder.ts';

export interface ServerMetricsPoint extends PersistedServerMetricsPoint {
  redisReady: boolean;
  redisLatencyMs: number | null;
  redisMemoryMb: number | null;
  cineQueued: number;
}

export interface ServerMetricsSnapshotResponse {
  ok: true;
  ts: number;
  windowMinutes: number;
  sampleIntervalSec: number;
  current: {
    cpuPercent: number;
    systemCpuPercent: number;
    cpuCores: number;
    loadAvg: { m1: number; m5: number; m15: number };
    memory: {
      rssMb: number;
      heapUsedMb: number;
      heapTotalMb: number;
      systemUsedMb: number;
      systemTotalMb: number;
      systemAvailableMb: number;
      systemUsedPct: number;
    };
    eventLoopP95Ms: number;
    httpAvgMs: number;
    postgres: PostgresHealthSnapshot;
    redis: RedisHealthSnapshot;
    ollama: {
      configured: boolean;
      healthy: boolean;
      model: string;
      baseUrl: string;
      latencyMs: number | null;
      activeRequests: number;
      queuedRequests: number;
      lastError: string | null;
    };
    cineStudio: {
      totalProjects: number;
      rendering: number;
      analyzing: number;
      queued: number;
      completed: number;
      failed: number;
      maxConcurrentRenders: number;
      lockBackend: 'redis' | 'memory';
      clipQueueActive: number;
      clipQueuePending: number;
      clipLockBackend: 'redis' | 'memory-fallback';
    };
    streaming: {
      activeStreams: number;
      activeDvbSessions: number;
      channelsUp: number;
      channelsDegraded: number;
      channelsDown: number;
    };
  };
  history: ServerMetricsPoint[];
}

const SAMPLE_INTERVAL_MS = 5_000;
const PG_PERSIST_INTERVAL_MS = 60_000;
const MAX_RING_POINTS = 360;

interface CpuTimesTotals {
  idle: number;
  total: number;
}

function readSystemCpuTotals(): CpuTimesTotals {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total +=
      cpu.times.user +
      cpu.times.nice +
      cpu.times.sys +
      cpu.times.idle +
      cpu.times.irq;
  }
  return { idle, total };
}

class ServerMetricsCollector {
  private readonly ring: ServerMetricsPoint[] = [];
  private timer: NodeJS.Timeout | null = null;
  private prevCpuTotals: CpuTimesTotals = readSystemCpuTotals();
  private lastSystemCpuPct = 0;
  private lastPgPersistAt = 0;
  private hydratedFromPg = false;

  constructor() {
    onPostgresReady(() => {
      if (!this.hydratedFromPg) {
        void this.hydrateFromPostgres();
      }
    });
  }

  private async hydrateFromPostgres(): Promise<void> {
    if (this.hydratedFromPg || process.env.VITEST) return;
    const rows = await loadRecentServerMetricsSamples(60, 120).catch(() => null);
    if (!rows || rows.length === 0) return;
    this.hydratedFromPg = true;
    const existingTs = new Set(this.ring.map((p) => p.ts));
    const redisSnap = getRedisHealthSnapshot();
    const merged: ServerMetricsPoint[] = [];
    for (const r of rows) {
      if (!existingTs.has(r.ts)) {
        merged.push({
          ...r,
          redisReady: redisSnap.ready,
          redisLatencyMs: redisSnap.lastLatencyMs,
          redisMemoryMb: redisSnap.usedMemoryMb,
          cineQueued: 0,
        });
      }
    }
    const combined = [...merged, ...this.ring]
      .sort((a, b) => a.ts - b.ts)
      .slice(-MAX_RING_POINTS);
    this.ring.length = 0;
    this.ring.push(...combined);
  }

  private computeSystemCpuPercent(): number {
    const current = readSystemCpuTotals();
    const totalDelta = current.total - this.prevCpuTotals.total;
    const idleDelta = current.idle - this.prevCpuTotals.idle;
    this.prevCpuTotals = current;
    if (totalDelta <= 0) return this.lastSystemCpuPct;
    const busyPct = ((totalDelta - idleDelta) / totalDelta) * 100;
    this.lastSystemCpuPct = Number(Math.max(0, Math.min(100, busyPct)).toFixed(1));
    return this.lastSystemCpuPct;
  }

  sampleNow(): ServerMetricsPoint {
    runtimeMetrics.sampleSystemTick();
    const runtime = runtimeMetrics.getSnapshot();
    const pg = getPostgresHealthSnapshot();
    const redis = getRedisHealthSnapshot();
    const ollama = ollamaService.getStatusSnapshot();
    const cine = getCineStudioRuntimeSummary();
    const clips = getClipRenderQueueStats();
    const media = getMediaPlaneSnapshot();
    const channels = channelHealthMonitor.getSummary();
    const [load1m, load5m, load15m] = os.loadavg();
    const systemCpuPercent = this.computeSystemCpuPercent();

    const pgPoolActive = Math.max(0, pg.pool.totalCount - pg.pool.idleCount);
    const point: ServerMetricsPoint = {
      ts: Date.now(),
      cpuPercent: Number(runtime.cpuPercent.toFixed(1)),
      systemCpuPercent,
      load1m: Number(load1m.toFixed(2)),
      load5m: Number(load5m.toFixed(2)),
      load15m: Number(load15m.toFixed(2)),
      rssMb: runtime.memory.rssMb,
      heapUsedMb: runtime.memory.heapUsedMb,
      heapTotalMb: runtime.memory.heapTotalMb,
      systemUsedMb: runtime.memory.systemUsedMb,
      systemTotalMb: runtime.memory.systemTotalMb,
      systemUsedPct: runtime.memory.systemUsedPct,
      eventLoopP95Ms: runtime.eventLoop.p95Ms,
      httpAvgMs: runtime.http.avgLatencyMs,
      pgLatencyMs: pg.lastQueryLatencyMs,
      pgPoolActive,
      pgPoolIdle: pg.pool.idleCount,
      ollamaHealthy: ollama.healthy,
      ollamaLatencyMs: ollama.lastLatencyMs ?? ollama.lastHealthLatencyMs,
      activeStreams: media.metrics.activeMediaStreams + getActiveDvbSessionCount(),
      cineRendering: cine.rendering + clips.active,
      cineQueued: cine.queued + clips.queued,
      quarantinesActive: channels.counts.down,
      redisReady: redis.ready,
      redisLatencyMs: redis.lastLatencyMs,
      redisMemoryMb: redis.usedMemoryMb,
    };

    this.ring.push(point);
    if (this.ring.length > MAX_RING_POINTS) {
      this.ring.shift();
    }

    if (!process.env.VITEST && point.ts - this.lastPgPersistAt >= PG_PERSIST_INTERVAL_MS) {
      this.lastPgPersistAt = point.ts;
      void insertServerMetricsSample(point).catch(() => {});
    }

    return point;
  }

  start(): void {
    if (this.timer) return;
    this.sampleNow();
    this.timer = setInterval(() => {
      this.sampleNow();
    }, SAMPLE_INTERVAL_MS);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async getMetricsSnapshot(windowMinutes = 30): Promise<ServerMetricsSnapshotResponse> {
    const clampedWindow = Math.max(5, Math.min(360, Math.round(windowMinutes) || 30));
    if (!process.env.VITEST) {
      await pingRedisAndRefreshInfo(false).catch(() => null);
    }
    if (this.ring.length === 0) {
      this.sampleNow();
    }

    const latest = this.ring[this.ring.length - 1] ?? this.sampleNow();
    const cutoff = Date.now() - clampedWindow * 60_000;
    let history = this.ring.filter((p) => p.ts >= cutoff);

    if (clampedWindow > 30 && !process.env.VITEST) {
      const pgHistory = await loadRecentServerMetricsSamples(clampedWindow, 240).catch(() => null);
      if (pgHistory && pgHistory.length > 0) {
        const redisSnap = getRedisHealthSnapshot();
        const mapByTs = new Map<number, ServerMetricsPoint>();
        for (const r of pgHistory) {
          mapByTs.set(r.ts, {
            ...r,
            redisReady: redisSnap.ready,
            redisLatencyMs: redisSnap.lastLatencyMs,
            redisMemoryMb: redisSnap.usedMemoryMb,
            cineQueued: 0,
          });
        }
        for (const memPt of history) {
          mapByTs.set(memPt.ts, memPt);
        }
        history = Array.from(mapByTs.values())
          .sort((a, b) => a.ts - b.ts)
          .slice(-240);
      }
    }

    const runtime = runtimeMetrics.getSnapshot();
    const pg = getPostgresHealthSnapshot();
    const redis = getRedisHealthSnapshot();
    const ollama = ollamaService.getStatusSnapshot();
    const cine = getCineStudioRuntimeSummary();
    const clips = getClipRenderQueueStats();
    const media = getMediaPlaneSnapshot();
    const channels = channelHealthMonitor.getSummary();
    const [load1m, load5m, load15m] = os.loadavg();

    return {
      ok: true,
      ts: Date.now(),
      windowMinutes: clampedWindow,
      sampleIntervalSec: SAMPLE_INTERVAL_MS / 1000,
      current: {
        cpuPercent: latest.cpuPercent,
        systemCpuPercent: latest.systemCpuPercent,
        cpuCores: runtime.cpuCores,
        loadAvg: {
          m1: Number(load1m.toFixed(2)),
          m5: Number(load5m.toFixed(2)),
          m15: Number(load15m.toFixed(2)),
        },
        memory: {
          rssMb: runtime.memory.rssMb,
          heapUsedMb: runtime.memory.heapUsedMb,
          heapTotalMb: runtime.memory.heapTotalMb,
          systemUsedMb: runtime.memory.systemUsedMb,
          systemTotalMb: runtime.memory.systemTotalMb,
          systemAvailableMb: runtime.memory.systemAvailableMb,
          systemUsedPct: runtime.memory.systemUsedPct,
        },
        eventLoopP95Ms: runtime.eventLoop.p95Ms,
        httpAvgMs: runtime.http.avgLatencyMs,
        postgres: pg,
        redis,
        ollama: {
          configured: ollama.configured,
          healthy: ollama.healthy,
          model: ollama.model,
          baseUrl: ollama.baseUrl,
          latencyMs: ollama.lastLatencyMs ?? ollama.lastHealthLatencyMs,
          activeRequests: ollama.activeRequests,
          queuedRequests: ollama.queuedRequests,
          lastError: ollama.lastError,
        },
        cineStudio: {
          ...cine,
          clipQueueActive: clips.active,
          clipQueuePending: clips.queued,
          clipLockBackend: clips.lockBackend,
        },
        streaming: {
          activeStreams: media.metrics.activeMediaStreams,
          activeDvbSessions: getActiveDvbSessionCount(),
          channelsUp: channels.counts.up,
          channelsDegraded: channels.counts.degraded,
          channelsDown: channels.counts.down,
        },
      },
      history,
    };
  }
}

export const serverMetricsCollector = new ServerMetricsCollector();
