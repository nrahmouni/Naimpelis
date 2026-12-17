import React from 'react';
import { createCva, type VariantProps } from './cva';
import { RiffanSpinner } from '../icons/RiffanIcons';

export const buttonVariants = createCva(
  'inline-flex items-center justify-center gap-2 font-display font-bold tracking-tight transition-all duration-150 select-none cursor-pointer disabled:opacity-45 disabled:pointer-events-none active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[var(--brand-glow)] focus-visible:outline-offset-2',
  {
    variants: {
      variant: {
        primary:
          'rtv-motion-primary bg-[var(--brand-primary)] hover:bg-[#6D28D9] text-white border border-[var(--brand-glow)]/40 shadow-[0_8px_24px_rgba(124,58,237,0.28)]',
        secondary:
          'bg-[var(--bg-elevated)] hover:bg-white/[0.11] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]',
        ghost:
          'bg-transparent hover:bg-white/[0.08] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent',
        danger:
          'bg-[var(--semantic-live)] hover:bg-[#DC2626] text-white border border-red-400/40',
        glass:
          'glass-panel text-[var(--text-primary)] hover:bg-white/[0.12]',
        light:
          'bg-white hover:bg-zinc-100 text-[#08080C] border border-white/80 shadow-sm',
      },
      size: {
        sm: 'min-h-10 px-3.5 py-2 text-xs rounded-[var(--radius-md)]',
        md: 'min-h-11 px-4 py-2.5 text-xs sm:text-sm rounded-[var(--radius-md)]',
        lg: 'min-h-12 px-6 py-3 text-sm rounded-[var(--radius-md)]',
      },
      fullWidth: {
        true: 'w-full',
        false: '',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
      fullWidth: false,
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      children,
      variant = 'primary',
      size = 'md',
      fullWidth = false,
      loading = false,
      disabled,
      leftIcon,
      rightIcon,
      className = '',
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        {...props}
        disabled={disabled || loading}
        className={buttonVariants({ variant, size, fullWidth, className })}
      >
        {loading ? <RiffanSpinner size={16} tone="current" className="shrink-0" /> : leftIcon}
        {children}
        {rightIcon}
      </button>
    );
  }
);
Button.displayName = 'Button';

export const iconButtonVariants = createCva(
  'inline-flex items-center justify-center rounded-full active:scale-95 transition-all duration-150 select-none cursor-pointer shrink-0 disabled:opacity-45 disabled:pointer-events-none',
  {
    variants: {
      variant: {
        glass:
          'bg-white/[0.06] hover:bg-white/[0.12] border border-[var(--border-subtle)] text-[var(--text-primary)]',
        ghost:
          'bg-transparent hover:bg-white/[0.08] text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
        primary:
          'bg-[var(--brand-primary)] hover:bg-[#6D28D9] text-white border border-[var(--brand-glow)]/40',
        crimson:
          'bg-[var(--brand-primary)] hover:bg-[#6D28D9] text-white border border-[var(--brand-glow)]/40',
      },
      size: {
        sm: 'min-h-10 min-w-10 p-2',
        md: 'min-h-11 min-w-11 p-2.5',
        lg: 'min-h-12 min-w-12 p-3',
      },
      active: {
        true: 'ring-1 ring-[var(--brand-glow)]/60 bg-[var(--brand-primary)]/20 text-white',
        false: '',
      },
    },
    defaultVariants: {
      variant: 'glass',
      size: 'md',
      active: false,
    },
  }
);

export interface IconButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof iconButtonVariants> {
  children: React.ReactNode;
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ children, variant = 'glass', size = 'md', active = false, className = '', type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      {...props}
      className={iconButtonVariants({ variant, size, active, className })}
    >
      {children}
    </button>
  )
);
IconButton.displayName = 'IconButton';

export const chipVariants = createCva(
  'min-h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] transition-all duration-150 border disabled:opacity-45 disabled:pointer-events-none',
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
