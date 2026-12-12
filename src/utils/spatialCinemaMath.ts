export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function shouldPauseWebGLRender(params: {
  isDocumentHidden: boolean;
  isOutOfViewport: boolean;
  isVideoPlayerOpen: boolean;
}): boolean {
  return params.isDocumentHidden || params.isOutOfViewport || params.isVideoPlayerOpen;
}
