import { computeNetworkAdaptationProfile } from './networkAdaptation';

const PREWARM_TTL_MS = 120_000;
const POST_LOGIN_WARMUP_TTL_MS = 60_000;
const prewarmedUrls = new Map<string, number>();
let lastPostLoginWarmupAt = 0;

export const PRIORITY_ONE_CHANNEL_ID = 'mplus-laliga';
export const PRIORITY_ONE_TRACK_URL = '/api/providers/live/vod-4k/397519.m3u8';

export function prewarmStreamHead(sourceUrl?: string): void {
  if (!sourceUrl || typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (!computeNetworkAdaptationProfile().allowPrefetch) return;
  const clean = sourceUrl.trim();
  // The server owns provider warmup. A speculative Range GET can evict
  // playback on accounts limited to one concurrent connection.
  if (!clean || /^\/api\/(providers\/live|belix\/stream)\//i.test(clean)) return;
  const now = Date.now();
  const prevTs = prewarmedUrls.get(clean);
  if (prevTs && now - prevTs < PREWARM_TTL_MS) return;

  prewarmedUrls.delete(clean);
  prewarmedUrls.set(clean, now);
  if (prewarmedUrls.size > 200) {
    const oldest = prewarmedUrls.keys().next().value;
    if (oldest) prewarmedUrls.delete(oldest);
  }
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    fetch(clean, {
      method: 'GET',
      signal: ctrl.signal,
      headers: { Range: 'bytes=0-1024' },
    })
      .then(response => {
        if (!response.ok) prewarmedUrls.delete(clean);
        return response.body?.cancel();
      })
      .catch(() => { prewarmedUrls.delete(clean); })
      .finally(() => clearTimeout(t));
  } catch {
    // non-fatal prewarm
  }
}

/**
 * Triggers server-side + client-side post-login warmup with Movistar LaLiga TV / DIAL 54
 * pinned as Exclusive Priority #1.
 */
export function triggerPostLoginStreamWarmup(recentChannelIds: string[] = []): void {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const now = Date.now();
  if (now - lastPostLoginWarmupAt < POST_LOGIN_WARMUP_TTL_MS) return;
  lastPostLoginWarmupAt = now;


  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4500);
    fetch('/api/stream/warmup', {
      method: 'POST',
      credentials: 'same-origin',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reason: 'post_login',
        recentChannelIds: recentChannelIds.slice(0, 6),
        awaitNetwork: false,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { priorityOne?: { primarySourceUrl?: string } } | null) => {
        if (data?.priorityOne?.primarySourceUrl) {
          prewarmStreamHead(data.priorityOne.primarySourceUrl);
        }
      })
      .catch(() => {})
      .finally(() => clearTimeout(t));
  } catch {
    // non-fatal warmup
  }
}

/**
 * Prewarms N-1 and N+1 neighboring channels during live TV zapping.
 */
export function prewarmZappingNeighbors(
  channels: ReadonlyArray<{ id: string; channels?: ReadonlyArray<{ sourceUrl?: string }> }>,
  currentChannelId: string
): void {
  if (typeof window === 'undefined' || !currentChannelId || channels.length < 2) return;
  const idx = channels.findIndex((c) => c.id === currentChannelId);
  if (idx === -1) return;

  const prev = channels[(idx - 1 + channels.length) % channels.length];
  const next = channels[(idx + 1) % channels.length];
  const neighborIds = [prev?.id, next?.id].filter(
    (id): id is string => Boolean(id && id !== currentChannelId)
  );

  if (prev?.channels?.[0]?.sourceUrl) prewarmStreamHead(prev.channels[0].sourceUrl);
  if (next?.channels?.[0]?.sourceUrl) prewarmStreamHead(next.channels[0].sourceUrl);

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3500);
    fetch('/api/stream/warmup', {
      method: 'POST',
      credentials: 'same-origin',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reason: 'zapping_neighbors',
        currentChannelId,
        neighborChannelIds: neighborIds,
        awaitNetwork: false,
      }),
    })
      .catch(() => {})
      .finally(() => clearTimeout(t));
  } catch {
    // non-fatal neighbor prewarm
  }
}

export function triggerBackgroundZappingWarmup(channelId?: string): void {
  const cleanId = String(channelId || '').trim();
  if (!cleanId || typeof fetch === 'undefined') return;
  void fetch('/api/stream/warmup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      reason: 'zapping_neighbor',
      currentChannelId: cleanId,
      maxTargets: 3,
      prioritizeFocused: true,
      awaitNetwork: false,
    }),
    keepalive: true,
  }).catch(() => {});
}
