import React from 'react';

export interface FocusRingProps {
  children: React.ReactNode;
  className?: string;
  tvFocusable?: boolean;
  tone?: 'brand' | 'cyan' | 'neutral';
}

export const FocusRing: React.FC<FocusRingProps> = ({
  children,
  className = '',
  tvFocusable = false,
  tone = 'brand',
}) => {
  const toneRing =
    tone === 'cyan'
      ? 'focus-within:ring-[var(--accent-cyan)]/75'
      : tone === 'neutral'
      ? 'focus-within:ring-white/75'
      : 'focus-within:ring-[var(--brand-glow)]/80';

  return (
    <div
      data-tv-focusable={tvFocusable ? 'true' : undefined}
      className={`rounded-[var(--radius-md)] focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-offset-[var(--bg-obsidian)] transition-shadow duration-150 ${toneRing} ${className}`}
    >
      {children}
    </div>
  );
};
