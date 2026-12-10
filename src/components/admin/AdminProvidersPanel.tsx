import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Globe, Plus, RefreshCw, Server, ShieldCheck } from 'lucide-react';
import type {
  AdminEgressProxySummary,
  AdminProviderEntry,
  AdminProviderSummaryCounts,
  StreamStageTelemetrySnapshot,
} from './adminConsoleTypes';
import { StatusLabel, formatTimeShort } from './AdminChartsAndMetrics';
import { refreshProvidersCatalogSummaryNow } from '../../hooks/useXtreamProvidersCatalog';

interface AdminProvidersPanelProps {
  adminToken: string;
  streamStageTelemetry?: StreamStageTelemetrySnapshot;
  egressProxy?: AdminEgressProxySummary;
  onActionFeedback: (message: string) => void;
}

const STAGE_LABELS: Array<{ key: keyof StreamStageTelemetrySnapshot['stages']; label: string }> = [
  { key: 'dns_tcp', label: 'DNS / TCP' },
  { key: 'tls', label: 'TLS Handshake' },
  { key: 'manifest_http', label: 'Manifest HTTP' },
  { key: 'segment_http', label: 'Segment HTTP' },
  { key: 'ffmpeg_startup', label: 'FFmpeg DVB' },
];

export const AdminProvidersPanel: React.FC<AdminProvidersPanelProps> = ({
  adminToken,
  streamStageTelemetry,
  egressProxy,
  onActionFeedback,
}) => {
  const [providers, setProviders] = useState<AdminProviderEntry[]>([]);
  const [summaryMap, setSummaryMap] = useState<Record<string, AdminProviderSummaryCounts>>({});
  const [loading, setLoading] = useState<boolean>(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState<boolean>(false);

  const [formId, setFormId] = useState<string>('');
  const [formKind, setFormKind] = useState<'xtream' | 'belix'>('xtream');
  const [formName, setFormName] = useState<string>('');
  const [formBaseUrl, setFormBaseUrl] = useState<string>('');
  const [formAccentColor, setFormAccentColor] = useState<string>('#8B5CF6');
  const [formAccountsRaw, setFormAccountsRaw] = useState<string>('');

  const loadProviders = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/providers', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        providers?: AdminProviderEntry[];
        summary?: { providers?: AdminProviderSummaryCounts[] };
      } | null;
      if (res.ok && data?.ok && Array.isArray(data.providers)) {
        setProviders(data.providers);
        const nextMap: Record<string, AdminProviderSummaryCounts> = {};
        for (const entry of data.summary?.providers || []) {
          nextMap[entry.id] = entry;
        }
        setSummaryMap(nextMap);
      }
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    void loadProviders();
  }, [loadProviders]);

  const handleToggleProviderEnabled = async (provider: AdminProviderEntry) => {
    if (!adminToken || busyId) return;
    setBusyId(provider.id);
    try {
      const res = await fetch(`/api/admin/providers/${encodeURIComponent(provider.id)}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ enabled: !provider.enabled }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        onActionFeedback(data?.error || `Error al actualizar ${provider.name}`);
        return;
      }
      onActionFeedback(
        `Proveedor "${provider.name}" ${!provider.enabled ? 'activado' : 'desactivado'} en PostgreSQL.`
      );
      await loadProviders();
      void refreshProvidersCatalogSummaryNow();
    } catch {
      onActionFeedback(`Error de red al actualizar ${provider.name}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleAccount = async (
    provider: AdminProviderEntry,
    accountIndex: number,
    currentActive: boolean
  ) => {
    if (!adminToken || busyId) return;
    setBusyId(`${provider.id}:${accountIndex}`);
    try {
      const res = await fetch(`/api/admin/providers/${encodeURIComponent(provider.id)}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          toggleAccountIndex: accountIndex,
          toggleAccountActive: !currentActive,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        onActionFeedback(data?.error || 'Error al conmutar cuenta');
        return;
      }
      onActionFeedback(
        `Cuenta #${accountIndex + 1} de ${provider.name} ${!currentActive ? 'habilitada' : 'deshabilitada'}.`
      );
      await loadProviders();
    } catch {
      onActionFeedback(`Error de red al cambiar cuenta de ${provider.name}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleSyncProvider = async (provider: AdminProviderEntry) => {
    if (!adminToken || busyId) return;
    setBusyId(`sync:${provider.id}`);
    try {
      const res = await fetch(`/api/admin/providers/${encodeURIComponent(provider.id)}/sync`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        onActionFeedback(data?.error || `Error al sincronizar ${provider.name}`);
        return;
      }
      const counts = data.counts as { live?: number; movies?: number; series?: number } | undefined;
      onActionFeedback(
        `Sincronizado ${provider.name}: ${counts?.live ?? 0} TV · ${counts?.movies ?? 0} Cine · ${counts?.series ?? 0} Series.`
      );
      await loadProviders();
      void refreshProvidersCatalogSummaryNow();
    } catch {
      onActionFeedback(`Error de red al sincronizar ${provider.name}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateOrUpdateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || busyId) return;
    const parsedAccounts = formAccountsRaw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const sep = line.indexOf(':');
        if (sep <= 0) return null;
        return {
          username: line.slice(0, sep),
          password: line.slice(sep + 1),
          active: true,
        };
      })
      .filter((a): a is { username: string; password: string; active: boolean } =>
        Boolean(a && a.username && a.password)
      );

    if (parsedAccounts.length === 0) {
      onActionFeedback('Introduce al menos una cuenta con formato usuario:contraseña (1 por línea).');
      return;
    }

    setBusyId('create');
    try {
      const res = await fetch('/api/admin/providers', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: formId.trim(),
          kind: formKind,
          name: formName.trim(),
          baseUrl: formBaseUrl.trim(),
          accentColor: formAccentColor.trim(),
          enabled: true,
          accounts: parsedAccounts,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        onActionFeedback(data?.error || 'No se pudo guardar el proveedor.');
        return;
      }
      onActionFeedback(
        `Proveedor "${data.provider?.name || formId}" guardado en PostgreSQL 18 y sincronizando.`
      );
      // Clear sensitive credential inputs immediately from React state
      setFormId('');
      setFormName('');
      setFormBaseUrl('');
      setFormAccountsRaw('');
      setShowAddForm(false);
      await loadProviders();
      void refreshProvidersCatalogSummaryNow();
    } catch {
      onActionFeedback('Error de red al guardar el proveedor.');
    } finally {
      setBusyId(null);
    }
  };

  const stageRows = useMemo(() => {
    if (!streamStageTelemetry) return [];
    return STAGE_LABELS.map((item) => ({
      ...item,
      stats: streamStageTelemetry.stages[item.key],
    }));
  }, [streamStageTelemetry]);

  return (
    <div className="space-y-6">
      <div className="border border-white/10 rounded-lg bg-[var(--bg-surface)]">
        <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-violet-400" />
            <div>
              <div className="text-sm font-medium text-white">
                Proveedores Belix & Xtream (PostgreSQL 18) ({providers.length})
              </div>
              <div className="text-[11px] text-zinc-400">
                Persistencia automática al arrancar, rotación de cuentas activas y enmascarado estricto de credenciales.
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadProviders()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 hover:bg-white/5 text-xs text-zinc-200 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Recargar</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-medium text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showAddForm ? 'Cerrar formulario' : 'Añadir / Actualizar'}</span>
            </button>
          </div>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleCreateOrUpdateSubmit}
            className="p-4 border-b border-white/10 bg-[#090A0F]/60 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs"
          >
            <div className="space-y-1">
              <label className="block text-zinc-400">ID interno (ej. nuevo-xtream)</label>
              <input
                type="text"
                required
                value={formId}
                onChange={(e) => setFormId(e.target.value)}
                placeholder="nuevo-xtream"
                className="w-full px-3 py-2 rounded-lg bg-[#090A0F] border border-white/15 text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="block text-zinc-400">Tipo</label>
                <select
                  value={formKind}
                  onChange={(e) => setFormKind(e.target.value === 'belix' ? 'belix' : 'xtream')}
                  className="w-full px-3 py-2 rounded-lg bg-[#090A0F] border border-white/15 text-white focus:outline-none focus:border-violet-500"
                >
                  <option value="xtream">Xtream</option>
                  <option value="belix">Belix</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-zinc-400">Color Hex</label>
                <input
                  type="text"
                  value={formAccentColor}
                  onChange={(e) => setFormAccentColor(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#090A0F] border border-white/15 text-white font-mono focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-zinc-400">Nombre visible</label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Servidor HD"
                className="w-full px-3 py-2 rounded-lg bg-[#090A0F] border border-white/15 text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-zinc-400">URL Origen (solo backend)</label>
              <input
                type="url"
                required
                autoComplete="off"
                value={formBaseUrl}
                onChange={(e) => setFormBaseUrl(e.target.value)}
                placeholder="http://portal.ejemplo.tld:8080"
                className="w-full px-3 py-2 rounded-lg bg-[#090A0F] border border-white/15 text-white font-mono focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="md:col-span-2 space-y-1">
              <label className="block text-zinc-400">
                Cuentas rotativas (formato <span className="font-mono">usuario:contraseña</span>, una por línea)
              </label>
              <textarea
                rows={3}
                required
                value={formAccountsRaw}
                onChange={(e) => setFormAccountsRaw(e.target.value)}
                placeholder={'usuario1:clave1\nusuario2:clave2'}
                className="w-full px-3 py-2 rounded-lg bg-[#090A0F] border border-white/15 text-white font-mono focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="md:col-span-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setFormBaseUrl('');
                  setFormAccountsRaw('');
                  setShowAddForm(false);
                }}
                className="px-3 py-1.5 rounded-lg border border-white/15 text-zinc-300 hover:bg-white/5"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busyId === 'create'}
                className="px-4 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-medium disabled:opacity-50"
              >
                {busyId === 'create' ? 'Guardando...' : 'Guardar en PostgreSQL'}
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-zinc-400 border-b border-white/10">
              <tr>
                <th className="py-2.5 px-4 font-medium">Proveedor</th>
                <th className="py-2.5 px-4 font-medium">Estado / Catálogo</th>
                <th className="py-2.5 px-4 font-medium">Cuentas Rotativas (Click para activar/desactivar)</th>
                <th className="py-2.5 px-4 font-medium text-right">Último Sync</th>
                <th className="py-2.5 px-4 font-medium text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {providers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 px-4 text-center text-zinc-400">
                    {loading ? 'Cargando proveedores desde PostgreSQL...' : 'Sin proveedores registrados.'}
                  </td>
                </tr>
              ) : (
                providers.map((p) => {
                  const summary = summaryMap[p.id];
                  const isBusy =
                    busyId === p.id ||
                    busyId === `sync:${p.id}` ||
                    (busyId !== null && busyId.startsWith(`${p.id}:`));
                  return (
                    <tr key={p.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: p.accentColor }}
                          />
                          <div>
                            <div className="font-medium text-white flex items-center gap-1.5">
                              <span>{p.name}</span>
                              <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono uppercase text-zinc-300">
                                {p.kind}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-zinc-400">
                              {p.id} · {p.hasBaseUrl ? 'URL cifrada en BD' : 'Sin URL'}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="space-y-1">
                          <StatusLabel
                            state={
                              !p.enabled
                                ? 'down'
                                : summary?.status === 'ready'
                                ? 'up'
                                : summary?.status === 'error'
                                ? 'degraded'
                                : 'unknown'
                            }
                            text={
                              !p.enabled
                                ? 'Desactivado'
                                : summary?.status === 'ready'
                                ? `${summary.counts.live} TV · ${summary.counts.movies} Cine · ${summary.counts.series} Series`
                                : summary?.status === 'error'
                                ? summary.errorMessage || 'Error temporal'
                                : 'Pendiente / Sync'
                            }
                          />
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1.5">
                          {p.accounts.map((acc) => (
                            <button
                              key={`${p.id}-${acc.index}`}
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleAccount(p, acc.index, acc.active)}
                              title={`Cuenta #${acc.index + 1} (${acc.active ? 'Activa' : 'Pausada'})`}
                              className={`px-2 py-0.5 rounded border text-[11px] font-mono transition-colors ${
                                acc.active
                                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
                                  : 'border-white/10 bg-white/5 text-zinc-500 line-through hover:text-zinc-300'
                              }`}
                            >
                              {acc.maskedUsername}
                            </button>
                          ))}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-400">
                        {summary?.syncedAt ? formatTimeShort(summary.syncedAt) : '—'}
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy || !p.enabled}
                            onClick={() => void handleSyncProvider(p)}
                            className="px-2.5 py-1 rounded border border-white/15 hover:bg-white/5 text-zinc-200 disabled:opacity-40"
                          >
                            {busyId === `sync:${p.id}` ? 'Sync...' : 'Sincronizar'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleProviderEnabled(p)}
                            className={`px-2.5 py-1 rounded border font-medium disabled:opacity-40 ${
                              p.enabled
                                ? 'border-amber-500/40 text-amber-200 hover:bg-amber-500/10'
                                : 'border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/10'
                            }`}
                          >
                            {p.enabled ? 'Desactivar' : 'Activar'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {(streamStageTelemetry || egressProxy) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          {streamStageTelemetry && (
            <div className="p-4 rounded-lg border border-white/10 bg-[var(--bg-surface)] space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-semibold text-white">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>Telemetría por Etapa de Transporte</span>
                </div>
                <div className="font-mono text-[11px] text-zinc-400 tabular-nums">
                  Colas: {streamStageTelemetry.activeHostQueues} · Live:{' '}
                  {streamStageTelemetry.totalInteractiveInFlight} · BG:{' '}
                  {streamStageTelemetry.totalBackgroundInFlight}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                    <thead className="text-zinc-400 border-b border-white/10">
                    <tr>
                      <th className="py-1.5 font-medium">Etapa</th>
                      <th className="py-1.5 text-right font-medium">OK</th>
                      <th className="py-1.5 text-right font-medium">Fallos</th>
                      <th className="py-1.5 text-right font-medium">Últ. Latencia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {stageRows.map((row) => (
                      <tr key={row.key}>
                        <td className="py-1.5 font-mono text-zinc-200">{row.label}</td>
                        <td className="py-1.5 text-right font-mono tabular-nums text-emerald-300">
                          {row.stats?.successes ?? 0}
                        </td>
                        <td className="py-1.5 text-right font-mono tabular-nums text-rose-300">
                          {row.stats?.failures ?? 0}
                        </td>
                        <td className="py-1.5 text-right font-mono tabular-nums text-zinc-300">
                          {row.stats?.lastLatencyMs != null ? `${Math.round(row.stats.lastLatencyMs)} ms` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {egressProxy && (
            <div className="p-4 rounded-lg border border-white/10 bg-[var(--bg-surface)] space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-semibold text-white">
                  <Globe className="w-4 h-4 text-sky-400" />
                  <span>Enrutamiento Egress y VPN</span>
                </div>
                <StatusLabel
                  state={egressProxy.enabled || egressProxy.streamEgressConfigured ? 'up' : 'unknown'}
                  text={
                    egressProxy.enabled || egressProxy.streamEgressConfigured
                      ? 'Activo'
                      : 'Directo VPS'
                  }
                />
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Proxy residencial / VPN</span>
                <span className="font-mono text-zinc-200">
                  {egressProxy.maskedProxyUrl || 'Sin configurar'}
                </span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Stream Egress Proxy</span>
                <span className="font-mono text-zinc-200">
                  {egressProxy.maskedStreamEgressProxyUrl || 'Sin configurar'}
                </span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Ámbito / Protocolo</span>
                <span className="font-mono text-zinc-200">
                  {egressProxy.scope} · {egressProxy.protocol}
                </span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Dominios Egress en lista</span>
                <span className="font-mono text-zinc-200 tabular-nums">
                  {egressProxy.egressDomains.length}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
