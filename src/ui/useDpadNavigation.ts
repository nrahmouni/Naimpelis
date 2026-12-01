import { useEffect } from 'react';

interface UseDpadOptions {
  readonly isOverlayOpen: boolean;
  readonly onEscape: () => void;
  readonly onFocusSearch: () => void;
  readonly onZapChannel?: (direction: 1 | -1) => void;
}

type Direction = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

function getFocusableElements(): HTMLElement[] {
  if (typeof document === 'undefined') return [];
  const raw = Array.from(
    document.querySelectorAll<HTMLElement>('[data-focusable="true"]:not([disabled])')
  );
  return raw.filter((el) => {
    if (el.getAttribute('aria-hidden') === 'true') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
}

function findNextSpatialTarget(current: HTMLElement | null, dir: Direction): HTMLElement | null {
  const candidates = getFocusableElements();
  if (candidates.length === 0) return null;
  if (!current || !candidates.includes(current)) {
    return candidates[0];
  }

  const curRect = current.getBoundingClientRect();
  const cx = curRect.left + curRect.width / 2;
  const cy = curRect.top + curRect.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const el of candidates) {
    if (el === current) continue;
    const r = el.getBoundingClientRect();
    const tx = r.left + r.width / 2;
    const ty = r.top + r.height / 2;
    const dx = tx - cx;
    const dy = ty - cy;

    let valid = false;
    let primary = 0;
    let orthogonal = 0;

    if (dir === 'ArrowRight') {
      valid = dx > 8;
      primary = dx;
      orthogonal = Math.abs(dy);
    } else if (dir === 'ArrowLeft') {
      valid = dx < -8;
      primary = -dx;
      orthogonal = Math.abs(dy);
    } else if (dir === 'ArrowDown') {
      valid = dy > 8;
      primary = dy;
      orthogonal = Math.abs(dx);
    } else if (dir === 'ArrowUp') {
      valid = dy < -8;
      primary = -dy;
      orthogonal = Math.abs(dx);
    }

    if (!valid) continue;
    const score = primary + orthogonal * 2.4;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

export function useDpadNavigation(opts: UseDpadOptions): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement as HTMLElement | null;
      const isTextInput =
        active?.tagName === 'INPUT' ||
        active?.tagName === 'TEXTAREA' ||
        active?.isContentEditable;

      if (e.key === '/' && !isTextInput && !opts.isOverlayOpen) {
        e.preventDefault();
        opts.onFocusSearch();
        return;
      }

      if (e.key === 'Escape' || (e.key === 'Backspace' && !isTextInput)) {
        if (opts.isOverlayOpen) {
          e.preventDefault();
          opts.onEscape();
        }
        return;
      }

      if (opts.onZapChannel && (e.key === 'PageUp' || e.key === 'ChannelUp')) {
        e.preventDefault();
        opts.onZapChannel(-1);
        return;
      }

      if (opts.onZapChannel && (e.key === 'PageDown' || e.key === 'ChannelDown')) {
        e.preventDefault();
        opts.onZapChannel(1);
        return;
      }

      if (
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight'
      ) {
        if (isTextInput && e.key !== 'ArrowDown') return;
        const next = findNextSpatialTarget(active, e.key);
        if (next) {
          e.preventDefault();
          next.focus({ preventScroll: false });
          next.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        }
        return;
      }

      if (e.key === 'Enter' && active?.getAttribute('data-focusable') === 'true' && active.tagName !== 'BUTTON') {
        e.preventDefault();
        active.click();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [opts]);
}
