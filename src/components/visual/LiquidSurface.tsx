/**
 * @module LiquidSurface
 * @description Optical Liquid Glass surface primitive. Uses live SVG displacement refraction
 * on Chromium and degrades seamlessly to multi-layer Fresnel specular glass on Safari/WebKit.
 * Fully respects prefers-reduced-transparency and data-lite mode.
 */
import React from 'react';
import { LIQUID_GLASS_FILTER_ID, useLiquidGlassOptics } from './LiquidGlassDefs';

export type LiquidSurfaceVariant = 'control' | 'toolbar' | 'capsule' | 'sheet';

export interface LiquidSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: LiquidSurfaceVariant;
  as?: 'div' | 'nav' | 'section';
}

const VARIANT_CLASSES: Record<LiquidSurfaceVariant, string> = {
  control: 'rounded-xl rtv-liquid-control',
  toolbar: 'rounded-2xl rtv-liquid-toolbar',
  capsule: 'rounded-full rtv-liquid-capsule',
  sheet: 'rounded-3xl rtv-liquid-sheet',
};

export const LiquidSurface: React.FC<LiquidSurfaceProps> = ({
  variant = 'control',
  as = 'div',
  className = '',
  children,
  ...rest
}) => {
  const useSvgRefraction = useLiquidGlassOptics();
  const Tag = as;

  return (
    <Tag
      data-liquid-mode={useSvgRefraction ? 'svg-refract' : 'fresnel-fallback'}
      data-liquid-filter={useSvgRefraction ? LIQUID_GLASS_FILTER_ID : undefined}
      className={`rtv-liquid-surface ${VARIANT_CLASSES[variant]} ${className}`}
      {...rest}
    >
      {children}
    </Tag>
  );
};
