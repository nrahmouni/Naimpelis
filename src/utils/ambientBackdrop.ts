/**
 * GPU-friendly Live Ambilight Engine for RiffanTV.
 * Extracts real dominant artwork colors (with CORS-safe fallback & RAM LRU cache)
 * and drives `--ambient-rgb` + `--ambient-poster-glow` CSS custom properties.
 */

export type AmbientWorldKey =
  | 'entry'
  | 'tv'
  | 'futbol'
  | 'champions'
  | 'movistardazn'
  | 'cine'
  | 'music'
  | 'juegos'
  | 'cinestudio'
  | 'sala'
  | 'server'
  | string;

export interface AmbientRgb {
  r: number;
  g: number;
  b: number;
}

const WORLD_AMBIENT_RGB: Readonly<Record<string, AmbientRgb>> = {
  entry: { r: 124, g: 58, b: 237 },
  tv: { r: 14, g: 165, b: 233 },
  futbol: { r: 16, g: 185, b: 129 },
  champions: { r: 37, g: 99, b: 235 },
  movistardazn: { r: 225, g: 29, b: 72 },
  cine: { r: 139, g: 92, b: 246 },
  music: { r: 59, g: 130, b: 246 },
  juegos: { r: 168, g: 85, b: 247 },
  cinestudio: { r: 245, g: 158, b: 11 },
  sala: { r: 139, g: 92, b: 246 },
  server: { r: 100, g: 116, b: 139 },
};

const CINEMATIC_FALLBACK_PALETTE: readonly AmbientRgb[] = [
  { r: 196, g: 30, b: 58 },
  { r: 30, g: 96, b: 196 },
  { r: 132, g: 58, b: 214 },
  { r: 194, g: 88, b: 28 },
  { r: 16, g: 148, b: 124 },
  { r: 180, g: 46, b: 118 },
  { r: 42, g: 128, b: 186 },
];

const HEX_COLOR_RE = /^#([0-9a-fA-F]{6})$/;
const DOMINANT_COLOR_CACHE = new Map<string, AmbientRgb>();
const MAX_CACHE_SIZE = 72;

function toSmallSampleUrl(url: string): string {
  if (url.includes('image.tmdb.org/t/p/')) {
    return url.replace(/\/t\/p\/[^/]+\//, '/t/p/w185/');
  }
  return url;
}

export function fallbackAmbientRgbFromSeed(seedText: string): AmbientRgb {
  let hash = 0;
  for (let i = 0; i < seedText.length; i += 1) {
    hash = (hash * 31 + seedText.charCodeAt(i)) >>> 0;
  }
  return CINEMATIC_FALLBACK_PALETTE[hash % CINEMATIC_FALLBACK_PALETTE.length];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): AmbientRgb {
  if (s === 0) {
    const v = Math.round(l * 255);
    return { r: v, g: v, b: v };
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, h) * 255),
    b: Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  };
}

export function normalizeForOledAmbient(rgb: AmbientRgb): AmbientRgb {
  const [h, s, l] = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const boostedS = s < 0.14 ? Math.max(0.18, s * 1.3) : Math.min(0.84, Math.max(0.38, s * 1.18));
  const clampedL = Math.min(0.52, Math.max(0.3, l));
  return hslToRgb(h, boostedS, clampedL);
}

export function formatAmbientRgba(rgb: AmbientRgb, alpha: number): string {
  const safeAlpha = Math.max(0, Math.min(1, alpha));
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${safeAlpha.toFixed(3)})`;
}

export function extractDominantColorFromImage(
  imageUrl?: string | null,
  fallbackSeed = ''
): Promise<AmbientRgb> {
  const seed = fallbackSeed || imageUrl || 'riffantv';
  if (!imageUrl || typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(fallbackAmbientRgbFromSeed(seed));
  }

  const sampleUrl = toSmallSampleUrl(imageUrl);
  const cached = DOMINANT_COLOR_CACHE.get(sampleUrl);
  if (cached) return Promise.resolve(cached);

  return new Promise<AmbientRgb>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';

    let settled = false;
    const finish = (rgb: AmbientRgb) => {
      if (settled) return;
      settled = true;
      if (DOMINANT_COLOR_CACHE.size >= MAX_CACHE_SIZE) {
        const firstKey = DOMINANT_COLOR_CACHE.keys().next().value;
        if (firstKey) DOMINANT_COLOR_CACHE.delete(firstKey);
      }
      DOMINANT_COLOR_CACHE.set(sampleUrl, rgb);
      resolve(rgb);
    };

    const timer = window.setTimeout(() => {
      finish(fallbackAmbientRgbFromSeed(seed));
    }, 1800);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        const size = 20;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          finish(fallbackAmbientRgbFromSeed(seed));
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let weightTotal = 0;

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 180) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = (max + min) * 0.5;
          if (lum < 22 || lum > 238) continue;
          const sat = max === 0 ? 0 : (max - min) / max;
          const weight = 0.25 + sat * sat * 2.4;
          rSum += r * weight;
          gSum += g * weight;
          bSum += b * weight;
          weightTotal += weight;
        }

        if (weightTotal <= 0.01) {
          finish(fallbackAmbientRgbFromSeed(seed));
          return;
        }

        finish(
          normalizeForOledAmbient({
            r: Math.round(rSum / weightTotal),
            g: Math.round(gSum / weightTotal),
            b: Math.round(bSum / weightTotal),
          })
        );
      } catch {
        finish(fallbackAmbientRgbFromSeed(seed));
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      finish(fallbackAmbientRgbFromSeed(seed));
    };

    img.src = sampleUrl;
  });
}

export function hexToAmbientRgba(hex: string, alpha = 0.16): string | null {
  const match = HEX_COLOR_RE.exec(hex.trim());
  if (!match) return null;
  const raw = match[1];
  const r = parseInt(raw.slice(0, 2), 16);
  const g = parseInt(raw.slice(2, 4), 16);
  const b = parseInt(raw.slice(4, 6), 16);
  const safeAlpha = Math.max(0.04, Math.min(0.28, alpha));
  return `rgba(${r}, ${g}, ${b}, ${safeAlpha.toFixed(2)})`;
}

export function resolveWorldAmbientRgb(world: AmbientWorldKey): AmbientRgb {
  return WORLD_AMBIENT_RGB[world] ?? WORLD_AMBIENT_RGB.entry;
}

export function resolveWorldAmbientTint(
  world: AmbientWorldKey,
  accentHexOverride?: string | null
): string {
  if (accentHexOverride) {
    const custom = hexToAmbientRgba(accentHexOverride, 0.17);
    if (custom) return custom;
  }
  const rgb = resolveWorldAmbientRgb(world);
  return formatAmbientRgba(rgb, 0.18);
}

export function applyAmbientRgb(rgb: AmbientRgb): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isLite =
    root.getAttribute('data-lite') === 'true' ||
    (document.body && document.body.classList.contains('rtv-perf-lite'));
  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  root.style.setProperty('--ambient-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);
  root.style.setProperty(
    '--ambient-poster-glow',
    formatAmbientRgba(rgb, isLite || reducedMotion ? 0.1 : 0.24)
  );
}

export function applyAmbientTint(
  world: AmbientWorldKey,
  accentHexOverride?: string | null
): string {
  const tint = resolveWorldAmbientTint(world, accentHexOverride);
  if (typeof document === 'undefined') return tint;

  const rgb = resolveWorldAmbientRgb(world);
  const root = document.documentElement;
  const isLite =
    root.getAttribute('data-lite') === 'true' ||
    (document.body && document.body.classList.contains('rtv-perf-lite'));
  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  root.style.setProperty('--ambient-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);
  root.style.setProperty(
    '--ambient-poster-glow',
    isLite || reducedMotion ? 'rgba(145, 70, 255, 0.08)' : tint
  );
  return tint;
}
