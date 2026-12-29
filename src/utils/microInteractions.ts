/**
 * @module microInteractions
 * @description Pure geometry and capability helpers for the Material Glass v3
 * microinteraction engine. Kept DOM-free so they can be unit tested in Node
 * and reused by pointer, keyboard and scroll affordance handlers.
 */

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface RippleGeometry {
  x: number;
  y: number;
  size: number;
}

export interface RailEdgeState {
  scrollable: boolean;
  atStart: boolean;
  atEnd: boolean;
}

export interface GlassEffectEnvironment {
  reducedMotion?: boolean;
  lite?: boolean;
  reducedTransparency?: boolean;
  videoPlaying?: boolean;
  coarsePointer?: boolean;
  saveData?: boolean;
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Compute the contained ripple origin (relative to the element) and the
 * diameter needed for the wave to cover the farthest corner.
 */
export function computeRippleGeometry(
  clientX: number,
  clientY: number,
  rect: RectLike
): RippleGeometry {
  const width = Number(rect.width);
  const height = Number(rect.height);
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    !Number.isFinite(clientX) ||
    !Number.isFinite(clientY)
  ) {
    return { x: 0, y: 0, size: 0 };
  }

  const x = clampNumber(clientX - rect.left, 0, width);
  const y = clampNumber(clientY - rect.top, 0, height);
  const dx = Math.max(x, width - x);
  const dy = Math.max(y, height - y);
  const size = Math.ceil(Math.hypot(dx, dy) * 2);
  return {
    x: Number(x.toFixed(2)),
    y: Number(y.toFixed(2)),
    size,
  };
}

/** Detect whether a horizontal rail is scrollable and at either edge. */
export function computeRailEdgeState(
  scrollLeft: number,
  clientWidth: number,
  scrollWidth: number,
  epsilon = 2
): RailEdgeState {
  const left = Number.isFinite(scrollLeft) ? scrollLeft : 0;
  const viewport = Number.isFinite(clientWidth) ? clientWidth : 0;
  const content = Number.isFinite(scrollWidth) ? scrollWidth : 0;
  const threshold = Number.isFinite(epsilon) && epsilon > 0 ? epsilon : 2;
  const maxScroll = Math.max(0, content - viewport);
  const scrollable = maxScroll > threshold;
  return {
    scrollable,
    atStart: !scrollable || left <= threshold,
    atEnd: !scrollable || left >= maxScroll - threshold,
  };
}

/**
 * Ripple is a tactile cue: disable it when the device/OS asks for calmer
 * motion, reduced data/transparency, or lite rendering.
 */
export function shouldEnableRippleEffects(env: GlassEffectEnvironment): boolean {
  return !(env.reducedMotion || env.lite || env.reducedTransparency || env.saveData);
}

/**
 * Pointer-driven specular physics and magnetic/tilt effects only make sense
 * with a fine pointer and while no video is decoding.
 */
export function shouldEnablePointerPhysics(env: GlassEffectEnvironment): boolean {
  if (!shouldEnableRippleEffects(env)) return false;
  if (env.coarsePointer || env.videoPlaying) return false;
  return true;
}

/** Clamp a press scale into a safe tactile band. */
export function clampPressScale(
  value: number,
  min = 0.96,
  max = 1,
  fallback = 0.985
): number {
  if (!Number.isFinite(value)) return fallback;
  if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) return fallback;
  return Number(clampNumber(value, min, max).toFixed(4));
}
