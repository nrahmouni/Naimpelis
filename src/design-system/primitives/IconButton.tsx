import React from 'react';
import { createCva, type VariantProps } from './cva';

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
  /**
   * MEJORA 60: label accesible obligatorio para lectores de pantalla
   * (o marca el botón como decorativo con aria-hidden explícito en props).
   */
  'aria-label'?: string;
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
