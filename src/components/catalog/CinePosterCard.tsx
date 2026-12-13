import React from 'react';
import type { AppLanguage, CatalogMovie } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import {
  cancelFocusDwellPrewarm,
  scheduleFocusDwellPrewarm,
} from '../../utils/predictivePrefetch';
import { PosterImage } from '../ui/PosterImage';
import { Bookmark } from 'lucide-react';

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
  onToggleBookmark?: (item: CatalogMovie, e: React.MouseEvent) => void;
  className?: string;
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
  onToggleBookmark,
  className = 'w-full',
}) => {
  const normalized: CatalogMovie = forcedKind ? { ...item, mediaType: forcedKind } : item;
  const is4kCard = normalized.is4k === true;

  const primaryMetaParts = [
    subtitleOverride || normalized.year || (normalized.seasonNumber ? `T${normalized.seasonNumber}` : ''),
    normalized.rating ? `★ ${normalized.rating}` : '',
  ].filter(Boolean);

  const handleWarmIntent = () => {
    if (!normalized.tmdbId) return;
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
    <div className={`group relative flex flex-col gap-2 min-w-0 rtv-cv-auto rtv-contain-card rtv-poster-tile ${className}`}>
      <div className="relative">
        <button
          type="button"
          onPointerEnter={handleWarmIntent}
          onFocus={handleWarmIntent}
          onPointerLeave={handleCancelWarm}
          onBlur={handleCancelWarm}
          onClick={() => {
            triggerHaptic('light');
            onSelect(normalized);
          }}
          className="w-full text-left cursor-pointer active:scale-[0.98] transition-transform block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)] rounded-lg"
        >
          <div className="rtv-poster-art relative aspect-[2/3] w-full rounded-lg overflow-hidden bg-[var(--bg-elevated)]">
            <div className="w-full h-full">
              <PosterImage
                src={normalized.poster || normalized.backdrop}
                alt={normalized.title}
                aspect="poster"
                priority={priority}
                imgClassName="motion-safe:group-hover:scale-[1.03] transition-transform duration-300"
                fallbackTitle={normalized.title}
                fallbackIcon={fallbackIcon}
              />

              {typeof rankIndex === 'number' && (
                <span className="pointer-events-none absolute bottom-2 left-2.5 font-display font-black text-3xl leading-none text-white drop-shadow-[0_3px_12px_rgba(0,0,0,0.95)] tabular-nums">
                  {rankIndex}
                </span>
              )}

              {is4kCard && (
                <span className="pointer-events-none absolute top-2 left-2 z-10 px-1.5 py-0.5 rounded-md bg-black/80 backdrop-blur-xs text-[11px] font-semibold text-white">
                  4K
                </span>
              )}
            </div>
          </div>

          <div className="rtv-poster-caption px-0.5 pt-2 min-w-0">
            <h4 className="font-semibold text-sm sm:text-[15px] text-[var(--text-primary)] leading-snug line-clamp-2">
              {normalized.title}
            </h4>
            {primaryMetaParts.length > 0 && (
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 tabular-nums leading-snug">
                {primaryMetaParts.join(' · ')}
              </p>
            )}
          </div>
        </button>

        {onToggleBookmark && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic('light');
              onToggleBookmark(normalized, e);
            }}
            aria-label={isBookmarked ? pickLang(lang, { es: 'Quitar de mi lista', ca: 'Treure de la meva llista', en: 'Remove from my list' }) + ': ' + normalized.title : pickLang(lang, { es: 'Guardar', ca: 'Desar', en: 'Save' }) + ': ' + normalized.title}
            aria-pressed={isBookmarked}
            className={`rtv-poster-save absolute top-2 right-2 z-20 w-9 h-9 rounded-full backdrop-blur-md flex items-center justify-center cursor-pointer active:scale-90 transition-all ${
              isBookmarked
                ? 'bg-[#9146FF] text-white opacity-100 shadow-md'
                : 'bg-black/65 text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-black/90'
            }`}
          >
            <Bookmark size={16} fill={isBookmarked ? "currentColor" : "none"} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
});
CinePosterCard.displayName = 'CinePosterCard';
