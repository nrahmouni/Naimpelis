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
  /** MEJORA 53: label accesible real para el tablist. */
  ariaLabel?: string;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className = '',
  layoutId,
  compact = false,
  ariaLabel,
}: SegmentedProps<T>) {
  const autoId = useId();
  const pillId = layoutId || `seg-pill-${autoId}`;

  return (
    <div
      role="tablist"
      aria-label={ariaLabel || undefined}
      className={`rtv-segmented ${
        compact
          ? 'w-auto inline-flex p-0.5 rounded-xl gap-0.5'
          : 'w-full min-w-0 p-1 rounded-xl flex items-center gap-1'
      } bg-[#0B0B10] border border-[var(--border-subtle)] items-center overflow-hidden ${className}`}
    >
      {options.map((option) => {
        const isActive = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-pressed={isActive}
            onClick={() => onChange(option.id)}
            className={`relative flex items-center justify-center select-none cursor-pointer active:scale-[0.98] transition-colors duration-150 ${
              compact
                ? 'flex-none min-h-9 px-3.5 py-1 rounded-[10px] text-xs font-semibold gap-1.5'
                : 'flex-1 min-w-0 min-h-10 px-2.5 sm:px-4 py-1.5 rounded-[10px] text-xs font-semibold gap-1.5'
            } ${isActive ? 'text-white font-bold' : 'text-[var(--text-secondary)] hover:text-white'}`}
          >
            {isActive && (
              <motion.span
                layoutId={pillId}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="absolute inset-0 rounded-full bg-white/[0.16] border border-white/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.36),0_4px_14px_rgba(0,0,0,0.32)] pointer-events-none"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10 flex items-center justify-center gap-1.5 min-w-0 max-w-full">
              {option.icon && <span className="shrink-0">{option.icon}</span>}
              <span className="whitespace-nowrap truncate">{option.label}</span>
              {option.badge !== undefined && option.badge !== 0 && option.badge !== '0' && (
                <span
                  className={`text-[10px] font-mono font-bold leading-none tabular-nums shrink-0 ${
                    isActive ? 'text-white/85' : 'text-[var(--text-muted)]'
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
