import { desc, lt } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { adminAuditEvents, qoeMetrics } from '../../src/db/schema.ts';
import {
  closePostgres,
  ensureCoreSchemaForActivePool,
  ensurePostgresSchemaTables,
  getPostgresHealthSnapshot,
  getPostgresPool,
  initializePostgres,
  isPostgresConfigured,
  isPostgresReady,
  isUndefinedTableError,
  onPostgresReady,
  recordPostgresOperationError,
  type PostgresHealthSnapshot,
} from '../db/postgresClient.ts';
import {
  closeRedis,
  getRedisHealthSnapshot,
  initializeRedis,
  isRedisConfigured,
  isRedisReady,
  type RedisHealthSnapshot,
} from '../db/redisClient.ts';
import { prunePostgresTelemetryRows } from '../db/repositories.ts';
import { insertPlaybackMetric } from '../db/masterCatalogRepository.ts';
import { logger } from '../utils/logger.ts';
import {
  isDistributedStoreEnabled,
  loadDistributedKey,
  saveDistributedKey,
} from './distributedStore.ts';
import { readJsonFile, writeJsonFileAtomic } from './localDataStore.ts';
import type { QoeSample } from '../routes/health.ts';

export type PersistenceDriver =
  | 'postgres-drizzle'
  | 'redis-cache'
  | 'redis-rest'
  | 'memory-disk';

export interface StoredAuditEvent {
  eventId: string;
  actor: string;
  action: string;
  target: string;
  severity: 'info' | 'warn' | 'error';
  details: Record<string, unknown>;
  createdAt: number;
}

const AUDIT_DISK_REL_PATH = 'admin-audit.json';
const QOE_BATCH_MAX_QUEUE = 200;
const QOE_BATCH_FLUSH_SIZE = 25;
const QOE_BATCH_FLUSH_INTERVAL_MS = 2_000;
const QOE_SHUTDOWN_FLUSH_TIMEOUT_MS = 1_500;

interface QueuedQoeInsertRow {
  sampleId: string;
  platform: string;
  vertical: string;
  startupMs: number;
  rebufferCount: number;
  rebufferMs: number;
  resolution: string | null;
  stallFailoverUsed: boolean;
  failed: boolean;
  sourceUrl: string | null;
}

let drizzleDb: ReturnType<typeof drizzle> | null = null;
let drizzlePoolRef: ReturnType<typeof getPostgresPool> = null;
const memoryAuditLog: StoredAuditEvent[] = [];
const qoeWriteQueue: QueuedQoeInsertRow[] = [];
let qoeFlushTimer: ReturnType<typeof setTimeout> | null = null;
let qoeFlushInFlight: Promise<boolean> | null = null;
let qoePgReadyHookRegistered = false;

export function getQoeWriteQueueSize(): number {
  return qoeWriteQueue.length;
}

async function flushQoeWriteQueue(): Promise<boolean> {
  if (qoeFlushTimer) {
    clearTimeout(qoeFlushTimer);
    qoeFlushTimer = null;
  }
  if (qoeFlushInFlight) return qoeFlushInFlight;
  if (qoeWriteQueue.length === 0) return true;

  const runFlush = async (): Promise<boolean> => {
    let allOk = true;
    while (qoeWriteQueue.length > 0) {
      if (!isPostgresReady()) {
        // Keep bounded ring buffer intact until PostgreSQL recovers
        scheduleQoeFlush(10_000);
        return false;
      }
      const batch = qoeWriteQueue.splice(0, QOE_BATCH_FLUSH_SIZE);
      if (batch.length === 0) break;
      try {
        const inserted = await runDrizzleWithTableRepair('qoe_insert', async (db) => {
          await db.insert(qoeMetrics).values(batch);
          return true;
        });
        if (!inserted) {
          allOk = false;
          // Re-queue tail up to QOE_BATCH_MAX_QUEUE without overflowing
          for (const item of batch) {
            if (qoeWriteQueue.length >= QOE_BATCH_MAX_QUEUE) qoeWriteQueue.shift();
            qoeWriteQueue.push(item);
          }
          scheduleQoeFlush(10_000);
          return false;
        }
      } catch (err) {
        allOk = false;
        logger.warn({ err, batchSize: batch.length }, 'qoe_postgres_insert_fallback');
        for (const item of batch) {
          if (qoeWriteQueue.length >= QOE_BATCH_MAX_QUEUE) qoeWriteQueue.shift();
          qoeWriteQueue.push(item);
        }
        scheduleQoeFlush(10_000);
        return false;
      }
    }
    return allOk;
  };

  qoeFlushInFlight = runFlush().finally(() => {
    qoeFlushInFlight = null;
  });
  return qoeFlushInFlight;
}

function scheduleQoeFlush(delayMs = QOE_BATCH_FLUSH_INTERVAL_MS): void {
  if (qoeFlushTimer) return;
  qoeFlushTimer = setTimeout(() => {
    qoeFlushTimer = null;
    void flushQoeWriteQueue();
  }, Math.max(500, delayMs));
  qoeFlushTimer.unref?.();
}

function bindDrizzleToSharedPool(): ReturnType<typeof drizzle> | null {
  const pool = getPostgresPool();
  if (!pool) {
    drizzleDb = null;
    drizzlePoolRef = null;
    return null;
  }
  if (!drizzleDb || drizzlePoolRef !== pool) {
    drizzleDb = drizzle(pool);
    drizzlePoolRef = pool;
  }
  return drizzleDb;
}

async function runDrizzleWithTableRepair<T>(
  label: string,
  fn: (db: ReturnType<typeof drizzle>) => Promise<T>
): Promise<T | null> {
  if (!isPostgresReady()) return null;
  await ensureCoreSchemaForActivePool();
  const db = bindDrizzleToSharedPool();
  if (!db) return null;
  try {
    return await fn(db);
  } catch (err) {
    if (isUndefinedTableError(err)) {
      logger.warn({ label }, 'telemetry_postgres_undefined_table_repairing');
      const repaired = await ensurePostgresSchemaTables();
      if (repaired) {
        const refreshedDb = bindDrizzleToSharedPool();
        if (refreshedDb) {
          try {
            return await fn(refreshedDb);
          } catch (retryErr) {
            recordPostgresOperationError(label, retryErr);
            throw retryErr;
          }
        }
      }
    }
    recordPostgresOperationError(label, err);
    throw err;
  }
}

export async function initializeTelemetryStore(): Promise<void> {
  try {
    const parsed = await readJsonFile<unknown>(AUDIT_DISK_REL_PATH, []);
    if (Array.isArray(parsed)) {
      for (const item of parsed.slice(0, 100)) {
        if (
          item &&
          typeof item === 'object' &&
          typeof (item as { eventId?: unknown }).eventId === 'string'
        ) {
          memoryAuditLog.push(item as StoredAuditEvent);
        }
      }
    }
  } catch {
    // ignore corrupted audit cache
  }

  if (!qoePgReadyHookRegistered) {
    qoePgReadyHookRegistered = true;
    onPostgresReady(() => {
      if (qoeWriteQueue.length > 0) {
        scheduleQoeFlush(500);
      }
    });
  }

  const [pgConnected] = await Promise.all([
    initializePostgres().catch(() => false),
    initializeRedis().catch(() => false),
  ]);

  if (pgConnected) {
    await ensureCoreSchemaForActivePool().catch(() => false);
    bindDrizzleToSharedPool();
    logger.info('postgres_drizzle_telemetry_store_connected');
  }
}

export async function closeTelemetryStore(): Promise<void> {
  if (qoeFlushTimer) {
    clearTimeout(qoeFlushTimer);
    qoeFlushTimer = null;
  }
  if (qoeWriteQueue.length > 0 || qoeFlushInFlight) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      await Promise.race([
        flushQoeWriteQueue().catch(() => false),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, QOE_SHUTDOWN_FLUSH_TIMEOUT_MS);
          timer.unref?.();
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  qoeWriteQueue.length = 0;
  drizzleDb = null;
  drizzlePoolRef = null;
  await Promise.allSettled([closePostgres(), closeRedis()]);
}

export function getTelemetryStorageStatus(): {
  activeDriver: PersistenceDriver;
  postgresConfigured: boolean;
  postgresReady: boolean;
  postgresInitError: string | null;
  postgres: PostgresHealthSnapshot;
  redisConfigured: boolean;
  redisReady: boolean;
  redis: RedisHealthSnapshot;
  redisRestConfigured: boolean;
  diskFallbackPath: string;
  auditLogCount: number;
} {
  const pgSnapshot = getPostgresHealthSnapshot();
  const redisSnapshot = getRedisHealthSnapshot();
  const activeDriver: PersistenceDriver = pgSnapshot.ready
    ? 'postgres-drizzle'
    : redisSnapshot.ready
      ? 'redis-cache'
      : isDistributedStoreEnabled()
        ? 'redis-rest'
        : 'memory-disk';

  return {
    activeDriver,
    postgresConfigured: isPostgresConfigured(),
    postgresReady: isPostgresReady(),
    postgresInitError: pgSnapshot.lastError,
    postgres: pgSnapshot,
    redisConfigured: isRedisConfigured(),
    redisReady: isRedisReady(),
    redis: redisSnapshot,
    redisRestConfigured: isDistributedStoreEnabled(),
    diskFallbackPath: AUDIT_DISK_REL_PATH,
    auditLogCount: memoryAuditLog.length,
  };
}

export async function persistQoeSample(
  sample: QoeSample & { vertical?: string }
): Promise<void> {
  while (qoeWriteQueue.length >= QOE_BATCH_MAX_QUEUE) {
    qoeWriteQueue.shift();
  }
  qoeWriteQueue.push({
    sampleId: sample.id,
    platform: sample.platform,
    vertical: sample.vertical || 'tv',
    startupMs: sample.startupMs,
    rebufferCount: sample.rebufferCount,
    rebufferMs: sample.rebufferMs,
    resolution: sample.resolution || null,
    stallFailoverUsed: Boolean(sample.stallFailoverUsed),
    failed: Boolean(sample.failed),
    sourceUrl: sample.sourceUrl || null,
  });

  if (isPostgresReady()) {
    void insertPlaybackMetric({
      sampleId: sample.id,
      platform: sample.platform,
      deviceProfile: sample.platform,
      vertical: sample.vertical || 'tv',
      entityType: sample.vertical === 'cine' ? 'movie' : 'channel',
      sourceUrl: sample.sourceUrl || null,
      ttffMs: sample.startupMs,
      startupMs: sample.startupMs,
      rebufferCount: sample.rebufferCount,
      rebufferMs: sample.rebufferMs,
      resolution: sample.resolution || null,
      failoverUsed: Boolean(sample.stallFailoverUsed),
      failed: Boolean(sample.failed),
      createdAt: sample.ts || Date.now(),
    }).catch(() => {});

    if (process.env.VITEST || qoeWriteQueue.length >= QOE_BATCH_FLUSH_SIZE) {
      const ok = await flushQoeWriteQueue();
      if (ok) return;
    } else {
      scheduleQoeFlush();
      return;
    }
  } else if (isPostgresConfigured()) {
    scheduleQoeFlush(10_000);
  }

  if (isDistributedStoreEnabled()) {
    await saveDistributedKey(`qoe:latest:${sample.platform}`, sample, 3600).catch(() => {});
  }
}

export async function persistAdminAuditEvent(
  evt: Omit<StoredAuditEvent, 'eventId' | 'createdAt'>
): Promise<StoredAuditEvent> {
  const full: StoredAuditEvent = {
    eventId: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
    ...evt,
  };

  memoryAuditLog.unshift(full);
  if (memoryAuditLog.length > 150) memoryAuditLog.pop();

  if (isPostgresReady()) {
    try {
      await runDrizzleWithTableRepair('admin_audit_insert', async (db) => {
        await db.insert(adminAuditEvents).values({
          eventId: full.eventId,
          actor: full.actor,
          action: full.action,
          target: full.target,
          severity: full.severity,
          details: full.details,
        });
      });
    } catch (err) {
      logger.warn({ err }, 'admin_audit_postgres_insert_error');
    }
  }

  if (isDistributedStoreEnabled()) {
    void saveDistributedKey('admin:audit-recent', memoryAuditLog.slice(0, 50), 86400).catch(
      () => {}
    );
  }

  void writeJsonFileAtomic(AUDIT_DISK_REL_PATH, memoryAuditLog.slice(0, 100)).catch(() => {});
  return full;
}

export async function loadRecentAdminAuditEvents(limit = 60): Promise<StoredAuditEvent[]> {
  const safeLimit = Math.max(1, Math.min(200, Number.isFinite(limit) ? Math.round(limit) : 60));
  if (isPostgresReady()) {
    try {
      const rows = await runDrizzleWithTableRepair('admin_audit_load', (db) =>
        db
          .select()
          .from(adminAuditEvents)
          .orderBy(desc(adminAuditEvents.createdAt))
          .limit(safeLimit)
      );
      if (rows) {
        return rows.map((r) => ({
          eventId: r.eventId,
          actor: r.actor,
          action: r.action,
          target: r.target,
          severity: (r.severity as 'info' | 'warn' | 'error') || 'info',
          details: (r.details || {}) as Record<string, unknown>,
          createdAt: r.createdAt instanceof Date ? r.createdAt.getTime() : Date.now(),
        }));
      }
    } catch (err) {
      logger.warn({ err }, 'admin_audit_postgres_load_fallback');
    }
  }

  if (memoryAuditLog.length === 0 && isDistributedStoreEnabled()) {
    const remote = await loadDistributedKey<StoredAuditEvent[]>('admin:audit-recent');
    if (Array.isArray(remote)) {
      memoryAuditLog.push(...remote);
    }
  }

  return memoryAuditLog.slice(0, safeLimit);
}

export async function pruneOldTelemetryRecords(
  maxAgeDays = 14
): Promise<{ removedMemory: number }> {
  const safeDays = Math.max(1, Math.min(90, Math.round(maxAgeDays)));
  const cutoffMs = Date.now() - safeDays * 86_400_000;
  let removedMemory = 0;

  for (let i = memoryAuditLog.length - 1; i >= 0; i--) {
    if (memoryAuditLog[i].createdAt < cutoffMs) {
      memoryAuditLog.splice(i, 1);
      removedMemory++;
    }
  }

  if (removedMemory > 0) {
    void writeJsonFileAtomic(AUDIT_DISK_REL_PATH, memoryAuditLog.slice(0, 100)).catch(() => {});
  }

  if (isPostgresReady()) {
    const cutoffDate = new Date(cutoffMs);
    try {
      await runDrizzleWithTableRepair('telemetry_ttl_prune', async (db) => {
        await db.delete(qoeMetrics).where(lt(qoeMetrics.createdAt, cutoffDate));
        await db.delete(adminAuditEvents).where(lt(adminAuditEvents.createdAt, cutoffDate));
        await prunePostgresTelemetryRows(safeDays);
      });
    } catch (err) {
      logger.warn({ err }, 'telemetry_ttl_prune_error');
    }
  }

  return { removedMemory };
}
