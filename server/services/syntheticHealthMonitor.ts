/**
 * @module server/services/syntheticHealthMonitor
 * @description Periodic synthetic health checks (PostgreSQL, Redis, unified catalog search, Movistar LaLiga TV & La 1)
 * with rolling 48-sample history in Redis and optional Telegram webhook alerting.
 */
import { pgQuery } from '../db/postgresClient.ts';
import { redisGetRawJson, redisSetRawJson } from '../db/redisClient.ts';
import { searchMasterCatalog } from '../db/masterCatalogRepository.ts';
import { channelHealthMonitor } from './channelHealthMonitor.ts';
import { REDIS_V1_PREFIX } from './redisCatalogCache.ts';
import { isServerUnderMediaLoad, shouldRunBackgroundWorkerTasks } from './backgroundLoadGuard.ts';
import { logger } from '../utils/logger.ts';

export interface SyntheticCheckResult {
  ts: number;
  ok: boolean;
  pgMs: number;
  redisMs: number;
  searchMs: number;
  searchHits: number;
  liveChannelsUp: number;
  liveChannelsTracked: number;
  issues: string[];
}

const REDIS_HISTORY_KEY = `${REDIS_V1_PREFIX}:monitor:synthetic`;
const MAX_HISTORY = 48;
const ALERT_COOLDOWN_MS = 30 * 60 * 1000;

let history: SyntheticCheckResult[] = [];
let monitorTimer: ReturnType<typeof setInterval> | null = null;
let lastAlertSentAt = 0;

async function sendOptionalTelegramAlert(summary: SyntheticCheckResult): Promise<void> {
  const token = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = String(process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !chatId) return;
  const now = Date.now();
  if (now - lastAlertSentAt < ALERT_COOLDOWN_MS) return;
  lastAlertSentAt = now;
  const text = `[RiffanTV Alerta]\nEstado degradado detectado:\n• ${summary.issues.join('\n• ')}\nPG=${summary.pgMs}ms · Redis=${summary.redisMs}ms · Search=${summary.searchMs}ms (${summary.searchHits} hits)`;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // Non-critical alerting channel
  }
}

export async function runSyntheticHealthProbe(): Promise<SyntheticCheckResult> {
  const issues: string[] = [];

  const pgT0 = Date.now();
  let pgOk = false;
  try {
    const r = await pgQuery('SELECT 1 AS ok', [], 'synthetic_pg_ping');
    pgOk = Boolean(r?.rows?.length);
  } catch {
    pgOk = false;
  }
  const pgMs = Date.now() - pgT0;
  if (!pgOk || pgMs > 1200) issues.push(`PostgreSQL lento o caído (${pgMs}ms)`);

  const rdT0 = Date.now();
  let redisOk = false;
  try {
    await redisSetRawJson(`${REDIS_V1_PREFIX}:monitor:ping`, { ts: Date.now() }, 120);
    const val = await redisGetRawJson<{ ts?: number }>(`${REDIS_V1_PREFIX}:monitor:ping`);
    redisOk = Boolean(val?.ts);
  } catch {
    redisOk = false;
  }
  const redisMs = Date.now() - rdT0;
  if (!redisOk || redisMs > 600) issues.push(`Redis lento o en fallback (${redisMs}ms)`);

  const sT0 = Date.now();
  let searchHits = 0;
  try {
    const found = await searchMasterCatalog('Breaking Bad', { limit: 6 });
    searchHits = (found.movies?.length || 0) + (found.series?.length || 0);
  } catch {
    searchHits = 0;
  }
  const searchMs = Date.now() - sT0;
  if (searchHits === 0) issues.push(`Búsqueda catálogo sin resultados (${searchMs}ms)`);

  const chSummary = channelHealthMonitor.getSummary();
  const liveChannelsUp = chSummary.counts.up;
  const liveChannelsTracked = chSummary.totalTracked;

  const entry: SyntheticCheckResult = {
    ts: Date.now(),
    ok: issues.length === 0,
    pgMs,
    redisMs,
    searchMs,
    searchHits,
    liveChannelsUp,
    liveChannelsTracked,
    issues,
  };

  history = [entry, ...history].slice(0, MAX_HISTORY);
  void redisSetRawJson(REDIS_HISTORY_KEY, history, 24 * 3600).catch(() => {});

  if (!entry.ok) {
    logger.warn({ entry }, 'synthetic_health_probe_degraded');
    void sendOptionalTelegramAlert(entry);
  }

  return entry;
}

export function getSyntheticHealthSnapshot(): {
  latest: SyntheticCheckResult | null;
  history: SyntheticCheckResult[];
  okRatePct: number;
} {
  const latest = history[0] || null;
  const okCount = history.filter((x) => x.ok).length;
  const okRatePct = history.length > 0 ? Number(((okCount / history.length) * 100).toFixed(1)) : 100;
  return { latest, history: history.slice(0, 20), okRatePct };
}

export function startSyntheticHealthMonitor(): void {
  if (monitorTimer || process.env.NODE_ENV === 'test' || process.env.VITEST) return;
  if (!shouldRunBackgroundWorkerTasks()) return;

  // Hydrate previous rolling history from Redis
  void redisGetRawJson<SyntheticCheckResult[]>(REDIS_HISTORY_KEY)
    .then((saved) => {
      if (Array.isArray(saved) && saved.length > 0 && history.length === 0) {
        history = saved.slice(0, MAX_HISTORY);
      }
    })
    .catch(() => {});

  const initialTimer = setTimeout(() => {
    if (!isServerUnderMediaLoad()) {
      void runSyntheticHealthProbe().catch(() => {});
    }
  }, 55_000);
  initialTimer.unref?.();

  monitorTimer = setInterval(() => {
    if (isServerUnderMediaLoad()) return;
    void runSyntheticHealthProbe().catch(() => {});
  }, 12 * 60 * 1000);
  monitorTimer.unref?.();
}

export function stopSyntheticHealthMonitor(): void {
  if (monitorTimer) {
    clearInterval(monitorTimer);
    monitorTimer = null;
  }
}
