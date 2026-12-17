import React, { useId, useRef } from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight } from '../icons/RiffanIcons';
import { useFocusManager } from '../a11y/useFocusManager';
import { IconButton } from './ActionPrimitives';

export interface TabOption<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
}

export interface TabsProps<T extends string> {
  items: TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

export function Tabs<T extends string>({ items, value, onChange, className = '' }: TabsProps<T>) {
  const listId = useId();
  return (
    <div
      role="tablist"
      aria-label={listId}
      className={`flex items-center gap-1.5 border-b border-[var(--border-subtle)] overflow-x-auto no-scrollbar ${className}`}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`relative min-h-11 px-4 py-2 text-xs sm:text-sm font-display font-bold whitespace-nowrap inline-flex items-center gap-2 cursor-pointer transition-colors ${
              active
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {item.icon && <span className="shrink-0">{item.icon}</span>}
            <span>{item.label}</span>
            {item.badge !== undefined && (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-white/[0.08] text-[var(--text-secondary)]">
                {item.badge}
              </span>
            )}
            {active && (
              <span
                aria-hidden="true"
                className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-[var(--brand-primary)]"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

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
            onClick={() => onChange(option.id)}
            className={`relative flex items-center justify-center select-none cursor-pointer active:scale-[0.98] transition-colors duration-150 ${
              compact
                ? 'flex-none min-h-9 px-3.5 py-1 rounded-[10px] text-xs font-semibold gap-1.5'
                : 'flex-1 min-w-0 min-h-10 px-2.5 sm:px-4 py-1.5 rounded-[10px] text-xs font-semibold gap-1.5'
            } ${isActive ? 'text-zinc-950' : 'text-[var(--text-secondary)] hover:text-white'}`}
          >
            {isActive && (
              <motion.span
                layoutId={pillId}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="absolute inset-0 rounded-[10px] bg-white shadow-sm"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10 flex items-center justify-center gap-1.5 min-w-0 max-w-full">
              {option.icon && <span className="shrink-0">{option.icon}</span>}
              <span className="whitespace-nowrap truncate">{option.label}</span>
              {option.badge !== undefined && option.badge !== 0 && option.badge !== '0' && (
                <span
                  className={`text-[10px] font-mono font-bold leading-none tabular-nums shrink-0 ${
                    isActive ? 'text-zinc-600' : 'text-[var(--text-muted)]'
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

export interface RailProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  enableArrowKeys?: boolean;
}

export const Rail: React.FC<RailProps> = ({
  title,
  subtitle,
  action,
  children,
  className = '',
  enableArrowKeys = true,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);

  useFocusManager({
    containerRef: trackRef,
    enabled: enableArrowKeys,
    orientation: 'horizontal',
  });

  const scrollByDir = (dir: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(260, Math.round(el.clientWidth * 0.78));
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  return (
    <section className={`space-y-3 ${className}`}>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-[var(--text-primary)] truncate">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs text-[var(--text-secondary)] truncate">{subtitle}</p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {action}
          <div className="hidden md:flex items-center gap-1">
            <IconButton
              size="sm"
              variant="ghost"
              onClick={() => scrollByDir(-1)}
              aria-label={`Desplazar ${title} a la izquierda`}
            >
              <ChevronLeft className="w-4 h-4" />
            </IconButton>
            <IconButton
              size="sm"
              variant="ghost"
              onClick={() => scrollByDir(1)}
              aria-label={`Desplazar ${title} a la derecha`}
            >
              <ChevronRight className="w-4 h-4" />
            </IconButton>
          </div>
        </div>
      </div>

      <div
        ref={trackRef}
        className="flex gap-3.5 sm:gap-4 overflow-x-auto no-scrollbar scroll-snap-x py-1"
      >
        {children}
      </div>
    </section>
  );
};
