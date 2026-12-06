import React from 'react';
import { Music2 } from 'lucide-react';

interface RiffanMusicLogoProps {
  variant?: 'mark' | 'full';
  size?: number;
  frameStyle?: 'obsidian' | 'glass' | 'minimal';
  withFrame?: boolean;
  animated?: boolean;
}

export const RiffanMusicLogo: React.FC<RiffanMusicLogoProps> = ({
  variant = 'full',
  size = 24,
  frameStyle = 'obsidian',
  withFrame = true,
  animated = false,
}) => {
  const markSize = variant === 'mark' ? size : Math.max(16, Math.round(size * 1.15));
  const frameClass = withFrame
    ? frameStyle === 'obsidian'
      ? 'rounded-xl bg-gradient-to-br from-[#1D4ED8]/30 to-[#0F172A] border border-[#3B82F6]/35'
      : 'rounded-xl bg-[#3B82F6]/15 border border-[#3B82F6]/30'
    : '';

  const iconEl = (
    <span
      className={`inline-flex items-center justify-center shrink-0 text-[#60A5FA] ${frameClass} ${
        animated ? 'transition-transform duration-200' : ''
      }`}
      style={{ width: withFrame ? markSize : undefined, height: withFrame ? markSize : undefined }}
    >
      <Music2 style={{ width: Math.round(markSize * 0.52), height: Math.round(markSize * 0.52) }} />
    </span>
  );

  if (variant === 'mark') {
    return iconEl;
  }

  return (
    <span className="inline-flex items-center gap-1.5 font-extrabold tracking-tight text-white">
      {iconEl}
      <span style={{ fontSize: Math.max(12, Math.round(size * 0.88)) }}>
        Riffan <span className="text-[#60A5FA]">Music</span>
      </span>
    </span>
  );
};
