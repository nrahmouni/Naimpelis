import React from 'react';
import { createCva, type VariantProps } from './cva';

export const chipVariants = createCva(
  // MEJORA 57: tap target mínimo 44×44 en móvil (min-h-11), 40px en desktop.
  'min-h-11 md:min-h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] transition-all duration-150 border disabled:opacity-45 disabled:pointer-events-none',
  {
    variants: {
      active: {
        true: 'bg-[var(--brand-primary)] text-white border-[var(--brand-glow)]/50 shadow-[0_4px_14px_rgba(124,58,237,0.3)]',
        false:
          'bg-white/[0.05] hover:bg-white/[0.1] border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
      },
    },
    defaultVariants: {
      active: false,
    },
  }
);

export interface ChipProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof chipVariants> {
  children: React.ReactNode;
}

export const Chip: React.FC<ChipProps> = ({
  active = false,
  children,
  className = '',
  ...props
}) => (
  <button type="button" {...props} className={chipVariants({ active, className })}>
    {children}
  </button>
);

const TONE_MAP = {
  neutral: 'bg-white/[0.07] text-[var(--text-secondary)] border-[var(--border-subtle)]',
  brand: 'bg-[var(--brand-primary)]/20 text-[var(--brand-glow)] border-[var(--brand-primary)]/40',
  cyan: 'bg-[var(--accent-cyan)]/15 text-[var(--accent-cyan)] border-[var(--accent-cyan)]/35',
  live: 'bg-[var(--semantic-live)]/20 text-red-300 border-[var(--semantic-live)]/45',
  win: 'bg-[var(--semantic-win)]/18 text-emerald-300 border-[var(--semantic-win)]/40',
  warn: 'bg-[var(--semantic-warn)]/18 text-amber-300 border-[var(--semantic-warn)]/40',
} as const;

export type SemanticTone = keyof typeof TONE_MAP;

export interface TagProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: SemanticTone;
  children: React.ReactNode;
}

export const Tag: React.FC<TagProps> = ({ tone = 'neutral', children, className = '', ...props }) => (
  <span
    {...props}
    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[var(--radius-sm)] border text-[11px] font-semibold tracking-tight leading-none ${TONE_MAP[tone]} ${className}`}
  >
    {children}
  </span>
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: SemanticTone;
  children: React.ReactNode;
}

export const Badge: React.FC<BadgeProps> = ({ tone = 'brand', children, className = '', ...props }) => (
  <span
    {...props}
    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono font-bold uppercase tracking-wider leading-none ${TONE_MAP[tone]} ${className}`}
  >
    {children}
  </span>
);
