import { create } from 'zustand';
import type {
  CatalogMovie,
  CatalaCatalogItem,
  ScheduledRoomItem,
  SpanishTdtChannel,
  SubtitleStyleSettings,
} from '../types';
import type {
  EnhancerCategory,
  EnhancerCategoryConfig,
} from '../utils/videoImageEnhancer';

export type SessionMode = 'solo' | 'party';

export type PrimaryWorldId =
  | 'cine'
  | 'futbol'
  | 'tv'
  | 'juegos'
  | 'belix'
  | 'hktw'
  | 'china'
  | 'atresplayer'
  | 'movistardazn'
  | 'champions'
  | 'music'
  | 'server'
  | 'mas'
  | 'drive'
  | 'cinestudio'
  | 'elecciones29n'
  | 'especial';

export type WorldId = 'entry' | 'youtube' | 'sala' | 'clipbox' | 'rbtv' | PrimaryWorldId;

export type CineSubTab =
  | 'all'
  | 'movies'
  | 'series'
  | 'anime'
  | 'catala'
  | 'providers'
  | 'trending'
  | 'watchlist'
  | 'clipbox'
  | 'belix';

export type EleccionesSubTab =
  | 'directo'
  | 'sondeos'
  | 'canales'
  | 'programas'
  | 'resultados'
  | 'historico'
  | 'partidos';

export type ServerPortalTab =
  | 'overview'
  | 'live'
  | 'movies'
  | 'series'
  | 'sports'
  | 'china_sport'
  | 'search';

export interface PlaybackReturnContext {
  world: WorldId;
  movie?: CatalogMovie | null;
  series?: CatalogMovie | null;
  catalaItem?: CatalaCatalogItem | null;
  providerSeries?: { providerId: string; seriesId: string; title: string; poster?: string } | null;
  scrollTop?: number;
}

export interface WorldScrollPosition {
  mainTop: number;
  catalogTop: number;
}

export interface ProviderSeriesModalRequest {
  providerId: string;
  seriesId: string;
  title: string;
  poster?: string;
  backdrop?: string;
  year?: string;
  overview?: string;
}

const DEFAULT_SUBTITLE_STYLE: SubtitleStyleSettings = {
  fontScale: 1,
  fontColor: '#ffffff',
  bgOpacity: 0.65,
  textOpacity: 1,
  edgeShadow: 'shadow',
  fontFamily: 'sans',
};

const DEFAULT_ENHANCER_BY_CATEGORY: Record<EnhancerCategory, EnhancerCategoryConfig> = {
  sports: { enabled: false, profile: 'stadium', intensity: 'balanced' },
  cinema: { enabled: false, profile: 'cinema_hdr', intensity: 'balanced' },
  live_tv: { enabled: false, profile: 'sharp_hd', intensity: 'balanced' },
  anime: { enabled: false, profile: 'anime_clean', intensity: 'balanced' },
};

export interface AppStoreState {
  activeNavSection: string;
  activeWorld: WorldId;
  worldHistoryStack: WorldId[];
  worldScrollPositions: Partial<Record<WorldId, WorldScrollPosition>>;
  lastUsedWorld: WorldId;
  hasEnteredApp: boolean;
  sessionMode: SessionMode;

  requestedMovieModal: CatalogMovie | null;
  requestedSeriesModal: CatalogMovie | null;
  requestedCatalaModal: CatalaCatalogItem | null;
  requestedProviderSeriesModal: ProviderSeriesModalRequest | null;
  requestedEpgChannel: SpanishTdtChannel | null;
  requestedMatchSlug: string | null;
  requestedSharedGoalId: string | null;
  playbackReturnContext: PlaybackReturnContext | null;
  pendingScrollRestore: WorldScrollPosition | null;
  pendingDeepLinkStartSec: number | null;

  showDesignSystem: boolean;
  showLegalModal: boolean;
  showNotificationCenter: boolean;
  showCommandSearch: boolean;
  showSurpriseModal: boolean;
  isFloatingRoomOpen: boolean;
  floatingBubbleSuppressCount: number;
  isPlayerFullscreenStage: boolean;
  playerFullscreenExitFn: (() => void) | null;
  shareToast: string | null;
  authNotice: string | null;

  homeSearchQuery: string;
  homeSearchCategory: string;
  homeSearchOverlayDismissed: boolean;
  worldSearchQueries: Record<string, string>;

  activeServerId: string;
  serverTab: ServerPortalTab;
  cineTab: CineSubTab;
  cineProvider: string;
  cineMovieGenre: string;
  cineMovieSort: string;
  cineSeriesGenre: string;
  cineSeriesSort: string;
  cineSeriesLangMode: string;
  cineCastellano: boolean;
  cineAudioOverride: string;
  cineSpecialPortal: string;
  clipboxTab: string;
  belixTab: string;
  rbtvTab: string;
  eleccionesTab: EleccionesSubTab;
  atresplayerCategory: string;
  movistarDaznCategory: string;
  movistarDaznOperator: string;
  adrarCountryFilter: string;

  futbolTab: string;
  futbolStatusTab: string;
  futbolDayOffset: number;
  futbolFavOnly: boolean;
  futbolLangFilter: string;
  futbolLeagueFilter: string;
  futbolSearchQuery: string;
  footballLiveBrand: string;
  pinnedMatchIds: string[];

  tdtCategory: string;
  tvEpgFilter: string;
  tvFavOnly: boolean;
  tvRegion: string;

  audioDelaySec: number;
  syncOffsetMs: number;
  liveDvrEnabled: boolean;
  ultraLowLatencyEnabled: boolean;
  videoFilterPreset: string;
  vocalPreset: string;
  subtitleStyle: SubtitleStyleSettings;
  imageEnhancerByCategory: Record<EnhancerCategory, EnhancerCategoryConfig>;
  enhancerActiveEngine: 'webgl2' | 'svg' | 'css' | 'off';
  enhancerSplitView: boolean;
  enhancerSplitPercent: number;

  ambientScreensaverEnabled: boolean;
  kidsModeEnabled: boolean;
  kidsPin: string;
  deferredAppUpdateVersion: string | null;
  swUpdate: { available: boolean; waiting?: ServiceWorker | null } | null;
  scheduledRooms: ScheduledRoomItem[];
  typingUsers: Record<string, { name: string; ts: number }>;

  setActiveNavSection: (section: string) => void;
  setActiveWorld: (world: WorldId) => void;
  pushWorldHistory: (world: WorldId) => void;
  popWorldHistory: () => WorldId | undefined;
  clearWorldHistory: () => void;
  saveWorldScrollPosition: (world: WorldId, pos: WorldScrollPosition) => void;
  setHasEnteredApp: (entered: boolean) => void;
  setSessionMode: (mode: SessionMode) => void;

  setRequestedMovieModal: (movie: CatalogMovie | null) => void;
  setRequestedSeriesModal: (series: CatalogMovie | null) => void;
  setRequestedCatalaModal: (item: CatalaCatalogItem | null) => void;
  setRequestedProviderSeriesModal: (req: ProviderSeriesModalRequest | null) => void;
  setRequestedEpgChannel: (ch: SpanishTdtChannel | null) => void;
  setRequestedMatchSlug: (slug: string | null) => void;
  setRequestedSharedGoalId: (id: string | null) => void;
  setPlaybackReturnContext: (ctx: PlaybackReturnContext | null) => void;
  setPendingScrollRestore: (pos: WorldScrollPosition | null) => void;
  setPendingDeepLinkStartSec: (sec: number | null) => void;

  setShowDesignSystem: (open: boolean) => void;
  setShowLegalModal: (open: boolean) => void;
  setShowNotificationCenter: (open: boolean) => void;
  setShowCommandSearch: (open: boolean) => void;
  setShowSurpriseModal: (open: boolean) => void;
  setIsFloatingRoomOpen: (open: boolean) => void;
  setPlayerFullscreenStage: (active: boolean, exitFn?: (() => void) | null) => void;
  setAuthNotice: (msg: string | null) => void;

  setHomeSearchQuery: (q: string) => void;
  setHomeSearchCategory: (cat: string) => void;
  setHomeSearchOverlayDismissed: (dismissed: boolean) => void;
  setWorldSearchQuery: (world: WorldId, query: string) => void;

  setActiveServerId: (id: string) => void;
  setServerTab: (tab: ServerPortalTab) => void;
  setCineTab: (tab: CineSubTab) => void;
  setCineProvider: (provider: string) => void;
  setCineMovieGenre: (genre: string) => void;
  setCineMovieSort: (sort: string) => void;
  setCineSeriesGenre: (genre: string) => void;
  setCineSeriesSort: (sort: string) => void;
  setCineSeriesLangMode: (mode: string) => void;
  setCineCastellano: (enabled: boolean) => void;
  setCineAudioOverride: (override: string) => void;
  setCineSpecialPortal: (portal: string) => void;
  setClipboxTab: (tab: string) => void;
  setBelixTab: (tab: string) => void;
  setRbtvTab: (tab: string) => void;
  setEleccionesTab: (tab: EleccionesSubTab) => void;
  setAtresplayerCategory: (cat: string) => void;
  setMovistarDaznCategory: (cat: string) => void;
  setMovistarDaznOperator: (op: string) => void;
  setAdrarCountryFilter: (country: string) => void;

  setFutbolTab: (tab: string) => void;
  setFutbolStatusTab: (tab: string) => void;
  setFutbolDayOffset: (offset: number) => void;
  setFutbolFavOnly: (favOnly: boolean) => void;
  setFutbolLangFilter: (lang: string) => void;
  setFutbolLeagueFilter: (league: string) => void;
  setFutbolSearchQuery: (q: string) => void;
  setFootballLiveBrand: (brand: string) => void;
  togglePinMatch: (matchId: string) => void;

  setTdtCategory: (cat: string) => void;
  setTvEpgFilter: (filter: string) => void;
  setTvFavOnly: (favOnly: boolean) => void;
  setTvRegion: (region: string) => void;

  setAudioDelaySec: (sec: number) => void;
  setSyncOffsetMs: (ms: number) => void;
  setLiveDvrEnabled: (enabled: boolean) => void;
  setUltraLowLatencyEnabled: (enabled: boolean) => void;
  setVideoFilterPreset: (preset: string) => void;
  setVocalPreset: (preset: string) => void;
  setSubtitleStyle: (patch: Partial<SubtitleStyleSettings>) => void;
  setCategoryImageEnhancer: (
    category: EnhancerCategory,
    patch: Partial<EnhancerCategoryConfig>
  ) => void;
  toggleCategoryImageEnhancer: (category: EnhancerCategory) => void;
  resetCategoryImageEnhancer: (category: EnhancerCategory) => void;
  setEnhancerActiveEngine: (engine: 'webgl2' | 'svg' | 'css' | 'off') => void;
  setEnhancerSplitView: (enabled: boolean) => void;
  setEnhancerSplitPercent: (pct: number) => void;

  setKidsModeEnabled: (enabled: boolean) => void;
  setKidsPin: (pin: string) => void;
  setDeferredAppUpdateVersion: (ver: string | null) => void;
  applySwUpdateNow: () => void;
  addScheduledRoom: (item: ScheduledRoomItem) => void;
  removeScheduledRoom: (id: string) => void;
  setTypingUser: (userId: string, name: string, isTyping: boolean) => void;
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  activeNavSection: 'inicio',
  activeWorld: 'entry',
  worldHistoryStack: [],
  worldScrollPositions: {},
  lastUsedWorld: 'cine',
  hasEnteredApp: false,
  sessionMode: 'solo',

  requestedMovieModal: null,
  requestedSeriesModal: null,
  requestedCatalaModal: null,
  requestedProviderSeriesModal: null,
  requestedEpgChannel: null,
  requestedMatchSlug: null,
  requestedSharedGoalId: null,
  playbackReturnContext: null,
  pendingScrollRestore: null,
  pendingDeepLinkStartSec: null,

  showDesignSystem: false,
  showLegalModal: false,
  showNotificationCenter: false,
  showCommandSearch: false,
  showSurpriseModal: false,
  isFloatingRoomOpen: false,
  floatingBubbleSuppressCount: 0,
  isPlayerFullscreenStage: false,
  playerFullscreenExitFn: null,
  shareToast: null,
  authNotice: null,

  homeSearchQuery: '',
  homeSearchCategory: 'all',
  homeSearchOverlayDismissed: false,
  worldSearchQueries: {},

  activeServerId: 'all',
  serverTab: 'overview',
  cineTab: 'all',
  cineProvider: 'all',
  cineMovieGenre: 'all',
  cineMovieSort: 'popular',
  cineSeriesGenre: 'all',
  cineSeriesSort: 'popular',
  cineSeriesLangMode: 'all',
  cineCastellano: false,
  cineAudioOverride: 'auto',
  cineSpecialPortal: 'none',
  clipboxTab: 'movies',
  belixTab: 'all',
  rbtvTab: 'live',
  eleccionesTab: 'directo',
  atresplayerCategory: 'all',
  movistarDaznCategory: 'all',
  movistarDaznOperator: 'all',
  adrarCountryFilter: 'all',

  futbolTab: 'agenda',
  futbolStatusTab: 'all',
  futbolDayOffset: 0,
  futbolFavOnly: false,
  futbolLangFilter: 'all',
  futbolLeagueFilter: 'all',
  futbolSearchQuery: '',
  footballLiveBrand: 'all',
  pinnedMatchIds: [],

  tdtCategory: 'all',
  tvEpgFilter: 'all',
  tvFavOnly: false,
  tvRegion: 'es',

  audioDelaySec: 0,
  syncOffsetMs: 0,
  liveDvrEnabled: true,
  ultraLowLatencyEnabled: false,
  videoFilterPreset: 'none',
  vocalPreset: 'balanced',
  subtitleStyle: DEFAULT_SUBTITLE_STYLE,
  imageEnhancerByCategory: DEFAULT_ENHANCER_BY_CATEGORY,
  enhancerActiveEngine: 'off',
  enhancerSplitView: false,
  enhancerSplitPercent: 50,

  ambientScreensaverEnabled: true,
  kidsModeEnabled: false,
  kidsPin: '0000',
  deferredAppUpdateVersion: null,
  swUpdate: null,
  scheduledRooms: [],
  typingUsers: {},

  setActiveNavSection: (activeNavSection) => set({ activeNavSection }),
  setActiveWorld: (activeWorld) =>
    set((state) => ({
      activeWorld,
      lastUsedWorld: activeWorld !== 'entry' ? activeWorld : state.lastUsedWorld,
    })),
  pushWorldHistory: (world) =>
    set((state) => {
      const top = state.worldHistoryStack[state.worldHistoryStack.length - 1];
      if (top === world) return state;
      return { worldHistoryStack: [...state.worldHistoryStack.slice(-19), world] };
    }),
  popWorldHistory: () => {
    const stack = get().worldHistoryStack;
    if (stack.length === 0) return undefined;
    const prev = stack[stack.length - 1];
    set({ worldHistoryStack: stack.slice(0, -1) });
    return prev;
  },
  clearWorldHistory: () => set({ worldHistoryStack: [] }),
  saveWorldScrollPosition: (world, pos) =>
    set((state) => ({
      worldScrollPositions: { ...state.worldScrollPositions, [world]: pos },
    })),
  setHasEnteredApp: (hasEnteredApp) => set({ hasEnteredApp }),
  setSessionMode: (sessionMode) => set({ sessionMode }),

  setRequestedMovieModal: (requestedMovieModal) => set({ requestedMovieModal }),
  setRequestedSeriesModal: (requestedSeriesModal) => set({ requestedSeriesModal }),
  setRequestedCatalaModal: (requestedCatalaModal) => set({ requestedCatalaModal }),
  setRequestedProviderSeriesModal: (requestedProviderSeriesModal) =>
    set({ requestedProviderSeriesModal }),
  setRequestedEpgChannel: (requestedEpgChannel) => set({ requestedEpgChannel }),
  setRequestedMatchSlug: (requestedMatchSlug) => set({ requestedMatchSlug }),
  setRequestedSharedGoalId: (requestedSharedGoalId) => set({ requestedSharedGoalId }),
  setPlaybackReturnContext: (playbackReturnContext) => set({ playbackReturnContext }),
  setPendingScrollRestore: (pendingScrollRestore) => set({ pendingScrollRestore }),
  setPendingDeepLinkStartSec: (pendingDeepLinkStartSec) => set({ pendingDeepLinkStartSec }),

  setShowDesignSystem: (showDesignSystem) => set({ showDesignSystem }),
  setShowLegalModal: (showLegalModal) => set({ showLegalModal }),
  setShowNotificationCenter: (showNotificationCenter) => set({ showNotificationCenter }),
  setShowCommandSearch: (showCommandSearch) => set({ showCommandSearch }),
  setShowSurpriseModal: (showSurpriseModal) => set({ showSurpriseModal }),
  setIsFloatingRoomOpen: (isFloatingRoomOpen) => set({ isFloatingRoomOpen }),
  setPlayerFullscreenStage: (isPlayerFullscreenStage, exitFn) =>
    set({
      isPlayerFullscreenStage,
      playerFullscreenExitFn: exitFn === undefined ? (isPlayerFullscreenStage ? get().playerFullscreenExitFn : null) : exitFn,
    }),
  setAuthNotice: (authNotice) => set({ authNotice }),

  setHomeSearchQuery: (homeSearchQuery) => set({ homeSearchQuery }),
  setHomeSearchCategory: (homeSearchCategory) => set({ homeSearchCategory }),
  setHomeSearchOverlayDismissed: (homeSearchOverlayDismissed) =>
    set({ homeSearchOverlayDismissed }),
  setWorldSearchQuery: (world, query) =>
    set((state) => ({
      worldSearchQueries: { ...state.worldSearchQueries, [world]: query },
    })),

  setActiveServerId: (activeServerId) => set({ activeServerId }),
  setServerTab: (serverTab) => set({ serverTab }),
  setCineTab: (cineTab) => set({ cineTab }),
  setCineProvider: (cineProvider) => set({ cineProvider }),
  setCineMovieGenre: (cineMovieGenre) => set({ cineMovieGenre }),
  setCineMovieSort: (cineMovieSort) => set({ cineMovieSort }),
  setCineSeriesGenre: (cineSeriesGenre) => set({ cineSeriesGenre }),
  setCineSeriesSort: (cineSeriesSort) => set({ cineSeriesSort }),
  setCineSeriesLangMode: (cineSeriesLangMode) => set({ cineSeriesLangMode }),
  setCineCastellano: (cineCastellano) => set({ cineCastellano }),
  setCineAudioOverride: (cineAudioOverride) => set({ cineAudioOverride }),
  setCineSpecialPortal: (cineSpecialPortal) => set({ cineSpecialPortal }),
  setClipboxTab: (clipboxTab) => set({ clipboxTab }),
  setBelixTab: (belixTab) => set({ belixTab }),
  setRbtvTab: (rbtvTab) => set({ rbtvTab }),
  setEleccionesTab: (eleccionesTab) => set({ eleccionesTab }),
  setAtresplayerCategory: (atresplayerCategory) => set({ atresplayerCategory }),
  setMovistarDaznCategory: (movistarDaznCategory) => set({ movistarDaznCategory }),
  setMovistarDaznOperator: (movistarDaznOperator) => set({ movistarDaznOperator }),
  setAdrarCountryFilter: (adrarCountryFilter) => set({ adrarCountryFilter }),

  setFutbolTab: (futbolTab) => set({ futbolTab }),
  setFutbolStatusTab: (futbolStatusTab) => set({ futbolStatusTab }),
  setFutbolDayOffset: (futbolDayOffset) => set({ futbolDayOffset }),
  setFutbolFavOnly: (futbolFavOnly) => set({ futbolFavOnly }),
  setFutbolLangFilter: (futbolLangFilter) => set({ futbolLangFilter }),
  setFutbolLeagueFilter: (futbolLeagueFilter) => set({ futbolLeagueFilter }),
  setFutbolSearchQuery: (futbolSearchQuery) => set({ futbolSearchQuery }),
  setFootballLiveBrand: (footballLiveBrand) => set({ footballLiveBrand }),
  togglePinMatch: (matchId) =>
    set((state) => ({
      pinnedMatchIds: state.pinnedMatchIds.includes(matchId)
        ? state.pinnedMatchIds.filter((id) => id !== matchId)
        : [matchId, ...state.pinnedMatchIds].slice(0, 6),
    })),

  setTdtCategory: (tdtCategory) => set({ tdtCategory }),
  setTvEpgFilter: (tvEpgFilter) => set({ tvEpgFilter }),
  setTvFavOnly: (tvFavOnly) => set({ tvFavOnly }),
  setTvRegion: (tvRegion) => set({ tvRegion }),

  setAudioDelaySec: (audioDelaySec) => set({ audioDelaySec }),
  setSyncOffsetMs: (syncOffsetMs) => set({ syncOffsetMs }),
  setLiveDvrEnabled: (liveDvrEnabled) => set({ liveDvrEnabled }),
  setUltraLowLatencyEnabled: (ultraLowLatencyEnabled) => set({ ultraLowLatencyEnabled }),
  setVideoFilterPreset: (videoFilterPreset) => set({ videoFilterPreset }),
  setVocalPreset: (vocalPreset) => set({ vocalPreset }),
  setSubtitleStyle: (patch) =>
    set((state) => ({ subtitleStyle: { ...state.subtitleStyle, ...patch } })),
  setCategoryImageEnhancer: (category, patch) =>
    set((state) => ({
      imageEnhancerByCategory: {
        ...state.imageEnhancerByCategory,
        [category]: { ...state.imageEnhancerByCategory[category], ...patch },
      },
    })),
  toggleCategoryImageEnhancer: (category) =>
    set((state) => {
      const cur = state.imageEnhancerByCategory[category];
      return {
        imageEnhancerByCategory: {
          ...state.imageEnhancerByCategory,
          [category]: { ...cur, enabled: !cur.enabled },
        },
      };
    }),
  resetCategoryImageEnhancer: (category) =>
    set((state) => ({
      imageEnhancerByCategory: {
        ...state.imageEnhancerByCategory,
        [category]: DEFAULT_ENHANCER_BY_CATEGORY[category],
      },
    })),
  setEnhancerActiveEngine: (enhancerActiveEngine) => set({ enhancerActiveEngine }),
  setEnhancerSplitView: (enhancerSplitView) => set({ enhancerSplitView }),
  setEnhancerSplitPercent: (enhancerSplitPercent) => set({ enhancerSplitPercent }),

  setKidsModeEnabled: (kidsModeEnabled) => set({ kidsModeEnabled }),
  setKidsPin: (kidsPin) => set({ kidsPin }),
  setDeferredAppUpdateVersion: (deferredAppUpdateVersion) => set({ deferredAppUpdateVersion }),
  applySwUpdateNow: () => {
    const sw = get().swUpdate?.waiting;
    if (sw) {
      sw.postMessage({ type: 'SKIP_WAITING' });
    }
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  },
  addScheduledRoom: (item) =>
    set((state) => ({
      scheduledRooms: [item, ...state.scheduledRooms.filter((r) => r.id !== item.id)].slice(0, 20),
    })),
  removeScheduledRoom: (id) =>
    set((state) => ({
      scheduledRooms: state.scheduledRooms.filter((r) => r.id !== id),
    })),
  setTypingUser: (userId, name, isTyping) =>
    set((state) => {
      const next = { ...state.typingUsers };
      if (isTyping) {
        next[userId] = { name, ts: Date.now() };
      } else {
        delete next[userId];
      }
      return { typingUsers: next };
    }),
}));
