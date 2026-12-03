import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clapperboard,
  CloudUpload,
  ExternalLink,
  Film,
  FolderOpen,
  HardDrive,
  Loader2,
  LogOut,
  Play,
  RefreshCw,
  Share2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Trophy,
  Tv,
  X,
} from 'lucide-react';
import type { AppLanguage } from '../../types';
import type {
  DriveLibraryItem,
  RiffanDriveFolderKind,
} from '../../services/googleDriveService';
import { useDriveStore } from '../../store/useDriveStore';
import { GoogleSignInButton } from './GoogleSignInButton';
import { castMediaUrlToPairedTv } from '../../utils/tvCastHelper';
import { triggerHaptic } from '../../utils/haptics';

interface DriveLibraryWorldViewProps {
  lang: AppLanguage;
  externalSearchQuery?: string;
  roomId?: string;
  hasConnectedSmartTv?: boolean;
  onPlayVideo: (
    rawUrl: string,
    meta?: { title?: string; subtitle?: string; poster?: string }
  ) => void;
}

type DriveTabFilter = 'all' | RiffanDriveFolderKind;

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${mb.toFixed(1)} MB`;
}

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('es-ES', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export const DriveLibraryWorldView: React.FC<DriveLibraryWorldViewProps> = ({
  externalSearchQuery = '',
  roomId,
  hasConnectedSmartTv = false,
  onPlayVideo,
}) => {
  const isConnected = useDriveStore((s) => s.isConnected);
  const needsAuth = useDriveStore((s) => s.needsAuth);
  const isConnecting = useDriveStore((s) => s.isConnecting);
  const userEmail = useDriveStore((s) => s.userEmail);
  const userName = useDriveStore((s) => s.userName);
  const userPhoto = useDriveStore((s) => s.userPhoto);
  const authError = useDriveStore((s) => s.authError);
  const autoSaveToDrive = useDriveStore((s) => s.autoSaveToDrive);
  const loadingLibrary = useDriveStore((s) => s.loadingLibrary);
  const libraryItems = useDriveStore((s) => s.libraryItems);
  const uploads = useDriveStore((s) => s.uploads);
  const matchRecaps = useDriveStore((s) => s.matchRecaps);
  const movieRecapJobs = useDriveStore((s) => s.movieRecapJobs);
  const serverSyncStatus = useDriveStore((s) => s.serverSyncStatus);
  const syncingOutbox = useDriveStore((s) => s.syncingOutbox);

  const connectDrive = useDriveStore((s) => s.connectDrive);
  const disconnectDrive = useDriveStore((s) => s.disconnectDrive);
  const setAutoSaveToDrive = useDriveStore((s) => s.setAutoSaveToDrive);
  const refreshDriveLibrary = useDriveStore((s) => s.refreshDriveLibrary);
  const refreshServerSyncStatus = useDriveStore((s) => s.refreshServerSyncStatus);
  const flushServerOutbox = useDriveStore((s) => s.flushServerOutbox);
  const deleteDriveLibraryItem = useDriveStore((s) => s.deleteDriveLibraryItem);
  const mintPlaybackUrl = useDriveStore((s) => s.mintPlaybackUrl);
  const shareDriveItemAnyone = useDriveStore((s) => s.shareDriveItemAnyone);
  const openMovieRecapModal = useDriveStore((s) => s.openMovieRecapModal);
  const refreshMatchRecaps = useDriveStore((s) => s.refreshMatchRecaps);
  const refreshMovieRecapJobs = useDriveStore((s) => s.refreshMovieRecapJobs);
  const uploadUrlToDrive = useDriveStore((s) => s.uploadUrlToDrive);

  const [activeTab, setActiveTab] = useState<DriveTabFilter>('all');
  const [inlinePreviewUrl, setInlinePreviewUrl] = useState<string | null>(null);
  const [inlinePreviewTitle, setInlinePreviewTitle] = useState('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((curr) => (curr === msg ? null : curr)), 4000);
  };

  useEffect(() => {
    void refreshMatchRecaps();
    void refreshMovieRecapJobs();
    void refreshServerSyncStatus();
    if (isConnected) {
      void refreshDriveLibrary();
    }
  }, [isConnected, refreshDriveLibrary, refreshMatchRecaps, refreshMovieRecapJobs, refreshServerSyncStatus]);

  const filteredItems = useMemo(() => {
    const q = externalSearchQuery.trim().toLowerCase();
    return libraryItems.filter((item) => {
      if (activeTab !== 'all' && item.folderKind !== activeTab) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.parentFolderName || '').toLowerCase().includes(q)
      );
    });
  }, [libraryItems, activeTab, externalSearchQuery]);

  const handlePlayDriveItem = async (item: DriveLibraryItem, target: 'inline' | 'app' | 'tv') => {
    triggerHaptic('medium');
    setActionBusyId(item.id);
    const mediaUrl = await mintPlaybackUrl(item.id, item.name, item.mimeType);
    setActionBusyId(null);

    if (!mediaUrl) {
      showToast('Reconecta Google Drive para reproducir este vídeo privado.');
      return;
    }

    if (target === 'tv') {
      if (roomId && hasConnectedSmartTv) {
        const sent = await castMediaUrlToPairedTv({
          roomId,
          url: mediaUrl,
          title: item.name,
        });
        if (sent) {
          showToast(`📺 Reproduciendo en tu Smart TV: ${item.name}`);
          return;
        }
      }
      onPlayVideo(mediaUrl, {
        title: item.name,
        subtitle: `Mi Drive · ${item.parentFolderName || 'RiffanTV'}`,
      });
      return;
    }

    if (target === 'app') {
      onPlayVideo(mediaUrl, {
        title: item.name,
        subtitle: `Mi Drive · ${item.parentFolderName || 'RiffanTV'}`,
      });
      return;
    }

    setInlinePreviewUrl(mediaUrl);
    setInlinePreviewTitle(item.name);
  };

  const handleUploadMatchRecapToDrive = async (
    recapId: string,
    title: string,
    videoUrl: string
  ) => {
    if (!isConnected) {
      await connectDrive();
      if (!useDriveStore.getState().isConnected) return;
    }
    setActionBusyId(recapId);
    const cleanName = `${title.replace(/[^\w\s-]/g, '').trim() || recapId}.mp4`;
    const uploaded = await uploadUrlToDrive({
      videoUrl,
      title,
      fileName: cleanName,
      folderKind: 'match_recaps',
      riffanRefId: recapId,
    });
    setActionBusyId(null);
    if (uploaded) {
      showToast(`✓ Guardado en Mi Drive (Resúmenes de Partidos): ${cleanName}`);
    }
  };

  const folderLabel = (kind: RiffanDriveFolderKind) => {
    if (kind === 'goals') return 'Gol';
    if (kind === 'match_recaps') return 'Resumen Partido';
    return 'Resumen Película';
  };

  const handleShareDriveLink = async (item: DriveLibraryItem) => {
    triggerHaptic('medium');
    setActionBusyId(item.id);
    const link = await shareDriveItemAnyone(item.id);
    setActionBusyId(null);
    if (link) {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(link);
      }
      showToast(`Enlace público de Drive copiado: ${link}`);
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-3 sm:px-5 py-4 space-y-5">
      <section className="rounded-3xl bg-[#000000] border border-white/12 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          {isConnected && userPhoto ? (
            <img
              src={userPhoto}
              alt={userName || 'Google'}
              className="w-12 h-12 rounded-2xl border border-emerald-400/50 object-cover shrink-0"
            />
          ) : (
            <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#4285F4]/25 via-[#34A853]/20 to-[#9146FF]/25 border border-white/15 flex items-center justify-center shrink-0">
              <HardDrive className="w-6 h-6 text-[#38BDF8]" />
            </span>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-white">
                Mi Google Drive · RiffanTV
              </h2>
              {isConnected ? (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-bold text-emerald-300">
                  Conectado
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-[10px] font-bold text-amber-300">
                  Sin vincular
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400 mt-0.5 truncate">
              {isConnected && userEmail
                ? `${userName ? `${userName} · ` : ''}${userEmail} · Carpetas: RiffanTV / Goles · Resúmenes de Partidos · Resúmenes de Películas`
                : 'Guarda tus goles, resúmenes de partidos y resúmenes de películas de 10 min directo en tu Google Drive.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!isConnected || needsAuth ? (
            <GoogleSignInButton
              onClick={() => void connectDrive()}
              disabled={isConnecting}
              label={isConnecting ? 'Conectando...' : 'Conectar Google Drive'}
            />
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setAutoSaveToDrive(!autoSaveToDrive);
                }}
                aria-pressed={autoSaveToDrive}
                className={`h-10 px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                  autoSaveToDrive
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-white/[0.06] border-white/10 text-zinc-300'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    autoSaveToDrive ? 'bg-emerald-400' : 'bg-zinc-500'
                  }`}
                />
                <span>Auto-guardar en Drive: {autoSaveToDrive ? 'SÍ' : 'NO'}</span>
              </button>

              <button
                type="button"
                onClick={() => void refreshDriveLibrary()}
                disabled={loadingLibrary}
                className="h-10 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingLibrary ? 'animate-spin' : ''}`} />
                <span>Actualizar</span>
              </button>

              <button
                type="button"
                onClick={() => void disconnectDrive()}
                className="h-10 px-3 rounded-xl bg-white/[0.05] hover:bg-rose-500/20 border border-white/10 hover:border-rose-400/40 text-xs font-semibold text-zinc-300 hover:text-rose-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Desconectar</span>
              </button>
            </>
          )}
        </div>
      </section>

      {serverSyncStatus && (
        <section className="rounded-2xl bg-[#0B0E18] border border-white/12 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold text-white">
                Sync Servidor en Segundo Plano
              </span>
              {serverSyncStatus.mode === 'permanent_refresh_token' ? (
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-bold text-emerald-300">
                  24/7 Permanente (App cerrada)
                </span>
              ) : serverSyncStatus.mode === 'live_session' ? (
                <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-[10px] font-bold text-sky-300">
                  Servidor Sincronizado
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[10px] font-bold text-amber-300">
                  Cola Offline Activa
                </span>
              )}
              {serverSyncStatus.pendingOutboxCount > 0 && (
                <span className="text-[11px] font-mono text-amber-200">
                  {serverSyncStatus.pendingOutboxCount} pendiente(s)
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-400 truncate">
              {serverSyncStatus.mode === 'permanent_refresh_token'
                ? `Subida automática continua en servidor (${serverSyncStatus.uploadedCount} subidos) aunque no abras la app.`
                : serverSyncStatus.mode === 'live_session'
                  ? `El servidor está subiendo goles y resúmenes en segundo plano (${serverSyncStatus.uploadedCount} subidos).`
                  : `Los vídeos nuevos se guardan en la cola del servidor (${serverSyncStatus.pendingOutboxCount} en espera) y subirán en cuanto conectes Drive o configures GOOGLE_DRIVE_REFRESH_TOKEN.`}
            </p>
            {(serverSyncStatus.permanentError || serverSyncStatus.lastError) && (
              <p className="text-[11px] text-rose-300 truncate">
                {serverSyncStatus.permanentError || serverSyncStatus.lastError}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {serverSyncStatus.pendingOutboxCount > 0 && (
              <button
                type="button"
                disabled={syncingOutbox}
                onClick={async () => {
                  if (!isConnected && !serverSyncStatus.permanentConfigured && !serverSyncStatus.liveSessionActive) {
                    const ok = await connectDrive();
                    if (!ok) return;
                  }
                  const res = await flushServerOutbox();
                  if (res) {
                    showToast(
                      res.flushed > 0
                        ? `✓ ${res.flushed} vídeo(s) sincronizados a Mi Drive (${res.pendingCount} restantes).`
                        : `Cola verificada (${res.pendingCount} pendientes).`
                    );
                  }
                }}
                className="h-8 px-3 rounded-lg bg-sky-600/35 hover:bg-sky-600/55 border border-sky-400/40 text-[11px] font-bold text-sky-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {syncingOutbox ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CloudUpload className="w-3.5 h-3.5" />
                )}
                <span>Sincronizar cola ahora</span>
              </button>
            )}
          </div>
        </section>
      )}

      {authError && (
        <div className="px-4 py-3 rounded-2xl bg-rose-950/45 border border-rose-500/40 flex items-center gap-2.5 text-xs text-rose-200">
          <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{authError}</span>
        </div>
      )}

      {toastMsg && (
        <div className="px-4 py-2.5 rounded-2xl bg-emerald-950/50 border border-emerald-400/40 text-xs font-semibold text-emerald-200">
          {toastMsg}
        </div>
      )}

      <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('medium');
            openMovieRecapModal(null);
          }}
          className="rounded-2xl bg-gradient-to-br from-[#9146FF]/20 via-[#0D101B] to-[#38BDF8]/15 hover:from-[#9146FF]/30 border border-[#9146FF]/45 p-4 text-left flex items-center justify-between gap-3 cursor-pointer transition-all"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-11 h-11 rounded-xl bg-[#9146FF]/25 border border-[#A78BFA]/45 text-[#E9D5FF] flex items-center justify-center shrink-0">
              <Clapperboard className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-white truncate">
                Crear Resumen de Película (10 min · por partes)
              </h3>
              <p className="text-xs text-zinc-300 truncate">
                Elige la película que quieras, genérala en 4 o 5 capítulos y súbela a Mi Drive
              </p>
            </div>
          </div>
          <Sparkles className="w-5 h-5 text-[#C4B5FD] shrink-0" />
        </button>

        <div className="rounded-2xl bg-white/[0.04] border border-white/[0.1] p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-11 h-11 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-white truncate">
                Resúmenes de Partidos & Goles 24/7
              </h3>
              <p className="text-xs text-zinc-400 truncate">
                {matchRecaps.length} resumen(es) generado(s) ·{' '}
                {movieRecapJobs.filter((j) => j.status === 'completed').length} película(s) resumida(s)
              </p>
            </div>
          </div>
        </div>
      </section>

      {uploads.some((u) => u.status === 'uploading' || u.status === 'error') && (
        <section className="rounded-2xl bg-[#0D0F16] border border-white/12 p-4 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            Subidas activas a Google Drive
          </h3>
          {uploads
            .filter((u) => u.status === 'uploading' || u.status === 'error')
            .map((u) => (
              <div
                key={u.id}
                className="rounded-xl bg-black/50 border border-white/[0.08] p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-white truncate">{u.title}</span>
                  <span className="font-mono text-[11px] text-zinc-300 shrink-0">
                    {u.status === 'error' ? 'Error' : `${u.progressPct}%`}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      u.status === 'error' ? 'bg-rose-500' : 'bg-emerald-400'
                    }`}
                    style={{ width: `${Math.max(4, u.progressPct)}%` }}
                  />
                </div>
                {u.error && <p className="text-[11px] text-rose-300">{u.error}</p>}
              </div>
            ))}
        </section>
      )}

      {inlinePreviewUrl && (
        <section className="rounded-2xl bg-black border border-white/15 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs sm:text-sm font-bold text-white truncate">
              Reproduciendo desde Mi Drive: {inlinePreviewTitle}
            </span>
            <button
              type="button"
              onClick={() => setInlinePreviewUrl(null)}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <video
            src={inlinePreviewUrl}
            controls
            autoPlay
            playsInline
            className="w-full max-h-[380px] rounded-xl bg-black object-contain"
          />
        </section>
      )}

      {isConnected && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `Todos (${libraryItems.length})` },
                  {
                    id: 'goals',
                    label: `Goles (${libraryItems.filter((i) => i.folderKind === 'goals').length})`,
                  },
                  {
                    id: 'match_recaps',
                    label: `Partidos (${libraryItems.filter((i) => i.folderKind === 'match_recaps').length})`,
                  },
                  {
                    id: 'movie_recaps',
                    label: `Películas (${libraryItems.filter((i) => i.folderKind === 'movie_recaps').length})`,
                  },
                ] as Array<{ id: DriveTabFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`h-9 px-3 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                    activeTab === tab.id
                      ? 'bg-[#9146FF] border-[#A78BFA] text-white'
                      : 'bg-white/[0.05] border-white/[0.08] text-zinc-300 hover:bg-white/[0.1]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loadingLibrary && libraryItems.length === 0 ? (
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-8 flex items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin text-[#A78BFA]" />
              <span>Leyendo carpeta RiffanTV de tu Google Drive...</span>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-8 text-center space-y-2">
              <FolderOpen className="w-8 h-8 text-zinc-500 mx-auto" />
              <p className="text-sm font-bold text-zinc-200">
                Aún no hay vídeos en esta sección de tu Google Drive
              </p>
              <p className="text-xs text-zinc-400 max-w-md mx-auto">
                Cuando marques un gol, compiles un resumen de partido o crees un resumen de película de 10 minutos, podrás guardarlo aquí en un clic.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredItems.map((item) => {
                const busy = actionBusyId === item.id;
                return (
                  <article
                    key={item.id}
                    className="rounded-2xl bg-[#000000] border border-white/[0.12] p-3.5 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            item.folderKind === 'goals'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : item.folderKind === 'match_recaps'
                                ? 'bg-sky-500/20 text-sky-300'
                                : 'bg-[#9146FF]/20 text-[#C4B5FD]'
                          }`}
                        >
                          {folderLabel(item.folderKind)}
                        </span>
                        <span className="text-[10px] font-mono text-zinc-400">
                          {formatBytes(item.sizeBytes)}
                        </span>
                      </div>

                      <h4 className="text-xs sm:text-sm font-bold text-white line-clamp-2 leading-snug">
                        {item.name}
                      </h4>

                      <p className="text-[11px] text-zinc-400 truncate">
                        {item.parentFolderName ? `${item.parentFolderName} · ` : ''}
                        {formatShortDate(item.createdTime)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handlePlayDriveItem(item, 'inline')}
                        className="h-8 px-2.5 rounded-lg bg-white text-black hover:bg-zinc-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {busy ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Play className="w-3 h-3 fill-current" />
                        )}
                        <span>Ver</span>
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handlePlayDriveItem(item, 'tv')}
                        className="h-8 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Tv className="w-3 h-3 text-sky-400" />
                        <span>Enviar a TV</span>
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleShareDriveLink(item)}
                        aria-label={`Compartir enlace Drive de ${item.name}`}
                        title="Compartir enlace Drive"
                        className="h-8 w-8 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-zinc-200 flex items-center justify-center cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>

                      {item.webViewLink && (
                        <a
                          href={item.webViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-8 w-8 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-zinc-200 flex items-center justify-center"
                          title="Abrir en Google Drive"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => void deleteDriveLibraryItem(item)}
                        aria-label={`Eliminar ${item.name} de Google Drive`}
                        className="h-8 w-8 rounded-lg bg-white/[0.06] hover:bg-rose-500/25 text-zinc-400 hover:text-rose-200 flex items-center justify-center cursor-pointer ml-auto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {matchRecaps.length > 0 && (
        <section className="space-y-2.5 pt-2 border-t border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Film className="w-4 h-4 text-sky-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
              Resúmenes de Partidos recientes en servidor ({matchRecaps.length})
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {matchRecaps.map((recap) => {
              const busy = actionBusyId === recap.id;
              const isAlreadyInDrive = libraryItems.some(
                (i) => i.folderKind === 'match_recaps' && i.name.includes(recap.homeTeam)
              );
              return (
                <div
                  key={recap.id}
                  className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-3 flex flex-col justify-between gap-2.5"
                >
                  <div>
                    <p className="text-xs font-bold text-white truncate">
                      {recap.homeTeam} vs {recap.awayTeam} ({recap.scoreLabel})
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      {recap.durationSec}s · {recap.clipsCount > 0 ? `${recap.clipsCount} goles` : 'Resumen jugada/DVR'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setInlinePreviewUrl(recap.videoUrl);
                        setInlinePreviewTitle(`${recap.homeTeam} vs ${recap.awayTeam} · Resumen`);
                      }}
                      className="h-8 px-2.5 rounded-lg bg-white text-black hover:bg-zinc-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Ver</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleUploadMatchRecapToDrive(
                          recap.id,
                          `Resumen ${recap.homeTeam} vs ${recap.awayTeam} ${recap.scoreLabel}`,
                          recap.videoUrl
                        )
                      }
                      className="h-8 px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ml-auto"
                    >
                      {busy ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : isAlreadyInDrive ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <CloudUpload className="w-3 h-3" />
                      )}
                      <span>{isAlreadyInDrive ? 'Subir otra vez' : 'Guardar en Drive'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
