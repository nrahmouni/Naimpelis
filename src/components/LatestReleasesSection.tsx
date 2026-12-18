import React, { useEffect, useState } from 'react';
import { ChevronRight, Tv } from 'lucide-react';
import type { AppLanguage, CatalogMovie } from '../types';
import { pickLang } from '../utils/i18n';
import { fetchCineBundle, readCachedCineBundle } from '../utils/cineBundleClient';
import { CinePosterCard } from './catalog/CinePosterCard';
import { PosterRail } from './catalog/PosterRail';

interface LatestReleasesSectionProps {
  lang: AppLanguage;
  mediaTypeFilter?: 'all' | 'movie' | 'tv';
  isBookmarked?: (item: CatalogMovie) => boolean;
  onToggleBookmark?: (item: CatalogMovie, e: React.MouseEvent) => void;
  onSelectMovie: (movie: CatalogMovie) => void;
  onSelectSeries: (series: CatalogMovie, seasonNumber: number) => void;
  onViewAll?: (kind: 'movie' | 'tv') => void;
}

export const LatestReleasesSection: React.FC<LatestReleasesSectionProps> = ({
  lang,
  mediaTypeFilter = 'all',
  isBookmarked,
  onToggleBookmark,
  onSelectMovie,
  onSelectSeries,
  onViewAll,
}) => {
  const cached = readCachedCineBundle(lang);
  const [cinemaReleases, setCinemaReleases] = useState<CatalogMovie[]>(() => cached?.cinemaReleases || []);
  const [newSeasons, setNewSeasons] = useState<CatalogMovie[]>(() => cached?.newSeasons || []);
  const [loading, setLoading] = useState<boolean>(() => !cached);

  useEffect(() => {
    let active = true;
    const warm = readCachedCineBundle(lang);
    if (warm) {
      setCinemaReleases(warm.cinemaReleases);
      setNewSeasons(warm.newSeasons);
      setLoading(false);
    } else {
      setLoading(true);
    }
    fetchCineBundle(lang)
      .then((data) => {
        if (!active || !data) return;
        if (Array.isArray(data.cinemaReleases) && data.cinemaReleases.length > 0) {
          setCinemaReleases(data.cinemaReleases);
        }
        if (Array.isArray(data.newSeasons) && data.newSeasons.length > 0) {
          setNewSeasons(data.newSeasons);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [lang]);

  if (!loading && cinemaReleases.length === 0 && newSeasons.length === 0) {
    return null;
  }

  const showSeasons = mediaTypeFilter === 'all' || mediaTypeFilter === 'tv';
  const showCinema = mediaTypeFilter === 'all' || mediaTypeFilter === 'movie';

  return (
    <section
      aria-label={pickLang(lang, {
        es: 'Nuevas temporadas y estrenos en cine',
        ca: 'Noves temporades i estrenes al cinema',
        en: 'New seasons and cinema releases',
      })}
      className="space-y-6"
    >
      {loading && (
        <div className="rtv-cine-rail flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-1">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="rtv-cine-rail-skeleton w-[136px] sm:w-[164px] shrink-0 aspect-[2/3] rounded-xl bg-white/[0.04] skeleton-shimmer"
            />
          ))}
        </div>
      )}

      {!loading && showSeasons && newSeasons.length > 0 && (
        <div className="rtv-contain-rail space-y-3">
          <div className="flex items-baseline justify-between gap-2 px-0.5">
            <h3 className="font-display font-bold text-xl sm:text-2xl text-white tracking-tight">
              {pickLang(lang, {
                es: 'Nuevas temporadas',
                ca: 'Noves temporades',
                en: 'New seasons',
              })}
            </h3>
            <div className="flex items-center gap-3 shrink-0">
              {onViewAll && (
                <button
                  type="button"
                  onClick={() => onViewAll('tv')}
                  className="min-h-10 px-1.5 text-xs sm:text-sm font-semibold text-[#A8ACB9] hover:text-white inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <span>{pickLang(lang, { es: 'Ver todo', ca: 'Veure tot', en: 'See all' })}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <PosterRail lang={lang} className="rtv-cine-rail scroll-snap-x flex items-stretch gap-3 sm:gap-4 overflow-x-auto no-scrollbar pb-1 min-w-0">
            {newSeasons.map((show, idx) => {
              const targetSeason = show.seasonNumber || 1;
              return (
                <CinePosterCard
                  lang={lang}
                  key={`newseason-${show.id}`}
                  item={show}
                  forcedKind="tv"
                  priority={idx < 4}
                  subtitleOverride={show.seasonNumber ? `T${show.seasonNumber}` : show.year || '2026'}
                  fallbackIcon={<Tv className="w-5 h-5 text-zinc-400" />}
                  isBookmarked={isBookmarked?.(show)}
                  onToggleBookmark={onToggleBookmark}
                  onSelect={() => onSelectSeries(show, targetSeason)}
                  className="scroll-snap-item w-[136px] sm:w-[168px] lg:w-[184px] shrink-0"
                />
              );
            })}
          </PosterRail>
        </div>
      )}

      {!loading && showCinema && cinemaReleases.length > 0 && (
        <div className="rtv-contain-rail space-y-3">
          <div className="flex items-baseline justify-between gap-2 px-0.5">
            <h3 className="font-display font-bold text-xl sm:text-2xl text-white tracking-tight">
              {pickLang(lang, {
                es: 'Estrenos recientes',
                ca: 'Estrenes recents',
                en: 'Latest releases',
              })}
            </h3>
            <div className="flex items-center gap-3 shrink-0">
              {onViewAll && (
                <button
                  type="button"
                  onClick={() => onViewAll('movie')}
                  className="min-h-10 px-1.5 text-xs sm:text-sm font-semibold text-[#A8ACB9] hover:text-white inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <span>{pickLang(lang, { es: 'Ver todo', ca: 'Veure tot', en: 'See all' })}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <PosterRail lang={lang} className="rtv-cine-rail scroll-snap-x flex items-stretch gap-3 sm:gap-4 overflow-x-auto no-scrollbar pb-1 min-w-0">
            {cinemaReleases.map((movie, idx) => (
              <CinePosterCard
                lang={lang}
                key={`cinema-${movie.id}`}
                item={movie}
                forcedKind="movie"
                priority={idx < 4}
                isBookmarked={isBookmarked?.(movie)}
                onToggleBookmark={onToggleBookmark}
                onSelect={(m) => onSelectMovie(m)}
                className="scroll-snap-item w-[136px] sm:w-[168px] lg:w-[184px] shrink-0"
              />
            ))}
          </PosterRail>
        </div>
      )}
    </section>
  );
};

