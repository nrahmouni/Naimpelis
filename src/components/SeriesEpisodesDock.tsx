import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Loader2, Play, Tv } from 'lucide-react';
import type {
  ActiveSeriesContext,
  AppLanguage,
  TvEpisodeItem,
  TvSeriesDetails,
} from '../types';
import type {
  ProviderSeriesEpisodeItem,
  ProviderSeriesInfoResult,
} from '../types/providers';
import { pickLang } from '../utils/i18n';
import { triggerHaptic } from '../utils/haptics';
import {
  buildTvSeriesDetailsFromProviderInfo,
  computeEpisodeRailScrollLeft,
  sortSeasonEpisodesAscending,
} from '../utils/seriesDockHelpers';
import { fetchProviderSeriesEpisodes } from '../services/xtreamProvidersService';
import { readSeriesSeason, rememberSeriesSeason } from '../utils/seriesSeasonCache';
import { safeFetchJson } from '../utils/safeFetchJson';
import { PosterImage } from './ui/PosterImage';

interface SeriesEpisodesDockProps {
  seriesMeta: ActiveSeriesContext;
  lang: AppLanguage;
  preferLang: 'ES' | 'LAT' | 'VOSE' | 'EN';
  loadingItemId: string | null;
  onSelectEpisode: (
    series: TvSeriesDetails,
    episode: TvEpisodeItem,
    preferLang: 'ES' | 'LAT' | 'VOSE' | 'EN'
  ) => void;
  onSelectProviderEpisode?: (
    episode: ProviderSeriesEpisodeItem,
    info: ProviderSeriesInfoResult
  ) => void;
}


export const SeriesEpisodesDock: React.FC<SeriesEpisodesDockProps> = ({
  seriesMeta,
  lang,
  preferLang,
  loadingItemId,
  onSelectEpisode,
  onSelectProviderEpisode,
}) => {
  const [selectedSeason, setSelectedSeason] = useState<number>(seriesMeta.season || 1);
  const [seriesDetails, setSeriesDetails] = useState<TvSeriesDetails | null>(() =>
    seriesMeta.tmdbId > 0
      ? readSeriesSeason(seriesMeta.tmdbId, seriesMeta.season || 1, lang)
      : null
  );
  const [providerInfo, setProviderInfo] = useState<ProviderSeriesInfoResult | null>(null);
  const [usingProviderFallback, setUsingProviderFallback] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const railRef = useRef<HTMLDivElement | null>(null);
  const activeEpisodeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setSelectedSeason(seriesMeta.season || 1);
  }, [seriesMeta.tmdbId, seriesMeta.providerId, seriesMeta.providerSeriesId, seriesMeta.season]);

  useEffect(() => {
    setProviderInfo(null);
    setUsingProviderFallback(false);
  }, [seriesMeta.providerId, seriesMeta.providerSeriesId]);

  useEffect(() => {
    const canUseProvider = Boolean(seriesMeta.providerId && seriesMeta.providerSeriesId);
    const loadProviderFallback = (ctrl: AbortController) => {
      if (!seriesMeta.providerId || !seriesMeta.providerSeriesId) {
        setLoadError(true);
        setLoading(false);
        return;
      }
      if (
        providerInfo &&
        providerInfo.providerId === seriesMeta.providerId &&
        providerInfo.seriesId === seriesMeta.providerSeriesId
      ) {
        const built = buildTvSeriesDetailsFromProviderInfo(providerInfo, selectedSeason, seriesMeta);
        setSeriesDetails(built.details);
        setUsingProviderFallback(true);
        setLoadError(false);
        setLoading(false);
        return;
      }
      setLoading(true);
      void fetchProviderSeriesEpisodes(
        seriesMeta.providerId,
        seriesMeta.providerSeriesId,
        ctrl.signal
      )
        .then((res) => {
          if (ctrl.signal.aborted) return;
          if (!res || res.seasons.length === 0) {
            setUsingProviderFallback(false);
            setLoadError(true);
            return;
          }
          setProviderInfo(res);
          const built = buildTvSeriesDetailsFromProviderInfo(res, selectedSeason, seriesMeta);
          setSeriesDetails(built.details);
          setUsingProviderFallback(true);
          setLoadError(false);
        })
        .catch(() => {
          if (!ctrl.signal.aborted) setLoadError(true);
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setLoading(false);
        });
    };

    const hasTitleHint = Boolean(seriesMeta.seriesTitle && seriesMeta.seriesTitle.trim());
    if (!seriesMeta.tmdbId) {
      if (canUseProvider) {
        const ctrl = new AbortController();
        setLoadError(false);
        loadProviderFallback(ctrl);
        return () => ctrl.abort();
      }
      if (!hasTitleHint) {
        setSeriesDetails(null);
        setUsingProviderFallback(false);
        setLoadError(false);
        setLoading(false);
        return;
      }
    }

    const cached =
      seriesMeta.tmdbId > 0 ? readSeriesSeason(seriesMeta.tmdbId, selectedSeason, lang) : null;
    setSeriesDetails(cached);
    setUsingProviderFallback(false);
    setLoadError(false);
    if (cached && cached.episodes.length > 0) {
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    const apiLang = lang === 'en' ? 'en' : 'es';
    const query = new URLSearchParams({
      season: String(selectedSeason),
      lang: apiLang,
    });
    if (hasTitleHint) {
      query.set('title', seriesMeta.seriesTitle.trim());
    }
    if (seriesMeta.providerYear) {
      query.set('year', String(seriesMeta.providerYear));
    }
    safeFetchJson<{ details?: TvSeriesDetails }>(
      `/api/catalog/tv/${seriesMeta.tmdbId || 0}?${query.toString()}`,
      { signal: ctrl.signal, timeoutMs: 12000, retries: 1 }
    )
      .then(({ ok, data }) => {
        if (ctrl.signal.aborted) return;
        const details = data?.details;
        const matchesSeries =
          Boolean(details) &&
          (seriesMeta.tmdbId === 0 || details?.tmdbId === seriesMeta.tmdbId);
        if (
          ok &&
          details &&
          matchesSeries &&
          details.activeSeason === selectedSeason &&
          Array.isArray(details.episodes) &&
          details.episodes.length > 0
        ) {
          if (details.tmdbId > 0) {
            rememberSeriesSeason(details, apiLang);
          }
          setSeriesDetails(details);
          setUsingProviderFallback(false);
          setLoading(false);
        } else if (canUseProvider) {
          loadProviderFallback(ctrl);
        } else if (
          ok &&
          details &&
          matchesSeries &&
          details.activeSeason === selectedSeason &&
          Array.isArray(details.episodes)
        ) {
          setSeriesDetails(details);
          setLoading(false);
        } else {
          setLoadError(true);
          setLoading(false);
        }
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        if (canUseProvider) {
          loadProviderFallback(ctrl);
        } else {
          setLoadError(true);
          setLoading(false);
        }
      });
    return () => ctrl.abort();
  }, [
    seriesMeta.tmdbId,
    seriesMeta.providerId,
    seriesMeta.providerSeriesId,
    seriesMeta.seriesTitle,
    seriesMeta.poster,
    seriesMeta.backdrop,
    seriesMeta.providerYear,
    providerInfo,
    selectedSeason,
    lang,
    retry,
  ]);

  const providerEpisodeLookup = useMemo(() => {
    if (!usingProviderFallback || !providerInfo) {
      return new Map<string, ProviderSeriesEpisodeItem>();
    }
    return buildTvSeriesDetailsFromProviderInfo(providerInfo, selectedSeason, seriesMeta)
      .episodeLookup;
  }, [usingProviderFallback, providerInfo, selectedSeason, seriesMeta]);

  // Keep chapters in natural ascending order (previous -> current -> upcoming)
  const orderedEpisodes = useMemo(
    () =>
      sortSeasonEpisodesAscending(
        seriesDetails &&
          seriesDetails.activeSeason === selectedSeason &&
          (usingProviderFallback ||
            seriesDetails.tmdbId === seriesMeta.tmdbId ||
            (seriesMeta.tmdbId === 0 && seriesDetails.episodes.length > 0))
          ? seriesDetails.episodes
          : []
      ),
    [seriesDetails, seriesMeta.tmdbId, selectedSeason, usingProviderFallback]
  );

  useEffect(() => {
    if (collapsed) return;
    const rafId = window.requestAnimationFrame(() => {
      const rail = railRef.current;
      const activeEl = activeEpisodeRef.current;
      if (!rail) return;
      if (activeEl && selectedSeason === seriesMeta.season) {
        const targetLeft = computeEpisodeRailScrollLeft({
          railClientWidth: rail.clientWidth,
          activeOffsetLeft: activeEl.offsetLeft,
          activeOffsetWidth: activeEl.offsetWidth,
          railScrollWidth: rail.scrollWidth,
        });
        rail.scrollTo({ left: targetLeft, behavior: 'smooth' });
      } else {
        rail.scrollTo({ left: 0, behavior: 'auto' });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [orderedEpisodes, seriesMeta.tmdbId, seriesMeta.season, seriesMeta.episode, selectedSeason, collapsed]);

  const seasons = seriesDetails?.seasons || [];

  return (
    <section
      aria-label={pickLang(lang, {
        es: 'Capítulos anteriores y siguientes de la serie',
        ca: 'Capítols anteriors i següents de la sèrie',
        en: 'Previous and next episodes',
      })}
      className="rounded-lg bg-[var(--bg-surface)]/95 border border-white/[0.08] overflow-hidden shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
    >
      {/* Compact Header Row */}
      <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 min-w-0">
          <Tv className="w-4 h-4 text-[#A78BFA] shrink-0" />
          <div className="min-w-0 flex items-center gap-2">
            <h3 className="font-display font-bold text-xs sm:text-sm text-white whitespace-nowrap">
              {pickLang(lang, {
                es: 'Capítulos',
                ca: 'Capítols',
                en: 'Episodes',
              })}
              <span className="hidden sm:inline">
                {' '}
                {pickLang(lang, {
                  es: 'de la temporada',
                  ca: 'de la temporada',
                  en: 'of the season',
                })}
              </span>
            </h3>
            <span className="text-[11px] font-mono font-bold tabular-nums px-2 py-0.5 rounded-full bg-[#9146FF]/20 border border-[#9146FF]/45 text-[#C4B5FD] shrink-0">
              {seriesMeta.season}x{String(seriesMeta.episode).padStart(2, '0')}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {seasons.length > 1 && !collapsed && (
            <label className="sr-only" htmlFor="dock-season-select">
              {pickLang(lang, { es: 'Temporada', ca: 'Temporada', en: 'Season' })}
            </label>
          )}
          {seasons.length > 1 && !collapsed && (
            <select
              id="dock-season-select"
              value={selectedSeason}
              onChange={(e) => {
                triggerHaptic('light');
                setSelectedSeason(Number(e.target.value) || 1);
              }}
              className="min-h-8 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-white outline-none cursor-pointer"
            >
              {seasons.map((sn) => (
                <option key={sn.seasonNumber} value={sn.seasonNumber} className="bg-[#111218]">
                  {pickLang(lang, {
                    es: `Temp. ${sn.seasonNumber}`,
                    ca: `Temp. ${sn.seasonNumber}`,
                    en: `Season ${sn.seasonNumber}`,
                  })}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setCollapsed((v) => !v);
            }}
            aria-label={
              collapsed
                ? pickLang(lang, {
                    es: 'Mostrar capítulos',
                    ca: 'Mostrar capítols',
                    en: 'Show episodes',
                  })
                : pickLang(lang, {
                    es: 'Ocultar capítulos',
                    ca: 'Amagar capítols',
                    en: 'Hide episodes',
                  })
            }
            className="w-8 h-8 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 flex items-center justify-center shrink-0 cursor-pointer"
          >
            {collapsed ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronUp className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Horizontal Next-Episodes Strip */}
      {!collapsed && (
        <div className="p-3">
          {loading && orderedEpisodes.length === 0 ? (
            <div className="py-5 flex items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--brand-glow)]" />
              <span>
                {pickLang(lang, {
                  es: 'Cargando capítulos de la temporada...',
                  ca: 'Carregant capítols de la temporada...',
                  en: 'Loading season episodes...',
                })}
              </span>
            </div>
          ) : loadError ? (
            <div role="alert" className="text-sm text-zinc-300 flex flex-wrap items-center justify-between gap-2">
              <span>{pickLang(lang,{es:'No se pudieron cargar los capítulos.',ca:'No s’han pogut carregar els capítols.',en:'Could not load episodes.'})}</span>
              <button type="button" className="min-h-11 px-3 rounded-lg bg-white/10" onClick={()=>setRetry(v=>v+1)}>{pickLang(lang,{es:'Reintentar',ca:'Reintentar',en:'Retry'})}</button>
            </div>
          ) : orderedEpisodes.length === 0 ? (
            <div className="py-3 text-center text-xs text-zinc-400">
              {pickLang(lang, {
                es: 'No hay más capítulos disponibles en esta temporada.',
                ca: 'No hi ha més capítols disponibles en aquesta temporada.',
                en: 'No more episodes available in this season.',
              })}
            </div>
          ) : (
            <div
              ref={railRef}
              className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-0.5"
            >
              {orderedEpisodes.map((ep) => {
                const isCurrent =
                  ep.seasonNumber === seriesMeta.season &&
                  ep.episodeNumber === seriesMeta.episode;
                const isPrevious =
                  ep.seasonNumber === seriesMeta.season &&
                  ep.episodeNumber === seriesMeta.episode - 1;
                const isEarlier =
                  ep.seasonNumber === seriesMeta.season &&
                  ep.episodeNumber < seriesMeta.episode;
                const isNext =
                  ep.seasonNumber === seriesMeta.season &&
                  ep.episodeNumber === seriesMeta.episode + 1;
                const epKey = `tv-${seriesMeta.tmdbId}-${ep.seasonNumber}-${ep.episodeNumber}`;
                const isLoadingThis = loadingItemId === epKey;
                const codeLabel = `${ep.seasonNumber}x${String(ep.episodeNumber).padStart(2, '0')}`;

                return (
                  <button
                    key={ep.id || codeLabel}
                    ref={isCurrent ? activeEpisodeRef : undefined}
                    type="button"
                    disabled={Boolean(loadingItemId) || !seriesDetails}
                    onClick={() => {
                      if (!seriesDetails) return;
                      triggerHaptic('medium');
                      if (usingProviderFallback && providerInfo && onSelectProviderEpisode) {
                        const providerEp = providerEpisodeLookup.get(
                          `${ep.seasonNumber}x${ep.episodeNumber}`
                        );
                        if (providerEp) {
                          onSelectProviderEpisode(providerEp, providerInfo);
                          return;
                        }
                      }
                      onSelectEpisode(seriesDetails, ep, preferLang);
                    }}
                    aria-label={`${codeLabel} ${ep.title}`}
                    className={`w-[178px] sm:w-[205px] shrink-0 rounded-lg overflow-hidden text-left border transition-all cursor-pointer group flex flex-col ${
                      isCurrent
                        ? 'bg-[#9146FF]/16 border-[#9146FF]/65 shadow-[0_8px_22px_rgba(145,70,255,0.22)]'
                        : isNext || isPrevious
                        ? 'bg-white/[0.05] border-white/20 hover:border-[#9146FF]/50'
                        : isEarlier
                        ? 'bg-white/[0.025] hover:bg-white/[0.06] border-white/[0.07] hover:border-[#9146FF]/45 opacity-90 hover:opacity-100'
                        : 'bg-white/[0.03] hover:bg-white/[0.06] border-white/[0.07] hover:border-[#9146FF]/45'
                    }`}
                  >
                    <div className="relative w-full aspect-video bg-[#0B0C12] overflow-hidden">
                      <PosterImage
                        src={ep.still || seriesDetails?.backdrop || seriesMeta.backdrop || seriesMeta.poster}
                        alt={`${codeLabel} ${ep.title}`}
                        aspect="video"
                        imgClassName="group-hover:scale-105 transition-transform duration-300"
                        fallbackTitle={codeLabel}
                        fallbackIcon={<Tv className="w-5 h-5 text-zinc-500" />}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent pointer-events-none" />

                      <span className="absolute bottom-1.5 left-2 text-[10px] font-mono font-bold tabular-nums text-white drop-shadow">
                        {codeLabel}
                        {ep.runtime ? ` · ${ep.runtime}m` : ''}
                      </span>

                      <span
                        className={`absolute bottom-1.5 right-2 w-7 h-7 rounded-full flex items-center justify-center shadow-md transition-colors ${
                          isCurrent
                            ? 'rtv-cta-primary'
                            : 'bg-black/70 border border-white/25 text-white group-hover:bg-[#9146FF] group-hover:border-[#A78BFA] group-hover:text-white'
                        }`}
                      >
                        {isLoadingThis ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3 h-3 fill-current ml-0.5" />
                        )}
                      </span>
                    </div>

                    <div className="p-2 min-w-0 flex-1 flex flex-col justify-between gap-0.5">
                      <span className="font-display font-semibold text-xs text-white line-clamp-1">
                        {ep.title ||
                          `${pickLang(lang, { es: 'Capítulo', ca: 'Capítol', en: 'Episode' })} ${ep.episodeNumber}`}
                      </span>
                      <span className="text-[10px] font-semibold truncate text-zinc-400">
                        {isCurrent
                          ? pickLang(lang, {
                              es: 'Viendo ahora',
                              ca: 'Veient ara',
                              en: 'Playing now',
                            })
                          : isNext
                          ? pickLang(lang, {
                              es: 'Siguiente capítulo',
                              ca: 'Següent capítol',
                              en: 'Up next',
                            })
                          : isPrevious
                          ? pickLang(lang, {
                              es: 'Capítulo anterior',
                              ca: 'Capítol anterior',
                              en: 'Previous episode',
                            })
                          : isEarlier
                          ? pickLang(lang, {
                              es: 'Anterior',
                              ca: 'Anterior',
                              en: 'Earlier',
                            })
                          : ep.overview
                          ? ep.overview
                          : seriesMeta.seriesTitle}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
