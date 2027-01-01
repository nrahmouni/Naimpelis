import { useCallback, useEffect, useRef } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react';

export interface UseRailKeyboardNavOptions {
  /** Human-readable rail name, used to build accessible labels/announcements. */
  railLabel?: string;
  /**
   * Enter/activation handler. Receives the first or last card depending on
   * scroll position. When omitted, Enter falls back to clicking the closest
   * card (or the first card when the rail container itself is focused).
   */
  onOpenFirst?: (position: 'first' | 'last') => void;
  /** Scroll one viewport-width step (default ~0.85 × clientWidth). */
  pageFraction?: number;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function smoothBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth';
}

function getFocusableCards(el: HTMLElement): HTMLElement[] {
  return Array.from(
    el.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], [data-tv-focusable="true"], [tabindex]:not([tabindex="-1"])'
    )
  ).filter((node) => node.offsetParent !== null);
}

/**
 * Mejora 49 — Shared keyboard navigation for horizontal rails/grids.
 *
 * Returns props to spread on the scrollable rail container:
 *  - The container is focusable (tabIndex=0, role=region, aria-label).
 *  - ArrowLeft / ArrowRight scroll exactly one page.
 *  - Home / End jump to the first / last card.
 *  - Enter opens the first (or last, when scrolled to the end) card.
 *
 * Native behavior is preserved: arrow keys only act while the rail container
 * itself has focus (children handle their own focus movement via useFocusManager).
 */
export function useRailKeyboardNav<T extends HTMLElement = HTMLDivElement>(
  options: UseRailKeyboardNavOptions = {}
) {
  const { railLabel, onOpenFirst, pageFraction = 0.85 } = options;
  const ref = useRef<T | null>(null);

  const scrollPage = useCallback(
    (direction: -1 | 1) => {
      const el = ref.current;
      if (!el) return;
      const step = Math.max(200, Math.round(el.clientWidth * pageFraction));
      el.scrollBy({ left: direction * step, behavior: smoothBehavior() });
    },
    [pageFraction]
  );

  const scrollToEdge = useCallback((position: 'first' | 'last') => {
    const el = ref.current;
    if (!el) return;
    if (position === 'first') {
      el.scrollTo({ left: 0, behavior: smoothBehavior() });
      return;
    }
    el.scrollTo({ left: el.scrollWidth, behavior: smoothBehavior() });
  }, []);

  const activateCard = useCallback(
    (position: 'first' | 'last') => {
      const el = ref.current;
      if (!el) return;
      if (onOpenFirst) {
        onOpenFirst(position);
        return;
      }
      const cards = getFocusableCards(el);
      if (cards.length === 0) return;
      const target = position === 'last' ? cards[cards.length - 1] : cards[0];
      target.focus({ preventScroll: false });
      target.click();
    },
    [onOpenFirst]
  );

  const isAtEnd = useCallback((): boolean => {
    const el = ref.current;
    if (!el) return false;
    return el.scrollLeft + el.clientWidth >= el.scrollWidth - 16;
  }, []);

  const onKeyDown = useCallback(
    (event: ReactKeyboardEvent<T>) => {
      // Only act when the rail container itself is the focused element so
      // inner cards keep their native/spotlight arrow behavior.
      if (event.target !== event.currentTarget) return;
      switch (event.key) {
        case 'ArrowRight':
          event.preventDefault();
          scrollPage(1);
          break;
        case 'ArrowLeft':
          event.preventDefault();
          scrollPage(-1);
          break;
        case 'Home':
          event.preventDefault();
          scrollToEdge('first');
          break;
        case 'End':
          event.preventDefault();
          scrollToEdge('last');
          break;
        case 'Enter':
        case ' ':
          event.preventDefault();
          activateCard(isAtEnd() ? 'last' : 'first');
          break;
        default:
          break;
      }
    },
    [activateCard, isAtEnd, scrollToEdge, scrollPage]
  );

  // Keep the accessible label fresh if the rail content changes.
  useEffect(() => {
    const el = ref.current;
    if (el && railLabel) el.setAttribute('aria-label', railLabel);
  }, [railLabel]);

  return {
    ref,
    ariaLabel: railLabel,
    handleKeyDown: onKeyDown,
    scrollPage,
    scrollToEdge,
    activateCard,
    props: {
      ref,
      role: 'region' as const,
      tabIndex: 0,
      'aria-label': railLabel,
      onKeyDown,
    },
  };
}