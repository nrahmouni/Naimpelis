import React from 'react';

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
