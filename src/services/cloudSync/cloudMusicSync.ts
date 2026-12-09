import { auth, buildAuthHeaders } from '../../firebase';
import type {
  CustomStudioPreset,
  EqBands10,
  ExportBitrate,
  ListeningStats,
  MusicAlbumRef,
  MusicPlaylist,
  MusicTrack,
  Spatial8dMode,
  SpatialTrajectory,
  TasteProfile,
  TrackStudioProfile,
  UserMusicPlaylist,
} from '../../types/music';
import type { MusicLang } from '../../components/music/musicI18n';
import { enqueueDocWrite } from './cloudSyncSanitizers';

export interface CloudMusicSnapshotPayload {
  likedTracks: MusicTrack[];
  userPlaylists: UserMusicPlaylist[];
  savedAlbums: MusicAlbumRef[];
  savedPlaylists: MusicPlaylist[];
  customPresets: CustomStudioPreset[];
  tasteProfile: TasteProfile;
  listeningStats: ListeningStats;
  studioSettings: {
    eqBands10?: EqBands10;
    spatial8dEnabled?: boolean;
    spatial8dMode?: Spatial8dMode;
    spatialTrajectory?: SpatialTrajectory;
    spatial8dSpeedSec?: number;
    bassBoostDb?: number;
    reverbMix?: number;
    stereoWidth?: number;
    exciterMix?: number;
    vinylCrackle?: number;
    vocalCancel?: boolean;
    crossfadeSec?: number;
    normalizeAudio?: boolean;
    exportBitrate?: ExportBitrate;
    wifiOnlyAutoDownload?: boolean;
    musicLang?: MusicLang;
    trackProfiles?: Record<string, TrackStudioProfile>;
  };
}

export function compactTrackForCloud(t: MusicTrack): MusicTrack {
  const cover = t.album?.cover || t.album?.coverXl || '';
  const coverXl = t.album?.coverXl && t.album.coverXl !== cover ? t.album.coverXl : undefined;
  return {
    id: t.id,
    title: String(t.title || '').slice(0, 140),
    artist: {
      id: t.artist?.id || '',
      name: String(t.artist?.name || 'Artista').slice(0, 120),
    },
    album: {
      id: t.album?.id || '',
      title: String(t.album?.title || '').slice(0, 120),
      cover,
      ...(coverXl ? { coverXl } : {}),
    },
    durationSec: t.durationSec || 0,
    ...(t.source ? { source: t.source } : {}),
    ...(t.youtubeVideoId ? { youtubeVideoId: t.youtubeVideoId } : {}),
    ...(t.spotifyId ? { spotifyId: t.spotifyId } : {}),
    ...(t.isrc ? { isrc: t.isrc } : {}),
  };
}

export function buildCloudMusicPayload(lib: {
  likedTracks: MusicTrack[];
  userPlaylists: UserMusicPlaylist[];
  savedAlbums: MusicAlbumRef[];
  savedPlaylists: MusicPlaylist[];
  customPresets: CustomStudioPreset[];
  tasteProfile: TasteProfile;
  listeningStats: ListeningStats;
  eqBands10?: EqBands10;
  spatial8dEnabled?: boolean;
  spatial8dMode?: Spatial8dMode;
  spatialTrajectory?: SpatialTrajectory;
  spatial8dSpeedSec?: number;
  bassBoostDb?: number;
  reverbMix?: number;
  stereoWidth?: number;
  exciterMix?: number;
  vinylCrackle?: number;
  vocalCancel?: boolean;
  crossfadeSec?: number;
  normalizeAudio?: boolean;
  exportBitrate?: ExportBitrate;
  wifiOnlyAutoDownload?: boolean;
  musicLang?: MusicLang;
  trackProfiles?: Record<string, TrackStudioProfile>;
}): CloudMusicSnapshotPayload {
  return {
    likedTracks: lib.likedTracks,
    userPlaylists: lib.userPlaylists,
    savedAlbums: lib.savedAlbums,
    savedPlaylists: lib.savedPlaylists,
    customPresets: lib.customPresets,
    tasteProfile: lib.tasteProfile,
    listeningStats: lib.listeningStats,
    studioSettings: {
      eqBands10: lib.eqBands10,
      spatial8dEnabled: lib.spatial8dEnabled,
      spatial8dMode: lib.spatial8dMode,
      spatialTrajectory: lib.spatialTrajectory,
      spatial8dSpeedSec: lib.spatial8dSpeedSec,
      bassBoostDb: lib.bassBoostDb,
      reverbMix: lib.reverbMix,
      stereoWidth: lib.stereoWidth,
      exciterMix: lib.exciterMix,
      vinylCrackle: lib.vinylCrackle,
      vocalCancel: lib.vocalCancel,
      crossfadeSec: lib.crossfadeSec,
      normalizeAudio: lib.normalizeAudio,
      exportBitrate: lib.exportBitrate,
      wifiOnlyAutoDownload: lib.wifiOnlyAutoDownload,
      musicLang: lib.musicLang,
      trackProfiles: lib.trackProfiles,
    },
  };
}

export async function pushCloudMusicLibrary(payload: CloudMusicSnapshotPayload): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const compactedPayload: CloudMusicSnapshotPayload = {
    likedTracks: payload.likedTracks.slice(0, 320).map(compactTrackForCloud),
    userPlaylists: payload.userPlaylists.slice(0, 36).map((pl) => ({
      ...pl,
      tracks: pl.tracks.slice(0, 260).map(compactTrackForCloud),
    })),
    savedAlbums: payload.savedAlbums.slice(0, 60),
    savedPlaylists: payload.savedPlaylists.slice(0, 60),
    customPresets: payload.customPresets.slice(0, 20),
    tasteProfile: {
      favoriteArtists: payload.tasteProfile.favoriteArtists.slice(0, 40),
      favoriteGenres: payload.tasteProfile.favoriteGenres.slice(0, 20),
      importedSources: payload.tasteProfile.importedSources.slice(0, 20),
    },
    listeningStats: payload.listeningStats,
    studioSettings: payload.studioSettings,
  };

  return enqueueDocWrite(`musicLibraries/${user.uid}`, async () => {
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
    try {
      await fetch('/api/user/music-library', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(compactedPayload),
      });
    } catch {
      // non-fatal offline sync
    }
  });
}

export function subscribeCloudMusicLibrary(
  uid: string,
  onRemoteUpdate: (payload: CloudMusicSnapshotPayload) => void,
  onMissingRemote?: () => void
): () => void {
  let cancelled = false;

  void fetch('/api/user/music-library', {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: buildAuthHeaders(),
  })
    .then(async (res) => {
      if (cancelled || !res.ok || auth.currentUser?.uid !== uid) return;
      const json = (await res.json()) as {
        ok?: boolean;
        musicLibrary?: Partial<CloudMusicSnapshotPayload> | null;
      };
      const lib = json?.musicLibrary;
      if (!lib) {
        onMissingRemote?.();
        return;
      }
      onRemoteUpdate({
        likedTracks: Array.isArray(lib.likedTracks) ? lib.likedTracks : [],
        userPlaylists: Array.isArray(lib.userPlaylists) ? lib.userPlaylists : [],
        savedAlbums: Array.isArray(lib.savedAlbums) ? lib.savedAlbums : [],
        savedPlaylists: Array.isArray(lib.savedPlaylists) ? lib.savedPlaylists : [],
        customPresets: Array.isArray(lib.customPresets) ? lib.customPresets : [],
        tasteProfile: lib.tasteProfile || {
          favoriteArtists: [],
          favoriteGenres: [],
          importedSources: [],
        },
        listeningStats: lib.listeningStats || {
          totalPlays: 0,
          totalListenSec: 0,
          trackPlayCounts: {},
          artistPlayCounts: {},
        },
        studioSettings: lib.studioSettings || {},
      });
    })
    .catch(() => {
      // non-fatal
    });

  return () => {
    cancelled = true;
  };
}
