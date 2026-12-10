import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Container, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import type { DokployLogsApiResponse, DokployServiceTag } from './adminConsoleTypes';
import { StatusLabel, formatTimeShort } from './AdminChartsAndMetrics';

interface AdminDokployLogsPanelProps {
  adminToken: string;
}

const SERVICE_OPTIONS: Array<{ value: 'all' | DokployServiceTag; label: string }> = [
  { value: 'all', label: 'Todos los servicios' },
  { value: 'riffantv', label: 'riffantv-engine' },
  { value: 'postgres', label: 'PostgreSQL 18' },
  { value: 'redis', label: 'Redis 8' },
  { value: 'ollama', label: 'Ollama (qwen2.5)' },
  { value: 'dokploy', label: 'Dokploy / Traefik' },
];

export const AdminDokployLogsPanel: React.FC<AdminDokployLogsPanelProps> = ({ adminToken }) => {
  const [data, setData] = useState<DokployLogsApiResponse | null>(null);
  const [service, setService] = useState<'all' | DokployServiceTag>('all');
  const [level, setLevel] = useState<'all' | 'error' | 'warn'>('error');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);

  const fetchLogs = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        service,
        level,
        limit: '120',
      });
      if (searchQuery.trim()) {
        params.set('q', searchQuery.trim());
      }
      const res = await fetch(`/api/admin/dokploy-logs?${params.toString()}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) return;
      const json = (await res.json()) as DokployLogsApiResponse;
      if (json?.ok) {
        setData(json);
      }
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [adminToken, service, level, searchQuery]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  useEffect(() => {
    if (!autoRefresh || !adminToken) return;
    const timer = setInterval(() => {
      void fetchLogs();
    }, 8000);
    return () => clearInterval(timer);
  }, [autoRefresh, adminToken, fetchLogs]);

  return (
    <section className="border border-white/10 rounded-lg bg-[var(--bg-surface)] overflow-hidden">
      <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Container className="w-4 h-4 text-sky-400" />
            Visor de Errores y Logs de Dokploy / Contenedores (Redacción Automática de Secretos)
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            Combina contenedores Docker ({data?.dockerSocketPath || '/var/run/docker.sock'}), logs locales de <span className="font-mono">/app/data/logs</span> y cortes registrados en PostgreSQL.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <StatusLabel
            state={data?.dockerSocketAvailable ? 'up' : 'warn'}
            text={data?.dockerSocketAvailable ? 'Docker Socket OK' : 'Solo Logs Locales + PG'}
          />
          <button
            type="button"
            onClick={() => setAutoRefresh((prev) => !prev)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs ${
              autoRefresh
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-white/10 bg-white/5 text-zinc-400'
            }`}
          >
            Auto: {autoRefresh ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={() => void fetchLogs()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-200"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>
      </div>

      {/* Graceful setup instructions when /var/run/docker.sock is not mounted */}
      {data && !data.dockerSocketAvailable && (
        <div className="px-4 py-3 bg-amber-500/10 border-b border-amber-500/20 text-xs text-amber-200 space-y-1.5">
          <div className="font-medium flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Socket Docker no montado ({data.dockerSocketError || data.dockerSocketPath}). La app funciona con normalidad mostrando logs locales y de PostgreSQL.
            </span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5 text-amber-100/80">
            {data.setupInstructions.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Detected Containers Strip */}
      {data && data.containers.length > 0 && (
        <div className="px-4 py-3 border-b border-white/10 bg-[#0C0D13] flex flex-wrap gap-2">
          {data.containers.slice(0, 8).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setService(c.serviceTag)}
              className="px-2.5 py-1.5 rounded-lg border border-white/10 bg-[#090A0F] hover:border-violet-500/40 text-left text-[11px] flex items-center gap-2"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  c.state === 'running' ? 'bg-emerald-400' : 'bg-rose-400'
                }`}
              />
              <span className="font-mono text-zinc-200">{c.name}</span>
              <span className="text-zinc-500">({c.serviceTag})</span>
            </button>
          ))}
        </div>
      )}

      {/* Filters Toolbar */}
      <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center gap-3 text-xs">
        <select
          value={service}
          onChange={(e) => setService(e.target.value as 'all' | DokployServiceTag)}
          className="px-2.5 py-1.5 rounded-lg bg-[#090A0F] border border-white/15 text-zinc-200"
        >
          {SERVICE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#090A0F] border border-white/10">
          {(['error', 'warn', 'all'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setLevel(lvl)}
              className={`px-2.5 py-1 rounded transition-colors ${
                level === lvl ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {lvl === 'error' ? 'Errores' : lvl === 'warn' ? 'Warn + Err' : 'Todos'}
            </button>
          ))}
        </div>

        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filtrar por contenedor, error, SQL, Redis, FFmpeg..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#090A0F] border border-white/15 text-zinc-200 placeholder:text-zinc-500"
          />
        </div>

        <div className="font-mono text-zinc-400 tabular-nums inline-flex items-center gap-2">
          <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
          <span>{data?.counts.errors ?? 0} err · {data?.counts.warnings ?? 0} warn</span>
        </div>
      </div>

      {/* Log Entries Table */}
      <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-zinc-400 border-b border-white/10 sticky top-0 bg-[#0C0D13]">
            <tr>
              <th className="py-2 px-4 font-medium">Hora</th>
              <th className="py-2 px-4 font-medium">Nivel</th>
              <th className="py-2 px-4 font-medium">Origen / Contenedor</th>
              <th className="py-2 px-4 font-medium">Mensaje (redactado)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {!data || data.entries.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-6 px-4 text-center text-zinc-400">
                  Sin registros coincidentes con el filtro actual.
                </td>
              </tr>
            ) : (
              data.entries.map((entry) => (
                <tr key={entry.id} className="hover:bg-white/[0.02]">
                  <td className="py-2 px-4 font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                    {formatTimeShort(entry.ts)}
                  </td>
                  <td className="py-2 px-4 whitespace-nowrap">
                    <StatusLabel
                      state={entry.level === 'error' ? 'error' : entry.level === 'warn' ? 'warn' : 'up'}
                      text={entry.level.toUpperCase()}
                    />
                  </td>
                  <td className="py-2 px-4 font-mono text-zinc-300 whitespace-nowrap">
                    <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-white/5 border border-white/10 mr-1.5 text-zinc-400">
                      {entry.source}
                    </span>
                    {entry.containerName}
                  </td>
                  <td className="py-2 px-4 font-mono text-[11px] text-zinc-200 break-all">
                    {entry.message}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
