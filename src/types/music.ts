export type CanonicalSpatialPresetId =
  | 'orbit_drift'
  | 'arena_live'
  | 'deep_3d'
  | 'dynamic_groove'
  | 'intimate_room';

export type Spatial8dMode =
  | CanonicalSpatialPresetId
  | 'orbit'
  | 'concert'
  | 'club'
  | string;

export type SpatialTrajectory =
  | 'orbit'
  | 'pendulum'
  | 'figure8'
  | 'elevated'
  | string;

export type EqBands5 = [number, number, number, number, number];
export type EqBands10 = [number, number, number, number, number, number, number, number, number, number];
export type EqPresetId = 'flat' | 'bass' | 'vocal' | 'club' | 'acoustic' | string;
export type ExportBitrate = 128 | 192 | 256 | 320;

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration?: number;
  durationSec?: number;
  coverUrl?: string;
  streamUrl?: string;
  sourceUrl?: string;
  source?: string;
  genre?: string;
  year?: number | string;
  addedAt?: number;
  [key: string]: any;
}

export interface MusicAlbumRef {
  id: string;
  title: string;
  artist: string;
  coverUrl?: string;
  year?: number | string;
  [key: string]: any;
}

export interface MusicPlaylist {
  id: string;
  title: string;
  description?: string;
  coverUrl?: string;
  tracks?: MusicTrack[];
  trackCount?: number;
  [key: string]: any;
}

export interface UserMusicPlaylist extends MusicPlaylist {
  createdAt?: number;
  updatedAt?: number;
}

export interface MusicRadioStation {
  id: string;
  name: string;
  genre?: string;
  streamUrl?: string;
  logoUrl?: string;
  [key: string]: any;
}

export interface ListeningStats {
  totalSeconds: number;
  trackPlays: number;
  topArtists?: Record<string, number>;
  topGenres?: Record<string, number>;
  [key: string]: any;
}

export interface TasteProfile {
  preferredGenres: string[];
  preferredArtists: string[];
  energyLevel?: number;
  [key: string]: any;
}

export interface TrackStudioProfile {
  eqPreset?: EqPresetId;
  eqBands?: EqBands5;
  bassBoostDb?: number;
  reverbMix?: number;
  stereoWidth?: number;
  vocalCancel?: boolean;
  pitchSemitones?: number;
  spatial8dMode?: Spatial8dMode;
  [key: string]: any;
}

export interface CustomStudioPreset {
  id: string;
  name: string;
  profile: TrackStudioProfile;
  [key: string]: any;
}

export interface ResolvedTrackPlayback {
  trackId: string;
  streamUrl: string;
  directUrl?: string;
  contentType?: string;
  format?: string;
  expiresAt?: number;
  [key: string]: any;
}

export interface JamSessionState {
  active: boolean;
  code?: string;
  hostId?: string;
  isHost?: boolean;
  peers?: string[];
  [key: string]: any;
}

export interface AiMoodPlaylistResult {
  mood: string;
  tracks: MusicTrack[];
  generatedAt: number;
  [key: string]: any;
}

export type MusicDetailView = any;
export type MusicNavTab = 'discover' | 'search' | 'library' | 'radio' | 'studio' | string;
export type MusicRepeatMode = 'off' | 'all' | 'one';
export type MusicSearchFilter = 'all' | 'tracks' | 'albums' | 'artists' | 'playlists' | string;

export interface MusicSearchResultsPayload {
  tracks: MusicTrack[];
  albums: MusicAlbumRef[];
  playlists: MusicPlaylist[];
  artists?: any[];
  [key: string]: any;
}

export type MusicViewMode = 'standard' | 'compact' | 'grid' | string;
export type PlaybackSourceCandidate = any;
export type ProVibePresetId = string;
export type HomeMoodFilterId = string;
export type DownloadJob = any;
