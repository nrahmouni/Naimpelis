import { useEffect, useRef } from 'react';
import { shouldPauseWebGLRender } from '../utils/spatialCinemaMath';

export interface UseWebGLGpuLifecycleOptions {
  containerRef: React.RefObject<HTMLElement | null>;
  isVideoPlayerOpen?: boolean;
  intersectionThreshold?: number;
  onPauseChange?: (paused: boolean) => void;
}

/**
 * Automatically pauses WebGL requestAnimationFrame loops whenever:
 * - The video player opens (prop or body class `rtv-video-playing` / `data-video-active="true"`)
 * - The WebGL canvas scrolls out of the viewport (IntersectionObserver)
 * - The browser tab becomes hidden (visibilitychange)
 */
export function useWebGLGpuLifecycle({
  containerRef,
  isVideoPlayerOpen = false,
  intersectionThreshold = 0.02,
  onPauseChange,
}: UseWebGLGpuLifecycleOptions) {
  const pausedRef = useRef<boolean>(false);
  const stateRef = useRef({
    isDocumentHidden: typeof document !== 'undefined' ? document.hidden : false,
    isOutOfViewport: false,
    isVideoPlayerOpen: Boolean(isVideoPlayerOpen),
  });
  const callbackRef = useRef(onPauseChange);
  callbackRef.current = onPauseChange;

  const evaluate = () => {
    const bodyVideoActive =
      typeof document !== 'undefined' &&
      (document.body.classList.contains('rtv-video-playing') ||
        document.body.getAttribute('data-video-active') === 'true');
    const nextPaused = shouldPauseWebGLRender({
      isDocumentHidden: stateRef.current.isDocumentHidden,
      isOutOfViewport: stateRef.current.isOutOfViewport,
      isVideoPlayerOpen: stateRef.current.isVideoPlayerOpen || bodyVideoActive,
    });

    if (containerRef.current) {
      containerRef.current.setAttribute('data-webgl-paused', nextPaused ? 'true' : 'false');
    }

    if (pausedRef.current !== nextPaused) {
      pausedRef.current = nextPaused;
      callbackRef.current?.(nextPaused);
    }
  };

  useEffect(() => {
    stateRef.current.isVideoPlayerOpen = Boolean(isVideoPlayerOpen);
    evaluate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVideoPlayerOpen]);

  useEffect(() => {
    const el = containerRef.current;
    if (el) {
      el.setAttribute('data-webgl-paused', pausedRef.current ? 'true' : 'false');
    }

    const handleVisibility = () => {
      stateRef.current.isDocumentHidden = typeof document !== 'undefined' ? document.hidden : false;
      evaluate();
    };

    let io: IntersectionObserver | null = null;
    if (el && typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          stateRef.current.isOutOfViewport = !entry.isIntersecting && entry.intersectionRatio <= 0;
          evaluate();
        },
        { threshold: [0, intersectionThreshold] }
      );
      io.observe(el);
    }

    let bodyObserver: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
      bodyObserver = new MutationObserver(() => {
        evaluate();
      });
      bodyObserver.observe(document.body, {
        attributes: true,
        attributeFilter: ['class', 'data-video-active'],
      });
    }

    document.addEventListener('visibilitychange', handleVisibility);
    evaluate();

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      io?.disconnect();
      bodyObserver?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerRef, intersectionThreshold]);

  return pausedRef;
}
