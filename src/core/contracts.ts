export type MediaKind = 'movie' | 'tv' | 'live_channel' | 'live_match';

export type IptvProtocolKind =
  | 'iptv_direct'
  | 'belix_xtream'
  | 'dvb_live'
  | 'hls_vod'
  | 'direct_mp4'
  | 'embed';

export type StreamHealthState = 'up' | 'degraded' | 'down' | 'unknown';

export type MuteReason = 'none' | 'user' | 'autoplay_blocked' | 'multi_slot_focus';

export type CheckpointTrigger =
  | 'onPause'
  | 'onEnded'
  | 'onChannelSwitch'
  | 'onServerFailover'
  | 'onMatchFullTime'
  | 'tickN';

export interface StreamSource {
  readonly id: string;
  readonly label: string;
  readonly lang: string;
  readonly quality: string;
  readonly sourceUrl: string;
  readonly resolvedStreamUrl?: string;
  readonly protocol: IptvProtocolKind;
  readonly latencyMs?: number;
  readonly health: StreamHealthState;
  readonly priorityScore?: number;
}

export interface MediaItem {
  readonly id: string;
  readonly kind: MediaKind;
  readonly title: string;
  readonly subtitle?: string;
  readonly year?: string;
  readonly rating?: string;
  readonly poster: string;
  readonly backdrop?: string;
  readonly tmdbId?: number;
  readonly season?: number;
  readonly episode?: number;
  readonly languages: readonly string[];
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
  readonly isIptvNative: boolean;
  readonly sources: readonly StreamSource[];
}

export interface LiveMatchEvent {
  readonly eventId: string;
  readonly leagueName: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly homeShort: string;
  readonly awayShort: string;
  readonly homeScore: string;
  readonly awayScore: string;
  readonly statusState: 'live' | 'upcoming' | 'finished';
  readonly statusLabel: string;
  readonly kickoffUtcMs: number;
  readonly elapsedMinute?: number;
  readonly lastEventText?: string;
  readonly updatedUtcMs: number;
}

export interface PlaybackState {
  readonly itemId: string;
  readonly kind: MediaKind;
  readonly title: string;
  readonly streamUrl: string;
  readonly activeSourceIndex: number;
  readonly protocol: IptvProtocolKind;
  readonly isLive: boolean;
  readonly isPlaying: boolean;
  readonly currentTimeSec: number;
  readonly durationSec: number;
  readonly userMuted: boolean;
  readonly autoplayBlockedMute: boolean;
  readonly muteReason: MuteReason;
  readonly volume: number;
  readonly audioTrackId: number;
  readonly updatedUtcMs: number;
}

export interface DriftMetric {
  readonly progressDeltaSec: number;
  readonly favoritesDeltaCount: number;
  readonly channelChanged: boolean;
  readonly sourceChanged: boolean;
  readonly isZeroDrift: boolean;
}

export interface ConvergenceCheckpoint {
  readonly checkpointId: string;
  readonly trigger: CheckpointTrigger;
  readonly sealedUtcMs: number;
  readonly itemId: string;
  readonly streamUrl: string;
  readonly activeSourceIndex: number;
  readonly positionSec: number;
  readonly durationSec: number;
  readonly isPlaying: boolean;
  readonly userMuted: boolean;
  readonly volume: number;
  readonly favoriteChannelIds: readonly string[];
  readonly driftBeforeSeal: DriftMetric;
  readonly purgedTelemetryCount: number;
}

export interface TelemetryBufferEntry {
  readonly id: string;
  readonly utcMs: number;
  readonly kind: 'zap' | 'rebuffer' | 'failover' | 'latency_probe' | 'audio_pick';
  readonly itemId: string;
  readonly latencyMs?: number;
  readonly detail: string;
}

export interface AppUpdateStatus {
  readonly currentVersion: string;
  readonly remoteVersion: string;
  readonly currentApkCode: number | null;
  readonly latestMobileApkCode: number;
  readonly latestTvApkCode: number;
  readonly hasWebUpdate: boolean;
  readonly hasNativeApkUpdate: boolean;
  readonly mobileApkUrl: string;
  readonly tvApkUrl: string;
  readonly checkedUtcMs: number;
}
