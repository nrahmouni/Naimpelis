import { ENV } from '../config/env.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import { emitStructuredLog } from '../utils/logger.ts';
import { redactSensitiveText, type ObservabilityComponent } from './observabilityService.ts';
import { sanitizeUrlForDiagnosticLog } from '../routes/proxies/proxyUtils.ts';

export interface StreamHealthyMeta {
  component?: ObservabilityComponent;
  url?: string;
  providerId?: string;
  streamId?: string;
  channelId?: string;
  channelName?: string;
  bytes?: number;
}

export interface StreamStabilitySnapshot {
  sessionKey: string;
  component: ObservabilityComponent;
  healthySince: number;
  lastHealthyAt: number;
  healthyCount: number;
  bytesDelivered: number;
  providerId?: string;
  streamId?: string;
  channelId?: string;
  channelName?: string;
  host?: string;
  path?: string;
}

export interface StreamInterruptionInput {
  cutReason: string;
  component?: ObservabilityComponent;
  level?: 'warn' | 'error';
  message?: string;
  requestId?: string;
  url?: string;
  providerId?: string;
  streamId?: string;
  channelId?: string;
  channelName?: string;
  httpStatus?: number;
  bytesDelivered?: number;
  requirePreviousHealthy?: boolean;
  extraContext?: Record<string, unknown>;
}

export interface PromoTrapEntry {
  key: string;
  reason: string;
  quarantinedAt: number;
  providerId?: string;
  streamId?: string;
}

const STREAM_HEALTH_CACHE_TTL_MS = 15 * 60 * 1000;
const INTERRUPTION_THROTTLE_MS = 20_000;
const PROMO_TRAP_TTL_MS = 30 * 60 * 1000;

const healthyStreamMap = new LruTtlCache<string, StreamStabilitySnapshot>(
  300,
  STREAM_HEALTH_CACHE_TTL_MS
);
const recentInterruptionAlertMap = new LruTtlCache<string, number>(
  300,
  INTERRUPTION_THROTTLE_MS
);
const promoTrapCache = new LruTtlCache<string, PromoTrapEntry>(400, PROMO_TRAP_TTL_MS);
const recentPromoAlertMap = new LruTtlCache<string, number>(200, 120_000);

function normalizeSessionKey(rawKey: string): string {
  return String(rawKey || '').trim().slice(0, 220);
}

export function normalizePromoTrapKey(rawKeyOrUrl: string): string {
  const raw = String(rawKeyOrUrl || '').trim();
  if (!raw) return '';
  const provMatch = raw.match(/\/api\/providers\/live\/([^/]+)\/([a-zA-Z0-9_-]+)/i);
  if (provMatch) {
    return `${decodeURIComponent(provMatch[1]).toLowerCase()}:${provMatch[2]}`;
  }
  const belixMatch = raw.match(/\/api\/belix\/stream\/([a-zA-Z0-9_-]+)(?:\.m3u8)?/i);
  if (belixMatch) {
    return `belix:${belixMatch[1]}`;
  }
  const simpleProv = raw.match(/^([a-z0-9-]+):([a-zA-Z0-9_-]{1,32})$/i);
  if (simpleProv) {
    return `${simpleProv[1].toLowerCase()}:${simpleProv[2]}`;
  }
  return redactSensitiveText(raw).split('?')[0].slice(0, 220);
}

export function markStreamHealthy(
  rawSessionKey: string,
  meta: StreamHealthyMeta = {}
): StreamStabilitySnapshot | null {
  const sessionKey = normalizeSessionKey(rawSessionKey);
  if (!sessionKey) return null;

  const now = Date.now();
  const prev = healthyStreamMap.get(sessionKey);
  const urlDiag = meta.url ? sanitizeUrlForDiagnosticLog(meta.url) : undefined;
  const addedBytes =
    typeof meta.bytes === 'number' && Number.isFinite(meta.bytes) && meta.bytes > 0
      ? Math.round(meta.bytes)
      : 0;

  const updated: StreamStabilitySnapshot = {
    sessionKey,
    component: meta.component || prev?.component || 'stream',
    healthySince: prev?.healthySince ?? now,
    lastHealthyAt: now,
    healthyCount: (prev?.healthyCount ?? 0) + 1,
    bytesDelivered: (prev?.bytesDelivered ?? 0) + addedBytes,
    providerId: meta.providerId || prev?.providerId,
    streamId: meta.streamId || prev?.streamId,
    channelId: meta.channelId || prev?.channelId,
    channelName: meta.channelName || prev?.channelName,
    host: urlDiag?.host || prev?.host,
    path: urlDiag?.path || prev?.path,
  };

  healthyStreamMap.set(sessionKey, updated);
  return updated;
}

export function getStreamStabilitySnapshot(
  rawSessionKey: string
): StreamStabilitySnapshot | undefined {
  const sessionKey = normalizeSessionKey(rawSessionKey);
  if (!sessionKey) return undefined;
  return healthyStreamMap.get(sessionKey);
}

export function markStreamCleanClose(rawSessionKey: string): void {
  const sessionKey = normalizeSessionKey(rawSessionKey);
  if (!sessionKey) return;
  healthyStreamMap.delete(sessionKey);
}

export function reportStreamInterruption(
  rawSessionKey: string,
  input: StreamInterruptionInput
): boolean {
  const sessionKey = normalizeSessionKey(rawSessionKey);
  if (!sessionKey) return false;

  const prev = healthyStreamMap.get(sessionKey);
  const wasHealthy = Boolean(prev);
  if (input.requirePreviousHealthy && !wasHealthy) {
    return false;
  }

  const now = Date.now();
  const healthyDurationMs = prev ? Math.max(0, now - prev.healthySince) : 0;
  const totalBytes = Math.max(
    prev?.bytesDelivered ?? 0,
    typeof input.bytesDelivered === 'number' && Number.isFinite(input.bytesDelivered)
      ? Math.max(0, Math.round(input.bytesDelivered))
      : 0
  );

  // Consume prior healthy state so repeated polls don't double-count the same cut duration
  healthyStreamMap.delete(sessionKey);

  const throttleKey = `${sessionKey}|${input.cutReason}`;
  if (recentInterruptionAlertMap.get(throttleKey)) {
    return false;
  }
  recentInterruptionAlertMap.set(throttleKey, now);

  const urlDiag = input.url ? sanitizeUrlForDiagnosticLog(input.url) : undefined;
  const host = urlDiag?.host || prev?.host;
  const path = urlDiag?.path || prev?.path;
  const component = input.component || prev?.component || 'stream';
  const defaultMsg = wasHealthy
    ? 'stream_sudden_stop_after_healthy'
    : 'stream_playback_interrupted';

  if (ENV.nodeEnv !== 'test' || Boolean(process.env.VITEST)) {
    emitStructuredLog({
      level: input.level || (wasHealthy ? 'error' : 'warn'),
      component,
      requestId: input.requestId,
      durationMs: wasHealthy ? healthyDurationMs : undefined,
      message: input.message || defaultMsg,
      context: {
        sessionKey: redactSensitiveText(sessionKey),
        wasHealthy,
        healthyDurationMs,
        stableDurationMs: healthyDurationMs,
        healthyCount: prev?.healthyCount ?? 0,
        bytesDelivered: totalBytes,
        cutReason: input.cutReason,
        ...(typeof input.httpStatus === 'number' ? { httpStatus: input.httpStatus } : {}),
        ...(input.providerId || prev?.providerId
          ? { providerId: input.providerId || prev?.providerId }
          : {}),
        ...(input.streamId || prev?.streamId
          ? { streamId: input.streamId || prev?.streamId }
          : {}),
        ...(input.channelId || prev?.channelId
          ? { channelId: input.channelId || prev?.channelId }
          : {}),
        ...(input.channelName || prev?.channelName
          ? { channelName: input.channelName || prev?.channelName }
          : {}),
        ...(host ? { host } : {}),
        ...(path ? { path } : {}),
        ...(input.extraContext || {}),
      },
    });
  }

  return true;
}

export function quarantinePromoTrapStream(
  rawKeyOrUrl: string,
  reason: string,
  meta?: { providerId?: string; streamId?: string; sourceUrl?: string }
): PromoTrapEntry | null {
  const key = normalizePromoTrapKey(rawKeyOrUrl);
  if (!key) return null;

  const entry: PromoTrapEntry = {
    key,
    reason,
    quarantinedAt: Date.now(),
    providerId: meta?.providerId,
    streamId: meta?.streamId,
  };
  promoTrapCache.set(key, entry);
  if (meta?.sourceUrl) {
    const srcKey = normalizePromoTrapKey(meta.sourceUrl);
    if (srcKey && srcKey !== key) {
      promoTrapCache.set(srcKey, entry);
    }
  }

  if (!recentPromoAlertMap.get(key)) {
    recentPromoAlertMap.set(key, entry.quarantinedAt);
    emitStructuredLog({
      level: 'warn',
      component: 'stream',
      message: 'stream_promo_trap_quarantined',
      context: {
        streamKey: key,
        reason,
        ...(meta?.providerId ? { providerId: meta.providerId } : {}),
        ...(meta?.streamId ? { streamId: meta.streamId } : {}),
      },
    });
  }
  return entry;
}

export function isPromoTrapStream(rawKeyOrUrl: string): boolean {
  const key = normalizePromoTrapKey(rawKeyOrUrl);
  if (!key) return false;
  return Boolean(promoTrapCache.get(key));
}

export function getQuarantinedPromoTraps(): PromoTrapEntry[] {
  return Array.from(promoTrapCache.entries()).map(([, entry]) => entry);
}

export function clearStreamStabilityTrackerForTest(): void {
  healthyStreamMap.clear();
  recentInterruptionAlertMap.clear();
  promoTrapCache.clear();
  recentPromoAlertMap.clear();
}
