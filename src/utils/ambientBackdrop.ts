/**
 * GPU-friendly Live Ambilight Engine for RiffanTV.
 * Drives a single CSS custom property (`--ambient-poster-glow`) with zero blur filters,
 * respecting `prefers-reduced-motion` and low-power / lite device flags.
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

const WORLD_AMBIENT_TINTS: Readonly<Record<string, string>> = {
  entry: 'rgba(145, 70, 255, 0.16)',
  tv: 'rgba(56, 189, 248, 0.15)',
  futbol: 'rgba(16, 185, 129, 0.16)',
  champions: 'rgba(56, 189, 248, 0.17)',
  movistardazn: 'rgba(255, 59, 48, 0.15)',
  cine: 'rgba(145, 70, 255, 0.15)',
  music: 'rgba(59, 130, 246, 0.16)',
  juegos: 'rgba(168, 85, 247, 0.17)',
  cinestudio: 'rgba(245, 158, 11, 0.15)',
  sala: 'rgba(145, 70, 255, 0.17)',
  server: 'rgba(113, 118, 138, 0.12)',
};

const HEX_COLOR_RE = /^#([0-9a-fA-F]{6})$/;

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

export function resolveWorldAmbientTint(
  world: AmbientWorldKey,
  accentHexOverride?: string | null
): string {
  if (accentHexOverride) {
    const custom = hexToAmbientRgba(accentHexOverride, 0.17);
    if (custom) return custom;
  }
  return WORLD_AMBIENT_TINTS[world] ?? WORLD_AMBIENT_TINTS.entry;
}

export function applyAmbientTint(
  world: AmbientWorldKey,
  accentHexOverride?: string | null
): string {
  const tint = resolveWorldAmbientTint(world, accentHexOverride);
  if (typeof document === 'undefined') return tint;

  const root = document.documentElement;
  const isLite =
    root.getAttribute('data-lite') === 'true' ||
    (document.body && document.body.classList.contains('rtv-perf-lite'));
  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  root.style.setProperty(
    '--ambient-poster-glow',
    isLite || reducedMotion ? 'rgba(145, 70, 255, 0.08)' : tint
  );
  return tint;
}
