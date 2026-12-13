export interface ActionToastPayload {
  id: string;
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
  durationMs?: number;
}

export const ACTION_TOAST_EVENT = 'rtv:action-toast';

export function showActionToast(
  input: Omit<ActionToastPayload, 'id'>
): void {
  if (typeof window === 'undefined') return;
  const payload: ActionToastPayload = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    durationMs: 4000,
    ...input,
  };
  window.dispatchEvent(
    new CustomEvent<ActionToastPayload>(ACTION_TOAST_EVENT, { detail: payload })
  );
}
