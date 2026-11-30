import React from 'react';
import type { CatalogMovie } from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import {
  cancelFocusDwellPrewarm,
  scheduleFocusDwellPrewarm,
} from '../../utils/predictivePrefetch';
import { PosterImage } from '../ui/PosterImage';
import { MagneticTiltCard } from '../ui/MagneticTiltCard';
import { RiffanBookmarkIcon } from '../ui/RiffanIcons';
import { CURATED_4K_TMDB_SET } from './catalogConstants';
import { useFeatureFlag } from '../../hooks/useFeatureFlag';

export interface CinePosterCardProps {
  item: CatalogMovie;
  forcedKind?: 'movie' | 'tv';
  force4kGlow?: boolean;
  rankIndex?: number;
  subtitleOverride?: string;
  isBookmarked?: boolean;
  fallbackIcon?: React.ReactNode;
  onSelect: (item: CatalogMovie) => void;
  onToggleBookmark?: (item: CatalogMovie, e: React.MouseEvent) => void;
  className?: string;
}

export const CinePosterCard: React.FC<CinePosterCardProps> = ({
  item,
  forcedKind,
  force4kGlow = false,
  rankIndex,
  subtitleOverride,
  isBookmarked = false,
  fallbackIcon,
  onSelect,
  onToggleBookmark,
  className = 'w-full',
}) => {
  const normalized: CatalogMovie = forcedKind ? { ...item, mediaType: forcedKind } : item;
  const useV2MediaCard = useFeatureFlag('v2_mediacard', true);
  const is4kCard = Boolean(
    normalized.is4k ||
      force4kGlow ||
      (normalized.tmdbId && CURATED_4K_TMDB_SET.has(normalized.tmdbId))
  );

  const primaryMetaParts = [
    subtitleOverride || normalized.year || (normalized.seasonNumber ? `T${normalized.seasonNumber}` : ''),
    normalized.rating ? `★ ${normalized.rating}` : '',
    is4kCard ? '4K UHD' : '',
  ].filter(Boolean);

  const handleDwellStart = () => {
    if (!normalized.tmdbId) return;
    scheduleFocusDwellPrewarm({
      id: String(normalized.tmdbId),
      kind: normalized.mediaType === 'tv' ? 'series' : 'movie',
      tmdbId: normalized.tmdbId,
    });
  };

  return (
    <div className={`group relative flex flex-col gap-2 min-w-0 ${className}`}>
      <div className="relative">
        <button
          type="button"
          data-tv-focusable="true"
          onFocus={handleDwellStart}
          onBlur={() => cancelFocusDwellPrewarm(normalized.tmdbId ? String(normalized.tmdbId) : undefined)}
          onPointerEnter={handleDwellStart}
          onPointerLeave={() => cancelFocusDwellPrewarm(normalized.tmdbId ? String(normalized.tmdbId) : undefined)}
          onClick={() => {
            triggerHaptic('light');
            onSelect(normalized);
          }}
          className={
            useV2MediaCard
              ? 'rtv-gpu-card w-full text-left cursor-pointer active:scale-[0.98] block rounded-[var(--radius-md)] focus:outline-none'
              : 'rtv-gpu-card w-full text-left cursor-pointer active:scale-[0.98] block rounded-xl focus:outline-none'
          }
        >
          <MagneticTiltCard
            maxTiltDeg={6.5}
            sheenTone={is4kCard ? 'rgba(251, 191, 36, 0.2)' : 'rgba(255, 255, 255, 0.16)'}
            className="rounded-[var(--radius-md)]"
          >
            <div
              className={
                is4kCard
                  ? 'relative aspect-[2/3] w-full card-4k-border-beam shadow-[var(--shadow-elevation-2)]'
                  : useV2MediaCard
                  ? 'relative aspect-[2/3] w-full rounded-[var(--radius-md)] overflow-hidden bg-[#08080e] border border-white/[0.08] group-hover:border-white/25 shadow-[var(--shadow-elevation-1)] group-hover:shadow-[var(--shadow-elevation-2)] transition-all duration-200'
                  : 'relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-[#08080e] border border-white/[0.08] group-hover:border-white/25 shadow-[0_10px_24px_rgba(0,0,0,0.5)] transition-all duration-200'
              }
            >
              <div className={is4kCard ? 'card-4k-inner' : 'w-full h-full'}>
                <PosterImage
                  src={normalized.poster || normalized.backdrop}
                  alt={normalized.title}
                  aspect="poster"
                  imgClassName="sm:group-hover:scale-105 transition-transform duration-300"
                  fallbackTitle={normalized.title}
                  fallbackIcon={fallbackIcon}
                />

                {/* Hover Reveal Play Overlay + Bottom Gradient */}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent opacity-75 sm:opacity-60 sm:group-hover:opacity-95 transition-opacity duration-200" />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 hidden sm:flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                >
                  <span className="w-11 h-11 rounded-full bg-white/95 text-[#050507] shadow-[0_8px_24px_rgba(0,0,0,0.65)] flex items-center justify-center scale-90 group-hover:scale-100 transition-transform duration-200">
                    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current ml-0.5">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </span>
                </span>

                {typeof rankIndex === 'number' && (
                  <span className="pointer-events-none absolute bottom-2 left-2.5 font-display font-black text-3xl leading-none text-white drop-shadow-[0_4px_14px_rgba(0,0,0,0.98)] tabular-nums">
                    {rankIndex}
                  </span>
                )}

                {is4kCard && (
                  <span className="pointer-events-none absolute top-2 left-2 z-10 px-1.5 py-0.5 rounded-md bg-black/75 border border-amber-300/45 text-[10px] font-bold tracking-wider text-amber-200 shadow">
                    4K
                  </span>
                )}
              </div>
            </div>
          </MagneticTiltCard>

          <div className="px-0.5 pt-2 min-w-0">
            <h4 className="font-display font-semibold text-xs sm:text-[13px] text-[var(--text-primary)] leading-snug break-words group-hover:text-white transition-colors">
              {normalized.title}
            </h4>
            {primaryMetaParts.length > 0 && (
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5 tabular-nums leading-snug">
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
            className={`absolute top-2 right-2 z-20 w-9 h-9 rounded-full border flex items-center justify-center cursor-pointer active:scale-90 transition-all ${
              isBookmarked
                ? 'rtv-cta-primary border-transparent opacity-100 shadow-lg'
                : 'bg-black/65 border-white/15 text-white opacity-85 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:bg-white/20'
            }`}
          >
            <RiffanBookmarkIcon size={15} tone="current" active={isBookmarked} animate="none" />
          </button>
        )}
      </div>
    </div>
  );
};
