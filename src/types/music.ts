export interface MusicArtistRef {
  id: string;
  name: string;
  picture?: string;
  nbFan?: number;
}

export interface MusicAlbumRef {
  id?: string;
  title?: string;
  cover?: string;
  coverXl?: string;
  releaseDate?: string;
}

export interface MusicTrack {
  id: string;
  title: string;
  durationSec: number;
  artist: MusicArtistRef;
  album: MusicAlbumRef;
  previewUrl?: string;
  streamUrl?: string;
  genre?: string;
  source?: string;
}

export interface MusicRadioStation {
  id: string;
  name: string;
  country: string;
  favicon?: string;
  logo?: string;
  streamUrl: string;
  genre?: string;
  bitrate?: number;
}

export interface MusicUserPlaylist {
  id: string;
  name: string;
  tracks: MusicTrack[];
  createdAt: number;
}

export type MusicNavTab = 'home' | 'search' | 'library' | 'radios';

export type MusicSearchFilter =
  | 'all'
  | 'tracks'
  | 'artists'
  | 'albums'
  | 'playlists'
  | 'radios';

export type MusicDetailStackItem =
  | {
      kind: 'artist';
      id: string;
      artist: MusicArtistRef;
      topTracks: MusicTrack[];
      albums: MusicAlbumRef[];
      related: MusicArtistRef[];
      loading?: boolean;
    }
  | {
      kind: 'album';
      id: string;
      album: MusicAlbumRef;
      tracks: MusicTrack[];
      loading?: boolean;
    }
  | {
      kind: 'playlist';
      id: string;
      title: string;
      tracks: MusicTrack[];
    };

export interface MusicTasteProfile {
  favoriteArtists: string[];
  favoriteGenres: string[];
}

export interface MusicListeningStats {
  totalPlays: number;
  totalMinutes?: number;
}

export interface MusicPersistedSnapshot {
  likedTracks: MusicTrack[];
  userPlaylists: MusicUserPlaylist[];
  tasteProfile: MusicTasteProfile;
  listeningStats: MusicListeningStats;
  autoplaySimilar?: boolean;
  updatedAt?: number;
}

export interface CloudMusicPayload extends MusicPersistedSnapshot {
  updatedAt: number;
}
