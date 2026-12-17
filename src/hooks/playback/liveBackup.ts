import type { StreamTrack } from '../../types';
import { extractLiveProviderGroup, pickBestCleanSatelliteTrackIndex } from '../../components/player/hlsHealthWatchdog';
import { normalizeFailureTrackUrl as key } from '../../utils/playbackFailureState';

function canonicalTrackUrl(rawUrl?: string): string {
  const normalized = key(rawUrl);
  if (!normalized) return '';
  if (/^\/api\/(?:hls|ts)-proxy\b/i.test(normalized)) {
    try {
      const inner = new URL(normalized, 'http://localhost').searchParams.get('url');
      if (inner) return key(inner);
    } catch {
      // keep normalized wrapper if URL parsing fails
    }
  }
  return normalized;
}

function addTrackKeysToSet(target: Set<string>, rawUrl?: string): void {
  const base = key(rawUrl);
  if (base) target.add(base);
  const canonical = canonicalTrackUrl(rawUrl);
  if (canonical) target.add(canonical);
}

function isTrackInSeenSet(seen: ReadonlySet<string>, track: Pick<StreamTrack, 'sourceUrl' | 'resolvedStreamUrl'>): boolean {
  const sBase = key(track.sourceUrl);
  const sCan = canonicalTrackUrl(track.sourceUrl);
  const rBase = key(track.resolvedStreamUrl);
  const rCan = canonicalTrackUrl(track.resolvedStreamUrl);
  return Boolean(
    (sBase && seen.has(sBase)) ||
    (sCan && seen.has(sCan)) ||
    (rBase && seen.has(rBase)) ||
    (rCan && seen.has(rCan))
  );
}

export function rankLiveBackups(tracks: StreamTrack[], current: number, failed: ReadonlyMap<string, number>) {
  const groups = new Set<string>();
  const excluded = new Set<string>();
  const selected: number[] = [];
  const currentTrack = tracks[current];
  const group = extractLiveProviderGroup(currentTrack?.sourceUrl || '');
  if (group) groups.add(group);
  const seen = new Set<string>();
  for (const failedUrl of failed.keys()) {
    addTrackKeysToSet(seen, failedUrl);
  }
  if (currentTrack) {
    addTrackKeysToSet(seen, currentTrack.sourceUrl);
    addTrackKeysToSet(seen, currentTrack.resolvedStreamUrl);
  }
  for (const track of tracks) {
    if (isTrackInSeenSet(seen, track)) excluded.add(track.sourceUrl);
  }
  while (selected.length < 9) {
    const index = pickBestCleanSatelliteTrackIndex(tracks, current, excluded, groups);
    if (index < 0) break;
    const track = tracks[index];
    excluded.add(track.sourceUrl);
    if (isTrackInSeenSet(seen, track)) continue;
    addTrackKeysToSet(seen, track.sourceUrl);
    addTrackKeysToSet(seen, track.resolvedStreamUrl);
    selected.push(index);
    const provider = extractLiveProviderGroup(track.sourceUrl);
    if (provider) groups.add(provider);
  }
  return selected;
}

// A probe is advisory. Some providers allow only a single playback session,
// so let the player open those directly instead of consuming it here.
export async function chooseLiveBackup(
  candidates: number[], urlFor: (index: number) => string, current: () => boolean
): Promise<number | undefined> {
  const direct = (url: string) => !/^\/api\/(?:hls-proxy|futbolvivo\/live)\b/i.test(url);
  const deadline = Date.now() + 3600;
  let inconclusive: number | undefined;
  for (let offset = 0; offset < candidates.length && current(); offset += 3) {
    const batch = candidates.slice(offset, offset + 3);
    const directInBatch = batch.find(index => direct(urlFor(index)));
    if (directInBatch !== undefined || Date.now() >= deadline) return directInBatch ?? batch[0];
    const hasDirectLater = candidates.slice(offset + batch.length).some(index => direct(urlFor(index)));
    const probeCapMs = hasDirectLater ? 500 : 2000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(probeCapMs, deadline - Date.now()));
    const tasks = batch.map(async index => {
      const url = urlFor(index);
      if (direct(url)) throw new Error('Direct playback');
      try {
        const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
        if (response.ok && /^\s*#EXTM3U\b/.test(await response.text())) return index;
        if ([408,429,502,503,504].includes(response.status)) inconclusive ??= index;
      } catch {
        inconclusive ??= index;
      }
      throw new Error('No manifest');
    });
    try {
      const result = await new Promise<number | undefined>(resolve => {
        let pending = tasks.length;
        for (const task of tasks) void task.then(resolve, () => {
          if (--pending === 0) resolve(undefined);
        });
      });
      if (result !== undefined) return result;
      const unprobed = batch.find(index => direct(urlFor(index)));
      if (unprobed !== undefined) return unprobed;
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }
  return inconclusive;
}

// A brief in-memory history lets a viewer tune back to the working signal.
// Never persist provider URLs or change the order for explicit selections.
const recent = new Map<string, { good?: string; bad: Map<string, number>; until: number }>();
export function noteLiveResult(channel: string, url: string, ok: boolean, now = Date.now()) {
  if (!channel || !url) return;
  const normalizedUrl = canonicalTrackUrl(url) || url;
  const baseUrl = key(url);
  const previous = recent.get(channel);
  const state = previous && previous.until > now ? previous : { good: '', bad: new Map<string, number>(), until: 0 };
  if (ok) {
    state.good = normalizedUrl;
    state.bad.delete(normalizedUrl);
    if (baseUrl) state.bad.delete(baseUrl);
    state.bad.delete(url);
  } else {
    state.bad.set(normalizedUrl, now + 30_000);
    if (baseUrl && baseUrl !== normalizedUrl) state.bad.set(baseUrl, now + 30_000);
    if (state.good === normalizedUrl || state.good === baseUrl || state.good === url) state.good = '';
  }
  state.until = now + (ok ? 600_000 : 120_000);
  recent.delete(channel);
  if (recent.size >= 64) recent.delete(recent.keys().next().value!);
  recent.set(channel, state);
}

export function preferRecentLive<T extends { sig: Pick<StreamTrack, 'sourceUrl' | 'health'> }>(
  channel: string, list: T[], priority: boolean, now = Date.now(), useHealth = false
): T[] {
  const last = recent.get(channel);
  const state = last && last.until > now ? last : undefined;
  if ((!state && !useHealth) || list.length < 2) return list;
  const score = (item: T) => {
    const { sourceUrl, health } = item.sig;
    const baseUrl = key(sourceUrl);
    const canonical = canonicalTrackUrl(sourceUrl);
    const badUntil = Math.max(
      state?.bad.get(canonical) || 0,
      state?.bad.get(baseUrl) || 0,
      state?.bad.get(sourceUrl) || 0
    );
    if (badUntil > now) return -4;
    const checked = health?.checkedAt ?? health?.lastCheckedAt;
    const freshHealth = useHealth && (!checked || now - checked < 90_000) ? health : undefined;
    const status = freshHealth?.status;
    const recentFailureCount = Math.max(
      freshHealth?.failCount ?? 0,
      freshHealth?.qoeFailures ?? 0
    );
    if (status === 'down') return -3;
    if (status === 'degraded' || recentFailureCount > 0) return -2;
    if (priority && item === list[0]) return 3;
    if (state?.good && (state.good === canonical || state.good === baseUrl || state.good === sourceUrl)) return 2;
    if ((freshHealth?.qoeRebuffers || 0) >= 2) return -1;
    if (status === 'up' || status === 'healthy') {
      // Prefer a faster verified peer, retaining catalog order for small differences.
      const latency = health?.latencyMs;
      if (!checked || !latency || latency < 0) return 1;
      return latency < 600 ? 1.1 : latency > 1800 ? 0.9 : 1;
    }
    return 0;
  };
  return [...list].sort((a,b) => score(b) - score(a));
}
