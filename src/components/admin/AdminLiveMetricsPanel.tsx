import React, { useCallback, useEffect, useState } from 'react';
import { Activity, Cpu, Database, Film, HardDrive, RefreshCw, Zap } from 'lucide-react';
import type { ServerMetricsApiResponse, ServerMetricsPointItem } from './adminConsoleTypes';
import { StatusLabel, formatTimeShort } from './AdminChartsAndMetrics';

interface AdminLiveMetricsPanelProps {
  adminToken: string;
  livePollingPaused?: boolean;
}

interface ChartSeriesConfig {
  label: string;
  color: string;
  values: Array<number | null>;
}

const LightweightSvgChart: React.FC<{
  title: string;
  unit: string;
  timestamps: number[];
  series: ChartSeriesConfig[];
  maxYHint?: number;
}> = ({ title, unit, timestamps, series, maxYHint }) => {
  const width = 460;
  const height = 128;
  const padX = 10;
  const padY = 12;

  const numericValues: number[] = [];
  for (const s of series) {
    for (const v of s.values) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        numericValues.push(v);
      }
    }
  }
  const maxVal = Math.max(maxYHint ?? 1, ...numericValues, 1);
  const count = Math.max(timestamps.length, 2);

  const buildPoints = (values: Array<number | null>): string => {
    const pts: string[] = [];
    for (let i = 0; i < values.length; i += 1) {
      const val = values[i];
      if (val === null || !Number.isFinite(val)) continue;
      const x = padX + (i / Math.max(1, count - 1)) * (width - padX * 2);
      const y = height - padY - (Math.max(0, val) / maxVal) * (height - padY * 2);
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  };

  const firstTs = timestamps[0];
  const lastTs = timestamps[timestamps.length - 1];

  return (
    <div className="p-4 rounded-lg border border-white/10 bg-[#0C0D13] space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-white">{title}</span>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
          {series.map((s) => {
            const lastVal = [...s.values].reverse().find((v) => v !== null);
            return (
              <span key={s.label} className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                <span>{s.label}:</span>
                <strong className="text-zinc-200">
                  {typeof lastVal === 'number' ? `${lastVal}${unit}` : '—'}
                </strong>
              </span>
            );
          })}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-32 rounded bg-[#090A0F] border border-white/5"
        role="img"
        aria-label={title}
      >
        {[0.25, 0.5, 0.75].map((ratio) => {
          const y = padY + ratio * (height - padY * 2);
          return (
            <line
              key={ratio}
              x1={padX}
              y1={y}
              x2={width - padX}
              y2={y}
              stroke="rgba(255,255,255,0.06)"
              strokeDasharray="3 3"
            />
          );
        })}
        {series.map((s) => {
          const pts = buildPoints(s.values);
          if (!pts) return null;
          return (
            <polyline
              key={s.label}
              fill="none"
              stroke={s.color}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={pts}
            />
          );
        })}
      </svg>

      <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500 tabular-nums">
        <span>{firstTs ? formatTimeShort(firstTs) : '—'}</span>
        <span>Máx escala: {Math.round(maxVal)}{unit}</span>
        <span>{lastTs ? formatTimeShort(lastTs) : '—'}</span>
      </div>
    </div>
  );
};

export const AdminLiveMetricsPanel: React.FC<AdminLiveMetricsPanelProps> = ({
  adminToken,
  livePollingPaused = false,
}) => {
  const [windowMinutes, setWindowMinutes] = useState<number>(30);
  const [data, setData] = useState<ServerMetricsApiResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const fetchMetrics = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/metrics?windowMinutes=${windowMinutes}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) return;
      const json = (await res.json()) as ServerMetricsApiResponse;
      if (json?.ok) {
        setData(json);
      }
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [adminToken, windowMinutes]);

  useEffect(() => {
    void fetchMetrics();
  }, [fetchMetrics]);

  useEffect(() => {
    if (livePollingPaused || !adminToken) return;
    const timer = setInterval(() => {
      void fetchMetrics();
    }, 5000);
    return () => clearInterval(timer);
  }, [livePollingPaused, adminToken, fetchMetrics]);

  const history: ServerMetricsPointItem[] = data?.history ?? [];
  const timestamps = history.map((p) => p.ts);
  const cur = data?.current;

  return (
    <section className="p-4 rounded-lg border border-white/10 bg-[var(--bg-surface)] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-violet-400" />
            Telemetría en Tiempo Real · VPS, PostgreSQL 18, Redis 8, Ollama y CinePro
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            Muestreo ligero cada {data?.sampleIntervalSec ?? 5}s con histórico en PostgreSQL (sin librerías pesadas).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#090A0F] border border-white/10 text-xs">
            {[15, 30, 60, 180].map((win) => (
              <button
                key={win}
                type="button"
                onClick={() => setWindowMinutes(win)}
                className={`px-2 py-1 rounded transition-colors ${
                  windowMinutes === win
                    ? 'bg-violet-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {win >= 60 ? `${win / 60}h` : `${win}m`}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void fetchMetrics()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-zinc-200"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refrescar
          </button>
        </div>
      </div>

      {/* Infrastructure Service Status Strip */}
      {cur && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg border border-white/10 bg-[#0C0D13] space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-zinc-300 font-medium inline-flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-sky-400" />
                PostgreSQL 18
              </span>
              <StatusLabel
                state={cur.postgres.ready ? 'up' : cur.postgres.configured ? 'degraded' : 'unknown'}
                text={cur.postgres.ready ? 'Conectado' : cur.postgres.configured ? 'Fallback disco' : 'Sin URL'}
              />
            </div>
            <div className="font-mono text-zinc-400 tabular-nums flex justify-between">
              <span>Pool {cur.postgres.pool.totalCount}/{cur.postgres.pool.max} (idle {cur.postgres.pool.idleCount})</span>
              <span className="text-zinc-200">
                {cur.postgres.lastQueryLatencyMs !== null ? `${cur.postgres.lastQueryLatencyMs} ms` : '—'}
              </span>
            </div>
            <div className="text-[11px] text-zinc-500 truncate">
              {cur.postgres.host ? `${cur.postgres.host}:${cur.postgres.port}/${cur.postgres.database}` : 'Modo fallback local'}
            </div>
          </div>

          <div className="p-3 rounded-lg border border-white/10 bg-[#0C0D13] space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-zinc-300 font-medium inline-flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-rose-400" />
                Redis 8
              </span>
              <StatusLabel
                state={cur.redis.ready ? 'up' : cur.redis.configured ? 'degraded' : 'warn'}
                text={cur.redis.ready ? 'Activo' : 'Fallback RAM'}
              />
            </div>
            <div className="font-mono text-zinc-400 tabular-nums flex justify-between">
              <span>
                {cur.redis.ready
                  ? `${cur.redis.usedMemoryMb ?? 0} MB · ${cur.redis.connectedClients ?? 1} cli`
                  : `${cur.redis.memoryCacheEntries} keys en RAM`}
              </span>
              <span className="text-zinc-200">
                {cur.redis.lastLatencyMs !== null ? `${cur.redis.lastLatencyMs} ms` : '—'}
              </span>
            </div>
            <div className="text-[11px] text-zinc-500 truncate">
              {cur.redis.ready
                ? `Cmds ${cur.redis.totalCommands} · ${cur.redis.host}`
                : cur.redis.host || 'Fallback seguro en memoria'}
            </div>
          </div>

          <div className="p-3 rounded-lg border border-white/10 bg-[#0C0D13] space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-zinc-300 font-medium inline-flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-emerald-400" />
                Ollama ({cur.ollama.model})
              </span>
              <StatusLabel
                state={cur.ollama.healthy ? 'up' : 'degraded'}
                text={cur.ollama.healthy ? 'Listo' : 'Fallback'}
              />
            </div>
            <div className="font-mono text-zinc-400 tabular-nums flex justify-between">
              <span>Activas {cur.ollama.activeRequests} · Cola {cur.ollama.queuedRequests}</span>
              <span className="text-zinc-200">
                {cur.ollama.latencyMs !== null ? `${cur.ollama.latencyMs} ms` : '—'}
              </span>
            </div>
            <div className="text-[11px] text-zinc-500 truncate">{cur.ollama.baseUrl}</div>
          </div>

          <div className="p-3 rounded-lg border border-white/10 bg-[#0C0D13] space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-zinc-300 font-medium inline-flex items-center gap-1.5">
                <Film className="w-3.5 h-3.5 text-amber-400" />
                Cola CinePro / FFmpeg
              </span>
              <StatusLabel
                state={cur.cineStudio.rendering > 0 ? 'warn' : 'up'}
                text={cur.cineStudio.rendering > 0 ? 'Renderizando' : 'Libre'}
              />
            </div>
            <div className="font-mono text-zinc-400 tabular-nums flex justify-between">
              <span>
                Renders {cur.cineStudio.rendering}/{cur.cineStudio.maxConcurrentRenders} · Cola {cur.cineStudio.queued}
              </span>
              <span className="text-zinc-200">Lock {cur.cineStudio.lockBackend}</span>
            </div>
            <div className="text-[11px] text-zinc-500 truncate inline-flex items-center gap-1">
              <HardDrive className="w-3 h-3" />
              Streams {cur.streaming.activeStreams} · DVB {cur.streaming.activeDvbSessions} · Load {cur.loadAvg.m1}
            </div>
          </div>
        </div>
      )}

      {/* Lightweight Multi-Series SVG Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <LightweightSvgChart
          title="Carga de CPU y Load Average (VPS vs Proceso Node)"
          unit="%"
          timestamps={timestamps}
          maxYHint={100}
          series={[
            {
              label: 'CPU VPS',
              color: '#38bdf8',
              values: history.map((p) => p.systemCpuPercent),
            },
            {
              label: 'CPU Node',
              color: '#a78bfa',
              values: history.map((p) => p.cpuPercent),
            },
            {
              label: 'Load 1m ×10',
              color: '#f59e0b',
              values: history.map((p) => Number((p.load1m * 10).toFixed(1))),
            },
          ]}
        />

        <LightweightSvgChart
          title="Memoria RAM (VPS Total vs Node RSS / Heap)"
          unit=" MB"
          timestamps={timestamps}
          maxYHint={cur?.memory.systemTotalMb || 8000}
          series={[
            {
              label: 'VPS Usada',
              color: '#fb7185',
              values: history.map((p) => p.systemUsedMb),
            },
            {
              label: 'Node RSS',
              color: '#34d399',
              values: history.map((p) => p.rssMb),
            },
            {
              label: 'Heap',
              color: '#60a5fa',
              values: history.map((p) => p.heapUsedMb),
            },
          ]}
        />

        <LightweightSvgChart
          title="Latencia de Servicios (PostgreSQL, Redis, Event Loop p95)"
          unit=" ms"
          timestamps={timestamps}
          maxYHint={50}
          series={[
            {
              label: 'PostgreSQL',
              color: '#38bdf8',
              values: history.map((p) => p.pgLatencyMs),
            },
            {
              label: 'Redis',
              color: '#f43f5e',
              values: history.map((p) => p.redisLatencyMs),
            },
            {
              label: 'EventLoop p95',
              color: '#a78bfa',
              values: history.map((p) => p.eventLoopP95Ms),
            },
          ]}
        />

        <LightweightSvgChart
          title="Actividad de Streaming y Cola CinePro"
          unit=""
          timestamps={timestamps}
          maxYHint={10}
          series={[
            {
              label: 'Streams Activos',
              color: '#22c55e',
              values: history.map((p) => p.activeStreams),
            },
            {
              label: 'CinePro Renders',
              color: '#f59e0b',
              values: history.map((p) => p.cineRendering),
            },
            {
              label: 'Canales Caídos',
              color: '#ef4444',
              values: history.map((p) => p.quarantinesActive),
            },
          ]}
        />
      </div>
    </section>
  );
};
