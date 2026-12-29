/**
 * @module materialGlassPhysics
 * @description Lightweight global MaterialGlass / LiquidGlass interaction engine:
 * - Tracks live pointer coordinates (--mg-px, --mg-py) for dynamic Fresnel specular rims.
 * - Drives expressive PressSpring feedback (data-mg-pressing) on pointer down.
 * - Injects a contained ripple on primary glass controls (.mg3-ripple).
 * - Detects true long-press gestures (340ms hold without >10px drag), shows a hold
 *   dial (mg3-hold-ring) while charging, activates an optical caustic lens expansion
 *   (data-mg-longpress) + subtle haptic pulse, and dispatches the contextual menu event.
 * - Keeps horizontal rails' fade edges in sync with scroll position
 *   (data-mg-rail-start / data-mg-rail-end).
 * - Respects prefers-reduced-motion, data-reduced-motion and data-lite mode.
 */

import {
  LONG_PRESS_MENU_EVENT,
  isLongPressMenuEligible,
  type LongPressMenuEventDetail,
} from './longPressActions';
import {
  computeRailEdgeState,
  computeRippleGeometry,
  shouldEnablePointerPhysics,
  shouldEnableRippleEffects,
} from './microInteractions';

const LONG_PRESS_MS = 360;
const LONG_PRESS_RELEASE_MS = 240;
const CLICK_SUPPRESS_MS = 520;
const MOVE_CANCEL_PX = 10;
const RIPPLE_LIFETIME_MS = 520;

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

const RIPPLE_TARGET_SELECTOR = [
  '.rtv-cta-primary',
  '.mg-glass-pill',
  '.rtv-segmented button',
  '.rtv-segmented [role="tab"]',
  '.rtv-player-osd-actions > button',
  '.rtv-player-dock-actions > button',
  '.rtv-center-transport > button',
  '.rtv-music-transport-button',
  '.rtv-music-play-button',
  '.cs-btn',
  '.rtv-poster-save',
  '.rtv-episode-play',
].join(',');

const HOLD_RING_SELECTOR = [
  '.rtv-home-world-card',
  '.rtv-match-card',
  '.rtv-channel-row',
  '.rtv-poster-tile',
  '.rtv-world-tile',
  '.nc-game-card',
  '.rtv-episode-card',
  '.rtv-track-row',
  '.mg-glass-pill',
  '.cs-preset-card',
  '.cs-output-card',
  'button',
  'a[href]',
].join(',');

const RAIL_SELECTOR = [
  '.rtv-home-poster-rail',
  '.rtv-cine-rail',
  '.rtv-editorial-rail',
  '.rtv-continue-rail',
  '.rtv-similar-rail',
  '.rtv-reels-cats',
  '.rtv-fixture-competitions',
  '.rtv-scroll-fade-x',
].join(',');

function shouldSkipPhysics(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return true;
  if (document.documentElement.dataset.lite === 'true') return true;
  if (document.documentElement.dataset.reducedMotion === 'true') return true;
  return false;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  if (document.documentElement.dataset.reducedMotion === 'true') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function prefersReducedTransparency(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-transparency: reduce)').matches;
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

function spawnRipple(el: HTMLElement, clientX: number, clientY: number): void {
  if (!el.matches(RIPPLE_TARGET_SELECTOR)) return;
  const rect = el.getBoundingClientRect();
  const geometry = computeRippleGeometry(clientX, clientY, rect);
  if (geometry.size <= 0) return;

  el.style.setProperty('--mg3-ripple-x', `${geometry.x}px`);
  el.style.setProperty('--mg3-ripple-y', `${geometry.y}px`);
  el.style.setProperty('--mg3-ripple-size', `${geometry.size}px`);

  const ripple = document.createElement('span');
  ripple.className = 'mg3-ripple';
  ripple.setAttribute('aria-hidden', 'true');
  el.appendChild(ripple);

  const remove = () => ripple.remove();
  ripple.addEventListener('animationend', remove, { once: true });
  window.setTimeout(() => ripple.remove(), RIPPLE_LIFETIME_MS);
}

function spawnHoldRing(el: HTMLElement): HTMLSpanElement | null {
  if (!el.matches(HOLD_RING_SELECTOR)) return null;
  const ring = document.createElement('span');
  ring.className = 'mg3-hold-ring';
  ring.setAttribute('aria-hidden', 'true');
  el.appendChild(ring);
  return ring;
}

function updateRailAffordance(rail: HTMLElement): void {
  const state = computeRailEdgeState(rail.scrollLeft, rail.clientWidth, rail.scrollWidth);
  if (!state.scrollable) {
    rail.removeAttribute('data-mg-rail-start');
    rail.removeAttribute('data-mg-rail-end');
    return;
  }
  rail.toggleAttribute('data-mg-rail-start', !state.atStart);
  rail.toggleAttribute('data-mg-rail-end', !state.atEnd);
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
  let activeHoldRing: HTMLSpanElement | null = null;
  let suppressClickUntil = 0;
  let suppressClickTarget: HTMLElement | null = null;
  let hoverEl: HTMLElement | null = null;
  let hoverRaf: number | null = null;
  let lastHoverEvent: { x: number; y: number } | null = null;
  const releaseTimers = new WeakMap<HTMLElement, number>();
  const observedRails = new WeakSet<HTMLElement>();
  let railMutationRaf: number | null = null;

  const cancelLongPressTimer = () => {
    if (longPressTimer !== null) {
      window.clearTimeout(longPressTimer);
      longPressTimer = null;
    }
    if (activeHoldRing) {
      activeHoldRing.remove();
      activeHoldRing = null;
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

    if (
      shouldEnableRippleEffects({
        reducedMotion: prefersReducedMotion(),
        lite: document.documentElement.dataset.lite === 'true',
        reducedTransparency: prefersReducedTransparency(),
      })
    ) {
      spawnRipple(target, e.clientX, e.clientY);
    }

    longPressTimer = window.setTimeout(() => {
      longPressTimer = null;
      if (activePressEl !== target) return;
      if (activeHoldRing) {
        activeHoldRing.remove();
        activeHoldRing = null;
      }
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
        suppressClickTarget = target;
        window.dispatchEvent(
          new CustomEvent<LongPressMenuEventDetail>(LONG_PRESS_MENU_EVENT, {
            detail: { target, clientX: startX, clientY: startY },
          })
        );
      }
    }, LONG_PRESS_MS);

    if (!prefersReducedMotion()) {
      if (activeHoldRing) activeHoldRing.remove();
      activeHoldRing = spawnHoldRing(target);
    }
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
    if (
      !shouldEnablePointerPhysics({
        reducedMotion: prefersReducedMotion(),
        lite: document.documentElement.dataset.lite === 'true',
        reducedTransparency: prefersReducedTransparency(),
        videoPlaying: document.body.classList.contains('rtv-video-playing'),
      })
    ) {
      return;
    }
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
    // Only suppress the click on the card that actually opened the menu.
    if (!suppressClickTarget || !targetEl || !suppressClickTarget.contains(targetEl)) return;
    suppressClickTarget = null;
    suppressClickUntil = 0;
    e.preventDefault();
    e.stopPropagation();
  };

  const onContextMenu = (e: MouseEvent) => {
    if (Date.now() <= suppressClickUntil) {
      e.preventDefault();
    }
  };

  const onScrollCapture = (e: Event) => {
    if (activePressEl) {
      releaseActivePress(false);
    }
    const target = e.target;
    if (target instanceof HTMLElement && target.matches(RAIL_SELECTOR)) {
      updateRailAffordance(target);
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

  const scanRailNode = (node: Element) => {
    if (!(node instanceof HTMLElement)) return;
    if (node.matches(RAIL_SELECTOR)) {
      observedRails.add(node);
      updateRailAffordance(node);
    }
    node.querySelectorAll(RAIL_SELECTOR).forEach((child) => {
      if (!(child instanceof HTMLElement)) return;
      observedRails.add(child);
      updateRailAffordance(child);
    });
  };

  const scanRails = (root: ParentNode) => {
    if (root instanceof HTMLElement) {
      scanRailNode(root);
      return;
    }
    root.querySelectorAll(RAIL_SELECTOR).forEach((node) => {
      if (!(node instanceof HTMLElement)) return;
      observedRails.add(node);
      updateRailAffordance(node);
    });
  };

  const onResize = () => {
    document.querySelectorAll<HTMLElement>(RAIL_SELECTOR).forEach(updateRailAffordance);
  };

  scanRails(document);

  let railMutationObserver: MutationObserver | null = null;
  const pendingRailRoots = new Set<Element>();
  if (typeof MutationObserver === 'function') {
    railMutationObserver = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (node instanceof Element) pendingRailRoots.add(node);
        });
      }
      if (pendingRailRoots.size === 0 || railMutationRaf !== null) return;
      railMutationRaf = window.requestAnimationFrame(() => {
        railMutationRaf = null;
        pendingRailRoots.forEach((node) => scanRailNode(node));
        pendingRailRoots.clear();
      });
    });
    railMutationObserver.observe(document.body, { childList: true, subtree: true });
  }

  document.addEventListener('pointerdown', onPointerDown, { passive: true, capture: true });
  document.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerup', onPointerUp, { passive: true, capture: true });
  document.addEventListener('pointercancel', onPointerCancel, { passive: true, capture: true });
  document.addEventListener('click', onClickCapture, { capture: true });
  document.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('scroll', onScrollCapture, { passive: true, capture: true });
  window.addEventListener('blur', onWindowLeave);
  window.addEventListener('resize', onResize, { passive: true });
  document.addEventListener('pointerleave', onWindowLeave);
  document.addEventListener('visibilitychange', onVisibilityChange);

  return () => {
    cancelLongPressTimer();
    if (activePressEl) {
      activePressEl.removeAttribute('data-mg-pressing');
      activePressEl.removeAttribute('data-mg-longpress');
      activePressEl = null;
    }
    if (suppressClickTarget) {
      suppressClickTarget = null;
    }
    if (hoverRaf !== null) {
      window.cancelAnimationFrame(hoverRaf);
      hoverRaf = null;
    }
    if (railMutationRaf !== null) {
      window.cancelAnimationFrame(railMutationRaf);
      railMutationRaf = null;
    }
    railMutationObserver?.disconnect();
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
    window.removeEventListener('resize', onResize);
    document.removeEventListener('pointerleave', onWindowLeave);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
