/**
 * @module src/components/ui/riffan2026UiKit
 * @description Unified 2026 UI/UX primitives for Riffan TV powered by:
 * - `@base-ui/react` (accessible dialogs, tooltips, popovers without focus/z-index conflicts)
 * - `@number-flow/react` (spring-physics rolling numbers for live scores & studio telemetry)
 * - `vaul` (iOS-grade swipe-to-dismiss mobile bottom sheets)
 * - `sileo` (SVG physics-morphing toast feedback)
 * - `embla-carousel-react` (60fps native-inertia horizontal carousels for rails & hero)
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import NumberFlow from '@number-flow/react';
import { Drawer } from 'vaul';
import { sileo, type SileoOptions } from 'sileo';
import useEmblaCarousel from 'embla-carousel-react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

// ============================================================================
// 1. SILEO PHYSICS TOASTS
// ============================================================================
export const notifyRiffanToast = {
  success(title: string, description?: string) {
    return sileo.success({ title, description, duration: 3200 });
  },
  info(title: string, description?: string) {
    return sileo.info({ title, description, duration: 3200 });
  },
  warning(title: string, description?: string) {
    return sileo.warning({ title, description, duration: 3800 });
  },
  error(title: string, description?: string) {
    return sileo.error({ title, description, duration: 4500 });
  },
  custom(opts: SileoOptions) {
    return sileo.show(opts);
  },
};

// ============================================================================
// 2. NUMBERFLOW ANIMATED SCORE & METRIC READOUTS
// ============================================================================
export const AnimatedScoreNumber: React.FC<{
  value: number;
  className?: string;
}> = ({ value, className = '' }) => (
  <NumberFlow
    value={Number.isFinite(value) ? value : 0}
    className={`font-mono tabular-nums ${className}`}
  />
);

export const AnimatedMetricNumber: React.FC<{
  value: number;
  suffix?: string;
  prefix?: string;
  className?: string;
}> = ({ value, suffix, prefix, className = '' }) => (
  <NumberFlow
    value={Number.isFinite(value) ? value : 0}
    prefix={prefix}
    suffix={suffix}
    className={`font-mono tabular-nums ${className}`}
  />
);

// ============================================================================
// 3. VAUL MOBILE-FIRST SPRING BOTTOM SHEET
// ============================================================================
export interface RiffanBottomSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
}

export const RiffanBottomSheet: React.FC<RiffanBottomSheetProps> = ({
  open,
  onOpenChange,
  title,
  subtitle,
  children,
}) => (
  <Drawer.Root open={open} onOpenChange={onOpenChange} shouldScaleBackground>
    <Drawer.Portal>
      <Drawer.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs" />
      <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 mt-24 flex max-h-[88vh] flex-col rounded-t-3xl border-t border-white/15 bg-[#0E1320] text-white outline-none sm:mx-auto sm:max-w-xl">
        <div className="mx-auto mt-3 h-1.5 w-12 shrink-0 rounded-full bg-white/20" />
        {(title || subtitle) && (
          <div className="flex items-start justify-between gap-3 px-5 pt-3 pb-2 border-b border-white/10">
            <div className="min-w-0">
              {title && (
                <Drawer.Title className="text-sm font-bold text-white truncate">
                  {title}
                </Drawer.Title>
              )}
              {subtitle && (
                <Drawer.Description className="text-xs text-slate-400 truncate mt-0.5">
                  {subtitle}
                </Drawer.Description>
              )}
            </div>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
              aria-label="Cerrar panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </Drawer.Content>
    </Drawer.Portal>
  </Drawer.Root>
);

// ============================================================================
// 4. BASE UI ACCESSIBLE DIALOG & TOOLTIP PRIMITIVES
// ============================================================================
export const RiffanBaseDialog: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}> = ({ open, onOpenChange, title, description, children }) => (
  <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
    <BaseDialog.Portal>
      <BaseDialog.Backdrop className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs transition-opacity" />
      <BaseDialog.Popup className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,32rem)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/15 bg-[#101522] p-5 text-white shadow-2xl outline-none">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <BaseDialog.Title className="text-sm font-bold text-white">{title}</BaseDialog.Title>
            {description && (
              <BaseDialog.Description className="text-xs text-slate-400 mt-0.5">
                {description}
              </BaseDialog.Description>
            )}
          </div>
          <BaseDialog.Close className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white">
            <X className="w-4 h-4" />
          </BaseDialog.Close>
        </div>
        {children}
      </BaseDialog.Popup>
    </BaseDialog.Portal>
  </BaseDialog.Root>
);

export const RiffanBaseTooltip: React.FC<{
  label: string;
  children: React.ReactElement;
}> = ({ label, children }) => (
  <BaseTooltip.Provider delay={200}>
    <BaseTooltip.Root>
      <BaseTooltip.Trigger render={children} />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner sideOffset={6}>
          <BaseTooltip.Popup className="z-50 rounded-lg border border-white/15 bg-[#0B0F1A] px-2.5 py-1 text-[11px] font-medium text-white shadow-xl">
            {label}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  </BaseTooltip.Provider>
);

// ============================================================================
// 5. EMBLA 60FPS NATIVE-INERTIA CAROUSEL RAIL
// ============================================================================
export interface RiffanEmblaRailProps<T> {
  items: T[];
  renderItem: (item: T, index: number) => React.ReactNode;
  loop?: boolean;
  align?: 'start' | 'center' | 'end';
  slideClassName?: string;
  showArrows?: boolean;
}

export function RiffanEmblaRail<T>({
  items,
  renderItem,
  loop = false,
  align = 'start',
  slideClassName = 'flex-[0_0_100%] min-w-0',
  showArrows = true,
}: RiffanEmblaRailProps<T>) {
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop, align, dragFree: !loop });
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const syncButtons = useCallback(() => {
    if (!emblaApi) return;
    setCanPrev(emblaApi.canScrollPrev());
    setCanNext(emblaApi.canScrollNext());
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return;
    syncButtons();
    emblaApi.on('select', syncButtons);
    emblaApi.on('reInit', syncButtons);
    return () => {
      emblaApi.off('select', syncButtons);
      emblaApi.off('reInit', syncButtons);
    };
  }, [emblaApi, syncButtons]);

  if (!items.length) return null;

  return (
    <div className="relative group">
      <div ref={emblaRef} className="overflow-hidden">
        <div className="flex gap-3">
          {items.map((item, idx) => (
            <div key={idx} className={slideClassName}>
              {renderItem(item, idx)}
            </div>
          ))}
        </div>
      </div>
      {showArrows && items.length > 1 && (
        <>
          {canPrev && (
            <button
              type="button"
              onClick={() => emblaApi?.scrollPrev()}
              className="absolute left-2 top-1/2 -translate-y-1/2 z-10 rounded-full border border-white/15 bg-black/70 p-2 text-white backdrop-blur-md hover:bg-black/90 transition-opacity opacity-0 group-hover:opacity-100"
              aria-label="Anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
          {canNext && (
            <button
              type="button"
              onClick={() => emblaApi?.scrollNext()}
              className="absolute right-2 top-1/2 -translate-y-1/2 z-10 rounded-full border border-white/15 bg-black/70 p-2 text-white backdrop-blur-md hover:bg-black/90 transition-opacity opacity-0 group-hover:opacity-100"
              aria-label="Siguiente"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </>
      )}
    </div>
  );
}
