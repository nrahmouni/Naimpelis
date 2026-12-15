/**
 * Predictive Prefetch & Aggressive Cache Engine (Netflix Smart-TV Model)
 * - Directional image preloader: preloads upcoming N posters/backdrops ahead of the active focus/scroll index,
 *   while evicting distant entries from the bounded LRU image cache.
 * - Focus-dwell warmer: after ~380ms dwell on a card, silently warms EPG/pre-playback/details endpoints so Play is instant.
 */

import { computeNetworkAdaptationProfile } from './networkAdaptation';

const MAX_CACHED_IMAGES = 140;
const MAX_PREWARM_ENTRIES = 80;
const preloadedImageCache = new Map<string, HTMLImageElement>();
const prewarmResultCache = new Map<string, { ts: number; data: unknown }>();
const PREWARM_TTL_MS = 90_000;

let activeDwellTimer: number | null = null;
let activeDwellKey: string | null = null;
let activeDwellController: AbortController | null = null;

function setBoundedPrewarmResult(key: string, data: unknown): void {
  if (prewarmResultCache.has(key)) {
    prewarmResultCache.delete(key);
  } else if (prewarmResultCache.size >= MAX_PREWARM_ENTRIES) {
    const oldestKey = prewarmResultCache.keys().next().value;
    if (oldestKey) prewarmResultCache.delete(oldestKey);
  }
  prewarmResultCache.set(key, { ts: Date.now(), data });
}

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
  const net = computeNetworkAdaptationProfile();
  if (!net.allowPrefetch) return;
  const adaptiveLookAhead = net.tier === 'fast' ? lookAhead : Math.min(lookAhead, 6);
  const start =
    direction >= 0
      ? Math.max(0, centerIndex - 2)
      : Math.max(0, centerIndex - adaptiveLookAhead);
  const end =
    direction >= 0
      ? Math.min(imageUrls.length - 1, centerIndex + adaptiveLookAhead)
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
  if (activeDwellController) {
    activeDwellController.abort();
    activeDwellController = null;
  }
  activeDwellKey = null;
}

export function scheduleFocusDwellPrewarm(
  target: DwellPrewarmTarget,
  delayMs = 280
): void {
  if (typeof window === 'undefined' || !target?.id) return;
  if (!computeNetworkAdaptationProfile().allowPrefetch) return;
  const cacheKey = `${target.kind}:${target.id}`;
  if (prewarmResultCache.has(cacheKey)) {
    const cached = getCachedPrewarm(cacheKey);
    if (cached) return;
  }

  cancelFocusDwellPrewarm();
  activeDwellKey = target.id;

  activeDwellTimer = window.setTimeout(() => {
    activeDwellTimer = null;
    const ctrl = new AbortController();
    activeDwellController = ctrl;
    if (target.kind === 'channel' && target.channelId) {
      fetch('/api/stream/warmup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          reason: 'hover_intent',
          channelIds: [target.channelId],
          maxTargets: 2,
          prioritizeFocused: true,
          awaitNetwork: false,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data) {
            setBoundedPrewarmResult(cacheKey, data);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (activeDwellController === ctrl) activeDwellController = null;
        });
    } else if ((target.kind === 'channel' || target.kind === 'match') && target.streamUrl) {
      fetch('/api/verify/preplay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          streamUrl: target.streamUrl,
          channelId: target.channelId,
          channelName: target.channelName,
          expectedProgram: target.expectedProgram,
          fastMode: true,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data) {
            setBoundedPrewarmResult(cacheKey, data);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (activeDwellController === ctrl) activeDwellController = null;
        });
    } else if ((target.kind === 'movie' || target.kind === 'series') && target.tmdbId) {
      const endpoint =
        target.kind === 'series'
          ? `/api/catalog/tv/${target.tmdbId}/details?season=1&lang=es`
          : `/api/catalog/details/movie/${target.tmdbId}?lang=es`;
      fetch(endpoint, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data) {
            setBoundedPrewarmResult(cacheKey, data);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (activeDwellController === ctrl) activeDwellController = null;
        });
    }
  }, delayMs);
}
