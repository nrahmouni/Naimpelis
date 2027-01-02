/**
 * Pausa automática al cambiar de pestaña (Oleada 8 · mejora 76).
 *
 * Expone `documentHiddenRef` (true cuando `document.hidden`) que los game loops
 * de requestAnimationFrame pueden consultar sin provocar re-renders, y opcionalmente
 * ejecuta `onVisibilityChange(hidden)` en cada cambio para pausar/reanudar audio
 * u otros efectos. El listener se registra una sola vez a nivel de módulo.
 */
import { useEffect, useRef } from 'react';

export const documentHiddenRef: { current: boolean } = {
  current: typeof document !== 'undefined' ? document.hidden : false,
};

type VisibilityListener = (hidden: boolean) => void;
const listeners = new Set<VisibilityListener>();

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    const hidden = document.hidden;
    documentHiddenRef.current = hidden;
    listeners.forEach((listener) => {
      try {
        listener(hidden);
      } catch {
        // un listener roto no debe romper el resto
      }
    });
  });
}

export interface UseGamePageVisibilityOptions {
  /** Callback invocado con `true` al ocultar la pestaña y `false` al volver. */
  onVisibilityChange?: (hidden: boolean) => void;
}

/**
 * Hook para stages de juegos: mantiene `documentHiddenRef` sincronizado y registra
 * un callback opcional de pausa/reanudación. Devuelve el ref por conveniencia.
 *
 * ```ts
 * const hiddenRef = useGamePageVisibility({
 *   onVisibilityChange: (hidden) => { if (hidden) audio.pauseAll(); },
 * });
 * // dentro del rAF loop: if (hiddenRef.current) { lastTs = performance.now(); raf = requestAnimationFrame(tick); return; }
 * ```
 */
export function useGamePageVisibility(
  options: UseGamePageVisibilityOptions = {}
): { current: boolean } {
  const { onVisibilityChange } = options;
  const callbackRef = useRef(onVisibilityChange);
  callbackRef.current = onVisibilityChange;

  useEffect(() => {
    const listener: VisibilityListener = (hidden) => {
      callbackRef.current?.(hidden);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return documentHiddenRef;
}