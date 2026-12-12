import type { ChannelTrackPriorityRule } from '../../src/shared/channelBenchmarkTypes.ts';
import { loadAppKvFromPostgres, upsertAppKvInPostgres } from '../db/repositories.ts';
import { isPostgresReady } from '../db/postgresClient.ts';
import { readJsonFileSync, writeJsonFileAtomic } from './localDataStore.ts';
import { normalizeTrackUrl } from './channelHealthProbe.ts';
import { logger } from '../utils/logger.ts';

const PRIORITY_FILE_REL_PATH = 'channel-track-priorities.json';
const PRIORITY_PG_KV_KEY = 'channel_track_priorities_v1';

type PriorityChangeListener = () => void;

let priorityMap: Record<string, ChannelTrackPriorityRule> = loadInitialPrioritiesFromDisk();
const listeners = new Set<PriorityChangeListener>();

function sanitizeRule(channelId: string, raw: unknown): ChannelTrackPriorityRule | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const trackUrl = normalizeTrackUrl(String(obj.trackUrl || ''));
  if (!trackUrl) return null;
  return {
    channelId: String(obj.channelId || channelId).trim().toLowerCase(),
    trackUrl,
    trackLabel: String(obj.trackLabel || '').trim().slice(0, 140) || trackUrl,
    providerId: String(obj.providerId || 'external').trim().toLowerCase() || 'external',
    updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now(),
    updatedBy: String(obj.updatedBy || 'admin').trim().slice(0, 80) || 'admin',
  };
}

function sanitizePriorityRecord(raw: unknown): Record<string, ChannelTrackPriorityRule> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean: Record<string, ChannelTrackPriorityRule> = {};
  for (const [k, val] of Object.entries(raw as Record<string, unknown>)) {
    const chId = String(k || '').trim().toLowerCase();
    if (!chId) continue;
    const rule = sanitizeRule(chId, val);
    if (rule) {
      clean[chId] = rule;
    }
  }
  return clean;
}

function loadInitialPrioritiesFromDisk(): Record<string, ChannelTrackPriorityRule> {
  try {
    const raw = readJsonFileSync<unknown>(PRIORITY_FILE_REL_PATH, {});
    return sanitizePriorityRecord(raw);
  } catch {
    return {};
  }
}

function notifyPriorityChange(): void {
  for (const cb of listeners) {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  }
}

export function onChannelPrioritiesChanged(cb: PriorityChangeListener): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export async function hydrateChannelPrioritiesFromStore(): Promise<void> {
  if (!isPostgresReady()) return;
  try {
    const remote = await loadAppKvFromPostgres<unknown>(PRIORITY_PG_KV_KEY);
    if (remote) {
      const clean = sanitizePriorityRecord(remote);
      priorityMap = clean;
      await writeJsonFileAtomic(PRIORITY_FILE_REL_PATH, clean, { pretty: true }).catch(() => {});
      notifyPriorityChange();
    }
  } catch (err) {
    logger.warn({ err }, 'channel_priorities_pg_hydrate_failed');
  }
}

export function getChannelTrackPriorities(): Record<string, ChannelTrackPriorityRule> {
  return { ...priorityMap };
}

export function getChannelTrackPriority(channelId: string): ChannelTrackPriorityRule | undefined {
  const cleanId = String(channelId || '').trim().toLowerCase();
  return cleanId ? priorityMap[cleanId] : undefined;
}

export function isManualPriorityChannelTrack(
  channelId: string,
  trackSourceUrl: string
): boolean {
  const rule = getChannelTrackPriority(channelId);
  if (!rule) return false;
  return normalizeTrackUrl(trackSourceUrl) === rule.trackUrl;
}

async function persistPriorityMap(next: Record<string, ChannelTrackPriorityRule>): Promise<void> {
  priorityMap = next;
  await writeJsonFileAtomic(PRIORITY_FILE_REL_PATH, next, { pretty: true });
  if (isPostgresReady()) {
    await upsertAppKvInPostgres(PRIORITY_PG_KV_KEY, next).catch((err) => {
      logger.warn({ err }, 'channel_priorities_pg_persist_failed');
    });
  }
  notifyPriorityChange();
}

export async function setChannelTrackPriority(
  input: Omit<ChannelTrackPriorityRule, 'updatedAt'> & { updatedAt?: number }
): Promise<Record<string, ChannelTrackPriorityRule>> {
  const chId = String(input.channelId || '').trim().toLowerCase();
  const trackUrl = normalizeTrackUrl(input.trackUrl);
  if (!chId || !trackUrl) {
    throw new Error('Canal o URL de señal inválidos.');
  }
  const next: Record<string, ChannelTrackPriorityRule> = {
    ...priorityMap,
    [chId]: {
      channelId: chId,
      trackUrl,
      trackLabel: String(input.trackLabel || '').trim().slice(0, 140) || trackUrl,
      providerId: String(input.providerId || 'external').trim().toLowerCase() || 'external',
      updatedAt: input.updatedAt ?? Date.now(),
      updatedBy: String(input.updatedBy || 'admin').trim().slice(0, 80) || 'admin',
    },
  };
  await persistPriorityMap(next);
  return getChannelTrackPriorities();
}

export async function clearChannelTrackPriority(
  channelId: string
): Promise<Record<string, ChannelTrackPriorityRule>> {
  const chId = String(channelId || '').trim().toLowerCase();
  if (!chId) return getChannelTrackPriorities();
  const next = { ...priorityMap };
  delete next[chId];
  await persistPriorityMap(next);
  return getChannelTrackPriorities();
}

export function setChannelTrackPriorityInMemoryForTests(
  channelId: string,
  trackUrl: string,
  providerId = 'external'
): void {
  const chId = String(channelId || '').trim().toLowerCase();
  const cleanUrl = normalizeTrackUrl(trackUrl);
  if (!chId || !cleanUrl) return;
  priorityMap = {
    ...priorityMap,
    [chId]: {
      channelId: chId,
      trackUrl: cleanUrl,
      trackLabel: cleanUrl,
      providerId,
      updatedAt: Date.now(),
      updatedBy: 'vitest',
    },
  };
}

export function resetChannelPrioritiesInMemoryForTests(): void {
  priorityMap = {};
}
