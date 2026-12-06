import { create } from 'zustand';
import type {
  MusicAlbumRef,
  MusicArtistRef,
  MusicDetailStackItem,
  MusicListeningStats,
  MusicNavTab,
  MusicPersistedSnapshot,
  MusicRadioStation,
  MusicSearchFilter,
  MusicTasteProfile,
  MusicTrack,
  MusicUserPlaylist,
} from '../types/music';
import { dedupeMusicTracks } from '../utils/musicDedupe';

const MUSIC_STORAGE_KEY = 'riffan_music_library_v1';

let cloudSyncHook: ((snap: MusicPersistedSnapshot) => void) | null = null;
let sharedAudioEl: HTMLAudioElement | null = null;

export function registerMusicCloudSyncHook(
  hook: ((snap: MusicPersistedSnapshot) => void) | null
): void {
  cloudSyncHook = hook;
}

function getAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio();
    sharedAudioEl.preload = 'metadata';
  }
  return sharedAudioEl;
}

function loadLocalSnapshot(): Partial<MusicPersistedSnapshot> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(MUSIC_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<MusicPersistedSnapshot>) : {};
  } catch {
    return {};
  }
}

function persistLocalSnapshot(snap: MusicPersistedSnapshot): void {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(MUSIC_STORAGE_KEY, JSON.stringify(snap));
    } catch {
      // Ignore quota errors
    }
  }
  cloudSyncHook?.(snap);
}

export interface MusicSearchResultsState {
  tracks: MusicTrack[];
  albums: MusicAlbumRef[];
  artists: MusicArtistRef[];
  playlists: MusicUserPlaylist[];
  radios: MusicRadioStation[];
}

interface MusicStoreState {
  currentTrack: MusicTrack | null;
  queue: MusicTrack[];
  activeRadio: MusicRadioStation | null;
  isPlaying: boolean;
  musicLang: string;
  likedTracks: MusicTrack[];
  userPlaylists: MusicUserPlaylist[];
  autoplaySimilar: boolean;
  showImportModal: boolean;
  showNowPlayingModal: boolean;
  musicNavTab: MusicNavTab;
  musicSearchQuery: string;
  musicSearchFilter: MusicSearchFilter;
  musicSearchResults: MusicSearchResultsState;
  musicDetailStack: MusicDetailStackItem[];
  tasteProfile: MusicTasteProfile;
  listeningStats: MusicListeningStats;

  playTrack: (track: MusicTrack, queue?: MusicTrack[]) => void;
  playRadio: (station: MusicRadioStation) => void;
  togglePlayPause: () => void;
  setIsPlaying: (playing: boolean) => void;
  playNextTrack: () => void;
  playPrevTrack: () => void;
  toggleLikeTrack: (track: MusicTrack) => void;
  setMusicLang: (lang: string) => void;
  setAutoplaySimilar: (enabled: boolean) => void;
  setShowImportModal: (open: boolean) => void;
  setShowNowPlayingModal: (open: boolean) => void;
  setMusicNavTab: (tab: MusicNavTab) => void;
  setMusicSearchQuery: (query: string) => void;
  setMusicSearchFilter: (filter: MusicSearchFilter) => void;
  setMusicSearchResults: (results: Partial<MusicSearchResultsState>) => void;
  clearMusicDetailStack: () => void;
  pushMusicDetail: (item: MusicDetailStackItem) => void;
  popMusicDetail: () => void;
  importTasteProfile: (artists: string[], genres: string[]) => void;
  hydrateFromCloud: (payload: Partial<MusicPersistedSnapshot>) => void;
  getPersistedSnapshot: () => MusicPersistedSnapshot;
}

const initialLocal = loadLocalSnapshot();

function buildSnapshot(state: MusicStoreState): MusicPersistedSnapshot {
  return {
    likedTracks: state.likedTracks,
    userPlaylists: state.userPlaylists,
    tasteProfile: state.tasteProfile,
    listeningStats: state.listeningStats,
    autoplaySimilar: state.autoplaySimilar,
    updatedAt: Date.now(),
  };
}

export const useMusicStore = create<MusicStoreState>((set, get) => {
  const audio = getAudioElement();
  if (audio) {
    audio.onended = () => {
      const st = get();
      if (st.queue.length > 1 && st.currentTrack) {
        st.playNextTrack();
      } else {
        set({ isPlaying: false });
      }
    };
    audio.onerror = () => {
      set({ isPlaying: false });
    };
  }

  return {
    currentTrack: null,
    queue: [],
    activeRadio: null,
    isPlaying: false,
    musicLang: 'es',
    likedTracks: Array.isArray(initialLocal.likedTracks) ? initialLocal.likedTracks : [],
    userPlaylists: Array.isArray(initialLocal.userPlaylists) ? initialLocal.userPlaylists : [],
    autoplaySimilar: initialLocal.autoplaySimilar !== false,
    showImportModal: false,
    showNowPlayingModal: false,
    musicNavTab: 'home',
    musicSearchQuery: '',
    musicSearchFilter: 'all',
    musicSearchResults: {
      tracks: [],
      albums: [],
      artists: [],
      playlists: [],
      radios: [],
    },
    musicDetailStack: [],
    tasteProfile: {
      favoriteArtists: Array.isArray(initialLocal.tasteProfile?.favoriteArtists)
        ? initialLocal.tasteProfile.favoriteArtists
        : [],
      favoriteGenres: Array.isArray(initialLocal.tasteProfile?.favoriteGenres)
        ? initialLocal.tasteProfile.favoriteGenres
        : [],
    },
    listeningStats: {
      totalPlays: Number(initialLocal.listeningStats?.totalPlays) || 0,
      totalMinutes: Number(initialLocal.listeningStats?.totalMinutes) || 0,
    },

    playTrack: (track, queue) => {
      const el = getAudioElement();
      const src = track.streamUrl || track.previewUrl || '';
      if (el && src) {
        if (el.src !== src) el.src = src;
        void el.play().catch(() => undefined);
      }
      set((state) => {
        const nextStats = {
          ...state.listeningStats,
          totalPlays: state.listeningStats.totalPlays + 1,
        };
        const nextState = {
          ...state,
          currentTrack: track,
          activeRadio: null,
          queue: queue && queue.length > 0 ? queue : [track],
          isPlaying: Boolean(src),
          listeningStats: nextStats,
        };
        persistLocalSnapshot(buildSnapshot(nextState));
        return nextState;
      });
    },

    playRadio: (station) => {
      const el = getAudioElement();
      if (el && station.streamUrl) {
        if (el.src !== station.streamUrl) el.src = station.streamUrl;
        void el.play().catch(() => undefined);
      }
      set({
        activeRadio: station,
        currentTrack: null,
        isPlaying: Boolean(station.streamUrl),
      });
    },

    togglePlayPause: () => {
      const st = get();
      const el = getAudioElement();
      const nextPlaying = !st.isPlaying;
      if (el) {
        if (nextPlaying) {
          void el.play().catch(() => undefined);
        } else {
          el.pause();
        }
      }
      set({ isPlaying: nextPlaying });
    },

    setIsPlaying: (playing) => {
      const el = getAudioElement();
      if (el) {
        if (playing) {
          void el.play().catch(() => undefined);
        } else {
          el.pause();
        }
      }
      set({ isPlaying: playing });
    },

    playNextTrack: () => {
      const st = get();
      if (!st.queue.length) return;
      const idx = st.currentTrack
        ? st.queue.findIndex((t) => t.id === st.currentTrack?.id)
        : -1;
      const nextTrack = st.queue[(idx + 1) % st.queue.length];
      if (nextTrack) st.playTrack(nextTrack, st.queue);
    },

    playPrevTrack: () => {
      const st = get();
      if (!st.queue.length) return;
      const idx = st.currentTrack
        ? st.queue.findIndex((t) => t.id === st.currentTrack?.id)
        : 0;
      const prevIdx = (idx - 1 + st.queue.length) % st.queue.length;
      const prevTrack = st.queue[prevIdx];
      if (prevTrack) st.playTrack(prevTrack, st.queue);
    },

    toggleLikeTrack: (track) => {
      set((state) => {
        const exists = state.likedTracks.some((t) => t.id === track.id);
        const likedTracks = exists
          ? state.likedTracks.filter((t) => t.id !== track.id)
          : dedupeMusicTracks([track, ...state.likedTracks]);
        const nextState = { ...state, likedTracks };
        persistLocalSnapshot(buildSnapshot(nextState));
        return nextState;
      });
    },

    setMusicLang: (musicLang) => set({ musicLang }),

    setAutoplaySimilar: (autoplaySimilar) => {
      set((state) => {
        const nextState = { ...state, autoplaySimilar };
        persistLocalSnapshot(buildSnapshot(nextState));
        return nextState;
      });
    },

    setShowImportModal: (showImportModal) => set({ showImportModal }),
    setShowNowPlayingModal: (showNowPlayingModal) => set({ showNowPlayingModal }),
    setMusicNavTab: (musicNavTab) => set({ musicNavTab }),
    setMusicSearchQuery: (musicSearchQuery) => set({ musicSearchQuery }),
    setMusicSearchFilter: (musicSearchFilter) => set({ musicSearchFilter }),

    setMusicSearchResults: (results) =>
      set((state) => ({
        musicSearchResults: {
          tracks: results.tracks ?? state.musicSearchResults.tracks,
          albums: results.albums ?? state.musicSearchResults.albums,
          artists: results.artists ?? state.musicSearchResults.artists,
          playlists: results.playlists ?? state.musicSearchResults.playlists,
          radios: results.radios ?? state.musicSearchResults.radios,
        },
      })),

    clearMusicDetailStack: () => set({ musicDetailStack: [] }),
    pushMusicDetail: (item) =>
      set((state) => ({ musicDetailStack: [...state.musicDetailStack, item] })),
    popMusicDetail: () =>
      set((state) => ({ musicDetailStack: state.musicDetailStack.slice(0, -1) })),

    importTasteProfile: (artists, genres) =>
      set((state) => {
        const favoriteArtists = Array.from(
          new Set([...state.tasteProfile.favoriteArtists, ...artists].filter(Boolean))
        ).slice(0, 80);
        const favoriteGenres = Array.from(
          new Set([...state.tasteProfile.favoriteGenres, ...genres].filter(Boolean))
        ).slice(0, 40);
        const nextState = {
          ...state,
          tasteProfile: { favoriteArtists, favoriteGenres },
        };
        persistLocalSnapshot(buildSnapshot(nextState));
        return nextState;
      }),

    hydrateFromCloud: (payload) =>
      set((state) => {
        const mergedLikes = dedupeMusicTracks([
          ...(Array.isArray(payload.likedTracks) ? payload.likedTracks : []),
          ...state.likedTracks,
        ]).slice(0, 300);
        const favoriteArtists = Array.from(
          new Set([
            ...(payload.tasteProfile?.favoriteArtists || []),
            ...state.tasteProfile.favoriteArtists,
          ])
        ).slice(0, 80);
        const favoriteGenres = Array.from(
          new Set([
            ...(payload.tasteProfile?.favoriteGenres || []),
            ...state.tasteProfile.favoriteGenres,
          ])
        ).slice(0, 40);

        return {
          likedTracks: mergedLikes,
          userPlaylists:
            Array.isArray(payload.userPlaylists) && payload.userPlaylists.length > 0
              ? payload.userPlaylists
              : state.userPlaylists,
          tasteProfile: { favoriteArtists, favoriteGenres },
          listeningStats: {
            totalPlays: Math.max(
              state.listeningStats.totalPlays,
              Number(payload.listeningStats?.totalPlays) || 0
            ),
            totalMinutes: Math.max(
              state.listeningStats.totalMinutes || 0,
              Number(payload.listeningStats?.totalMinutes) || 0
            ),
          },
          autoplaySimilar:
            payload.autoplaySimilar !== undefined
              ? payload.autoplaySimilar
              : state.autoplaySimilar,
        };
      }),

    getPersistedSnapshot: () => buildSnapshot(get()),
  };
});
