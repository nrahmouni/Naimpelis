import { useEffect, useRef } from 'react';
import Lenis from 'lenis';
import { clamp } from '../utils/spatialCinemaMath';

export interface HomeScrollMetrics {
  scrollY: number;
  progress: number;
  velocity: number;
}

/**
 * Shared live scroll telemetry mutated outside React render cycles
 * so both HomeHeroStage3D and WorldSpatialStage3D read Lenis inertia & mobile scroll at 60-120 FPS.
 */
export const globalWorldScrollMetrics: HomeScrollMetrics = {
  scrollY: 0,
  progress: 0,
  velocity: 0,
};

export interface UseHomeLenisScrollOptions {
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  contentRef?: React.RefObject<HTMLElement | null>;
  disabled?: boolean;
}

/**
 * Silky physical vertical inertia scrolling via Lenis attached cleanly to the active scroll container.
 * Also syncs native touch scrolling (mobile) so all 3D stages respond uniformly across mobile & desktop.
 */
export function useHomeLenisScroll({
  scrollContainerRef,
  contentRef,
  disabled = false,
}: UseHomeLenisScrollOptions) {
  const scrollStateRef = useRef<HomeScrollMetrics>({
    scrollY: 0,
    progress: 0,
    velocity: 0,
  });

  useEffect(() => {
    if (disabled || typeof window === 'undefined') {
      scrollStateRef.current.velocity = 0;
      globalWorldScrollMetrics.velocity = 0;
      return;
    }

    const wrapperEl = scrollContainerRef?.current || undefined;
    if (!wrapperEl) return;

    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isTouchCoarse =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    const isLiteMode =
      typeof document !== 'undefined' &&
      document.documentElement.getAttribute('data-lite') === 'true';

    const computeHeroSpan = () =>
      Math.max(360, Math.min(720, wrapperEl.clientHeight * 0.85 || 520));

    let lastNativeScrollTop = wrapperEl.scrollTop || 0;
    let lastNativeTs = performance.now();
    let decayTimer: number | null = null;

    const handleNativeScroll = () => {
      const now = performance.now();
      const top = wrapperEl.scrollTop || 0;
      const dtSec = Math.max(0.016, (now - lastNativeTs) * 0.001);
      const nativeVel = clamp((top - lastNativeScrollTop) / (dtSec * 60), -40, 40);
      lastNativeScrollTop = top;
      lastNativeTs = now;

      const progress = clamp(top / computeHeroSpan(), 0, 1);
      scrollStateRef.current.scrollY = top;
      scrollStateRef.current.progress = progress;
      globalWorldScrollMetrics.scrollY = top;
      globalWorldScrollMetrics.progress = progress;

      if (Math.abs(nativeVel) > Math.abs(globalWorldScrollMetrics.velocity) * 0.5) {
        scrollStateRef.current.velocity = nativeVel;
        globalWorldScrollMetrics.velocity = nativeVel;
      }

      if (decayTimer !== null) window.clearTimeout(decayTimer);
      decayTimer = window.setTimeout(() => {
        scrollStateRef.current.velocity = 0;
        globalWorldScrollMetrics.velocity = 0;
      }, 140);
    };

    wrapperEl.addEventListener('scroll', handleNativeScroll, { passive: true });
    handleNativeScroll();

    // Skip Lenis continuous RAF loop on reduced-motion, touch-primary mobile/tablets (syncTouch is false), or lite devices
    if (prefersReduced || isTouchCoarse || isLiteMode) {
      return () => {
        wrapperEl.removeEventListener('scroll', handleNativeScroll);
        if (decayTimer !== null) window.clearTimeout(decayTimer);
        scrollStateRef.current.velocity = 0;
        globalWorldScrollMetrics.velocity = 0;
      };
    }

    const contentEl =
      contentRef?.current || (wrapperEl.firstElementChild as HTMLElement | null) || undefined;

    let lenis: Lenis | null = null;
    let cancelled = false;
    let idleHandle: number | null = null;

    const handleLenisScroll = (instance: Lenis) => {
      const scrollVal = instance.scroll ?? 0;
      const velocityVal = instance.velocity ?? 0;
      const progress = clamp(scrollVal / computeHeroSpan(), 0, 1);
      scrollStateRef.current.scrollY = scrollVal;
      scrollStateRef.current.progress = progress;
      scrollStateRef.current.velocity = velocityVal;

      globalWorldScrollMetrics.scrollY = scrollVal;
      globalWorldScrollMetrics.progress = progress;
      globalWorldScrollMetrics.velocity = velocityVal;
    };

    const initLenis = () => {
      if (cancelled || lenis) return;
      lenis = new Lenis({
        wrapper: wrapperEl,
        content: contentEl,
        eventsTarget: wrapperEl,
        lerp: 0.085,
        smoothWheel: true,
        syncTouch: false,
        wheelMultiplier: 0.95,
        allowNestedScroll: true,
        autoRaf: true,
        autoResize: true,
      });
      lenis.on('scroll', handleLenisScroll);
    };

    if (typeof window.requestIdleCallback === 'function') {
      idleHandle = window.requestIdleCallback(initLenis, { timeout: 600 });
    } else {
      idleHandle = window.setTimeout(initLenis, 120);
    }

    return () => {
      cancelled = true;
      if (idleHandle !== null) {
        if (typeof window.cancelIdleCallback === 'function') {
          window.cancelIdleCallback(idleHandle);
        } else {
          window.clearTimeout(idleHandle);
        }
      }
      if (lenis) {
        lenis.off('scroll', handleLenisScroll);
        lenis.destroy();
        lenis = null;
      }
      wrapperEl.removeEventListener('scroll', handleNativeScroll);
      if (decayTimer !== null) window.clearTimeout(decayTimer);
      scrollStateRef.current.velocity = 0;
      globalWorldScrollMetrics.velocity = 0;
    };
  }, [scrollContainerRef, contentRef, disabled]);

  return scrollStateRef;
}
