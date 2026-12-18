/**
 * @module CineSmoothScroll
 * @description Mounts Lenis smooth inertia scroll on the active Cine scroll container.
 * Automatically disables itself when modals/players suspend scrolling, on touch-coarse
 * mobile viewports, in lite mode, or when prefers-reduced-motion is enabled.
 */
import { useEffect } from 'react';
import Lenis from 'lenis';
import { useCineStore } from '../../core/cine/useCineStore';

function findNearestScrollableAncestor(node: HTMLElement | null): HTMLElement | null {
  let current: HTMLElement | null = node?.parentElement || null;
  while (current && current !== document.body && current !== document.documentElement) {
    const style = window.getComputedStyle(current);
    if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
      return current;
    }
    current = current.parentElement;
  }
  return null;
}

export function CineSmoothScroll({
  anchorRef,
  disabled = false,
}: {
  anchorRef: React.RefObject<HTMLElement | null>;
  disabled?: boolean;
}) {
  const scrollSuspended = useCineStore((s) => s.scrollSuspended);

  useEffect(() => {
    if (disabled || scrollSuspended || typeof window === 'undefined') return;
    if (document.documentElement.dataset.lite === 'true') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (window.matchMedia('(pointer: coarse)').matches) return;

    const wrapper = findNearestScrollableAncestor(anchorRef.current);
    if (!wrapper) return;
    const content = (wrapper.firstElementChild as HTMLElement | null) || undefined;

    let lenis: Lenis | null = null;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled || lenis) return;
      lenis = new Lenis({
        wrapper,
        content,
        eventsTarget: wrapper,
        lerp: 0.09,
        smoothWheel: true,
        syncTouch: false,
        wheelMultiplier: 0.96,
        allowNestedScroll: true,
        autoRaf: true,
        autoResize: true,
      });
    }, 80);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (lenis) {
        lenis.destroy();
        lenis = null;
      }
    };
  }, [anchorRef, disabled, scrollSuspended]);

  return null;
}
