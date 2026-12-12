import React from 'react';
import type { CatalogMovie } from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import {
  cancelFocusDwellPrewarm,
  scheduleFocusDwellPrewarm,
} from '../../utils/predictivePrefetch';
import { PosterImage } from '../ui/PosterImage';
import { RiffanBookmarkIcon } from '../ui/RiffanIcons';
import { CURATED_4K_TMDB_SET } from './catalogConstants';

export interface CinePosterCardProps {
  item: CatalogMovie;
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
  forcedKind,
  force4kGlow = false,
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
  const is4kCard = Boolean(
    normalized.is4k ||
      force4kGlow ||
      (normalized.tmdbId && CURATED_4K_TMDB_SET.has(normalized.tmdbId))
  );

  const primaryMetaParts = [
    subtitleOverride || normalized.year || (normalized.seasonNumber ? `T${normalized.seasonNumber}` : ''),
    normalized.rating ? `★ ${normalized.rating}` : '',
    normalized.is4k ? '4K UHD' : '',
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
    <div className={`group relative flex flex-col gap-2 min-w-0 rtv-cv-auto rtv-contain-card ${className}`}>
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
          className="w-full text-left cursor-pointer active:scale-[0.98] transition-transform block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA] focus-visible:ring-offset-2 focus-visible:ring-offset-[#000000] rounded-2xl"
        >
          <div
            className={
              is4kCard
                ? 'relative aspect-[2/3] w-full card-4k-border-beam shadow-[0_12px_28px_rgba(0,0,0,0.65)]'
                : 'relative aspect-[2/3] w-full rounded-2xl overflow-hidden bg-[#08080C] border border-white/[0.08] group-hover:border-[#9146FF]/65 shadow-[0_10px_24px_rgba(0,0,0,0.55)] group-hover:shadow-[0_14px_30px_rgba(145,70,255,0.22)] transition-all duration-200'
            }
          >
            <div className={is4kCard ? 'card-4k-inner' : 'w-full h-full'}>
              <PosterImage
                src={normalized.poster || normalized.backdrop}
                alt={normalized.title}
                aspect="poster"
                priority={priority}
                imgClassName="motion-safe:sm:group-hover:scale-105 transition-transform duration-300"
                fallbackTitle={normalized.title}
                fallbackIcon={fallbackIcon}
              />

              {/* StreamVid Hover Reveal Play Overlay + Bottom Gradient */}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent opacity-45 sm:opacity-20 sm:group-hover:opacity-80 group-focus-within:opacity-80 transition-opacity duration-200" />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 hidden sm:flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-200"
              >
                <span className="w-11 h-11 rounded-full bg-[#9146FF]/95 text-white shadow-[0_8px_24px_rgba(145,70,255,0.6)] flex items-center justify-center scale-90 group-hover:scale-100 transition-transform duration-200">
                  <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current ml-0.5">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </span>
              </span>

              {typeof rankIndex === 'number' && (
                <span className="pointer-events-none absolute bottom-2 left-2.5 font-display font-black text-3xl leading-none text-white drop-shadow-[0_3px_12px_rgba(0,0,0,0.95)] tabular-nums">
                  {rankIndex}
                </span>
              )}

              {normalized.is4k && (
                <span className="pointer-events-none absolute top-2 left-2 z-10 px-1.5 py-0.5 rounded-md bg-black/85 backdrop-blur-md border border-amber-400/75 text-[10px] font-black tracking-wider text-amber-300 shadow">
                  4K
                </span>
              )}
            </div>
          </div>

          <div className="px-0.5 pt-2 min-w-0">
            <h4 className="font-display font-bold text-xs sm:text-[13px] text-white leading-snug break-words group-hover:text-[#A78BFA] transition-colors">
              {normalized.title}
            </h4>
            {primaryMetaParts.length > 0 && (
              <p className="text-[11px] text-zinc-400 mt-0.5 tabular-nums leading-snug">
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
            aria-label={isBookmarked ? 'Quitar de guardados' : 'Guardar título'}
            aria-pressed={isBookmarked}
            className={`absolute top-2 right-2 z-20 w-11 h-11 rounded-xl border flex items-center justify-center cursor-pointer active:scale-90 transition-all ${
              isBookmarked
                ? 'bg-[#9146FF] border-[#9146FF] text-white opacity-100 shadow-lg'
                : 'bg-black/75 border-white/20 text-white opacity-85 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:bg-[#9146FF]'
            }`}
          >
            <RiffanBookmarkIcon size={15} tone="current" active={isBookmarked} animate="none" />
          </button>
        )}
      </div>
    </div>
  );
});
CinePosterCard.displayName = 'CinePosterCard';
