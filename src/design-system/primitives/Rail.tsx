import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from '../icons/RiffanIcons';
import { useFocusManager } from '../a11y/useFocusManager';
import { IconButton } from './IconButton';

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
