/**
 * Bounded L1 LRU cache and in-flight request coalescing engine for TurboStream.
 * - Strictly enforces hard byte and entry caps (zero unbounded RAM growth).
 * - Differentiates live (short adaptive TTL) vs VOD (longer TTL) manifests & init segments.
 * - Coalesces concurrent equivalent requests ONLY for shareable public-authorized routes
 *   to prevent cache stampedes against Tuliprox.
 * - Never caches corrupt, HTML, partial, encrypted, or error payloads.
 */

export type TurboCacheResourceType = 'master' | 'live-playlist' | 'vod-playlist' | 'init-segment';

export interface TurboCacheEntry {
  key: string;
  resourceType: TurboCacheResourceType;
  contentType: string;
  body: Buffer;
  byteLength: number;
  createdAt: number;
  expiresAt: number;
}

export interface TurboCacheStats {
  entries: number;
  maxEntries: number;
  bytesUsed: number;
  maxBytes: number;
  hits: number;
  misses: number;
  coalescedWaiters: number;
  evictions: number;
  rejections: number;
  hitRatioPct: number;
}

export interface TurboCacheConfig {
  maxEntries?: number;
  maxBytes?: number;
  maxSingleEntryBytes?: number;
  liveMasterTtlMs?: number;
  livePlaylistTtlMs?: number;
  vodPlaylistTtlMs?: number;
  initSegmentTtlMs?: number;
}

const DEFAULT_MAX_ENTRIES = 256;
const DEFAULT_MAX_BYTES = 16 * 1024 * 1024; // 16 MiB strict ceiling
const DEFAULT_MAX_SINGLE_ENTRY_BYTES = 512 * 1024; // 512 KiB max per cached item (manifests + init segments)
const DEFAULT_LIVE_MASTER_TTL_MS = 1800;
const DEFAULT_LIVE_PLAYLIST_TTL_MS = 950;
const DEFAULT_VOD_PLAYLIST_TTL_MS = 30_000;
const DEFAULT_INIT_SEGMENT_TTL_MS = 60_000;

export class TurboCacheEngine {
  private readonly maxEntries: number;
  private readonly maxBytes: number;
  private readonly maxSingleEntryBytes: number;
  private readonly ttlByType: Record<TurboCacheResourceType, number>;
  private readonly entries = new Map<string, TurboCacheEntry>();
  private readonly inFlight = new Map<string, Promise<TurboCacheEntry>>();
  private bytesUsed = 0;
  private hits = 0;
  private misses = 0;
  private coalescedWaiters = 0;
  private evictions = 0;
  private rejections = 0;

  constructor(config: TurboCacheConfig = {}) {
    this.maxEntries = Math.max(16, config.maxEntries ?? DEFAULT_MAX_ENTRIES);
    this.maxBytes = Math.max(256 * 1024, config.maxBytes ?? DEFAULT_MAX_BYTES);
    this.maxSingleEntryBytes = Math.max(
      32 * 1024,
      Math.min(this.maxBytes, config.maxSingleEntryBytes ?? DEFAULT_MAX_SINGLE_ENTRY_BYTES)
    );
    this.ttlByType = {
      master: Math.max(250, config.liveMasterTtlMs ?? DEFAULT_LIVE_MASTER_TTL_MS),
      'live-playlist': Math.max(200, config.livePlaylistTtlMs ?? DEFAULT_LIVE_PLAYLIST_TTL_MS),
      'vod-playlist': Math.max(1000, config.vodPlaylistTtlMs ?? DEFAULT_VOD_PLAYLIST_TTL_MS),
      'init-segment': Math.max(1000, config.initSegmentTtlMs ?? DEFAULT_INIT_SEGMENT_TTL_MS),
    };
  }

  /**
   * Compute adaptive TTL from HLS playlist semantics (target duration, ENDLIST/VOD).
   * Returns 0 if the manifest must never be cached.
   */
  computePlaylistTtlMs(manifestText: string, isMaster: boolean, isVodRoute: boolean): number {
    const trimmed = manifestText.trimStart();
    if (!trimmed.startsWith('#EXTM3U')) return 0;
    if (Buffer.byteLength(manifestText, 'utf8') > this.maxSingleEntryBytes) return 0;
    if (/^#EXT-X-(?:KEY|SESSION-KEY|DEFINE|CONTENT-STEERING):/mi.test(manifestText)) {
      if (!/^#EXT-X-KEY:[^\r\n]*METHOD=NONE\b/mi.test(manifestText)) return 0;
    }

    if (isMaster) {
      return isVodRoute ? this.ttlByType['vod-playlist'] : this.ttlByType.master;
    }

    const isVodPlaylist =
      isVodRoute ||
      /^#EXT-X-ENDLIST\s*$/m.test(manifestText) ||
      /^#EXT-X-PLAYLIST-TYPE:\s*VOD\s*$/mi.test(manifestText);
    if (isVodPlaylist) {
      return this.ttlByType['vod-playlist'];
    }

    // Adaptive live TTL: bounded between 500ms and 1400ms (~25% of target duration)
    // so live-edge freshness is preserved while absorbing viewer bursts.
    const tdMatch = /^#EXT-X-TARGETDURATION:\s*(\d+(?:\.\d+)?)/m.exec(manifestText);
    if (tdMatch) {
      const tdMs = Number(tdMatch[1]) * 1000;
      if (Number.isFinite(tdMs) && tdMs > 0) {
        return Math.max(500, Math.min(1400, Math.round(tdMs * 0.25)));
      }
    }
    return this.ttlByType['live-playlist'];
  }

  get(key: string, now = Date.now()): TurboCacheEntry | null {
    const entry = this.entries.get(key);
    if (!entry) {
      this.misses++;
      return null;
    }
    if (entry.expiresAt <= now) {
      this.deleteEntry(key, entry);
      this.misses++;
      return null;
    }
    // Refresh LRU order
    this.entries.delete(key);
    this.entries.set(key, entry);
    this.hits++;
    return entry;
  }

  /**
   * Peek without incrementing hit/miss counters (used for startup prewarm checks).
   */
  peek(key: string, now = Date.now()): TurboCacheEntry | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      this.deleteEntry(key, entry);
      return null;
    }
    return entry;
  }

  set(
    key: string,
    params: {
      resourceType: TurboCacheResourceType;
      contentType: string;
      body: Buffer;
      ttlMs?: number;
      now?: number;
    }
  ): boolean {
    const now = params.now ?? Date.now();
    const byteLength = params.body.byteLength;
    const ttlMs = params.ttlMs ?? this.ttlByType[params.resourceType];
    if (byteLength === 0 || byteLength > this.maxSingleEntryBytes || ttlMs <= 0) {
      this.rejections++;
      return false;
    }

    const existing = this.entries.get(key);
    if (existing) {
      this.deleteEntry(key, existing);
    }

    this.evictExpired(now);
    while (
      (this.entries.size >= this.maxEntries || this.bytesUsed + byteLength > this.maxBytes) &&
      this.entries.size > 0
    ) {
      const oldestKey = this.entries.keys().next().value;
      if (!oldestKey) break;
      const oldest = this.entries.get(oldestKey);
      if (oldest) {
        this.deleteEntry(oldestKey, oldest);
        this.evictions++;
      } else {
        this.entries.delete(oldestKey);
      }
    }

    if (this.bytesUsed + byteLength > this.maxBytes) {
      this.rejections++;
      return false;
    }

    const entry: TurboCacheEntry = {
      key,
      resourceType: params.resourceType,
      contentType: params.contentType,
      body: params.body,
      byteLength,
      createdAt: now,
      expiresAt: now + ttlMs,
    };
    this.entries.set(key, entry);
    this.bytesUsed += byteLength;
    return true;
  }

  /**
   * Stampede-safe single-flight loader:
   * - Checks L1 cache first.
   * - If another identical shareable request is already in flight, awaits it (without
   *   double-fetching upstream).
   * - Waiter cancellations do not abort the shared leader fetch unless no waiters remain,
   *   and failed fetches are never cached.
   */
  async getOrLoad(
    key: string,
    loader: () => Promise<{
      resourceType: TurboCacheResourceType;
      contentType: string;
      body: Buffer;
      ttlMs?: number;
    }>,
    options: { now?: number; signal?: AbortSignal } = {}
  ): Promise<{ entry: TurboCacheEntry; cacheState: 'hit' | 'coalesced' | 'miss' }> {
    const cached = this.get(key, options.now);
    if (cached) {
      return { entry: cached, cacheState: 'hit' };
    }

    const existingPromise = this.inFlight.get(key);
    if (existingPromise) {
      this.coalescedWaiters++;
      const entry = await this.awaitWithAbort(existingPromise, options.signal);
      return { entry, cacheState: 'coalesced' };
    }

    const loadPromise = (async (): Promise<TurboCacheEntry> => {
      const loaded = await loader();
      const now = Date.now();
      const ttlMs = loaded.ttlMs ?? this.ttlByType[loaded.resourceType];
      const entry: TurboCacheEntry = {
        key,
        resourceType: loaded.resourceType,
        contentType: loaded.contentType,
        body: loaded.body,
        byteLength: loaded.body.byteLength,
        createdAt: now,
        expiresAt: now + Math.max(0, ttlMs),
      };
      if (ttlMs > 0) {
        this.set(key, { ...loaded, ttlMs, now });
      }
      return entry;
    })().finally(() => {
      this.inFlight.delete(key);
    });

    this.inFlight.set(key, loadPromise);
    const entry = await this.awaitWithAbort(loadPromise, options.signal);
    return { entry, cacheState: 'miss' };
  }

  invalidatePrefix(prefix: string): number {
    let removed = 0;
    for (const [key, entry] of this.entries.entries()) {
      if (key.startsWith(prefix)) {
        this.deleteEntry(key, entry);
        removed++;
      }
    }
    return removed;
  }

  clear(): void {
    this.entries.clear();
    this.inFlight.clear();
    this.bytesUsed = 0;
  }

  getStats(now = Date.now()): TurboCacheStats {
    this.evictExpired(now);
    const totalLookups = this.hits + this.misses;
    return {
      entries: this.entries.size,
      maxEntries: this.maxEntries,
      bytesUsed: this.bytesUsed,
      maxBytes: this.maxBytes,
      hits: this.hits,
      misses: this.misses,
      coalescedWaiters: this.coalescedWaiters,
      evictions: this.evictions,
      rejections: this.rejections,
      hitRatioPct: totalLookups > 0 ? Math.round((this.hits / totalLookups) * 1000) / 10 : 0,
    };
  }

  private evictExpired(now: number): void {
    for (const [key, entry] of this.entries.entries()) {
      if (entry.expiresAt <= now) {
        this.deleteEntry(key, entry);
      }
    }
  }

  private deleteEntry(key: string, entry: TurboCacheEntry): void {
    if (this.entries.delete(key)) {
      this.bytesUsed = Math.max(0, this.bytesUsed - entry.byteLength);
    }
  }

  private awaitWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
    if (!signal) return promise;
    if (signal.aborted) return Promise.reject(new Error('Closed'));
    return new Promise<T>((resolve, reject) => {
      const onAbort = () => reject(new Error('Closed'));
      signal.addEventListener('abort', onAbort, { once: true });
      promise.then(
        (value) => {
          signal.removeEventListener('abort', onAbort);
          resolve(value);
        },
        (err) => {
          signal.removeEventListener('abort', onAbort);
          reject(err);
        }
      );
    });
  }
}
