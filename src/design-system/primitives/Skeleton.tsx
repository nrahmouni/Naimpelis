import React from 'react';

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  rounded?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
}

const RADIUS_MAP = {
  sm: 'rounded-[var(--radius-sm)]',
  md: 'rounded-[var(--radius-md)]',
  lg: 'rounded-[var(--radius-lg)]',
  xl: 'rounded-[var(--radius-xl)]',
  full: 'rounded-full',
} as const;

export const Skeleton: React.FC<SkeletonProps> = ({
  rounded = 'md',
  className = '',
  ...props
}) => (
  <div
    {...props}
    aria-hidden="true"
    className={`bg-white/[0.05] border border-[var(--border-subtle)] skeleton-shimmer ${RADIUS_MAP[rounded]} ${className}`}
  />
);

export const SkeletonPosterGrid: React.FC<{ count?: number; aspect?: 'poster' | 'video' }> = ({
  count = 10,
  aspect = 'poster',
}) => (
  <div
    className={
      aspect === 'poster'
        ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4'
        : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
    }
  >
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className={`relative overflow-hidden rounded-[var(--radius-lg)] bg-white/[0.04] border border-[var(--border-subtle)] skeleton-shimmer ${
          aspect === 'poster' ? 'aspect-[2/3]' : 'aspect-video'
        }`}
      >
        <div className="absolute inset-x-0 bottom-0 p-3.5 space-y-2 bg-gradient-to-t from-black/80 to-transparent">
          <div className="h-3.5 w-3/4 rounded-full bg-white/10" />
          <div className="h-2.5 w-1/2 rounded-full bg-white/10" />
        </div>
      </div>
    ))}
  </div>
);

export const SkeletonRow: React.FC<{ count?: number }> = ({ count = 6 }) => (
  <div className="flex gap-3.5 overflow-hidden">
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="w-36 sm:w-44 shrink-0 aspect-[2/3] rounded-[var(--radius-lg)] bg-white/[0.04] border border-[var(--border-subtle)] skeleton-shimmer"
      />
    ))}
  </div>
);
