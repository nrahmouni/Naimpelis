import type { StreamTrack } from '../../types';
import { extractLiveProviderGroup, pickBestCleanSatelliteTrackIndex } from '../../components/player/hlsHealthWatchdog';
import { normalizeFailureTrackUrl as key } from '../../utils/playbackFailureState';

export function rankLiveBackups(tracks: StreamTrack[], current: number, failed: ReadonlyMap<string, number>) {
  const groups = new Set<string>();
  const excluded = new Set<string>();
  const selected: number[] = [];
  const group = extractLiveProviderGroup(tracks[current]?.sourceUrl || '');
  if (group) groups.add(group);
  const seen = new Set(failed.keys());
  for (const track of tracks) {
    if (seen.has(key(track.sourceUrl)) || seen.has(key(track.resolvedStreamUrl))) excluded.add(track.sourceUrl);
  }
  while (selected.length < 9) {
    const index = pickBestCleanSatelliteTrackIndex(tracks, current, excluded, groups);
    if (index < 0) break;
    const track = tracks[index];
    excluded.add(track.sourceUrl);
    const url = key(track.resolvedStreamUrl || track.sourceUrl);
    if (seen.has(url)) continue;
    seen.add(url);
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
  const deadline = Date.now() + 3200;
  let inconclusive: number | undefined;
  for (let offset = 0; offset < candidates.length && current(); offset += 3) {
    const batch = candidates.slice(offset, offset + 3);
    if (direct(urlFor(batch[0])) || Date.now() >= deadline) return batch[0];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(1600, deadline - Date.now()));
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
