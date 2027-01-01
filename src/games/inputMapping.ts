/**
 * Mapeo centralizado de teclado/mandos para los juegos (Oleada 8 · mejora 78).
 *
 * Convención única de entrada para todos los stages:
 *
 * | Acción                    | Teclas                                   |
 * |---------------------------|------------------------------------------|
 * | `up` / `down` / `left` / `right` | Flechas + WASD                    |
 * | `action` (disparar/saltar/servir J1) | Espacio                     |
 * | `pause`                   | P                                        |
 * | `close`                   | Escape                                   |
 * | `restart`                 | R                                        |
 * | `curveLeft` / `curveRight` (efecto del tiro) | Q / E          |
 * | `style1` / `style2` / `style3` (selector de estilo) | 1 / 2 / 3 |
 *
 * Además expone acciones por jugador 2 para juegos locales 1v1:
 * `p2up/p2down/p2left/p2right` (I/K/J/L) y `p2action` (Enter).
 *
 * `useGameInput(handlers)` normaliza el KeyboardEvent (usa `event.code` cuando está
 * disponible, con fallback a `event.key` lowercase) y llama a los callbacks
 * `onPress(action)` / `onRelease(action)`. El juego puede personalizar qué acciones
 * reciben `preventDefault` (por defecto: flechas, espacio y Enter).
 */
import { useEffect, useRef } from 'react';

export type GameInputAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'action'
  | 'pause'
  | 'close'
  | 'restart'
  | 'curveLeft'
  | 'curveRight'
  | 'style1'
  | 'style2'
  | 'style3'
  | 'p2up'
  | 'p2down'
  | 'p2left'
  | 'p2right'
  | 'p2action';

/** Acciones cuyo KeyEvent recibe preventDefault por defecto (evitan scroll). */
const PREVENT_DEFAULT_ACTIONS: ReadonlySet<GameInputAction> = new Set<GameInputAction>([
  'up',
  'down',
  'left',
  'right',
  'action',
  'p2action',
]);

const KEY_CODE_MAP: Readonly<Record<string, GameInputAction>> = Object.freeze({
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'action',
  KeyP: 'pause',
  Escape: 'close',
  KeyR: 'restart',
  KeyQ: 'curveLeft',
  KeyE: 'curveRight',
  Digit1: 'style1',
  Digit2: 'style2',
  Digit3: 'style3',
  KeyI: 'p2up',
  KeyK: 'p2down',
  KeyJ: 'p2left',
  KeyL: 'p2right',
  Enter: 'p2action',
  NumpadEnter: 'p2action',
});

/** Mapa alternativo por `event.key` (lowercase) para teclados sin `code`. */
const KEY_VALUE_MAP: Readonly<Record<string, GameInputAction>> = Object.freeze({
  arrowup: 'up',
  w: 'up',
  arrowdown: 'down',
  s: 'down',
  arrowleft: 'left',
  a: 'left',
  arrowright: 'right',
  d: 'right',
  ' ': 'action',
  spacebar: 'action',
  p: 'pause',
  escape: 'close',
  r: 'restart',
  q: 'curveLeft',
  e: 'curveRight',
  '1': 'style1',
  '2': 'style2',
  '3': 'style3',
  i: 'p2up',
  k: 'p2down',
  j: 'p2left',
  l: 'p2right',
  enter: 'p2action',
});

/** Resuelve la acción de un KeyboardEvent; null si la tecla no está mapeada. */
export function resolveGameInputAction(event: KeyboardEvent): GameInputAction | null {
  if (event.code && KEY_CODE_MAP[event.code]) return KEY_CODE_MAP[event.code];
  if (event.key) {
    const normalized = event.key.toLowerCase();
    if (KEY_VALUE_MAP[normalized]) return KEY_VALUE_MAP[normalized];
  }
  return null;
}

export interface UseGameInputHandlers {
  onPress?: (action: GameInputAction, event: KeyboardEvent) => void;
  onRelease?: (action: GameInputAction, event: KeyboardEvent) => void;
  /** Si la acción debe recibir preventDefault (por defecto: flechas y espacio). */
  shouldPreventDefault?: (action: GameInputAction) => boolean;
  /** Desactiva el listener (p.ej. cuando hay un modal abierto). */
  enabled?: boolean;
}

/**
 * Hook que normaliza keydown/keyup del juego hacia el mapeo central.
 * Los handlers se leen por ref, así el efecto no se re-suscribe en cada render.
 */
export function useGameInput(handlers: UseGameInputHandlers): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const enabled = handlers.enabled !== false;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const onKeyDown = (event: KeyboardEvent) => {
      // No interceptar mientras se escribe en inputs/textareas/contenteditable.
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const action = resolveGameInputAction(event);
      if (!action) return;
      const shouldPrevent =
        handlersRef.current.shouldPreventDefault?.(action) ?? PREVENT_DEFAULT_ACTIONS.has(action);
      if (shouldPrevent) event.preventDefault();
      handlersRef.current.onPress?.(action, event);
    };

    const onKeyUp = (event: KeyboardEvent) => {
      const action = resolveGameInputAction(event);
      if (!action) return;
      handlersRef.current.onRelease?.(action, event);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [enabled]);
}