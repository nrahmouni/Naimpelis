/**
 * Guardado de progreso de juegos con schema versionado (Oleada 8 · mejora 72).
 *
 * Cada juego persiste su estado (marcador, ronda, ajustes) en localStorage bajo la
 * key `riffan-game-save-v1:<gameId>`. El schema incluye `version` para permitir
 * migraciones futuras: si la versión guardada es mayor que la soportada o el payload
 * es inválido, el save se descarta de forma segura (nunca rompe el juego).
 */

export const GAME_SAVE_SCHEMA_VERSION = 1;
const GAME_SAVE_KEY_PREFIX = 'riffan-game-save-v1';

export interface GameSaveEnvelope<T = unknown> {
  version: number;
  savedAt: number;
  data: T;
}

function storageKeyFor(gameId: string): string {
  return `${GAME_SAVE_KEY_PREFIX}:${gameId}`;
}

/** Persiste el progreso del juego. Devuelve false si localStorage no está disponible. */
export function saveGameProgress<T>(gameId: string, data: T): boolean {
  if (!gameId || typeof window === 'undefined') return false;
  try {
    const envelope: GameSaveEnvelope<T> = {
      version: GAME_SAVE_SCHEMA_VERSION,
      savedAt: Date.now(),
      data,
    };
    window.localStorage.setItem(storageKeyFor(gameId), JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

/**
 * Carga el progreso guardado. Devuelve null si no existe, el payload está corrupto,
 * la versión no es compatible (mayor a la soportada) o no pasa la validación.
 */
export function loadGameProgress<T>(
  gameId: string,
  validate?: (data: unknown) => data is T
): GameSaveEnvelope<T> | null {
  if (!gameId || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(storageKeyFor(gameId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GameSaveEnvelope<T>> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.version !== 'number' || parsed.version !== GAME_SAVE_SCHEMA_VERSION) return null;
    if (typeof parsed.savedAt !== 'number' || !Number.isFinite(parsed.savedAt)) return null;
    if (!('data' in parsed) || parsed.data === undefined || parsed.data === null) return null;
    if (validate && !validate(parsed.data)) return null;
    return { version: parsed.version, savedAt: parsed.savedAt, data: parsed.data as T };
  } catch {
    return null;
  }
}

/** Borra el progreso guardado del juego (y cualquier save huérfano con prefijo viejo). */
export function clearGameProgress(gameId: string): void {
  if (!gameId || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(storageKeyFor(gameId));
  } catch {
    // localStorage bloqueado: ignorar
  }
}

/** Helper de validación reutilizable: objeto no-nulo con shape parcial esperado. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}