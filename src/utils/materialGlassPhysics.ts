/**
 * @module materialGlassPhysics
 * @description Lightweight global MaterialGlass / LiquidGlass interaction engine:
 * - Tracks live pointer coordinates (--mg-px, --mg-py) for dynamic Fresnel specular rims.
 * - Drives expressive PressSpring feedback (data-mg-pressing) on pointer down.
 * - Detects true long-press gestures (340ms hold without >10px drag) and activates
 *   an optical caustic lens expansion (data-mg-longpress) + subtle haptic pulse
 *   without interfering with native clicks, scroll, or drag gestures.
 * - Respects prefers-reduced-motion and data-lite="true" mode.
 */

import {
  LONG_PRESS_MENU_EVENT,
  isLongPressMenuEligible,
  type LongPressMenuEventDetail,
} from './longPressActions';

const LONG_PRESS_MS = 360;
const LONG_PRESS_RELEASE_MS = 240;
const CLICK_SUPPRESS_MS = 520;
const MOVE_CANCEL_PX = 10;

const GLASS_TARGET_SELECTOR = [
  'button',
  'a[href]',
  '[role="tab"]',
  '[role="button"]',
  '[role="menuitem"]',
  '[role="switch"]',
  '.rtv-home-world-card',
  '.rtv-match-card',
  '.rtv-channel-row',
  '.rtv-poster-tile',
  '.nc-game-card',
  '.rtv-world-tile',
  '.rtv-track-row',
  '.rtv-episode-card',
  '.rtv-source-list button',
  '.cs-panel',
  '.cs-preset-card',
  '.cs-movie-tile',
  '.cs-output-card',
  '.cs-btn',
  '.cs-pill',
  '.cs-step-btn',
  '.mg-glass',
  '.mg-glass-pill',
  '.rtv-player-control-dock',
  '.rtv-music-player-bar',
  '.rtv-player-osd-actions > button',
  '.rtv-center-transport > button',
].join(',');

function shouldSkipPhysics(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return true;
  if (document.documentElement.dataset.lite === 'true') return true;
  return false;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function findGlassTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest(GLASS_TARGET_SELECTOR);
  if (!(el instanceof HTMLElement)) return null;
  if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') {
    return null;
  }
  return el;
}

function writePointerVars(el: HTMLElement, clientX: number, clientY: number): void {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const px = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
  const py = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
  el.style.setProperty('--mg-px', `${px.toFixed(1)}%`);
  el.style.setProperty('--mg-py', `${py.toFixed(1)}%`);
}

function clearReleaseTimer(timers: WeakMap<HTMLElement, number>, el: HTMLElement): void {
  const existing = timers.get(el);
  if (existing !== undefined) {
    window.clearTimeout(existing);
    timers.delete(el);
  }
}

export function initMaterialGlassPhysics(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let activePressEl: HTMLElement | null = null;
  let activePointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let longPressTimer: number | null = null;
  let suppressClickUntil = 0;
  let hoverEl: HTMLElement | null = null;
  let hoverRaf: number | null = null;
  let lastHoverEvent: { x: number; y: number } | null = null;
  const releaseTimers = new WeakMap<HTMLElement, number>();

  const cancelLongPressTimer = () => {
    if (longPressTimer !== null) {
      window.clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  };

  const releaseActivePress = (keepLongPressFlash: boolean) => {
    cancelLongPressTimer();
    const el = activePressEl;
    activePressEl = null;
    activePointerId = null;
    if (!el) return;

    el.removeAttribute('data-mg-pressing');
    if (el.hasAttribute('data-mg-longpress')) {
      if (keepLongPressFlash && !prefersReducedMotion()) {
        clearReleaseTimer(releaseTimers, el);
        const timer = window.setTimeout(() => {
          el.removeAttribute('data-mg-longpress');
          releaseTimers.delete(el);
        }, LONG_PRESS_RELEASE_MS);
        releaseTimers.set(el, timer);
      } else {
        el.removeAttribute('data-mg-longpress');
      }
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    if (shouldSkipPhysics()) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const target = findGlassTarget(e.target);
    if (!target) return;

    releaseActivePress(false);
    clearReleaseTimer(releaseTimers, target);

    activePressEl = target;
    activePointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;

    writePointerVars(target, e.clientX, e.clientY);
    target.setAttribute('data-mg-pressing', 'true');

    longPressTimer = window.setTimeout(() => {
      longPressTimer = null;
      if (activePressEl !== target) return;
      target.setAttribute('data-mg-longpress', 'true');
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(10);
        } catch {
          // Vibration may be blocked by browser policy
        }
      }
      if (isLongPressMenuEligible(target)) {
        suppressClickUntil = Date.now() + CLICK_SUPPRESS_MS;
        window.dispatchEvent(
          new CustomEvent<LongPressMenuEventDetail>(LONG_PRESS_MENU_EVENT, {
            detail: { target, clientX: startX, clientY: startY },
          })
        );
      }
    }, LONG_PRESS_MS);
  };

  const onPointerMove = (e: PointerEvent) => {
    if (shouldSkipPhysics()) return;

    if (activePressEl && activePointerId === e.pointerId) {
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (dx * dx + dy * dy > MOVE_CANCEL_PX * MOVE_CANCEL_PX) {
        releaseActivePress(false);
      } else {
        writePointerVars(activePressEl, e.clientX, e.clientY);
      }
      return;
    }

    if (e.pointerType !== 'mouse' || prefersReducedMotion()) return;
    const nextHover = findGlassTarget(e.target);
    if (hoverEl && hoverEl !== nextHover) {
      hoverEl.removeAttribute('data-mg-hover');
    }
    hoverEl = nextHover;
    if (!nextHover) return;

    nextHover.setAttribute('data-mg-hover', 'true');
    lastHoverEvent = { x: e.clientX, y: e.clientY };
    if (hoverRaf === null) {
      hoverRaf = window.requestAnimationFrame(() => {
        hoverRaf = null;
        if (hoverEl && lastHoverEvent) {
          writePointerVars(hoverEl, lastHoverEvent.x, lastHoverEvent.y);
        }
      });
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (activePointerId !== null && e.pointerId === activePointerId) {
      releaseActivePress(true);
    }
  };

  const onPointerCancel = () => {
    releaseActivePress(false);
  };

  const onClickCapture = (e: MouseEvent) => {
    if (Date.now() > suppressClickUntil) return;
    const targetEl = e.target instanceof HTMLElement ? e.target : null;
    if (targetEl?.closest('[data-longpress-menu="true"]')) return;
    if (targetEl?.closest('[data-mg-bypass-suppress="true"]')) return;
    e.preventDefault();
    e.stopPropagation();
  };

  const onContextMenu = (e: MouseEvent) => {
    if (Date.now() <= suppressClickUntil) {
      e.preventDefault();
    }
  };

  const onScrollCapture = () => {
    if (activePressEl) {
      releaseActivePress(false);
    }
  };

  const onWindowLeave = () => {
    if (hoverEl) {
      hoverEl.removeAttribute('data-mg-hover');
      hoverEl = null;
    }
    releaseActivePress(false);
  };

  const onVisibilityChange = () => {
    if (document.hidden) {
      onWindowLeave();
    }
  };

  document.addEventListener('pointerdown', onPointerDown, { passive: true, capture: true });
  document.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerup', onPointerUp, { passive: true, capture: true });
  document.addEventListener('pointercancel', onPointerCancel, { passive: true, capture: true });
  document.addEventListener('click', onClickCapture, { capture: true });
  document.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('scroll', onScrollCapture, { passive: true, capture: true });
  window.addEventListener('blur', onWindowLeave);
  document.addEventListener('pointerleave', onWindowLeave);
  document.addEventListener('visibilitychange', onVisibilityChange);

  return () => {
    cancelLongPressTimer();
    if (hoverRaf !== null) {
      window.cancelAnimationFrame(hoverRaf);
      hoverRaf = null;
    }
    if (hoverEl) {
      hoverEl.removeAttribute('data-mg-hover');
      hoverEl = null;
    }
    releaseActivePress(false);
    document.removeEventListener('pointerdown', onPointerDown, { capture: true });
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerup', onPointerUp, { capture: true });
    document.removeEventListener('pointercancel', onPointerCancel, { capture: true });
    document.removeEventListener('click', onClickCapture, { capture: true });
    document.removeEventListener('contextmenu', onContextMenu);
    document.removeEventListener('scroll', onScrollCapture, { capture: true });
    window.removeEventListener('blur', onWindowLeave);
    document.removeEventListener('pointerleave', onWindowLeave);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
