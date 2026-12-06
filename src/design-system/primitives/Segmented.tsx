import React, { useId } from 'react';
import { motion } from 'motion/react';

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
}

export interface SegmentedProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  layoutId?: string;
  compact?: boolean;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className = '',
  layoutId,
  compact = false,
}: SegmentedProps<T>) {
  const autoId = useId();
  const pillId = layoutId || `seg-pill-${autoId}`;

  return (
    <div
      className={`${
        compact
          ? 'w-auto inline-flex p-0.5 rounded-full gap-0.5'
          : 'w-full min-w-0 p-1 rounded-full flex items-center gap-1'
      } bg-white/[0.05] border border-[var(--border-subtle)] items-center overflow-hidden ${className}`}
    >
      {options.map((option) => {
        const isActive = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            onClick={() => onChange(option.id)}
            className={`relative flex items-center justify-center select-none cursor-pointer active:scale-[0.98] transition-colors duration-150 ${
              compact
                ? 'flex-none min-h-9 px-3.5 py-1 rounded-full text-xs font-semibold gap-1.5'
                : 'flex-1 min-w-0 min-h-10 px-2.5 sm:px-4 py-1.5 rounded-full text-xs font-bold gap-1.5'
            } ${isActive ? 'text-white' : 'text-[var(--text-secondary)] hover:text-white'}`}
          >
            {isActive && (
              <motion.span
                layoutId={pillId}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="absolute inset-0 rounded-full bg-[var(--brand-primary)] border border-[var(--brand-glow)]/40"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10 flex items-center justify-center gap-1.5 min-w-0 max-w-full">
              {option.icon && <span className="shrink-0">{option.icon}</span>}
              <span className="whitespace-nowrap truncate">{option.label}</span>
              {option.badge !== undefined && option.badge !== 0 && option.badge !== '0' && (
                <span
                  className={`text-[10px] font-mono font-bold leading-none tabular-nums shrink-0 ${
                    isActive ? 'opacity-85' : 'text-[var(--text-muted)]'
                  }`}
                >
                  · {option.badge}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export const SegmentedControl = Segmented;
export type SegmentedControlProps<T extends string> = SegmentedProps<T>;
