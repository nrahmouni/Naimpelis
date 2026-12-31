import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronRight, Loader2, SearchX, Sparkles, X } from 'lucide-react';
import type { AppLanguage, CatalogMovie, RoomQueueItem } from '../types';
import { pickLang } from '../utils/i18n';
import { safeFetchJson } from '../utils/safeFetchJson';
import { fetchCineBundle, readCachedCineBundle } from '../utils/cineBundleClient';
import { CinePosterCard } from './catalog/CinePosterCard';
import { PosterRail } from './catalog/PosterRail';
import { VirtualizedPosterGrid } from './VirtualizedPosterGrid';

export interface CatalogGenreItem {
  id: number;
  slug: string;
  es: string;
  ca: string;
  en: string;
  mediaType: 'movie' | 'tv' | 'both';
}

interface EditorialCollection {
  id: string;
  titleEs: string;
  titleCa: string;
  titleEn: string;
  subtitleEs: string;
  subtitleCa: string;
  subtitleEn: string;
  mediaType: 'movie' | 'tv';
  items: CatalogMovie[];
}

export interface FastChannelItem {
  id: string;
  name: string;
  category: 'cinema' | 'sports' | 'documentary' | 'music' | 'anime' | 'news';
  descriptionEs: string;
  descriptionCa: string;
  descriptionEn: string;
  streamUrl: string;
  mode: 'hls' | 'youtube';
  youtubeId?: string;
  quality: string;
  tone: string;
  mark: string;
}

export const DISCOVERY_PROVIDERS = [
  { id: 'all', es: 'Todas', ca: 'Totes', en: 'All' },
  { id: 'netflix', es: 'Netflix', ca: 'Netflix', en: 'Netflix' },
  { id: 'hbomax', es: 'HBO Max', ca: 'HBO Max', en: 'HBO Max' },
  { id: 'disney', es: 'Disney+', ca: 'Disney+', en: 'Disney+' },
  { id: 'prime', es: 'Prime Video', ca: 'Prime Video', en: 'Prime Video' },
  { id: 'apple', es: 'Apple TV+', ca: 'Apple TV+', en: 'Apple TV+' },
  { id: 'movistar', es: 'Movistar+', ca: 'Movistar+', en: 'Movistar+' },
  { id: 'filmin', es: 'Filmin', ca: 'Filmin', en: 'Filmin' },
  { id: 'skyshowtime', es: 'SkyShowtime', ca: 'SkyShowtime', en: 'SkyShowtime' },
] as const;

export interface ExpandedDiscoveryFilterState {
  mediaType?: 'all' | 'movie' | 'tv';
  genreId?: number | null;
  provider?: string;
  sortBy?: 'popularity.desc' | 'vote_average.desc' | 'primary_release_date.desc';
}

interface ExpandedDiscoverySectionProps {
  lang: AppLanguage;
  filterState?: ExpandedDiscoveryFilterState;
  onGenresLoaded?: (genres: CatalogGenreItem[]) => void;
  onSelectItem: (item: CatalogMovie) => void;
  onPlayFastChannel?: (channel: FastChannelItem) => void;
  onAddToQueue?: (item: Omit<RoomQueueItem, 'id' | 'addedBy'>) => void;
  isBookmarked?: (item: CatalogMovie) => boolean;
  onToggleBookmark?: (item: CatalogMovie) => void;
  onClearProvider?: () => void;
  onViewAllCollection?: (mediaType: 'movie' | 'tv') => void;
}

export const ExpandedDiscoverySection: React.FC<ExpandedDiscoverySectionProps> = ({
  lang,
  filterState,
  onGenresLoaded,
  onSelectItem,
  isBookmarked,
  onToggleBookmark,
  onClearProvider,
  onViewAllCollection,
}) => {
  const cachedBundle = readCachedCineBundle(lang);
  const [collections, setCollections] = useState<EditorialCollection[]>(() => cachedBundle?.collections || []);
  const [loadingCollections, setLoadingCollections] = useState<boolean>(() => !cachedBundle);
  const onGenresLoadedRef = useRef(onGenresLoaded);
  onGenresLoadedRef.current = onGenresLoaded;

  const [discoverItems, setDiscoverItems] = useState<CatalogMovie[]>([]);
  const [discoverPage, setDiscoverPage] = useState(1);
  const [hasMoreDiscover, setHasMoreDiscover] = useState(false);
  const [loadingDiscover, setLoadingDiscover] = useState(false);

  const activeMediaFilter = filterState?.mediaType || 'all';
  const activeGenreId = filterState?.genreId ?? null;
  const activeProvider = filterState?.provider || 'all';
  const activeSort = filterState?.sortBy || 'popularity.desc';
  const hasCustomDiscoveryFilter =
    Boolean(activeGenreId) ||
    activeProvider !== 'all' ||
    activeSort !== 'popularity.desc';

  useEffect(() => {
    let active = true;
    const warm = readCachedCineBundle(lang);
    if (warm) {
      setCollections(warm.collections);
      if (Array.isArray(warm.genres) && warm.genres.length > 0) {
        onGenresLoadedRef.current?.(warm.genres);
      }
      setLoadingCollections(false);
    } else {
      setLoadingCollections(true);
    }
    fetchCineBundle(lang)
      .then((colData) => {
        if (!active || !colData) return;
        if (Array.isArray(colData.collections) && colData.collections.length > 0) {
          setCollections(colData.collections);
        }
        if (Array.isArray(colData.genres) && colData.genres.length > 0) {
          onGenresLoadedRef.current?.(colData.genres);
        }
      })
      .finally(() => {
        if (active) setLoadingCollections(false);
      });

    return () => {
      active = false;
    };
  }, [lang]);

  const discoverMediaType: 'movie' | 'tv' = activeMediaFilter === 'tv' ? 'tv' : 'movie';

  const fetchDiscoveryGrid = useCallback(
    async (pageNum: number, append: boolean) => {
      if (!hasCustomDiscoveryFilter) return;
      setLoadingDiscover(true);
      try {
        const effectiveSort =
          discoverMediaType === 'tv' && activeSort === 'primary_release_date.desc'
            ? 'first_air_date.desc'
            : activeSort;
        const params = new URLSearchParams({
          mediaType: discoverMediaType,
          genreId: String(activeGenreId || 28),
          provider: activeProvider,
          sort: effectiveSort,
          lang,
          page: String(pageNum),
        });
        const { data } = await safeFetchJson<{ items?: CatalogMovie[]; hasMore?: boolean }>(
          `/api/catalog/discover?${params.toString()}`
        );
        const nextItems = Array.isArray(data?.items) ? data.items : null;
        if (nextItems) {
          setDiscoverItems((prev) => (append ? [...prev, ...nextItems] : nextItems));
          setHasMoreDiscover(Boolean(data?.hasMore));
          setDiscoverPage(pageNum);
        }
      } catch {
        if (!append) {
          setDiscoverItems((prev) => (prev.length === 0 ? prev : []));
        }
      } finally {
        setLoadingDiscover(false);
      }
    },
    [
      hasCustomDiscoveryFilter,
      discoverMediaType,
      activeGenreId,
      activeProvider,
      activeSort,
      lang,
    ]
  );

  useEffect(() => {
    if (hasCustomDiscoveryFilter) {
      fetchDiscoveryGrid(1, false);
    } else {
      setDiscoverItems((prev) => (prev.length === 0 ? prev : []));
      setHasMoreDiscover((prev) => (prev ? false : prev));
    }
  }, [hasCustomDiscoveryFilter, fetchDiscoveryGrid]);

  const visibleCollections = collections.filter((col) => {
    if (activeMediaFilter === 'all') return true;
    return col.mediaType === activeMediaFilter;
  });

  return (
    <div className="space-y-8">
      {/* Filtered Results Grid (shown only when user sets filters inside Filtros sheet) */}
      {hasCustomDiscoveryFilter && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display font-bold text-base sm:text-lg text-white tracking-tight">
              {activeProvider !== 'all'
                ? `${
                    DISCOVERY_PROVIDERS.find((p) => p.id === activeProvider)?.es ||
                    activeProvider.toUpperCase()
                  }`
                : pickLang(lang, {
                    es: 'Resultados filtrados',
                    ca: 'Resultats filtrats',
                    en: 'Filtered results',
                  })}
            </h3>
            {activeProvider !== 'all' && onClearProvider && (
              <button
                type="button"
                onClick={onClearProvider}
                className="min-h-9 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-semibold text-[#A78BFA] hover:text-white inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                <span>{pickLang(lang, { es: 'Limpiar cadena', ca: 'Netejar cadena', en: 'Clear network' })}</span>
              </button>
            )}
          </div>

          {loadingDiscover && discoverItems.length === 0 ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--brand-primary)]" />
              <span>
                {pickLang(lang, {
                  es: 'Cargando títulos...',
                  ca: 'Carregant títols...',
                  en: 'Loading titles...',
                })}
              </span>
            </div>
          ) : discoverItems.length === 0 ? (
            <div className="py-8 animate-scale-in">
              <div className="mx-auto max-w-md mg-glass rounded-2xl p-6 sm:p-8 text-center space-y-4">
                <div className="relative flex items-center justify-center mx-auto w-14 h-14 rounded-full bg-white/[0.04] border border-white/[0.06]">
                  <div className="absolute inset-0 rounded-full bg-gradient-to-br from-[#7C3AED]/20 to-transparent opacity-50 blur-xl" aria-hidden="true" />
                  <Sparkles className="w-7 h-7 text-zinc-400 relative" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <p className="font-semibold text-sm text-white">
                    {pickLang(lang, {
                      es: 'Sin resultados',
                      ca: 'Sense resultats',
                      en: 'No results',
                    })}
                  </p>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {pickLang(lang, {
                      es: 'No hay títulos para esta combinación de filtros.',
                      ca: 'No hi ha títols per a aquesta combinació de filtres.',
                      en: 'No titles match these filters.',
                    })}
                  </p>
                </div>
                {activeProvider !== 'all' && onClearProvider && (
                  <button
                    type="button"
                    onClick={onClearProvider}
                    className="mg-glass-pill min-h-10 px-5 py-2 rounded-xl border border-white/[0.1] text-xs font-semibold text-[#A78BFA] hover:text-white hover:bg-white/[0.07] inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <SearchX className="w-3.5 h-3.5" />
                    <span>{pickLang(lang, { es: 'Restablecer filtros', ca: 'Restablir filtres', en: 'Reset filters' })}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <VirtualizedPosterGrid
                items={discoverItems}
                variant="poster"
                gapPx={12}
                getKey={(item) => `exp-${discoverMediaType}-${item.id}`}
                renderItem={(item) => (
                  <CinePosterCard
                    lang={lang}
                    item={item}
                    forcedKind={discoverMediaType}
                    isBookmarked={isBookmarked?.(item)}
                    onToggleBookmark={onToggleBookmark ? (m) => onToggleBookmark(m) : undefined}
                    onSelect={(selected) => onSelectItem(selected)}
                  />
                )}
              />

              {hasMoreDiscover && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    disabled={loadingDiscover}
                    onClick={() => fetchDiscoveryGrid(discoverPage + 1, true)}
                    className="min-h-12 px-6 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-bold text-white flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {loadingDiscover ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                    <span>
                      {pickLang(lang, {
                        es: 'Cargar más',
                        ca: 'Carregar més',
                        en: 'Load more',
                      })}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Clean Horizontal Poster Rows (Title + Posters Only) */}
      {loadingCollections ? (
        <div className="rtv-cine-rail flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-1">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="rtv-cine-rail-skeleton w-[136px] sm:w-[164px] shrink-0 aspect-[2/3] rounded-xl bg-white/[0.04] skeleton-shimmer"
            />
          ))}
        </div>
      ) : (
        visibleCollections.map((col) => {
          const title = pickLang(lang, {
            es: col.titleEs,
            ca: col.titleCa,
            en: col.titleEn,
          });

          return (
            <section key={col.id} className="rtv-contain-rail space-y-3">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <h3 className="font-display font-bold text-xl sm:text-2xl text-white tracking-tight truncate">
                  {title}
                </h3>
                {onViewAllCollection && (
                  <button
                    type="button"
                    onClick={() => onViewAllCollection(col.mediaType)}
                    className="min-h-10 px-1.5 text-xs sm:text-sm font-semibold text-[#A8ACB9] hover:text-white inline-flex items-center gap-0.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <span>{pickLang(lang, { es: 'Ver todo', ca: 'Veure tot', en: 'See all' })}</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>

              <PosterRail lang={lang} className="rtv-cine-rail scroll-snap-x flex items-stretch gap-3 sm:gap-4 overflow-x-auto no-scrollbar pb-1">
                {col.items.map((item) => (
                  <CinePosterCard
                    lang={lang}
                    key={`${col.id}-${item.id}`}
                    item={item}
                    forcedKind={col.mediaType}
                    isBookmarked={isBookmarked?.(item)}
                    onToggleBookmark={onToggleBookmark ? (m) => onToggleBookmark(m) : undefined}
                    onSelect={(selected) => onSelectItem(selected)}
                    className="scroll-snap-item w-[136px] sm:w-[168px] lg:w-[184px] shrink-0"
                  />
                ))}
              </PosterRail>
            </section>
          );
        })
      )}
    </div>
  );
};
