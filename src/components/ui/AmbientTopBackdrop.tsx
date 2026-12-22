import React from 'react';
import type { AmbientRgb } from '../../utils/ambientBackdrop';
import { formatAmbientRgba } from '../../utils/ambientBackdrop';

interface AmbientTopBackdropProps {
  rgb?: AmbientRgb | null;
  heightClass?: string;
  intensity?: 'subtle' | 'normal' | 'vivid';
  className?: string;
}

export const AmbientTopBackdrop: React.FC<AmbientTopBackdropProps> = React.memo(
  ({ rgb, heightClass = 'h-[420px] sm:h-[480px]', intensity = 'normal', className = '' }) => {
    const peakAlpha = intensity === 'vivid' ? 0.5 : intensity === 'subtle' ? 0.24 : 0.38;
    const midAlpha = intensity === 'vivid' ? 0.22 : intensity === 'subtle' ? 0.1 : 0.16;

    const background = rgb
      ? `radial-gradient(ellipse 115% 78% at 50% -10%, ${formatAmbientRgba(
          rgb,
          peakAlpha
        )} 0%, ${formatAmbientRgba(rgb, midAlpha)} 42%, rgba(0, 0, 0, 0) 78%)`
      : `radial-gradient(ellipse 115% 78% at 50% -10%, rgba(var(--ambient-rgb, 124, 58, 237), ${peakAlpha}) 0%, rgba(var(--ambient-rgb, 124, 58, 237), ${midAlpha}) 42%, rgba(0, 0, 0, 0) 78%)`;

    return (
      <div
        aria-hidden="true"
        className={`rtv-ambient-wash pointer-events-none absolute inset-x-0 top-0 z-0 transition-[background] duration-700 ease-out ${heightClass} ${className}`}
        style={{ background, opacity: 'var(--ambient-scroll-opacity, 1)' }}
      />
    );
  }
);
AmbientTopBackdrop.displayName = 'AmbientTopBackdrop';
