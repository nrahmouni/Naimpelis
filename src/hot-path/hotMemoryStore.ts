import {
  nowUtcMs,
  type IptvProtocolKind,
  type MediaKind,
  type MuteReason,
  type PlaybackState,
  type TelemetryBufferEntry,
} from '../core';

type HotListener = () => void;

const IDB_NAME = 'riffantv_hot_edge_v6';
const IDB_STORE = 'edge_kv';
const MAX_TELEMETRY_BUFFER = 120;

const INITIAL_PLAYBACK_STATE: PlaybackState = {
  itemId: '',
  kind: 'live_channel',
  title: '',
  streamUrl: '',
  activeSourceIndex: 0,
  protocol: 'hls_vod',
  isLive: false,
  isPlaying: false,
  currentTimeSec: 0,
  durationSec: 0,
  userMuted: false,
  autoplayBlockedMute: false,
  muteReason: 'none',
  volume: 1,
  audioTrackId: 0,
  updatedUtcMs: 0,
};

class HotEdgeMemoryStore {
  private playback: PlaybackState = INITIAL_PLAYBACK_STATE;
  private favoriteChannelIds = new Set<string>();
  private watchlistIds = new Set<string>();
  private channelZappingIndex = 0;
  private prewarmedManifests = new Map<string, { resolvedUrl: string; expiresUtcMs: number }>();
  private telemetryBuffer: TelemetryBufferEntry[] = [];
  private listeners = new Set<HotListener>();
  private idbReady = false;

  constructor() {
    this.hydrateFromIndexedDb();
  }

  public subscribe(listener: HotListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch {
        // isolate subscriber failures
      }
    });
  }

  public getPlaybackSnapshot(): PlaybackState {
    return this.playback;
  }

  public updatePlayback(patch: Partial<PlaybackState>): PlaybackState {
    const nextUserMuted = patch.userMuted ?? this.playback.userMuted;
    const nextAutoplayBlocked = patch.autoplayBlockedMute ?? this.playback.autoplayBlockedMute;
    const muteReason: MuteReason = nextUserMuted
      ? 'user'
      : nextAutoplayBlocked
      ? 'autoplay_blocked'
      : patch.muteReason ?? 'none';

    this.playback = {
      ...this.playback,
      ...patch,
      userMuted: nextUserMuted,
      autoplayBlockedMute: nextAutoplayBlocked,
      muteReason,
      updatedUtcMs: nowUtcMs(),
    };
    this.mirrorToIndexedDb('playback', this.playback);
    this.emit();
    return this.playback;
  }

  public startPlaybackSession(params: {
    itemId: string;
    kind: MediaKind;
    title: string;
    streamUrl: string;
    activeSourceIndex: number;
    protocol: IptvProtocolKind;
    isLive: boolean;
    positionSec?: number;
  }): PlaybackState {
    return this.updatePlayback({
      itemId: params.itemId,
      kind: params.kind,
      title: params.title,
      streamUrl: params.streamUrl,
      activeSourceIndex: params.activeSourceIndex,
      protocol: params.protocol,
      isLive: params.isLive,
      isPlaying: true,
      currentTimeSec: params.positionSec ?? 0,
      autoplayBlockedMute: false,
      audioTrackId: 0,
    });
  }

  public setUserMutePreference(muted: boolean, volume?: number): PlaybackState {
    return this.updatePlayback({
      userMuted: muted,
      autoplayBlockedMute: false,
      muteReason: muted ? 'user' : 'none',
      volume: typeof volume === 'number' ? Math.max(0, Math.min(1, volume)) : this.playback.volume,
    });
  }

  public markAutoplayBlockedMute(): PlaybackState {
    // Crucial: browser autoplay policy mutes ONLY the transient RAM flag, preserving userMuted preference.
    return this.updatePlayback({
      autoplayBlockedMute: true,
      muteReason: this.playback.userMuted ? 'user' : 'autoplay_blocked',
    });
  }

  public clearAutoplayBlockedMute(): PlaybackState {
    return this.updatePlayback({
      autoplayBlockedMute: false,
      muteReason: this.playback.userMuted ? 'user' : 'none',
    });
  }

  public isEffectiveMuted(): boolean {
    return this.playback.userMuted || this.playback.autoplayBlockedMute;
  }

  public getFavoriteChannelIds(): string[] {
    return Array.from(this.favoriteChannelIds);
  }

  public hydrateFavorites(ids: readonly string[]): void {
    this.favoriteChannelIds = new Set(ids.filter(Boolean));
    this.emit();
  }

  public toggleFavoriteChannelInstant(channelId: string): boolean {
    const clean = channelId.trim();
    if (!clean) return false;
    let added = false;
    if (this.favoriteChannelIds.has(clean)) {
      this.favoriteChannelIds.delete(clean);
    } else {
      this.favoriteChannelIds.add(clean);
      added = true;
    }
    this.mirrorToIndexedDb('favorites', Array.from(this.favoriteChannelIds));
    this.emit();
    return added;
  }

  public toggleWatchlistInstant(mediaId: string): boolean {
    const clean = mediaId.trim();
    if (!clean) return false;
    let added = false;
    if (this.watchlistIds.has(clean)) {
      this.watchlistIds.delete(clean);
    } else {
      this.watchlistIds.add(clean);
      added = true;
    }
    this.mirrorToIndexedDb('watchlist', Array.from(this.watchlistIds));
    this.emit();
    return added;
  }

  public getWatchlistIds(): string[] {
    return Array.from(this.watchlistIds);
  }

  public setChannelZappingIndex(idx: number): void {
    this.channelZappingIndex = Math.max(0, idx);
  }

  public getChannelZappingIndex(): number {
    return this.channelZappingIndex;
  }

  public cachePrewarmedManifest(sourceKey: string, resolvedUrl: string, ttlMs = 45_000): void {
    if (!sourceKey || !resolvedUrl) return;
    this.prewarmedManifests.set(sourceKey, {
      resolvedUrl,
      expiresUtcMs: nowUtcMs() + ttlMs,
    });
  }

  public getPrewarmedManifest(sourceKey: string): string | null {
    const hit = this.prewarmedManifests.get(sourceKey);
    if (!hit) return null;
    if (nowUtcMs() > hit.expiresUtcMs) {
      this.prewarmedManifests.delete(sourceKey);
      return null;
    }
    return hit.resolvedUrl;
  }

  public pushTelemetry(entry: Omit<TelemetryBufferEntry, 'id' | 'utcMs'>): void {
    const item: TelemetryBufferEntry = {
      id: `tel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      utcMs: nowUtcMs(),
      ...entry,
    };
    this.telemetryBuffer.push(item);
    if (this.telemetryBuffer.length > MAX_TELEMETRY_BUFFER) {
      this.telemetryBuffer.shift();
    }
  }

  public peekTelemetry(): readonly TelemetryBufferEntry[] {
    return this.telemetryBuffer;
  }

  public purgeTelemetryBuffer(): number {
    const count = this.telemetryBuffer.length;
    this.telemetryBuffer = [];
    return count;
  }

  public resetForTests(): void {
    this.playback = INITIAL_PLAYBACK_STATE;
    this.favoriteChannelIds.clear();
    this.watchlistIds.clear();
    this.prewarmedManifests.clear();
    this.telemetryBuffer = [];
    this.channelZappingIndex = 0;
  }

  private hydrateFromIndexedDb(): void {
    if (typeof indexedDB === 'undefined') return;
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        this.idbReady = true;
        const db = req.result;
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const favReq = store.get('favorites');
        favReq.onsuccess = () => {
          if (Array.isArray(favReq.result) && this.favoriteChannelIds.size === 0) {
            this.favoriteChannelIds = new Set(
              favReq.result.filter((x): x is string => typeof x === 'string')
            );
            this.emit();
          }
        };
      };
    } catch {
      // IndexedDB unavailable in private tabs / restricted WebViews
    }
  }

  private mirrorToIndexedDb(key: string, value: unknown): void {
    if (!this.idbReady || typeof indexedDB === 'undefined') return;
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) return;
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(value, key);
      };
    } catch {
      // ignore non-critical IDB write errors
    }
  }
}

export const hotMemoryStore = new HotEdgeMemoryStore();
