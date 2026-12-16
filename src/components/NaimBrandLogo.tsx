import { RibbonMark } from './RibbonMark';
import React, { useId } from 'react';
import {
  RIFFAN_TYPE,
  RIFFAN_TV,
  RIFFAN_MARK_BG,
} from '../design-system/brandGeometry';

export interface RiffanBrandLogoProps {
  size?: number;
  className?: string;
  animated?: boolean;
  withFrame?: boolean;
  frameStyle?: 'glass' | 'none' | 'obsidian';
  live?: boolean;
  variant?: 'mark' | 'wordmark' | 'full' | 'monochrome';
}

export const RiffanMarkSvg: React.FC<
  React.SVGProps<SVGSVGElement> & { framed?: boolean; monochrome?: boolean; compact?: boolean }
> = ({ framed = true, monochrome = false, compact = false, ...props }) => {
  const frameId = 'rmf' + useId().replace(/:/g, '');
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="RiffanTV" {...props}>
      {framed && (
        <>
          <defs>
            <radialGradient id={`${frameId}bg`} cx="24%" cy="18%" r="86%">
              <stop offset="0%" stopColor="#1B1330" />
              <stop offset="56%" stopColor="#0D0B16" />
              <stop offset="100%" stopColor={RIFFAN_MARK_BG} />
            </radialGradient>
          </defs>
          <rect width="512" height="512" rx="116" fill={`url(#${frameId}bg)`} />
          <rect
            x="6"
            y="6"
            width="500"
            height="500"
            rx="110"
            fill="none"
            stroke="rgba(196,181,253,0.16)"
            strokeWidth="12"
          />
        </>
      )}
      <RibbonMark mono={monochrome} compact={compact} />
      {framed && !monochrome && !compact && (
        <path className="rtv-brand-optical-edge" d="M66 116Q66 66 116 66H396Q446 66 446 116" fill="none" stroke="#C4B5FD" strokeWidth="2" strokeLinecap="round" opacity=".32" aria-hidden="true"/>
      )}
    </svg>
  );
};

export const RiffanBrandLogo: React.FC<RiffanBrandLogoProps> = ({
  size = 40,
  className = '',
  animated = false,
  withFrame = true,
  frameStyle,
  live = false,
  variant = 'mark',
}) => {
  const wordId = 'rwm' + useId().replace(/:/g, '');
  const mono = variant === 'monochrome';
  const framed = !mono && (frameStyle ? frameStyle !== 'none' : withFrame);
  const compact = size <= 30;

  const mark = (
    <span
      className={`relative inline-flex shrink-0 ${animated ? 'rtv-brand-reveal rtv-motion-brand' : ''}`}
      style={{ width: size, height: size }}
    >
      <RiffanMarkSvg
        framed={framed}
        monochrome={mono}
        compact={compact}
        className="w-full h-full drop-shadow-[0_2px_10px_rgba(145,70,255,0.28)]"
      />
      {live && (
        <span
          className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#E50914] ring-2 ring-black"
          title="En directo"
        />
      )}
    </span>
  );

  const word = (
    <svg
      viewBox="0 0 366 50"
      role="img"
      aria-label="RiffanTV"
      className="rtv-brand-word translate-y-[0.5px]"
      width={size * 3.15}
      height={(size * 3.15 * 50) / 366}
    >
      {!mono && (
        <defs>
          <linearGradient id={`${wordId}main`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#E5E0FA" />
          </linearGradient>
          <linearGradient id={`${wordId}tv`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#C4B5FD" />
            <stop offset="52%" stopColor="#9146FF" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
        </defs>
      )}
      <path d={RIFFAN_TYPE} fillRule="evenodd" fill={mono ? 'currentColor' : `url(#${wordId}main)`} />
      <path d={RIFFAN_TV} fill={mono ? 'currentColor' : `url(#${wordId}tv)`} />
    </svg>
  );

  return (
    <span className={`inline-flex items-center gap-2 shrink-0 select-none ${className}`} aria-label="RiffanTV">
      {variant !== 'wordmark' && mark}
      {(variant === 'full' || variant === 'wordmark') && word}
    </span>
  );
};

export const NaimBrandLogo = RiffanBrandLogo;
