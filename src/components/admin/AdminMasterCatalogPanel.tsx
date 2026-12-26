import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Cpu,
  Database,
  Film,
  GitMerge,
  Link2,
  Lock,
  Plus,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  Zap,
} from 'lucide-react';

type MasterSection = 'channels' | 'vod' | 'sports_epg' | 'observability';
type DeviceProfile = 'web' | 'apk' | 'tv-es5' | 'tizen' | 'lg';

interface MasterSourceRow {
  id: string;
  entityType: string;
  entityId: string;
  providerId: string | null;
  protocol: string;
  sourceUrl: string;
  label: string;
  lang: string;
  quality: string;
  priorityMode: 'auto' | 'manual';
  manualPriority: number;
  priorityLocked: boolean;
  isActive: boolean;
  computedScore?: number;
  compatible?: boolean;
  health?: {
    status: string;
    healthScore: number;
    ttffMs: number | null;
    failCount: number;
    lastError: string | null;
  } | null;
}

interface MasterChannelRow {
  id: string;
  dial: number;
  name: string;
  category: string;
  quality: string;
  priorityRank: number;
  priorityLocked: boolean;
  enabled: boolean;
  sourceCount: number;
  activeSourceCount: number;
  topScore: number | null;
  topStatus: string;
  sources: MasterSourceRow[];
}

interface MasterVodItem {
  id: string;
  title: string;
  year: number | null;
  tmdbId: number | null;
  popularity: number;
  languages: string[];
  aiEnriched: boolean;
  isActive: boolean;
}

interface DuplicateGroupRow {
  entityType: 'movie' | 'series';
  groupKey: string;
  reason: string;
  suggestedWinnerId: string;
  items: Array<{
    id: string;
    title: string;
    year: number | null;
    tmdbId: number | null;
    popularity: number;
    sourceCount: number;
    languages: string[];
  }>;
}

interface SportsEventRow {
  id: string;
  title: string;
  competitionNormalized: string;
  status: string;
  scoreHome: number | null;
  scoreAway: number | null;
  startTime: number;
  aiEnriched: boolean;
  linkedChannels?: Array<{
    channelId: string;
    channelName: string;
    dial: number;
    priorityRank: number;
    manualPinned: boolean;
    matchReason: string;
  }>;
}

interface EpgProgramRow {
  id: string;
  channelId: string;
  channelName?: string;
  dial?: number;
  title: string;
  startTime: number;
  endTime: number;
  isLiveSport: boolean;
}

interface MasterObservabilityData {
  ts: number;
  device: DeviceProfile;
  postgres: {
    ready: boolean;
    host: string | null;
    database: string | null;
    lastQueryLatencyMs: number | null;
    pool: { max: number; totalCount: number; idleCount: number; waitingCount: number };
    tableCounts: Record<string, number>;
  };
  redis: {
    ready: boolean;
    mode: string;
    lastLatencyMs: number | null;
    usedMemoryMb: number | null;
    cacheV1: {
      prefix: string;
      hitsFresh: number;
      hitsStale: number;
      misses: number;
      hitRatePct: number;
      avgReadMs: number;
      keyspace: { total: number; bySegment: Record<string, number> };
    };
  };
  dial54PriorityOne: {
    channelId: string;
    priorityLocked: boolean;
    selectionLatencyMs: number;
    cacheStatus: string;
    best: { label: string; score: number; status: string; providerId: string | null } | null;
  };
  signals: {
    total: number;
    up: number;
    degraded: number;
    down: number;
    avgScore: number;
    topSignals: Array<{
      sourceId: string;
      entityId: string;
      providerId: string | null;
      label: string;
      status: string;
      score: number;
      ttffMs: number | null;
      priorityMode: string;
      priorityLocked: boolean;
    }>;
    recentErrors: Array<{
      sourceId: string;
      entityId: string;
      label: string;
      status: string;
      failCount: number;
      lastError: string | null;
    }>;
  };
  playbackMetrics: {
    totalSamples: number;
    avgTtffMs: number;
    p95TtffMs: number;
    avgRebufferCount: number;
    failoverRatePct: number;
    errorRatePct: number;
    byPlatform: Array<{
      platform: string;
      samples: number;
      avgTtffMs: number;
      failures: number;
      failovers: number;
    }>;
  };
}

interface AdminMasterCatalogPanelProps {
  adminToken: string;
  onActionFeedback: (msg: string | null) => void;
}

export const AdminMasterCatalogPanel: React.FC<AdminMasterCatalogPanelProps> = ({
  adminToken,
  onActionFeedback,
}) => {
  const [section, setSection] = useState<MasterSection>('channels');
  const [device, setDevice] = useState<DeviceProfile>('web');
  const [busy, setBusy] = useState<boolean>(false);

  // Channels & Sources state
  const [channels, setChannels] = useState<MasterChannelRow[]>([]);
  const [channelQuery, setChannelQuery] = useState<string>('');
  const [expandedChannelId, setExpandedChannelId] = useState<string>('mplus-laliga');
  const [newChannelForm, setNewChannelForm] = useState({
    id: '',
    name: '',
    dial: '120',
    category: 'generalistas',
    sourceUrl: '',
  });
  const [newSourceForm, setNewSourceForm] = useState({
    entityId: '',
    label: '',
    sourceUrl: '',
    priorityMode: 'auto' as 'auto' | 'manual',
  });

  // VOD & Duplicates state
  const [movies, setMovies] = useState<MasterVodItem[]>([]);
  const [series, setSeries] = useState<MasterVodItem[]>([]);
  const [vodQuery, setVodQuery] = useState<string>('');
  const [amdGroupBusy, setAmdGroupBusy] = useState<string | null>(null);
  const [amdGroupReviews, setAmdGroupReviews] = useState<Record<string, string>>({});
  const [duplicates, setDuplicates] = useState<DuplicateGroupRow[]>([]);
  const [newVodForm, setNewVodForm] = useState({
    type: 'movie' as 'movie' | 'series',
    title: '',
    year: '2026',
    tmdbId: '',
  });

  // Sports & EPG state
  const [sportsEvents, setSportsEvents] = useState<SportsEventRow[]>([]);
  const [epgPrograms, setEpgPrograms] = useState<EpgProgramRow[]>([]);
  const [linkDraft, setLinkDraft] = useState<Record<string, string>>({});

  // Observability state
  const [obs, setObs] = useState<MasterObservabilityData | null>(null);

  const authHeaders = useCallback(
    () => ({
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    }),
    [adminToken]
  );

  const loadChannels = useCallback(async () => {
    setBusy(true);
    try {
      const qs = new URLSearchParams({ device, includeDisabled: '1' });
      if (channelQuery.trim()) qs.set('q', channelQuery.trim());
      const res = await fetch(`/api/admin/catalog/channels?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json();
      if (res.ok && data?.ok) {
        setChannels(data.channels || []);
      }
    } finally {
      setBusy(false);
    }
  }, [adminToken, device, channelQuery]);

  const loadVodAndDupes = useCallback(async () => {
    setBusy(true);
    try {
      const qs = new URLSearchParams({ type: 'all', limit: '40' });
      if (vodQuery.trim()) qs.set('q', vodQuery.trim());
      const [vodRes, dupRes] = await Promise.all([
        fetch(`/api/admin/catalog/vod?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
        fetch('/api/admin/catalog/duplicates', {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      ]);
      const vodJson = await vodRes.json();
      const dupJson = await dupRes.json();
      if (vodRes.ok && vodJson?.ok) {
        setMovies(vodJson.movies?.items || []);
        setSeries(vodJson.series?.items || []);
      }
      if (dupRes.ok && dupJson?.ok) {
        setDuplicates(dupJson.groups || []);
      }
    } finally {
      setBusy(false);
    }
  }, [adminToken, vodQuery]);

  const loadSportsAndEpg = useCallback(async () => {
    setBusy(true);
    try {
      const [spRes, epgRes] = await Promise.all([
        fetch('/api/admin/catalog/sports', {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
        fetch('/api/admin/catalog/epg', {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      ]);
      const spJson = await spRes.json();
      const epgJson = await epgRes.json();
      if (spRes.ok && spJson?.ok) setSportsEvents(spJson.events || []);
      if (epgRes.ok && epgJson?.ok) setEpgPrograms(epgJson.programs || []);
    } finally {
      setBusy(false);
    }
  }, [adminToken]);

  const loadObservability = useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/catalog/observability?device=${device}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json();
      if (res.ok && data?.ok) {
        setObs(data);
      }
    } finally {
      setBusy(false);
    }
  }, [adminToken, device]);

  useEffect(() => {
    if (!adminToken) return;
    if (section === 'channels') void loadChannels();
    else if (section === 'vod') void loadVodAndDupes();
    else if (section === 'sports_epg') void loadSportsAndEpg();
    else if (section === 'observability') void loadObservability();
  }, [adminToken, section, device, loadChannels, loadVodAndDupes, loadSportsAndEpg, loadObservability]);

  const triggerSync = async (
    scope: 'all' | 'channels' | 'providers' | 'vod' | 'sports' | 'epg' | 'health'
  ) => {
    setBusy(true);
    onActionFeedback(null);
    try {
      const res = await fetch('/api/admin/catalog/sync', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ scope }),
      });
      const data = await res.json();
      if (res.ok) {
        onActionFeedback(
          `Sync "${scope}" completado en ${data.durationMs} ms (lock: ${data.lockBackend}, normalizados: ${data.enrichedCount ?? 0}).`
        );
        if (section === 'channels') await loadChannels();
        else if (section === 'vod') await loadVodAndDupes();
        else if (section === 'sports_epg') await loadSportsAndEpg();
        else await loadObservability();
      } else {
        onActionFeedback(data?.error || 'No se pudo ejecutar la sincronización.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChannelForm.id.trim() || !newChannelForm.name.trim()) return;
    setBusy(true);
    try {
      const res = await fetch('/api/admin/catalog/channels', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          id: newChannelForm.id.trim().toLowerCase(),
          name: newChannelForm.name.trim(),
          dial: Number(newChannelForm.dial) || 999,
          category: newChannelForm.category,
          sourceUrl: newChannelForm.sourceUrl.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && data?.ok) {
        setNewChannelForm({ id: '', name: '', dial: '120', category: 'generalistas', sourceUrl: '' });
        onActionFeedback(`Canal "${newChannelForm.name}" guardado en PostgreSQL y caché Redis invalidada.`);
        await loadChannels();
      } else {
        onActionFeedback(data?.error || 'Error al guardar el canal.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateDial = async (ch: MasterChannelRow, nextDial: number) => {
    const res = await fetch(`/api/admin/catalog/channels/${encodeURIComponent(ch.id)}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ dial: nextDial }),
    });
    const data = await res.json();
    if (!res.ok) {
      onActionFeedback(data?.error || 'No se pudo actualizar el dial.');
      return;
    }
    onActionFeedback(`Dial de ${ch.name} actualizado a #${nextDial}.`);
    await loadChannels();
  };

  const handleToggleChannel = async (ch: MasterChannelRow) => {
    const res = await fetch(`/api/admin/catalog/channels/${encodeURIComponent(ch.id)}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ enabled: !ch.enabled }),
    });
    const data = await res.json();
    if (!res.ok) {
      onActionFeedback(data?.error || 'Canal protegido.');
      return;
    }
    await loadChannels();
  };

  const handleToggleSource = async (src: MasterSourceRow, patch: Partial<MasterSourceRow>) => {
    const res = await fetch(`/api/admin/catalog/sources/${encodeURIComponent(src.id)}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({
        isActive: patch.isActive,
        priorityMode: patch.priorityMode,
        manualPriority: patch.manualPriority,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onActionFeedback(data?.error || 'No se pudo actualizar la señal.');
      return;
    }
    onActionFeedback(`Señal "${src.label}" actualizada (${patch.priorityMode || (patch.isActive ? 'activa' : 'inactiva')}).`);
    await loadChannels();
  };

  const handleAddSourceToChannel = async (channelId: string) => {
    if (!newSourceForm.sourceUrl.trim()) return;
    const res = await fetch('/api/admin/catalog/sources', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        entityType: 'channel',
        entityId: channelId,
        label: newSourceForm.label.trim() || 'Señal Admin HD',
        sourceUrl: newSourceForm.sourceUrl.trim(),
        priorityMode: newSourceForm.priorityMode,
        manualPriority: newSourceForm.priorityMode === 'manual' ? 2 : 50,
      }),
    });
    const data = await res.json();
    if (res.ok && data?.ok) {
      setNewSourceForm({ entityId: '', label: '', sourceUrl: '', priorityMode: 'auto' });
      onActionFeedback('Señal vinculada al canal y puntuada.');
      await loadChannels();
    } else {
      onActionFeedback(data?.error || 'Error al añadir señal.');
    }
  };

  const handleCreateVod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVodForm.title.trim()) return;
    const endpoint =
      newVodForm.type === 'movie'
        ? '/api/admin/catalog/vod/movies'
        : '/api/admin/catalog/vod/series';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        title: newVodForm.title.trim(),
        year: Number(newVodForm.year) || undefined,
        tmdbId: Number(newVodForm.tmdbId) || undefined,
        languages: ['ES'],
      }),
    });
    const data = await res.json();
    if (res.ok && data?.ok) {
      setNewVodForm({ type: newVodForm.type, title: '', year: '2026', tmdbId: '' });
      onActionFeedback(`Elemento VOD guardado (${data.id}).`);
      await loadVodAndDupes();
    } else {
      onActionFeedback(data?.error || 'Error guardando elemento VOD.');
    }
  };

  const reviewDuplicateGroup = async (group: DuplicateGroupRow) => {
    const key = group.entityType + ':' + group.groupKey;
    setAmdGroupBusy(key);
    try {
      const response = await fetch('/api/admin/catalog/duplicates/amd-review', {
        method: 'POST', headers: authHeaders(),
        body: JSON.stringify({ entityType: group.entityType, groupKey: group.groupKey }),
      });
      const data = await response.json();
      setAmdGroupReviews(previous => ({ ...previous, [key]: response.ok ? data.review.verdict : data.error }));
    } catch {
      setAmdGroupReviews(previous => ({ ...previous, [key]: 'No se pudo revisar este grupo.' }));
    } finally { setAmdGroupBusy(null); }
  };

  const handleMergeDuplicateGroup = async (group: DuplicateGroupRow) => {
    const losers = group.items.map((i) => i.id).filter((id) => id !== group.suggestedWinnerId);
    if (losers.length === 0) return;
    const res = await fetch('/api/admin/catalog/duplicates/merge', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        entityType: group.entityType,
        winnerId: group.suggestedWinnerId,
        loserIds: losers,
      }),
    });
    const data = await res.json();
    if (res.ok && data?.ok) {
      onActionFeedback(
        `Fusionados ${data.mergedCount} duplicados en ${group.suggestedWinnerId} (${data.reassignedSources} fuentes reasignadas).`
      );
      await loadVodAndDupes();
    }
  };

  const handleLinkEventChannel = async (eventId: string) => {
    const channelId = (linkDraft[eventId] || 'mplus-laliga').trim();
    if (!channelId) return;
    const res = await fetch(`/api/admin/catalog/sports/${encodeURIComponent(eventId)}/channels`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ channelId, priorityRank: 1, manualPinned: true }),
    });
    if (res.ok) {
      onActionFeedback(`Canal ${channelId} vinculado al evento deportivo.`);
      await loadSportsAndEpg();
    }
  };

  const handleUnlinkEventChannel = async (eventId: string, channelId: string) => {
    const res = await fetch(
      `/api/admin/catalog/sports/${encodeURIComponent(eventId)}/channels/${encodeURIComponent(channelId)}`,
      { method: 'DELETE', headers: authHeaders() }
    );
    if (res.ok) {
      await loadSportsAndEpg();
    }
  };

  return (
    <div className="space-y-5 bg-[#000000] text-zinc-100">
      {/* Top 1-level Sub-navigation + Device Profile Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border border-white/10 bg-[#08080C]">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'channels' as const, label: 'Canales, Diales y Señales', icon: <Radio className="w-3.5 h-3.5" /> },
            { id: 'vod' as const, label: 'Catálogo VOD y Duplicados', icon: <Film className="w-3.5 h-3.5" /> },
            { id: 'sports_epg' as const, label: 'Deportes, EPG y Sync', icon: <Trophy className="w-3.5 h-3.5" /> },
            { id: 'observability' as const, label: 'Observabilidad PG · Redis', icon: <Activity className="w-3.5 h-3.5" /> },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                section === item.id
                  ? 'bg-violet-600 text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Perfil de dispositivo para scoring"
            value={device}
            onChange={(e) => setDevice(e.target.value as DeviceProfile)}
            className="px-2.5 py-1.5 rounded-lg bg-[#000000] border border-white/15 text-xs text-zinc-200"
          >
            <option value="web">Perfil: Web</option>
            <option value="apk">Perfil: APK Android</option>
            <option value="tv-es5">Perfil: TV ES5</option>
            <option value="tizen">Perfil: Tizen</option>
            <option value="lg">Perfil: LG webOS</option>
          </select>
          <button
            type="button"
            disabled={busy}
            onClick={() => void triggerSync('all')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Sync Maestro
          </button>
        </div>
      </div>

      {/* SECTION 1: CHANNELS, DIALS & SIGNALS */}
      {section === 'channels' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <form
              onSubmit={handleCreateChannel}
              className="lg:col-span-2 p-4 rounded-xl border border-white/10 bg-[#08080C] space-y-3"
            >
              <div className="text-xs font-semibold text-white flex items-center gap-2">
                <Plus className="w-3.5 h-3.5 text-violet-400" />
                Alta rápida de canal en PostgreSQL Maestro
              </div>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                <input
                  value={newChannelForm.id}
                  onChange={(e) => setNewChannelForm((f) => ({ ...f, id: e.target.value }))}
                  placeholder="ID (ej. dazn-5)"
                  className="px-2.5 py-1.5 rounded-lg bg-[#000000] border border-white/15 text-xs text-white"
                />
                <input
                  value={newChannelForm.name}
                  onChange={(e) => setNewChannelForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Nombre canal"
                  className="px-2.5 py-1.5 rounded-lg bg-[#000000] border border-white/15 text-xs text-white"
                />
                <input
                  type="number"
                  value={newChannelForm.dial}
                  onChange={(e) => setNewChannelForm((f) => ({ ...f, dial: e.target.value }))}
                  placeholder="Dial"
                  className="px-2.5 py-1.5 rounded-lg bg-[#000000] border border-white/15 text-xs text-white"
                />
                <input
                  value={newChannelForm.sourceUrl}
                  onChange={(e) => setNewChannelForm((f) => ({ ...f, sourceUrl: e.target.value }))}
                  placeholder="URL HLS (.m3u8)"
                  className="px-2.5 py-1.5 rounded-lg bg-[#000000] border border-white/15 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium"
                >
                  Guardar canal
                </button>
              </div>
            </form>

            <div className="p-4 rounded-xl border border-amber-500/30 bg-[#08080C] space-y-1.5">
              <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                Prioridad #1 Bloqueada · DIAL 54
              </div>
              <p className="text-[11px] text-zinc-400">
                <strong className="text-zinc-200">Movistar LaLiga TV (mplus-laliga)</strong> mantiene bloqueo
                inmutable en Dial 54 y señal #1 (<span className="font-mono">VOD 4K · 397519</span>) en warmup,
                scoring, deportes y admin.
              </p>
            </div>
          </div>

          <div className="p-4 rounded-xl border border-white/10 bg-[#08080C] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-white">
                Canales y Señales ({channels.length}) · Score en vivo para <span className="font-mono text-violet-300">{device}</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  value={channelQuery}
                  onChange={(e) => setChannelQuery(e.target.value)}
                  placeholder="Buscar canal o dial..."
                  className="px-3 py-1.5 rounded-lg bg-[#000000] border border-white/15 text-xs text-white w-56"
                />
                <button
                  type="button"
                  onClick={() => void triggerSync('health')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/15 hover:bg-white/5 text-xs text-zinc-200"
                >
                  <Zap className="w-3.5 h-3.5 text-amber-400" />
                  Recalcular Scores
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-zinc-400 border-b border-white/10">
                  <tr>
                    <th className="py-2 px-3">Dial</th>
                    <th className="py-2 px-3">Canal</th>
                    <th className="py-2 px-3">Categoría</th>
                    <th className="py-2 px-3">Fuentes</th>
                    <th className="py-2 px-3">Score ({device})</th>
                    <th className="py-2 px-3">Estado</th>
                    <th className="py-2 px-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {channels.slice(0, 60).map((ch) => {
                    const expanded = expandedChannelId === ch.id;
                    return (
                      <React.Fragment key={ch.id}>
                        <tr className="hover:bg-white/[0.02]">
                          <td className="py-2 px-3 font-mono tabular-nums text-zinc-200">
                            {ch.priorityLocked ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                <Lock className="w-3 h-3" /> {ch.dial}
                              </span>
                            ) : (
                              <input
                                type="number"
                                defaultValue={ch.dial}
                                onBlur={(e) => {
                                  const next = Number(e.target.value);
                                  if (Number.isFinite(next) && next > 0 && next !== ch.dial) {
                                    void handleUpdateDial(ch, next);
                                  }
                                }}
                                className="w-16 px-1.5 py-0.5 rounded bg-[#000000] border border-white/15 text-xs text-white font-mono"
                              />
                            )}
                          </td>
                          <td className="py-2 px-3">
                            <button
                              type="button"
                              onClick={() => setExpandedChannelId(expanded ? '' : ch.id)}
                              className="text-left font-medium text-white hover:text-violet-300"
                            >
                              {ch.name}
                              <span className="block text-[10px] font-mono text-zinc-500">{ch.id}</span>
                            </button>
                          </td>
                          <td className="py-2 px-3 text-zinc-400">{ch.category}</td>
                          <td className="py-2 px-3 font-mono text-zinc-300">
                            {ch.activeSourceCount}/{ch.sourceCount}
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums">
                            <span
                              className={`px-2 py-0.5 rounded ${
                                (ch.topScore ?? 0) >= 80
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : (ch.topScore ?? 0) >= 55
                                    ? 'bg-amber-500/15 text-amber-300'
                                    : 'bg-rose-500/15 text-rose-300'
                              }`}
                            >
                              {ch.topScore ?? '—'}
                            </span>
                          </td>
                          <td className="py-2 px-3">
                            <span className={ch.enabled ? 'text-emerald-400' : 'text-zinc-500'}>
                              {ch.enabled ? 'Activo' : 'Desactivado'}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right space-x-2">
                            <button
                              type="button"
                              onClick={() => setExpandedChannelId(expanded ? '' : ch.id)}
                              className="px-2 py-1 rounded border border-white/15 text-[11px] text-zinc-300 hover:text-white"
                            >
                              {expanded ? 'Ocultar señales' : 'Señales'}
                            </button>
                            <button
                              type="button"
                              disabled={ch.priorityLocked}
                              onClick={() => void handleToggleChannel(ch)}
                              className="px-2 py-1 rounded border border-white/15 text-[11px] text-zinc-300 hover:text-white disabled:opacity-40"
                            >
                              {ch.enabled ? 'Desactivar' : 'Activar'}
                            </button>
                          </td>
                        </tr>
                        {expanded && (
                          <tr className="bg-[#000000]">
                            <td colSpan={7} className="p-3 space-y-2 border-t border-white/5">
                              <div className="text-[11px] font-medium text-zinc-300">
                                Fuentes configuradas para {ch.name} (Manual vs Automático)
                              </div>
                              {ch.sources.map((s) => (
                                <div
                                  key={s.id}
                                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-white/10 bg-[#08080C]"
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs text-white font-medium flex items-center gap-1.5">
                                      {s.priorityLocked && <Lock className="w-3 h-3 text-amber-400" />}
                                      <span>{s.label}</span>
                                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-zinc-300">
                                        {s.protocol.toUpperCase()} · {s.quality}
                                      </span>
                                      <span className="font-mono text-[10px] text-emerald-300">
                                        Score {s.computedScore ?? 50}
                                      </span>
                                    </div>
                                    <div className="text-[10px] font-mono text-zinc-500 truncate max-w-xl">
                                      {s.providerId || 'direct'} · {s.sourceUrl}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={s.priorityLocked}
                                      onClick={() =>
                                        void handleToggleSource(s, {
                                          priorityMode: s.priorityMode === 'manual' ? 'auto' : 'manual',
                                          manualPriority: s.priorityMode === 'manual' ? 50 : 2,
                                        })
                                      }
                                      className={`px-2 py-1 rounded text-[11px] border ${
                                        s.priorityMode === 'manual'
                                          ? 'border-violet-500/40 bg-violet-600/20 text-violet-200'
                                          : 'border-white/15 text-zinc-400'
                                      } disabled:opacity-40`}
                                    >
                                      {s.priorityMode === 'manual' ? 'Manual' : 'Auto'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={s.priorityLocked}
                                      onClick={() => void handleToggleSource(s, { isActive: !s.isActive })}
                                      className="px-2 py-1 rounded text-[11px] border border-white/15 text-zinc-300 disabled:opacity-40"
                                    >
                                      {s.isActive ? 'Activa' : 'Pausada'}
                                    </button>
                                  </div>
                                </div>
                              ))}
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <input
                                  value={newSourceForm.label}
                                  onChange={(e) => setNewSourceForm((f) => ({ ...f, label: e.target.value }))}
                                  placeholder="Etiqueta nueva fuente"
                                  className="px-2.5 py-1 rounded bg-[#08080C] border border-white/15 text-xs text-white"
                                />
                                <input
                                  value={newSourceForm.sourceUrl}
                                  onChange={(e) => setNewSourceForm((f) => ({ ...f, sourceUrl: e.target.value }))}
                                  placeholder="https://...m3u8 o /api/providers/live/..."
                                  className="px-2.5 py-1 rounded bg-[#08080C] border border-white/15 text-xs text-white flex-1 min-w-[220px]"
                                />
                                <button
                                  type="button"
                                  onClick={() => void handleAddSourceToChannel(ch.id)}
                                  className="px-3 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white text-xs"
                                >
                                  Añadir señal
                                </button>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: VOD CATALOG & VISUAL DUPLICATE MERGE */}
      {section === 'vod' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <form onSubmit={handleCreateVod} className="p-4 rounded-xl border border-white/10 bg-[#08080C] space-y-3">
              <div className="text-xs font-semibold text-white">Alta / Edición de Película o Serie</div>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                <select
                  value={newVodForm.type}
                  onChange={(e) => setNewVodForm((f) => ({ ...f, type: e.target.value as 'movie' | 'series' }))}
                  className="px-2 py-1.5 rounded-lg bg-[#000000] border border-white/15 text-xs text-white"
                >
                  <option value="movie">Película</option>
                  <option value="series">Serie</option>
                </select>
                <input
                  value={newVodForm.title}
                  onChange={(e) => setNewVodForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Título"
                  className="col-span-2 px-2.5 py-1.5 rounded-lg bg-[#000000] border border-white/15 text-xs text-white"
                />
                <input
                  value={newVodForm.year}
                  onChange={(e) => setNewVodForm((f) => ({ ...f, year: e.target.value }))}
                  placeholder="Año"
                  className="px-2 py-1.5 rounded-lg bg-[#000000] border border-white/15 text-xs text-white"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium"
                >
                  Guardar
                </button>
              </div>
            </form>

            <div className="p-4 rounded-xl border border-white/10 bg-[#08080C] flex flex-wrap items-center justify-between gap-2">
              <input
                value={vodQuery}
                onChange={(e) => setVodQuery(e.target.value)}
                placeholder="Buscar en películas y series..."
                className="px-3 py-1.5 rounded-lg bg-[#000000] border border-white/15 text-xs text-white flex-1 min-w-[200px]"
              />
              <button
                type="button"
                onClick={() => void triggerSync('vod')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-violet-500/40 bg-violet-600/20 text-violet-200 text-xs"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Sincronizar VOD
              </button>
            </div>
          </div>

          {/* Duplicate detection & visual merge tool */}
          <div className="p-4 rounded-xl border border-amber-500/25 bg-[#08080C] space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                <GitMerge className="w-4 h-4" />
                Detector y Fusión Visual de Duplicados ({duplicates.length} grupos)
              </div>
              <button
                type="button"
                onClick={() => void loadVodAndDupes()}
                className="text-xs text-zinc-400 hover:text-white"
              >
                Re-escanear
              </button>
            </div>
            {duplicates.length === 0 ? (
              <div className="text-xs text-zinc-400">
                Catálogo limpio: no se han detectado películas ni series duplicadas pendientes de fusión.
              </div>
            ) : (
              <div className="space-y-2">
                {duplicates.map((g) => (
                  <div
                    key={`${g.entityType}:${g.groupKey}`}
                    className="p-3 rounded-lg border border-white/10 bg-[#000000] flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="text-xs font-medium text-white">
                        [{g.entityType.toUpperCase()}] {g.items[0]?.title} ({g.items.length} registros · motivo: {g.reason})
                      </div>
                      <div className="text-[11px] font-mono text-zinc-400">
                        Ganador sugerido: {g.suggestedWinnerId} · IDs: {g.items.map((i) => i.id).join(', ')}
                      </div>
                      {amdGroupReviews[`${g.entityType}:${g.groupKey}`] && (
                        <p role="status" className="text-xs text-zinc-300">{amdGroupReviews[`${g.entityType}:${g.groupKey}`]}</p>
                      )}
                    </div>
                    <button type="button" disabled={amdGroupBusy !== null} onClick={() => void reviewDuplicateGroup(g)}
                      className="px-3 py-1.5 rounded-lg border border-white/15 text-xs">
                      {amdGroupBusy === `${g.entityType}:${g.groupKey}` ? 'Revisando…' : 'Revisar con AMD'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleMergeDuplicateGroup(g)}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-medium"
                    >
                      Fusionar duplicados
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-white/10 bg-[#08080C] space-y-2">
              <div className="text-xs font-semibold text-white">Películas Maestras ({movies.length})</div>
              <div className="divide-y divide-white/5 max-h-72 overflow-y-auto text-xs">
                {movies.map((m) => (
                  <div key={m.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-zinc-100 truncate">{m.title}</div>
                      <div className="text-[10px] font-mono text-zinc-500">
                        {m.id} · {m.year || '—'} · TMDB {m.tmdbId || '—'}
                      </div>
                    </div>
                    {m.aiEnriched && (
                      <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 text-[10px]">
                        Normalizado
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-white/10 bg-[#08080C] space-y-2">
              <div className="text-xs font-semibold text-white">Series Maestras ({series.length})</div>
              <div className="divide-y divide-white/5 max-h-72 overflow-y-auto text-xs">
                {series.map((s) => (
                  <div key={s.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-zinc-100 truncate">{s.title}</div>
                      <div className="text-[10px] font-mono text-zinc-500">
                        {s.id} · {s.year || '—'} · TMDB {s.tmdbId || '—'}
                      </div>
                    </div>
                    {s.aiEnriched && (
                      <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 text-[10px]">
                        Normalizado
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: SPORTS EVENTS <-> CHANNELS & EPG */}
      {section === 'sports_epg' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl border border-white/10 bg-[#08080C]">
            <button
              type="button"
              disabled={busy}
              onClick={() => void triggerSync('sports')}
              className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium"
            >
              Sincronizar Deportes
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void triggerSync('epg')}
              className="px-3 py-1.5 rounded-lg border border-white/15 hover:bg-white/5 text-zinc-200 text-xs"
            >
              Sincronizar Guía EPG
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void triggerSync('channels')}
              className="px-3 py-1.5 rounded-lg border border-white/15 hover:bg-white/5 text-zinc-200 text-xs"
            >
              Sincronizar Canales y Diales
            </button>
          </div>

          <div className="p-4 rounded-xl border border-white/10 bg-[#08080C] space-y-3">
            <div className="text-xs font-semibold text-white">
              Eventos Deportivos Normalizados y Canales Vinculados ({sportsEvents.length})
            </div>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {sportsEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="p-3 rounded-lg border border-white/10 bg-[#000000] space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-white">{ev.title}</span>
                      <span className="ml-2 text-zinc-400">{ev.competitionNormalized}</span>
                      {ev.status === 'live' && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px]">
                          LIVE
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        value={linkDraft[ev.id] ?? 'mplus-laliga'}
                        onChange={(e) => setLinkDraft((d) => ({ ...d, [ev.id]: e.target.value }))}
                        placeholder="channelId (ej. mplus-laliga)"
                        className="px-2 py-1 rounded bg-[#08080C] border border-white/15 text-[11px] text-white w-40 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => void handleLinkEventChannel(ev.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white text-[11px]"
                      >
                        <Link2 className="w-3 h-3" />
                        Vincular
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(ev.linkedChannels || []).map((lc) => (
                      <span
                        key={`${ev.id}-${lc.channelId}`}
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[11px] text-zinc-200"
                      >
                        <span className="font-mono text-amber-300">#{lc.dial}</span>
                        <span>{lc.channelName}</span>
                        <button
                          type="button"
                          onClick={() => void handleUnlinkEventChannel(ev.id, lc.channelId)}
                          className="text-zinc-500 hover:text-rose-400"
                          title="Desvincular canal"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-white/10 bg-[#08080C] space-y-2">
            <div className="text-xs font-semibold text-white">
              Programación EPG Activa en PostgreSQL ({epgPrograms.length})
            </div>
            <div className="divide-y divide-white/5 max-h-64 overflow-y-auto text-xs">
              {epgPrograms.slice(0, 40).map((p) => (
                <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-amber-300 mr-2">#{p.dial ?? '—'}</span>
                    <span className="text-zinc-400 mr-2">{p.channelName || p.channelId}</span>
                    <span className="text-white">{p.title}</span>
                  </div>
                  <span className="font-mono text-[10px] text-zinc-500 whitespace-nowrap">
                    {new Date(p.startTime).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} –{' '}
                    {new Date(p.endTime).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: REAL-TIME OBSERVABILITY (PG, REDIS v1, SCORES & PLAYBACK METRICS) */}
      {section === 'observability' && obs && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-xl border border-white/10 bg-[#08080C] space-y-2">
              <div className="font-semibold text-white flex items-center gap-1.5">
                <Database className="w-4 h-4 text-sky-400" />
                PostgreSQL 18 Maestro
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Estado / Latencia</span>
                <span className="font-mono text-emerald-300">
                  {obs.postgres.ready ? 'READY' : 'FALLBACK'} · {obs.postgres.lastQueryLatencyMs ?? 0} ms
                </span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Pool (total / idle / wait)</span>
                <span className="font-mono text-zinc-200">
                  {obs.postgres.pool.totalCount}/{obs.postgres.pool.idleCount}/{obs.postgres.pool.waitingCount}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 pt-1 text-[11px] font-mono text-zinc-300">
                {Object.entries(obs.postgres.tableCounts).map(([tbl, cnt]) => (
                  <div key={tbl} className="flex justify-between px-2 py-0.5 rounded bg-[#000000]">
                    <span className="text-zinc-500 truncate">{tbl}</span>
                    <span>{cnt}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-white/10 bg-[#08080C] space-y-2">
              <div className="font-semibold text-white flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-rose-400" />
                Redis 8 ({obs.redis.cacheV1.prefix}:*)
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Modo / Latencia</span>
                <span className="font-mono text-emerald-300">
                  {obs.redis.mode} · {obs.redis.lastLatencyMs ?? 0} ms
                </span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Memoria / Hit-Rate</span>
                <span className="font-mono text-zinc-200">
                  {obs.redis.usedMemoryMb ?? 0} MB · {obs.redis.cacheV1.hitRatePct}%
                </span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Lectura media / Claves v1</span>
                <span className="font-mono text-zinc-200">
                  {obs.redis.cacheV1.avgReadMs} ms · {obs.redis.cacheV1.keyspace.total}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 pt-1 text-[11px] font-mono text-zinc-300">
                {Object.entries(obs.redis.cacheV1.keyspace.bySegment).map(([seg, cnt]) => (
                  <div key={seg} className="flex justify-between px-2 py-0.5 rounded bg-[#000000]">
                    <span className="text-zinc-500">{seg}</span>
                    <span>{cnt}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-white/10 bg-[#08080C] space-y-2">
              <div className="font-semibold text-white flex items-center gap-1.5">
                <Cpu className="w-4 h-4 text-violet-400" />
                DIAL 54 · Prioridad #1 & Motor Determinista
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Motor de normalización</span>
                <span className="font-mono text-emerald-300">Determinista · 0 ms</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Caché de selección</span>
                <span className="font-mono text-zinc-200">{obs.dial54PriorityOne.cacheStatus}</span>
              </div>
              <div className="p-2.5 rounded-lg bg-[#000000] border border-amber-500/30 space-y-1">
                <div className="text-[11px] text-amber-300 flex items-center gap-1 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  DIAL 54 Selección ({obs.dial54PriorityOne.selectionLatencyMs} ms)
                </div>
                <div className="text-[11px] text-zinc-200 truncate">
                  {obs.dial54PriorityOne.best?.label || '—'} · Score {obs.dial54PriorityOne.best?.score ?? '—'}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl border border-white/10 bg-[#08080C] space-y-2">
              <div className="font-semibold text-white">
                Telemetría Real del Reproductor (`playback_metrics` · 24h)
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono">
                <div className="p-2.5 rounded bg-[#000000]">
                  <div className="text-[10px] text-zinc-500">TTFF Medio / P95</div>
                  <div className="text-sm text-white">
                    {obs.playbackMetrics.avgTtffMs} / {obs.playbackMetrics.p95TtffMs} ms
                  </div>
                </div>
                <div className="p-2.5 rounded bg-[#000000]">
                  <div className="text-[10px] text-zinc-500">Failover / Error</div>
                  <div className="text-sm text-amber-300">
                    {obs.playbackMetrics.failoverRatePct}% / {obs.playbackMetrics.errorRatePct}%
                  </div>
                </div>
                <div className="p-2.5 rounded bg-[#000000]">
                  <div className="text-[10px] text-zinc-500">Muestras / Rebuffer</div>
                  <div className="text-sm text-emerald-300">
                    {obs.playbackMetrics.totalSamples} / {obs.playbackMetrics.avgRebufferCount}
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-white/10 bg-[#08080C] space-y-2">
              <div className="font-semibold text-white">
                Scoring de Señales (Media: {obs.signals.avgScore}/100 · {obs.signals.up} UP / {obs.signals.down} DOWN)
              </div>
              <div className="divide-y divide-white/5 max-h-48 overflow-y-auto">
                {obs.signals.topSignals.slice(0, 10).map((s) => (
                  <div key={s.sourceId} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="text-zinc-200 truncate">{s.label}</span>
                    <span className="font-mono text-emerald-300 whitespace-nowrap">
                      {s.score} pts · {s.ttffMs ?? '—'} ms
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
