import { useEffect, useMemo, useState } from 'react';
import {
  applyAmbientRgb,
  extractDominantColorFromImage,
  fallbackAmbientRgbFromSeed,
  formatAmbientRgba,
  type AmbientRgb,
} from '../utils/ambientBackdrop';

interface UseDominantColorOptions {
  fallbackSeed?: string;
  applyToDocument?: boolean;
  enabled?: boolean;
}

export interface DominantColorResult {
  rgb: AmbientRgb;
  cssRgb: string;
  glowStrong: string;
  glowSoft: string;
  topAmbientGradient: string;
}

export function useDominantColor(
  imageUrl?: string | null,
  options: UseDominantColorOptions = {}
): DominantColorResult {
  const { fallbackSeed = '', applyToDocument = false, enabled = true } = options;
  const initialSeed = fallbackSeed || imageUrl || 'riffantv';

  const [rgb, setRgb] = useState<AmbientRgb>(() => fallbackAmbientRgbFromSeed(initialSeed));

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const immediateFallback = fallbackAmbientRgbFromSeed(fallbackSeed || imageUrl || 'riffantv');
    setRgb(immediateFallback);

    if (!imageUrl) {
      if (applyToDocument) applyAmbientRgb(immediateFallback);
      return;
    }

    void extractDominantColorFromImage(imageUrl, fallbackSeed).then((extracted) => {
      if (cancelled) return;
      setRgb(extracted);
      if (applyToDocument) applyAmbientRgb(extracted);
    });

    return () => {
      cancelled = true;
    };
  }, [imageUrl, fallbackSeed, applyToDocument, enabled]);

  return useMemo(() => {
    const cssRgb = `${rgb.r}, ${rgb.g}, ${rgb.b}`;
    const glowStrong = formatAmbientRgba(rgb, 0.42);
    const glowSoft = formatAmbientRgba(rgb, 0.16);
    const topAmbientGradient = `radial-gradient(ellipse 110% 72% at 50% -6%, ${formatAmbientRgba(
      rgb,
      0.46
    )} 0%, ${formatAmbientRgba(rgb, 0.22)} 38%, rgba(0, 0, 0, 0) 76%)`;
    return { rgb, cssRgb, glowStrong, glowSoft, topAmbientGradient };
  }, [rgb]);
}
