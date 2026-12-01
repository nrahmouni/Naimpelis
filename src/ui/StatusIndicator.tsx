import { AlertTriangle, CheckCircle2, WifiOff } from 'lucide-react';
import type { ChannelHealthStatus } from '../core';

interface StatusIndicatorProps {
  readonly status: ChannelHealthStatus;
  readonly latencyMs?: number | null;
  readonly compact?: boolean;
}

export function StatusIndicator({ status, latencyMs, compact = false }: StatusIndicatorProps) {
  if (status === 'STABLE') {
    const rttText =
      typeof latencyMs === 'number' && latencyMs > 0
        ? ` · ${Math.round(latencyMs)} ms`
        : '';
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 tabular-nums">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{compact ? 'Estable' : `Estable${rttText}`}</span>
      </span>
    );
  }

  if (status === 'UNSTABLE') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 tabular-nums">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Lento</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 tabular-nums">
      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Sin señal</span>
    </span>
  );
}
