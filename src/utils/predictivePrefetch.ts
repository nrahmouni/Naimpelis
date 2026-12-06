/**
 * Predictive Prefetch & Aggressive Cache Engine (Netflix Smart-TV Model)
 * - Directional image preloader: preloads upcoming N posters/backdrops ahead of the active focus/scroll index,
 *   while evicting distant entries from the bounded LRU image cache.
 * - Focus-dwell warmer: after ~380ms dwell on a card, silently warms EPG/pre-playback/details endpoints so Play is instant.
 */

const MAX_CACHED_IMAGES = 140;
const preloadedImageCache = new Map<string, HTMLImageElement>();
const prewarmResultCache = new Map<string, { ts: number; data: unknown }>();
const PREWARM_TTL_MS = 90_000;

let activeDwellTimer: number | null = null;
let activeDwellKey: string | null = null;

function touchImageUrl(url: string): void {
  const clean = String(url || '').trim();
  if (!clean || clean.startsWith('data:')) return;
  if (preloadedImageCache.has(clean)) {
    const existing = preloadedImageCache.get(clean)!;
    preloadedImageCache.delete(clean);
    preloadedImageCache.set(clean, existing);
    return;
  }
  if (typeof Image === 'undefined') return;

  // Evict oldest distant entries when exceeding bounded cache budget
  while (preloadedImageCache.size >= MAX_CACHED_IMAGES) {
    const oldestKey = preloadedImageCache.keys().next().value;
    if (!oldestKey) break;
    const oldImg = preloadedImageCache.get(oldestKey);
    if (oldImg) oldImg.src = '';
    preloadedImageCache.delete(oldestKey);
  }

  const img = new Image();
  img.decoding = 'async';
  img.src = clean;
  preloadedImageCache.set(clean, img);
}

/**
 * Directional image prefetching: preloads `lookAhead` (default 10) items forward from `startIndex`
 * plus 2 items backward, and lets older distant items age out of the LRU cache.
 */
export function prefetchRailWindowImages(
  imageUrls: Array<string | null | undefined>,
  centerIndex: number,
  direction: 1 | -1 = 1,
  lookAhead = 10
): void {
  if (!imageUrls.length || typeof window === 'undefined') return;
  const start =
    direction >= 0
      ? Math.max(0, centerIndex - 2)
      : Math.max(0, centerIndex - lookAhead);
  const end =
    direction >= 0
      ? Math.min(imageUrls.length - 1, centerIndex + lookAhead)
      : Math.min(imageUrls.length - 1, centerIndex + 2);

  for (let i = start; i <= end; i++) {
    const url = imageUrls[i];
    if (url) touchImageUrl(url);
  }
}

export interface DwellPrewarmTarget {
  id: string;
  kind: 'channel' | 'movie' | 'series' | 'match';
  channelId?: string;
  channelName?: string;
  streamUrl?: string;
  expectedProgram?: string;
  tmdbId?: number;
}

export function getCachedPrewarm<T = unknown>(key: string): T | null {
  const entry = prewarmResultCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > PREWARM_TTL_MS) {
    prewarmResultCache.delete(key);
    return null;
  }
  return entry.data as T;
}

export function cancelFocusDwellPrewarm(id?: string): void {
  if (id && activeDwellKey && activeDwellKey !== id) return;
  if (activeDwellTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(activeDwellTimer);
    activeDwellTimer = null;
  }
  activeDwellKey = null;
}

export function scheduleFocusDwellPrewarm(
  target: DwellPrewarmTarget,
  delayMs?: number
): void {
  if (typeof window === 'undefined' || !target?.id) return;
  const effectiveDelay =
    typeof delayMs === 'number'
      ? delayMs
      : target.kind === 'channel' || target.kind === 'match'
        ? 180
        : 380;
  const cacheKey = `${target.kind}:${target.id}`;
  if (prewarmResultCache.has(cacheKey)) {
    const cached = getCachedPrewarm(cacheKey);
    if (cached) return;
  }

  cancelFocusDwellPrewarm();
  activeDwellKey = target.id;

  activeDwellTimer = window.setTimeout(() => {
    activeDwellTimer = null;
    if ((target.kind === 'channel' || target.kind === 'match') && target.streamUrl) {
      if (target.channelId) {
        fetch('/api/live/prefetch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            channelId: target.channelId,
            channelName: target.channelName || target.id,
            streamUrl: target.streamUrl,
          }),
        }).catch(() => {});
      }
      fetch('/api/verify/preplay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          streamUrl: target.streamUrl,
          channelId: target.channelId,
          channelName: target.channelName,
          expectedProgram: target.expectedProgram,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data) {
            prewarmResultCache.set(cacheKey, { ts: Date.now(), data });
          }
        })
        .catch(() => {});
    } else if ((target.kind === 'movie' || target.kind === 'series') && target.tmdbId) {
      const endpoint =
        target.kind === 'series'
          ? `/api/tmdb/tv/${target.tmdbId}`
          : `/api/tmdb/movie/${target.tmdbId}`;
      fetch(endpoint)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data) {
            prewarmResultCache.set(cacheKey, { ts: Date.now(), data });
          }
        })
        .catch(() => {});
    }
  }, effectiveDelay);
}
