import React, { useCallback, useEffect, useState } from 'react';
import { FolderOpen, ImagePlus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import type {
  LogFilesStatsItem,
  ManagedDataFileItem,
  ObservabilityComponentId,
  ObservabilityEventItem,
  StorageDiskInfo,
} from './adminConsoleTypes';
import { StatusLabel, formatBytesCompact, formatTimeShort } from './AdminChartsAndMetrics';

interface AdminObservabilityAndDataPanelProps {
  adminToken: string;
  logFiles?: LogFilesStatsItem;
  storageDisk?: StorageDiskInfo;
  onActionFeedback: (message: string) => void;
  onRefreshOverview: () => void;
}

const COMPONENT_OPTIONS: Array<{ value: 'all' | ObservabilityComponentId; label: string }> = [
  { value: 'all', label: 'Todos los subsistemas' },
  { value: 'stream', label: 'Streaming / TS' },
  { value: 'hls-proxy', label: 'HLS Proxy' },
  { value: 'ffmpeg', label: 'FFmpeg / DVB' },
  { value: 'catalog', label: 'Catálogo VOD' },
  { value: 'database', label: 'PostgreSQL 18' },
  { value: 'redis', label: 'Redis 8 / Caché' },
  { value: 'storage', label: 'Disco / Storage' },
  { value: 'http', label: 'HTTP API' },
  { value: 'frontend', label: 'Frontend / Player' },
];

export const AdminObservabilityAndDataPanel: React.FC<AdminObservabilityAndDataPanelProps> = ({
  adminToken,
  logFiles,
  storageDisk,
  onActionFeedback,
  onRefreshOverview,
}) => {
  const [logs, setLogs] = useState<ObservabilityEventItem[]>([]);
  const [diskStats, setDiskStats] = useState<LogFilesStatsItem | undefined>(logFiles);
  const [levelFilter, setLevelFilter] = useState<'all' | 'error' | 'warn' | 'info'>('all');
  const [componentFilter, setComponentFilter] = useState<'all' | ObservabilityComponentId>('all');
  const [sourceFilter, setSourceFilter] = useState<'memory' | 'disk'>('memory');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [autoRefreshLogs, setAutoRefreshLogs] = useState<boolean>(true);
  const [loadingLogs, setLoadingLogs] = useState<boolean>(false);
  const [amdBusy, setAmdBusy] = useState(false);
  const [amdSummary, setAmdSummary] = useState('');
  const summarizeFailures = async () => {
    setAmdBusy(true);
    setAmdSummary('');
    try {
      const response = await fetch('/api/admin/observability/amd-summary', {
        method: 'POST', headers: { Authorization: 'Bearer ' + adminToken },
      });
      const data = await response.json();
      setAmdSummary(response.ok ? data.text : data.error);
    } catch { setAmdSummary('No se pudo completar el diagnóstico.'); }
    finally { setAmdBusy(false); }
  };
  const [confirmClearLogs, setConfirmClearLogs] = useState<boolean>(false);

  const [dataFiles, setDataFiles] = useState<ManagedDataFileItem[]>([]);
  const [dataDirPath, setDataDirPath] = useState<string>(storageDisk?.path || '/app/data');
  const [dataTotalBytes, setDataTotalBytes] = useState<number>(0);
  const [loadingFiles, setLoadingFiles] = useState<boolean>(false);
  const [assetTitle, setAssetTitle] = useState<string>('RiffanTV Champions Live');
  const [assetSubtitle, setAssetSubtitle] = useState<string>('');
  const [generatingAsset, setGeneratingAsset] = useState<boolean>(false);
  const [previewAsset, setPreviewAsset] = useState<ManagedDataFileItem | null>(null);
  const [pendingDeletePath, setPendingDeletePath] = useState<string | null>(null);

  const fetchLogs = useCallback(async () => {
    if (!adminToken) return;
    setLoadingLogs(true);
    try {
      const params = new URLSearchParams({
        level: levelFilter,
        component: componentFilter,
        source: sourceFilter,
        limit: '150',
      });
      if (searchQuery.trim()) {
        params.set('q', searchQuery.trim());
      }
      const res = await fetch(`/api/admin/observability/logs?${params.toString()}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        logs?: ObservabilityEventItem[];
        logFiles?: LogFilesStatsItem;
      };
      if (res.ok && data.ok) {
        setLogs(data.logs || []);
        if (data.logFiles) setDiskStats(data.logFiles);
      }
    } catch {
      // handled gracefully
    } finally {
      setLoadingLogs(false);
    }
  }, [adminToken, levelFilter, componentFilter, sourceFilter, searchQuery]);

  const fetchDataFiles = useCallback(async () => {
    if (!adminToken) return;
    setLoadingFiles(true);
    try {
      const res = await fetch('/api/admin/data-files', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        dataDir?: string;
        totalBytes?: number;
        files?: ManagedDataFileItem[];
      };
      if (res.ok && data.ok) {
        if (data.dataDir) setDataDirPath(data.dataDir);
        setDataTotalBytes(data.totalBytes || 0);
        setDataFiles(data.files || []);
      }
    } catch {
      // handled gracefully
    } finally {
      setLoadingFiles(false);
    }
  }, [adminToken]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  useEffect(() => {
    void fetchDataFiles();
  }, [fetchDataFiles]);

  useEffect(() => {
    if (!autoRefreshLogs) return;
    const timer = setInterval(() => {
      void fetchLogs();
    }, 5000);
    return () => clearInterval(timer);
  }, [autoRefreshLogs, fetchLogs]);

  const handleClearLogs = async () => {
    if (!adminToken) return;
    try {
      const res = await fetch('/api/admin/observability/logs/clear', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        clearedMemory?: number;
        logFiles?: LogFilesStatsItem;
        error?: string;
      };
      if (res.ok && data.ok) {
        setConfirmClearLogs(false);
        if (data.logFiles) setDiskStats(data.logFiles);
        onActionFeedback(`Logs limpiados y rotados (${data.clearedMemory ?? 0} eventos en memoria reiniciados).`);
        void fetchLogs();
        onRefreshOverview();
      } else {
        onActionFeedback(data.error || 'No se pudieron limpiar los logs.');
      }
    } catch {
      onActionFeedback('Error de red al limpiar logs.');
    }
  };

  const handleGenerateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = assetTitle.trim();
    if (!adminToken || !title || generatingAsset) return;
    setGeneratingAsset(true);
    try {
      const res = await fetch('/api/admin/data-files/generate-asset', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title,
          subtitle: assetSubtitle.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        asset?: ManagedDataFileItem;
        error?: string;
      };
      if (res.ok && data.ok && data.asset) {
        onActionFeedback(`Activo guardado en ${data.asset.relativePath}`);
        setPreviewAsset(data.asset);
        await fetchDataFiles();
        onRefreshOverview();
      } else {
        onActionFeedback(data.error || 'No se pudo generar el activo en DATA_DIR.');
      }
    } catch {
      onActionFeedback('Error de red al generar activo.');
    } finally {
      setGeneratingAsset(false);
    }
  };

  const handleDeleteFile = async (relativePath: string) => {
    if (!adminToken) return;
    try {
      const res = await fetch('/api/admin/data-files', {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ relativePath }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (res.ok && data.ok) {
        setPendingDeletePath(null);
        if (previewAsset?.relativePath === relativePath) setPreviewAsset(null);
        onActionFeedback(`Archivo eliminado: ${relativePath}`);
        await fetchDataFiles();
      } else {
        onActionFeedback(data.error || 'No se pudo eliminar el archivo.');
      }
    } catch {
      onActionFeedback('Error de red al eliminar archivo.');
    }
  };

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <button type="button" className="rounded-lg border border-white/15 px-3 py-2 text-sm" disabled={amdBusy} onClick={() => void summarizeFailures()}>
          {amdBusy ? 'Resumiendo fallos…' : 'Resumir fallos de fuentes con AMD'}
        </button>
        {amdSummary && <p role="status" className="whitespace-pre-wrap text-sm text-zinc-300">{amdSummary}</p>}
      </section>
      {/* Structured Observability Logs & Latency Explorer */}
      <div className="border border-white/10 rounded-lg bg-[var(--bg-surface)]">
        <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-white">
              Visor de Logs Estructurados y Latencias ({logs.length})
            </div>
            <div className="text-[11px] text-zinc-400 font-mono tabular-nums mt-0.5">
              app.log: {formatBytesCompact(diskStats?.appLogBytes || 0)} / {formatBytesCompact(diskStats?.maxAppLogBytes || 4 * 1024 * 1024)} ·
              errors.log: {formatBytesCompact(diskStats?.errorsLogBytes || 0)} / {formatBytesCompact(diskStats?.maxErrorsLogBytes || 2 * 1024 * 1024)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAutoRefreshLogs((prev) => !prev)}
              className={`px-2.5 py-1.5 rounded-md border text-xs font-medium whitespace-nowrap ${
                autoRefreshLogs
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-white/15 bg-white/5 text-zinc-300'
              }`}
            >
              {autoRefreshLogs ? 'Auto-refresco 5s' : 'Auto-refresco pausado'}
            </button>

            <button
              type="button"
              onClick={() => void fetchLogs()}
              disabled={loadingLogs}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-white/15 hover:bg-white/5 text-xs font-medium text-zinc-200 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
              Refrescar
            </button>

            {confirmClearLogs ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleClearLogs()}
                  className="px-2.5 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium whitespace-nowrap"
                >
                  Confirmar limpieza
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearLogs(false)}
                  className="px-2 py-1.5 rounded-md border border-white/15 text-xs text-zinc-300 hover:bg-white/5"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearLogs(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-200 text-xs font-medium whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Limpiar / Rotar
              </button>
            )}
          </div>
        </div>

        <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#090A0F] border border-white/10">
            {(['all', 'error', 'warn', 'info'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevelFilter(lvl)}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  levelFilter === lvl ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {lvl === 'all' ? 'Todos' : lvl.toUpperCase()}
              </button>
            ))}
          </div>

          <select
            value={componentFilter}
            onChange={(e) => setComponentFilter(e.target.value as 'all' | ObservabilityComponentId)}
            className="px-3 py-1.5 rounded-lg bg-[#090A0F] border border-white/15 text-zinc-200 focus:outline-none focus:border-violet-500"
          >
            {COMPONENT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value === 'disk' ? 'disk' : 'memory')}
            className="px-3 py-1.5 rounded-lg bg-[#090A0F] border border-white/15 text-zinc-200 focus:outline-none focus:border-violet-500"
          >
            <option value="memory">Memoria en vivo</option>
            <option value="disk">Disco (/app/data/logs)</option>
          </select>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar mensaje, requestId, canal o error..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#090A0F] border border-white/15 text-white focus:outline-none focus:border-violet-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-zinc-400 border-b border-white/10 sticky top-0 bg-[var(--bg-surface)]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Hora</th>
                <th className="py-2.5 px-4 font-medium">Nivel</th>
                <th className="py-2.5 px-4 font-medium">Subsistema</th>
                <th className="py-2.5 px-4 font-medium text-right">Latencia</th>
                <th className="py-2.5 px-4 font-medium">RequestId</th>
                <th className="py-2.5 px-4 font-medium">Mensaje y Contexto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 px-4 text-center text-zinc-400">
                    Sin registros para este filtro en {sourceFilter === 'disk' ? 'disco' : 'memoria'}.
                  </td>
                </tr>
              ) : (
                logs.map((entry) => {
                  const slow = typeof entry.durationMs === 'number' && entry.durationMs >= 2000;
                  return (
                    <tr key={entry.id} className="hover:bg-white/[0.02] align-top">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                        {formatTimeShort(entry.ts)}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <StatusLabel
                          state={entry.level === 'error' ? 'error' : entry.level === 'warn' ? 'warn' : 'up'}
                          text={entry.level.toUpperCase()}
                        />
                      </td>
                      <td className="py-2.5 px-4 font-mono text-violet-300 whitespace-nowrap">
                        {entry.component}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                          slow ? 'text-amber-300 font-semibold' : 'text-zinc-300'
                        }`}
                      >
                        {typeof entry.durationMs === 'number' ? `${entry.durationMs} ms` : '—'}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-zinc-400 whitespace-nowrap">
                        {entry.requestId || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-zinc-200 max-w-[520px]">
                        <div className="break-words">{entry.message}</div>
                        {entry.context && Object.keys(entry.context).length > 0 && (
                          <div className="mt-1 font-mono text-[11px] text-zinc-400 break-all">
                            {JSON.stringify(entry.context)}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* /app/data Persistence & Generated Assets Manager */}
      <div className="border border-white/10 rounded-lg bg-[var(--bg-surface)] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-white flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-sky-400" />
              <span>Gestor de Persistencia en {dataDirPath}</span>
            </div>
            <div className="text-xs text-zinc-400 tabular-nums mt-0.5">
              {dataFiles.length} archivos listados · {formatBytesCompact(dataTotalBytes)} en directorios gestionados
              {storageDisk && storageDisk.totalGb > 0 ? ` · ${storageDisk.availableGb} GB libres en volumen` : ''}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void fetchDataFiles()}
            disabled={loadingFiles}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 hover:bg-white/5 text-xs font-medium text-zinc-200"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
            Refrescar archivos
          </button>
        </div>

        <form onSubmit={handleGenerateAsset} className="p-3 rounded-lg bg-[#090A0F] border border-white/[0.08] space-y-3">
          <div className="text-xs font-medium text-zinc-200 flex items-center gap-2">
            <ImagePlus className="w-3.5 h-3.5 text-violet-400" />
            <span>Generar carátula SVG persistente en /app/data/generated-images</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            <input
              type="text"
              value={assetTitle}
              onChange={(e) => setAssetTitle(e.target.value)}
              maxLength={60}
              placeholder="Título de la tarjeta..."
              className="px-3 py-1.5 text-xs rounded-lg bg-[var(--bg-surface)] border border-white/15 text-white focus:outline-none focus:border-violet-500"
            />
            <input
              type="text"
              value={assetSubtitle}
              onChange={(e) => setAssetSubtitle(e.target.value)}
              maxLength={80}
              placeholder="Subtítulo opcional"
              className="px-3 py-1.5 text-xs rounded-lg bg-[var(--bg-surface)] border border-white/15 text-white focus:outline-none focus:border-violet-500"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="submit"
                disabled={generatingAsset || !assetTitle.trim()}
                className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium whitespace-nowrap disabled:opacity-50"
              >
                {generatingAsset ? 'Guardando...' : 'Generar SVG'}
              </button>
            </div>
          </div>
        </form>

        {previewAsset?.previewUrl && (
          <div className="p-3 rounded-lg bg-[#090A0F] border border-violet-500/30 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono text-violet-200">{previewAsset.relativePath}</span>
              <button
                type="button"
                onClick={() => setPreviewAsset(null)}
                className="text-zinc-400 hover:text-white inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                Cerrar vista previa
              </button>
            </div>
            <img
              src={previewAsset.previewUrl}
              alt={previewAsset.name}
              className="max-h-56 w-auto rounded border border-white/10"
            />
          </div>
        )}

        <div className="overflow-x-auto max-h-[320px] overflow-y-auto border border-white/10 rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="text-zinc-400 border-b border-white/10 bg-[#090A0F]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Ruta relativa</th>
                <th className="py-2.5 px-4 font-medium">Carpeta</th>
                <th className="py-2.5 px-4 font-medium text-right">Tamaño</th>
                <th className="py-2.5 px-4 font-medium text-right">Modificado</th>
                <th className="py-2.5 px-4 font-medium text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {dataFiles.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 px-4 text-center text-zinc-400">
                    No hay archivos registrados bajo {dataDirPath}.
                  </td>
                </tr>
              ) : (
                dataFiles.map((file) => (
                  <tr key={file.relativePath} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 px-4 font-mono text-zinc-200">{file.relativePath}</td>
                    <td className="py-2.5 px-4 font-mono text-zinc-400">{file.folder}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-zinc-300">
                      {formatBytesCompact(file.sizeBytes)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-zinc-400">
                      {formatTimeShort(file.updatedAt)}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {file.isImage && file.previewUrl && (
                          <button
                            type="button"
                            onClick={() => setPreviewAsset(file)}
                            className="px-2 py-1 rounded border border-white/15 hover:bg-white/5 text-sky-300 text-[11px]"
                          >
                            Ver imagen
                          </button>
                        )}
                        {file.protected ? (
                          <span className="text-[11px] text-zinc-500">Protegido</span>
                        ) : pendingDeletePath === file.relativePath ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleDeleteFile(file.relativePath)}
                              className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px]"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeletePath(null)}
                              className="px-2 py-1 rounded border border-white/15 text-zinc-300 text-[11px]"
                            >
                              No
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingDeletePath(file.relativePath)}
                            className="px-2 py-1 rounded border border-rose-500/30 hover:bg-rose-500/15 text-rose-300 text-[11px]"
                          >
                            Borrar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
