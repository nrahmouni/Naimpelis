/**
 * @module hlsLoader
 * @description Lazy chunk loader for hls.js so initial Cine/catalog paint and native Safari HLS
 * incur zero KB of MSE bundle download until an adaptive .m3u8 MSE session is actually needed.
 */
import type Hls from 'hls.js';

let hlsModulePromise: Promise<typeof Hls> | null = null;

export function supportsMseQuick(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as Window & {
    ManagedMediaSource?: typeof MediaSource;
    MediaSource?: typeof MediaSource;
  };
  const mse = win.ManagedMediaSource || win.MediaSource;
  return Boolean(mse && typeof mse.isTypeSupported === 'function');
}

export async function loadHlsModule(): Promise<typeof Hls> {
  if (!hlsModulePromise) {
    hlsModulePromise = import('hls.js')
      .then((mod) => mod.default)
      .catch((err) => {
        hlsModulePromise = null;
        throw err;
      });
  }
  return hlsModulePromise;
}
