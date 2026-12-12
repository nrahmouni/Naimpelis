import { create } from 'zustand';
import type {
  AiMoodPlaylistResult,
  DownloadJob,
  EqBands10,
  ExportBitrate,
  HomeMoodFilterId,
  ImportedTrackInput,
  JamSessionState,
  ListeningStats,
  MusicAlbumRef,
  MusicDetailView,
  MusicNavTab,
  MusicPlaylist,
  MusicRadioStation,
  MusicRepeatMode,
  MusicSearchFilter,
  MusicSearchResultsPayload,
  MusicTrack,
  PlaybackSourceCandidate,
  ProVibePresetId,
  ResolvedTrackPlayback,
  Spatial8dMode,
  SpatialTrajectory,
  TasteProfile,
  UserMusicPlaylist,
} from '../types/music';

export interface MusicPersistedSnapshot {
  likedTracks: MusicTrack[];
  recentTracks: MusicTrack[];
  userPlaylists: UserMusicPlaylist[];
  savedAlbums: MusicAlbumRef[];
  savedPlaylists: MusicPlaylist[];
  searchHistory: string[];
  tasteProfile: TasteProfile;
  listeningStats: ListeningStats;
  updatedAt: number;
}

type MusicCloudSyncHook = (snapshot: MusicPersistedSnapshot) => void;
let cloudSyncHook: MusicCloudSyncHook | null = null;

export function registerMusicCloudSyncHook(hook: MusicCloudSyncHook | null): void {
  cloudSyncHook = hook;
}

const DEFAULT_EQ_10: EqBands10 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

const DEFAULT_TASTE_PROFILE: TasteProfile = {
  favoriteArtists: [],
  favoriteGenres: [],
  importedSources: [],
};

const DEFAULT_LISTENING_STATS: ListeningStats = {
  totalPlays: 0,
  totalListenSec: 0,
  trackPlayCounts: {},
  artistPlayCounts: {},
  trackSignals: {},
};

const DEFAULT_JAM_SESSION: JamSessionState = {
  active: false,
  listeners: 1,
};

function notifyCloudSync(state: MusicStoreState): void {
  if (!cloudSyncHook) return;
  try {
    cloudSyncHook(state.getPersistedSnapshot());
  } catch {
    // ignore sync hook errors
  }
}

export interface MusicStoreState {
  currentTrack: MusicTrack | null;
  activeRadio: MusicRadioStation | null;
  queue: MusicTrack[];
  queueIndex: number;
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  currentTime: number;
  duration: number;
  seekRequestSec: number | null;
  shuffle: boolean;
  repeatMode: MusicRepeatMode;
  autoplaySimilar: boolean;
  isResolvingTrack: boolean;
  resolvedPlayback: ResolvedTrackPlayback | null;
  preResolvedByTrackId: Record<string, ResolvedTrackPlayback>;
  playbackError: string | null;

  activeProVibe: ProVibePresetId;
  eqBands10: EqBands10;
  bassBoostDb: number;
  reverbMix: number;
  exciterMix: number;
  vinylCrackle: number;
  vocalCancel: boolean;
  normalizeAudio: boolean;
  pitchSemitones: number;
  playbackRate: number;
  preservesPitch: boolean;
  trimStartSec: number;
  spatial8dEnabled: boolean;
  spatial8dMode: Spatial8dMode;
  spatialTrajectory: SpatialTrajectory;
  autoDjEnabled: boolean;
  sleepTimerEndsAt: number | null;

  exportBitrate: ExportBitrate;
  autoDownloadMp3: boolean;
  wifiOnlyAutoDownload: boolean;
  downloadJobs: DownloadJob[];
  offlineTrackIds: string[];

  likedTracks: MusicTrack[];
  recentTracks: MusicTrack[];
  userPlaylists: UserMusicPlaylist[];
  savedAlbums: MusicAlbumRef[];
  savedPlaylists: MusicPlaylist[];
  searchHistory: string[];
  tasteProfile: TasteProfile;
  listeningStats: ListeningStats;
  jamSession: JamSessionState;
  lastAiMoodMix: AiMoodPlaylistResult | null;

  musicNavTab: MusicNavTab;
  musicActiveMood: HomeMoodFilterId;
  musicLang: string;
  musicRadioFilterId: string;
  musicSearchFilter: MusicSearchFilter;
  musicSearchQuery: string;
  musicSearchResults: MusicSearchResultsPayload | null;
  musicDetailStack: MusicDetailView[];
  musicToast: string | null;
  nowPlayingTab: 'player' | 'lyrics' | 'queue' | 'studio';
  driveModeOpen: boolean;
  showNowPlayingModal: boolean;
  showQueueDrawer: boolean;
  showEqModal: boolean;
  showImportModal: boolean;
  showDownloadDrawer: boolean;
  showCreatePlaylistModal: boolean;
  playlistPickerTrack: MusicTrack | null;

  playTrack: (track: MusicTrack, queueList?: MusicTrack[]) => void;
  playRadio: (station: MusicRadioStation) => void;
  togglePlayPause: () => void;
  setIsPlaying: (playing: boolean) => void;
  playNext: () => void;
  playPrev: () => void;
  advanceAfterTrackEnd: () => void;
  addToQueue: (track: MusicTrack) => void;
  stopAllMusic: () => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  setProgress: (currentTime: number, duration: number) => void;
  requestSeek: (sec: number) => void;
  clearSeekRequest: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setAutoplaySimilar: (enabled: boolean) => void;
  setResolvingTrack: (resolving: boolean) => void;
  setResolvedPlayback: (resolved: ResolvedTrackPlayback | null) => void;
  setPreResolvedBatch: (batch: Record<string, ResolvedTrackPlayback>) => void;
  setPlaybackError: (err: string | null) => void;
  switchPlaybackSource: (candidate: PlaybackSourceCandidate) => void;

  setSpatial8dEnabled: (enabled: boolean) => void;
  setSpatial8dMode: (mode: Spatial8dMode) => void;
  setVocalCancel: (enabled: boolean) => void;
  toggleAutoDj: () => void;
  setSleepTimerMinutes: (minutes: number | null) => void;
  setExportBitrate: (bitrate: ExportBitrate) => void;
  updateDownloadJob: (id: string, patch: Partial<DownloadJob>) => void;
  removeDownloadJob: (id: string) => void;
  setOfflineTrackIds: (ids: string[]) => void;
  markOfflineTrackRemoved: (trackId: string) => void;

  toggleLikeTrack: (track: MusicTrack) => void;
  dislikeTrack: (track: MusicTrack) => void;
  toggleSaveAlbum: (album: MusicAlbumRef) => void;
  toggleSavePlaylist: (playlist: MusicPlaylist) => void;
  deleteUserPlaylist: (playlistId: string) => void;
  removeTrackFromUserPlaylist: (playlistId: string, trackId: string) => void;
  importTracksIntoLikes: (tracks: MusicTrack[]) => void;
  importTracksIntoPlaylist: (name: string, tracks: MusicTrack[], description?: string) => string;
  mergeTasteProfile: (patch: Partial<TasteProfile>) => void;
  removeFavoriteArtist: (name: string) => void;
  removeFavoriteGenre: (genre: string) => void;
  addSearchHistory: (query: string) => void;
  removeSearchHistory: (query: string) => void;
  clearSearchHistory: () => void;
  toggleJamSession: (roomId?: string, roomCode?: string, hostName?: string) => void;
  startSeedRadio: (track: MusicTrack) => Promise<void>;
  generateAiMoodPlaylist: (prompt: string) => Promise<AiMoodPlaylistResult | null>;

  setMusicNavTab: (tab: MusicNavTab) => void;
  setMusicActiveMood: (mood: HomeMoodFilterId) => void;
  setMusicLang: (lang: string) => void;
  setMusicRadioFilterId: (id: string) => void;
  setMusicSearchFilter: (filter: MusicSearchFilter) => void;
  setMusicSearchQuery: (q: string) => void;
  setMusicSearchResults: (results: MusicSearchResultsPayload | null) => void;
  pushMusicDetail: (view: MusicDetailView) => void;
  replaceTopMusicDetail: (view: MusicDetailView) => void;
  popMusicDetail: () => void;
  clearMusicDetailStack: () => void;
  showMusicToast: (msg: string | null) => void;
  setNowPlayingTab: (tab: 'player' | 'lyrics' | 'queue' | 'studio') => void;
  setDriveModeOpen: (open: boolean) => void;
  setShowNowPlayingModal: (open: boolean) => void;
  setShowQueueDrawer: (open: boolean) => void;
  setShowEqModal: (open: boolean) => void;
  setShowImportModal: (open: boolean) => void;
  setShowDownloadDrawer: (open: boolean) => void;
  setShowCreatePlaylistModal: (open: boolean) => void;
  setPlaylistPickerTrack: (track: MusicTrack | null) => void;

  getPersistedSnapshot: () => MusicPersistedSnapshot;
  hydrateFromCloud: (snapshot: Partial<MusicPersistedSnapshot>) => void;
}

export const useMusicStore = create<MusicStoreState>((set, get) => ({
  currentTrack: null,
  activeRadio: null,
  queue: [],
  queueIndex: -1,
  isPlaying: false,
  isMuted: false,
  volume: 0.85,
  currentTime: 0,
  duration: 0,
  seekRequestSec: null,
  shuffle: false,
  repeatMode: 'off',
  autoplaySimilar: true,
  isResolvingTrack: false,
  resolvedPlayback: null,
  preResolvedByTrackId: {},
  playbackError: null,

  activeProVibe: 'original',
  eqBands10: DEFAULT_EQ_10,
  bassBoostDb: 0,
  reverbMix: 0,
  exciterMix: 0,
  vinylCrackle: 0,
  vocalCancel: false,
  normalizeAudio: true,
  pitchSemitones: 0,
  playbackRate: 1,
  preservesPitch: true,
  trimStartSec: 0,
  spatial8dEnabled: false,
  spatial8dMode: 'orbit_drift',
  spatialTrajectory: 'orbit',
  autoDjEnabled: false,
  sleepTimerEndsAt: null,

  exportBitrate: '320k',
  autoDownloadMp3: false,
  wifiOnlyAutoDownload: true,
  downloadJobs: [],
  offlineTrackIds: [],

  likedTracks: [],
  recentTracks: [],
  userPlaylists: [],
  savedAlbums: [],
  savedPlaylists: [],
  searchHistory: [],
  tasteProfile: DEFAULT_TASTE_PROFILE,
  listeningStats: DEFAULT_LISTENING_STATS,
  jamSession: DEFAULT_JAM_SESSION,
  lastAiMoodMix: null,

  musicNavTab: 'home',
  musicActiveMood: 'all',
  musicLang: 'es',
  musicRadioFilterId: 'all',
  musicSearchFilter: 'all',
  musicSearchQuery: '',
  musicSearchResults: null,
  musicDetailStack: [],
  musicToast: null,
  nowPlayingTab: 'player',
  driveModeOpen: false,
  showNowPlayingModal: false,
  showQueueDrawer: false,
  showEqModal: false,
  showImportModal: false,
  showDownloadDrawer: false,
  showCreatePlaylistModal: false,
  playlistPickerTrack: null,

  playTrack: (track, queueList) =>
    set((state) => {
      const nextQueue =
        queueList && queueList.length > 0
          ? queueList
          : state.queue.some((t) => t.id === track.id)
          ? state.queue
          : [track, ...state.queue];
      const idx = Math.max(0, nextQueue.findIndex((t) => t.id === track.id));
      const recentTracks = [
        track,
        ...state.recentTracks.filter((t) => t.id !== track.id),
      ].slice(0, 60);
      return {
        currentTrack: track,
        activeRadio: null,
        queue: nextQueue,
        queueIndex: idx,
        isPlaying: true,
        currentTime: 0,
        playbackError: null,
        recentTracks,
      };
    }),

  playRadio: (station) =>
    set({
      activeRadio: station,
      currentTrack: null,
      isPlaying: true,
      currentTime: 0,
      duration: 0,
      playbackError: null,
    }),

  togglePlayPause: () => set((state) => ({ isPlaying: !state.isPlaying })),
  setIsPlaying: (isPlaying) => set({ isPlaying }),

  playNext: () => {
    const state = get();
    if (state.queue.length === 0) return;
    const nextIdx = state.shuffle
      ? Math.floor(Math.random() * state.queue.length)
      : (state.queueIndex + 1) % state.queue.length;
    const nextTrack = state.queue[nextIdx];
    if (nextTrack) {
      set({
        currentTrack: nextTrack,
        queueIndex: nextIdx,
        isPlaying: true,
        currentTime: 0,
      });
    }
  },

  playPrev: () => {
    const state = get();
    if (state.queue.length === 0) return;
    const prevIdx = (state.queueIndex - 1 + state.queue.length) % state.queue.length;
    const prevTrack = state.queue[prevIdx];
    if (prevTrack) {
      set({
        currentTrack: prevTrack,
        queueIndex: prevIdx,
        isPlaying: true,
        currentTime: 0,
      });
    }
  },

  advanceAfterTrackEnd: () => {
    const state = get();
    if (state.repeatMode === 'one' && state.currentTrack) {
      set({ seekRequestSec: 0, isPlaying: true });
      return;
    }
    if (state.queueIndex + 1 < state.queue.length || state.repeatMode === 'all') {
      state.playNext();
    } else {
      set({ isPlaying: false });
    }
  },

  addToQueue: (track) =>
    set((state) => ({
      queue: [...state.queue.filter((t) => t.id !== track.id), track],
    })),

  stopAllMusic: () =>
    set({
      isPlaying: false,
      activeRadio: null,
      currentTrack: null,
      resolvedPlayback: null,
      currentTime: 0,
    }),

  setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)) }),
  toggleMute: () => set((state) => ({ isMuted: !state.isMuted })),
  setProgress: (currentTime, duration) => set({ currentTime, duration }),
  requestSeek: (seekRequestSec) => set({ seekRequestSec }),
  clearSeekRequest: () => set({ seekRequestSec: null }),
  toggleShuffle: () => set((state) => ({ shuffle: !state.shuffle })),
  cycleRepeat: () =>
    set((state) => ({
      repeatMode:
        state.repeatMode === 'off' ? 'all' : state.repeatMode === 'all' ? 'one' : 'off',
    })),
  setAutoplaySimilar: (autoplaySimilar) => set({ autoplaySimilar }),
  setResolvingTrack: (isResolvingTrack) => set({ isResolvingTrack }),
  setResolvedPlayback: (resolvedPlayback) => set({ resolvedPlayback }),
  setPreResolvedBatch: (batch) =>
    set((state) => ({
      preResolvedByTrackId: { ...state.preResolvedByTrackId, ...batch },
    })),
  setPlaybackError: (playbackError) => set({ playbackError }),
  switchPlaybackSource: (candidate) =>
    set((state) => ({
      resolvedPlayback: {
        ...(state.resolvedPlayback || { fullLength: candidate.fullLength }),
        sourceType: candidate.sourceType,
        sourceLabel: candidate.sourceLabel,
        streamUrl: candidate.streamUrl,
        proxiedUrl: candidate.proxiedUrl,
        bitrateKbps: candidate.bitrateKbps,
        provider: candidate.provider,
        fullLength: candidate.fullLength,
      },
    })),

  setSpatial8dEnabled: (spatial8dEnabled) => set({ spatial8dEnabled }),
  setSpatial8dMode: (spatial8dMode) => set({ spatial8dMode }),
  setVocalCancel: (vocalCancel) => set({ vocalCancel }),
  toggleAutoDj: () => set((state) => ({ autoDjEnabled: !state.autoDjEnabled })),
  setSleepTimerMinutes: (minutes) =>
    set({ sleepTimerEndsAt: minutes && minutes > 0 ? Date.now() + minutes * 60_000 : null }),
  setExportBitrate: (exportBitrate) => set({ exportBitrate }),
  updateDownloadJob: (id, patch) =>
    set((state) => ({
      downloadJobs: state.downloadJobs.map((j) => (j.id === id ? { ...j, ...patch } : j)),
    })),
  removeDownloadJob: (id) =>
    set((state) => ({ downloadJobs: state.downloadJobs.filter((j) => j.id !== id) })),
  setOfflineTrackIds: (offlineTrackIds) => set({ offlineTrackIds }),
  markOfflineTrackRemoved: (trackId) =>
    set((state) => ({
      offlineTrackIds: state.offlineTrackIds.filter((id) => id !== trackId),
    })),

  toggleLikeTrack: (track) => {
    set((state) => {
      const exists = state.likedTracks.some((t) => t.id === track.id);
      const likedTracks = exists
        ? state.likedTracks.filter((t) => t.id !== track.id)
        : [track, ...state.likedTracks];
      return { likedTracks };
    });
    notifyCloudSync(get());
  },

  dislikeTrack: (track) =>
    set((state) => ({
      likedTracks: state.likedTracks.filter((t) => t.id !== track.id),
      queue: state.queue.filter((t) => t.id !== track.id),
    })),

  toggleSaveAlbum: (album) => {
    set((state) => {
      const exists = state.savedAlbums.some((a) => a.id === album.id);
      return {
        savedAlbums: exists
          ? state.savedAlbums.filter((a) => a.id !== album.id)
          : [album, ...state.savedAlbums],
      };
    });
    notifyCloudSync(get());
  },

  toggleSavePlaylist: (playlist) => {
    set((state) => {
      const exists = state.savedPlaylists.some((p) => p.id === playlist.id);
      return {
        savedPlaylists: exists
          ? state.savedPlaylists.filter((p) => p.id !== playlist.id)
          : [playlist, ...state.savedPlaylists],
      };
    });
    notifyCloudSync(get());
  },

  deleteUserPlaylist: (playlistId) => {
    set((state) => ({
      userPlaylists: state.userPlaylists.filter((p) => p.id !== playlistId),
    }));
    notifyCloudSync(get());
  },

  removeTrackFromUserPlaylist: (playlistId, trackId) => {
    set((state) => ({
      userPlaylists: state.userPlaylists.map((p) =>
        p.id === playlistId
          ? { ...p, tracks: p.tracks.filter((t) => t.id !== trackId), updatedAt: Date.now() }
          : p
      ),
    }));
    notifyCloudSync(get());
  },

  importTracksIntoLikes: (tracks) => {
    set((state) => {
      const seen = new Set(state.likedTracks.map((t) => t.id));
      const added = tracks.filter((t) => !seen.has(t.id));
      return { likedTracks: [...added, ...state.likedTracks] };
    });
    notifyCloudSync(get());
  },

  importTracksIntoPlaylist: (name, tracks, description = '') => {
    const id = `upl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const entry: UserMusicPlaylist = {
      id,
      name: name.trim() || 'Mi Playlist',
      description,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      tracks,
    };
    set((state) => ({ userPlaylists: [entry, ...state.userPlaylists] }));
    notifyCloudSync(get());
    return id;
  },

  mergeTasteProfile: (patch) => {
    set((state) => ({
      tasteProfile: {
        favoriteArtists: Array.from(
          new Set([...state.tasteProfile.favoriteArtists, ...(patch.favoriteArtists || [])])
        ).slice(0, 60),
        favoriteGenres: Array.from(
          new Set([...state.tasteProfile.favoriteGenres, ...(patch.favoriteGenres || [])])
        ).slice(0, 40),
        importedSources: [
          ...(patch.importedSources || []),
          ...state.tasteProfile.importedSources,
        ].slice(0, 20),
      },
    }));
    notifyCloudSync(get());
  },

  removeFavoriteArtist: (name) =>
    set((state) => ({
      tasteProfile: {
        ...state.tasteProfile,
        favoriteArtists: state.tasteProfile.favoriteArtists.filter((a) => a !== name),
      },
    })),

  removeFavoriteGenre: (genre) =>
    set((state) => ({
      tasteProfile: {
        ...state.tasteProfile,
        favoriteGenres: state.tasteProfile.favoriteGenres.filter((g) => g !== genre),
      },
    })),

  addSearchHistory: (query) =>
    set((state) => {
      const clean = query.trim();
      if (!clean) return state;
      return {
        searchHistory: [clean, ...state.searchHistory.filter((q) => q !== clean)].slice(0, 20),
      };
    }),

  removeSearchHistory: (query) =>
    set((state) => ({
      searchHistory: state.searchHistory.filter((q) => q !== query),
    })),

  clearSearchHistory: () => set({ searchHistory: [] }),

  toggleJamSession: (roomId, roomCode, hostName) =>
    set((state) => ({
      jamSession: state.jamSession.active
        ? { active: false, listeners: 1 }
        : { active: true, roomId, roomCode, hostName, listeners: 1 },
    })),

  startSeedRadio: async (track) => {
    try {
      const res = await fetch(
        `/api/music/seed-radio?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(
          track.artist.name
        )}`
      );
      if (res.ok) {
        const data = (await res.json()) as { tracks?: MusicTrack[] };
        if (Array.isArray(data.tracks) && data.tracks.length > 0) {
          get().playTrack(track, [track, ...data.tracks.filter((t) => t.id !== track.id)]);
          return;
        }
      }
    } catch {
      // fallback to playing seed track
    }
    get().playTrack(track);
  },

  generateAiMoodPlaylist: async (prompt) => {
    try {
      const res = await fetch('/api/music/mood-playlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as AiMoodPlaylistResult;
      if (data && Array.isArray(data.tracks)) {
        set({ lastAiMoodMix: data });
        return data;
      }
      return null;
    } catch {
      return null;
    }
  },

  setMusicNavTab: (musicNavTab) => set({ musicNavTab }),
  setMusicActiveMood: (musicActiveMood) => set({ musicActiveMood }),
  setMusicLang: (musicLang) => set({ musicLang }),
  setMusicRadioFilterId: (musicRadioFilterId) => set({ musicRadioFilterId }),
  setMusicSearchFilter: (musicSearchFilter) => set({ musicSearchFilter }),
  setMusicSearchQuery: (musicSearchQuery) => set({ musicSearchQuery }),
  setMusicSearchResults: (musicSearchResults) => set({ musicSearchResults }),
  pushMusicDetail: (view) =>
    set((state) => ({ musicDetailStack: [...state.musicDetailStack, view] })),
  replaceTopMusicDetail: (view) =>
    set((state) => ({
      musicDetailStack:
        state.musicDetailStack.length > 0
          ? [...state.musicDetailStack.slice(0, -1), view]
          : [view],
    })),
  popMusicDetail: () =>
    set((state) => ({ musicDetailStack: state.musicDetailStack.slice(0, -1) })),
  clearMusicDetailStack: () => set({ musicDetailStack: [] }),
  showMusicToast: (musicToast) => set({ musicToast }),
  setNowPlayingTab: (nowPlayingTab) => set({ nowPlayingTab }),
  setDriveModeOpen: (driveModeOpen) => set({ driveModeOpen }),
  setShowNowPlayingModal: (showNowPlayingModal) => set({ showNowPlayingModal }),
  setShowQueueDrawer: (showQueueDrawer) => set({ showQueueDrawer }),
  setShowEqModal: (showEqModal) => set({ showEqModal }),
  setShowImportModal: (showImportModal) => set({ showImportModal }),
  setShowDownloadDrawer: (showDownloadDrawer) => set({ showDownloadDrawer }),
  setShowCreatePlaylistModal: (showCreatePlaylistModal) => set({ showCreatePlaylistModal }),
  setPlaylistPickerTrack: (playlistPickerTrack) => set({ playlistPickerTrack }),

  getPersistedSnapshot: () => {
    const s = get();
    return {
      likedTracks: s.likedTracks,
      recentTracks: s.recentTracks,
      userPlaylists: s.userPlaylists,
      savedAlbums: s.savedAlbums,
      savedPlaylists: s.savedPlaylists,
      searchHistory: s.searchHistory,
      tasteProfile: s.tasteProfile,
      listeningStats: s.listeningStats,
      updatedAt: Date.now(),
    };
  },

  hydrateFromCloud: (snapshot) =>
    set((state) => ({
      likedTracks: Array.isArray(snapshot.likedTracks) ? snapshot.likedTracks : state.likedTracks,
      recentTracks: Array.isArray(snapshot.recentTracks)
        ? snapshot.recentTracks
        : state.recentTracks,
      userPlaylists: Array.isArray(snapshot.userPlaylists)
        ? snapshot.userPlaylists
        : state.userPlaylists,
      savedAlbums: Array.isArray(snapshot.savedAlbums) ? snapshot.savedAlbums : state.savedAlbums,
      savedPlaylists: Array.isArray(snapshot.savedPlaylists)
        ? snapshot.savedPlaylists
        : state.savedPlaylists,
      searchHistory: Array.isArray(snapshot.searchHistory)
        ? snapshot.searchHistory
        : state.searchHistory,
      tasteProfile: snapshot.tasteProfile ?? state.tasteProfile,
      listeningStats: snapshot.listeningStats ?? state.listeningStats,
    })),
}));

// Keep ImportedTrackInput referenced for type parity
export type { ImportedTrackInput };
