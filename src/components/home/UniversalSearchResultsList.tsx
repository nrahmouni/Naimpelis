import { rememberPoster } from '../../design-system/SheetGrip';
import React from 'react';
import { ArrowUpRight, Film, Music2, Pause, Play, Radio, Tv } from 'lucide-react';
import type {
  AppLanguage,
  CatalogMovie,
  SpanishTdtChannel,
  SportsMatch,
} from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { PosterImage } from '../ui/PosterImage';
import { LanguageBadge } from '../ui/LanguageBadge';
import { ChannelLogoBadge } from '../ui/ChannelLogoBadge';
import { RiffanDiceIcon, RiffanFootballIcon } from '../ui/RiffanIcons';
import type { HallmarkGameItem, SearchCategoryFilter } from './homeSearchTypes';


interface UniversalSearchResultsListProps {
  lang: AppLanguage;
  cleanQuery: string;
  activeCategory: SearchCategoryFilter;
  matchedSports: SportsMatch[];
  matchedTdt: SpanishTdtChannel[];
  matchedGames: HallmarkGameItem[];
  matchedMovies: CatalogMovie[];
  matchedSeries: CatalogMovie[];
  onDismissSearch: () => void;
  onBeforeDirectPlay?: () => void;
  onOpenMusicWorld?: () => void;
  onPlayMatch: (match: SportsMatch) => void;
  onPlayChannel: (channel: SpanishTdtChannel) => void;
  onSelectGame: (gameId: string) => void;
  onOpenMovieDetails: (movie: CatalogMovie) => void;
  onOpenSeriesPage: (series: CatalogMovie) => void;
}

export const UniversalSearchResultsList: React.FC<UniversalSearchResultsListProps> = ({
  lang,
  cleanQuery,
  activeCategory,
  matchedSports,
  matchedTdt,
  matchedGames,
  matchedMovies,
  matchedSeries,
  onDismissSearch,
  onBeforeDirectPlay,
  onOpenMusicWorld,
  onPlayMatch,
  onPlayChannel,
  onSelectGame,
  onOpenMovieDetails,
  onOpenSeriesPage,
}) => {

  return (
    <div className="rtv-universal-results space-y-5 pb-8 pb-safe">

      {/* SECTION: FÚTBOL & DEPORTES */}
      {(activeCategory === 'all' || activeCategory === 'sports') &&
        matchedSports.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--semantic-win)]">
              <RiffanFootballIcon size={14} animate="hover" />
              <span>
                {pickLang(lang, {
                  es: 'Fútbol y Deportes en Directo',
                  ca: 'Futbol i Esports en Directe',
                  en: 'Live Football & Sports',
                })}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {matchedSports.map((match) => (
                <button
                  key={match.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onBeforeDirectPlay?.();
                    onPlayMatch(match);
                  }}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-white/[0.08] hover:border-[var(--semantic-win)]/50 text-left cursor-pointer transition-all active:scale-95"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400 font-medium">
                      <span>{match.competition}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-zinc-300 tabular-nums">{match.time}</span>
                    </div>
                    <p className="text-xs font-bold text-white leading-snug">
                      {match.title}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {match.isLive && (
                      <span className="px-2 py-0.5 rounded-full bg-[#EB0400] text-white text-[10px] font-bold uppercase tracking-wider">
                        LIVE
                      </span>
                    )}
                    <span className="w-9 h-9 rounded-xl bg-white/[0.06] flex items-center justify-center text-white">
                      <Play className="w-3.5 h-3.5 fill-current" />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

      {/* SECTION: CANALES TDT */}
      {(activeCategory === 'all' || activeCategory === 'tv') && matchedTdt.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-sky-400">
            <Tv className="w-3.5 h-3.5" />
            <span>
              {pickLang(lang, {
                es: 'Canales de TV en Directo (TDT)',
                ca: 'Canals de TV en Directe (TDT)',
                en: 'Live TV Channels (DTT)',
              })}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {matchedTdt.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onBeforeDirectPlay?.();
                  onPlayChannel(ch);
                }}
                className="flex items-center gap-2.5 p-3 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-white/[0.08] hover:border-sky-400/50 text-left cursor-pointer transition-all active:scale-95"
              >
                <ChannelLogoBadge channel={ch} size="sm" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white leading-snug">{ch.name}</p>
                  <p className="text-[10px] text-zinc-400">Dial {ch.dial}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* SECTION: JUEGOS DE SALA */}
      {(activeCategory === 'all' || activeCategory === 'games') &&
        matchedGames.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-fuchsia-400">
              <RiffanDiceIcon size={14} animate="hover" />
              <span>
                {pickLang(lang, {
                  es: 'Juegos de Sala',
                  ca: 'Jocs de Sala',
                  en: 'Room Games',
                })}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {matchedGames.map((game) => (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onBeforeDirectPlay?.();
                    onDismissSearch();
                    onSelectGame(game.id);
                  }}
                  className="flex items-center justify-between gap-2.5 p-3.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-white/[0.08] hover:border-[var(--brand-primary)]/60 text-left cursor-pointer transition-all active:scale-95"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-2xl shrink-0">{game.icon}</span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white leading-snug">{game.title}</p>
                      <p className="text-[11px] text-zinc-400 leading-snug mt-0.5">{game.desc}</p>
                    </div>
                  </div>
                  <span className="px-3 py-1.5 rounded-xl bg-[var(--brand-primary)]/20 text-[#C4A7FF] text-[11px] font-bold shrink-0">
                    {pickLang(lang, { es: 'Jugar', ca: 'Jugar', en: 'Play' })}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

      {/* SECTION: PELÍCULAS */}
      {(activeCategory === 'all' || activeCategory === 'movies') &&
        matchedMovies.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--brand-glow)]">
              <Film className="w-3.5 h-3.5" />
              <span>
                {pickLang(lang, {
                  es: 'Películas',
                  ca: 'Pel·lícules',
                  en: 'Movies',
                })}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {matchedMovies.map((movie) => (
                <button
                  key={movie.id || movie.tmdbId}
                  type="button"
                  onClick={(event) => {
                    triggerHaptic('light');
                    rememberPoster(event.currentTarget);
                    onOpenMovieDetails(movie);
                  }}
                  className="rtv-search-poster group rounded-lg overflow-hidden bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-white/[0.08] hover:border-[var(--brand-primary)]/60 text-left cursor-pointer transition-all active:scale-95 flex flex-col"
                >
                  <div className="relative aspect-[2/3] w-full bg-[var(--bg-obsidian)]">
                    <PosterImage
                      src={movie.poster}
                      alt={movie.title}
                      aspect="poster"
                      className="w-full h-full"
                      imgClassName="object-cover group-hover:scale-105 transition-transform duration-200"
                      fallbackTitle={movie.title}
                    />
                    {movie.rating && (
                      <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-black/75 text-[11px] font-mono font-bold text-amber-300 tabular-nums">
                        ★ {movie.rating}
                      </span>
                    )}
                  </div>
                  <div className="p-2.5 min-w-0">
                    <p className="text-xs font-bold text-white leading-snug group-hover:text-[#D8B4FE]">
                      {movie.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400 mt-1">
                      {movie.year && <span>{movie.year}</span>}
                      {Boolean(movie.is4k) && (
                        <span className="px-1 rounded bg-amber-400/20 text-amber-300 font-mono text-[11px] font-bold">
                          4K
                        </span>
                      )}
                      {movie.languages && movie.languages.length > 0 && (
                        <LanguageBadge code={movie.languages[0]} size="xs" />
                      )}
                      {movie.availabilityStatus === 'playable' && (
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                          {pickLang(lang, { es: 'Disponible', ca: 'Disponible', en: 'Ready' })}
                        </span>
                      )}
                      {movie.availabilityStatus === 'catalog_only' && (
                        <span className="text-zinc-500">
                          {pickLang(lang, { es: 'Solo catálogo', ca: 'Només catàleg', en: 'Catalog only' })}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

      {/* SECTION: SERIES */}
      {(activeCategory === 'all' || activeCategory === 'series') &&
        matchedSeries.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#D8B4FE]">
              <Tv className="w-3.5 h-3.5" />
              <span>
                {pickLang(lang, {
                  es: 'Series de TV',
                  ca: 'Sèries de TV',
                  en: 'TV Series',
                })}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {matchedSeries.map((s) => (
                <button
                  key={s.id || s.tmdbId}
                  type="button"
                  onClick={(event) => {
                    triggerHaptic('light');
                    rememberPoster(event.currentTarget);
                    onOpenSeriesPage(s);
                  }}
                  className="rtv-search-poster group rounded-lg overflow-hidden bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-white/[0.08] hover:border-[var(--brand-primary)]/60 text-left cursor-pointer transition-all active:scale-95 flex flex-col"
                >
                  <div className="relative aspect-[2/3] w-full bg-[var(--bg-obsidian)]">
                    <PosterImage
                      src={s.poster}
                      alt={s.title}
                      aspect="poster"
                      className="w-full h-full"
                      imgClassName="object-cover group-hover:scale-105 transition-transform duration-200"
                      fallbackTitle={s.title}
                    />
                    {s.rating && (
                      <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-black/75 text-[11px] font-mono font-bold text-amber-300 tabular-nums">
                        ★ {s.rating}
                      </span>
                    )}
                  </div>
                  <div className="p-2.5 min-w-0">
                    <p className="text-xs font-bold text-white leading-snug group-hover:text-[#D8B4FE]">
                      {s.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400 mt-1">
                      <span>
                        {s.year && s.year + ' · '}{pickLang(lang, { es: 'Serie', ca: 'Sèrie', en: 'Series' })}
                      </span>
                      {s.availabilityStatus === 'playable' && (
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                          {pickLang(lang, { es: 'Disponible', ca: 'Disponible', en: 'Ready' })}
                        </span>
                      )}
                      {s.availabilityStatus === 'catalog_only' && (
                        <span className="text-zinc-500">
                          {pickLang(lang, { es: 'Solo catálogo', ca: 'Només catàleg', en: 'Catalog only' })}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
    </div>
  );
};
