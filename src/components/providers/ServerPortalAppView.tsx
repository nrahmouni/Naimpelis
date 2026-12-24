import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  Clapperboard,
  Film,
  FolderOpen,
  Globe,
  LayoutGrid,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Server,
  Tv,
  X,
} from 'lucide-react';
import {
  DEFAULT_PROVIDER_SUMMARIES,
  getPublicProviderSummaryById,
} from '../../config/publicProviderSummaries';
import { useXtreamProvidersCatalog } from '../../hooks/useXtreamProvidersCatalog';
import { useAppStore, type ServerPortalTab } from '../../store/useAppStore';
import type { AppLanguage, SpanishTdtChannel } from '../../types';
import type {
  ChinaSportCatalogResponse,
  ChinaSportRegionFilter,
  ProviderCategoryItem,
  ProviderLiveItem,
  ProviderMovieItem,
  ProviderSeriesEpisodeItem,
  ProviderSeriesInfoResult,
  ProviderSeriesItem,
} from '../../types/providers';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { PosterImage } from '../ui/PosterImage';
import { ProviderSeriesModal } from './ProviderSeriesModal';
import {
  filterChinaSportChannels,
  getChinaSportRegionLabel,
} from './providerDirectoryUtils';

const BATCH_SIZE = 48;
const SEARCH_DEBOUNCE_MS = 240;

type ProviderLangFilter = 'ALL' | 'ES' | 'VOSE' | 'LAT' | 'EN' | 'HK_TW';
type ProviderSortMode = 'quality' | 'castellano';

interface ServerOverviewData {
  providerId: string;
  providerName: string;
  accentColor: string;
  status: 'ready' | 'error';
  errorMessage?: string;
  syncedAt: number;
  counts: { live: number; movies: number; series: number };
  featuredLive: ProviderLiveItem[];
  featuredMovies: ProviderMovieItem[];
  featuredSeries: ProviderSeriesItem[];
  categories: {
    live: ProviderCategoryItem[];
    movies: ProviderCategoryItem[];
    series: ProviderCategoryItem[];
  };
}

interface ServerPortalAppViewProps {
  lang: AppLanguage;
  serverId: string;
  onSelectServer: (nextServerId: string) => void;
  externalSearchQuery?: string;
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

function scoreProviderQuality(name: string, categoryName: string): number {
  const hay = `${name} ${categoryName}`.toLowerCase();
  if (/\b(?:4k|uhd|2160p?|ultra\s*hd)\b/.test(hay)) return 400;
  if (/\b(?:1080p?|fhd|full\s*hd|hevc|bluray)\b/.test(hay)) return 300;
  if (/\b(?:720p?|hd\+)\b/.test(hay)) return 200;
  if (/\bhd\b/.test(hay)) return 160;
  if (/\b(?:sd|480p?|360p?)\b/.test(hay)) return 100;
  return 160;
}

function getProviderQualityTag(score: number): string {
  if (score >= 400) return '4K UHD';
  if (score >= 300) return '1080p';
  if (score >= 200) return '720p';
  if (score <= 100) return 'SD';
  return 'HD';
}

function getCardLangLabel(name: string, categoryName: string, langTag?: string): string {
  if (langTag) {
    const up = langTag.toUpperCase();
    if (up === 'HK' || up === 'TW') return up;
    if (up === 'ES' || up === 'CAT' || up === 'VOSE' || up === 'LAT' || up === 'EN' || up === 'ZH') return up;
  }
  const hay = `${name} ${categoryName}`.toLowerCase();
  if (/\b(?:vose|subtitul|sub\s*esp|dual\s*sub)\b/.test(hay)) return 'VOSE';
  if (/\b(?:hk|hong\s*kong|now\s*sports|tw|taiwan|taiwán|elta|hami|mod)\b/.test(hay)) return 'HK/TW';
  if (/\b(?:lat|latino|latin|mexico|méxico|argentina|colombia)\b/.test(hay)) return 'LAT';
  if (/\b(?:en|eng|english|uk|usa|us|sky\s*sports|tnt\s*sports|premier)\b/.test(hay)) return 'EN';
  return 'ES';
}

export const ServerPortalAppView: React.FC<ServerPortalAppViewProps> = ({
  lang,
  serverId,
  onSelectServer,
  externalSearchQuery = '',
  onPlayChannel,
  onPlayCustomUrl,
}) => {
  const serverTab = useAppStore((s) => s.serverTab);
  const setServerTab = useAppStore((s) => s.setServerTab);
  const {
    slots: providerSlots,
    orderedSlots,
    totals: catalogTotals,
    isSyncingAny,
    refreshAllProviders,
  } = useXtreamProvidersCatalog(true);

  const [overview, setOverview] = useState<ServerOverviewData | null>(null);
  const [overviewLoading, setOverviewLoading] = useState<boolean>(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [refreshSeq, setRefreshSeq] = useState<number>(0);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [langFilter, setLangFilter] = useState<ProviderLangFilter>('ALL');
  const [sortMode, setSortMode] = useState<ProviderSortMode>('quality');
  const [localSearch, setLocalSearch] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');
  const [visibleLimit, setVisibleLimit] = useState<number>(BATCH_SIZE);
  const [activeSeriesModal, setActiveSeriesModal] = useState<ProviderSeriesItem | null>(null);

  const [browseState, setBrowseState] = useState<{
    items: Array<ProviderLiveItem | ProviderMovieItem | ProviderSeriesItem>;
    total: number;
    categories: ProviderCategoryItem[];
    loading: boolean;
  }>({
    items: [],
    total: 0,
    categories: [],
    loading: false,
  });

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

  const [liveAltsPickerItem, setLiveAltsPickerItem] = useState<ProviderLiveItem | null>(null);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const lastBrowseKeyRef = useRef<string>('');
  const tabListRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const activeBtn = tabListRef.current?.querySelector('[aria-selected="true"]') as HTMLElement | null;
    activeBtn?.scrollIntoView?.({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [serverTab]);

  const dynamicServersList = useMemo(() => {
    if (orderedSlots.length > 0) {
      return orderedSlots.map((slot) => ({
        id: slot.providerId,
        name: slot.providerName,
        accentColor: slot.accentColor || '#7C3AED',
      }));
    }
    return DEFAULT_PROVIDER_SUMMARIES;
  }, [orderedSlots]);

  const serverMeta = useMemo(() => {
    if (serverId === 'all') {
      return { id: 'all', name: 'Catálogo Total', accentColor: '#7C3AED' };
    }
    const slot = providerSlots[serverId];
    if (slot) {
      return { id: slot.providerId, name: slot.providerName, accentColor: slot.accentColor || '#7C3AED' };
    }
    const found = getPublicProviderSummaryById(serverId);
    return found || { id: serverId, name: serverId, accentColor: '#7C3AED' };
  }, [serverId, providerSlots]);

  const effectiveSearchInput = localSearch || externalSearchQuery;

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQuery(effectiveSearchInput.trim().toLowerCase());
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [effectiveSearchInput]);

  // Reset filters cleanly whenever the active server switches
  useEffect(() => {
    setSelectedCategoryId('all');
    setLangFilter('ALL');
    setSortMode('quality');
    setLocalSearch('');
    setVisibleLimit(BATCH_SIZE);
    setBrowseState({ items: [], total: 0, categories: [], loading: false });
  }, [serverId]);

  useEffect(() => {
    setVisibleLimit(BATCH_SIZE);
  }, [serverId, serverTab, selectedCategoryId, langFilter, sortMode, debouncedQuery]);

  // When search is entered while on Inicio, jump into a browsable tab automatically
  useEffect(() => {
    if (externalSearchQuery.trim() && serverTab === 'overview') {
      setServerTab('movies');
    }
  }, [externalSearchQuery, serverTab, setServerTab]);

  // Load this specific server overview lazily on demand
  useEffect(() => {
    const ctrl = new AbortController();
    const forceRefresh = refreshSeq > 0;
    setOverviewLoading(true);
    setOverviewError(null);

    const url = `/api/providers/server-overview/${encodeURIComponent(serverId)}${
      forceRefresh ? '?refresh=1' : ''
    }`;

    fetch(url, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (ctrl.signal.aborted) return;
        const ov = json?.overview as ServerOverviewData | undefined;
        if (!json?.success || !ov) {
          setOverview(null);
          setOverviewError(
            pickLang(lang, {
              es: 'No se pudo conectar con el servidor.',
              ca: 'No s’ha pogut connectar amb el servidor.',
              en: 'Could not reach this server.',
            })
          );
          return;
        }
        setOverview(ov);
        if (ov.status === 'error') {
          setOverviewError(
            ov.errorMessage ||
              pickLang(lang, {
                es: 'El servidor no respondió a tiempo.',
                ca: 'El servidor no ha respost a temps.',
                en: 'Server did not respond in time.',
              })
          );
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) {
          setOverviewError(
            pickLang(lang, {
              es: 'Error de conexión al sincronizar el servidor.',
              ca: 'Error de connexió en sincronitzar el servidor.',
              en: 'Connection error while syncing server.',
            })
          );
        }
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setOverviewLoading(false);
      });

    return () => ctrl.abort();
  }, [serverId, refreshSeq, lang]);

  // Load CHINA SPORT unified catalog (Hong Kong, Taiwán & China) when on china_sport tab
  useEffect(() => {
    if (serverTab !== 'china_sport' && chinaSportState.channels.length > 0 && refreshSeq === 0) {
      return;
    }
    const ctrl = new AbortController();
    if (serverTab === 'china_sport') {
      setChinaSportState((prev) => ({ ...prev, loading: true }));
    }
    fetch('/api/providers/china-sport', { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: ChinaSportCatalogResponse | null) => {
        if (ctrl.signal.aborted || !json?.success) return;
        setChinaSportState({
          channels: Array.isArray(json.channels) ? json.channels : [],
          counts: json.counts || {
            all: Array.isArray(json.channels) ? json.channels.length : 0,
            hk: 0,
            tw: 0,
            cn: 0,
          },
          loading: false,
        });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) {
          setChinaSportState((prev) => ({ ...prev, loading: false }));
        }
      });
    return () => ctrl.abort();
  }, [serverTab, refreshSeq]);

  // Browse full sorted/filtered items whenever viewing live / movies / series
  useEffect(() => {
    if (serverTab === 'overview' || serverTab === 'china_sport') return;

    const ctrl = new AbortController();
    const browseKey = `${serverId}|${serverTab}|${selectedCategoryId}|${langFilter}|${sortMode}|${debouncedQuery}|${refreshSeq}`;
    const isSameKey = lastBrowseKeyRef.current === browseKey;
    lastBrowseKeyRef.current = browseKey;
    const isAppend = isSameKey && visibleLimit > BATCH_SIZE;
    const offset = isAppend ? Math.max(0, visibleLimit - BATCH_SIZE) : 0;
    const limit = isAppend ? BATCH_SIZE : Math.min(120, Math.max(BATCH_SIZE, visibleLimit));

    setBrowseState((prev) => ({ ...prev, loading: true }));

    const params = new URLSearchParams({
      scope: serverId,
      tab: serverTab,
      q: debouncedQuery,
      category: selectedCategoryId,
      lang: langFilter,
      sort: sortMode,
      offset: String(offset),
      limit: String(limit),
      ...(serverTab === 'live' ? { grouped: '1' } : {}),
    });

    fetch(`/api/providers/browse?${params.toString()}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!json?.success || ctrl.signal.aborted) return;
        const incoming: Array<ProviderLiveItem | ProviderMovieItem | ProviderSeriesItem> =
          Array.isArray(json.items) ? json.items : [];
        const incomingCats: ProviderCategoryItem[] = Array.isArray(json.categories)
          ? json.categories
          : [];
        const total = Number(json.total || 0);

        setBrowseState((prev) => {
          if (isAppend && prev.items.length > 0) {
            const seen = new Set(prev.items.map((x) => x.id));
            return {
              items: [...prev.items, ...incoming.filter((x) => !seen.has(x.id))],
              total,
              categories: incomingCats.length > 0 ? incomingCats : prev.categories,
              loading: false,
            };
          }
          return {
            items: incoming,
            total,
            categories: incomingCats,
            loading: false,
          };
        });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) {
          setBrowseState((prev) => ({ ...prev, loading: false }));
        }
      });

    return () => ctrl.abort();
  }, [
    serverId,
    serverTab,
    selectedCategoryId,
    langFilter,
    sortMode,
    debouncedQuery,
    visibleLimit,
    refreshSeq,
  ]);

  // Infinite scroll sentinel inside catalog tabs
  useEffect(() => {
    if (serverTab === 'overview' || serverTab === 'china_sport') return;
    const el = sentinelRef.current;
    if (!el || visibleLimit >= browseState.total) return;
    if (typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleLimit((prev) => Math.min(browseState.total, prev + BATCH_SIZE));
        }
      },
      { rootMargin: '320px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [serverTab, visibleLimit, browseState.total]);

  const handlePlayLive = useCallback(
    (item: ProviderLiveItem, preferredUrl?: string) => {
      triggerHaptic('medium');
      const allSources = [
        {
          id: `${item.id}-hls`,
          label: `${item.providerName} · ${item.qualityTag || item.categoryName || 'HD'}`,
          lang: item.langTag || 'ES',
          quality: item.qualityTag || undefined,
          sourceUrl: item.playbackUrl,
          resolverType: 'tdt_hls' as const,
        },
        ...(item.alternatives || []).map((alt, idx) => ({
          id: alt.id || `${item.id}-alt-${idx + 1}`,
          label: `${alt.providerName} · ${alt.qualityTag || alt.categoryName || 'HD'}`,
          lang: alt.langTag || item.langTag || 'ES',
          quality: alt.qualityTag || item.qualityTag || undefined,
          sourceUrl: alt.playbackUrl,
          resolverType: 'tdt_hls' as const,
        })),
      ];
      const seen = new Set<string>();
      const deduped = allSources.filter((src) => {
        if (!src.sourceUrl || seen.has(src.sourceUrl)) return false;
        seen.add(src.sourceUrl);
        return true;
      });
      if (preferredUrl) {
        deduped.sort((a, b) => (a.sourceUrl === preferredUrl ? -1 : b.sourceUrl === preferredUrl ? 1 : 0));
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
        brandTone: serverMeta.accentColor || '#9146FF',
        logoUrl: item.logo || undefined,
        channels: deduped,
      };
      onPlayChannel(channelPayload);
    },
    [onPlayChannel, serverMeta.accentColor]
  );

  const handlePlayMovie = useCallback(
    (item: ProviderMovieItem) => {
      triggerHaptic('medium');
      onPlayCustomUrl?.(item.playbackUrl, {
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
    },
    [onPlayCustomUrl]
  );

  const handlePlaySeriesEpisode = useCallback(
    (
      ep: ProviderSeriesEpisodeItem,
      series: ProviderSeriesItem,
      info?: ProviderSeriesInfoResult
    ) => {
      triggerHaptic('medium');
      setActiveSeriesModal(null);
      const seasonEpisodes = info?.episodesBySeason[String(ep.season)] || [];
      onPlayCustomUrl?.(ep.playbackUrl, {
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
    },
    [onPlayCustomUrl]
  );

  const jumpToCategory = (
    tab: Exclude<ServerPortalTab, 'overview' | 'china_sport'>,
    categoryId: string
  ) => {
    triggerHaptic('light');
    setSelectedCategoryId(categoryId);
    setServerTab(tab);
  };

  const handleTabSwitch = (nextTab: ServerPortalTab) => {
    if (nextTab === serverTab) return;
    triggerHaptic('light');
    setSelectedCategoryId('all');
    setServerTab(nextTab);
  };

  const filteredChinaSport = useMemo(
    () => filterChinaSportChannels(chinaSportState.channels, chinaSportRegion, debouncedQuery),
    [chinaSportState.channels, chinaSportRegion, debouncedQuery]
  );

  const slotCounts =
    serverId === 'all'
      ? {
          live: catalogTotals.totalLive,
          movies: catalogTotals.totalMovies,
          series: catalogTotals.totalSeries,
        }
      : providerSlots[serverId]?.data?.status === 'ready'
      ? providerSlots[serverId].data!.counts
      : null;
  const counts = overview?.counts || slotCounts || { live: 0, movies: 0, series: 0 };
  const activeTabCategories = useMemo(() => {
    if (browseState.categories.length > 0) return browseState.categories;
    if (!overview) return [];
    if (serverTab === 'live') return overview.categories.live;
    if (serverTab === 'movies') return overview.categories.movies;
    if (serverTab === 'series') return overview.categories.series;
    return [];
  }, [browseState.categories, overview, serverTab]);

  return (
    <div className="space-y-4">
      {/* QUICK SERVER SWITCHER STRIP */}
      <nav
        aria-label={pickLang(lang, {
          es: 'Cambiar de servidor',
          ca: 'Canviar de servidor',
          en: 'Switch server',
        })}
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
      >
        {dynamicServersList.map((srv) => {
          const isCurrent = serverId === srv.id;
          const srvSlot = providerSlots[srv.id]?.data;
          const srvTotal =
            srvSlot?.status === 'ready'
              ? srvSlot.counts.live + srvSlot.counts.movies + srvSlot.counts.series
              : 0;
          return (
            <button
              key={srv.id}
              type="button"
              onClick={() => {
                if (srv.id === serverId) return;
                triggerHaptic('light');
                onSelectServer(srv.id);
              }}
              className={`min-h-10 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isCurrent
                  ? 'bg-[#14141C] text-white border-white/30'
                  : 'bg-[#0D0D12] text-zinc-400 border-white/[0.07] hover:text-white hover:border-white/20'
              }`}
              style={isCurrent ? { borderColor: `${srv.accentColor}99` } : undefined}
            >
              <Server className="w-3.5 h-3.5 shrink-0" style={{ color: srv.accentColor }} aria-hidden="true" />
              <span>{srv.name}</span>
              {srvTotal > 0 && (
                <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                  ({srvTotal.toLocaleString('es-ES')})
                </span>
              )}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            if (serverId === 'all') return;
            triggerHaptic('light');
            onSelectServer('all');
          }}
          className={`min-h-10 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            serverId === 'all'
              ? 'bg-[#7C3AED]/20 text-white border-[#7C3AED]/70'
              : 'bg-[#0D0D12] text-zinc-400 border-white/[0.07] hover:text-white hover:border-white/20'
          }`}
        >
          <span>Catálogo Total</span>
          {catalogTotals.readyCount > 0 && (
            <span className="font-mono text-[10px] text-[#C4A7FF] tabular-nums">
              ({(catalogTotals.totalLive + catalogTotals.totalMovies + catalogTotals.totalSeries).toLocaleString('es-ES')})
            </span>
          )}
        </button>
      </nav>

      {/* DEDICATED MINI-APP HERO & SEGMENTED NAVIGATION */}
      <section className="rounded-2xl bg-[#0D0D12] border border-white/[0.08] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0"
              style={{
                backgroundColor: `${serverMeta.accentColor}1C`,
                borderColor: `${serverMeta.accentColor}50`,
                color: serverMeta.accentColor,
              }}
            >
              <Server className="w-5 h-5" />
            </span>

            <div className="min-w-0">
              <h1 className="font-display font-bold text-lg sm:text-xl text-white truncate tracking-tight">
                {overview?.providerName || serverMeta.name}
              </h1>
              <p className="text-xs text-zinc-400 tabular-nums mt-0.5">
                {overviewLoading && !overview && !slotCounts ? (
                  <span>
                    {pickLang(lang, {
                      es: 'Sincronizando servidor bajo demanda...',
                      ca: 'Sincronitzant servidor sota demanda...',
                      en: 'Syncing server on demand...',
                    })}
                  </span>
                ) : (
                  <>
                    <span>{counts.live.toLocaleString('es-ES')} TV</span>
                    <span className="mx-1.5 text-zinc-600" aria-hidden="true">
                      ·
                    </span>
                    <span>{counts.movies.toLocaleString('es-ES')} Películas</span>
                    <span className="mx-1.5 text-zinc-600" aria-hidden="true">
                      ·
                    </span>
                    <span>{counts.series.toLocaleString('es-ES')} Series</span>
                  </>
                )}
              </p>
              {catalogTotals.readyCount > 0 && (
                <p className="text-[11px] text-zinc-500 tabular-nums mt-0.5">
                  Catálogo Total ({catalogTotals.readyCount}/{catalogTotals.totalProviders} activos):{' '}
                  {catalogTotals.totalLive.toLocaleString('es-ES')} TV ·{' '}
                  {catalogTotals.totalMovies.toLocaleString('es-ES')} Cine ·{' '}
                  {catalogTotals.totalSeries.toLocaleString('es-ES')} Series
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setRefreshSeq((n) => n + 1);
              refreshAllProviders();
            }}
            disabled={overviewLoading || isSyncingAny}
            className="min-h-10 px-3.5 rounded-xl bg-black hover:bg-white/[0.06] border border-white/[0.08] text-xs font-semibold text-zinc-200 inline-flex items-center gap-2 self-start sm:self-auto cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${overviewLoading || isSyncingAny ? 'animate-spin' : ''}`}
              style={{ color: serverMeta.accentColor }}
            />
            <span>Sincronizar</span>
          </button>
        </div>

        {/* APP SECTION TABS */}
        <div
          ref={tabListRef}
          role="tablist"
          aria-label="Secciones del servidor"
          className="flex items-center gap-1 p-1 rounded-xl bg-black border border-white/[0.08] overflow-x-auto no-scrollbar"
        >
          <button
            type="button"
            role="tab"
            aria-selected={serverTab === 'overview'}
            onClick={() => handleTabSwitch('overview')}
            className={`min-h-10 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              serverTab === 'overview'
                ? 'bg-[#7C3AED] text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Inicio</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={serverTab === 'live'}
            onClick={() => handleTabSwitch('live')}
            className={`min-h-10 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              serverTab === 'live'
                ? 'bg-[#7C3AED] text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Tv className="w-3.5 h-3.5" />
            <span>TV en Vivo</span>
            <span className="font-mono text-[11px] opacity-80 tabular-nums">
              {counts.live.toLocaleString('es-ES')}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={serverTab === 'movies'}
            onClick={() => handleTabSwitch('movies')}
            className={`min-h-10 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              serverTab === 'movies'
                ? 'bg-[#7C3AED] text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>Películas</span>
            <span className="font-mono text-[11px] opacity-80 tabular-nums">
              {counts.movies.toLocaleString('es-ES')}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={serverTab === 'series'}
            onClick={() => handleTabSwitch('series')}
            className={`min-h-10 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              serverTab === 'series'
                ? 'bg-[#7C3AED] text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Clapperboard className="w-3.5 h-3.5" />
            <span>Series</span>
            <span className="font-mono text-[11px] opacity-80 tabular-nums">
              {counts.series.toLocaleString('es-ES')}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            data-testid="tab-china-sport"
            aria-selected={serverTab === 'china_sport'}
            onClick={() => handleTabSwitch('china_sport')}
            className={`min-h-10 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              serverTab === 'china_sport'
                ? 'bg-red-600 text-white'
                : 'text-red-300 hover:text-white'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>CHINA SPORT</span>
            {chinaSportState.counts.all > 0 && (
              <span className="font-mono text-[11px] opacity-85 tabular-nums">
                {chinaSportState.counts.all}
              </span>
            )}
          </button>
        </div>
      </section>

      {/* OVERVIEW / HOME INSIDE THIS SERVER MINI-APP */}
      {serverTab === 'overview' && (
        <div className="space-y-6">
          {overviewLoading && !overview ? (
            <div className="rounded-2xl bg-[#0D0D12] border border-white/[0.08] py-12 px-4 flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#A78BFA]" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">
                  Conectando con {serverMeta.name}
                </p>
                <p className="text-xs text-zinc-400">
                  Cargando canales, películas y series ordenados por categoría...
                </p>
              </div>
            </div>
          ) : overviewError && overview?.status !== 'ready' ? (
            <div className="rounded-2xl bg-[#0D0D12] border border-white/[0.08] py-10 px-4 flex flex-col items-center justify-center gap-3 text-center">
              <p className="text-sm font-semibold text-white">{overviewError}</p>
              <button
                type="button"
                onClick={() => setRefreshSeq((n) => n + 1)}
                className="min-h-10 px-4 rounded-xl bg-[#7C3AED] hover:bg-[#8B5CF6] text-xs font-semibold text-white cursor-pointer"
              >
                Reintentar conexión
              </button>
            </div>
          ) : overview ? (
            <>
              {/* ORGANIZED CATEGORY DIRECTORY BY CONTENT TYPE */}
              {(overview.categories.live.length > 0 ||
                overview.categories.movies.length > 0 ||
                overview.categories.series.length > 0) && (
                <section className="rounded-2xl bg-[#0D0D12] border border-white/[0.08] p-4 sm:p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display font-bold text-sm sm:text-base text-white flex items-center gap-2">
                      <FolderOpen className="w-4 h-4 text-[#A78BFA]" />
                      <span>Directorio por categorías</span>
                    </h2>
                    <span className="text-xs text-zinc-400 tabular-nums">
                      Pulsa una categoría para filtrarla
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5 divide-y md:divide-y-0 md:divide-x divide-white/[0.06]">
                    {(
                      [
                        {
                          tab: 'live' as const,
                          title: 'TV en Vivo',
                          cats: overview.categories.live.slice(0, 10),
                        },
                        {
                          tab: 'movies' as const,
                          title: 'Películas',
                          cats: overview.categories.movies.slice(0, 10),
                        },
                        {
                          tab: 'series' as const,
                          title: 'Series',
                          cats: overview.categories.series.slice(0, 10),
                        },
                      ] as const
                    ).map((col, idx) => (
                      <div
                        key={col.tab}
                        className={`${idx > 0 ? 'pt-4 md:pt-0 md:pl-5' : ''} space-y-2`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs font-bold text-zinc-300">{col.title}</h3>
                          <button
                            type="button"
                            onClick={() => handleTabSwitch(col.tab)}
                            className="text-[11px] font-semibold text-[#C4A7FF] hover:text-white cursor-pointer"
                          >
                            Ver todas
                          </button>
                        </div>
                        {col.cats.length > 0 ? (
                          <div className="space-y-1">
                            {col.cats.map((cat) => (
                              <button
                                key={`${col.tab}-${cat.id}`}
                                type="button"
                                onClick={() => jumpToCategory(col.tab, cat.id)}
                                className="w-full min-h-9 px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] flex items-center justify-between gap-2 text-left cursor-pointer transition-colors group"
                              >
                                <span className="text-xs text-zinc-200 group-hover:text-white truncate">
                                  {cat.name}
                                </span>
                                {typeof cat.count === 'number' && cat.count > 0 && (
                                  <span className="text-[11px] font-mono text-zinc-400 tabular-nums shrink-0">
                                    {cat.count.toLocaleString('es-ES')}
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-zinc-500 py-2">Sin categorías</p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* FEATURED LIVE CHANNELS RAIL */}
              {overview.featuredLive.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display font-bold text-sm sm:text-base text-white">
                      TV en Directo destacada
                    </h2>
                    <button
                      type="button"
                      onClick={() => handleTabSwitch('live')}
                      className="min-h-10 px-2.5 rounded-xl text-xs font-semibold text-[#C4A7FF] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Ver {counts.live.toLocaleString('es-ES')}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="streamvid-rail no-scrollbar">
                    {overview.featuredLive.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handlePlayLive(item)}
                        className="scroll-snap-item w-[210px] sm:w-[230px] rounded-2xl bg-[#0D0D12] border border-white/[0.08] hover:border-[#7C3AED]/60 overflow-hidden text-left group shrink-0 cursor-pointer active:scale-[0.98] transition-all flex flex-col"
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
                          <span className="absolute right-2 bottom-2 w-8 h-8 rounded-full bg-black/75 border border-white/15 flex items-center justify-center text-white group-hover:bg-[#7C3AED] group-hover:border-[#7C3AED] transition-colors">
                            <Play className="w-3.5 h-3.5 fill-current" />
                          </span>
                        </div>
                        <div className="p-2.5 space-y-0.5 min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{item.name}</p>
                          <p className="text-[11px] text-zinc-400 truncate tabular-nums">
                            <span className="text-amber-300 font-semibold">
                              {item.qualityTag || getProviderQualityTag(scoreProviderQuality(item.name, item.categoryName))}
                            </span>{' '}
                            · <span className="text-[#C4A7FF] font-semibold">{getCardLangLabel(item.name, item.categoryName, item.langTag)}</span>{' '}
                            · {item.categoryName}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* FEATURED MOVIES RAIL */}
              {overview.featuredMovies.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display font-bold text-sm sm:text-base text-white">
                      Películas 4K y Estrenos
                    </h2>
                    <button
                      type="button"
                      onClick={() => handleTabSwitch('movies')}
                      className="min-h-10 px-2.5 rounded-xl text-xs font-semibold text-[#C4A7FF] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Ver {counts.movies.toLocaleString('es-ES')}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="streamvid-rail no-scrollbar">
                    {overview.featuredMovies.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handlePlayMovie(item)}
                        className="scroll-snap-item w-[140px] sm:w-[158px] rounded-2xl bg-[#0D0D12] border border-white/[0.08] hover:border-[#7C3AED]/60 overflow-hidden text-left group shrink-0 cursor-pointer active:scale-[0.98] transition-all flex flex-col"
                      >
                        <div className="relative w-full">
                          <PosterImage
                            src={item.poster}
                            alt={item.name}
                            aspect="poster"
                            fallbackTitle={item.name}
                            fallbackIcon={<Film className="w-4 h-4" />}
                          />
                          <span className="absolute right-2 bottom-2 w-8 h-8 rounded-full bg-black/75 border border-white/15 flex items-center justify-center text-white group-hover:bg-[#7C3AED] group-hover:border-[#7C3AED] transition-colors">
                            <Play className="w-3.5 h-3.5 fill-current" />
                          </span>
                        </div>
                        <div className="p-2.5 space-y-0.5 min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{item.name}</p>
                          <p className="text-[11px] text-zinc-400 truncate tabular-nums">
                            <span className="text-amber-300 font-semibold">
                              {item.qualityTag || getProviderQualityTag(scoreProviderQuality(item.name, item.categoryName))}
                            </span>{' '}
                            · <span className="text-[#C4A7FF] font-semibold">{getCardLangLabel(item.name, item.categoryName, item.langTag)}</span>{' '}
                            · {item.categoryName}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* FEATURED SERIES RAIL */}
              {overview.featuredSeries.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display font-bold text-sm sm:text-base text-white">
                      Series populares
                    </h2>
                    <button
                      type="button"
                      onClick={() => handleTabSwitch('series')}
                      className="min-h-10 px-2.5 rounded-xl text-xs font-semibold text-[#C4A7FF] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Ver {counts.series.toLocaleString('es-ES')}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="streamvid-rail no-scrollbar">
                    {overview.featuredSeries.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setActiveSeriesModal(item);
                        }}
                        className="scroll-snap-item w-[140px] sm:w-[158px] rounded-2xl bg-[#0D0D12] border border-white/[0.08] hover:border-[#7C3AED]/60 overflow-hidden text-left group shrink-0 cursor-pointer active:scale-[0.98] transition-all flex flex-col"
                      >
                        <div className="relative w-full">
                          <PosterImage
                            src={item.poster}
                            alt={item.name}
                            aspect="poster"
                            fallbackTitle={item.name}
                            fallbackIcon={<Clapperboard className="w-4 h-4" />}
                          />
                          <span className="absolute right-2 bottom-2 w-8 h-8 rounded-full bg-black/75 border border-white/15 flex items-center justify-center text-white group-hover:bg-[#7C3AED] group-hover:border-[#7C3AED] transition-colors">
                            <Play className="w-3.5 h-3.5 fill-current" />
                          </span>
                        </div>
                        <div className="p-2.5 space-y-0.5 min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{item.name}</p>
                          <p className="text-[11px] text-zinc-400 truncate tabular-nums">
                            <span className="text-amber-300 font-semibold">
                              {item.qualityTag || getProviderQualityTag(scoreProviderQuality(item.name, item.categoryName))}
                            </span>{' '}
                            · <span className="text-[#C4A7FF] font-semibold">{getCardLangLabel(item.name, item.categoryName, item.langTag)}</span>{' '}
                            · {item.categoryName}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          ) : null}
        </div>
      )}

      {/* DEDICATED CHINA SPORT VIEW (HONG KONG · TAIWÁN · CHINA) */}
      {serverTab === 'china_sport' && (
        <section className="space-y-4 rounded-2xl bg-[#0D0D12] border border-white/[0.08] p-4 sm:p-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
                <Globe className="w-4 h-4 text-red-400" />
                <span>CHINA SPORT · Hong Kong, Taiwán y China</span>
              </h2>
              <p className="text-xs text-zinc-400">
                Now TV (Now Sports), Now Player, beIN SPORTS HK, DAZN Taiwán, ELTA Sports 1–4, ELTA TV, Hami Video, MOD y canales chinos.
              </p>
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Buscar Now Sports, ELTA, Hami, CCTV..."
                aria-label="Buscar en CHINA SPORT"
                className="w-full min-h-11 pl-10 pr-9 rounded-xl bg-black border border-white/[0.08] focus:border-red-500 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none"
              />
              {localSearch && (
                <button
                  type="button"
                  onClick={() => setLocalSearch('')}
                  aria-label="Limpiar búsqueda"
                  className="w-8 h-8 rounded-lg text-zinc-400 hover:text-white flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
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
                onClick={() => {
                  triggerHaptic('light');
                  setChinaSportRegion(rg.id);
                }}
                className={`min-h-9 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  chinaSportRegion === rg.id
                    ? 'bg-red-600 text-white'
                    : 'bg-black border border-white/[0.08] text-zinc-300 hover:text-white'
                }`}
              >
                {rg.label}
              </button>
            ))}
          </div>

          {chinaSportState.loading && filteredChinaSport.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-5 h-5 animate-spin text-red-400" />
              <span>Cargando canales de Hong Kong, Taiwán y China...</span>
            </div>
          ) : filteredChinaSport.length > 0 ? (
            <div
              data-testid="china-sport-grid"
              className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3"
            >
              {filteredChinaSport.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  disabled={!ch.channels.some(t => t.sourceUrl)}
                  onClick={() => {
                    triggerHaptic('medium');
                    onPlayChannel(ch);
                  }}
                  className="rounded-2xl bg-black border border-white/[0.08] hover:border-red-500/60 p-3 text-left group cursor-pointer active:scale-[0.98] transition-all flex items-center gap-3"
                >
                  <div
                    className="w-12 h-12 rounded-xl border border-white/[0.08] flex items-center justify-center shrink-0 overflow-hidden font-mono font-bold text-[11px] text-white"
                    style={{ backgroundColor: `${ch.brandTone || '#DC2626'}22` }}
                  >
                    {ch.logoUrl ? (
                      <img
                        src={ch.logoUrl}
                        alt={ch.name}
                        className="w-full h-full object-contain p-1"
                        loading="lazy"
                      />
                    ) : (
                      <span>{ch.shortMark || 'CS'}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-xs sm:text-[13px] font-bold text-white truncate">{ch.name}</p>
                    <p className="text-[11px] text-zinc-400 truncate">
                      <span className="text-red-300 font-semibold">
                        {getChinaSportRegionLabel(ch.countryCode)}
                      </span>{' '}
                      · {ch.quality || 'HD'} ·{' '}
                      {ch.channels.some(t => t.sourceUrl)
                        ? `${ch.channels.length} ${ch.channels.length === 1 ? 'señal' : 'señales'}`
                        : 'Sin fuentes configuradas'}
                    </p>
                    <p className="text-[10px] text-zinc-500 truncate">{ch.description}</p>
                  </div>
                  {ch.channels.some(t => t.sourceUrl) && <span className="w-8 h-8 rounded-full bg-white/[0.06] group-hover:bg-red-600 text-zinc-300 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                    <Play className="w-3.5 h-3.5 fill-current" />
                  </span>}
                </button>
              ))}
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-zinc-400">
              No hay canales de CHINA SPORT que coincidan con «{debouncedQuery || chinaSportRegion}».
            </div>
          )}
        </section>
      )}

      {/* FULL ORGANIZED CATALOG VIEW (LIVE / MOVIES / SERIES) */}
      {serverTab !== 'overview' && serverTab !== 'china_sport' && (
        <section className="space-y-4 rounded-2xl bg-[#0D0D12] border border-white/[0.08] p-4 sm:p-5">
          {/* SEARCH + CATEGORY SELECT */}
          <div className="flex flex-col md:flex-row md:items-center gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder={`Buscar en ${serverMeta.name}...`}
                aria-label={`Buscar en ${serverMeta.name}`}
                className="w-full min-h-11 pl-10 pr-9 rounded-xl bg-black border border-white/[0.08] focus:border-[#7C3AED] text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none"
              />
              {localSearch && (
                <button
                  type="button"
                  onClick={() => setLocalSearch('')}
                  aria-label="Limpiar búsqueda"
                  className="w-8 h-8 rounded-lg text-zinc-400 hover:text-white flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {activeTabCategories.length > 0 && (
              <select
                value={selectedCategoryId}
                onChange={(e) => setSelectedCategoryId(e.target.value)}
                aria-label="Filtrar por categoría"
                className="min-h-11 px-3 rounded-xl bg-black border border-white/[0.08] focus:border-[#7C3AED] text-xs font-medium text-zinc-200 focus:outline-none max-w-full md:max-w-[260px] shrink-0 cursor-pointer"
              >
                <option value="all">Todas las categorías ({activeTabCategories.length})</option>
                {activeTabCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                    {typeof cat.count === 'number' && cat.count > 0 ? ` (${cat.count})` : ''}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* SCROLLABLE ORGANIZED CATEGORY STRIP */}
          {activeTabCategories.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedCategoryId('all')}
                className={`min-h-9 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  selectedCategoryId === 'all'
                    ? 'bg-[#7C3AED] text-white'
                    : 'bg-black border border-white/[0.07] text-zinc-300 hover:text-white'
                }`}
              >
                Todas
              </button>
              {activeTabCategories.slice(0, 24).map((cat) => (
                <button
                  key={`pill-${cat.id}`}
                  type="button"
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`min-h-9 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors tabular-nums ${
                    selectedCategoryId === cat.id
                      ? 'bg-[#7C3AED] text-white'
                      : 'bg-black border border-white/[0.07] text-zinc-300 hover:text-white'
                  }`}
                >
                  {cat.name}
                  {typeof cat.count === 'number' && cat.count > 0
                    ? ` · ${cat.count.toLocaleString('es-ES')}`
                    : ''}
                </button>
              ))}
            </div>
          )}

          {/* LANGUAGE + SORT TOOLBAR */}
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
                  className={`min-h-9 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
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
                className={`min-h-8 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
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
                className={`min-h-8 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  sortMode === 'castellano'
                    ? 'bg-[#7C3AED]/30 text-[#DDD6FE]'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Castellano primero
              </button>
            </div>
          </div>

          <div className="text-xs text-zinc-400 tabular-nums">
            Mostrando {Math.min(browseState.items.length, browseState.total).toLocaleString('es-ES')} de{' '}
            {browseState.total.toLocaleString('es-ES')} resultados
          </div>

          {browseState.items.length > 0 ? (
            <div className="space-y-4">
              {serverTab === 'live' && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                  {(browseState.items as ProviderLiveItem[]).map((item) => {
                    const altCount = item.alternatives?.length || 0;
                    return (
                      <div
                        key={item.id}
                        className="rounded-2xl bg-black border border-white/[0.08] hover:border-[#9146FF]/60 overflow-hidden text-left group transition-all flex flex-col"
                      >
                        <button
                          type="button"
                          onClick={() => handlePlayLive(item)}
                          className="text-left cursor-pointer active:scale-[0.98] transition-transform flex-1 flex flex-col"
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
                            <span className="absolute right-2 bottom-2 w-8 h-8 rounded-full bg-black/75 border border-white/15 flex items-center justify-center text-white opacity-90 group-hover:bg-[#9146FF] group-hover:border-[#9146FF] transition-colors">
                              <Play className="w-3.5 h-3.5 fill-current" />
                            </span>
                          </div>
                          <div className="p-2.5 space-y-0.5 min-w-0">
                            <p className="text-xs font-semibold text-white truncate">{item.name}</p>
                            <p className="text-[11px] text-zinc-400 truncate tabular-nums">
                              <span className="text-amber-300 font-semibold">
                                {item.qualityTag || getProviderQualityTag(scoreProviderQuality(item.name, item.categoryName))}
                              </span>{' '}
                              · <span className="text-zinc-200 font-semibold">{getCardLangLabel(item.name, item.categoryName, item.langTag)}</span>{' '}
                              · {item.categoryName}
                            </p>
                          </div>
                        </button>
                        {altCount > 0 && (
                          <div className="px-2.5 pb-2.5 pt-0.5">
                            <button
                              type="button"
                              onClick={() => setLiveAltsPickerItem(item)}
                              className="w-full min-h-[34px] px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] text-[11px] font-semibold text-zinc-200 flex items-center justify-between gap-1.5 cursor-pointer transition-colors"
                            >
                              <span>Alternativas ({altCount})</span>
                              <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {serverTab === 'movies' && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                  {(browseState.items as ProviderMovieItem[]).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handlePlayMovie(item)}
                      className="rounded-2xl bg-black border border-white/[0.08] hover:border-[#7C3AED]/60 overflow-hidden text-left group cursor-pointer active:scale-[0.98] transition-all flex flex-col"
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
                        <p className="text-xs font-semibold text-white truncate">{item.name}</p>
                        <p className="text-[11px] text-zinc-400 truncate tabular-nums">
                          <span className="text-amber-300 font-semibold">
                            {item.qualityTag || getProviderQualityTag(scoreProviderQuality(item.name, item.categoryName))}
                          </span>{' '}
                          · <span className="text-[#C4A7FF] font-semibold">{getCardLangLabel(item.name, item.categoryName, item.langTag)}</span>{' '}
                          · {item.categoryName}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {serverTab === 'series' && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                  {(browseState.items as ProviderSeriesItem[]).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setActiveSeriesModal(item);
                      }}
                      className="rounded-2xl bg-black border border-white/[0.08] hover:border-[#7C3AED]/60 overflow-hidden text-left group cursor-pointer active:scale-[0.98] transition-all flex flex-col"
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
                        <p className="text-xs font-semibold text-white truncate">{item.name}</p>
                        <p className="text-[11px] text-zinc-400 truncate tabular-nums">
                          <span className="text-amber-300 font-semibold">
                            {item.qualityTag || getProviderQualityTag(scoreProviderQuality(item.name, item.categoryName))}
                          </span>{' '}
                          · <span className="text-[#C4A7FF] font-semibold">{getCardLangLabel(item.name, item.categoryName, item.langTag)}</span>{' '}
                          · {item.categoryName}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {visibleLimit < browseState.total && (
                <div ref={sentinelRef} className="py-3 flex justify-center">
                  <button
                    type="button"
                    onClick={() =>
                      setVisibleLimit((prev) => Math.min(browseState.total, prev + BATCH_SIZE))
                    }
                    className="min-h-10 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-zinc-200 cursor-pointer"
                  >
                    Cargar {Math.min(BATCH_SIZE, browseState.total - visibleLimit)} más
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-zinc-400 flex flex-col items-center gap-2">
              {browseState.loading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin text-[#A78BFA]" />
                  <span>Cargando catálogo de {serverMeta.name}...</span>
                </>
              ) : (
                <div className="space-y-2">
                  <p>No hay contenido que coincida con el filtro actual.</p>
                  {(selectedCategoryId !== 'all' || langFilter !== 'ALL' || debouncedQuery) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategoryId('all');
                        setLangFilter('ALL');
                        setLocalSearch('');
                      }}
                      className="min-h-9 px-3.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-semibold text-white cursor-pointer"
                    >
                      Restablecer filtros
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <ProviderSeriesModal
        series={activeSeriesModal}
        onClose={() => setActiveSeriesModal(null)}
        onPlayEpisode={handlePlaySeriesEpisode}
      />

      {liveAltsPickerItem && (
        <div
          className="fixed inset-0 z-[10060] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setLiveAltsPickerItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#0D0D12] border border-white/[0.12] p-4 sm:p-5 space-y-3 max-h-[75dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-[#9146FF]">
                  Multi-Servidor
                </p>
                <h3 className="font-display font-bold text-base text-white truncate">
                  {liveAltsPickerItem.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLiveAltsPickerItem(null)}
                className="min-h-10 min-w-10 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white flex items-center justify-center cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  const chosen = liveAltsPickerItem;
                  setLiveAltsPickerItem(null);
                  handlePlayLive(chosen, chosen.playbackUrl);
                }}
                className="w-full min-h-[48px] px-3.5 py-2.5 rounded-2xl bg-[#9146FF]/15 hover:bg-[#9146FF]/25 border border-[#9146FF]/45 text-left flex items-center justify-between gap-2 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    Principal · {liveAltsPickerItem.providerName}
                  </div>
                  <div className="text-[11px] text-zinc-300 truncate">
                    {liveAltsPickerItem.qualityTag || 'HD'} · {liveAltsPickerItem.langTag || 'ES'} · {liveAltsPickerItem.categoryName}
                  </div>
                </div>
                <Play className="w-4 h-4 text-[#9146FF] fill-current shrink-0" />
              </button>
              {(liveAltsPickerItem.alternatives || []).map((alt, idx) => (
                <button
                  key={`${alt.id}-${idx}`}
                  type="button"
                  onClick={() => {
                    const chosen = liveAltsPickerItem;
                    setLiveAltsPickerItem(null);
                    handlePlayLive(chosen, alt.playbackUrl);
                  }}
                  className="w-full min-h-[48px] px-3.5 py-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      Alternativa {idx + 1} · {alt.providerName}
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {alt.qualityTag || 'HD'} · {alt.langTag || 'ES'} · {alt.categoryName}
                    </div>
                  </div>
                  <Play className="w-4 h-4 text-zinc-300 fill-current shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
