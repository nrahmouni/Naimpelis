import React from 'react';
import { RIFFAN_MARK_BODY, RIFFAN_MARK_LEG, RIFFAN_MARK_BG, RIFFAN_MARK_WHITE, RIFFAN_MARK_ACCENT } from '../design-system/brandGeometry';

export interface RiffanBrandLogoProps {
  size?: number;
  className?: string;
  animated?: boolean;
  withFrame?: boolean;
  frameStyle?: 'glass' | 'none' | 'obsidian';
  live?: boolean;
  variant?: 'mark' | 'wordmark' | 'full' | 'monochrome';
}

export const RiffanMarkSvg: React.FC<React.SVGProps<SVGSVGElement> & { framed?: boolean; monochrome?: boolean }> = ({ framed = true, monochrome = false, ...props }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="RiffanTV" {...props}>
    {framed && <rect width="512" height="512" rx="112" fill={RIFFAN_MARK_BG} />}
    <path d={RIFFAN_MARK_BODY} fillRule="evenodd" fill={monochrome ? 'currentColor' : RIFFAN_MARK_WHITE} />
    <path d={RIFFAN_MARK_LEG} fill={monochrome ? 'currentColor' : RIFFAN_MARK_ACCENT} />
  </svg>
);

export const RiffanBrandLogo: React.FC<RiffanBrandLogoProps> = ({
  size = 40, className = '', animated = false, withFrame = true, frameStyle, live = false, variant = 'mark',
}) => {
  const mono = variant === 'monochrome';
  const framed = !mono && (frameStyle ? frameStyle !== 'none' : withFrame);
  const mark = <span className={`relative inline-flex shrink-0 ${animated ? 'rtv-brand-reveal' : ''}`} style={{width:size,height:size}}>
    <RiffanMarkSvg framed={framed} monochrome={mono} className="w-full h-full" />
    {live && <span className="absolute top-0 right-0 w-2.5 h-2.5 rounded-full bg-red-500 ring-2 ring-black" title="En directo" />}
  </span>;
  const word = <span className="rtv-brand-word font-display font-extrabold tracking-tight whitespace-nowrap leading-none" style={{fontSize:Math.max(16,size*.62)}}>Riffan<span className="rtv-brand-tv">TV</span></span>;
  return <span className={`inline-flex items-center gap-1.5 shrink-0 select-none ${className}`} aria-label="RiffanTV">
    {variant !== 'wordmark' && mark}{(variant === 'full' || variant === 'wordmark') && word}
  </span>;
};

export const NaimBrandLogo = RiffanBrandLogo;
