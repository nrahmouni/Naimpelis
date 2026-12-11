import React from 'react';

export interface SkeletonProps {
  className?: string;
  variant?: 'rect' | 'circle' | 'text';
  width?: number | string;
  height?: number | string;
  rounded?: 'none' | 'sm' | 'md' | 'lg' | 'full';
}

const VARIANT_CLASSES: Record<NonNullable<SkeletonProps['variant']>, string> = {
  rect: 'rounded-md',
  circle: 'rounded-full',
  text: 'rounded h-4 w-full',
};

const ROUNDED_CLASSES: Record<NonNullable<SkeletonProps['rounded']>, string> = {
  none: 'rounded-none',
  sm: 'rounded-sm',
  md: 'rounded-md',
  lg: 'rounded-xl',
  full: 'rounded-full',
};

export const Skeleton: React.FC<SkeletonProps> = React.memo(
  ({ className = '', variant = 'rect', width, height, rounded }) => {
    const radiusClass = rounded ? ROUNDED_CLASSES[rounded] : VARIANT_CLASSES[variant];
    const baseClasses = 'skeleton-shimmer bg-white/[0.06] border border-white/[0.03]';
    const inlineStyle: React.CSSProperties | undefined =
      width !== undefined || height !== undefined
        ? {
            width: typeof width === 'number' ? `${width}px` : width,
            height: typeof height === 'number' ? `${height}px` : height,
          }
        : undefined;

    return (
      <div
        aria-hidden="true"
        style={inlineStyle}
        className={`${baseClasses} ${variant === 'text' ? 'h-4 w-full' : ''} ${radiusClass} ${className}`}
      />
    );
  }
);
Skeleton.displayName = 'Skeleton';

export const PosterSkeleton: React.FC = React.memo(() => (
  <div className="flex flex-col gap-2 w-full" aria-hidden="true">
    <Skeleton className="aspect-[2/3] w-full" rounded="lg" />
    <Skeleton variant="text" className="w-3/4 h-3.5" />
    <Skeleton variant="text" className="w-1/2 h-3 opacity-55" />
  </div>
));
PosterSkeleton.displayName = 'PosterSkeleton';

export const RailSkeleton: React.FC<{ items?: number; ariaLabel?: string }> = React.memo(
  ({ items = 6, ariaLabel = 'Cargando catálogo...' }) => (
    <div
      role="status"
      aria-busy="true"
      aria-label={ariaLabel}
      className="flex flex-col gap-4 py-4 overflow-hidden bg-[#000000]"
    >
      <Skeleton variant="text" className="w-48 h-5 ml-4" />
      <div className="flex gap-3.5 px-4">
        {Array.from({ length: items }).map((_, i) => (
          <div key={i} className="min-w-[140px] md:min-w-[180px] flex-shrink-0">
            <PosterSkeleton />
          </div>
        ))}
      </div>
    </div>
  )
);
RailSkeleton.displayName = 'RailSkeleton';

export const HeroSkeleton: React.FC = React.memo(() => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Cargando destacado..."
    className="relative w-full aspect-[16/9] sm:aspect-[21/9] max-h-[460px] rounded-2xl overflow-hidden bg-[#050508] border border-white/[0.06] p-5 sm:p-8 flex flex-col justify-end gap-3"
  >
    <Skeleton className="w-28 h-5" rounded="full" />
    <Skeleton className="w-2/3 max-w-md h-8" rounded="md" />
    <Skeleton className="w-1/2 max-w-sm h-4 opacity-70" rounded="sm" />
    <div className="flex items-center gap-3 pt-1">
      <Skeleton className="w-32 h-10" rounded="lg" />
      <Skeleton className="w-28 h-10 opacity-70" rounded="lg" />
    </div>
  </div>
));
HeroSkeleton.displayName = 'HeroSkeleton';

export const ChannelRowSkeleton: React.FC<{ rows?: number }> = React.memo(({ rows = 4 }) => (
  <div role="status" aria-busy="true" aria-label="Cargando canales..." className="space-y-2.5">
    {Array.from({ length: rows }).map((_, i) => (
      <div
        key={i}
        className="flex items-center gap-3 p-3 rounded-xl bg-[#07070B] border border-white/[0.06]"
      >
        <Skeleton variant="circle" className="w-11 h-11 shrink-0" />
        <div className="flex-1 space-y-2">
          <Skeleton variant="text" className="w-40 h-3.5" />
          <Skeleton variant="text" className="w-24 h-3 opacity-60" />
        </div>
        <Skeleton className="w-16 h-7 shrink-0" rounded="md" />
      </div>
    ))}
  </div>
));
ChannelRowSkeleton.displayName = 'ChannelRowSkeleton';
