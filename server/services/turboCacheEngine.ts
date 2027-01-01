/**
 * Bounded L1 LRU cache and stampede-safe single-flight coalescing engine for TurboStream.
 *
 * El coalescing de cargas en vuelo se delega en `SingleFlight` (server/utils/singleFlight.ts),
 * la utilidad genérica del patrón Map<string, Promise<T>> + limpieza en finally. TurboCache
 * conserva encima su semántica específica: AbortController de líder por carga, conteo de
 * waiters para abortar cargas huérfanas cuando TODOS los consumidores abortan, y métricas
 * (hitRatio, evictions, rejections).
 * - Strictly enforces hard byte and entry caps (zero unbounded RAM growth).
 * - Differentiates live (short adaptive TTL) vs VOD (longer TTL) manifests & init segments.
 * - Aligns entry TTL with sealed ticket expiration so cached playlists never outlive their tickets.
 * - Cancels in-flight upstream leader fetches automatically when ALL consumers abort.
 * - Retains optional non-secret metadata (e.g. initMapPath, firstSegmentPath) alongside cached entries.
 */

import { SingleFlight } from '../utils/singleFlight.ts';

export type TurboCacheResourceType = 'master' | 'live-playlist' | 'vod-playlist' | 'init-segment';

export interface TurboCacheMetadata {
  initMapPath?: string | null;
  firstSegmentPath?: string | null;
  isVod?: boolean;
}

export interface TurboCacheEntry {
  key: string;
  resourceType: TurboCacheResourceType;
  contentType: string;
  body: Buffer;
  byteLength: number;
  createdAt: number;
  expiresAt: number;
  meta?: TurboCacheMetadata;
}

export interface TurboCacheStats {
  entries: number;
  maxEntries: number;
  bytesUsed: number;
  maxBytes: number;
  hits: number;
  misses: number;
  coalescedWaiters: number;
  abortedOrphanLoads: number;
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

interface InFlightLoad {
  promise: Promise<TurboCacheEntry>;
  controller: AbortController;
  waiters: number;
}

const DEFAULT_MAX_ENTRIES = 256;
const DEFAULT_MAX_BYTES = 16 * 1024 * 1024; // 16 MiB strict ceiling
const DEFAULT_MAX_SINGLE_ENTRY_BYTES = 512 * 1024; // 512 KiB max per cached item
const DEFAULT_LIVE_MASTER_TTL_MS = 8000;
const DEFAULT_LIVE_PLAYLIST_TTL_MS = 1200;
const DEFAULT_VOD_PLAYLIST_TTL_MS = 30_000;
const DEFAULT_INIT_SEGMENT_TTL_MS = 60_000;
const TICKET_SAFETY_MARGIN_MS = 60_000;

export class TurboCacheEngine {
  private readonly maxEntries: number;
  private readonly maxBytes: number;
  private readonly maxSingleEntryBytes: number;
  private readonly ttlByType: Record<TurboCacheResourceType, number>;
  private readonly entries = new Map<string, TurboCacheEntry>();
  private readonly inFlight = new Map<string, InFlightLoad>();
  /**
   * Single-flight genérico compartido por clave. Los rechazos se borran
   * (deleteOnReject, default) y sin TTL para que el siguiente intento reintente
   * la carga upstream; TurboCache gestiona encima waiters/abort en inFlight.
   */
  private readonly flights = new SingleFlight<TurboCacheEntry>();
  private bytesUsed = 0;
  private hits = 0;
  private misses = 0;
  private coalescedWaiters = 0;
  private abortedOrphanLoads = 0;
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
   * Compute adaptive TTL from HLS playlist semantics (target duration, ENDLIST/VOD)
   * clamped by sealed ticket expiration so cached playlists never serve expired tickets.
   */
  computePlaylistTtlMs(
    manifestText: string,
    isMaster: boolean,
    isVodRoute: boolean,
    ticketExpiresAt?: number,
    now = Date.now()
  ): number {
    const trimmed = manifestText.trimStart();
    if (!trimmed.startsWith('#EXTM3U')) return 0;
    if (Buffer.byteLength(manifestText, 'utf8') > this.maxSingleEntryBytes) return 0;
    if (/^#EXT-X-(?:KEY|SESSION-KEY|DEFINE|CONTENT-STEERING):/mi.test(manifestText)) {
      if (!/^#EXT-X-KEY:[^\r\n]*METHOD=NONE\b/mi.test(manifestText)) return 0;
    }

    let ttlMs: number;
    if (isMaster) {
      ttlMs = isVodRoute ? this.ttlByType['vod-playlist'] : this.ttlByType.master;
    } else {
      const isVodPlaylist =
        isVodRoute ||
        /^#EXT-X-ENDLIST\s*$/m.test(manifestText) ||
        /^#EXT-X-PLAYLIST-TYPE:\s*VOD\s*$/mi.test(manifestText);
      if (isVodPlaylist) {
        ttlMs = this.ttlByType['vod-playlist'];
      } else {
        const tdMatch = /^#EXT-X-TARGETDURATION:\s*(\d+(?:\.\d+)?)/m.exec(manifestText);
        if (tdMatch) {
          const tdMs = Number(tdMatch[1]) * 1000;
          ttlMs =
            Number.isFinite(tdMs) && tdMs > 0
              ? Math.max(500, Math.min(1800, Math.round(tdMs * 0.25)))
              : this.ttlByType['live-playlist'];
        } else {
          ttlMs = this.ttlByType['live-playlist'];
        }
      }
    }

    if (typeof ticketExpiresAt === 'number' && Number.isFinite(ticketExpiresAt)) {
      const maxRemaining = ticketExpiresAt - now - TICKET_SAFETY_MARGIN_MS;
      if (maxRemaining <= 0) return 0;
      ttlMs = Math.min(ttlMs, maxRemaining);
    }

    return ttlMs;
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
    this.entries.delete(key);
    this.entries.set(key, entry);
    this.hits++;
    return entry;
  }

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
      meta?: TurboCacheMetadata;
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
      meta: params.meta,
    };
    this.entries.set(key, entry);
    this.bytesUsed += byteLength;
    return true;
  }

  /**
   * Stampede-safe single-flight loader:
   * - Checks L1 cache first.
   * - Coalesces concurrent equivalent requests into one upstream leader load.
   * - If ALL consumers abort while the load is in flight, aborts the leader AbortController
   *   immediately so no zombie upstream transfer consumes bandwidth/sockets.
   * - If other consumers remain active, keeps the leader running for them.
   */
  async getOrLoad(
    key: string,
    loader: (leaderSignal: AbortSignal) => Promise<{
      resourceType: TurboCacheResourceType;
      contentType: string;
      body: Buffer;
      ttlMs?: number;
      meta?: TurboCacheMetadata;
    }>,
    options: { now?: number; signal?: AbortSignal } = {}
  ): Promise<{ entry: TurboCacheEntry; cacheState: 'hit' | 'coalesced' | 'miss' }> {
    const cached = this.get(key, options.now);
    if (cached) {
      return { entry: cached, cacheState: 'hit' };
    }

    if (options.signal?.aborted) {
      throw new Error('Closed');
    }

    const leaderCtrl = new AbortController();
    // La factory corre de forma síncrona dentro de flights.run cuando esta
    // llamada lanza la carga (líder); factoryRan lo confirma tras el call.
    let factoryRan = false;

    // Single-flight genérico (server/utils/singleFlight.ts): comparte la promesa
    // en vuelo por clave, limpia la entrada al asentarse y nunca filtra
    // unhandled rejections. TurboCache conserva encima su semántica específica:
    // el AbortController de líder y el conteo de waiters que aborta cargas
    // huérfanas cuando TODOS los consumidores desconectan.
    const loadPromise = this.flights.run(key, async (): Promise<TurboCacheEntry> => {
      factoryRan = true;
      const loaded = await loader(leaderCtrl.signal);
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
        meta: loaded.meta,
      };
      if (ttlMs > 0 && !leaderCtrl.signal.aborted) {
        this.set(key, { ...loaded, ttlMs, now });
      }
      return entry;
    });

    if (factoryRan) {
      // Líder: esta llamada lanzó la carga upstream y registra su record para
      // el conteo de waiters y los aborts de cargas huérfanas.
      const record: InFlightLoad = {
        promise: loadPromise,
        controller: leaderCtrl,
        waiters: 1,
      };
      this.inFlight.set(key, record);
      const entry = await this.awaitWaiter(record, options.signal);
      return { entry, cacheState: 'miss' };
    }

    // Waiter coalescido: se unió a una carga en vuelo existente (su record se
    // creó de forma síncrona cuando el líder llamó a flights.run).
    const record = this.inFlight.get(key);
    if (!record) {
      // No debería ocurrir: si no hay record ni factory corrió, la carga del
      // líder ya terminó y este waiter debe reintentsarla por su cuenta.
      throw new Error('Single-flight leader record missing');
    }
    this.coalescedWaiters++;
    record.waiters++;
    const entry = await this.awaitWaiter(record, options.signal);
    return { entry, cacheState: 'coalesced' };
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
    for (const load of this.inFlight.values()) {
      load.controller.abort();
    }
    this.inFlight.clear();
    // Las cargas en vuelo las gestiona el single-flight genérico; clear() del
    // motor solo aborta los líderes, no invalida el coalescing en curso.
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
      abortedOrphanLoads: this.abortedOrphanLoads,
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

  private awaitWaiter(record: InFlightLoad, signal?: AbortSignal): Promise<TurboCacheEntry> {
    if (!signal) {
      return record.promise.finally(() => {
        record.waiters = Math.max(0, record.waiters - 1);
      });
    }
    if (signal.aborted) {
      record.waiters = Math.max(0, record.waiters - 1);
      if (record.waiters === 0) {
        this.abortedOrphanLoads++;
        record.controller.abort();
      }
      return Promise.reject(new Error('Closed'));
    }

    return new Promise<TurboCacheEntry>((resolve, reject) => {
      let settled = false;
      const releaseWaiter = (abortedByCaller: boolean) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        record.waiters = Math.max(0, record.waiters - 1);
        if (abortedByCaller && record.waiters === 0) {
          this.abortedOrphanLoads++;
          record.controller.abort();
        }
      };
      const onAbort = () => {
        releaseWaiter(true);
        reject(new Error('Closed'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      record.promise.then(
        (value) => {
          releaseWaiter(false);
          resolve(value);
        },
        (err) => {
          releaseWaiter(false);
          reject(err);
        }
      );
    });
  }
}
