/**
 * @module cineTiltMath
 * @description Pure compositor-friendly 3D focus tilt & specular glare math (tvOS Focus Engine).
 * Keeps rotateX / rotateY strictly clamped to ±MAX_TILT_DEG and outputs normalized percentages
 * so pointermove writes directly to CSS custom properties with zero React setState.
 */

export interface CineTiltResult {
  rx: number;
  ry: number;
  glareX: number;
  glareY: number;
  tx: number;
  ty: number;
}

export const MAX_CINE_TILT_DEG = 5;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round2(value: number): number {
  const r = Math.round(value * 100) / 100;
  return r === 0 ? 0 : r;
}

export function computeCineCardTilt(
  pointerX: number,
  pointerY: number,
  width: number,
  height: number,
  maxDeg: number = MAX_CINE_TILT_DEG
): CineTiltResult {
  if (
    !Number.isFinite(pointerX) ||
    !Number.isFinite(pointerY) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return { rx: 0, ry: 0, glareX: 50, glareY: 50, tx: 0, ty: 0 };
  }

  const nx = clamp(pointerX / width, 0, 1);
  const ny = clamp(pointerY / height, 0, 1);
  const cx = nx * 2 - 1;
  const cy = ny * 2 - 1;
  const limit = Math.max(0, Math.min(12, maxDeg));

  return {
    rx: round2(-cy * limit),
    ry: round2(cx * limit),
    glareX: round2(nx * 100),
    glareY: round2(ny * 100),
    tx: round2(-cx * Math.min(6, width * 0.024)),
    ty: round2(-cy * Math.min(8, height * 0.024)),
  };
}
