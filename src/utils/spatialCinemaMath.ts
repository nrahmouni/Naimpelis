export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function lerp(start: number, end: number, t: number): number {
  return start + (end - start) * clamp(t, 0, 1);
}

export function inverseLerp(start: number, end: number, value: number): number {
  if (start === end) return 0;
  return clamp((value - start) / (end - start), 0, 1);
}

export function remap(
  value: number,
  inMin: number,
  inMax: number,
  outMin: number,
  outMax: number
): number {
  return lerp(outMin, outMax, inverseLerp(inMin, inMax, value));
}

export function shouldPauseWebGLRender(state: {
  isDocumentHidden: boolean;
  isOutOfViewport: boolean;
  isVideoPlayerOpen: boolean;
}): boolean {
  return Boolean(state.isDocumentHidden || state.isOutOfViewport || state.isVideoPlayerOpen);
}

