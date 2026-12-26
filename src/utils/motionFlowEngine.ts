/**
 * @module motionFlowEngine
 * @description Interactive MotionFlow choreography engine inspired by
 * ibelick/motion-primitives (Magnetic, Tilt, InView), imskyleen/animate-ui,
 * magicuidesign/magicui, and Emil Kowalski's spring physics guidelines:
 * - Viewport scroll-reveal choreography with capped stagger delays (data-mf-inview)
 * - Fine-pointer magnetic micro-pull on primary controls (--mf-mx, --mf-my)
 * - Subtle 3D optical tilt parallax on featured glass cards (--mf-rx, --mf-ry)
 * - Tactile pointer-release spring rebound (data-mf-released)
 * - Passive header scroll-progress hairline (--mf-scroll-progress)
 * Zero React re-renders; respects prefers-reduced-motion and data-lite="true".
 */

export interface Offset2D {
  x: number;
  y: number;
}

export interface TiltAngles {
  rx: number;
  ry: number;
}

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

const MAGNETIC_SELECTOR = [
  '.rtv-cta-primary',
  '.rtv-cta-secondary',
  '.rtv-home-hero button',
  '.rtv-rail-toggle',
  '.rtv-premium-header button',
  '.rtv-hero-carousel-controls > button',
  '.rtv-cine-carousel > button',
  '.poster-shelf .shelf-step',
  '.rtv-player-osd-actions > button',
  '.rtv-player-dock-actions > button',
  '.rtv-center-transport > button',
  '.rtv-music-play-button',
  '.mg-glass-pill',
  '.cs-btn-primary',
].join(',');

const TILT_SELECTOR = [
  '.rtv-home-world-card',
  '.rtv-match-card',
  '.nc-game-card',
  '.rtv-world-tile',
  '.cs-preset-card',
  '.cs-output-card',
].join(',');

const REVEAL_SELECTOR = [
  '.rtv-home-content > section',
  '.rtv-cine-world > section',
  '.rtv-live-world > section',
  '.rtv-broadcast-world > section',
  '.rtv-music-home > section',
  '.rtv-games-world > section',
  '.rtv-more-hub > section',
  '.rtv-channel-row',
  '.rtv-match-card',
  '.rtv-world-tile',
  '.nc-game-card',
  '.rtv-track-row',
  '.rtv-readable-footer',
].join(',');

const RELEASE_SELECTOR = [
  'button',
  'a[href]',
  '[role="tab"]',
  '[role="switch"]',
  '.rtv-home-world-card',
  '.rtv-match-card',
  '.rtv-channel-row',
  '.rtv-world-tile',
  '.nc-game-card',
  '.cs-btn',
  '.cs-pill',
  '.cs-step-btn',
].join(',');

/** Compute clamped magnetic pull offset in px for a pointer over a bounding rect. */
export function computeMagneticOffset(
  clientX: number,
  clientY: number,
  rect: RectLike,
  maxPx = 3.5
): Offset2D {
  if (rect.width <= 0 || rect.height <= 0 || maxPx <= 0) {
    return { x: 0, y: 0 };
  }
  const nx = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
  const ny = Math.max(-1, Math.min(1, ((clientY - rect.top) / rect.height) * 2 - 1));
  return {
    x: Number((nx * maxPx).toFixed(2)),
    y: Number((ny * maxPx).toFixed(2)),
  };
}

/** Compute subtle 3D optical tilt angles in degrees for a pointer over a card. */
export function computeTiltAngles(
  clientX: number,
  clientY: number,
  rect: RectLike,
  maxDeg = 2.4
): TiltAngles {
  if (rect.width <= 0 || rect.height <= 0 || maxDeg <= 0) {
    return { rx: 0, ry: 0 };
  }
  const nx = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
  const ny = Math.max(-1, Math.min(1, ((clientY - rect.top) / rect.height) * 2 - 1));
  return {
    rx: Number((-ny * maxDeg).toFixed(2)),
    ry: Number((nx * maxDeg).toFixed(2)),
  };
}

/** Clamp stagger index so viewport cascades stay crisp and under 270ms total delay. */
export function clampStaggerIndex(index: number, maxIndex = 6): number {
  if (!Number.isFinite(index) || index < 0) return 0;
  return Math.min(Math.floor(index), Math.max(0, maxIndex));
}

/** Compute normalized 0..1 scroll progress safely. */
export function computeScrollProgress(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number
): number {
  const maxScroll = scrollHeight - clientHeight;
  if (!Number.isFinite(maxScroll) || maxScroll <= 0) return 0;
  return Number(Math.max(0, Math.min(1, scrollTop / maxScroll)).toFixed(4));
}

function isMotionDisabled(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return true;
  if (document.documentElement.dataset.lite === 'true') return true;
  if (document.documentElement.dataset.reducedMotion === 'true') return true;
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return true;
  }
  return false;
}

export function initMotionFlowEngine(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let activeMagneticEl: HTMLElement | null = null;
  let activeTiltEl: HTMLElement | null = null;
  let pointerRaf: number | null = null;
  let pendingPointer: { x: number; y: number; target: EventTarget | null } | null = null;
  let scrollRaf: number | null = null;
  let lastScrollProgress = -1;
  let pressStart: { x: number; y: number; scrolled: boolean } | null = null;
  const releaseTimers = new WeakMap<HTMLElement, number>();
  const observedSet = new WeakSet<Element>();

  const resetMagnetic = (el: HTMLElement | null) => {
    if (!el) return;
    el.style.removeProperty('--mf-mx');
    el.style.removeProperty('--mf-my');
    el.removeAttribute('data-mf-magnetic-active');
  };

  const resetTilt = (el: HTMLElement | null) => {
    if (!el) return;
    el.style.removeProperty('--mf-rx');
    el.style.removeProperty('--mf-ry');
    el.removeAttribute('data-mf-tilt-active');
  };

  const revealImmediately = (el: HTMLElement, idx = 0) => {
    el.style.setProperty('--mf-stagger', String(clampStaggerIndex(idx)));
    el.setAttribute('data-mf-inview', 'true');
  };

  const intersectionObserver =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(
          (entries, observer) => {
            let batchIndex = 0;
            for (const entry of entries) {
              if (!entry.isIntersecting) continue;
              const target = entry.target;
              if (target instanceof HTMLElement) {
                revealImmediately(target, batchIndex);
                batchIndex += 1;
              }
              observer.unobserve(target);
            }
          },
          { rootMargin: '0px 0px -32px 0px', threshold: 0.04 }
        )
      : null;

  const scanRevealTargets = (root: ParentNode) => {
    const nodes = root.querySelectorAll(REVEAL_SELECTOR);
    const disabled = isMotionDisabled();
    let idx = 0;
    nodes.forEach((node) => {
      if (!(node instanceof HTMLElement) || observedSet.has(node)) return;
      observedSet.add(node);
      if (disabled || !intersectionObserver) {
        revealImmediately(node, 0);
        return;
      }
      const rect = node.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.96) {
        revealImmediately(node, idx);
        idx += 1;
      } else {
        node.setAttribute('data-mf-inview', 'pending');
        intersectionObserver.observe(node);
      }
    });
  };

  scanRevealTargets(document);

  let mutationRaf: number | null = null;
  const mutationObserver =
    typeof MutationObserver === 'function'
      ? new MutationObserver(() => {
          if (mutationRaf !== null) return;
          mutationRaf = window.requestAnimationFrame(() => {
            mutationRaf = null;
            scanRevealTargets(document);
          });
        })
      : null;

  mutationObserver?.observe(document.body, { childList: true, subtree: true });

  const processPointerFrame = () => {
    pointerRaf = null;
    if (!pendingPointer || isMotionDisabled()) return;

    const { x, y, target } = pendingPointer;
    const elTarget = target instanceof Element ? target : null;

    const nextMagnetic = elTarget?.closest(MAGNETIC_SELECTOR);
    const magneticEl =
      nextMagnetic instanceof HTMLElement &&
      !nextMagnetic.hasAttribute('disabled') &&
      nextMagnetic.getAttribute('aria-disabled') !== 'true'
        ? nextMagnetic
        : null;

    if (activeMagneticEl && activeMagneticEl !== magneticEl) {
      resetMagnetic(activeMagneticEl);
    }
    activeMagneticEl = magneticEl;
    if (magneticEl) {
      const offset = computeMagneticOffset(x, y, magneticEl.getBoundingClientRect(), 3.2);
      magneticEl.style.setProperty('--mf-mx', `${offset.x}px`);
      magneticEl.style.setProperty('--mf-my', `${offset.y}px`);
      magneticEl.setAttribute('data-mf-magnetic-active', 'true');
    }

    const nextTilt = elTarget?.closest(TILT_SELECTOR);
    const tiltEl = nextTilt instanceof HTMLElement ? nextTilt : null;
    if (activeTiltEl && activeTiltEl !== tiltEl) {
      resetTilt(activeTiltEl);
    }
    activeTiltEl = tiltEl;
    if (tiltEl) {
      const angles = computeTiltAngles(x, y, tiltEl.getBoundingClientRect(), 2.2);
      tiltEl.style.setProperty('--mf-rx', `${angles.rx}deg`);
      tiltEl.style.setProperty('--mf-ry', `${angles.ry}deg`);
      tiltEl.setAttribute('data-mf-tilt-active', 'true');
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    pendingPointer = { x: e.clientX, y: e.clientY, target: e.target };
    if (pointerRaf === null) {
      pointerRaf = window.requestAnimationFrame(processPointerFrame);
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    pressStart = { x: e.clientX, y: e.clientY, scrolled: false };
  };

  const onPointerUp = (e: PointerEvent) => {
    const start = pressStart;
    pressStart = null;
    if (isMotionDisabled()) return;
    if (start) {
      if (start.scrolled) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (dx * dx + dy * dy > 64) return;
    }
    const target = e.target instanceof Element ? e.target.closest(RELEASE_SELECTOR) : null;
    if (!(target instanceof HTMLElement)) return;
    if (target.hasAttribute('disabled') || target.getAttribute('aria-disabled') === 'true') return;

    const prevTimer = releaseTimers.get(target);
    if (prevTimer !== undefined) {
      window.clearTimeout(prevTimer);
    }
    target.setAttribute('data-mf-released', 'true');
    const timer = window.setTimeout(() => {
      target.removeAttribute('data-mf-released');
      releaseTimers.delete(target);
    }, 280);
    releaseTimers.set(target, timer);
  };

  const onScrollCapture = (e: Event) => {
    if (pressStart) pressStart.scrolled = true;
    if (scrollRaf !== null) return;
    const scroller = e.target;
    scrollRaf = window.requestAnimationFrame(() => {
      scrollRaf = null;
      let progress = 0;
      if (
        scroller instanceof HTMLElement &&
        scroller.scrollHeight > scroller.clientHeight + 40 &&
        scroller.clientHeight >= window.innerHeight * 0.45
      ) {
        progress = computeScrollProgress(
          scroller.scrollTop,
          scroller.scrollHeight,
          scroller.clientHeight
        );
      } else if (scroller === document || scroller === document.documentElement) {
        const docEl = document.documentElement;
        progress = computeScrollProgress(
          window.scrollY || docEl.scrollTop,
          docEl.scrollHeight,
          window.innerHeight
        );
      } else {
        return;
      }
      if (Math.abs(progress - lastScrollProgress) < 0.002) return;
      lastScrollProgress = progress;
      const header = document.querySelector('.rtv-premium-header');
      if (header instanceof HTMLElement) {
        header.style.setProperty('--mf-scroll-progress', String(progress));
      }
    });
  };

  const onResetAll = () => {
    pressStart = null;
    resetMagnetic(activeMagneticEl);
    resetTilt(activeTiltEl);
    activeMagneticEl = null;
    activeTiltEl = null;
  };

  document.addEventListener('pointerdown', onPointerDown, { passive: true, capture: true });
  document.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerup', onPointerUp, { passive: true, capture: true });
  document.addEventListener('scroll', onScrollCapture, { passive: true, capture: true });
  document.addEventListener('pointerleave', onResetAll);
  window.addEventListener('blur', onResetAll);

  return () => {
    if (pointerRaf !== null) window.cancelAnimationFrame(pointerRaf);
    if (scrollRaf !== null) window.cancelAnimationFrame(scrollRaf);
    if (mutationRaf !== null) window.cancelAnimationFrame(mutationRaf);
    intersectionObserver?.disconnect();
    mutationObserver?.disconnect();
    onResetAll();
    document.removeEventListener('pointerdown', onPointerDown, { capture: true });
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerup', onPointerUp, { capture: true });
    document.removeEventListener('scroll', onScrollCapture, { capture: true });
    document.removeEventListener('pointerleave', onResetAll);
    window.removeEventListener('blur', onResetAll);
  };
}
