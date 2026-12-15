import { shouldHandleNavigation, titleHref } from '../../utils/semanticNavigation';
import { rememberPoster } from '../../design-system/SheetGrip';
import React from 'react';
import type { AppLanguage, CatalogMovie } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import {
  cancelFocusDwellPrewarm,
  scheduleFocusDwellPrewarm,
} from '../../utils/predictivePrefetch';
import { PosterImage } from '../ui/PosterImage';
import { getTheatricalReleaseState } from '../../utils/theatricalRelease';
import { Bookmark, Check, Info, Play } from 'lucide-react';

export interface CinePosterCardProps {
  item: CatalogMovie;
  lang?: AppLanguage;
  forcedKind?: 'movie' | 'tv';
  force4kGlow?: boolean;
  rankIndex?: number;
  subtitleOverride?: string;
  isBookmarked?: boolean;
  priority?: boolean;
  fallbackIcon?: React.ReactNode;
  onSelect: (item: CatalogMovie) => void;
  onPlay?: (item: CatalogMovie) => void;
  onToggleBookmark?: (item: CatalogMovie, e: React.MouseEvent) => void;
  className?: string;
}

function formatRatingTen(raw?: string | number | null): string | null {
  if (raw == null) return null;
  const num = Number(String(raw).replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0) return null;
  return `${num.toFixed(1).replace('.', ',')}/10`;
}

export const CinePosterCard: React.FC<CinePosterCardProps> = React.memo(({
  item,
  lang = 'es',
  forcedKind,
  rankIndex,
  subtitleOverride,
  isBookmarked = false,
  priority = false,
  fallbackIcon,
  onSelect,
  onPlay,
  onToggleBookmark,
  className = 'w-full',
}) => {
  const normalized: CatalogMovie = forcedKind ? { ...item, mediaType: forcedKind } : item;
  const theatrical = getTheatricalReleaseState(normalized, lang);
  const is4kCard = normalized.is4k === true;
  const ratingFormatted = formatRatingTen(normalized.rating);
  const genreOrDuration =
    normalized.genres && normalized.genres.length > 0 ? normalized.genres[0] : '';

  const primaryLabel =
    subtitleOverride ||
    [normalized.year || (normalized.seasonNumber ? `T${normalized.seasonNumber}` : ''), genreOrDuration]
      .filter(Boolean)
      .slice(0, 2)
      .join(' · ');

  const kindLabel =
    normalized.mediaType === 'tv'
      ? pickLang(lang, { es: 'serie', ca: 'sèrie', en: 'series' })
      : pickLang(lang, { es: 'película', ca: 'pel·lícula', en: 'movie' });

  const accessibleLabel = [
    normalized.title,
    kindLabel,
    normalized.year ? String(normalized.year) : '',
    genreOrDuration,
    ratingFormatted ? pickLang(lang,{es:ratingFormatted.replace('/10',' sobre 10'),ca:ratingFormatted.replace('/10',' sobre 10'),en:ratingFormatted.replace('/10',' out of 10').replace(',','.')}) : '',
    theatrical?.isTheatricalOnly ? theatrical.badgeText : '',
  ]
    .filter(Boolean)
    .join(', ');

  const handleWarmIntent = () => {
    if (!normalized.tmdbId || theatrical?.isTheatricalOnly) return;
    scheduleFocusDwellPrewarm(
      {
        id: String(normalized.tmdbId),
        kind: normalized.mediaType === 'tv' ? 'series' : 'movie',
        tmdbId: Number(normalized.tmdbId),
      },
      320
    );
  };

  const handleCancelWarm = () => {
    if (normalized.tmdbId) {
      cancelFocusDwellPrewarm(String(normalized.tmdbId));
    }
  };

  return (
    <div className={`group relative flex flex-col gap-1.5 min-w-0 rtv-contain-card rtv-poster-tile rtv-cinematic-card ${className}`}>
      <div className="relative">
        <a
          href={titleHref(normalized)}
          aria-label={accessibleLabel}
          onPointerEnter={handleWarmIntent}
          onFocus={handleWarmIntent}
          onPointerLeave={handleCancelWarm}
          onBlur={handleCancelWarm}
          onClick={event => {
            if(!shouldHandleNavigation(event)) return;
            event.preventDefault();
            rememberPoster(event.currentTarget);
            triggerHaptic('light');
            onSelect(normalized);
          }}
          className="w-full text-left cursor-pointer active:scale-[0.98] transition-transform block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)] rounded-xl"
        >
          <div className="rtv-poster-art relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-[var(--bg-elevated)]">
            <div className="w-full h-full">
              <PosterImage
                src={normalized.poster || normalized.backdrop}
                alt={normalized.title}
                aspect="poster"
                priority={priority}
                imgClassName="motion-safe:group-hover:scale-[1.03] transition-transform duration-200"
                fallbackTitle={normalized.title}
                fallbackIcon={fallbackIcon}
              />

              <div aria-hidden="true" className="rtv-poster-preview pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black via-black/95 to-transparent p-3 pt-8 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity"><p className="text-xs font-semibold text-white line-clamp-3 leading-relaxed">{normalized.overview||normalized.title}</p><p className="mt-1 text-[11px] text-zinc-300">{[normalized.year,genreOrDuration,ratingFormatted].filter(Boolean).join(" · ")}</p><span className="mt-2 inline-flex items-center gap-1 rounded-md bg-white text-black px-2 py-1 text-xs font-bold">{pickLang(lang,{es:'Ver ficha',ca:'Veure fitxa',en:'View details'})}</span></div>
              {/* Details cue only when the card has no separate playback action. */}
              {!onPlay && !theatrical?.isTheatricalOnly && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors duration-200 flex items-center justify-center"
                >
                  <span className="w-12 h-12 rounded-full bg-black/85 border border-white/50 text-white flex items-center justify-center opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100 group-focus-within:opacity-100 group-focus-within:scale-100 transition-all duration-200 shadow-lg">
                    <Info className="w-5 h-5" />
                  </span>
                </div>
              )}

              {typeof rankIndex === 'number' && (
                <span className="rtv-ranking pointer-events-none absolute bottom-2 left-2.5 font-display font-black text-3xl leading-none text-white drop-shadow-[0_3px_12px_rgba(0,0,0,0.95)] tabular-nums">
                  {rankIndex}
                </span>
              )}

              {theatrical?.isTheatricalOnly ? (
                <span
                  title={theatrical.noticeText}
                  className="pointer-events-none absolute top-2 left-2 max-w-[calc(100%-3.25rem)] z-10 px-2 py-0.5 rounded-md bg-black/90 border border-amber-400/50 text-[10px] sm:text-[11px] font-bold text-amber-100 leading-tight"
                >
                  <span aria-hidden="true">◈ </span>{theatrical.badgeText}
                </span>
              ) : is4kCard ? (
                <span className="pointer-events-none absolute top-2 left-2 z-10 px-1.5 py-0.5 rounded-md bg-black/85 text-[11px] font-semibold text-white">
                  4K
                </span>
              ) : null}
            </div>
          </div>

          <div className="rtv-poster-caption px-0.5 pt-2 min-w-0">
            <p className="font-semibold text-sm sm:text-[15px] text-[var(--text-primary)] leading-snug line-clamp-2 min-h-[2.6em]">
              {normalized.title}
            </p>
            {(primaryLabel || ratingFormatted) && (
              <p className="flex items-center gap-1.5 text-[13px] text-[#C2C6D4] mt-1 tabular-nums leading-tight truncate">
                {primaryLabel && <span className="truncate">{primaryLabel}</span>}
                {primaryLabel && ratingFormatted && (
                  <span aria-hidden="true" className="text-zinc-500 shrink-0">·</span>
                )}
                {ratingFormatted && (
                  <span
                    title={pickLang(lang, {
                      es: `Valoración media: ${ratingFormatted}`,
                      ca: `Valoració mitjana: ${ratingFormatted}`,
                      en: `Average rating: ${ratingFormatted}`,
                    })}
                    className="inline-flex items-center gap-0.5 text-zinc-100 font-medium shrink-0"
                  >
                    <span aria-hidden="true" className="text-amber-400">★</span>
                    <span>{ratingFormatted}</span>
                  </span>
                )}
              </p>
            )}
          </div>
        </a>

        {onPlay && !theatrical?.isTheatricalOnly && (
          <div className="pointer-events-none absolute inset-x-0 top-0 aspect-[2/3] z-10 flex items-center justify-center">
            <button type="button"
              aria-label={pickLang(lang, { es: normalized.mediaType === 'tv' ? 'Ver episodios' : 'Reproducir', ca: normalized.mediaType === 'tv' ? 'Veure episodis' : 'Reproduir', en: normalized.mediaType === 'tv' ? 'Episodes' : 'Play' }) + ': ' + normalized.title}
              onClick={(event) => {
                event.stopPropagation();
                rememberPoster(event.currentTarget);
                triggerHaptic('light');
                onPlay(normalized);
              }}
              className="pointer-events-none group-hover:pointer-events-auto group-focus-within:pointer-events-auto focus-visible:pointer-events-auto w-12 h-12 rounded-full bg-white text-black shadow-[0_8px_24px_#000a] grid place-items-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 motion-safe:transition-opacity focus-visible:ring-2 focus-visible:ring-violet-300">
              <Play className="w-5 h-5 ml-0.5 fill-current" aria-hidden="true" />
            </button>
          </div>
        )}
        <span className="sr-only" aria-live="polite">{isBookmarked?pickLang(lang,{es:'En mi lista',ca:'A la meva llista',en:'In my list'}):''}</span>
        {onToggleBookmark && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic('light');
              onToggleBookmark(normalized, e);
            }}
            aria-label={isBookmarked ? pickLang(lang, { es: 'Quitar de mi lista', ca: 'Treure de la meva llista', en: 'Remove from my list' }) + ': ' + normalized.title : pickLang(lang, { es: 'Guardar en mi lista', ca: 'Desar a la meva llista', en: 'Save to my list' }) + ': ' + normalized.title}
            title={isBookmarked ? pickLang(lang, { es: 'Quitar de Mi lista', ca: 'Treure de La meva llista', en: 'Remove from My list' }) : pickLang(lang, { es: 'Guardar en Mi lista', ca: 'Desar a La meva llista', en: 'Save to My list' })}
            aria-pressed={isBookmarked}
            className={`rtv-poster-save absolute top-1.5 right-1.5 z-20 w-11 h-11 rounded-full flex items-center justify-center cursor-pointer active:scale-90 transition-all ${
              isBookmarked
                ? 'bg-[#9146FF] text-white opacity-100 shadow-md'
                : 'bg-black/78 text-white opacity-100 pointer-events-auto sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-visible:opacity-100 hover:bg-black/90'
            }`}
          >
            {isBookmarked?<Check size={21} aria-hidden="true"/>:<Bookmark size={19} aria-hidden="true"/>}
          </button>
        )}
      </div>
    </div>
  );
});
CinePosterCard.displayName = 'CinePosterCard';
