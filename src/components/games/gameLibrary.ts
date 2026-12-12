/** Device-local game discovery preferences. Opening a game does not imply a saved match. */
export interface GameLibrary {
  favorites: string[];
  recent: string[];
}

const STORAGE_KEY = 'riffan:game-library:v1';
const MAX_RECENT = 8;
const MAX_FAVORITES = 100;

function normalizeIds(value: unknown, limit: number): string[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((id): id is string => typeof id === 'string' && /^[a-z0-9_-]{1,64}$/.test(id)))].slice(0, limit)
    : [];
}

export function parseGameLibrary(raw: string | null): GameLibrary {
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    return { favorites: normalizeIds(parsed?.favorites, MAX_FAVORITES), recent: normalizeIds(parsed?.recent, MAX_RECENT) };
  } catch {
    return { favorites: [], recent: [] };
  }
}

export function recordGameOpen(library: GameLibrary, id: string): GameLibrary {
  return { ...library, recent: normalizeIds([id, ...library.recent], MAX_RECENT) };
}

export function toggleGameFavorite(library: GameLibrary, id: string): GameLibrary {
  return { ...library, favorites: library.favorites.includes(id)
    ? library.favorites.filter((favorite) => favorite !== id)
    : normalizeIds([id, ...library.favorites], MAX_FAVORITES) };
}

export function loadGameLibrary(): GameLibrary {
  try { return parseGameLibrary(localStorage.getItem(STORAGE_KEY)); }
  catch { return parseGameLibrary(null); }
}

export function saveGameLibrary(library: GameLibrary): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(library)); }
  catch { /* Storage can be disabled or full. Keep the current in-memory state. */ }
}
