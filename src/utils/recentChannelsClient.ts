/**
 * @module src/utils/recentChannelsClient
 * @description Syncs recently watched live TV channels with PostgreSQL/Redis
 * (`/api/user/recent-channels`) with resilient localStorage fallback.
 */

export interface RecentLiveChannel {
  channelId: string;
  channelName: string;
  sourceUrl: string;
  dial: number | null;
  logoUrl: string | null;
  watchedAt: number;
}

const LOCAL_STORAGE_KEY = 'riffantv:recent-channels:v1';
const MAX_RECENT_LOCAL = 12;

function readLocalRecents(): RecentLiveChannel[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is RecentLiveChannel =>
        Boolean(item && typeof item.channelId === 'string' && typeof item.channelName === 'string')
      )
      .slice(0, MAX_RECENT_LOCAL);
  } catch {
    return [];
  }
}

function writeLocalRecents(items: RecentLiveChannel[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(items.slice(0, MAX_RECENT_LOCAL)));
  } catch {
    // ignore storage quota errors
  }
}

export function getLocalRecentChannels(): RecentLiveChannel[] {
  return readLocalRecents();
}

export async function fetchSyncedRecentChannels(
  limit = 10,
  signal?: AbortSignal,
  allowServerSync = true
): Promise<RecentLiveChannel[]> {
  const local = readLocalRecents();
  if (typeof window === 'undefined' || !allowServerSync) return local;
  try {
    const res = await fetch(`/api/user/recent-channels?limit=${encodeURIComponent(String(limit))}`, {
      method: 'GET',
      credentials: 'same-origin',
      signal,
    });
    if (!res.ok) return local;
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      channels?: RecentLiveChannel[];
    } | null;
    if (!data?.ok || !Array.isArray(data.channels)) return local;

    const mergedMap = new Map<string, RecentLiveChannel>();
    for (const item of [...data.channels, ...local]) {
      if (!item?.channelId) continue;
      const existing = mergedMap.get(item.channelId);
      if (!existing || (item.watchedAt || 0) > (existing.watchedAt || 0)) {
        mergedMap.set(item.channelId, item);
      }
    }
    const merged = Array.from(mergedMap.values())
      .sort((a, b) => (b.watchedAt || 0) - (a.watchedAt || 0))
      .slice(0, limit);
    writeLocalRecents(merged);
    return merged;
  } catch {
    return local;
  }
}

export function recordRecentChannelSync(input: {
  channelId: string;
  channelName: string;
  sourceUrl: string;
  dial?: number | null;
  logoUrl?: string | null;
  allowServerSync?: boolean;
}): RecentLiveChannel[] {
  const entry: RecentLiveChannel = {
    channelId: input.channelId,
    channelName: input.channelName,
    sourceUrl: input.sourceUrl,
    dial: typeof input.dial === 'number' ? input.dial : null,
    logoUrl: input.logoUrl ?? null,
    watchedAt: Date.now(),
  };

  const next = [entry, ...readLocalRecents().filter((c) => c.channelId !== entry.channelId)].slice(
    0,
    MAX_RECENT_LOCAL
  );
  writeLocalRecents(next);

  if (typeof window !== 'undefined' && input.allowServerSync !== false) {
    void fetch('/api/user/recent-channels', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    }).catch(() => {});
  }

  return next;
}
