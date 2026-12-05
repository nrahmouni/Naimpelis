import { useEffect, useState } from 'react';

export interface ExpressivePosterPalette {
  primary: string;
  surface: string;
  accent: string;
  onSurface: string;
  glowRgba: string;
  source: 'canvas' | 'deterministic';
}

const DEFAULT_PALETTE: ExpressivePosterPalette = {
  primary: '#3B82F6',
  surface: '#0C0F18',
  accent: '#60A5FA',
  onSurface: '#F4F4F5',
  glowRgba: 'rgba(59, 130, 246, 0.24)',
  source: 'deterministic',
};

const MAX_CACHE_SIZE = 64;
const paletteLruCache = new Map<string, ExpressivePosterPalette>();

function setCachedPalette(key: string, value: ExpressivePosterPalette): void {
  if (paletteLruCache.has(key)) {
    paletteLruCache.delete(key);
  }
  paletteLruCache.set(key, value);
  if (paletteLruCache.size > MAX_CACHE_SIZE) {
    const oldestKey = paletteLruCache.keys().next().value;
    if (oldestKey) paletteLruCache.delete(oldestKey);
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 100) / 100;
  const lig = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function rgbToHsl(r255: number, g255: number, b255: number): [number, number, number] {
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
  }
  return [h, s * 100, l * 100];
}

function buildPaletteFromHue(
  hue: number,
  saturation: number,
  source: 'canvas' | 'deterministic'
): ExpressivePosterPalette {
  const safeSat = clamp(saturation, 34, 72);
  const primary = hslToHex(hue, safeSat, 54);
  const accent = hslToHex((hue + 18) % 360, clamp(safeSat + 8, 42, 78), 68);
  const surface = hslToHex(hue, clamp(safeSat * 0.45, 16, 30), 8);
  const r = parseInt(primary.slice(1, 3), 16);
  const g = parseInt(primary.slice(3, 5), 16);
  const b = parseInt(primary.slice(5, 7), 16);
  return {
    primary,
    surface,
    accent,
    onSurface: '#F4F4F5',
    glowRgba: `rgba(${r}, ${g}, ${b}, 0.24)`,
    source,
  };
}

export function buildDeterministicPosterPalette(seed: string): ExpressivePosterPalette {
  if (!seed) return DEFAULT_PALETTE;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hue = Math.abs(hash) % 360;
  const sat = 46 + (Math.abs(hash >> 8) % 22);
  return buildPaletteFromHue(hue, sat, 'deterministic');
}

/**
 * Material 3 Expressive Poster Palette Extractor:
 * Downsamples poster artwork onto a 16x16 offscreen canvas with an LRU-64 cache
 * and falls back cleanly to a perceptual deterministic palette if CORS blocks pixel reads.
 */
export async function extractExpressivePosterPalette(
  imageUrl?: string | null
): Promise<ExpressivePosterPalette> {
  const cleanUrl = String(imageUrl || '').trim();
  if (!cleanUrl) return DEFAULT_PALETTE;

  const cached = paletteLruCache.get(cleanUrl);
  if (cached) {
    setCachedPalette(cleanUrl, cached);
    return cached;
  }

  const fallback = buildDeterministicPosterPalette(cleanUrl);
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return fallback;
  }

  return new Promise<ExpressivePosterPalette>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    let settled = false;
    const finish = (palette: ExpressivePosterPalette) => {
      if (settled) return;
      settled = true;
      setCachedPalette(cleanUrl, palette);
      resolve(palette);
    };

    const timer = window.setTimeout(() => finish(fallback), 2500);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 16;
        canvas.height = 16;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          finish(fallback);
          return;
        }
        ctx.drawImage(img, 0, 0, 16, 16);
        const { data } = ctx.getImageData(0, 0, 16, 16);

        let weightedHueX = 0;
        let weightedHueY = 0;
        let weightedSat = 0;
        let totalWeight = 0;

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 180) continue;
          const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
          if (l < 14 || l > 88 || s < 14) continue;
          const weight = (s / 100) * (1 - Math.abs(l - 50) / 52);
          if (weight <= 0.04) continue;
          const rad = (h * Math.PI) / 180;
          weightedHueX += Math.cos(rad) * weight;
          weightedHueY += Math.sin(rad) * weight;
          weightedSat += s * weight;
          totalWeight += weight;
        }

        if (totalWeight <= 0.1) {
          finish(fallback);
          return;
        }

        const avgHue = ((Math.atan2(weightedHueY, weightedHueX) * 180) / Math.PI + 360) % 360;
        const avgSat = weightedSat / totalWeight;
        finish(buildPaletteFromHue(avgHue, avgSat, 'canvas'));
      } catch {
        finish(fallback);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      finish(fallback);
    };

    img.src = cleanUrl;
  });
}

export function useExpressivePosterPalette(imageUrl?: string | null): ExpressivePosterPalette {
  const [palette, setPalette] = useState<ExpressivePosterPalette>(() =>
    imageUrl ? paletteLruCache.get(imageUrl) || buildDeterministicPosterPalette(imageUrl) : DEFAULT_PALETTE
  );

  useEffect(() => {
    let active = true;
    if (!imageUrl) {
      setPalette(DEFAULT_PALETTE);
      return;
    }
    const cached = paletteLruCache.get(imageUrl);
    if (cached) {
      setPalette(cached);
      return;
    }
    setPalette(buildDeterministicPosterPalette(imageUrl));
    void extractExpressivePosterPalette(imageUrl).then((resolved) => {
      if (active) setPalette(resolved);
    });
    return () => {
      active = false;
    };
  }, [imageUrl]);

  return palette;
}
