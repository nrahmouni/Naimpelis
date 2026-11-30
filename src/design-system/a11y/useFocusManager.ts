import { useCallback, useEffect, type RefObject } from 'react';

export interface UseFocusManagerOptions {
  containerRef: RefObject<HTMLElement | null>;
  enabled?: boolean;
  selector?: string;
  orientation?: 'horizontal' | 'vertical' | 'grid';
  loop?: boolean;
  onEscape?: () => void;
}

/**
 * Spatial keyboard / D-pad / gamepad focus manager across Rails, Sidebars, and 10-foot grids.
 * Preserves existing native focus behavior when modifier keys or text inputs are active.
 */
export function useFocusManager({
  containerRef,
  enabled = true,
  selector = '[data-tv-focusable="true"], button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
  orientation = 'grid',
  loop = false,
  onEscape,
}: UseFocusManagerOptions): { focusFirst: () => void } {
  const getItems = useCallback((): HTMLElement[] => {
    const root = containerRef.current;
    if (!root) return [];
    return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(
      (el) => el.offsetParent !== null && !el.hasAttribute('disabled')
    );
  }, [containerRef, selector]);

  const focusFirst = useCallback(() => {
    const items = getItems();
    if (items.length > 0) {
      items[0].focus({ preventScroll: false });
    }
  }, [getItems]);

  useEffect(() => {
    if (!enabled) return;
    const root = containerRef.current;
    if (!root) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        if (e.key === 'Escape' && onEscape) {
          onEscape();
        }
        return;
      }

      if (e.key === 'Escape' && onEscape) {
        e.preventDefault();
        onEscape();
        return;
      }

      const isArrow =
        e.key === 'ArrowRight' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowUp';
      if (!isArrow) return;

      const items = getItems();
      if (items.length === 0) return;

      const currentIndex = items.findIndex(
        (el) => el === document.activeElement || el.contains(document.activeElement)
      );
      if (currentIndex === -1) return;

      if (orientation === 'horizontal' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        e.preventDefault();
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const nextIdx = loop
          ? (currentIndex + delta + items.length) % items.length
          : Math.max(0, Math.min(items.length - 1, currentIndex + delta));
        items[nextIdx]?.focus({ preventScroll: false });
        items[nextIdx]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        return;
      }

      if (orientation === 'vertical' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx = loop
          ? (currentIndex + delta + items.length) % items.length
          : Math.max(0, Math.min(items.length - 1, currentIndex + delta));
        items[nextIdx]?.focus({ preventScroll: false });
        items[nextIdx]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        return;
      }

      if (orientation === 'grid') {
        const curRect = items[currentIndex].getBoundingClientRect();
        const curCx = curRect.left + curRect.width / 2;
        const curCy = curRect.top + curRect.height / 2;

        let best: { el: HTMLElement; score: number } | null = null;
        for (let i = 0; i < items.length; i += 1) {
          if (i === currentIndex) continue;
          const el = items[i];
          const r = el.getBoundingClientRect();
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          const dx = cx - curCx;
          const dy = cy - curCy;

          const validDir =
            (e.key === 'ArrowRight' && dx > 8 && Math.abs(dy) < curRect.height * 1.35) ||
            (e.key === 'ArrowLeft' && dx < -8 && Math.abs(dy) < curRect.height * 1.35) ||
            (e.key === 'ArrowDown' && dy > 8) ||
            (e.key === 'ArrowUp' && dy < -8);
          if (!validDir) continue;

          const primaryDist =
            e.key === 'ArrowRight' || e.key === 'ArrowLeft' ? Math.abs(dx) : Math.abs(dy);
          const orthoDist =
            e.key === 'ArrowRight' || e.key === 'ArrowLeft' ? Math.abs(dy) : Math.abs(dx);
          const score = primaryDist + orthoDist * 2.4;
          if (!best || score < best.score) {
            best = { el, score };
          }
        }

        if (best) {
          e.preventDefault();
          best.el.focus({ preventScroll: false });
          best.el.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        }
      }
    };

    root.addEventListener('keydown', handleKeyDown);
    return () => root.removeEventListener('keydown', handleKeyDown);
  }, [containerRef, enabled, getItems, loop, onEscape, orientation]);

  return { focusFirst };
}
