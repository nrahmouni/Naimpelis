import React from 'react';
import type { AdminOverviewSnapshot, HostMemoryInfo, StorageDiskInfo } from './adminConsoleTypes';

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatUptime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0s';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function formatTimeShort(ts: number): string {
  if (!ts) return '—';
  try {
    return new Intl.DateTimeFormat('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '—';
  }
}

export const StatusLabel: React.FC<{
  state: 'healthy' | 'up' | 'degraded' | 'warn' | 'down' | 'error' | 'open-circuit' | 'unknown';
  text?: string;
}> = ({ state, text }) => {
  const isOk = state === 'healthy' || state === 'up';
  const isWarn = state === 'degraded' || state === 'warn';
  const isErr = state === 'down' || state === 'error' || state === 'open-circuit';
  const colorCls = isOk
    ? 'text-emerald-400'
    : isWarn
      ? 'text-amber-400'
      : isErr
        ? 'text-rose-400'
        : 'text-zinc-400';

  const label =
    text ||
    (state === 'healthy' || state === 'up'
      ? 'Operativo'
      : state === 'degraded' || state === 'warn'
        ? 'Degradado'
        : state === 'open-circuit'
          ? 'Circuito abierto'
          : state === 'down' || state === 'error'
            ? 'Caído'
            : 'Sin datos');

  return <span className={`font-medium text-xs tabular-nums ${colorCls}`}>{label}</span>;
};

export const HostRamMonitorCard: React.FC<{
  memory: HostMemoryInfo;
  disk?: StorageDiskInfo;
  history: AdminOverviewSnapshot['latencyHistory'];
  livePollingPaused: boolean;
  onToggleLivePolling: () => void;
  onManualRefresh: () => void;
  loading: boolean;
}> = ({
  memory,
  disk,
  history,
  livePollingPaused,
  onToggleLivePolling,
  onManualRefresh,
  loading,
}) => {
  const pct = Math.max(0, Math.min(100, memory.systemUsedPct));
  const barColor =
    pct >= 88 ? 'bg-rose-500' : pct >= 72 ? 'bg-amber-400' : 'bg-emerald-500';
  const ramPoints = history.slice(-30);
  const width = 420;
  const height = 74;
  const padX = 6;
  const padY = 8;

  const ramPath =
    ramPoints.length >= 2
      ? ramPoints
          .map((pt, idx) => {
            const x = padX + (idx / Math.max(1, ramPoints.length - 1)) * (width - padX * 2);
            const yVal = Math.max(0, Math.min(100, pt.systemUsedPct || 0));
            const y = height - padY - (yVal / 100) * (height - padY * 2);
            return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
          })
          .join(' ')
      : '';

  return (
    <div className="border border-white/10 rounded-lg bg-[var(--bg-surface)] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-semibold text-white flex items-center gap-2">
            <span>Monitor RAM VPS en Tiempo Real</span>
            <span className="font-mono text-[11px] text-zinc-400">
              ({memory.memorySource === 'proc-meminfo' ? '/proc/meminfo' : 'os.mem'})
            </span>
          </div>
          <div className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
            Host: <strong className="font-mono text-zinc-200">{memory.systemUsedMb} MB</strong> usados ·{' '}
            <strong className="font-mono text-emerald-300">{memory.systemAvailableMb} MB</strong> disponibles (MemFree {memory.systemFreeMb} MB) de{' '}
            <strong className="font-mono text-zinc-200">{memory.systemTotalMb} MB</strong>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleLivePolling}
            className="px-2.5 py-1.5 rounded-md border border-white/15 hover:bg-white/5 text-xs font-medium text-zinc-200 whitespace-nowrap"
          >
            {livePollingPaused ? 'Reanudar en vivo' : 'Pausar en vivo'}
          </button>
          <button
            type="button"
            onClick={onManualRefresh}
            disabled={loading}
            className="px-2.5 py-1.5 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-zinc-200 whitespace-nowrap disabled:opacity-50"
          >
            {loading ? 'Leyendo...' : 'Refrescar ahora'}
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs tabular-nums">
          <span className="text-zinc-400">Uso total de RAM del servidor</span>
          <span className="font-mono font-semibold text-white">{pct.toFixed(1)}%</span>
        </div>
        <div className="w-full h-2.5 rounded-full bg-white/10 overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${barColor}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs tabular-nums">
        <div className="p-2.5 rounded-md bg-[#090A0F] border border-white/[0.08]">
          <div className="text-zinc-400 text-[11px]">Node RSS</div>
          <div className="font-mono font-semibold text-white mt-0.5">{memory.rssMb} MB</div>
        </div>
        <div className="p-2.5 rounded-md bg-[#090A0F] border border-white/[0.08]">
          <div className="text-zinc-400 text-[11px]">V8 Heap Usado</div>
          <div className="font-mono font-semibold text-white mt-0.5">
            {memory.heapUsedMb} / {memory.heapTotalMb} MB
          </div>
        </div>
        <div className="p-2.5 rounded-md bg-[#090A0F] border border-white/[0.08]">
          <div className="text-zinc-400 text-[11px]">Buffers/Cache · Swap</div>
          <div className="font-mono font-semibold text-zinc-200 mt-0.5">
            {memory.buffersCachedMb} MB
            {typeof memory.systemSwapTotalMb === 'number' && memory.systemSwapTotalMb > 0
              ? ` · ${memory.systemSwapTotalMb - (memory.systemSwapFreeMb ?? 0)}/${memory.systemSwapTotalMb} MB`
              : ''}
          </div>
        </div>
        <div className="p-2.5 rounded-md bg-[#090A0F] border border-white/[0.08]">
          <div className="text-zinc-400 text-[11px]">Disco {disk?.path || '/app/data'}</div>
          <div className="font-mono font-semibold text-emerald-300 mt-0.5">
            {disk && disk.totalGb > 0 ? `${disk.availableGb} GB libres` : 'Calculando...'}
          </div>
        </div>
        <div className="p-2.5 rounded-md bg-[#090A0F] border border-white/[0.08]">
          <div className="text-zinc-400 text-[11px]">Capacidad Disco</div>
          <div className="font-mono font-semibold text-zinc-200 mt-0.5">
            {disk && disk.totalGb > 0 ? `${disk.usedPct}% (${disk.totalGb} GB)` : '—'}
          </div>
        </div>
      </div>

      {ramPoints.length >= 2 && (
        <div className="pt-1">
          <div className="text-[11px] text-zinc-400 mb-1 flex justify-between tabular-nums">
            <span>Evolución reciente RAM Host (%)</span>
            <span className="font-mono text-zinc-300">
              {ramPoints.length} muestras · Última {ramPoints[ramPoints.length - 1].systemUsedPct}%
            </span>
          </div>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-[74px] rounded bg-[#090A0F] border border-white/[0.06]"
            role="img"
            aria-label="Evolución reciente de uso de RAM"
          >
            <line x1={padX} x2={width - padX} y1={height / 2} y2={height / 2} stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
            <path d={ramPath} fill="none" stroke="#10B981" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>
      )}
    </div>
  );
};

export const TelemetryTrendChart: React.FC<{
  history: AdminOverviewSnapshot['latencyHistory'];
}> = ({ history }) => {
  const points = history.slice(-30);
  const width = 640;
  const height = 160;
  const padX = 12;
  const padY = 16;

  if (points.length < 2) {
    return (
      <div className="h-[160px] flex items-center justify-center border border-white/10 rounded-lg bg-[#0D0E14] text-xs text-zinc-400">
        Recopilando muestras de Event Loop y latencia HTTP en tiempo real...
      </div>
    );
  }

  const maxEl = Math.max(25, ...points.map((p) => p.eventLoopP95Ms));
  const maxHttp = Math.max(40, ...points.map((p) => p.httpAvgMs));
  const maxVal = Math.max(maxEl, maxHttp);

  const buildPath = (extractor: (p: (typeof points)[number]) => number) =>
    points
      .map((pt, idx) => {
        const x = padX + (idx / Math.max(1, points.length - 1)) * (width - padX * 2);
        const y = height - padY - (extractor(pt) / maxVal) * (height - padY * 2);
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');

  const elPath = buildPath((p) => p.eventLoopP95Ms);
  const httpPath = buildPath((p) => p.httpAvgMs);
  const latest = points[points.length - 1];

  return (
    <div className="border border-white/10 rounded-lg bg-[#0D0E14] p-4">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
        <div className="text-xs text-zinc-300 font-medium">
          Latencia en vivo · últimas {points.length} muestras
        </div>
        <div className="flex items-center gap-4 text-xs tabular-nums">
          <span className="text-violet-300">
            Event Loop p95: <strong className="font-mono">{latest.eventLoopP95Ms} ms</strong>
          </span>
          <span className="text-sky-300">
            HTTP medio: <strong className="font-mono">{latest.httpAvgMs} ms</strong>
          </span>
          <span className="text-zinc-400">
            RSS: <strong className="font-mono">{latest.rssMb} MB</strong>
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[140px] overflow-visible"
        role="img"
        aria-label="Gráfico de latencia de Event Loop y HTTP en tiempo real"
      >
        {[0.25, 0.5, 0.75].map((ratio) => {
          const y = padY + ratio * (height - padY * 2);
          return (
            <line
              key={ratio}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="rgba(255,255,255,0.06)"
              strokeDasharray="3 3"
            />
          );
        })}
        <path d={httpPath} fill="none" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" />
        <path d={elPath} fill="none" stroke="#8B5CF6" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    </div>
  );
};
