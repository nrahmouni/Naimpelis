import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Gauge,
  Pin,
  PinOff,
  Play,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  BenchmarkChannelGroup,
  BenchmarkRunMode,
  ChannelBenchmarkEntry,
  ChannelBenchmarkSnapshot,
  TrackBenchmarkMetrics,
} from '../../shared/channelBenchmarkTypes';
import { StatusLabel, formatTimeShort } from './AdminChartsAndMetrics';

interface AdminChannelBenchmarkPanelProps {
  adminToken: string;
  onActionFeedback?: (msg: string) => void;
}

type GroupFilter = 'all' | BenchmarkChannelGroup;
type IssueFilter = 'all' | 'alternatives' | 'issues';
type SortMode = 'dial' | 'score_desc' | 'cuts_desc' | 'delta_desc';

const GROUP_TABS: Array<{ id: GroupFilter; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'laliga_movistar', label: 'LaLiga y Movistar+' },
  { id: 'champions', label: 'Liga de Campeones' },
  { id: 'dazn', label: 'DAZN España' },
  { id: 'tdt', label: 'TDT España' },
];

const GROUP_SHORT_LABELS: Record<BenchmarkChannelGroup, string> = {
  laliga_movistar: 'LaLiga / M+',
  champions: 'Champions',
  dazn: 'DAZN ES',
  tdt: 'TDT ES',
};

function formatDurationCompact(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${ms} ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)} s`;
  const min = Math.floor(sec / 60);
  const remSec = Math.round(sec % 60);
  return `${min}m ${remSec}s`;
}

function getScoreTextColor(score: number): string {
  if (score >= 82) return 'text-emerald-400';
  if (score >= 60) return 'text-amber-300';
  return 'text-rose-400';
}

export const AdminChannelBenchmarkPanel: React.FC<AdminChannelBenchmarkPanelProps> = ({
  adminToken,
  onActionFeedback,
}) => {
  const [snapshot, setSnapshot] = useState<ChannelBenchmarkSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [activeGroup, setActiveGroup] = useState<GroupFilter>('all');
  const [issueFilter, setIssueFilter] = useState<IssueFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('dial');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedChannels, setExpandedChannels] = useState<Record<string, boolean>>({});
  const [expandInitialized, setExpandInitialized] = useState<boolean>(false);

  const fetchSnapshot = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/channel-benchmarks', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as ChannelBenchmarkSnapshot;
      if (data?.ok) {
        setSnapshot(data);
        if (!expandInitialized && data.channels.length > 0) {
          const initialExpanded: Record<string, boolean> = {};
          const preferred = data.channels.filter((c) => c.hasBetterAlternative).slice(0, 3);
          const seed = preferred.length > 0 ? preferred : data.channels.slice(0, 2);
          for (const ch of seed) {
            initialExpanded[ch.channelId] = true;
          }
          setExpandedChannels(initialExpanded);
          setExpandInitialized(true);
        }
      }
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [adminToken, expandInitialized]);

  useEffect(() => {
    void fetchSnapshot();
  }, [fetchSnapshot]);

  useEffect(() => {
    if (!snapshot?.running || !adminToken) return;
    const timer = setInterval(() => {
      void fetchSnapshot();
    }, 2000);
    return () => clearInterval(timer);
  }, [snapshot?.running, adminToken, fetchSnapshot]);

  const handleRunBenchmark = async (
    group: GroupFilter,
    channelId?: string,
    mode: BenchmarkRunMode = 'standard'
  ) => {
    if (!adminToken || busyKey) return;
    const key = channelId ? `probe-${channelId}` : `run-${group}-${mode}`;
    setBusyKey(key);
    try {
      const res = await fetch('/api/admin/channel-benchmarks/run', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          group: group === 'all' ? 'all' : group,
          mode,
          ...(channelId ? { channelId, async: false } : { async: true }),
        }),
      });
      const data = (await res.json()) as ChannelBenchmarkSnapshot & { error?: string };
      if (!res.ok || !data?.ok) {
        onActionFeedback?.(data?.error || 'No se pudo iniciar la medición de señales.');
      } else {
        setSnapshot(data);
        if (channelId) {
          setExpandedChannels((prev) => ({ ...prev, [channelId]: true }));
          onActionFeedback?.(`Auditoría profunda completada para ${channelId}.`);
        } else {
          const label = GROUP_TABS.find((t) => t.id === group)?.label || 'Todos';
          onActionFeedback?.(
            mode === 'deep'
              ? `Auditoría profunda multi-ronda iniciada para ${label}.`
              : `Medición iniciada para ${label}.`
          );
        }
      }
    } catch {
      onActionFeedback?.('Error de red al medir señales.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSetPriority = async (
    channel: ChannelBenchmarkEntry,
    track: TrackBenchmarkMetrics | null
  ) => {
    if (!adminToken || busyKey) return;
    const key = `prio-${channel.channelId}`;
    setBusyKey(key);
    try {
      const res = await fetch('/api/admin/channel-priorities', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          channelId: channel.channelId,
          trackUrl: track ? track.sourceUrl : null,
          trackLabel: track ? track.label : '',
          providerId: track ? track.providerId : undefined,
        }),
      });
      const data = (await res.json()) as ChannelBenchmarkSnapshot & { error?: string };
      if (!res.ok || !data?.ok) {
        onActionFeedback?.(data?.error || 'No se pudo actualizar la prioridad del canal.');
      } else {
        setSnapshot(data);
        onActionFeedback?.(
          track
            ? `Prioridad #1 fijada en ${channel.name}: ${track.providerName} · ${track.label}`
            : `Prioridad automática restaurada en ${channel.name}`
        );
      }
    } catch {
      onActionFeedback?.('Error de red al guardar prioridad.');
    } finally {
      setBusyKey(null);
    }
  };

  const toggleExpandChannel = (channelId: string) => {
    setExpandedChannels((prev) => ({ ...prev, [channelId]: !prev[channelId] }));
  };

  const filteredChannels = useMemo(() => {
    if (!snapshot) return [];
    const q = searchQuery.trim().toLowerCase();
    const list = snapshot.channels.filter((ch) => {
      if (activeGroup !== 'all' && ch.group !== activeGroup) return false;
      if (issueFilter === 'alternatives' && !ch.hasBetterAlternative) return false;
      if (issueFilter === 'issues' && ch.totalCuts === 0 && ch.downTracks === 0 && ch.degradedTracks === 0) {
        return false;
      }
      if (!q) return true;
      return (
        ch.name.toLowerCase().includes(q) ||
        ch.channelId.toLowerCase().includes(q) ||
        String(ch.dial).includes(q) ||
        ch.tracks.some(
          (tr) =>
            tr.providerName.toLowerCase().includes(q) ||
            tr.label.toLowerCase().includes(q) ||
            tr.sourceUrl.toLowerCase().includes(q)
        )
      );
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortMode === 'score_desc') {
        return b.recommendedScore - a.recommendedScore || a.dial - b.dial;
      }
      if (sortMode === 'cuts_desc') {
        return b.totalCuts - a.totalCuts || b.downTracks - a.downTracks || a.dial - b.dial;
      }
      if (sortMode === 'delta_desc') {
        const deltaA = a.recommendedScore - a.currentPrimaryScore;
        const deltaB = b.recommendedScore - b.currentPrimaryScore;
        return deltaB - deltaA || a.dial - b.dial;
      }
      return a.dial - b.dial;
    });
    return sorted;
  }, [snapshot, activeGroup, issueFilter, sortMode, searchQuery]);

  const manualPriorityCount = snapshot ? Object.keys(snapshot.priorities || {}).length : 0;
  const progressPct =
    snapshot && snapshot.progressTotal > 0
      ? Math.min(100, Math.round((snapshot.progressDone / snapshot.progressTotal) * 100))
      : 0;

  return (
    <section
      id="admin-channel-benchmark"
      className="border border-white/10 rounded-lg bg-[#0C0D13] overflow-hidden"
    >
      {/* Header Bar */}
      <div className="px-4 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Gauge className="w-4 h-4 text-violet-400 shrink-0" />
            <span>Medición de Estabilidad, Cortes y Prioridad de Señales</span>
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
            LaLiga · Movistar+ · Liga de Campeones · DAZN España · TDT ·{' '}
            {snapshot?.lastRunAt
              ? `Última ${snapshot.lastRunMode === 'deep' ? 'auditoría profunda' : 'medición'} ${formatTimeShort(snapshot.lastRunAt)} (${formatDurationCompact(snapshot.lastRunDurationMs)})`
              : 'Sin medición completa guardada aún'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {activeGroup !== 'all' && (
            <button
              type="button"
              disabled={Boolean(busyKey) || Boolean(snapshot?.running)}
              onClick={() => void handleRunBenchmark(activeGroup, undefined, 'deep')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-200 whitespace-nowrap disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5 text-sky-400" />
              Auditar {GROUP_TABS.find((t) => t.id === activeGroup)?.label} (3 rondas)
            </button>
          )}
          <button
            type="button"
            disabled={Boolean(busyKey) || Boolean(snapshot?.running)}
            onClick={() => void handleRunBenchmark('all', undefined, 'deep')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-zinc-100 font-medium whitespace-nowrap disabled:opacity-50"
          >
            <Gauge className="w-3.5 h-3.5 text-emerald-400" />
            Auditoría Profunda (3 rondas)
          </button>
          <button
            type="button"
            disabled={Boolean(busyKey) || Boolean(snapshot?.running)}
            onClick={() => void handleRunBenchmark('all', undefined, 'standard')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-medium whitespace-nowrap disabled:opacity-50"
          >
            <Activity className={`w-3.5 h-3.5 ${snapshot?.running ? 'animate-spin' : ''}`} />
            {snapshot?.running
              ? `Midiendo ${snapshot.progressDone}/${snapshot.progressTotal}`
              : 'Medir Todos'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchSnapshot()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-200 whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refrescar
          </button>
        </div>
      </div>

      {/* Live Progress Bar when Running */}
      {snapshot?.running && (
        <div className="px-4 py-2.5 border-b border-white/10 bg-[#090A0F] space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-violet-300 font-medium">
              Midiendo latencia de manifiesto, descarga de segmentos reales y códecs (
              {snapshot.runningGroup === 'all'
                ? 'Todos los grupos'
                : GROUP_TABS.find((t) => t.id === snapshot.runningGroup)?.label || snapshot.runningGroup}
              )
            </span>
            <span className="font-mono tabular-nums text-zinc-300">
              {snapshot.progressDone} / {snapshot.progressTotal} señales ({progressPct}%)
            </span>
          </div>
          <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
            <div
              className="h-full bg-violet-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* 4 Competition / Group Summary Cards with Top Provider Rankings */}
      {snapshot && (
        <div className="p-4 border-b border-white/10 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {snapshot.groupSummaries.map((grp) => {
              const selected = activeGroup === grp.group;
              return (
                <button
                  key={grp.group}
                  type="button"
                  onClick={() => setActiveGroup(selected ? 'all' : grp.group)}
                  className={`text-left p-3.5 rounded-lg border transition-colors flex flex-col justify-between gap-2.5 ${
                    selected
                      ? 'border-violet-500/60 bg-violet-500/10'
                      : 'border-white/10 bg-[#090A0F] hover:border-white/20'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-white">{grp.label}</div>
                      <div className="text-[11px] text-zinc-400 font-mono tabular-nums mt-0.5">
                        {grp.upChannelsCount}/{grp.channelsCount} canales OK · {grp.upTracksCount}/
                        {grp.tracksCount} señales
                      </div>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                      {grp.totalCuts} cortes
                    </span>
                  </div>

                  <div className="space-y-1 border-t border-white/10 pt-2">
                    <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium">
                      Ranking proveedores (estabilidad / cortes)
                    </div>
                    {grp.topProviders.length === 0 ? (
                      <div className="text-[11px] text-zinc-500">Sin datos de proveedor</div>
                    ) : (
                      grp.topProviders.slice(0, 3).map((prov, idx) => (
                        <div
                          key={prov.providerId}
                          className="flex items-center justify-between text-[11px] font-mono tabular-nums gap-2"
                          title={prov.topFailureReason ? `Fallo principal: ${prov.topFailureReason}` : undefined}
                        >
                          <span className="text-zinc-200 truncate">
                            {idx + 1}. {prov.providerName}
                          </span>
                          <span className="text-zinc-400 whitespace-nowrap shrink-0">
                            <span className={getScoreTextColor(prov.avgScore)}>{prov.avgScore}</span>{' '}
                            pts · {prov.avgLatencyMs > 0 ? `${prov.avgLatencyMs}ms` : '—'}
                            {typeof prov.avgJitterMs === 'number' ? ` (±${prov.avgJitterMs}ms)` : ''} ·{' '}
                            {prov.cuts}c
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/[0.06]">
                    <span
                      className={
                        grp.betterAlternativesCount > 0 ? 'text-amber-300' : 'text-zinc-500'
                      }
                    >
                      {grp.betterAlternativesCount > 0
                        ? `${grp.betterAlternativesCount} con señal mejor`
                        : 'Prioridad alineada'}
                    </span>
                    <span className="text-violet-300">{selected ? 'Filtro activo' : 'Filtrar'}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* KPI Rollup + Filter Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#090A0F] border border-white/10">
              {GROUP_TABS.map((tab) => {
                const active = activeGroup === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveGroup(tab.id)}
                    className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-violet-600 text-white font-medium'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Canal, dial o proveedor..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg bg-[#090A0F] border border-white/15 text-white placeholder:text-zinc-500 focus:outline-none focus:border-violet-500 w-48"
                />
              </div>

              <select
                value={issueFilter}
                onChange={(e) => setIssueFilter(e.target.value as IssueFilter)}
                className="px-2.5 py-1.5 text-xs rounded-lg bg-[#090A0F] border border-white/15 text-zinc-200 focus:outline-none focus:border-violet-500"
              >
                <option value="all">Todos ({snapshot.totalChannels})</option>
                <option value="alternatives">
                  Con mejor señal ({snapshot.betterAlternativesCount})
                </option>
                <option value="issues">Con cortes o caídas</option>
              </select>

              <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#090A0F] border border-white/15 text-zinc-300">
                <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-400" />
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  className="bg-transparent text-xs text-zinc-200 focus:outline-none"
                >
                  <option value="dial" className="bg-[#0C0D13]">
                    Orden: Dial
                  </option>
                  <option value="delta_desc" className="bg-[#0C0D13]">
                    Orden: Mayor mejora vs #1
                  </option>
                  <option value="cuts_desc" className="bg-[#0C0D13]">
                    Orden: Más cortes primero
                  </option>
                  <option value="score_desc" className="bg-[#0C0D13]">
                    Orden: Mejor puntuación
                  </option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono tabular-nums text-zinc-400">
            <span>
              Señales OK: <strong className="text-emerald-400">{snapshot.upTracks}</strong>/
              {snapshot.totalTracks}
            </span>
            <span>
              Degradadas: <strong className="text-amber-300">{snapshot.degradedTracks}</strong>
            </span>
            <span>
              Caídas: <strong className="text-rose-400">{snapshot.downTracks}</strong>
            </span>
            <span>
              Canales con mejor alternativa:{' '}
              <strong className="text-violet-300">{snapshot.betterAlternativesCount}</strong>
            </span>
            <span>
              Prioridades manuales activas:{' '}
              <strong className="text-sky-300">{manualPriorityCount}</strong>
            </span>
          </div>
        </div>
      )}

      {/* Channel List & Signal Comparison Tables */}
      <div className="divide-y divide-white/10">
        {!snapshot ? (
          <div className="p-6 text-xs text-zinc-400">
            Cargando inventario de canales y mediciones...
          </div>
        ) : filteredChannels.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-400">
            No hay canales que coincidan con los filtros actuales.
          </div>
        ) : (
          filteredChannels.map((ch) => {
            const isExpanded = Boolean(expandedChannels[ch.channelId]);
            const recommendedTrack =
              ch.tracks.find((t) => t.sourceUrl === ch.recommendedUrl) || ch.tracks[0];
            return (
              <div key={ch.channelId} className="bg-[#0C0D13]">
                {/* Channel Row Header */}
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.02]">
                  <button
                    type="button"
                    onClick={() => toggleExpandChannel(ch.channelId)}
                    className="flex items-center gap-3 text-left min-w-0 flex-1"
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
                    )}
                    <span className="font-mono text-xs tabular-nums text-zinc-400 w-9 shrink-0">
                      #{ch.dial}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-white truncate">
                          {ch.name}
                        </span>
                        <span className="text-[11px] text-zinc-500 font-mono">
                          {GROUP_SHORT_LABELS[ch.group]}
                        </span>
                        {ch.manualPriorityUrl && (
                          <span className="text-[11px] font-medium text-sky-300 inline-flex items-center gap-1">
                            <Pin className="w-3 h-3" />
                            Fijado manualmente
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-400 font-mono tabular-nums mt-0.5 truncate">
                        Activo #1: {ch.currentPrimaryLabel || '—'} ({ch.currentPrimaryScore} pts)
                        {ch.hasBetterAlternative && (
                          <span className="text-amber-300">
                            {' '}
                            · Recomendado: {ch.recommendedLabel} ({ch.recommendedScore} pts)
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-3 text-xs shrink-0">
                    <div className="font-mono tabular-nums text-[11px] text-zinc-400 whitespace-nowrap">
                      <span className="text-emerald-400">{ch.upTracks}</span>/
                      <span>{ch.totalTracks}</span> OK ·{' '}
                      <span>
                        {ch.bestTrackLatencyMs ? `${ch.bestTrackLatencyMs} ms` : '—'}
                      </span>{' '}
                      ·{' '}
                      <span className={ch.totalCuts > 0 ? 'text-rose-400' : 'text-zinc-400'}>
                        {ch.totalCuts} cortes
                      </span>
                    </div>

                    {ch.hasBetterAlternative && recommendedTrack && (
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => void handleSetPriority(ch, recommendedTrack)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-[11px] font-medium whitespace-nowrap disabled:opacity-50"
                      >
                        <ArrowUpRight className="w-3 h-3" />
                        Aplicar mejor #1
                      </button>
                    )}

                    {ch.manualPriorityUrl && (
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => void handleSetPriority(ch, null)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-white/15 bg-white/5 hover:bg-white/10 text-zinc-300 text-[11px] whitespace-nowrap disabled:opacity-50"
                      >
                        <PinOff className="w-3 h-3" />
                        Auto
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={Boolean(busyKey) || Boolean(snapshot?.running)}
                      onClick={() => void handleRunBenchmark(ch.group, ch.channelId, 'deep')}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 text-[11px] whitespace-nowrap disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${busyKey === `probe-${ch.channelId}` ? 'animate-spin' : ''}`}
                      />
                      Auditar 3x
                    </button>
                  </div>
                </div>

                {/* Expanded Signal Comparison Table */}
                {isExpanded && (
                  <div className="border-t border-white/[0.06] bg-[#090A0F] overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-[11px] text-zinc-400 border-b border-white/10">
                        <tr>
                          <th className="py-2 px-3 font-medium">Rank</th>
                          <th className="py-2 px-3 font-medium">Proveedor / Señal</th>
                          <th className="py-2 px-3 font-medium">Estado / Veredicto</th>
                          <th className="py-2 px-3 font-medium text-right">Nota</th>
                          <th className="py-2 px-3 font-medium text-right">Latencia / Jitter</th>
                          <th className="py-2 px-3 font-medium text-right">Margen / Rondas</th>
                          <th className="py-2 px-3 font-medium text-right">Cortes / Fallos</th>
                          <th className="py-2 px-3 font-medium">Códec / Vivo</th>
                          <th className="py-2 px-3 font-medium text-right">Decisión</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {ch.tracks.map((tr) => (
                          <tr
                            key={`${ch.channelId}-${tr.trackId}-${tr.sourceUrl}`}
                            className={`hover:bg-white/[0.02] ${
                              tr.isCurrentPrimary ? 'bg-violet-500/[0.04]' : ''
                            }`}
                          >
                            <td className="py-2 px-3 font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                              #{tr.recommendedRank}
                              {tr.isCurrentPrimary && (
                                <span className="ml-1.5 text-[10px] text-violet-300 font-semibold">
                                  ACTIVO
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 max-w-[260px]">
                              <div className="text-zinc-200 font-medium truncate" title={tr.label}>
                                {tr.providerName} · {tr.label}
                              </div>
                              <div
                                className="text-[10px] font-mono text-zinc-500 truncate"
                                title={tr.sourceUrl}
                              >
                                {tr.sourceUrl}
                              </div>
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <div className="flex flex-col">
                                <StatusLabel
                                  state={tr.status}
                                  text={tr.audioOnly ? 'Solo Audio' : tr.verdict}
                                />
                                {tr.failureReason && tr.status === 'down' && (
                                  <span className="text-[10px] font-mono text-zinc-500">
                                    {tr.failureReason}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td
                              className={`py-2 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${getScoreTextColor(
                                tr.score
                              )}`}
                            >
                              {tr.score}/100
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-300 whitespace-nowrap">
                              {tr.manifestMs ? `${tr.manifestMs}ms` : '—'}
                              {typeof tr.jitterMs === 'number'
                                ? ` · ±${tr.jitterMs}ms`
                                : tr.segmentMs
                                  ? ` / ${tr.segmentMs}ms`
                                  : ''}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-300 whitespace-nowrap">
                              {typeof tr.bufferMarginRatio === 'number'
                                ? `${tr.bufferMarginRatio.toFixed(1)}x`
                                : tr.throughputKbps
                                  ? `${tr.throughputKbps} kbps`
                                  : '—'}{' '}
                              ·{' '}
                              {typeof tr.probeRounds === 'number'
                                ? `${tr.probeRoundsOk ?? 0}/${tr.probeRounds}`
                                : tr.continuityProbes > 0
                                  ? `${tr.continuityOk}/${tr.continuityProbes}`
                                  : `${tr.continuityScore}%`}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                              <span
                                className={
                                  tr.historicalCuts + tr.qoeFailures > 0
                                    ? 'text-rose-400'
                                    : 'text-zinc-300'
                                }
                              >
                                {tr.historicalCuts}c
                              </span>{' '}
                              <span className="text-zinc-500">
                                · {tr.qoeRebuffers}reb · {tr.failCount}f
                              </span>
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px] text-zinc-400 whitespace-nowrap">
                              {[
                                tr.videoCodec || (tr.isHevc ? 'hevc' : ''),
                                tr.audioCodec || '',
                              ]
                                .filter(Boolean)
                                .join('/') || tr.quality}
                              {tr.sequenceAdvanced === true && (
                                <span className="ml-1.5 text-emerald-400">· LIVE OK</span>
                              )}
                              {tr.sequenceStalled && (
                                <span className="ml-1.5 text-rose-400">· CONGELADO</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap">
                              {tr.isManualPriority ? (
                                <button
                                  type="button"
                                  disabled={Boolean(busyKey)}
                                  onClick={() => void handleSetPriority(ch, null)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 text-[11px] font-medium disabled:opacity-50"
                                >
                                  <Check className="w-3 h-3" />
                                  Fijado #1
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={Boolean(busyKey) || tr.status === 'down'}
                                  onClick={() => void handleSetPriority(ch, tr)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-white/15 bg-white/5 hover:bg-violet-600/25 hover:border-violet-500/40 text-zinc-200 text-[11px] disabled:opacity-40"
                                >
                                  <Pin className="w-3 h-3" />
                                  Fijar #1
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
