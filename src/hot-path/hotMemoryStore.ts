import {
  nowUtcMs,
  type MediaKind,
  type PlaybackState,
  type StreamProtocol,
  type TelemetryEvent,
  type WatchProgressEntry,
} from '../core';

export interface HotMemorySnapshot {
  readonly playback: PlaybackState;
  readonly favoriteChannelIds: readonly string[];
  readonly progressById: Readonly<Record<string, WatchProgressEntry>>;
  readonly telemetry: readonly TelemetryEvent[];
}

const DEFAULT_PLAYBACK: PlaybackState = {
  itemId: null,
  kind: null,
  title: '',
  subtitle: undefined,
  poster: undefined,
  streamUrl: '',
  activeSourceIndex: 0,
  protocol: 'hls_live',
  isLive: true,
  positionSec: 0,
  currentTimeSec: 0,
  durationSec: 0,
  volume: 1,
  userMuted: false,
  autoplayBlockedMute: false,
  active: false,
  startedAtUtcMs: 0,
};

const MAX_TELEMETRY_LOG = 150;

class HotMemoryStore {
  private snapshot: HotMemorySnapshot = {
    playback: DEFAULT_PLAYBACK,
    favoriteChannelIds: [],
    progressById: {},
    telemetry: [],
  };

  private readonly listeners = new Set<() => void>();

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public getSnapshot = (): HotMemorySnapshot => this.snapshot;

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  public getPlaybackSnapshot(): PlaybackState {
    return this.snapshot.playback;
  }

  public getFavoriteChannelIds(): readonly string[] {
    return this.snapshot.favoriteChannelIds;
  }

  public isEffectiveMuted(): boolean {
    return this.snapshot.playback.userMuted || this.snapshot.playback.autoplayBlockedMute;
  }

  public setUserMutePreference(muted: boolean): void {
    this.snapshot = {
      ...this.snapshot,
      playback: {
        ...this.snapshot.playback,
        userMuted: muted,
        autoplayBlockedMute: muted ? this.snapshot.playback.autoplayBlockedMute : false,
      },
    };
    this.emit();
  }

  public markAutoplayBlockedMute(): void {
    this.snapshot = {
      ...this.snapshot,
      playback: {
        ...this.snapshot.playback,
        autoplayBlockedMute: true,
      },
    };
    this.emit();
  }

  public startPlaybackSession(params: {
    itemId: string;
    kind: MediaKind;
    title: string;
    subtitle?: string;
    poster?: string;
    streamUrl: string;
    activeSourceIndex: number;
    protocol: StreamProtocol;
    isLive: boolean;
    positionSec?: number;
  }): void {
    const pos = params.positionSec ?? 0;
    this.snapshot = {
      ...this.snapshot,
      playback: {
        ...this.snapshot.playback,
        itemId: params.itemId,
        kind: params.kind,
        title: params.title,
        subtitle: params.subtitle,
        poster: params.poster,
        streamUrl: params.streamUrl,
        activeSourceIndex: params.activeSourceIndex,
        protocol: params.protocol,
        isLive: params.isLive,
        positionSec: pos,
        currentTimeSec: pos,
        durationSec: 0,
        active: true,
        startedAtUtcMs: nowUtcMs(),
      },
    };
    this.emit();
  }

  public updatePlayback(
    patch: Partial<
      Pick<
        PlaybackState,
        | 'currentTimeSec'
        | 'durationSec'
        | 'positionSec'
        | 'activeSourceIndex'
        | 'streamUrl'
        | 'volume'
      >
    >
  ): void {
    const nextPos = patch.positionSec ?? patch.currentTimeSec ?? this.snapshot.playback.positionSec;
    this.snapshot = {
      ...this.snapshot,
      playback: {
        ...this.snapshot.playback,
        ...patch,
        positionSec: nextPos,
      },
    };
    this.emit();
  }

  public stopPlayback(): void {
    this.snapshot = {
      ...this.snapshot,
      playback: {
        ...DEFAULT_PLAYBACK,
        volume: this.snapshot.playback.volume,
        userMuted: this.snapshot.playback.userMuted,
      },
    };
    this.emit();
  }

  public toggleFavoriteChannelInstant(channelId: string): boolean {
    const clean = channelId.trim();
    if (!clean) return false;
    const exists = this.snapshot.favoriteChannelIds.includes(clean);
    const nextFavs = exists
      ? this.snapshot.favoriteChannelIds.filter((id) => id !== clean)
      : [...this.snapshot.favoriteChannelIds, clean];
    this.snapshot = {
      ...this.snapshot,
      favoriteChannelIds: nextFavs,
    };
    this.emit();
    return !exists;
  }

  public hydrateFavorites(ids: readonly string[]): void {
    const merged = Array.from(new Set([...this.snapshot.favoriteChannelIds, ...ids])).filter(Boolean);
    this.snapshot = {
      ...this.snapshot,
      favoriteChannelIds: merged,
    };
    this.emit();
  }

  public recordWatchProgress(entry: WatchProgressEntry): void {
    this.snapshot = {
      ...this.snapshot,
      progressById: {
        ...this.snapshot.progressById,
        [entry.itemId]: entry,
      },
    };
    this.emit();
  }

  public hydrateWatchProgress(entries: readonly WatchProgressEntry[]): void {
    const nextMap: Record<string, WatchProgressEntry> = { ...this.snapshot.progressById };
    for (const entry of entries) {
      const existing = nextMap[entry.itemId];
      if (!existing || entry.updatedUtcMs > existing.updatedUtcMs) {
        nextMap[entry.itemId] = entry;
      }
    }
    this.snapshot = {
      ...this.snapshot,
      progressById: nextMap,
    };
    this.emit();
  }

  public pushTelemetry(input: Omit<TelemetryEvent, 'id' | 'tsUtcMs'>): void {
    const ev: TelemetryEvent = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tsUtcMs: nowUtcMs(),
      ...input,
    };
    const next = [...this.snapshot.telemetry, ev].slice(-MAX_TELEMETRY_LOG);
    this.snapshot = {
      ...this.snapshot,
      telemetry: next,
    };
    this.emit();
  }

  public peekTelemetry(): readonly TelemetryEvent[] {
    return this.snapshot.telemetry;
  }

  public drainTelemetry(): readonly TelemetryEvent[] {
    const drained = this.snapshot.telemetry;
    if (drained.length === 0) return drained;
    this.snapshot = {
      ...this.snapshot,
      telemetry: [],
    };
    this.emit();
    return drained;
  }

  public resetForTests(): void {
    this.snapshot = {
      playback: DEFAULT_PLAYBACK,
      favoriteChannelIds: [],
      progressById: {},
      telemetry: [],
    };
    this.emit();
  }
}

export const hotMemoryStore = new HotMemoryStore();
