/**
 * Mute global persistente de audio de juegos (Oleada 8 · mejora 75).
 *
 * Implementado como store externo simple (sin dependencias) consumido con
 * `useSyncExternalStore`, de modo que todos los stages de juegos comparten el
 * mismo estado de mute y persiste entre sesiones en localStorage
 * (`riffan-game-mute`).
 */
import { useSyncExternalStore } from 'react';

const MUTE_STORAGE_KEY = 'riffan-game-mute';
const listeners = new Set<() => void>();

let cachedMuted = readMuteFromStorage();
let snapshot = cachedMuted;

function readMuteFromStorage(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function emit(): void {
  snapshot = cachedMuted;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): boolean {
  return snapshot;
}

/** Refresca el estado desde localStorage (p.ej. tras un cambio en otra pestaña). */
export function refreshGameMute(): void {
  cachedMuted = readMuteFromStorage();
  emit();
}

/** Alterna el mute global y lo persiste. */
export function toggleGameMute(): boolean {
  cachedMuted = !cachedMuted;
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, cachedMuted ? '1' : '0');
  } catch {
    // localStorage bloqueado: el mute sigue activo en memoria para esta sesión
  }
  emit();
  return cachedMuted;
}

/** Fija el mute global (idempotente) y lo persiste. */
export function setGameMuted(muted: boolean): void {
  if (cachedMuted === muted) return;
  cachedMuted = muted;
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // ignorar
  }
  emit();
}

/** Valor actual del mute global fuera de React (para loops de game/audio). */
export function isGameMuted(): boolean {
  return cachedMuted;
}

if (typeof window !== 'undefined') {
  try {
    window.addEventListener('storage', (event) => {
      if (event.key === MUTE_STORAGE_KEY) refreshGameMute();
    });
  } catch {
    // ignorar
  }
}

/** Hook React: estado del mute global persistente compartido por todos los juegos. */
export function useGameAudioMute(): [boolean, () => void] {
  const muted = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const toggle = () => {
    toggleGameMute();
  };
  return [muted, toggle];
}