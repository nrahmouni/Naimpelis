import { LruTtlCache, SingleFlightRegistry } from '../../utils/lruCache.ts';

// Never hold a live window for longer than half a refresh interval.
export function playlistTtlMs(text: string): number {
  if (/^#EXT-X-ENDLIST\s*$/m.test(text)) return 5500;
  const part = /^#EXT-X-PART-INF:.*?PART-TARGET=([\d.]+)/m.exec(text);
  const target = /^#EXT-X-TARGETDURATION:\s*(\d+)/m.exec(text);
  const seconds = Number(part?.[1] ?? target?.[1]);
  return seconds > 0 ? Math.max(1, Math.min(2500, Math.floor(seconds * 500))) : 5500;
}

export class ProviderPlaylistWindow {
  private cache = new LruTtlCache<string, string>(256, 5500);
  private pending = new SingleFlightRegistry<string | null>();

  read(key: string, loadValidated: () => Promise<string | null>): Promise<string | null> {
    const cached = this.cache.get(key);
    if (cached) return Promise.resolve(cached);
    return this.pending.run(key, async () => {
      const result = await loadValidated();
      if (result && result.length <= 128 * 1024) this.cache.set(key, result, playlistTtlMs(result));
      return result;
    });
  }
}
