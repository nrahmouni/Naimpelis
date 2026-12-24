import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clapperboard,
  Film,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Server,
  Trophy,
  Tv,
  X,
} from 'lucide-react';
import type { SpanishTdtChannel } from '../../types';
import type {
  ChinaSportCatalogResponse,
  ChinaSportRegionFilter,
  ProviderCategoryItem,
  ProviderLiveItem,
  ProviderMediaTab,
  ProviderMovieItem,
  ProviderSeriesEpisodeItem,
  ProviderSeriesInfoResult,
  ProviderSeriesItem,
} from '../../types/providers';
import { useXtreamProvidersCatalog } from '../../hooks/useXtreamProvidersCatalog';
import { triggerHaptic } from '../../utils/haptics';
import { PosterImage } from '../ui/PosterImage';
import { ProviderSeriesModal } from './ProviderSeriesModal';
import {
  filterChinaSportChannels,
  getCardLangLabel,
  getChinaSportRegionLabel,
  getProviderQualityTag,
  inferProviderLangBucket,
  scoreProviderQuality,
  sortByQualityOrCastellano,
  type ProviderLangFilter,
  type ProviderSortMode,
} from './providerDirectoryUtils';

const BATCH_SIZE = 48;
const SEARCH_DEBOUNCE_MS = 250;

interface ProvidersCatalogSectionProps {
  onPlayChannel: (channel: SpanishTdtChannel) => void;
  onPlayCustomUrl?: (
    rawUrl: string,
    meta?: {
      title?: string;
      subtitle?: string;
      poster?: string;
      mediaType?: 'movie' | 'tv';
      tmdbId?: string | number;
      season?: number;
      episode?: number;
      episodeTitle?: string;
      year?: string;
      preferLang?: string;
      sourceLabel?: string;
      sourceLang?: string;
      sourceCategory?: string;
      providerId?: string;
      providerSeriesId?: string;
      totalSeasons?: number;
      totalEpisodesInSeason?: number;
    }
  ) => void;
}

export const ProvidersCatalogSection: React.FC<ProvidersCatalogSectionProps> = ({
  onPlayChannel,
  onPlayCustomUrl,
}) => {
  const { orderedSlots, totals, isSyncingAny, applyWarmServerSummaries, refreshAllProviders } =
    useXtreamProvidersCatalog(true);

  const [selectedScope, setSelectedScope] = useState<'all' | string>('all');
  const [mediaTab, setMediaTab] = useState<ProviderMediaTab>('live');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [langFilter, setLangFilter] = useState<ProviderLangFilter>('ALL');
  const [sortMode, setSortMode] = useState<ProviderSortMode>('quality');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');
  const [visibleLimit, setVisibleLimit] = useState<number>(BATCH_SIZE);
  const [activeSeriesModal, setActiveSeriesModal] = useState<ProviderSeriesItem | null>(null);
  const [chinaSportRegion, setChinaSportRegion] = useState<ChinaSportRegionFilter>('ALL');
  const [chinaSportState, setChinaSportState] = useState<{
    channels: SpanishTdtChannel[];
    counts: { all: number; hk: number; tw: number; cn: number };
    loading: boolean;
  }>({
    channels: [],
    counts: { all: 0, hk: 0, tw: 0, cn: 0 },
    loading: false,
  });
  const [serverBrowse, setServerBrowse] = useState<{
    items: Array<ProviderLiveItem | ProviderMovieItem | ProviderSeriesItem>;
    total: number;
    categories: ProviderCategoryItem[];
    warmServers: number;
    warmTotals: { live: number; movies: number; series: number; readyCount: number } | null;
    loading: boolean;
  }>({
    items: [],
    total: 0,
    categories: [],
    warmServers: 0,
    warmTotals: null,
    loading: false,
  });

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const lastBrowseKeyRef = useRef<string>('');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim().toLowerCase());
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setVisibleLimit(BATCH_SIZE);
  }, [selectedScope, mediaTab, selectedCategoryId, langFilter, sortMode, debouncedQuery, chinaSportRegion]);

  useEffect(() => {
    setSelectedCategoryId('all');
  }, [selectedScope, mediaTab]);

  useEffect(() => {
    const controller = new AbortController();
    setChinaSportState((prev) => ({ ...prev, loading: true }));
    fetch('/api/providers/china-sport', { signal: controller.signal })
      .then((r) => (r.ok ? (r.json() as Promise<ChinaSportCatalogResponse>) : null))
      .then((json) => {
        if (!json?.success || controller.signal.aborted) return;
        setChinaSportState({
          channels: Array.isArray(json.channels) ? json.channels : [],
          counts: json.counts || { all: 0, hk: 0, tw: 0, cn: 0 },
          loading: false,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setChinaSportState((prev) => ({ ...prev, loading: false }));
        }
      });
    return () => controller.abort();
  }, [totals.readyCount]);

  useEffect(() => {
    if (mediaTab === 'china_sport') return;
    const controller = new AbortController();
    const browseKey = `${selectedScope}|${mediaTab}|${selectedCategoryId}|${langFilter}|${sortMode}|${debouncedQuery}|${totals.readyCount}`;
    const sameQueryKey = lastBrowseKeyRef.current === browseKey;
    lastBrowseKeyRef.current = browseKey;
    const isAppend = sameQueryKey && visibleLimit > 120;
    const offset = isAppend ? Math.max(0, visibleLimit - BATCH_SIZE) : 0;
    const requestLimit = isAppend ? BATCH_SIZE : Math.min(120, Math.max(BATCH_SIZE, visibleLimit));

    setServerBrowse((prev) => ({ ...prev, loading: true }));

    const params = new URLSearchParams({
      scope: selectedScope,
      tab: mediaTab,
      q: debouncedQuery,
      category: selectedCategoryId,
      lang: langFilter,
      sort: sortMode,
      offset: String(offset),
      limit: String(requestLimit),
    });

    fetch(`/api/providers/browse?${params.toString()}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!json?.success || controller.signal.aborted) return;
        const incoming: Array<ProviderLiveItem | ProviderMovieItem | ProviderSeriesItem> = Array.isArray(json.items)
          ? json.items
          : [];
        const incomingCats: ProviderCategoryItem[] = Array.isArray(json.categories) ? json.categories : [];
        const total = Number(json.total || 0);
        const warmServers = Number(json.warmServers || 0);
        const warmTotals =
          json.warmTotals && typeof json.warmTotals === 'object'
            ? {
                live: Number(json.warmTotals.live || 0),
                movies: Number(json.warmTotals.movies || 0),
                series: Number(json.warmTotals.series || 0),
                readyCount: Number(json.warmTotals.readyCount || warmServers || 0),
              }
            : null;
        if (Array.isArray(json.warmServerSummaries) && json.warmServerSummaries.length > 0) {
          applyWarmServerSummaries(json.warmServerSummaries);
        }
        setServerBrowse((prev) => {
          if (isAppend && prev.items.length > 0) {
            const seen = new Set(prev.items.map((it) => it.id));
            const merged = [...prev.items, ...incoming.filter((it) => !seen.has(it.id))];
            return {
              items: merged,
              total,
              categories: incomingCats.length > 0 ? incomingCats : prev.categories,
              warmServers,
              warmTotals: warmTotals || prev.warmTotals,
              loading: false,
            };
          }
          return {
            items: incoming,
            total,
            categories: incomingCats,
            warmServers,
            warmTotals: warmTotals || prev.warmTotals,
            loading: false,
          };
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setServerBrowse((prev) => ({ ...prev, loading: false }));
        }
      });

    return () => controller.abort();
  }, [
    selectedScope,
    mediaTab,
    selectedCategoryId,
    langFilter,
    sortMode,
    debouncedQuery,
    visibleLimit,
    totals.readyCount,
    applyWarmServerSummaries,
  ]);

  const activeSlots = useMemo(() => {
    if (selectedScope === 'all') return orderedSlots;
    return orderedSlots.filter((s) => s.providerId === selectedScope);
  }, [orderedSlots, selectedScope]);

  const effectiveTotals = useMemo(() => {
    const wt = serverBrowse.warmTotals;
    return {
      readyCount: Math.max(totals.readyCount, wt?.readyCount ?? 0, serverBrowse.warmServers),
      totalProviders: totals.totalProviders,
      totalLive: Math.max(totals.totalLive, wt?.live ?? 0),
      totalMovies: Math.max(totals.totalMovies, wt?.movies ?? 0),
      totalSeries: Math.max(totals.totalSeries, wt?.series ?? 0),
    };
  }, [totals, serverBrowse.warmTotals, serverBrowse.warmServers]);

  const scopedCounts = useMemo(() => {
    let live = 0;
    let movies = 0;
    let series = 0;
    for (const slot of activeSlots) {
      if (slot.data) {
        live += slot.data.counts.live;
        movies += slot.data.counts.movies;
        series += slot.data.counts.series;
      }
    }
    if (selectedScope === 'all') {
      live = Math.max(live, effectiveTotals.totalLive);
      movies = Math.max(movies, effectiveTotals.totalMovies);
      series = Math.max(series, effectiveTotals.totalSeries);
    }
    return { live, movies, series };
  }, [activeSlots, selectedScope, effectiveTotals]);

  const availableCategories = useMemo<ProviderCategoryItem[]>(() => {
    const map = new Map<string, string>();
    for (const c of serverBrowse.categories) {
      const key = c.name.trim().toLowerCase();
      if (key && !map.has(key)) map.set(key, c.name.trim());
    }
    for (const slot of activeSlots) {
      if (!slot.data) continue;
      const list =
        mediaTab === 'live'
          ? slot.data.liveCategories
          : mediaTab === 'movies'
          ? slot.data.vodCategories
          : slot.data.seriesCategories;
      for (const c of list) {
        const key = c.name.trim().toLowerCase();
        if (!key || map.has(key)) continue;
        map.set(key, c.name.trim());
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .slice(0, 120);
  }, [activeSlots, mediaTab, serverBrowse.categories]);

  const filteredLive = useMemo<ProviderLiveItem[]>(() => {
    if (mediaTab !== 'live') return [];
    const out: ProviderLiveItem[] = [];
    for (const slot of activeSlots) {
      const list = slot.data?.liveStreams;
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (
          selectedCategoryId !== 'all' &&
          item.categoryName.trim().toLowerCase() !== selectedCategoryId
        ) {
          continue;
        }
        if (langFilter !== 'ALL' && inferProviderLangBucket(item.name, item.categoryName) !== langFilter) {
          continue;
        }
        if (
          debouncedQuery &&
          !item.name.toLowerCase().includes(debouncedQuery) &&
          !item.categoryName.toLowerCase().includes(debouncedQuery) &&
          !item.providerName.toLowerCase().includes(debouncedQuery)
        ) {
          continue;
        }
        out.push(item);
      }
    }
    return sortByQualityOrCastellano(out, sortMode);
  }, [activeSlots, mediaTab, selectedCategoryId, langFilter, debouncedQuery, sortMode]);

  const filteredMovies = useMemo<ProviderMovieItem[]>(() => {
    if (mediaTab !== 'movies') return [];
    const out: ProviderMovieItem[] = [];
    for (const slot of activeSlots) {
      const list = slot.data?.vodStreams;
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (
          selectedCategoryId !== 'all' &&
          item.categoryName.trim().toLowerCase() !== selectedCategoryId
        ) {
          continue;
        }
        if (langFilter !== 'ALL' && inferProviderLangBucket(item.name, item.categoryName) !== langFilter) {
          continue;
        }
        if (
          debouncedQuery &&
          !item.name.toLowerCase().includes(debouncedQuery) &&
          !item.categoryName.toLowerCase().includes(debouncedQuery) &&
          !item.providerName.toLowerCase().includes(debouncedQuery)
        ) {
          continue;
        }
        out.push(item);
      }
    }
    return sortByQualityOrCastellano(out, sortMode);
  }, [activeSlots, mediaTab, selectedCategoryId, langFilter, debouncedQuery, sortMode]);

  const filteredSeries = useMemo<ProviderSeriesItem[]>(() => {
    if (mediaTab !== 'series') return [];
    const out: ProviderSeriesItem[] = [];
    for (const slot of activeSlots) {
      const list = slot.data?.seriesList;
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (
          selectedCategoryId !== 'all' &&
          item.categoryName.trim().toLowerCase() !== selectedCategoryId
        ) {
          continue;
        }
        if (langFilter !== 'ALL' && inferProviderLangBucket(item.name, item.categoryName) !== langFilter) {
          continue;
        }
        if (
          debouncedQuery &&
          !item.name.toLowerCase().includes(debouncedQuery) &&
          !item.categoryName.toLowerCase().includes(debouncedQuery) &&
          !item.providerName.toLowerCase().includes(debouncedQuery)
        ) {
          continue;
        }
        out.push(item);
      }
    }
    return sortByQualityOrCastellano(out, sortMode);
  }, [activeSlots, mediaTab, selectedCategoryId, langFilter, debouncedQuery, sortMode]);

  const filteredChinaSport = useMemo<SpanishTdtChannel[]>(() => {
    if (mediaTab !== 'china_sport') return [];
    return filterChinaSportChannels(chinaSportState.channels, chinaSportRegion, debouncedQuery);
  }, [mediaTab, chinaSportState.channels, chinaSportRegion, debouncedQuery]);

  const displayedChinaSport = useMemo(
    () => filteredChinaSport.slice(0, visibleLimit),
    [filteredChinaSport, visibleLimit]
  );

  const useServerBrowse = serverBrowse.warmServers > 0;
  const displayedLive: ProviderLiveItem[] =
    mediaTab === 'live'
      ? useServerBrowse
        ? (serverBrowse.items as ProviderLiveItem[])
        : filteredLive.slice(0, visibleLimit)
      : [];
  const displayedMovies: ProviderMovieItem[] =
    mediaTab === 'movies'
      ? useServerBrowse
        ? (serverBrowse.items as ProviderMovieItem[])
        : filteredMovies.slice(0, visibleLimit)
      : [];
  const displayedSeries: ProviderSeriesItem[] =
    mediaTab === 'series'
      ? useServerBrowse
        ? (serverBrowse.items as ProviderSeriesItem[])
        : filteredSeries.slice(0, visibleLimit)
      : [];

  const totalMatchesCount =
    mediaTab === 'china_sport'
      ? filteredChinaSport.length
      : useServerBrowse
      ? serverBrowse.total
      : mediaTab === 'live'
      ? filteredLive.length
      : mediaTab === 'movies'
      ? filteredMovies.length
      : filteredSeries.length;

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || visibleLimit >= totalMatchesCount) return;
    if (typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleLimit((prev) => Math.min(totalMatchesCount, prev + BATCH_SIZE));
        }
      },
      { rootMargin: '320px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleLimit, totalMatchesCount]);

  const handleLiveClick = (item: ProviderLiveItem) => {
    triggerHaptic('medium');
    const seenUrls = new Set<string>([item.playbackUrl]);
    const channels: SpanishTdtChannel['channels'] = [
      {
        id: `${item.id}-hls`,
        label: `${item.providerName} · ${item.qualityTag || item.categoryName || 'HD'}`,
        lang: item.langTag || 'ES',
        quality: item.qualityTag || undefined,
        sourceUrl: item.playbackUrl,
        resolverType: 'tdt_hls',
      },
    ];
    for (const alt of item.alternatives || []) {
      if (!alt?.playbackUrl || seenUrls.has(alt.playbackUrl)) continue;
      seenUrls.add(alt.playbackUrl);
      channels.push({
        id: alt.id || `${item.id}-alt-${channels.length}`,
        label: `${alt.providerName} · ${alt.qualityTag || alt.categoryName || 'HD'}`,
        lang: alt.langTag || item.langTag || 'ES',
        quality: alt.qualityTag || item.qualityTag || undefined,
        sourceUrl: alt.playbackUrl,
        resolverType: 'tdt_hls',
      });
    }
    const channelPayload: SpanishTdtChannel = {
      id: item.id,
      dial: 0,
      name: item.name,
      category: 'entretenimiento',
      network: item.providerName,
      quality: item.qualityTag || 'HD',
      description: item.categoryName,
      shortMark: item.name.slice(0, 3).toUpperCase(),
      brandTone: '#9146FF',
      logoUrl: item.logo || undefined,
      channels,
    };
    onPlayChannel(channelPayload);
  };

  const handleMovieClick = (item: ProviderMovieItem) => {
    triggerHaptic('medium');
    if (onPlayCustomUrl) {
      onPlayCustomUrl(item.playbackUrl, {
        title: item.name,
        subtitle: `${item.providerName} · ${item.categoryName}`,
        poster: item.poster || undefined,
        mediaType: 'movie',
        tmdbId: item.tmdbId,
        year: item.year,
        preferLang: 'ES',
        sourceLabel: item.providerName,
        sourceLang: item.langTag,
        sourceCategory: item.categoryName,
      });
    }
  };

  const handleEpisodePlay = (
    ep: ProviderSeriesEpisodeItem,
    series: ProviderSeriesItem,
    info?: ProviderSeriesInfoResult
  ) => {
    triggerHaptic('medium');
    setActiveSeriesModal(null);
    if (onPlayCustomUrl) {
      const seasonEpisodes = info?.episodesBySeason[String(ep.season)] || [];
      onPlayCustomUrl(ep.playbackUrl, {
        title: series.name,
        subtitle: `T${ep.season}·E${ep.episodeNum} · ${ep.title}`,
        poster: ep.poster || series.poster || undefined,
        mediaType: 'tv',
        tmdbId: series.tmdbId,
        season: ep.season,
        episode: ep.episodeNum,
        episodeTitle: ep.title,
        year: series.year,
        preferLang: 'ES',
        sourceLabel: series.providerName,
        sourceLang: series.langTag,
        sourceCategory: series.categoryName,
        providerId: series.providerId,
        providerSeriesId: series.seriesId,
        totalSeasons: info?.seasons.length || undefined,
        totalEpisodesInSeason: seasonEpisodes.length || undefined,
      });
    }
  };

  const activeScopeName =
    selectedScope === 'all'
      ? 'Catálogo Total'
      : orderedSlots.find((s) => s.providerId === selectedScope)?.providerName ||
        'Catálogo';

  return (
    <section
      data-testid="providers-catalog-section"
      className="space-y-4 rounded-[26px] streamvid-surface p-4 sm:p-5 shadow-[0_18px_48px_rgba(0,0,0,0.45)]"
    >
      {/* TOP SUMMARY PANEL: PER-SERVER & ACCUMULATED TOTAL COUNTS */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <Layers className="w-4 h-4 text-[#A78BFA] shrink-0" />
            <h2 className="font-display font-bold text-base sm:text-lg text-white tracking-tight">
              {activeScopeName}
            </h2>
            <span className="text-xs font-mono text-zinc-400 tabular-nums">
              {effectiveTotals.readyCount}/{effectiveTotals.totalProviders} servidores
              {isSyncingAny && effectiveTotals.readyCount < effectiveTotals.totalProviders ? ' · sincronizando...' : ''}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-300 tabular-nums">
            <span>
              <strong className="text-white font-semibold">
                {effectiveTotals.totalLive.toLocaleString('es-ES')}
              </strong>{' '}
              TV en Vivo
            </span>
            <span className="text-zinc-600" aria-hidden="true">
              ·
            </span>
            <span>
              <strong className="text-white font-semibold">
                {effectiveTotals.totalMovies.toLocaleString('es-ES')}
              </strong>{' '}
              Películas
            </span>
            <span className="text-zinc-600" aria-hidden="true">
              ·
            </span>
            <span>
              <strong className="text-white font-semibold">
                {effectiveTotals.totalSeries.toLocaleString('es-ES')}
              </strong>{' '}
              Series
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            refreshAllProviders();
          }}
          disabled={isSyncingAny}
          className="min-h-10 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-zinc-200 inline-flex items-center gap-2 self-start lg:self-auto cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          {isSyncingAny ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A78BFA]" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5 text-[#A78BFA]" />
          )}
          <span>Actualizar catálogo</span>
        </button>
      </div>

      {/* DEDICATED SERVERS STRIP (FRIENDLY NAMES + EXACT COUNTS ONLY) */}
      <div className="flex items-stretch gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setSelectedScope('all')}
          className={`min-h-14 px-3.5 py-2 rounded-2xl border text-left shrink-0 cursor-pointer transition-all ${
            selectedScope === 'all'
              ? 'bg-[#7C3AED]/20 border-[#7C3AED]/70 text-white'
              : 'bg-[#111118] border-white/[0.07] text-zinc-300 hover:bg-white/[0.05]'
          }`}
        >
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <Layers className="w-3.5 h-3.5 text-[#C4A7FF]" />
            <span>Catálogo Total</span>
          </div>
          <div className="text-[11px] font-mono text-zinc-400 tabular-nums mt-0.5">
            {effectiveTotals.totalLive.toLocaleString('es-ES')} TV ·{' '}
            {effectiveTotals.totalMovies.toLocaleString('es-ES')} Cine ·{' '}
            {effectiveTotals.totalSeries.toLocaleString('es-ES')} Series
          </div>
        </button>

        {orderedSlots.map((slot) => {
          const isActive = selectedScope === slot.providerId;
          const counts = slot.data?.counts;
          const isError = !slot.loading && slot.data?.status === 'error';
          return (
            <button
              key={slot.providerId}
              type="button"
              onClick={() => setSelectedScope(slot.providerId)}
              className={`min-h-14 px-3.5 py-2 rounded-2xl border text-left shrink-0 cursor-pointer transition-all ${
                isActive
                  ? 'bg-white/[0.1] border-white/30 text-white'
                  : 'bg-[#111118] border-white/[0.07] text-zinc-300 hover:bg-white/[0.05]'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <Server
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: slot.accentColor }}
                />
                <span className="whitespace-nowrap">{slot.providerName}</span>
                {slot.loading && (
                  <Loader2 className="w-3 h-3 animate-spin text-zinc-400 shrink-0" />
                )}
              </div>
              <div className="text-[11px] font-mono text-zinc-400 tabular-nums mt-0.5 whitespace-nowrap">
                {slot.loading && !counts
                  ? 'Cargando...'
                  : isError
                  ? 'Sin respuesta'
                  : `${counts?.live ?? 0} TV · ${counts?.movies ?? 0} Cine · ${counts?.series ?? 0} Series`}
              </div>
            </button>
          );
        })}
      </div>

      {/* MEDIA TABS + CATEGORY + 250MS DEBOUNCED SEARCH */}
      <div className="flex flex-col md:flex-row md:items-center gap-2.5">
        <div className="inline-flex items-center p-1 rounded-2xl bg-black border border-white/[0.08] shrink-0 self-start">
          <button
            type="button"
            onClick={() => setMediaTab('live')}
            className={`min-h-10 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              mediaTab === 'live'
                ? 'bg-[#7C3AED] text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Tv className="w-3.5 h-3.5" />
            <span>TV en Vivo</span>
            <span className="font-mono text-[11px] opacity-80 tabular-nums">
              ({scopedCounts.live.toLocaleString('es-ES')})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMediaTab('movies')}
            className={`min-h-10 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              mediaTab === 'movies'
                ? 'bg-[#7C3AED] text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>Películas</span>
            <span className="font-mono text-[11px] opacity-80 tabular-nums">
              ({scopedCounts.movies.toLocaleString('es-ES')})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMediaTab('series')}
            className={`min-h-10 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              mediaTab === 'series'
                ? 'bg-[#7C3AED] text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Clapperboard className="w-3.5 h-3.5" />
            <span>Series</span>
            <span className="font-mono text-[11px] opacity-80 tabular-nums">
              ({scopedCounts.series.toLocaleString('es-ES')})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMediaTab('china_sport')}
            data-testid="tab-china-sport"
            className={`min-h-10 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              mediaTab === 'china_sport'
                ? 'bg-[#DC2626] text-white'
                : 'text-amber-300 hover:text-white'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>CHINA SPORT</span>
            <span className="font-mono text-[11px] opacity-85 tabular-nums">
              ({chinaSportState.counts.all})
            </span>
          </button>
        </div>

        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={
              mediaTab === 'china_sport'
                ? 'Buscar Now Sports, Now Player, beIN HK, DAZN TW, ELTA, Hami, MOD, CCTV-5...'
                : 'Buscar canal, película, serie o categoría...'
            }
            aria-label="Buscar en catálogo de servidores"
            className="w-full min-h-11 pl-10 pr-9 rounded-2xl bg-black border border-white/[0.08] focus:border-[#7C3AED] text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              aria-label="Limpiar búsqueda"
              className="w-7 h-7 rounded-lg text-zinc-400 hover:text-white flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {mediaTab !== 'china_sport' && availableCategories.length > 0 && (
          <select
            value={selectedCategoryId}
            onChange={(e) => setSelectedCategoryId(e.target.value)}
            aria-label="Filtrar por categoría"
            className="min-h-11 px-3 rounded-2xl bg-black border border-white/[0.08] focus:border-[#7C3AED] text-xs font-medium text-zinc-200 focus:outline-none max-w-full md:max-w-[220px] shrink-0 cursor-pointer"
          >
            <option value="all">Todas las categorías</option>
            {availableCategories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {mediaTab === 'china_sport' ? (
        <div className="flex flex-wrap items-center justify-between gap-2" data-testid="china-sport-region-bar">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'ALL' as const, label: `Todo CHINA SPORT (${chinaSportState.counts.all})` },
                { id: 'HK' as const, label: `Hong Kong (${chinaSportState.counts.hk})` },
                { id: 'TW' as const, label: `Taiwán (${chinaSportState.counts.tw})` },
                { id: 'CN' as const, label: `China · 中文 (${chinaSportState.counts.cn})` },
              ] as const
            ).map((rg) => (
              <button
                key={rg.id}
                type="button"
                onClick={() => setChinaSportRegion(rg.id)}
                className={`min-h-9 px-3 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  chinaSportRegion === rg.id
                    ? 'bg-[#DC2626] text-white'
                    : 'bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1]'
                }`}
              >
                {rg.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-zinc-400">
            Now Sports · Now Player · beIN HK · DAZN Taiwán · ELTA 1–4 · Hami · MOD · CCTV-5
          </span>
        </div>
      ) : (
        /* LANGUAGE + QUALITY PRIORITY TOOLBAR */
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'ALL', label: 'Todos idiomas' },
                { id: 'ES', label: 'Castellano (ES)' },
                { id: 'VOSE', label: 'VOSE' },
                { id: 'LAT', label: 'Latino' },
                { id: 'EN', label: 'English' },
                { id: 'HK_TW', label: 'HK / Taiwán' },
              ] as const
            ).map((lf) => (
              <button
                key={lf.id}
                type="button"
                onClick={() => setLangFilter(lf.id)}
                className={`min-h-9 px-3 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  langFilter === lf.id
                    ? 'bg-[#7C3AED] text-white'
                    : 'bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1]'
                }`}
              >
                {lf.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-black border border-white/[0.08] shrink-0">
            <button
              type="button"
              onClick={() => setSortMode('quality')}
              className={`min-h-8 px-2.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                sortMode === 'quality'
                  ? 'bg-amber-400/20 text-amber-300'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              4K / Mejor calidad
            </button>
            <button
              type="button"
              onClick={() => setSortMode('castellano')}
              className={`min-h-8 px-2.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                sortMode === 'castellano'
                  ? 'bg-[#7C3AED]/30 text-[#DDD6FE]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Castellano primero
            </button>
          </div>
        </div>
      )}

      {/* STATUS LINE */}
      <div className="flex items-center justify-between text-xs text-zinc-400 tabular-nums">
        <span>
          Mostrando {Math.min(visibleLimit, totalMatchesCount).toLocaleString('es-ES')} de{' '}
          {totalMatchesCount.toLocaleString('es-ES')} resultados
        </span>
      </div>

      {/* BATCHED 48-CARD GRID WITH INTERSECTION OBSERVER */}
      {totalMatchesCount > 0 ? (
        <div className="space-y-4">
          {mediaTab === 'live' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {displayedLive.map((item) => {
                const qTag = item.qualityTag || getProviderQualityTag(scoreProviderQuality(item.name, item.categoryName));
                const lTag = getCardLangLabel(item.name, item.categoryName, item.langTag);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleLiveClick(item)}
                    className="rounded-2xl bg-[#111118] border border-white/[0.07] hover:border-[#7C3AED]/60 overflow-hidden text-left group cursor-pointer active:scale-[0.98] transition-all flex flex-col"
                  >
                    <div className="relative w-full aspect-video bg-black">
                      <PosterImage
                        src={item.logo}
                        alt={item.name}
                        aspect="video"
                        imgClassName="object-contain p-2 bg-[#09090E]"
                        fallbackTitle={item.name}
                        fallbackIcon={<Tv className="w-4 h-4" />}
                      />
                      <span className="absolute right-2 bottom-2 w-8 h-8 rounded-full bg-black/75 border border-white/15 flex items-center justify-center text-white opacity-90 group-hover:bg-[#7C3AED] group-hover:border-[#7C3AED] transition-colors">
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </span>
                    </div>
                    <div className="p-2.5 space-y-0.5 min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate tabular-nums">
                        <span className="text-amber-300 font-semibold">{qTag}</span> ·{' '}
                        <span className="text-[#C4A7FF] font-semibold">{lTag}</span> · {item.providerName}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {mediaTab === 'movies' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {displayedMovies.map((item) => {
                const qTag = item.qualityTag || getProviderQualityTag(scoreProviderQuality(item.name, item.categoryName));
                const lTag = getCardLangLabel(item.name, item.categoryName, item.langTag);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleMovieClick(item)}
                    className="rounded-2xl bg-[#111118] border border-white/[0.07] hover:border-[#7C3AED]/60 overflow-hidden text-left group cursor-pointer active:scale-[0.98] transition-all flex flex-col"
                  >
                    <div className="relative w-full">
                      <PosterImage
                        src={item.poster}
                        alt={item.name}
                        aspect="poster"
                        fallbackTitle={item.name}
                        fallbackIcon={<Film className="w-4 h-4" />}
                      />
                      <span className="absolute right-2 bottom-2 w-8 h-8 rounded-full bg-black/75 border border-white/15 flex items-center justify-center text-white opacity-90 group-hover:bg-[#7C3AED] group-hover:border-[#7C3AED] transition-colors">
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </span>
                    </div>
                    <div className="p-2.5 space-y-0.5 min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate tabular-nums">
                        <span className="text-amber-300 font-semibold">{qTag}</span> ·{' '}
                        <span className="text-[#C4A7FF] font-semibold">{lTag}</span> · {item.providerName}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {mediaTab === 'series' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {displayedSeries.map((item) => {
                const qTag = item.qualityTag || getProviderQualityTag(scoreProviderQuality(item.name, item.categoryName));
                const lTag = getCardLangLabel(item.name, item.categoryName, item.langTag);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setActiveSeriesModal(item);
                    }}
                    className="rounded-2xl bg-[#111118] border border-white/[0.07] hover:border-[#7C3AED]/60 overflow-hidden text-left group cursor-pointer active:scale-[0.98] transition-all flex flex-col"
                  >
                    <div className="relative w-full">
                      <PosterImage
                        src={item.poster}
                        alt={item.name}
                        aspect="poster"
                        fallbackTitle={item.name}
                        fallbackIcon={<Clapperboard className="w-4 h-4" />}
                      />
                      <span className="absolute right-2 bottom-2 w-8 h-8 rounded-full bg-black/75 border border-white/15 flex items-center justify-center text-white opacity-90 group-hover:bg-[#7C3AED] group-hover:border-[#7C3AED] transition-colors">
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </span>
                    </div>
                    <div className="p-2.5 space-y-0.5 min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate tabular-nums">
                        <span className="text-amber-300 font-semibold">{qTag}</span> ·{' '}
                        <span className="text-[#C4A7FF] font-semibold">{lTag}</span> · {item.providerName}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {mediaTab === 'china_sport' && (
            <div
              data-testid="china-sport-grid"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
            >
              {displayedChinaSport.map((ch) => {
                const regionLabel = getChinaSportRegionLabel(ch.countryCode);
                const signalCount = Array.isArray(ch.channels) ? ch.channels.length : 0;
                const hasStreams = signalCount > 0;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    disabled={!hasStreams}
                    onClick={() => {
                      if (!hasStreams) return;
                      triggerHaptic('medium');
                      onPlayChannel(ch);
                    }}
                    className={`rounded-2xl bg-[#111118] border p-3.5 text-left transition-all flex items-center justify-between gap-3 ${
                      hasStreams
                        ? 'border-white/[0.08] hover:border-[#DC2626]/70 cursor-pointer active:scale-[0.98] group'
                        : 'border-white/[0.05] opacity-75 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 font-mono text-[11px] font-extrabold text-white border border-white/10 overflow-hidden"
                        style={{ backgroundColor: ch.brandTone || '#DC2626' }}
                      >
                        {ch.logoUrl ? (
                          <img
                            src={ch.logoUrl}
                            alt={ch.name}
                            className="w-full h-full object-contain p-1 bg-black/40"
                            loading="lazy"
                          />
                        ) : (
                          <span>{ch.shortMark}</span>
                        )}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                            {regionLabel}
                          </span>
                          <span className="text-zinc-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[10px] font-mono text-zinc-400">
                            {ch.quality || 'HD'}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-white truncate">{ch.name}</p>
                        <p className="text-[11px] text-zinc-400 line-clamp-1">
                          {ch.description || ch.network}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 flex flex-col items-end gap-1">
                      {hasStreams ? (
                        <>
                          <span className="w-9 h-9 rounded-full bg-white/[0.08] group-hover:bg-[#DC2626] flex items-center justify-center text-white transition-colors">
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </span>
                          <span className="text-[10px] font-mono text-emerald-400 tabular-nums">
                            {signalCount} {signalCount === 1 ? 'señal' : 'señales'}
                          </span>
                        </>
                      ) : (
                        <span className="text-[10px] font-mono text-zinc-500 whitespace-nowrap">
                          Sin fuentes configuradas
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {visibleLimit < totalMatchesCount && (
            <div ref={sentinelRef} className="py-3 flex justify-center">
              <button
                type="button"
                onClick={() =>
                  setVisibleLimit((prev) => Math.min(totalMatchesCount, prev + BATCH_SIZE))
                }
                className="min-h-10 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-zinc-200 cursor-pointer"
              >
                Cargar {Math.min(BATCH_SIZE, totalMatchesCount - visibleLimit)} más
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="py-10 text-center text-xs text-zinc-400 flex flex-col items-center gap-2">
          {isSyncingAny || serverBrowse.loading || (mediaTab === 'china_sport' && chinaSportState.loading) ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin text-[#A78BFA]" />
              <span>Conectando servidores y materializando catálogo...</span>
            </>
          ) : (
            <span>No hay contenido que coincida con el filtro actual.</span>
          )}
        </div>
      )}

      <ProviderSeriesModal
        series={activeSeriesModal}
        onClose={() => setActiveSeriesModal(null)}
        onPlayEpisode={handleEpisodePlay}
      />
    </section>
  );
};
