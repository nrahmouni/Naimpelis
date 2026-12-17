import { useEffect, useRef } from 'react';

export function setVisibilityAwareInterval(
  callback: () => void,
  intervalMs: number
): () => void {
  const safeMs = Math.max(50, intervalMs);
  let lastRunAt = Date.now();
  let timerId: ReturnType<typeof setInterval> | null = null;
  let disposed = false;

  const isVisible = (): boolean =>
    typeof document === 'undefined' || document.visibilityState !== 'hidden';

  const startTimer = () => {
    if (disposed || timerId !== null || !isVisible()) return;
    timerId = setInterval(() => {
      if (!isVisible()) return;
      lastRunAt = Date.now();
      callback();
    }, safeMs);
  };

  const stopTimer = () => {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  };

  const onVisibilityChange = () => {
    if (disposed) return;
    if (isVisible()) {
      const elapsed = Date.now() - lastRunAt;
      if (elapsed >= safeMs) {
        lastRunAt = Date.now();
        callback();
      }
      startTimer();
    } else {
      stopTimer();
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
  startTimer();

  return () => {
    disposed = true;
    stopTimer();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
  };
}

export function useVisibilityInterval(
  callback: () => void,
  delayMs: number | null,
  immediate = false
): void {
  const savedCallback = useRef(callback);

  useEffect(() => {
    savedCallback.current = callback;
  }, [callback]);

  useEffect(() => {
    if (delayMs === null || delayMs <= 0) return;
    if (immediate && (typeof document === 'undefined' || document.visibilityState !== 'hidden')) {
      savedCallback.current();
    }
    return setVisibilityAwareInterval(() => {
      savedCallback.current();
    }, delayMs);
  }, [delayMs, immediate]);
}
