import React, { useEffect, useState } from 'react';
import type { AmbientRgb } from '../../utils/ambientBackdrop';
import { formatAmbientRgba } from '../../utils/ambientBackdrop';

interface AmbientTopBackdropProps {
  rgb?: AmbientRgb | null;
  heightClass?: string;
  intensity?: 'subtle' | 'normal' | 'vivid';
  className?: string;
}

function buildRadialGradient(
  rgb: AmbientRgb | null | undefined,
  peakAlpha: number,
  midAlpha: number
): string {
  return rgb
    ? `radial-gradient(ellipse 115% 78% at 50% -10%, ${formatAmbientRgba(
        rgb,
        peakAlpha
      )} 0%, ${formatAmbientRgba(rgb, midAlpha)} 42%, rgba(0, 0, 0, 0) 76%)`
    : `radial-gradient(ellipse 115% 78% at 50% -10%, rgba(var(--ambient-rgb, 124, 58, 237), ${peakAlpha}) 0%, rgba(var(--ambient-rgb, 124, 58, 237), ${midAlpha}) 42%, rgba(0, 0, 0, 0) 76%)`;
}

/**
 * Compositor-only two-layer ambient crossfade (opacity transition instead of
 * non-interpolable CSS radial-gradient background transitions).
 */
export const AmbientTopBackdrop: React.FC<AmbientTopBackdropProps> = React.memo(
  ({ rgb, heightClass = 'h-[400px] sm:h-[460px]', intensity = 'normal', className = '' }) => {
    const peakAlpha = intensity === 'vivid' ? 0.36 : intensity === 'subtle' ? 0.16 : 0.26;
    const midAlpha = intensity === 'vivid' ? 0.14 : intensity === 'subtle' ? 0.06 : 0.1;

    const targetBg = buildRadialGradient(rgb, peakAlpha, midAlpha);
    const [layers, setLayers] = useState<[string, string]>([targetBg, targetBg]);
    const [activeSlot, setActiveSlot] = useState<0 | 1>(0);

    useEffect(() => {
      if (layers[activeSlot] === targetBg) return;
      const nextSlot: 0 | 1 = activeSlot === 0 ? 1 : 0;
      setLayers((prev) => (nextSlot === 0 ? [targetBg, prev[1]] : [prev[0], targetBg]));
      setActiveSlot(nextSlot);
    }, [targetBg, activeSlot, layers]);

    return (
      <div
        aria-hidden="true"
        className={`rtv-ambient-wash pointer-events-none absolute inset-x-0 top-0 z-0 overflow-hidden ${heightClass} ${className}`}
        style={{ opacity: 'var(--ambient-scroll-opacity, 1)' }}
      >
        <div
          className="absolute inset-0 transition-opacity duration-500 ease-out will-change-[opacity]"
          style={{ background: layers[0], opacity: activeSlot === 0 ? 1 : 0 }}
        />
        <div
          className="absolute inset-0 transition-opacity duration-500 ease-out will-change-[opacity]"
          style={{ background: layers[1], opacity: activeSlot === 1 ? 1 : 0 }}
        />
      </div>
    );
  }
);
AmbientTopBackdrop.displayName = 'AmbientTopBackdrop';
