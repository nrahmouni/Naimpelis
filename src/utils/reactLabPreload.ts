let preloaded = false;

export function preloadReactLab(): void {
  if (preloaded || typeof window === 'undefined') return;
  preloaded = true;
  void import('../features/react-lab/ReactLabPage').catch(() => {
    preloaded = false;
  });
}

export function scheduleReactLabIdlePreload(): () => void {
  if (typeof window === 'undefined') return () => {};
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (typeof win.requestIdleCallback === 'function') {
    const id = win.requestIdleCallback(() => preloadReactLab(), { timeout: 3500 });
    return () => win.cancelIdleCallback?.(id);
  }
  const timer = window.setTimeout(() => preloadReactLab(), 2600);
  return () => window.clearTimeout(timer);
}
