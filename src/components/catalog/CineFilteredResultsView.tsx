import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRightLeft, Compass, Loader2, RefreshCw, SearchX, TrendingUp, X } from 'lucide-react';
import type { AppLanguage, CatalaCatalogItem, CatalogMovie } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { PosterImage } from '../ui/PosterImage';
import { FlagBadgeSvg } from '../ui/LanguageBadge';
import { SkeletonPosterGrid } from '../ui/DesignSystem';
import { VirtualizedPosterGrid } from '../VirtualizedPosterGrid';
import { CinePosterCard } from './CinePosterCard';

interface CineUnifiedSearchResultsProps {
  lang: AppLanguage;
  trimmedSearch: string;
  isSeriesTab: boolean;
  loadingHomeSearch: boolean;
  homeMovieResults: CatalogMovie[];
  homeSeriesResults: CatalogMovie[];
  isBookmarked: (item: CatalogMovie) => boolean;
  onToggleBookmark: (item: CatalogMovie, e: React.MouseEvent) => void;
  onOpenPosterItem: (item: CatalogMovie) => void;
  onSwitchTab?: (tab: 'movies' | 'series') => void;
  onRetrySearch?: () => void;
  onSearchWithAi?: (query: string, mediaType?: 'all' | 'movie' | 'tv') => void;
  /** MEJORA 42: CTA "Explorar tendencias" del estado vacío (vuelve al catálogo sin búsqueda). */
  onExploreTrending?: () => void;
}

export const CineUnifiedSearchResults: React.FC<CineUnifiedSearchResultsProps> = ({
  lang,
  trimmedSearch,
  isSeriesTab,
  loadingHomeSearch,
  homeMovieResults,
  homeSeriesResults,
  isBookmarked,
  onToggleBookmark,
  onOpenPosterItem,
  onSwitchTab,
  onRetrySearch,
  onExploreTrending,
}) => {
  const activeResults = isSeriesTab ? homeSeriesResults : homeMovieResults;
  const otherResults = isSeriesTab ? homeMovieResults : homeSeriesResults;
  const targetSwitchTab: 'movies' | 'series' = isSeriesTab ? 'movies' : 'series';

  // Memoized search-result cards: stable across unrelated re-renders (hovers, playback state).
  const resultCards = useMemo(
    () =>
      activeResults.map((item) => (
        <CinePosterCard
          lang={lang}
          key={`${item.id}-${isSeriesTab ? 'tv' : 'movie'}`}
          item={item}
          forcedKind={isSeriesTab ? 'tv' : 'movie'}
          isBookmarked={isBookmarked(item)}
          onToggleBookmark={onToggleBookmark}
          onSelect={onOpenPosterItem}
        />
      )),
    [activeResults, lang, isSeriesTab, isBookmarked, onToggleBookmark, onOpenPosterItem]
  );

  return (
    <div className="space-y-6">
      {loadingHomeSearch && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-300 px-0.5">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C4B5FD] shrink-0" />
            <span>
              {pickLang(lang, {
                es: `Buscando «${trimmedSearch}» en ${isSeriesTab ? 'Series' : 'Películas'}…`,
                ca: `Cercant «${trimmedSearch}» a ${isSeriesTab ? 'Sèries' : 'Pel·lícules'}…`,
                en: `Searching "${trimmedSearch}" in ${isSeriesTab ? 'Series' : 'Movies'}…`,
              })}
            </span>
          </div>
          {activeResults.length === 0 && <SkeletonPosterGrid count={10} />}
        </div>
      )}

      {activeResults.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-bold text-lg text-white flex items-baseline gap-2">
              <span>
                {isSeriesTab
                  ? pickLang(lang, { es: 'Series', ca: 'Sèries', en: 'Series' })
                  : pickLang(lang, { es: 'Películas', ca: 'Pel·lícules', en: 'Movies' })}
              </span>
              <span className="text-sm font-medium text-[#A8ACB9] tabular-nums">
                {activeResults.length}
              </span>
            </h3>

            {otherResults.length > 0 && onSwitchTab && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onSwitchTab(targetSwitchTab);
                }}
                className="min-h-10 px-3.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] text-xs font-semibold text-[#D8B4FE] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isSeriesTab
                    ? pickLang(lang, {
                        es: `Películas (${otherResults.length})`,
                        ca: `Pel·lícules (${otherResults.length})`,
                        en: `Movies (${otherResults.length})`,
                      })
                    : pickLang(lang, {
                        es: `Series (${otherResults.length})`,
                        ca: `Sèries (${otherResults.length})`,
                        en: `Series (${otherResults.length})`,
                      })}
                </span>
              </button>
            )}
          </div>

          <div className="rtv-cine-results-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 sm:gap-4">
            {resultCards}
          </div>
        </section>
      )}

      {!loadingHomeSearch && activeResults.length === 0 && (
        <div className="py-10 px-4 rounded-2xl bg-[#0D0D12] border border-white/[0.08] text-center space-y-3">
          <SearchX className="w-7 h-7 text-zinc-400 mx-auto" aria-hidden="true" />
          <p className="text-sm font-semibold text-white">
            {isSeriesTab
              ? pickLang(lang, {
                  es: `Sin series directas para "${trimmedSearch}"`,
                  ca: `Sense sèries directes per a "${trimmedSearch}"`,
                  en: `No series found for "${trimmedSearch}"`,
                })
              : pickLang(lang, {
                  es: `Sin películas directas para "${trimmedSearch}"`,
                  ca: `Sense pel·lícules directes per a "${trimmedSearch}"`,
                  en: `No movies found for "${trimmedSearch}"`,
                })}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {onExploreTrending && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onExploreTrending();
                }}
                className="min-h-11 px-4 rounded-2xl bg-white hover:bg-zinc-200 text-xs font-bold text-black inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
              >
                <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {pickLang(lang, {
                    es: 'Explorar tendencias',
                    ca: 'Explorar tendències',
                    en: 'Explore trending',
                  })}
                </span>
              </button>
            )}
            {onRetrySearch && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onRetrySearch();
                }}
                className="min-h-11 px-4 rounded-2xl bg-[#9146FF]/20 hover:bg-[#9146FF]/35 border border-[#9146FF]/40 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#D8B4FE]" />
                <span>
                  {pickLang(lang, {
                    es: 'Reintentar búsqueda',
                    ca: 'Tornar a cercar',
                    en: 'Retry search',
                  })}
                </span>
              </button>
            )}
            {otherResults.length > 0 && onSwitchTab && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onSwitchTab(targetSwitchTab);
                }}
                className="min-h-11 px-4 rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
              >
                <ArrowRightLeft className="w-4 h-4 text-[#A78BFA]" />
                <span>
                  {isSeriesTab
                    ? pickLang(lang, {
                        es: `Ver en Películas (${otherResults.length})`,
                        ca: `Veure a Pel·lícules (${otherResults.length})`,
                        en: `View in Movies (${otherResults.length})`,
                      })
                    : pickLang(lang, {
                        es: `Ver en Series (${otherResults.length})`,
                        ca: `Veure a Sèries (${otherResults.length})`,
                        en: `View in Series (${otherResults.length})`,
                      })}
                </span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface CineCatalaPortalViewProps {
  lang: AppLanguage;
  catalaItems: CatalaCatalogItem[];
  loadingCatala: boolean;
  onExitPortal: () => void;
  onOpenCatalaSeriesDetails: (item: CatalaCatalogItem, seasonNum?: number) => void;
}

export const CineCatalaPortalView: React.FC<CineCatalaPortalViewProps> = ({
  lang,
  catalaItems,
  loadingCatala,
  onExitPortal,
  onOpenCatalaSeriesDetails,
}) => (
  <div className="space-y-4">
    <div className="flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={onExitPortal}
        className="min-h-11 px-3.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>
          {pickLang(lang, { es: 'Volver a Cine', ca: 'Tornar a Cine', en: 'Back to Cinema' })}
        </span>
      </button>
      <span className="text-sm font-display font-bold text-white inline-flex items-center gap-2">
        <FlagBadgeSvg code="ca" className="w-4 h-2.5 shrink-0" />
        <span>Anime en Català</span>
      </span>
    </div>

    {loadingCatala ? (
      <div className="space-y-4">
        <div className="px-4 py-2.5 rounded-2xl bg-[#9146FF]/15 border border-[#9146FF]/35 flex items-center gap-2.5 text-xs font-semibold text-white">
          <Loader2 className="w-4 h-4 animate-spin text-[#A78BFA] shrink-0" />
          <span>
            {pickLang(lang, {
              es: 'Cargando catálogo en Català...',
              ca: 'Carregant catàleg en Català...',
              en: 'Loading Català catalog...',
            })}
          </span>
        </div>
        <SkeletonPosterGrid count={10} />
      </div>
    ) : catalaItems.length === 0 ? (
      <div className="py-10 px-4 rounded-2xl bg-[#0D0D12] border border-white/[0.08] text-center space-y-3">
        <p className="text-sm font-semibold text-white">
          {pickLang(lang, {
            es: 'No hay títulos disponibles en Català en este momento.',
            ca: 'No hi ha títols disponibles en Català en aquest moment.',
            en: 'No Català titles available right now.',
          })}
        </p>
        <button
          type="button"
          onClick={onExitPortal}
          className="min-h-11 px-4 rounded-xl bg-white hover:bg-zinc-200 text-xs font-bold text-black cursor-pointer"
        >
          {pickLang(lang, { es: 'Volver al catálogo completo', ca: 'Tornar al catàleg complet', en: 'Back to full catalog' })}
        </button>
      </div>
    ) : (
      <VirtualizedPosterGrid
        items={catalaItems}
        variant="poster"
        virtualizeThreshold={60}
        getKey={(item) => item.id}
        renderItem={(item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onOpenCatalaSeriesDetails(item, 1);
            }}
            className="group w-full text-left cursor-pointer active:scale-[0.98] transition-transform flex flex-col gap-1.5"
          >
            <div className="relative aspect-[2/3] w-full rounded-2xl overflow-hidden bg-[#0D0D12] border border-white/[0.08] group-hover:border-[#9146FF]/65 transition-colors">
              <PosterImage
                src={item.poster}
                alt={item.title}
                aspect="poster"
                fallbackTitle={item.title}
              />
            </div>
            <div className="px-0.5 min-w-0">
              <div className="font-display font-bold text-xs text-white leading-snug break-words">
                {item.title}
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5 leading-snug break-words">
                {item.episodeHint}
              </div>
            </div>
          </button>
        )}
      />
    )}
  </div>
);

interface CineFilteredGridViewProps {
  lang: AppLanguage;
  isSeriesTab: boolean;
  currentSort: string;
  backLabel: string;
  items: CatalogMovie[];
  loading: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  isBookmarked: (item: CatalogMovie) => boolean;
  onToggleBookmark: (item: CatalogMovie, e: React.MouseEvent) => void;
  onOpenPosterItem: (item: CatalogMovie) => void;
  onNextPage: () => void;
  onClearFilters: () => void;
  /** MEJORA 42: CTA opcionales del estado vacío (limpiar filtros / abrir catálogo completo). */
  onResetFilters?: () => void;
  onOpenFullCatalog?: () => void;
}

/**
 * Progressive scroll pagination: only the first `PAGE_STEP` items render initially and
 * more pages are appended as the user approaches the end of the rendered list
 * (IntersectionObserver on a tiny sentinel). Virtualization stays delegated to
 * VirtualizedPosterGrid (visible-window rendering once the list is large).
 */
const SCROLL_PAGINATION_PAGE_STEP = 200;

interface ProgressiveListProps {
  itemKey: string;
  total: number;
  onVisibleChange?: (visibleCount: number) => void;
  children: (visibleCount: number) => React.ReactNode;
}

function ProgressiveScrollList({ itemKey, total, onVisibleChange, children }: ProgressiveListProps) {
  const [visibleCount, setVisibleCount] = useState(() => Math.min(total, SCROLL_PAGINATION_PAGE_STEP));
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Reset pagination when the underlying list identity changes (new filter/sort/search).
  useEffect(() => {
    setVisibleCount(Math.min(total, SCROLL_PAGINATION_PAGE_STEP));
  }, [itemKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (onVisibleChange) onVisibleChange(visibleCount);
  }, [visibleCount, onVisibleChange]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    if (visibleCount >= total) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => Math.min(total, prev + SCROLL_PAGINATION_PAGE_STEP));
        }
      },
      { rootMargin: '600px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleCount, total]);

  const effectiveCount = Math.min(visibleCount, total);
  return (
    <>
      {children(effectiveCount)}
      {effectiveCount < total && <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />}
    </>
  );
}

export const CineFilteredGridView: React.FC<CineFilteredGridViewProps> = ({
  lang,
  isSeriesTab,
  currentSort,
  backLabel,
  items,
  loading,
  hasMore,
  loadingMore,
  isBookmarked,
  onToggleBookmark,
  onOpenPosterItem,
  onNextPage,
  onClearFilters,
  onResetFilters,
  onOpenFullCatalog,
}) => {
  // Stable per-item key function hoisted out of render maps.
  const getKey = useCallback((item: CatalogMovie) => item.id, []);

  return (
  <div className="space-y-4">
    <div className="flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={onClearFilters}
        className="min-h-9 px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-semibold text-zinc-200 hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>{backLabel}</span>
      </button>
    </div>

    {currentSort === '4k' && (
      <div className="p-4 rounded-2xl bg-[#09090D] border border-amber-400/25 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center text-amber-300 font-bold text-sm shrink-0">
            4K
          </div>
          <div>
            <p className="font-display font-bold text-sm sm:text-base text-white">
              {pickLang(lang, {
                es: isSeriesTab ? 'Series en 4K Ultra HD' : 'Películas en 4K Ultra HD',
                ca: isSeriesTab ? 'Sèries en 4K Ultra HD' : 'Pel·lícules en 4K Ultra HD',
                en: isSeriesTab ? '4K Ultra HD Series' : '4K Ultra HD Movies',
              })}
            </p>
            <p className="text-xs text-zinc-400">
              {pickLang(lang, {
                es: 'Masterización Ultra HD y alto rango dinámico HDR.',
                ca: 'Masterització Ultra HD i alt rang dinàmic HDR.',
                en: 'Ultra HD mastering with high dynamic range HDR.',
              })}
            </p>
          </div>
        </div>
      </div>
    )}

    {loading ? (
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-xs font-medium text-zinc-400 px-0.5">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400 shrink-0" />
          <span>
            {pickLang(lang, {
              es: isSeriesTab ? 'Cargando series...' : 'Cargando películas...',
              ca: isSeriesTab ? 'Carregant sèries...' : 'Carregant pel·lícules...',
              en: isSeriesTab ? 'Loading series...' : 'Loading movies...',
            })}
          </span>
        </div>
        <SkeletonPosterGrid count={10} />
      </div>
    ) : items.length === 0 ? (
      <div className="py-12 px-4 rounded-2xl bg-[#0D0D12] border border-white/[0.08] text-center space-y-3">
        <p className="text-sm font-semibold text-white">
          {pickLang(lang, {
            es: isSeriesTab
              ? 'No hay series con este filtro en este momento.'
              : 'No hay películas con este filtro en este momento.',
            ca: isSeriesTab
              ? 'No hi ha sèries amb aquest filtre en aquest moment.'
              : 'No hi ha pel·lícules amb aquest filtre en aquest moment.',
            en: isSeriesTab
              ? 'No series match this filter right now.'
              : 'No movies match this filter right now.',
          })}
        </p>
        <p className="text-xs text-zinc-400">
          {pickLang(lang, {
            es: 'Vuelve al catálogo principal para explorar estrenos y tendencias.',
            ca: 'Torna al catàleg principal per explorar estrenes i tendències.',
            en: 'Return to the main catalog to explore new releases and trending titles.',
          })}
        </p>
        {/* MEJORA 42: doble CTA — limpiar filtros o explorar tendencias directamente. */}
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onClearFilters();
            }}
            className="min-h-11 px-5 rounded-xl bg-white hover:bg-zinc-200 text-xs font-bold text-black cursor-pointer active:scale-95 transition-all inline-flex items-center gap-1.5"
          >
            <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
            {pickLang(lang, {
              es: 'Explorar tendencias',
              ca: 'Explorar tendències',
              en: 'Explore trending',
            })}
          </button>
          {onResetFilters && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onResetFilters();
              }}
              className="min-h-11 px-5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.12] text-xs font-bold text-white cursor-pointer active:scale-95 transition-all inline-flex items-center gap-1.5"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              {pickLang(lang, {
                es: 'Limpiar filtros',
                ca: 'Esborrar filtres',
                en: 'Clear filters',
              })}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenFullCatalog}
            className="min-h-11 px-5 rounded-xl bg-[#9146FF]/20 hover:bg-[#9146FF]/35 border border-[#9146FF]/40 text-xs font-bold text-white cursor-pointer active:scale-95 transition-all inline-flex items-center gap-1.5"
          >
            <Compass className="w-3.5 h-3.5 text-[#D8B4FE]" aria-hidden="true" />
            {pickLang(lang, {
              es: 'Ver catálogo completo',
              ca: 'Veure catàleg complet',
              en: 'View full catalog',
            })}
          </button>
        </div>
      </div>
    ) : (
      <div className="space-y-4">
        <ProgressiveScrollList
          itemKey={`${isSeriesTab ? 'tv' : 'movie'}:${currentSort}`}
          total={items.length}
        >
          {(visibleCount) => (
            <VirtualizedPosterGrid
              items={items.slice(0, visibleCount)}
              variant="poster"
              virtualizeThreshold={200}
              getKey={getKey}
              renderItem={(item) => (
                <CinePosterCard
                  lang={lang}
                  item={item}
                  forcedKind={isSeriesTab ? 'tv' : 'movie'}
                  force4kGlow={currentSort === '4k'}
                  isBookmarked={isBookmarked(item)}
                  onToggleBookmark={onToggleBookmark}
                  onSelect={onOpenPosterItem}
                />
              )}
            />
          )}
        </ProgressiveScrollList>
        {hasMore && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              disabled={loadingMore}
              onClick={onNextPage}
              className="min-h-12 px-6 rounded-2xl bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.12] text-xs font-bold text-white cursor-pointer"
            >
              {loadingMore
                ? pickLang(lang, { es: 'Cargando...', ca: 'Carregant...', en: 'Loading...' })
                : pickLang(lang, { es: 'Cargar más', ca: 'Carregar més', en: 'Load more' })}
            </button>
          </div>
        )}
      </div>
    )}
  </div>
  );
};
