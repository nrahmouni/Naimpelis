import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Film,
  FolderOpen,
  Link2,
  Loader2,
  Music,
  Play,
  Plus,
  Radio,
  Search,
  Sparkles,
  Trash2,
  Tv,
  Upload,
  Video,
} from 'lucide-react';
import type { CatalogMovie, TvEpisodeItem, TvSeriesDetails } from '../../types';
import {
  extractVodOrLiveStreamUrl,
  fetchSeriesSeasonEpisodes,
  inspectExternalMediaUrl,
  searchCatalogMoviesOrSeries,
} from './studioApi';
import {
  formatBytesCompact,
  formatTimecode,
  type MonitorLiveSource,
  type StudioAsset,
  type StudioBootstrapResponse,
  type StudioClipSourceKind,
} from './studioCoreBundle';

interface StudioSourceBrowserProps {
  workspace: StudioBootstrapResponse | null;
  mediaToken: string;
  onAddClipToTimeline: (opts: {
    sourceKind: StudioClipSourceKind;
    sourceId: string;
    partKey?: string;
    label: string;
    durationSec: number;
    previewVideoUrl: string;
    posterUrl?: string;
  }) => void;
  onAttachAudioTrack: (asset: StudioAsset) => void;
  onPreviewAsset: (opts: {
    label: string;
    videoUrl: string;
    posterUrl?: string;
    durationSec: number;
  }) => void;
  onLoadLiveMonitor: (source: MonitorLiveSource) => void;
  onStartLiveRecord: (source: MonitorLiveSource) => void;
  onCaptureLiveMoment: (source: MonitorLiveSource) => void;
  onSelectVodForRecap: (item: CatalogMovie, streamUrl?: string, runtimeMin?: number) => void;
  onSyncVodSeedFromMonitor?: (item: CatalogMovie, streamUrl?: string, runtimeMin?: number) => void;
  onImportVodClipToTimeline?: (opts: { item: CatalogMovie; episode?: TvEpisodeItem; streamUrl: string }) => Promise<void>;
  onSelectMatchForRecap: (opts: {
    matchKey: string;
    homeTeam: string;
    awayTeam: string;
    scoreLabel?: string;
    streamUrl?: string;
    candidateStreamUrls?: string[];
  }) => void;
  onUploadFile: (file: File) => Promise<void>;
  onDeleteStudioAsset: (assetId: string) => Promise<void>;
  buildStudioAssetUrl: (assetId: string, kind: 'video' | 'poster') => string;
  onNotifyError?: (msg: string) => void;
  busyActionLabel: string | null;
  studioToken?: string;
}

type BrowserTab = 'vod' | 'live' | 'library';

export const StudioSourceBrowser: React.FC<StudioSourceBrowserProps> = ({
  workspace,
  onAddClipToTimeline,
  onAttachAudioTrack,
  onPreviewAsset,
  onLoadLiveMonitor,
  onStartLiveRecord,
  onCaptureLiveMoment,
  onSelectVodForRecap,
  onSyncVodSeedFromMonitor,
  onImportVodClipToTimeline,
  onSelectMatchForRecap,
  onUploadFile,
  onDeleteStudioAsset,
  buildStudioAssetUrl,
  onNotifyError,
  busyActionLabel,
  studioToken = '',
}) => {
  const [tab, setTab] = useState<BrowserTab>('live');
  const [vodKind, setVodKind] = useState<'movie' | 'series'>('movie');
  const [vodQuery, setVodQuery] = useState('');
  const [vodItems, setVodItems] = useState<CatalogMovie[]>([]);
  const [vodLoading, setVodLoading] = useState(false);
  const [vodError, setVodError] = useState<string | null>(null);
  const [vodRetrySeq, setVodRetrySeq] = useState(0);
  const [expandedSeries, setExpandedSeries] = useState<TvSeriesDetails | null>(null);
  const [selectedSeason, setSelectedSeason] = useState(1);
  const [loadingEpisodeKey, setLoadingEpisodeKey] = useState<string | null>(null);

  const [liveFilter, setLiveFilter] = useState('');
  const [customStreamTitle, setCustomStreamTitle] = useState('');
  const [customStreamUrl, setCustomStreamUrl] = useState('');
  const [inspectBusy, setInspectBusy] = useState(false);
  const [inspectResult, setInspectResult] = useState<{
    host: string;
    contentType: string;
    acceptRanges: boolean;
    recommendedPipeline: string;
    segments: number;
  } | null>(null);
  const inspectAbortRef = useRef<AbortController | null>(null);
  const [libraryFilter, setLibraryFilter] = useState<'all' | 'studio' | 'football' | 'recaps'>('all');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      inspectAbortRef.current?.abort();
    };
  }, []);

  const handleInspectExternalUrl = async () => {
    const clean = customStreamUrl.trim();
    if (!clean) return;
    inspectAbortRef.current?.abort();
    const ctrl = new AbortController();
    inspectAbortRef.current = ctrl;
    setInspectBusy(true);
    setInspectResult(null);
    try {
      const res = await inspectExternalMediaUrl(studioToken, clean, ctrl.signal);
      if (!ctrl.signal.aborted) {
        setInspectResult({
          host: res.host,
          contentType: res.contentType,
          acceptRanges: res.acceptRanges,
          recommendedPipeline: res.recommendedPipeline,
          segments: res.segments,
        });
      }
    } catch (err) {
      if (!ctrl.signal.aborted) {
        onNotifyError?.((err as Error)?.message || 'URL bloqueada o no accesible.');
      }
    } finally {
      if (!ctrl.signal.aborted) setInspectBusy(false);
    }
  };

  useEffect(() => {
    if (tab !== 'vod') return;
    let active = true;
    const controller = new AbortController();
    setVodLoading(true);
    setVodError(null);
    const timer = window.setTimeout(() => {
      void searchCatalogMoviesOrSeries(vodKind, vodQuery, controller.signal)
        .then((items) => {
          if (active && !controller.signal.aborted) {
            setVodItems(items.slice(0, 24));
          }
        })
        .catch((err) => {
          if (!active || controller.signal.aborted) return;
          setVodItems([]);
          setVodError(
            err instanceof Error && err.name === 'AbortError'
              ? 'La búsqueda tardó demasiado. Pulsa Reintentar.'
              : (err as Error)?.message || 'No se pudo cargar el catálogo.'
          );
        })
        .finally(() => {
          if (active && !controller.signal.aborted) {
            setVodLoading(false);
          }
        });
    }, vodQuery ? 280 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [tab, vodKind, vodQuery, vodRetrySeq]);

  const handleInspectSeries = async (item: CatalogMovie, seasonNum = 1) => {
    if (!item.tmdbId) return;
    setLoadingEpisodeKey(`series-${item.tmdbId}`);
    try {
      const details = await fetchSeriesSeasonEpisodes(item.tmdbId, seasonNum);
      if (details) {
        setExpandedSeries(details);
        setSelectedSeason(details.activeSeason || seasonNum);
      }
    } finally {
      setLoadingEpisodeKey(null);
    }
  };

  const handleLoadMovieOrEpisodeMonitor = async (
    item: CatalogMovie,
    episode?: TvEpisodeItem,
    importDirectlyToTimeline = false
  ) => {
    const key = episode
      ? `${importDirectlyToTimeline ? 'imp-' : ''}ep-${episode.id}`
      : `${importDirectlyToTimeline ? 'imp-' : ''}mov-${item.id}`;
    setLoadingEpisodeKey(key);
    try {
      const extracted = await extractVodOrLiveStreamUrl({
        mediaType: episode ? 'tv' : 'movie',
        title: item.title,
        origTitle: item.originalTitle,
        year: item.year,
        tmdbId: item.tmdbId,
        season: episode?.seasonNumber,
        episode: episode?.episodeNumber,
        directUrl: episode ? undefined : item.directPlaybackUrl,
        movidyUrl: item.movidyUrl,
        gnulaUrl: item.gnulaUrl,
        vestUrl: item.vestUrl,
      });
      const label = episode
        ? `${item.title} · T${episode.seasonNumber}E${episode.episodeNumber}`
        : item.title;
      onSyncVodSeedFromMonitor?.(item, extracted.streamUrl, episode?.runtime);
      if (importDirectlyToTimeline && onImportVodClipToTimeline) {
        await onImportVodClipToTimeline({
          item,
          episode,
          streamUrl: extracted.streamUrl,
        });
        return;
      }
      onLoadLiveMonitor({
        title: label,
        subtitle: episode ? episode.title : item.year || 'Película',
        streamUrl: extracted.streamUrl,
        streamMode: extracted.mode,
        category: episode ? 'serie' : 'cine',
      });
    } catch (err) {
      onNotifyError?.(
        (err as Error)?.message ||
          `No hay señal directa disponible para "${item.title}". Puedes generar un Resumen IA desde el panel derecho.`
      );
      if (!importDirectlyToTimeline) {
        onSelectVodForRecap(item, undefined, episode?.runtime);
      }
    } finally {
      setLoadingEpisodeKey(null);
    }
  };

  const handleCustomStreamSubmit = (action: 'monitor' | 'record' | 'capture') => {
    const cleanUrl = customStreamUrl.trim();
    if (!cleanUrl) return;
    const source: MonitorLiveSource = {
      title: customStreamTitle.trim() || 'Señal Externa / Directo',
      subtitle: 'Fuente directa personalizada',
      streamUrl: cleanUrl,
      channelName: customStreamTitle.trim() || 'Directo Custom',
      category: 'custom',
    };
    if (action === 'monitor') onLoadLiveMonitor(source);
    else if (action === 'record') onStartLiveRecord(source);
    else onCaptureLiveMoment(source);
  };

  const qLive = liveFilter.trim().toLowerCase();
  const filteredMatches = (workspace?.liveMatches || []).filter(
    (m) =>
      !qLive ||
      m.title.toLowerCase().includes(qLive) ||
      String(m.competition || '').toLowerCase().includes(qLive)
  );
  const filteredChannels = (workspace?.liveChannels || []).filter(
    (c) =>
      !qLive ||
      c.name.toLowerCase().includes(qLive) ||
      String(c.category || '').toLowerCase().includes(qLive)
  );

  const studioAssets = workspace?.assets || [];
  const autoGoals = workspace?.autoGoals || [];
  const matchRecaps = workspace?.matchRecaps || [];
  const movieRecapParts = (workspace?.movieRecaps || []).flatMap((job) =>
    job.parts
      .filter((p) => p.status === 'ready' && p.videoUrl)
      .map((p) => ({
        jobId: job.id,
        jobTitle: job.title,
        poster: job.posterUrl || job.poster,
        part: p,
      }))
  );

  return (
    <aside className="bg-[#11131C] border border-white/[0.08] rounded-xl flex flex-col min-h-0 overflow-hidden">
      <div className="px-3 pt-2.5 pb-2 border-b border-white/[0.08] space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            Fuentes y Medios
          </h2>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={Boolean(busyActionLabel)}
            className="h-7 px-2.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[11px] font-medium text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Upload className="w-3.5 h-3.5 text-violet-300" />
            <span>Subir Clip</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*,audio/*,.mp4,.mov,.webm,.mkv,.mp3,.wav"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                void onUploadFile(f);
                setTab('library');
              }
              e.target.value = '';
            }}
          />
        </div>

        <div className="grid grid-cols-3 gap-1 bg-[#090A0F] p-1 rounded-lg border border-white/[0.06]">
          {(
            [
              { id: 'live', label: 'Directo', Icon: Radio },
              { id: 'vod', label: 'Cine/Series', Icon: Film },
              { id: 'library', label: 'Biblioteca', Icon: FolderOpen },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`h-8 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? 'bg-violet-600 text-white font-semibold'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 custom-scrollbar">
        {tab === 'live' && (
          <>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={liveFilter}
                onChange={(e) => setLiveFilter(e.target.value)}
                placeholder="Buscar partido, Movistar, DAZN, La 1..."
                className="w-full h-8 pl-8 pr-3 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white placeholder:text-zinc-500 outline-none focus:border-violet-500/60"
              />
            </div>

            {/* Custom URL / Arbitrary Source Recorder */}
            <div className="p-2.5 rounded-lg bg-[#090A0F] border border-white/[0.07] space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
                <Link2 className="w-3.5 h-3.5 text-violet-300" />
                <span>Fuente Externa (HLS / MP4 / Canal)</span>
              </div>
              <input
                type="text"
                value={customStreamTitle}
                onChange={(e) => setCustomStreamTitle(e.target.value)}
                placeholder="Nombre del proyecto o partido"
                className="w-full h-7 px-2.5 rounded bg-[#11131C] border border-white/[0.07] text-[11px] text-white placeholder:text-zinc-500 outline-none"
              />
              <input
                type="url"
                value={customStreamUrl}
                onChange={(e) => setCustomStreamUrl(e.target.value)}
                placeholder="https://.../stream.m3u8 o .mp4"
                className="w-full h-7 px-2.5 rounded bg-[#11131C] border border-white/[0.07] text-[11px] font-mono text-zinc-200 placeholder:text-zinc-500 outline-none"
              />
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={!customStreamUrl.trim()}
                  onClick={() => handleCustomStreamSubmit('monitor')}
                  className="h-7 rounded bg-white/[0.07] hover:bg-white/[0.13] disabled:opacity-40 text-[11px] font-medium text-zinc-100 cursor-pointer"
                >
                  Monitor
                </button>
                <button
                  type="button"
                  disabled={!customStreamUrl.trim()}
                  onClick={() => handleCustomStreamSubmit('record')}
                  className="h-7 rounded bg-red-600/25 hover:bg-red-600/40 border border-red-500/35 disabled:opacity-40 text-[11px] font-medium text-red-200 cursor-pointer"
                >
                  Grabar DVR
                </button>
                <button
                  type="button"
                  disabled={!customStreamUrl.trim()}
                  onClick={() => handleCustomStreamSubmit('capture')}
                  className="h-7 rounded bg-violet-600/25 hover:bg-violet-600/40 border border-violet-500/35 disabled:opacity-40 text-[11px] font-medium text-violet-200 cursor-pointer"
                >
                  Clip 28s
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!customStreamUrl.trim() || inspectBusy}
                  onClick={() => void handleInspectExternalUrl()}
                  className="flex-1 h-7 rounded bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/30 disabled:opacity-40 text-[11px] font-medium text-cyan-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {inspectBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Link2 className="w-3 h-3" />}
                  <span>Inspeccionar yt-dlp · MDM 5x</span>
                </button>
              </div>
              {inspectResult && (
                <div className="p-2 rounded bg-[#0A0C14] border border-cyan-500/25 text-[10px] font-mono text-zinc-300 space-y-0.5 tabular-nums">
                  <p className="text-cyan-300 truncate">{inspectResult.host} · {inspectResult.contentType}</p>
                  <p className="text-zinc-400">
                    Rangos 5x: {inspectResult.acceptRanges ? `${inspectResult.segments} hilos` : 'Directo'} · {inspectResult.recommendedPipeline}
                  </p>
                </div>
              )}
            </div>

            {/* Live Football Matches */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                <span>Fútbol ({filteredMatches.length})</span>
              </div>
              {filteredMatches.slice(0, 18).map((m) => {
                const primarySignal = m.channels?.[0];
                const primaryUrl = primarySignal?.sourceUrl || '';
                const scoreStr =
                  m.homeScore !== undefined && m.awayScore !== undefined
                    ? `${m.homeScore}-${m.awayScore}`
                    : '';
                const src: MonitorLiveSource = {
                  title: m.title,
                  subtitle: [m.competition, m.statusLabel, scoreStr].filter(Boolean).join(' · '),
                  streamUrl: primaryUrl,
                  resolverType: primarySignal?.resolverType || 'sports_channel',
                  tracks: m.channels,
                  channelName: primarySignal?.label || m.competition || m.title,
                  category: 'futbol',
                  homeTeam: m.homeTeam,
                  awayTeam: m.awayTeam,
                  scoreLabel: scoreStr,
                };
                return (
                  <div
                    key={m.id}
                    className="p-2.5 rounded-lg bg-[#090A0F] border border-white/[0.07] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{m.title}</p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {m.competition || 'Fútbol'}
                          {scoreStr ? ` · ${scoreStr}` : ''}
                          {m.statusLabel ? ` · ${m.statusLabel}` : ''}
                        </p>
                      </div>
                      {m.isLive && (
                        <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 text-[10px] font-mono font-bold shrink-0">
                          LIVE
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        disabled={!primaryUrl}
                        onClick={() => onLoadLiveMonitor(src)}
                        className="h-7 px-2 rounded bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-40 text-[11px] text-zinc-100 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        <span>Ver</span>
                      </button>
                      <button
                        type="button"
                        disabled={!primaryUrl}
                        onClick={() => onStartLiveRecord(src)}
                        className="h-7 px-2 rounded bg-red-600/20 hover:bg-red-600/35 border border-red-500/30 disabled:opacity-40 text-[11px] text-red-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Video className="w-3 h-3" />
                        <span>Grabar</span>
                      </button>
                      <button
                        type="button"
                        disabled={!primaryUrl}
                        onClick={() => onCaptureLiveMoment(src)}
                        className="h-7 px-2 rounded bg-violet-600/20 hover:bg-violet-600/35 border border-violet-500/30 disabled:opacity-40 text-[11px] text-violet-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Camera className="w-3 h-3" />
                        <span>Gol 28s</span>
                      </button>
                      {m.homeTeam && m.awayTeam && (
                        <button
                          type="button"
                          onClick={() =>
                            onSelectMatchForRecap({
                              matchKey: m.id,
                              homeTeam: m.homeTeam || '',
                              awayTeam: m.awayTeam || '',
                              scoreLabel: scoreStr,
                              streamUrl: primaryUrl || undefined,
                              candidateStreamUrls: (m.channels || [])
                                .map((c) => c.sourceUrl)
                                .filter(Boolean),
                            })
                          }
                          className="h-7 px-2 rounded bg-white/[0.05] hover:bg-white/[0.11] text-[11px] text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3 text-violet-300" />
                          <span>Resumen</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live TV Channels */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                <span>Canales TV ({filteredChannels.length})</span>
              </div>
              {filteredChannels.slice(0, 24).map((ch) => {
                const primarySignal = ch.channels?.[0];
                const primaryUrl = primarySignal?.sourceUrl || '';
                const src: MonitorLiveSource = {
                  title: ch.name,
                  subtitle: ch.category || 'TV en Directo',
                  streamUrl: primaryUrl,
                  resolverType: primarySignal?.resolverType || 'tdt_hls',
                  tracks: ch.channels,
                  channelName: ch.name,
                  category: 'tv',
                };
                return (
                  <div
                    key={ch.id}
                    className="p-2 rounded-lg bg-[#090A0F] border border-white/[0.07] flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Tv className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">{ch.name}</p>
                        <p className="text-[10px] text-zinc-500 truncate">{ch.category}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={!primaryUrl}
                        onClick={() => onLoadLiveMonitor(src)}
                        className="h-6 px-2 rounded bg-white/[0.07] hover:bg-white/[0.14] disabled:opacity-40 text-[10px] text-zinc-100 cursor-pointer"
                      >
                        Ver
                      </button>
                      <button
                        type="button"
                        disabled={!primaryUrl}
                        onClick={() => onStartLiveRecord(src)}
                        className="h-6 px-2 rounded bg-red-600/20 hover:bg-red-600/35 disabled:opacity-40 text-[10px] text-red-200 cursor-pointer"
                      >
                        REC
                      </button>
                      <button
                        type="button"
                        disabled={!primaryUrl}
                        onClick={() => onCaptureLiveMoment(src)}
                        className="h-6 px-2 rounded bg-violet-600/20 hover:bg-violet-600/35 disabled:opacity-40 text-[10px] text-violet-200 cursor-pointer"
                      >
                        28s
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {tab === 'vod' && (
          <>
            <div className="grid grid-cols-2 gap-1 bg-[#090A0F] p-1 rounded-lg border border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  setVodKind('movie');
                  setExpandedSeries(null);
                }}
                className={`h-7 rounded text-xs font-medium cursor-pointer ${
                  vodKind === 'movie' ? 'bg-white/[0.12] text-white' : 'text-zinc-400'
                }`}
              >
                Películas
              </button>
              <button
                type="button"
                onClick={() => setVodKind('series')}
                className={`h-7 rounded text-xs font-medium cursor-pointer ${
                  vodKind === 'series' ? 'bg-white/[0.12] text-white' : 'text-zinc-400'
                }`}
              >
                Series
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={vodQuery}
                onChange={(e) => setVodQuery(e.target.value)}
                placeholder={
                  vodKind === 'series' ? 'Buscar serie en catálogo...' : 'Buscar película en catálogo...'
                }
                className="w-full h-8 pl-8 pr-3 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white placeholder:text-zinc-500 outline-none focus:border-violet-500/60"
              />
            </div>

            {expandedSeries && (
              <div className="p-2.5 rounded-lg bg-[#090A0F] border border-violet-500/35 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-white truncate">
                    {expandedSeries.title}
                  </p>
                  <button
                    type="button"
                    onClick={() => setExpandedSeries(null)}
                    className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {(expandedSeries.seasons || []).slice(0, 12).map((s) => (
                    <button
                      key={s.seasonNumber}
                      type="button"
                      onClick={() => {
                        const parentItem = vodItems.find((v) => v.tmdbId === expandedSeries.tmdbId);
                        if (parentItem) void handleInspectSeries(parentItem, s.seasonNumber);
                      }}
                      className={`h-6 px-2 rounded text-[10px] font-mono cursor-pointer ${
                        selectedSeason === s.seasonNumber
                          ? 'bg-violet-600 text-white'
                          : 'bg-white/[0.06] text-zinc-300'
                      }`}
                    >
                      T{s.seasonNumber}
                    </button>
                  ))}
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1 custom-scrollbar">
                  {(expandedSeries.episodes || []).map((ep) => {
                    const parentItem: CatalogMovie = vodItems.find(
                      (v) => v.tmdbId === expandedSeries.tmdbId
                    ) || {
                      id: String(expandedSeries.tmdbId),
                      tmdbId: expandedSeries.tmdbId,
                      mediaType: 'tv',
                      title: expandedSeries.title,
                      originalTitle: expandedSeries.originalTitle,
                      year: expandedSeries.year,
                      rating: expandedSeries.rating,
                      overview: expandedSeries.overview,
                      poster: expandedSeries.poster,
                      backdrop: expandedSeries.backdrop,
                      languages: ['ES'],
                    };
                    return (
                      <div
                        key={ep.id}
                        className="px-2 py-1.5 rounded bg-[#11131C] border border-white/[0.06] flex items-center justify-between gap-2"
                      >
                        <span className="text-[11px] text-zinc-200 truncate">
                          <span className="font-mono text-zinc-400 mr-1.5">
                            E{String(ep.episodeNumber).padStart(2, '0')}
                          </span>
                          {ep.title}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={loadingEpisodeKey === `ep-${ep.id}`}
                            onClick={() => void handleLoadMovieOrEpisodeMonitor(parentItem, ep, false)}
                            className="h-6 px-2 rounded bg-violet-600/25 hover:bg-violet-600/40 text-[10px] text-violet-100 cursor-pointer"
                          >
                            {loadingEpisodeKey === `ep-${ep.id}` ? '...' : 'Monitor'}
                          </button>
                          {onImportVodClipToTimeline && (
                            <button
                              type="button"
                              disabled={loadingEpisodeKey === `imp-ep-${ep.id}` || Boolean(busyActionLabel)}
                              onClick={() => void handleLoadMovieOrEpisodeMonitor(parentItem, ep, true)}
                              className="h-6 px-2 rounded bg-emerald-600/30 hover:bg-emerald-600/50 text-[10px] font-semibold text-emerald-100 cursor-pointer"
                            >
                              {loadingEpisodeKey === `imp-ep-${ep.id}` ? '...' : '+V1'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {vodLoading ? (
              <div className="py-8 flex flex-col items-center justify-center gap-2 text-zinc-400">
                <Loader2 className="w-5 h-5 animate-spin text-violet-400" />
                <span className="text-[11px] text-zinc-500">
                  Buscando {vodKind === 'series' ? 'series' : 'películas'}...
                </span>
              </div>
            ) : vodError ? (
              <div className="py-6 px-3 rounded-lg bg-red-950/30 border border-red-500/30 text-center space-y-2">
                <p className="text-xs text-red-200">{vodError}</p>
                <button
                  type="button"
                  onClick={() => setVodRetrySeq((n) => n + 1)}
                  className="h-7 px-3 rounded bg-white/[0.1] hover:bg-white/[0.16] text-[11px] font-medium text-white cursor-pointer"
                >
                  Reintentar
                </button>
              </div>
            ) : vodItems.length === 0 ? (
              <div className="py-8 px-3 text-center space-y-1">
                <p className="text-xs font-medium text-zinc-300">
                  {vodQuery.trim()
                    ? `Sin resultados para "${vodQuery.trim()}"`
                    : 'No hay títulos disponibles ahora mismo.'}
                </p>
                <p className="text-[11px] text-zinc-500">
                  Prueba con otro título o abre la pestaña Edición / IA para crear un resumen por texto.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {vodItems.map((item) => {
                  const isBusy =
                    loadingEpisodeKey === `mov-${item.id}` ||
                    loadingEpisodeKey === `series-${item.tmdbId}`;
                  return (
                    <div
                      key={`${item.id}-${item.tmdbId || ''}`}
                      className="p-2 rounded-lg bg-[#090A0F] border border-white/[0.07] flex gap-2.5"
                    >
                      {item.poster ? (
                        <img
                          src={item.poster}
                          alt={item.title}
                          className="w-11 h-16 rounded object-cover shrink-0 bg-zinc-900"
                        />
                      ) : (
                        <div className="w-11 h-16 rounded bg-zinc-900 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1 flex flex-col justify-between">
                        <div>
                          <p className="text-xs font-semibold text-white truncate">{item.title}</p>
                          <p className="text-[10px] text-zinc-400 font-mono">
                            {item.year || 'VOD'} · ★ {item.rating || '—'}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1 pt-1">
                          <button
                            type="button"
                            onClick={() => onSelectVodForRecap(item)}
                            className="h-6 px-2 rounded bg-violet-600/25 hover:bg-violet-600/40 border border-violet-500/35 text-[10px] font-medium text-violet-100 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Resumen IA</span>
                          </button>
                          {vodKind === 'series' && item.tmdbId ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleInspectSeries(item, 1)}
                              className="h-6 px-2 rounded bg-white/[0.07] hover:bg-white/[0.14] text-[10px] text-zinc-100 cursor-pointer"
                            >
                              {isBusy ? '...' : 'Episodios'}
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleLoadMovieOrEpisodeMonitor(item, undefined, false)}
                                className="h-6 px-2 rounded bg-white/[0.07] hover:bg-white/[0.14] text-[10px] text-zinc-100 cursor-pointer"
                              >
                                {loadingEpisodeKey === `mov-${item.id}` ? '...' : 'Monitor'}
                              </button>
                              {onImportVodClipToTimeline && (
                                <button
                                  type="button"
                                  disabled={loadingEpisodeKey === `imp-mov-${item.id}` || Boolean(busyActionLabel)}
                                  onClick={() => void handleLoadMovieOrEpisodeMonitor(item, undefined, true)}
                                  className="h-6 px-2 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/35 text-[10px] font-medium text-emerald-100 cursor-pointer"
                                >
                                  {loadingEpisodeKey === `imp-mov-${item.id}` ? '...' : '+ Clip V1'}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === 'library' && (
          <>
            <div className="grid grid-cols-4 gap-1 bg-[#090A0F] p-1 rounded-lg border border-white/[0.06]">
              {(
                [
                  ['all', 'Todo'],
                  ['studio', 'Studio'],
                  ['football', 'Goles'],
                  ['recaps', 'Resúmenes'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLibraryFilter(id)}
                  className={`h-7 rounded text-[11px] font-medium cursor-pointer ${
                    libraryFilter === id ? 'bg-white/[0.12] text-white' : 'text-zinc-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {(libraryFilter === 'all' || libraryFilter === 'studio') && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                  Archivos Studio ({studioAssets.length})
                </p>
                {studioAssets.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-2">
                    Graba un directo, captura un gol o sube un vídeo/audio para empezar.
                  </p>
                ) : (
                  studioAssets.map((asset) => {
                    const isAudio = asset.kind === 'audio';
                    const videoUrl = buildStudioAssetUrl(asset.id, 'video');
                    const posterUrl = asset.hasPoster
                      ? buildStudioAssetUrl(asset.id, 'poster')
                      : undefined;
                    return (
                      <div
                        key={asset.id}
                        className="p-2 rounded-lg bg-[#090A0F] border border-white/[0.07] space-y-1.5"
                      >
                        <div className="flex gap-2">
                          {isAudio ? (
                            <div className="w-12 h-9 rounded bg-violet-950/50 border border-violet-500/30 flex items-center justify-center shrink-0">
                              <Music className="w-4 h-4 text-violet-300" />
                            </div>
                          ) : posterUrl ? (
                            <img
                              src={posterUrl}
                              alt={asset.title}
                              className="w-14 h-9 rounded object-cover shrink-0 bg-zinc-900"
                            />
                          ) : (
                            <div className="w-14 h-9 rounded bg-zinc-900 shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">{asset.title}</p>
                            <p className="text-[10px] font-mono tabular-nums text-zinc-400">
                              {formatTimecode(asset.durationSec, false)} · {asset.aspectRatio} ·{' '}
                              {formatBytesCompact(asset.sizeBytes)}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {isAudio ? (
                            <button
                              type="button"
                              onClick={() => onAttachAudioTrack(asset)}
                              className="h-6 px-2 rounded bg-violet-600/25 hover:bg-violet-600/40 text-[10px] text-violet-100 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Music className="w-3 h-3" />
                              <span>Usar como Audio A1</span>
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  onAddClipToTimeline({
                                    sourceKind: 'studio',
                                    sourceId: asset.id,
                                    label: asset.title,
                                    durationSec: asset.durationSec,
                                    previewVideoUrl: videoUrl,
                                    posterUrl,
                                  })
                                }
                                className="h-6 px-2 rounded bg-violet-600 hover:bg-violet-500 text-[10px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Timeline</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onPreviewAsset({
                                    label: asset.title,
                                    videoUrl,
                                    posterUrl,
                                    durationSec: asset.durationSec,
                                  })
                                }
                                className="h-6 px-2 rounded bg-white/[0.07] hover:bg-white/[0.14] text-[10px] text-zinc-100 cursor-pointer"
                              >
                                Ver
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => void onDeleteStudioAsset(asset.id)}
                            aria-label="Eliminar archivo"
                            className="h-6 px-2 rounded bg-white/[0.05] hover:bg-red-600/30 text-zinc-400 hover:text-red-200 ml-auto cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {(libraryFilter === 'all' || libraryFilter === 'football') && autoGoals.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                  Goles DVR Automáticos ({autoGoals.length})
                </p>
                {autoGoals.slice(0, 15).map((g) => (
                  <div
                    key={g.id}
                    className="p-2 rounded-lg bg-[#090A0F] border border-white/[0.07] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white truncate">{g.title}</p>
                      <p className="text-[10px] font-mono tabular-nums text-zinc-400">
                        {formatTimecode(g.durationSec, false)} · {g.scoreLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onAddClipToTimeline({
                          sourceKind: 'auto_goal',
                          sourceId: g.id,
                          label: g.title,
                          durationSec: g.durationSec,
                          previewVideoUrl: g.videoUrl,
                          posterUrl: g.posterUrl,
                        })
                      }
                      className="h-6 px-2 rounded bg-violet-600 hover:bg-violet-500 text-[10px] font-semibold text-white shrink-0 cursor-pointer"
                    >
                      + V1
                    </button>
                  </div>
                ))}
              </div>
            )}

            {(libraryFilter === 'all' || libraryFilter === 'recaps') &&
              (matchRecaps.length > 0 || movieRecapParts.length > 0) && (
                <div className="space-y-1.5 pt-1">
                  <p className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                    Resúmenes Generados
                  </p>
                  {matchRecaps.slice(0, 10).map((mr) => (
                    <div
                      key={mr.id}
                      className="p-2 rounded-lg bg-[#090A0F] border border-white/[0.07] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">{mr.title}</p>
                        <p className="text-[10px] font-mono tabular-nums text-zinc-400">
                          {formatTimecode(mr.durationSec, false)} · {mr.scoreLabel}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onAddClipToTimeline({
                            sourceKind: 'match_recap',
                            sourceId: mr.id,
                            label: mr.title,
                            durationSec: mr.durationSec,
                            previewVideoUrl: mr.videoUrl,
                            posterUrl: mr.posterUrl,
                          })
                        }
                        className="h-6 px-2 rounded bg-violet-600 hover:bg-violet-500 text-[10px] font-semibold text-white shrink-0 cursor-pointer"
                      >
                        + V1
                      </button>
                    </div>
                  ))}
                  {movieRecapParts.slice(0, 12).map(({ jobId, jobTitle, poster, part }) => (
                    <div
                      key={`${jobId}-${part.partKey}`}
                      className="p-2 rounded-lg bg-[#090A0F] border border-white/[0.07] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">
                          {jobTitle} · {part.actTitle}
                        </p>
                        <p className="text-[10px] font-mono tabular-nums text-zinc-400">
                          {formatTimecode(part.actualDurationSec || part.targetDurationSec, false)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onAddClipToTimeline({
                            sourceKind: 'movie_recap',
                            sourceId: jobId,
                            partKey: part.partKey,
                            label: `${jobTitle} (${part.actTitle})`,
                            durationSec: part.actualDurationSec || part.targetDurationSec || 60,
                            previewVideoUrl: part.videoUrl || '',
                            posterUrl: poster,
                          })
                        }
                        className="h-6 px-2 rounded bg-violet-600 hover:bg-violet-500 text-[10px] font-semibold text-white shrink-0 cursor-pointer"
                      >
                        + V1
                      </button>
                    </div>
                  ))}
                </div>
              )}
          </>
        )}
      </div>
    </aside>
  );
};
