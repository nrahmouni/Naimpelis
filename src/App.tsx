import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clapperboard, Film, Search, Trophy, Tv, X } from 'lucide-react';
import type {
  EpgChannelProgram,
  EpisodeItem,
  LiveChannel,
  LiveMatchEvent,
  MediaItem,
} from './core';
import {
  fetchFootballBoard,
  fetchLiveTvCatalog,
  fetchVodCatalog,
} from './cold-path';
import {
  channelStabilityProber,
  hotMemoryStore,
  liveTickerChannel,
} from './hot-path';
import { driftReconciler } from './reconciler';
import {
  CatalogVodView,
  LiveFootballView,
  LiveTvView,
  SeriesDetailSheet,
  useDpadNavigation,
  VideoPlayerStage,
  type PlayerLaunchTarget,
} from './ui';

type ActiveSection = 'tv' | 'futbol' | 'peliculas' | 'series';

interface VodTabState {
  readonly items: readonly MediaItem[];
  readonly page: number;
  readonly hasMore: boolean;
  readonly loading: boolean;
  readonly loadingMore: boolean;
  readonly error: string | null;
}

const INITIAL_VOD_STATE: VodTabState = {
  items: [],
  page: 1,
  hasMore: false,
  loading: false,
  loadingMore: false,
  error: null,
};

function buildLiveChannelMediaItem(ch: LiveChannel): MediaItem {
  return {
    id: ch.id,
    kind: 'live_channel',
    title: ch.name,
    subtitle: `${ch.network} · ${ch.quality}`,
    poster: ch.logoUrl,
    quality: ch.quality,
    languages: ['ES'],
    sources: ch.sources,
  };
}

export default function App() {
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [section, setSection] = useState<ActiveSection>('tv');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  // Live TV state
  const [channels, setChannels] = useState<readonly LiveChannel[]>([]);
  const [epgByChannelId, setEpgByChannelId] = useState<
    Readonly<Record<string, EpgChannelProgram>>
  >({});
  const [tvLoading, setTvLoading] = useState(true);
  const [tvError, setTvError] = useState<string | null>(null);

  // Football state
  const [footballLoading, setFootballLoading] = useState(false);
  const [footballError, setFootballError] = useState<string | null>(null);
  const footballLoadedRef = useRef(false);

  // VOD Movies & Series state
  const [moviesState, setMoviesState] = useState<VodTabState>(INITIAL_VOD_STATE);
  const [seriesState, setSeriesState] = useState<VodTabState>(INITIAL_VOD_STATE);
  const [selectedSeries, setSelectedSeries] = useState<MediaItem | null>(null);

  // Active full-screen player state
  const [playerTarget, setPlayerTarget] = useState<PlayerLaunchTarget | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Boot reconciler + live SSE ticker
  useEffect(() => {
    void driftReconciler.hydrateOnBoot();
    driftReconciler.start();
    liveTickerChannel.connect();
    return () => {
      driftReconciler.stop();
      liveTickerChannel.disconnect();
    };
  }, []);

  const loadLiveTv = useCallback(async (signal?: AbortSignal) => {
    setTvLoading(true);
    setTvError(null);
    try {
      const result = await fetchLiveTvCatalog({ signal });
      if (signal?.aborted) return;
      setChannels(result.channels);
      setEpgByChannelId(result.epgByChannelId);
      setTvLoading(false);

      // Schedule staggered background probe on first 36 channels (<= 5 concurrent)
      channelStabilityProber.scheduleBackgroundBatch(
        result.channels.slice(0, 36).map((ch) => ({
          itemId: ch.id,
          sources: ch.sources,
        })),
        { maxConcurrent: 5, timeoutMs: 2200 }
      );
    } catch (err: unknown) {
      if (signal?.aborted) return;
      setTvLoading(false);
      setTvError(
        err instanceof Error ? err.message : 'No se pudo cargar la parrilla de televisión.'
      );
    }
  }, []);

  const loadFootball = useCallback(async (signal?: AbortSignal) => {
    setFootballLoading(true);
    setFootballError(null);
    try {
      const matches = await fetchFootballBoard({ signal });
      if (signal?.aborted) return;
      liveTickerChannel.ingestMatches(matches);
      footballLoadedRef.current = true;
      setFootballLoading(false);
    } catch (err: unknown) {
      if (signal?.aborted) return;
      setFootballLoading(false);
      setFootballError(
        err instanceof Error ? err.message : 'No se pudo cargar el marcador de fútbol.'
      );
    }
  }, []);

  const loadVodPage = useCallback(
    async (
      kind: 'movie' | 'tv',
      page: number,
      query: string,
      append: boolean,
      signal?: AbortSignal
    ) => {
      const setter = kind === 'movie' ? setMoviesState : setSeriesState;
      setter((prev) => ({
        ...prev,
        loading: !append,
        loadingMore: append,
        error: null,
      }));
      try {
        const res = await fetchVodCatalog({ kind, page, query, signal });
        if (signal?.aborted) return;
        setter((prev) => ({
          items: append ? [...prev.items, ...res.items] : res.items,
          page,
          hasMore: res.hasMore,
          loading: false,
          loadingMore: false,
          error: null,
        }));
      } catch (err: unknown) {
        if (signal?.aborted) return;
        setter((prev) => ({
          ...prev,
          loading: false,
          loadingMore: false,
          error:
            err instanceof Error
              ? err.message
              : `No se pudo cargar el catálogo de ${kind === 'movie' ? 'películas' : 'series'}.`,
        }));
      }
    },
    []
  );

  // Initial Live TV fetch
  useEffect(() => {
    const ctrl = new AbortController();
    void loadLiveTv(ctrl.signal);
    return () => ctrl.abort();
  }, [loadLiveTv]);

  // Load section data lazily on switch or search change
  useEffect(() => {
    const ctrl = new AbortController();
    if (section === 'futbol' && !footballLoadedRef.current) {
      void loadFootball(ctrl.signal);
    } else if (section === 'peliculas') {
      void loadVodPage('movie', 1, debouncedQuery, false, ctrl.signal);
    } else if (section === 'series') {
      void loadVodPage('tv', 1, debouncedQuery, false, ctrl.signal);
    }
    return () => ctrl.abort();
  }, [debouncedQuery, loadFootball, loadVodPage, section]);

  const handleSelectChannel = useCallback((ch: LiveChannel) => {
    setPlayerTarget({
      item: buildLiveChannelMediaItem(ch),
      channel: ch,
    });
  }, []);

  const handleSelectMatch = useCallback(
    (match: LiveMatchEvent, fallbackChannel?: LiveChannel) => {
      const sources = match.sources.length > 0 ? match.sources : fallbackChannel?.sources ?? [];
      if (sources.length === 0) return;
      setPlayerTarget({
        item: {
          id: match.eventId,
          kind: 'live_match',
          title: `${match.homeTeam} vs ${match.awayTeam}`,
          subtitle: match.leagueName,
          poster: match.homeLogo,
          quality: 'HD',
          languages: ['ES'],
          sources,
        },
        channel: fallbackChannel,
      });
    },
    []
  );

  const handleSelectMovie = useCallback((item: MediaItem) => {
    setPlayerTarget({ item });
  }, []);

  const handlePlaySeriesEpisode = useCallback(
    (seriesItem: MediaItem, season: number, ep: EpisodeItem) => {
      setSelectedSeries(null);
      setPlayerTarget({
        item: {
          ...seriesItem,
          id: `${seriesItem.id}-s${season}e${ep.episodeNumber}`,
          subtitle: `${seriesItem.title} · ${ep.name}`,
        },
        season,
        episode: ep.episodeNumber,
      });
    },
    []
  );

  const handleZapChannel = useCallback(
    (direction: 1 | -1) => {
      if (!playerTarget?.channel || channels.length === 0) return;
      const curIdx = channels.findIndex((c) => c.id === playerTarget.channel?.id);
      const baseIdx = curIdx >= 0 ? curIdx : 0;
      const nextIdx = (baseIdx + direction + channels.length) % channels.length;
      const nextChannel = channels[nextIdx];
      if (!nextChannel) return;
      void driftReconciler.sealCheckpoint('onChannelSwitch');
      setPlayerTarget({
        item: buildLiveChannelMediaItem(nextChannel),
        channel: nextChannel,
      });
    },
    [channels, playerTarget]
  );

  useDpadNavigation({
    isOverlayOpen: Boolean(playerTarget || selectedSeries),
    onEscape: () => {
      if (playerTarget) {
        void driftReconciler.sealCheckpoint('onChannelSwitch');
        hotMemoryStore.stopPlayback();
        setPlayerTarget(null);
      } else if (selectedSeries) {
        setSelectedSeries(null);
      }
    },
    onFocusSearch: () => {
      searchInputRef.current?.focus();
    },
    onZapChannel: playerTarget?.channel ? handleZapChannel : undefined,
  });

  const tabs = useMemo(
    () =>
      [
        { id: 'tv', label: 'TV Directo', icon: Tv },
        { id: 'futbol', label: 'Fútbol', icon: Trophy },
        { id: 'peliculas', label: 'Películas', icon: Film },
        { id: 'series', label: 'Series', icon: Clapperboard },
      ] as const,
    []
  );

  return (
    <div className="min-h-dvh bg-black text-white selection:bg-white selection:text-black">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0a0a0a]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <span className="text-base font-bold tracking-tight text-white">
              Riffan<span className="text-zinc-400">TV</span>
            </span>

            <nav className="flex items-center gap-1" aria-label="Navegación principal">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = section === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-focusable="true"
                    onClick={() => setSection(tab.id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-white text-black'
                        : 'text-zinc-400 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar (/) ..."
              aria-label="Buscar canales, partidos o títulos"
              className="w-full rounded-md border border-white/10 bg-black py-1.5 pl-8 pr-8 text-xs text-white placeholder:text-zinc-500 focus:border-white/40 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="pb-12">
        {section === 'tv' && (
          <LiveTvView
            channels={channels}
            epgByChannelId={epgByChannelId}
            searchQuery={searchQuery}
            loading={tvLoading}
            error={tvError}
            activeChannelId={playerTarget?.channel?.id}
            onSelectChannel={handleSelectChannel}
            onRefresh={() => void loadLiveTv()}
          />
        )}

        {section === 'futbol' && (
          <LiveFootballView
            channels={channels}
            searchQuery={searchQuery}
            loading={footballLoading}
            error={footballError}
            onSelectMatch={handleSelectMatch}
            onRefresh={() => void loadFootball()}
          />
        )}

        {section === 'peliculas' && (
          <CatalogVodView
            kind="movie"
            items={moviesState.items}
            loading={moviesState.loading}
            loadingMore={moviesState.loadingMore}
            hasMore={moviesState.hasMore}
            error={moviesState.error}
            onSelectItem={handleSelectMovie}
            onLoadMore={() =>
              void loadVodPage('movie', moviesState.page + 1, debouncedQuery, true)
            }
            onRetry={() => void loadVodPage('movie', 1, debouncedQuery, false)}
          />
        )}

        {section === 'series' && (
          <CatalogVodView
            kind="tv"
            items={seriesState.items}
            loading={seriesState.loading}
            loadingMore={seriesState.loadingMore}
            hasMore={seriesState.hasMore}
            error={seriesState.error}
            onSelectItem={(item) => setSelectedSeries(item)}
            onLoadMore={() =>
              void loadVodPage('tv', seriesState.page + 1, debouncedQuery, true)
            }
            onRetry={() => void loadVodPage('tv', 1, debouncedQuery, false)}
          />
        )}
      </main>

      {selectedSeries && (
        <SeriesDetailSheet
          item={selectedSeries}
          onClose={() => setSelectedSeries(null)}
          onPlayEpisode={handlePlaySeriesEpisode}
        />
      )}

      {playerTarget && (
        <VideoPlayerStage
          target={playerTarget}
          onClose={() => {
            void driftReconciler.sealCheckpoint('onChannelSwitch');
            hotMemoryStore.stopPlayback();
            setPlayerTarget(null);
          }}
          onZapChannel={playerTarget.channel ? handleZapChannel : undefined}
        />
      )}
    </div>
  );
}
