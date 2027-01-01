/**
 * Récords locales por juego (Oleada 8 · mejora 77).
 *
 * Guarda hasta 10 entradas por juego en localStorage bajo la key
 * `riffan-leaderboard-v1:<gameId>`. Todas las funciones son tolerantes a fallos
 * de storage (modo privado, cuota llena) y devuelven estructuras seguras.
 */

export const LEADERBOARD_MAX_ENTRIES = 10;
const LEADERBOARD_KEY_PREFIX = 'riffan-leaderboard-v1';

export interface LeaderboardEntry {
  score: number;
  date: number;
  player?: string;
}

function storageKeyFor(gameId: string): string {
  return `${LEADERBOARD_KEY_PREFIX}:${gameId}`;
}

function sanitizeEntry(raw: unknown): LeaderboardEntry | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.score !== 'number' || !Number.isFinite(obj.score)) return null;
  if (typeof obj.date !== 'number' || !Number.isFinite(obj.date)) return null;
  const entry: LeaderboardEntry = { score: obj.score, date: obj.date };
  if (typeof obj.player === 'string' && obj.player.trim()) {
    entry.player = obj.player.trim().slice(0, 24);
  }
  return entry;
}

/** Devuelve las 10 mejores entradas del juego ordenadas por score descendente. */
export function getLeaderboard(gameId: string): LeaderboardEntry[] {
  if (!gameId || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(storageKeyFor(gameId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const entries = parsed
      .map(sanitizeEntry)
      .filter((e): e is LeaderboardEntry => e !== null)
      .sort((a, b) => b.score - a.score || a.date - b.date)
      .slice(0, LEADERBOARD_MAX_ENTRIES);
    return entries;
  } catch {
    return [];
  }
}

/**
 * Registra una puntuación. Devuelve true si entró en el top 10 (o la tabla quedó
 * vacía), false si no mejoró el récord o falló el storage.
 */
export function submitScore(gameId: string, score: number, player?: string): boolean {
  if (!gameId || typeof window === 'undefined') return false;
  if (!Number.isFinite(score)) return false;
  try {
    const board = getLeaderboard(gameId);
    if (board.length >= LEADERBOARD_MAX_ENTRIES && score <= board[board.length - 1].score) {
      return false;
    }
    const entry: LeaderboardEntry = { score, date: Date.now() };
    if (player && player.trim()) entry.player = player.trim().slice(0, 24);
    const next = [...board, entry].sort((a, b) => b.score - a.score || a.date - b.date).slice(0, LEADERBOARD_MAX_ENTRIES);
    window.localStorage.setItem(storageKeyFor(gameId), JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

/** Reinicia la tabla de récords del juego. */
export function resetLeaderboard(gameId: string): void {
  if (!gameId || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(storageKeyFor(gameId));
  } catch {
    // localStorage bloqueado: ignorar
  }
}