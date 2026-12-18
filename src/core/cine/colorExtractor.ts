/**
 * @module colorExtractor
 * @description Fast dominant color extraction via fast-average-color with bounded LRU cache
 * and perceptually uniform OKLCH / RGB CSS variable tokens for Cine Ambilight.
 */
import { FastAverageColor } from 'fast-average-color';

export interface AmbientColorTokens {
  rgb: string;       // e.g. "132, 78, 224"
  hex: string;       // e.g. "#844ee0"
  oklch: string;     // e.g. "oklch(0.56 0.16 292)"
  tint: string;      // e.g. "rgba(132, 78, 224, 0.28)"
  strong: string;    // e.g. "rgba(132, 78, 224, 0.42)"
}

const DEFAULT_FALLBACK_RGB: [number, number, number] = [139, 92, 246];
const MAX_CACHE_ENTRIES = 64;
const colorCache = new Map<string, AmbientColorTokens>();

let facInstance: FastAverageColor | null = null;
function getFac(): FastAverageColor {
  if (!facInstance) facInstance = new FastAverageColor();
  return facInstance;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function toHex(r: number, g: number, b: number): string {
  const part = (v: number) => clampByte(v).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/**
 * Pure sRGB -> approximate OKLCH formatter so ambient interpolation avoids muddy grey midpoints.
 */
export function rgbToOklchString(r: number, g: number, b: number): string {
  const lr = srgbToLinear(clampByte(r));
  const lg = srgbToLinear(clampByte(g));
  const lb = srgbToLinear(clampByte(b));

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  const okL = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const okA = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const okB = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  const chroma = Math.sqrt(okA * okA + okB * okB);
  const hueRad = Math.atan2(okB, okA);
  const hueDeg = ((hueRad * 180) / Math.PI + 360) % 360;

  return `oklch(${Math.max(0.22, Math.min(0.72, okL)).toFixed(3)} ${Math.max(0.06, Math.min(0.24, chroma)).toFixed(3)} ${hueDeg.toFixed(1)})`;
}

/**
 * Normalizes extracted RGB so dark posters stay luminous and bright whites don't wash out OLED black.
 */
export function buildAmbientTokens(rgb: readonly [number, number, number]): AmbientColorTokens {
  let [r, g, b] = rgb;
  const peak = Math.max(r, g, b, 1);
  if (peak < 70) {
    const boost = 148 / peak;
    r = clampByte(r * boost);
    g = clampByte(g * boost);
    b = clampByte(b * boost);
  } else if (peak > 225) {
    const scale = 210 / peak;
    r = clampByte(r * scale);
    g = clampByte(g * scale);
    b = clampByte(b * scale);
  } else {
    r = clampByte(r);
    g = clampByte(g);
    b = clampByte(b);
  }

  return {
    rgb: `${r}, ${g}, ${b}`,
    hex: toHex(r, g, b),
    oklch: rgbToOklchString(r, g, b),
    tint: `rgba(${r}, ${g}, ${b}, 0.28)`,
    strong: `rgba(${r}, ${g}, ${b}, 0.42)`,
  };
}

/**
 * Deterministic calm cinematic hue fallback when cross-origin canvas reading is blocked.
 */
export function fallbackAmbientFromSeed(seed: string): AmbientColorTokens {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const palette: Array<[number, number, number]> = [
    [139, 92, 246],  // violet
    [56, 130, 214],  // cinema sapphire
    [206, 98, 72],   // warm amber film
    [45, 168, 152],  // teal noir
    [176, 78, 148],  // dusk plum
    [186, 142, 68],  // golden hour
    [214, 72, 102],  // crimson curtain
    [76, 156, 198],  // slate cyan
    [118, 168, 92],  // emerald frame
    [164, 104, 212], // indigo mist
  ];
  const pick = palette[Math.abs(hash) % palette.length] || DEFAULT_FALLBACK_RGB;
  return buildAmbientTokens(pick);
}

export function setAmbientCacheEntry(
  cacheKey: string,
  tokens: AmbientColorTokens,
  cache: Map<string, AmbientColorTokens> = colorCache,
  maxSize: number = MAX_CACHE_ENTRIES
): void {
  if (!cacheKey) return;
  if (cache.has(cacheKey)) {
    cache.delete(cacheKey);
  }
  cache.set(cacheKey, tokens);
  while (cache.size > maxSize) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

export function getCachedAmbient(url: string): AmbientColorTokens | null {
  const hit = colorCache.get(url);
  if (!hit) return null;
  // Refresh LRU recency
  colorCache.delete(url);
  colorCache.set(url, hit);
  return hit;
}

export function extractAmbientFromImageElement(
  img: HTMLImageElement,
  seed: string
): AmbientColorTokens {
  const cacheKey = img.currentSrc || img.src || seed;
  if (cacheKey) {
    const cached = getCachedAmbient(cacheKey);
    if (cached) return cached;
  }

  let canReadPixels = false;
  if (cacheKey && typeof window !== 'undefined') {
    if (cacheKey.startsWith('data:') || cacheKey.startsWith('blob:')) {
      canReadPixels = true;
    } else if (img.crossOrigin) {
      canReadPixels = true;
    } else {
      try {
        canReadPixels = new URL(cacheKey, window.location.href).origin === window.location.origin;
      } catch {
        canReadPixels = false;
      }
    }
  }

  if (!canReadPixels) {
    const fallback = fallbackAmbientFromSeed(seed || cacheKey || 'riffan');
    if (cacheKey) setAmbientCacheEntry(cacheKey, fallback);
    return fallback;
  }

  try {
    const result = getFac().getColor(img, {
      algorithm: 'dominant',
      step: 8,
      silent: true,
      ignoredColor: [
        [255, 255, 255, 255, 36],
        [0, 0, 0, 255, 30],
      ],
    });
    if (result.error) {
      const fallback = fallbackAmbientFromSeed(seed || cacheKey || 'riffan');
      if (cacheKey) setAmbientCacheEntry(cacheKey, fallback);
      return fallback;
    }
    const [r, g, b] = result.value;
    if (r === 0 && g === 0 && b === 0) {
      const fallback = fallbackAmbientFromSeed(seed || cacheKey || 'riffan');
      if (cacheKey) setAmbientCacheEntry(cacheKey, fallback);
      return fallback;
    }
    const tokens = buildAmbientTokens([r, g, b]);
    if (cacheKey) setAmbientCacheEntry(cacheKey, tokens);
    return tokens;
  } catch {
    const fallback = fallbackAmbientFromSeed(seed || cacheKey || 'riffan');
    if (cacheKey) setAmbientCacheEntry(cacheKey, fallback);
    return fallback;
  }
}

export const DEFAULT_AMBIENT_TOKENS: AmbientColorTokens = buildAmbientTokens(DEFAULT_FALLBACK_RGB);
