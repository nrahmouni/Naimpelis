/**
 * @module viewTransition
 * @description Progressive-enhancement wrapper around the native View Transitions API
 * for crisp GPU-composited tab/world transitions (falls back synchronously when unsupported
 * or when prefers-reduced-motion is enabled).
 */
export function runViewTransition(update: () => void, reducedMotion = false): void {
  if (reducedMotion || typeof document === 'undefined') {
    update();
    return;
  }
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> };
  };
  if (typeof doc.startViewTransition !== 'function') {
    update();
    return;
  }
  try {
    doc.startViewTransition(() => {
      update();
    });
  } catch {
    update();
  }
}
