import { create } from 'zustand';
import type { TypingUserPayload } from '../shared/protocol';
import type {
  CatalaSeriesDetails,
  CatalogMovie,
  ScheduledRoomItem,
  SpanishTdtChannel,
  SubtitleStyleSettings,
  TvSeriesDetails,
} from '../types';
import type { ProviderSeriesItem } from '../types/providers';
import {
  createDefaultImageEnhancerByCategory,
  loadImageEnhancerByCategory,
  saveImageEnhancerByCategory,
  type CategoryImageEnhancerConfig,
  type EnhancerCategory,
  type EnhancerEngineMode,
  type ImageEnhancerByCategory,
} from '../utils/videoImageEnhancer';

const SUBTITLE_STYLE_KEY = 'naimcine_subtitle_style_v2';
const SCHEDULED_ROOMS_KEY = 'naimcine_scheduled_rooms_v1';
const LAST_WORLD_KEY = 'riffantv_last_world_v1';
const SESSION_MODE_KEY = 'riffantv_session_mode_v1';

export type SessionMode = 'solo' | 'party';
export type ShellNavSection = 'home' | 'search' | 'rooms' | 'my_list' | 'profile';
export type PrimaryWorldId =
  | 'cine'
  | 'futbol'
  | 'champions'
  | 'tv'
  | 'juegos'
  | 'sala'
  | 'clipbox'
  | 'rbtv'
  | 'belix'
  | 'hktw'
  | 'china'
  | 'atresplayer'
  | 'movistardazn'
  | 'music'
  | 'trailers'
  | 'server'
  | 'mas'
  | 'drive'
  | 'cinestudio'
  | 'elecciones29n'
  | 'especial'
  | 'mi_lista';
export type WorldId = 'entry' | PrimaryWorldId | 'youtube';
export type ServerPortalTab = 'overview' | 'live' | 'movies' | 'series' | 'china_sport';
export type EleccionesSubTab = 'escrutinio' | 'pactometro' | 'provincias' | 'simulador' | 'canales';
export type CineSubTab = 'movies' | 'series';
export type FutbolSubTab = 'matches' | 'standings' | 'uefa' | 'news' | 'channels' | 'rbtv' | 'globe';
export type HomeSearchCategoryFilter =
  | 'all'
  | 'music'
  | 'movies'
  | 'series'
  | 'sports'
  | 'tv'
  | 'games';

export interface RequestedSeriesModalPayload {
  series: CatalogMovie | TvSeriesDetails;
  season?: number;
  episode?: number;
  lang?: string;
  forceSpanish?: boolean;
  fromPreviewItem?: CatalogMovie | null;
  initialScrollTop?: number;
}

export interface RequestedCatalaModalPayload {
  series: CatalaSeriesDetails;
  season: number;
}

export interface PlaybackReturnSeriesSnapshot {
  series: TvSeriesDetails;
  season: number;
  episode?: number | null;
  lang?: string;
  forceSpanish?: boolean;
  fromPreviewItem?: CatalogMovie | null;
  pageScrollTop?: number;
}

export interface PlaybackReturnContext {
  world: WorldId;
  cineTab?: CineSubTab;
  cineSpecialPortal?: 'none' | 'catala';
  futbolTab?: FutbolSubTab;
  searchQuery?: string;
  homeSearchQuery?: string;
  homeSearchCategory?: HomeSearchCategoryFilter;
  scrollTopMain?: number;
  scrollTopCatalog?: number;
  movieModal?: CatalogMovie | null;
  seriesModal?: PlaybackReturnSeriesSnapshot | null;
  catalaModal?: RequestedCatalaModalPayload | null;
  epgChannel?: SpanishTdtChannel | null;
}

const PRIMARY_WORLDS: PrimaryWorldId[] = [
  'cine',
  'futbol',
  'champions',
  'tv',
  'juegos',
  'sala',
  'belix',
  'hktw',
  'china',
  'atresplayer',
  'movistardazn',
  'music',
  'trailers',
  'server',
  'mas',
  'drive',
  'cinestudio',
  'elecciones29n',
  'especial',
  'mi_lista',
];

function loadLastUsedWorld(): PrimaryWorldId | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LAST_WORLD_KEY);
    return PRIMARY_WORLDS.includes(raw as PrimaryWorldId) ? (raw as PrimaryWorldId) : null;
  } catch {
    return null;
  }
}

function loadSessionMode(): SessionMode {
  if (typeof localStorage === 'undefined') return 'solo';
  try {
    const raw = localStorage.getItem(SESSION_MODE_KEY);
    return raw === 'party' ? 'party' : 'solo';
  } catch {
    return 'solo';
  }
}

const TYPING_EXPIRY_MS = 4500;
const typingExpiryTimers = new Map<string, ReturnType<typeof setTimeout>>();

interface SwUpdateRegistration {
  waitingWorker: ServiceWorker | null;
}

interface AppShellState {
  sessionMode: SessionMode;
  hasEnteredApp: boolean;
  shareToast: string | null;
  tvRegion: string;
  tdtCategory: string;
  adrarCountryFilter: string;
  futbolLeagueFilter: string;
  footballLiveBrand: string;
  futbolSearchQuery: string;
  futbolDayOffset: number;
  futbolStatusTab: 'live' | 'upcoming' | 'all';
  futbolFavOnly: boolean;
  requestedMovieModal: CatalogMovie | null;
  requestedSeriesModal: RequestedSeriesModalPayload | null;
  requestedCatalaModal: RequestedCatalaModalPayload | null;
  requestedProviderSeriesModal: ProviderSeriesItem | null;
  requestedEpgChannel: SpanishTdtChannel | null;
  requestedMatchSlug: string | null;
  requestedSharedGoalId: string | null;
  playbackReturnContext: PlaybackReturnContext | null;
  pendingScrollRestore: { mainTop: number; catalogTop: number } | null;
  homeSearchQuery: string;
  homeSearchCategory: HomeSearchCategoryFilter;
  homeSearchOverlayDismissed: boolean;
  worldSearchQueries: Partial<Record<WorldId, string>>;
  activeNavSection: ShellNavSection;
  activeWorld: WorldId;
  worldHistoryStack: WorldId[];
  worldScrollPositions: Partial<Record<WorldId, { mainTop: number; catalogTop: number }>>;
  lastUsedWorld: PrimaryWorldId | null;
  cineTab: CineSubTab;
  cineCastellano: boolean;
  cineSpecialPortal: 'none' | 'catala';
  cineMovieSort: string;
  cineMovieGenre: string;
  cineSeriesSort: string;
  cineSeriesGenre: string;
  cineSeriesLangMode: 'ES' | 'LAT' | 'VOSE' | 'EN';
  cineAudioOverride: 'ES' | 'VOSE' | 'EN';
  cineProvider: string;
  tvFavOnly: boolean;
  tvEpgFilter: 'all' | 'sports_now' | 'cinema_now';
  futbolLangFilter: 'all' | 'ZH';
  futbolTab: FutbolSubTab;
  clipboxTab: 'search' | 'vault' | 'decoder';
  rbtvTab: 'live' | 'vault' | 'decoder';
  belixTab: 'live' | 'vault' | 'decoder';
  atresplayerCategory: 'all' | 'concursos' | 'entretenimiento' | 'series' | 'actualidad';
  movistarDaznOperator: 'all' | 'movistar' | 'dazn';
  movistarDaznCategory: 'all' | 'futbol' | 'motor' | 'deportes' | 'entretenimiento' | 'series';
  activeServerId: string;
  serverTab: ServerPortalTab;
  eleccionesTab: EleccionesSubTab;
  isFloatingRoomOpen: boolean;
  floatingBubbleSuppressCount: number;
  showDesignSystem: boolean;
  showLegalModal: boolean;
  showNotificationCenter: boolean;
  showCommandSearch: boolean;
  showSurpriseModal: boolean;
  typingUsers: TypingUserPayload[];
  subtitleStyle: SubtitleStyleSettings;
  syncOffsetMs: number;
  audioDelaySec: number;
  vocalPreset: 'off' | 'vocal' | 'night' | 'stadium';
  videoFilterPreset: 'none' | 'oled' | 'technicolor' | 'cyberpunk' | 'vivid';
  imageEnhancerByCategory: ImageEnhancerByCategory;
  enhancerSplitView: boolean;
  enhancerSplitPercent: number;
  enhancerActiveEngine: EnhancerEngineMode;
  xrayEnabled: boolean;
  ultraLowLatencyEnabled: boolean;
  airMouseActive: boolean;
  kidsModeEnabled: boolean;
  kidsPin: string;
  ambientScreensaverEnabled: boolean;
  liveDvrEnabled: boolean;
  pinnedMatchIds: string[];
  pendingDeepLinkStartSec: number | null;
  miniPlayerDismissed: boolean;
  scheduledRooms: ScheduledRoomItem[];
  swUpdate: SwUpdateRegistration | null;
  deferredAppUpdateVersion: string | null;
  authNotice: string | null;
  isPlayerFullscreenStage: boolean;
  playerFullscreenExitFn: (() => void) | null;
  mobileSearchActive: boolean;
  setSessionMode: (mode: SessionMode) => void;
  setHasEnteredApp: (entered: boolean) => void;
  setPlayerFullscreenStage: (active: boolean, exitFn?: (() => void) | null) => void;
  setMobileSearchActive: (active: boolean) => void;
  setShareToast: (msg: string | null) => void;
  setTvRegion: (region: string) => void;
  setTdtCategory: (category: string) => void;
  setAdrarCountryFilter: (filter: string) => void;
  setFutbolLeagueFilter: (filter: string) => void;
  setFootballLiveBrand: (brand: string) => void;
  setFutbolSearchQuery: (q: string) => void;
  setFutbolDayOffset: (offset: number) => void;
  setFutbolStatusTab: (tab: 'live' | 'upcoming' | 'all') => void;
  setFutbolFavOnly: (val: boolean) => void;
  setRequestedMovieModal: (movie: CatalogMovie | null) => void;
  setRequestedSeriesModal: (payload: RequestedSeriesModalPayload | null) => void;
  setRequestedCatalaModal: (payload: RequestedCatalaModalPayload | null) => void;
  setRequestedProviderSeriesModal: (series: ProviderSeriesItem | null) => void;
  setRequestedEpgChannel: (channel: SpanishTdtChannel | null) => void;
  setRequestedMatchSlug: (slug: string | null) => void;
  setRequestedSharedGoalId: (clipId: string | null) => void;
  setPlaybackReturnContext: (ctx: PlaybackReturnContext | null) => void;
  setPendingScrollRestore: (pos: { mainTop: number; catalogTop: number } | null) => void;
  setHomeSearchQuery: (q: string) => void;
  setHomeSearchCategory: (category: HomeSearchCategoryFilter) => void;
  setHomeSearchOverlayDismissed: (dismissed: boolean) => void;
  setWorldSearchQuery: (world: WorldId, q: string) => void;
  setActiveNavSection: (section: ShellNavSection) => void;
  setActiveWorld: (world: WorldId) => void;
  pushWorldHistory: (world: WorldId) => void;
  popWorldHistory: () => WorldId | null;
  clearWorldHistory: () => void;
  saveWorldScrollPosition: (world: WorldId, pos: { mainTop: number; catalogTop: number }) => void;
  setCineTab: (tab: CineSubTab) => void;
  setCineCastellano: (enabled: boolean) => void;
  setCineSpecialPortal: (portal: 'none' | 'catala') => void;
  setCineMovieSort: (sort: string) => void;
  setCineMovieGenre: (genre: string) => void;
  setCineSeriesSort: (sort: string) => void;
  setCineSeriesGenre: (genre: string) => void;
  setCineSeriesLangMode: (mode: 'ES' | 'LAT' | 'VOSE' | 'EN') => void;
  setCineAudioOverride: (override: 'ES' | 'VOSE' | 'EN') => void;
  setCineProvider: (provider: string) => void;
  setTvFavOnly: (val: boolean) => void;
  setTvEpgFilter: (filter: 'all' | 'sports_now' | 'cinema_now') => void;
  setFutbolLangFilter: (filter: 'all' | 'ZH') => void;
  setFutbolTab: (tab: FutbolSubTab) => void;
  setClipboxTab: (tab: 'search' | 'vault' | 'decoder') => void;
  setRbtvTab: (tab: 'live' | 'vault' | 'decoder') => void;
  setBelixTab: (tab: 'live' | 'vault' | 'decoder') => void;
  setAtresplayerCategory: (
    cat: 'all' | 'concursos' | 'entretenimiento' | 'series' | 'actualidad'
  ) => void;
  setMovistarDaznOperator: (op: 'all' | 'movistar' | 'dazn') => void;
  setMovistarDaznCategory: (
    cat: 'all' | 'futbol' | 'motor' | 'deportes' | 'entretenimiento' | 'series'
  ) => void;
  setActiveServerId: (serverId: string) => void;
  setServerTab: (tab: ServerPortalTab) => void;
  setEleccionesTab: (tab: EleccionesSubTab) => void;
  setIsFloatingRoomOpen: (open: boolean) => void;
  pushBubbleSuppression: () => void;
  popBubbleSuppression: () => void;
  setShowDesignSystem: (open: boolean) => void;
  setShowLegalModal: (open: boolean) => void;
  setShowNotificationCenter: (open: boolean) => void;
  setShowCommandSearch: (open: boolean) => void;
  setShowSurpriseModal: (open: boolean) => void;
  setAuthNotice: (msg: string | null) => void;
  setTypingUser: (userId: string, userName: string, isTyping: boolean, roomId?: string) => void;
  updateSubtitleStyle: (patch: Partial<SubtitleStyleSettings>) => void;
  setSubtitleStyle: (patch: Partial<SubtitleStyleSettings>) => void;
  setSyncOffsetMs: (offsetMs: number) => void;
  setAudioDelaySec: (delaySec: number) => void;
  setVocalPreset: (preset: 'off' | 'vocal' | 'night' | 'stadium') => void;
  setVideoFilterPreset: (preset: 'none' | 'oled' | 'technicolor' | 'cyberpunk' | 'vivid') => void;
  setCategoryImageEnhancer: (
    category: EnhancerCategory,
    patch: Partial<CategoryImageEnhancerConfig>
  ) => void;
  toggleCategoryImageEnhancer: (category: EnhancerCategory) => void;
  resetCategoryImageEnhancer: (category: EnhancerCategory) => void;
  setEnhancerSplitView: (enabled: boolean) => void;
  setEnhancerSplitPercent: (percent: number) => void;
  setEnhancerActiveEngine: (engine: EnhancerEngineMode) => void;
  setXrayEnabled: (enabled: boolean) => void;
  toggleXray: () => void;
  setUltraLowLatencyEnabled: (enabled: boolean) => void;
  setAirMouseActive: (active: boolean) => void;
  setKidsModeEnabled: (enabled: boolean) => void;
  setKidsPin: (pin: string) => void;
  setAmbientScreensaverEnabled: (enabled: boolean) => void;
  setLiveDvrEnabled: (enabled: boolean) => void;
  togglePinMatch: (matchId: string) => void;
  setPendingDeepLinkStartSec: (sec: number | null) => void;
  setMiniPlayerDismissed: (dismissed: boolean) => void;
  addScheduledRoom: (item: Omit<ScheduledRoomItem, 'id'>) => void;
  removeScheduledRoom: (id: string) => void;
  setSwUpdate: (reg: SwUpdateRegistration | null) => void;
  setDeferredAppUpdateVersion: (version: string | null) => void;
  applySwUpdateNow: () => void;
}

const DEFAULT_SUBTITLE_STYLE: SubtitleStyleSettings = {
  fontScale: 0.9,
  fontColor: '#FFFFFF',
  bgOpacity: 0.35,
  textOpacity: 0.82,
  edgeShadow: 'shadow',
  fontFamily: 'sans',
};

function loadSubtitleStyle(): SubtitleStyleSettings {
  if (typeof localStorage === 'undefined') return DEFAULT_SUBTITLE_STYLE;
  try {
    const raw = localStorage.getItem(SUBTITLE_STYLE_KEY);
    if (!raw) return DEFAULT_SUBTITLE_STYLE;
    return { ...DEFAULT_SUBTITLE_STYLE, ...(JSON.parse(raw) as Partial<SubtitleStyleSettings>) };
  } catch {
    return DEFAULT_SUBTITLE_STYLE;
  }
}

function loadScheduledRooms(): ScheduledRoomItem[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SCHEDULED_ROOMS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as ScheduledRoomItem[];
    return Array.isArray(list)
      ? list.filter((s) => {
          const ts = Date.parse(s.scheduledForIso);
          return !Number.isFinite(ts) || ts > Date.now() - 3600_000;
        })
      : [];
  } catch {
    return [];
  }
}

export const useAppStore = create<AppShellState>((set, get) => ({
  sessionMode: loadSessionMode(),
  hasEnteredApp: true,
  shareToast: null,
  tvRegion: 'all',
  tdtCategory: 'all',
  adrarCountryFilter: 'all',
  futbolLeagueFilter: '',
  footballLiveBrand: 'all',
  futbolSearchQuery: '',
  futbolDayOffset: 0,
  futbolStatusTab: 'all',
  futbolFavOnly: false,
  requestedMovieModal: null,
  requestedSeriesModal: null,
  requestedCatalaModal: null,
  requestedProviderSeriesModal: null,
  requestedEpgChannel: null,
  requestedMatchSlug: null,
  requestedSharedGoalId: null,
  playbackReturnContext: null,
  pendingScrollRestore: null,
  homeSearchQuery: '',
  homeSearchCategory: 'all',
  homeSearchOverlayDismissed: false,
  worldSearchQueries: {},
  activeNavSection: 'home',
  activeWorld: 'entry',
  worldHistoryStack: [],
  worldScrollPositions: {},
  lastUsedWorld: loadLastUsedWorld(),
  cineTab: 'movies',
  cineCastellano: true,
  cineSpecialPortal: 'none',
  cineMovieSort: 'trending',
  cineMovieGenre: '',
  cineSeriesSort: 'trending',
  cineSeriesGenre: '',
  cineSeriesLangMode: 'ES',
  cineAudioOverride: 'ES',
  cineProvider: 'all',
  tvFavOnly: false,
  tvEpgFilter: 'all',
  futbolLangFilter: 'all',
  futbolTab: 'matches',
  clipboxTab: 'search',
  rbtvTab: 'live',
  belixTab: 'live',
  atresplayerCategory: 'all',
  movistarDaznOperator: 'all',
  movistarDaznCategory: 'all',
  activeServerId: 'shark-pro',
  serverTab: 'overview',
  eleccionesTab: 'escrutinio',
  isFloatingRoomOpen: false,
  floatingBubbleSuppressCount: 0,
  showDesignSystem:
    typeof window !== 'undefined' &&
    window.location.pathname.toLowerCase().includes('/design-system'),
  showLegalModal: false,
  showNotificationCenter: false,
  showCommandSearch: false,
  mobileSearchActive: false,
  showSurpriseModal: false,
  typingUsers: [],
  subtitleStyle: loadSubtitleStyle(),
  syncOffsetMs: 0,
  audioDelaySec: 0,
  vocalPreset: 'vocal',
  videoFilterPreset: 'none',
  imageEnhancerByCategory: loadImageEnhancerByCategory(),
  enhancerSplitView: false,
  enhancerSplitPercent: 50,
  enhancerActiveEngine: 'off',
  xrayEnabled: true,
  ultraLowLatencyEnabled: false,
  airMouseActive: false,
  kidsModeEnabled: false,
  kidsPin: '0000',
  ambientScreensaverEnabled: true,
  // Normal live mode prioritizes adaptive playback buffering, not recording.
  liveDvrEnabled: false,
  pinnedMatchIds: [],
  pendingDeepLinkStartSec: null,
  miniPlayerDismissed: false,
  scheduledRooms: loadScheduledRooms(),
  swUpdate: null,
  deferredAppUpdateVersion: null,
  authNotice: null,
  isPlayerFullscreenStage: false,
  playerFullscreenExitFn: null,

  setPlayerFullscreenStage: (isPlayerFullscreenStage, exitFn = null) => {
    const cur = get();
    if (
      cur.isPlayerFullscreenStage === isPlayerFullscreenStage &&
      cur.playerFullscreenExitFn === (isPlayerFullscreenStage ? exitFn : null)
    ) {
      return;
    }
    set({
      isPlayerFullscreenStage,
      playerFullscreenExitFn: isPlayerFullscreenStage ? exitFn : null,
    });
  },

  setSessionMode: (sessionMode) => {
    if (get().sessionMode === sessionMode) return;
    set({ sessionMode });
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(SESSION_MODE_KEY, sessionMode);
      } catch {
        // ignore
      }
    }
  },
  setHasEnteredApp: (hasEnteredApp) => {
    if (get().hasEnteredApp === hasEnteredApp) return;
    set({ hasEnteredApp });
  },
  setShareToast: (shareToast) => {
    if (get().shareToast === shareToast) return;
    set({ shareToast });
  },
  setTvRegion: (tvRegion) => {
    if (get().tvRegion === tvRegion) return;
    set({ tvRegion });
  },
  setTdtCategory: (tdtCategory) => {
    if (get().tdtCategory === tdtCategory) return;
    set({ tdtCategory });
  },
  setAdrarCountryFilter: (adrarCountryFilter) => {
    if (get().adrarCountryFilter === adrarCountryFilter) return;
    set({ adrarCountryFilter });
  },
  setFutbolLeagueFilter: (futbolLeagueFilter) => {
    if (get().futbolLeagueFilter === futbolLeagueFilter) return;
    set({ futbolLeagueFilter });
  },
  setFootballLiveBrand: (footballLiveBrand) => {
    if (get().footballLiveBrand === footballLiveBrand) return;
    set({ footballLiveBrand });
  },
  setFutbolSearchQuery: (futbolSearchQuery) => {
    if (get().futbolSearchQuery === futbolSearchQuery) return;
    set({ futbolSearchQuery });
  },
  setFutbolDayOffset: (futbolDayOffset) => {
    if (get().futbolDayOffset === futbolDayOffset) return;
    set({ futbolDayOffset });
  },
  setFutbolStatusTab: (futbolStatusTab) => {
    if (get().futbolStatusTab === futbolStatusTab) return;
    set({ futbolStatusTab });
  },
  setFutbolFavOnly: (futbolFavOnly) => {
    if (get().futbolFavOnly === futbolFavOnly) return;
    set({ futbolFavOnly });
  },
  setRequestedMovieModal: (requestedMovieModal) => {
    if (get().requestedMovieModal === requestedMovieModal) return;
    set({ requestedMovieModal });
  },
  setRequestedSeriesModal: (requestedSeriesModal) => {
    if (get().requestedSeriesModal === requestedSeriesModal) return;
    set({ requestedSeriesModal });
  },
  setRequestedCatalaModal: (requestedCatalaModal) => {
    if (get().requestedCatalaModal === requestedCatalaModal) return;
    set({ requestedCatalaModal });
  },
  setRequestedProviderSeriesModal: (requestedProviderSeriesModal) => {
    if (get().requestedProviderSeriesModal === requestedProviderSeriesModal) return;
    set({ requestedProviderSeriesModal });
  },
  setRequestedEpgChannel: (requestedEpgChannel) => {
    if (get().requestedEpgChannel === requestedEpgChannel) return;
    set({ requestedEpgChannel });
  },
  setRequestedMatchSlug: (requestedMatchSlug) => {
    if (get().requestedMatchSlug === requestedMatchSlug) return;
    set({ requestedMatchSlug });
  },
  setRequestedSharedGoalId: (requestedSharedGoalId) => {
    if (get().requestedSharedGoalId === requestedSharedGoalId) return;
    set({ requestedSharedGoalId });
  },
  setPlaybackReturnContext: (playbackReturnContext) => {
    if (get().playbackReturnContext === playbackReturnContext) return;
    set({ playbackReturnContext });
  },
  setPendingScrollRestore: (pendingScrollRestore) => {
    const prev = get().pendingScrollRestore;
    if (
      prev === pendingScrollRestore ||
      (prev &&
        pendingScrollRestore &&
        prev.mainTop === pendingScrollRestore.mainTop &&
        prev.catalogTop === pendingScrollRestore.catalogTop)
    ) {
      return;
    }
    set({ pendingScrollRestore });
  },
  setHomeSearchQuery: (homeSearchQuery) => {
    if (get().homeSearchQuery === homeSearchQuery) return;
    set({ homeSearchQuery, homeSearchOverlayDismissed: false });
  },
  setHomeSearchCategory: (homeSearchCategory) => {
    if (get().homeSearchCategory === homeSearchCategory) return;
    set({ homeSearchCategory });
  },
  setHomeSearchOverlayDismissed: (homeSearchOverlayDismissed) => {
    if (get().homeSearchOverlayDismissed === homeSearchOverlayDismissed) return;
    set({ homeSearchOverlayDismissed });
  },
  setMobileSearchActive: (mobileSearchActive) => {
    if (get().mobileSearchActive === mobileSearchActive) return;
    set({ mobileSearchActive });
  },
  setWorldSearchQuery: (world, q) => {
    const cur = get().worldSearchQueries[world] ?? '';
    if (cur === q) return;
    set((prev) => ({
      worldSearchQueries: { ...prev.worldSearchQueries, [world]: q },
    }));
  },

  setActiveNavSection: (activeNavSection) => {
    if (get().activeNavSection === activeNavSection) return;
    set({ activeNavSection });
  },
  setActiveWorld: (activeWorld) => {
    const cur = get();
    if (PRIMARY_WORLDS.includes(activeWorld as PrimaryWorldId)) {
      const primary = activeWorld as PrimaryWorldId;
      if (
        cur.activeWorld === activeWorld &&
        cur.lastUsedWorld === primary &&
        cur.isFloatingRoomOpen === false
      ) {
        return;
      }
      set({ activeWorld, lastUsedWorld: primary, isFloatingRoomOpen: false, mobileSearchActive: false });
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(LAST_WORLD_KEY, primary);
        } catch {
          // ignore
        }
      }
      return;
    }
    if (cur.activeWorld === activeWorld && cur.isFloatingRoomOpen === false && cur.mobileSearchActive === false) return;
    set({ activeWorld, isFloatingRoomOpen: false, mobileSearchActive: false });
  },
  pushWorldHistory: (world) => {
    set((prev) => {
      const top = prev.worldHistoryStack[prev.worldHistoryStack.length - 1];
      if (top === world) return prev;
      return {
        worldHistoryStack: [...prev.worldHistoryStack.slice(-11), world],
      };
    });
  },
  popWorldHistory: () => {
    const stack = get().worldHistoryStack;
    if (stack.length === 0) return null;
    const prevWorld = stack[stack.length - 1];
    set({ worldHistoryStack: stack.slice(0, -1) });
    return prevWorld;
  },
  clearWorldHistory: () => {
    if (get().worldHistoryStack.length === 0) return;
    set({ worldHistoryStack: [] });
  },
  saveWorldScrollPosition: (world, pos) => {
    set((prev) => ({
      worldScrollPositions: {
        ...prev.worldScrollPositions,
        [world]: pos,
      },
    }));
  },
  setCineTab: (cineTab) => {
    if (get().cineTab === cineTab) return;
    set({ cineTab });
  },
  setCineCastellano: (cineCastellano) => {
    if (get().cineCastellano === cineCastellano) return;
    set({ cineCastellano });
  },
  setCineSpecialPortal: (cineSpecialPortal) => {
    if (get().cineSpecialPortal === cineSpecialPortal) return;
    set({ cineSpecialPortal });
  },
  setCineMovieSort: (cineMovieSort) => {
    if (get().cineMovieSort === cineMovieSort) return;
    set({ cineMovieSort });
  },
  setCineMovieGenre: (cineMovieGenre) => {
    if (get().cineMovieGenre === cineMovieGenre) return;
    set({ cineMovieGenre });
  },
  setCineSeriesSort: (cineSeriesSort) => {
    if (get().cineSeriesSort === cineSeriesSort) return;
    set({ cineSeriesSort });
  },
  setCineSeriesGenre: (cineSeriesGenre) => {
    if (get().cineSeriesGenre === cineSeriesGenre) return;
    set({ cineSeriesGenre });
  },
  setCineSeriesLangMode: (cineSeriesLangMode) => {
    if (get().cineSeriesLangMode === cineSeriesLangMode) return;
    set({ cineSeriesLangMode });
  },
  setCineAudioOverride: (cineAudioOverride) => {
    if (get().cineAudioOverride === cineAudioOverride) return;
    set({ cineAudioOverride });
  },
  setCineProvider: (cineProvider) => {
    const clean = String(cineProvider || 'all').trim().toLowerCase() || 'all';
    if (get().cineProvider === clean) return;
    set({ cineProvider: clean });
  },
  setTvFavOnly: (tvFavOnly) => {
    if (get().tvFavOnly === tvFavOnly) return;
    set({ tvFavOnly });
  },
  setTvEpgFilter: (tvEpgFilter) => {
    if (get().tvEpgFilter === tvEpgFilter) return;
    set({ tvEpgFilter });
  },
  setFutbolLangFilter: (futbolLangFilter) => {
    if (get().futbolLangFilter === futbolLangFilter) return;
    set({ futbolLangFilter });
  },
  setFutbolTab: (futbolTab) => {
    if (get().futbolTab === futbolTab) return;
    set({ futbolTab });
  },
  setClipboxTab: (clipboxTab) => {
    if (get().clipboxTab === clipboxTab) return;
    set({ clipboxTab });
  },
  setRbtvTab: (rbtvTab) => {
    if (get().rbtvTab === rbtvTab) return;
    set({ rbtvTab });
  },
  setBelixTab: (belixTab) => {
    if (get().belixTab === belixTab) return;
    set({ belixTab });
  },
  setAtresplayerCategory: (atresplayerCategory) => {
    if (get().atresplayerCategory === atresplayerCategory) return;
    set({ atresplayerCategory });
  },
  setMovistarDaznOperator: (movistarDaznOperator) => {
    if (get().movistarDaznOperator === movistarDaznOperator) return;
    set({ movistarDaznOperator });
  },
  setMovistarDaznCategory: (movistarDaznCategory) => {
    if (get().movistarDaznCategory === movistarDaznCategory) return;
    set({ movistarDaznCategory });
  },
  setActiveServerId: (activeServerId) => {
    const clean = String(activeServerId || 'shark-pro').trim().toLowerCase() || 'shark-pro';
    if (get().activeServerId === clean) return;
    set({ activeServerId: clean });
  },
  setServerTab: (serverTab) => {
    if (get().serverTab === serverTab) return;
    set({ serverTab });
  },
  setEleccionesTab: (eleccionesTab) => {
    if (get().eleccionesTab === eleccionesTab) return;
    set({ eleccionesTab });
  },
  setIsFloatingRoomOpen: (isFloatingRoomOpen) => {
    if (get().isFloatingRoomOpen === isFloatingRoomOpen) return;
    set({ isFloatingRoomOpen });
  },
  pushBubbleSuppression: () =>
    set((s) => ({ floatingBubbleSuppressCount: s.floatingBubbleSuppressCount + 1 })),
  popBubbleSuppression: () =>
    set((s) => {
      const next = Math.max(0, s.floatingBubbleSuppressCount - 1);
      return next === s.floatingBubbleSuppressCount
        ? s
        : { floatingBubbleSuppressCount: next };
    }),
  setShowDesignSystem: (showDesignSystem) => {
    if (get().showDesignSystem === showDesignSystem) return;
    set({ showDesignSystem });
  },
  setShowLegalModal: (showLegalModal) => {
    if (get().showLegalModal === showLegalModal) return;
    set({ showLegalModal });
  },
  setShowNotificationCenter: (showNotificationCenter) => {
    if (get().showNotificationCenter === showNotificationCenter) return;
    set({ showNotificationCenter });
  },
  setShowCommandSearch: (showCommandSearch) => {
    if (get().showCommandSearch === showCommandSearch) return;
    set({ showCommandSearch });
  },
  setShowSurpriseModal: (showSurpriseModal) => {
    if (get().showSurpriseModal === showSurpriseModal) return;
    set({ showSurpriseModal });
  },
  setAuthNotice: (authNotice) => {
    if (get().authNotice === authNotice) return;
    set({ authNotice });
  },

  setTypingUser: (userId, userName, isTyping, roomId = '') => {
    const prevTimer = typingExpiryTimers.get(userId);
    if (prevTimer) {
      clearTimeout(prevTimer);
      typingExpiryTimers.delete(userId);
    }

    if (isTyping) {
      const expiryTimer = setTimeout(() => {
        typingExpiryTimers.delete(userId);
        set((state) => {
          const next = state.typingUsers.filter((u) => u.userId !== userId);
          return next.length === state.typingUsers.length ? state : { typingUsers: next };
        });
      }, TYPING_EXPIRY_MS);
      typingExpiryTimers.set(userId, expiryTimer);
    }

    set((state) => {
      const alreadyPresent = state.typingUsers.some(
        (u) => u.userId === userId && u.userName === userName && u.roomId === roomId
      );
      if (isTyping && alreadyPresent) return state;
      const filtered = state.typingUsers.filter((u) => u.userId !== userId);
      if (!isTyping && filtered.length === state.typingUsers.length) return state;
      return {
        typingUsers: isTyping
          ? [...filtered, { roomId, userId, userName, isTyping: true }].slice(-4)
          : filtered,
      };
    });
  },

  updateSubtitleStyle: (patch) => {
    const next = { ...get().subtitleStyle, ...patch };
    set({ subtitleStyle: next });
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(SUBTITLE_STYLE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  },
  setSubtitleStyle: (patch) => {
    get().updateSubtitleStyle(patch);
  },

  setSyncOffsetMs: (offsetMs) => {
    const clamped = Math.max(-1000, Math.min(1000, offsetMs));
    if (get().syncOffsetMs === clamped) return;
    set({ syncOffsetMs: clamped });
  },
  setAudioDelaySec: (delaySec) => {
    const clamped = Math.max(0, Math.min(45, Math.round(delaySec * 2) / 2));
    if (get().audioDelaySec === clamped) return;
    set({ audioDelaySec: clamped });
  },
  setVocalPreset: (vocalPreset) => {
    if (get().vocalPreset === vocalPreset) return;
    set({ vocalPreset });
  },
  setVideoFilterPreset: (videoFilterPreset) => {
    if (get().videoFilterPreset === videoFilterPreset) return;
    set({ videoFilterPreset });
  },
  setCategoryImageEnhancer: (category, patch) => {
    const curMap = get().imageEnhancerByCategory;
    const prev = curMap[category];
    const nextSharpness =
      typeof patch.sharpnessOffset === 'number'
        ? Math.max(-0.35, Math.min(0.35, Number(patch.sharpnessOffset.toFixed(2))))
        : prev.sharpnessOffset;
    const nextHdr =
      typeof patch.hdrOffset === 'number'
        ? Math.max(-0.35, Math.min(0.35, Number(patch.hdrOffset.toFixed(2))))
        : prev.hdrOffset;
    const updated: CategoryImageEnhancerConfig = {
      ...prev,
      ...patch,
      sharpnessOffset: nextSharpness,
      hdrOffset: nextHdr,
    };
    const nextMap: ImageEnhancerByCategory = {
      ...curMap,
      [category]: updated,
    };
    set({ imageEnhancerByCategory: nextMap });
    saveImageEnhancerByCategory(nextMap);
  },
  toggleCategoryImageEnhancer: (category) => {
    const cur = get().imageEnhancerByCategory[category];
    get().setCategoryImageEnhancer(category, { enabled: !cur.enabled });
  },
  resetCategoryImageEnhancer: (category) => {
    const defaults = createDefaultImageEnhancerByCategory()[category];
    get().setCategoryImageEnhancer(category, {
      ...defaults,
      enabled: get().imageEnhancerByCategory[category].enabled,
    });
  },
  setEnhancerSplitView: (enhancerSplitView) => {
    if (get().enhancerSplitView === enhancerSplitView) return;
    set({ enhancerSplitView });
  },
  setEnhancerSplitPercent: (percent) => {
    const clamped = Math.max(8, Math.min(92, Math.round(percent)));
    if (get().enhancerSplitPercent === clamped) return;
    set({ enhancerSplitPercent: clamped });
  },
  setEnhancerActiveEngine: (enhancerActiveEngine) => {
    if (get().enhancerActiveEngine === enhancerActiveEngine) return;
    set({ enhancerActiveEngine });
  },
  setXrayEnabled: (xrayEnabled) => {
    if (get().xrayEnabled === xrayEnabled) return;
    set({ xrayEnabled });
  },
  toggleXray: () => {
    set((s) => ({ xrayEnabled: !s.xrayEnabled }));
  },
  setUltraLowLatencyEnabled: (ultraLowLatencyEnabled) => {
    if (get().ultraLowLatencyEnabled === ultraLowLatencyEnabled) return;
    set({ ultraLowLatencyEnabled });
  },
  setAirMouseActive: (airMouseActive) => {
    if (get().airMouseActive === airMouseActive) return;
    set({ airMouseActive });
  },
  setKidsModeEnabled: (kidsModeEnabled) => {
    if (get().kidsModeEnabled === kidsModeEnabled) return;
    set({ kidsModeEnabled });
  },
  setKidsPin: (kidsPin) => {
    if (get().kidsPin === kidsPin) return;
    set({ kidsPin });
  },
  setAmbientScreensaverEnabled: (ambientScreensaverEnabled) => {
    if (get().ambientScreensaverEnabled === ambientScreensaverEnabled) return;
    set({ ambientScreensaverEnabled });
  },
  setLiveDvrEnabled: (liveDvrEnabled) => {
    if (get().liveDvrEnabled === liveDvrEnabled) return;
    set({ liveDvrEnabled });
  },
  togglePinMatch: (matchId) => {
    const clean = String(matchId || '').trim();
    if (!clean) return;
    set((s) => {
      const exists = s.pinnedMatchIds.includes(clean);
      if (exists) {
        return { pinnedMatchIds: s.pinnedMatchIds.filter((id) => id !== clean) };
      }
      return { pinnedMatchIds: [...s.pinnedMatchIds.slice(-1), clean] };
    });
  },
  setPendingDeepLinkStartSec: (pendingDeepLinkStartSec) => {
    const val =
      typeof pendingDeepLinkStartSec === 'number' && Number.isFinite(pendingDeepLinkStartSec) && pendingDeepLinkStartSec > 0
        ? Math.floor(pendingDeepLinkStartSec)
        : null;
    if (get().pendingDeepLinkStartSec === val) return;
    set({ pendingDeepLinkStartSec: val });
  },

  setMiniPlayerDismissed: (miniPlayerDismissed) => {
    if (get().miniPlayerDismissed === miniPlayerDismissed) return;
    set({ miniPlayerDismissed });
  },

  addScheduledRoom: (item) => {
    const entry: ScheduledRoomItem = {
      ...item,
      id: `sched-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    };
    const next = [entry, ...get().scheduledRooms].slice(0, 12);
    set({ scheduledRooms: next });
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(SCHEDULED_ROOMS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  },

  removeScheduledRoom: (id) => {
    const prev = get().scheduledRooms;
    const next = prev.filter((s) => s.id !== id);
    if (next.length === prev.length) return;
    set({ scheduledRooms: next });
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(SCHEDULED_ROOMS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  },

  setSwUpdate: (swUpdate) => {
    if (get().swUpdate === swUpdate) return;
    set({ swUpdate });
  },
  setDeferredAppUpdateVersion: (deferredAppUpdateVersion) => {
    if (get().deferredAppUpdateVersion === deferredAppUpdateVersion) return;
    set({ deferredAppUpdateVersion });
  },

  applySwUpdateNow: () => {
    const worker = get().swUpdate?.waitingWorker;
    if (worker) {
      worker.postMessage({ type: 'SKIP_WAITING' });
    }
    set({ swUpdate: null, deferredAppUpdateVersion: null });
    if (typeof window !== 'undefined') {
      window.setTimeout(() => window.location.reload(), 250);
    }
  },
}));
