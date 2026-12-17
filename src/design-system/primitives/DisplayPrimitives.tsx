import React from 'react';

export interface AvatarProps {
  src?: string | null;
  name?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  color?: string;
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-16 h-16 text-lg',
} as const;

export const Avatar: React.FC<AvatarProps> = ({
  src,
  name = 'R',
  size = 'md',
  online,
  color,
  className = '',
}) => {
  const initial = (name.trim().charAt(0) || 'R').toUpperCase();
  const isImageUrl = Boolean(src && (src.startsWith('http') || src.startsWith('/') || src.startsWith('data:')));

  return (
    <div className={`relative inline-flex shrink-0 ${SIZE_CLASSES[size]} ${className}`}>
      <div
        className="w-full h-full rounded-full overflow-hidden flex items-center justify-center font-display font-bold text-white border border-[var(--border-strong)] bg-[var(--bg-elevated)]"
        style={color ? { backgroundColor: color } : undefined}
      >
        {isImageUrl ? (
          <img src={src || ''} alt={name} className="w-full h-full object-cover" loading="lazy" />
        ) : src && src.length <= 4 ? (
          <span>{src}</span>
        ) : (
          <span>{initial}</span>
        )}
      </div>
      {typeof online === 'boolean' && (
        <span
          aria-label={online ? 'Online' : 'Offline'}
          className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ring-[var(--bg-obsidian)] ${
            online ? 'bg-[var(--semantic-win)]' : 'bg-[var(--text-muted)]'
          }`}
        />
      )}
    </div>
  );
};

export interface DividerProps {
  orientation?: 'horizontal' | 'vertical';
  label?: string;
  className?: string;
}

export const Divider: React.FC<DividerProps> = ({
  orientation = 'horizontal',
  label,
  className = '',
}) => {
  if (orientation === 'vertical') {
    return (
      <div
        role="separator"
        aria-orientation="vertical"
        className={`w-px self-stretch bg-[var(--border-subtle)] ${className}`}
      />
    );
  }

  if (label) {
    return (
      <div role="separator" className={`flex items-center gap-3 ${className}`}>
        <div className="h-px flex-1 bg-[var(--border-subtle)]" />
        <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
          {label}
        </span>
        <div className="h-px flex-1 bg-[var(--border-subtle)]" />
      </div>
    );
  }

  return <hr className={`border-0 h-px w-full bg-[var(--border-subtle)] ${className}`} />;
};

export interface LiveBadgeProps {
  label?: string;
  viewers?: number | null;
  telemetry?: string | null;
  compact?: boolean;
  className?: string;
}

export const LiveBadge: React.FC<LiveBadgeProps> = ({
  label = 'LIVE',
  viewers,
  telemetry,
  compact = false,
  className = '',
}) => (
  <span
    className={`inline-flex items-center gap-1.5 rounded-full border border-[var(--semantic-live)]/50 bg-[var(--semantic-live)]/20 px-2.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider text-red-100 ${className}`}
  >
    <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--semantic-live)] opacity-75" />
      <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--semantic-live)]" />
    </span>
    <span>{label}</span>
    {!compact && typeof viewers === 'number' && viewers > 0 && (
      <span className="text-red-200/90 tabular-nums">· {viewers.toLocaleString()}</span>
    )}
    {!compact && telemetry && (
      <span className="text-red-200/80 tabular-nums">· {telemetry}</span>
    )}
  </span>
);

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
