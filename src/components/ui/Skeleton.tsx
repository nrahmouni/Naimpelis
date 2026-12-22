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
    const baseClasses = 'rtv-obsidian-skeleton skeleton-shimmer bg-[#0F0F14]';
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
      className="flex flex-col gap-4 py-4 overflow-hidden"
    >
      <Skeleton variant="text" className="w-48 h-5 ml-1" />
      <div className="flex gap-3.5">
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
    className="rtv-obsidian-hero-skeleton relative w-full min-h-[420px] sm:min-h-[440px] lg:min-h-[480px] rounded-[20px] overflow-hidden bg-[var(--bg-surface,#0B0B0E)] border border-white/[0.06] p-5 sm:p-8 flex flex-col justify-end gap-3"
  >
    <Skeleton className="w-28 h-4" rounded="sm" />
    <Skeleton className="w-2/3 max-w-md h-9" rounded="md" />
    <Skeleton className="w-1/2 max-w-sm h-4 opacity-70" rounded="sm" />
    <div className="flex items-center gap-3 pt-1">
      <Skeleton className="w-32 h-11" rounded="md" />
      <Skeleton className="w-28 h-11 opacity-70" rounded="md" />
    </div>
  </div>
));
HeroSkeleton.displayName = 'HeroSkeleton';

export const ChannelRowSkeleton: React.FC<{ rows?: number }> = React.memo(({ rows = 4 }) => (
  <div role="status" aria-busy="true" aria-label="Cargando canales..." className="space-y-2">
    {Array.from({ length: rows }).map((_, i) => (
      <div
        key={i}
        className="flex items-center gap-3 min-h-[70px] px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface,#0B0B0E)] border border-white/[0.06]"
      >
        <Skeleton className="w-14 h-9 shrink-0" rounded="md" />
        <div className="flex-1 space-y-2 min-w-0">
          <Skeleton variant="text" className="w-36 h-3.5" />
          <Skeleton variant="text" className="w-52 max-w-[75%] h-3 opacity-60" />
          <Skeleton className="w-40 max-w-[55%] h-1 opacity-50" rounded="full" />
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Skeleton className="w-9 h-9" rounded="md" />
          <Skeleton className="w-9 h-9" rounded="md" />
        </div>
      </div>
    ))}
  </div>
));
ChannelRowSkeleton.displayName = 'ChannelRowSkeleton';

export const VideoGridSkeleton: React.FC<{ count?: number; ariaLabel?: string }> = React.memo(
  ({ count = 6, ariaLabel = 'Cargando vídeos...' }) => (
    <div
      role="status"
      aria-busy="true"
      aria-label={ariaLabel}
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
    >
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-2xl overflow-hidden bg-[#101010] p-3 space-y-3">
          <Skeleton className="aspect-video w-full" rounded="lg" />
          <div className="space-y-2">
            <Skeleton variant="text" className="w-5/6 h-4" />
            <Skeleton variant="text" className="w-1/2 h-3 opacity-60" />
          </div>
          <div className="flex items-center gap-2 pt-1">
            <Skeleton className="flex-1 h-10" rounded="lg" />
            <Skeleton className="w-10 h-10 shrink-0" rounded="lg" />
          </div>
        </div>
      ))}
    </div>
  )
);
VideoGridSkeleton.displayName = 'VideoGridSkeleton';

export const MatchListSkeleton: React.FC<{ count?: number }> = React.memo(({ count = 5 }) => (
  <div role="status" aria-busy="true" aria-label="Cargando partidos..." className="space-y-2.5">
    {Array.from({ length: count }).map((_, i) => (
      <div
        key={i}
        className="flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-[#111218] min-h-[88px]"
      >
        <div className="flex-1 min-w-0 space-y-2">
          <Skeleton variant="text" className="w-28 h-3 opacity-60" />
          <div className="flex items-center gap-2.5">
            <Skeleton variant="circle" className="w-7 h-7 shrink-0" />
            <Skeleton variant="text" className="w-36 h-4" />
          </div>
          <div className="flex items-center gap-2.5">
            <Skeleton variant="circle" className="w-7 h-7 shrink-0" />
            <Skeleton variant="text" className="w-32 h-4" />
          </div>
        </div>
        <div className="flex flex-col items-end gap-2 shrink-0">
          <Skeleton className="w-20 h-9" rounded="lg" />
          <Skeleton variant="text" className="w-14 h-3 opacity-60" />
        </div>
      </div>
    ))}
  </div>
));
MatchListSkeleton.displayName = 'MatchListSkeleton';

export const GameGridSkeleton: React.FC<{ count?: number }> = React.memo(({ count = 8 }) => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Cargando juegos..."
    className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5"
  >
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="rounded-xl bg-[#111218] overflow-hidden p-3 space-y-2.5">
        <Skeleton className="aspect-[16/10] w-full" rounded="md" />
        <Skeleton variant="text" className="w-3/4 h-4" />
        <Skeleton variant="text" className="w-1/2 h-3 opacity-60" />
      </div>
    ))}
  </div>
));
GameGridSkeleton.displayName = 'GameGridSkeleton';

export const SearchResultsSkeleton: React.FC<{ count?: number }> = React.memo(({ count = 6 }) => (
  <div role="status" aria-busy="true" aria-label="Buscando..." className="space-y-2.5 p-2">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="flex items-center gap-3 p-2.5 rounded-xl bg-[#111218]">
        <Skeleton className="w-12 h-16 shrink-0" rounded="md" />
        <div className="flex-1 space-y-2">
          <Skeleton variant="text" className="w-2/3 h-4" />
          <Skeleton variant="text" className="w-1/3 h-3 opacity-60" />
        </div>
      </div>
    ))}
  </div>
));
SearchResultsSkeleton.displayName = 'SearchResultsSkeleton';

export const DetailsCastSkeleton: React.FC<{ count?: number }> = React.memo(({ count = 6 }) => (
  <div role="status" aria-busy="true" aria-label="Cargando reparto..." className="flex gap-3 overflow-hidden">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="w-24 shrink-0 flex flex-col items-center gap-2">
        <Skeleton variant="circle" className="w-16 h-16" />
        <Skeleton variant="text" className="w-20 h-3" />
        <Skeleton variant="text" className="w-14 h-2.5 opacity-60" />
      </div>
    ))}
  </div>
));
DetailsCastSkeleton.displayName = 'DetailsCastSkeleton';

export const AppShellSkeleton: React.FC<{ label?: string }> = React.memo(
  ({ label = 'Cargando sección...' }) => (
    <div role="status" aria-busy="true" aria-label={label} className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 space-y-6">
      <HeroSkeleton />
      <RailSkeleton items={6} ariaLabel={label} />
      <RailSkeleton items={6} ariaLabel={label} />
    </div>
  )
);
AppShellSkeleton.displayName = 'AppShellSkeleton';
