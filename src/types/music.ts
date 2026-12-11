export interface MusicArtistRef {
  id: string;
  name: string;
  picture?: string;
  nbFan?: number;
  nbAlbum?: number;
}

export interface MusicAlbumRef {
  id: string;
  title: string;
  cover: string;
  coverXl?: string;
  artist?: MusicArtistRef;
  releaseDate?: string;
  nbTracks?: number;
  label?: string;
  genres?: string[];
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: MusicArtistRef;
  album: {
    id: string;
    title: string;
    cover: string;
    coverXl?: string;
  };
  durationSec: number;
  explicit?: boolean;
  previewUrl?: string;
  isrc?: string;
  rank?: number;
  source?:
    | 'deezer'
    | 'audius'
    | 'soundcloud'
    | 'youtube_music'
    | 'spotify'
    | 'jamendo'
    | 'radio'
    | 'podcast';
  audiusId?: string;
  soundcloudId?: string;
  youtubeVideoId?: string;
  spotifyId?: string;
  streamUrl?: string;
}

export interface MusicPlaylist {
  id: string;
  title: string;
  description?: string;
  cover: string;
  nbTracks?: number;
  creator?: string;
  tracks?: MusicTrack[];
}

export interface MusicGenre {
  id: string;
  name: string;
  picture: string;
  color: string;
}

export interface MusicRadioStation {
  id: string;
  name: string;
  country: string;
  tags: string[];
  favicon: string;
  streamUrl: string;
  bitrate?: number;
  codec?: string;
  votes?: number;
}

export interface LyricsLine {
  timeSec: number;
  text: string;
}

export interface LyricsPayload {
  found: boolean;
  trackName?: string;
  artistName?: string;
  synced: boolean;
  lines: LyricsLine[];
  plainLyrics?: string;
}

export interface PlaybackSourceCandidate {
  id: string;
  sourceType: 'audio-hls' | 'audio-mp3' | 'preview';
  sourceLabel: string;
  streamUrl: string;
  proxiedUrl: string;
  bitrateKbps?: number;
  fullLength: boolean;
  provider: string;
  latencyMs?: number;
}

export interface ResolvedTrackPlayback {
  sourceType: 'audio-hls' | 'audio-mp3' | 'youtube' | 'preview';
  sourceLabel: string;
  streamUrl?: string;
  proxiedUrl?: string;
  youtubeVideoId?: string;
  youtubeMvId?: string;
  youtubeAltIds?: string[];
  previewUrl?: string;
  fullLength: boolean;
  spatial8dYtFallback?: boolean;
  youtube8dId?: string;
  youtubeKaraokeId?: string;
  bitrateKbps?: number;
  provider?: string;
  alternatives?: PlaybackSourceCandidate[];
}

export interface MusicHomePayload {
  topTracks: MusicTrack[];
  youtubeMusicHits: MusicTrack[];
  youtubeMusicAlbums: MusicAlbumRef[];
  spotifyHits: MusicTrack[];
  spotifyAlbums: MusicAlbumRef[];
  spainHits: MusicTrack[];
  belgiumMix: MusicTrack[];
  moroccoMix: MusicTrack[];
  arabMix: MusicTrack[];
  africaMix: MusicTrack[];
  russiaMix: MusicTrack[];
  romaniaMix: MusicTrack[];
  chinaMix: MusicTrack[];
  usaMix: MusicTrack[];
  urbanoMix: MusicTrack[];
  popMix: MusicTrack[];
  electronicMix: MusicTrack[];
  rockIndieMix: MusicTrack[];
  latinSalsaMix: MusicTrack[];
  rnbSoulMix: MusicTrack[];
  chillLofiMix: MusicTrack[];
  flamencoAcousticMix: MusicTrack[];
  soundtrackMix: MusicTrack[];
  classicsMix: MusicTrack[];
  audiusTrending: MusicTrack[];
  topAlbums: MusicAlbumRef[];
  newReleases: MusicAlbumRef[];
  topArtists: MusicArtistRef[];
  editorialPlaylists: MusicPlaylist[];
  genres: MusicGenre[];
  radios: MusicRadioStation[];
}

export type EqPresetId = 'flat' | 'bass' | 'vocal' | 'club' | 'acoustic';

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
  | 'club';

export type SpatialTrajectory = 'orbit' | 'elevated' | 'figure8' | 'pendulum';

export type VocalStemMode = 'both' | 'vocals' | 'instrumental';

export type ExportBitrate = '128k' | '192k' | '320k';

export type AudioEffectId =
  | 'none'
  | 'slowed_reverb'
  | 'nightcore'
  | 'bass_boost'
  | 'lofi_vinyl'
  | 'underwater'
  | 'stadium_echo'
  | 'vaporwave'
  | 'radio_vintage'
  | 'club_pingpong'
  | 'custom';

export interface AudioFxParams {
  playbackRate: number;
  preservePitch: boolean;
  reverbMix: number;
  echoMix: number;
  echoTimeMs: number;
  lowpassHz: number;
  highpassHz: number;
  saturation: number;
  chorusMix: number;
  bassBoostDb: number;
  trebleBoostDb: number;
}

export type HomeMoodFilterId =
  | 'all'
  | 'belgium'
  | 'youtube_music'
  | 'spotify'
  | 'spain'
  | 'morocco'
  | 'arab'
  | 'africa'
  | 'urbano'
  | 'pop'
  | 'chill'
  | 'flamenco'
  | 'electronic'
  | 'rock'
  | 'latin'
  | 'rnb'
  | 'usa'
  | 'russia'
  | 'romania'
  | 'china'
  | 'soundtrack'
  | 'classics'
  | 'audius';

export type MusicSearchFilter = 'all' | 'tracks' | 'artists' | 'albums' | 'playlists' | 'radios';

export interface ImportedTrackInput {
  title: string;
  artist?: string;
  album?: string;
  cover?: string;
  spotifyId?: string;
  youtubeVideoId?: string;
  isrc?: string;
  durationSec?: number;
}

export type MusicDetailView =
  | {
      kind: 'album';
      id: string;
      album?: MusicAlbumRef;
      tracks: MusicTrack[];
      loading?: boolean;
    }
  | {
      kind: 'artist';
      id: string;
      artist?: MusicArtistRef;
      topTracks: MusicTrack[];
      albums: MusicAlbumRef[];
      related: MusicArtistRef[];
      loading?: boolean;
    }
  | {
      kind: 'playlist';
      id: string;
      playlist?: MusicPlaylist;
      tracks: MusicTrack[];
      loading?: boolean;
    }
  | {
      kind: 'genre';
      genre: MusicGenre;
      artists: MusicArtistRef[];
      tracks: MusicTrack[];
      loading?: boolean;
    }
  | {
      kind: 'liked';
    }
  | {
      kind: 'user_playlist';
      id: string;
    }
  | {
      kind: 'curated';
      title: string;
      subtitle?: string;
      cover?: string;
      tracks: MusicTrack[];
    };
