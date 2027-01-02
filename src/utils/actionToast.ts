/**
 * @module actionToast
 * @description MEJORA 44 — bus único de toasts de la app (AppStatusToasts).
 * Unifica los tres registros (éxito / error / info) con estilo consistente y
 * acción opcional ("Deshacer" o la que se quiera) vía `onAction`.
 *
 * `onUndo` sigue soportado por compatibilidad: si viene solo `onUndo`, se
 * normaliza a `onAction` con el label "Deshacer".
 */

export type ActionToastTone = 'success' | 'error' | 'info';

export interface ActionToastPayload {
  id: string;
  message: string;
  /** Variante visual: éxito (verde + check), error (rojo + alerta) o info (neutro). */
  tone?: ActionToastTone;
  /** Label del botón de acción (p. ej. "Deshacer"). Si solo viene onAction, se usa un label genérico. */
  actionLabel?: string;
  /** Callback del botón de acción (undo, reintentar, abrir...). */
  onAction?: () => void;
  /** Compatibilidad: atajo previo de undo. Se normaliza a tone 'success' + onAction. */
  undoLabel?: string;
  onUndo?: () => void;
  durationMs?: number;
}

export const ACTION_TOAST_EVENT = 'rtv:action-toast';

let toastSeq = 0;

function buildPayload(input: Omit<ActionToastPayload, 'id'>): ActionToastPayload {
  toastSeq += 1;
  return {
    id: `${Date.now()}-${toastSeq}-${Math.random().toString(36).slice(2, 6)}`,
    durationMs: 4000,
    ...input,
    // Normalización de compatibilidad onUndo -> onAction.
    onAction:
      input.onAction ??
      input.onUndo,
    tone: input.tone ?? (input.onUndo || input.onAction ? 'success' : 'info'),
    actionLabel: input.actionLabel ?? input.undoLabel,
  };
}

/** Muestra un toast neutro (info). */
export function showActionToast(input: Omit<ActionToastPayload, 'id'>): void {
  if (typeof window === 'undefined') return;
  const payload = buildPayload({ ...input, tone: input.tone ?? 'info' });
  window.dispatchEvent(
    new CustomEvent<ActionToastPayload>(ACTION_TOAST_EVENT, { detail: payload })
  );
}

/** Toast de éxito con acción opcional (p. ej. Deshacer). */
export function showSuccessToast(
  message: string,
  options?: { actionLabel?: string; onAction?: () => void; durationMs?: number }
): void {
  if (typeof window === 'undefined') return;
  const payload = buildPayload({ message, tone: 'success', ...options });
  window.dispatchEvent(
    new CustomEvent<ActionToastPayload>(ACTION_TOAST_EVENT, { detail: payload })
  );
}

/** Toast de error con acción opcional (p. ej. Reintentar). */
export function showErrorToast(
  message: string,
  options?: { actionLabel?: string; onAction?: () => void; durationMs?: number }
): void {
  if (typeof window === 'undefined') return;
  const payload = buildPayload({ message, tone: 'error', durationMs: 5200, ...options });
  window.dispatchEvent(
    new CustomEvent<ActionToastPayload>(ACTION_TOAST_EVENT, { detail: payload })
  );
}