import { RibbonMark } from './RibbonMark';
import React from 'react';
import { RIFFAN_TYPE, RIFFAN_TV, RIFFAN_MARK_BG, RIFFAN_MARK_WHITE, RIFFAN_MARK_ACCENT } from '../design-system/brandGeometry';

export interface RiffanBrandLogoProps {
  size?: number;
  className?: string;
  animated?: boolean;
  withFrame?: boolean;
  frameStyle?: 'glass' | 'none' | 'obsidian';
  live?: boolean;
  variant?: 'mark' | 'wordmark' | 'full' | 'monochrome';
}

export const RiffanMarkSvg: React.FC<React.SVGProps<SVGSVGElement> & { framed?: boolean; monochrome?: boolean; compact?: boolean }> = ({ framed = true, monochrome = false, compact = false, ...props }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="RiffanTV" {...props}>
    {framed && <rect width="512" height="512" rx="112" fill={RIFFAN_MARK_BG} />}
    <RibbonMark mono={monochrome} compact={compact} />
  </svg>
);

export const RiffanBrandLogo: React.FC<RiffanBrandLogoProps> = ({
  size = 40, className = '', animated = false, withFrame = true, frameStyle, live = false, variant = 'mark',
}) => {
  const mono = variant === 'monochrome';
  const framed = !mono && (frameStyle ? frameStyle !== 'none' : withFrame);
  const compact = size <= 30;
  const mark = <span className={`relative inline-flex shrink-0 ${animated ? 'rtv-brand-reveal' : ''}`} style={{width:size,height:size}}>
    <RiffanMarkSvg framed={framed} monochrome={mono} compact={compact} className="w-full h-full drop-shadow-[0_2px_8px_rgba(145,70,255,0.22)]" />
    {live && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#E50914] ring-2 ring-black" title="En directo" />}
  </span>;
  const word = <svg viewBox="0 0 366 50" role="img" aria-label="RiffanTV" className="rtv-brand-word translate-y-[0.5px]" width={size*3.15} height={size*3.15*50/366}>
    <path d={RIFFAN_TYPE} fillRule="evenodd" fill={RIFFAN_MARK_WHITE}/><path d={RIFFAN_TV} fill={RIFFAN_MARK_ACCENT}/>
  </svg>;
  return <span className={`inline-flex items-center gap-1.5 shrink-0 select-none ${className}`} aria-label="RiffanTV">
    {variant !== 'wordmark' && mark}{(variant === 'full' || variant === 'wordmark') && word}
  </span>;
};

export const NaimBrandLogo = RiffanBrandLogo;
