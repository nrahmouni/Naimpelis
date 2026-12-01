export type ChannelHealthStatus = 'STABLE' | 'UNSTABLE' | 'OFFLINE';

export type StreamProtocol =
  | 'iptv_direct'
  | 'hls_live'
  | 'hls_vod'
  | 'direct_mp4'
  | 'embed';

export type MediaKind = 'live_channel' | 'live_match' | 'movie' | 'tv';

export interface StreamSource {
  readonly id: string;
  readonly label: string;
  readonly lang: string;
  readonly quality: string;
  readonly sourceUrl: string;
  readonly resolvedStreamUrl?: string;
  readonly referer?: string;
  readonly protocol: StreamProtocol;
  readonly health: 'up' | 'degraded' | 'down' | 'unknown';
  readonly latencyMs?: number;
}

export interface MediaItem {
  readonly id: string;
  readonly kind: MediaKind;
  readonly title: string;
  readonly subtitle?: string;
  readonly overview?: string;
  readonly poster?: string;
  readonly backdrop?: string;
  readonly year?: string;
  readonly rating?: string;
  readonly quality?: string;
  readonly languages: readonly string[];
  readonly tmdbId?: string | number;
  readonly sources: readonly StreamSource[];
}

export interface LiveChannel {
  readonly id: string;
  readonly dial: number;
  readonly name: string;
  readonly shortMark: string;
  readonly network: string;
  readonly category: string;
  readonly quality: string;
  readonly logoUrl?: string;
  readonly sources: readonly StreamSource[];
}

export interface LiveMatchEvent {
  readonly eventId: string;
  readonly leagueName: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly homeShort: string;
  readonly awayShort: string;
  readonly homeLogo?: string;
  readonly awayLogo?: string;
  readonly homeScore: number;
  readonly awayScore: number;
  readonly statusState: 'live' | 'upcoming' | 'finished';
  readonly statusLabel: string;
  readonly elapsedMinute?: number;
  readonly kickoffUtcMs: number;
  readonly kickoffTime?: string;
  readonly lastEventText?: string;
  readonly sources: readonly StreamSource[];
}

export interface EpgProgramSlot {
  readonly title: string;
  readonly startMs: number;
  readonly stopMs: number;
  readonly description?: string;
}

export interface EpgChannelProgram {
  readonly channelId: string;
  readonly now?: EpgProgramSlot;
  readonly next?: EpgProgramSlot;
  readonly progressPct: number;
}

export interface SeasonSummary {
  readonly seasonNumber: number;
  readonly name: string;
  readonly episodeCount: number;
}

export interface EpisodeItem {
  readonly episodeNumber: number;
  readonly name: string;
  readonly overview?: string;
  readonly runtimeMin?: number;
  readonly stillUrl?: string;
}

export interface MediaDetailsPayload {
  readonly tmdbId: string | number;
  readonly title: string;
  readonly overview?: string;
  readonly year?: string;
  readonly rating?: string;
  readonly backdrop?: string;
  readonly genres: readonly string[];
  readonly seasons: readonly SeasonSummary[];
  readonly episodes: readonly EpisodeItem[];
}

export interface WatchProgressEntry {
  readonly itemId: string;
  readonly kind: MediaKind;
  readonly title: string;
  readonly poster?: string;
  readonly positionSec: number;
  readonly durationSec: number;
  readonly season?: number;
  readonly episode?: number;
  readonly updatedUtcMs: number;
}

export interface PlaybackState {
  readonly itemId: string | null;
  readonly kind: MediaKind | null;
  readonly title: string;
  readonly subtitle?: string;
  readonly poster?: string;
  readonly streamUrl: string;
  readonly activeSourceIndex: number;
  readonly protocol: StreamProtocol;
  readonly isLive: boolean;
  readonly positionSec: number;
  readonly currentTimeSec: number;
  readonly durationSec: number;
  readonly volume: number;
  readonly userMuted: boolean;
  readonly autoplayBlockedMute: boolean;
  readonly active: boolean;
  readonly startedAtUtcMs: number;
}

export interface TelemetryEvent {
  readonly id: string;
  readonly tsUtcMs: number;
  readonly kind: 'manifest_ready' | 'rebuffer' | 'failover' | 'audio_pick' | 'probe';
  readonly itemId: string;
  readonly detail: string;
}

export type ConvergenceTrigger =
  | 'periodicTick'
  | 'onPause'
  | 'onEnded'
  | 'onChannelSwitch'
  | 'onServerFailover'
  | 'onMatchFullTime';

export interface ConvergenceCheckpoint {
  readonly checkpointId: string;
  readonly sealedAtUtcMs: number;
  readonly trigger: ConvergenceTrigger;
  readonly playbackItemId: string | null;
  readonly positionSec: number;
  readonly favoriteChannelIds: readonly string[];
  readonly checksum: string;
}

export interface ChannelTelemetrySnapshot {
  readonly itemId: string;
  readonly status: ChannelHealthStatus;
  readonly latencyMs: number | null;
  readonly score: number;
  readonly checkedAtMs: number;
}
