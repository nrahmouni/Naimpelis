import type { CloudSavedRoom, VideoState } from '../types';

export type MobileNavTab =
  | 'home'
  | 'movies'
  | 'sports'
  | 'tdt'
  | 'youtube'
  | 'games'
  | 'room'
  | 'chat'
  | 'music'
  | 'profile';

export const ROOM_PINS_SESSION_KEY = 'riffan_room_pins_v1';
export const CINEMA_MODE_SESSION_KEY = 'riffan_cinema_mode_v1';
export const SAVED_ROOMS_CACHE_KEY = 'riffan_saved_rooms_cache_v1';

export const INITIAL_VIDEO_STATE: VideoState = {
  mode: 'idle',
  url: '',
  rawSourceUrl: '',
  title: '',
  currentTime: 0,
  isPlaying: false,
  isLive: false,
  tracks: [],
  activeTrackIndex: 0,
  lastUpdated: 0,
};

export function isAbortError(err: unknown): boolean {
  if (!err) return false;
  if (typeof DOMException !== 'undefined' && err instanceof DOMException) {
    return err.name === 'AbortError';
  }
  if (err instanceof Error) {
    return err.name === 'AbortError' || /aborted/i.test(err.message);
  }
  return false;
}

export function checkIsNestedSandboxFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function loadCachedSavedRooms(): CloudSavedRoom[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SAVED_ROOMS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CloudSavedRoom =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as CloudSavedRoom).roomCode === 'string' &&
        typeof (item as CloudSavedRoom).roomName === 'string'
    );
  } catch {
    return [];
  }
}

export function loadSessionRoomPins(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = sessionStorage.getItem(ROOM_PINS_SESSION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) {
        out[k] = v.trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

const VALID_GAME_ALIASES: Record<string, string> = {
  chess: 'chess',
  ajedrez: 'chess',
  checkers: 'checkers',
  damas: 'checkers',
  connect4: 'connect4',
  conecta4: 'connect4',
  parchis: 'parchis',
  ludo: 'parchis',
  uno: 'uno',
  pinturillo: 'pinturillo',
  pictionary: 'pinturillo',
  pool: 'pool',
  pool8: 'pool',
  billar: 'pool',
  chapas: 'chapas',
  futbolchapas: 'chapas',
  headsoccer: 'headsoccer',
  poker: 'poker',
  blackjack: 'blackjack',
  racing: 'racing',
  racing3d: 'racing',
  motion: 'motion',
  bowling: 'bowling',
  tennis: 'tennis',
  boxing: 'boxing',
  darts: 'darts',
  shooter: 'shooter',
  runner: 'runner',
};

export function normalizeDeepLinkGameType(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = String(raw).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!cleaned) return null;
  return VALID_GAME_ALIASES[cleaned] ?? cleaned;
}
