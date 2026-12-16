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
