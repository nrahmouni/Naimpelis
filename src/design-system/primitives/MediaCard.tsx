import React from 'react';
import { PosterImage } from '../../components/ui/PosterImage';
import { ProgressBar } from './Card';

export type MediaCardAspect = '2/3' | '16/9' | '1/1';

export interface MediaCardProps {
  src?: string | null;
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  topRight?: React.ReactNode;
  aspect?: MediaCardAspect;
  progressPercent?: number;
  onClick?: () => void;
  tvFocusable?: boolean;
  className?: string;
  /**
   * Mark this card as above-the-fold hero/LCP content so its poster loads eagerly
   * (fetchPriority high). Defaults to false => lazy + async decoding for rails & grids.
   */
  eager?: boolean;
}

const ASPECT_CLASS: Record<MediaCardAspect, string> = {
  '2/3': 'aspect-[2/3]',
  '16/9': 'aspect-video',
  '1/1': 'aspect-square',
};

/**
 * Riffan OS v2 MediaCard — Official 4-radii GPU card used across rails & catalog grids.
 * Preserves aspect ratio, 60fps hover scale, optional watch progress bar, and D-pad focusability.
 */
export const MediaCard: React.FC<MediaCardProps> = React.memo(({
  src,
  title,
  subtitle,
  badge,
  topRight,
  aspect = '2/3',
  progressPercent,
  onClick,
  tvFocusable = true,
  className = '',
  eager = false,
}) => {
  const posterImageAspect = aspect === '16/9' ? 'video' : 'poster';

  return (
    <div
      className={`group relative overflow-hidden rounded-[var(--radius-md)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--brand-glow)]/55 transition-colors rtv-gpu-card ${ASPECT_CLASS[aspect]} ${className}`}
    >
      <button
        type="button"
        onClick={onClick}
        aria-label={title}
        data-tv-focusable={tvFocusable ? 'true' : undefined}
        className="absolute inset-0 z-0 cursor-pointer rounded-[var(--radius-md)] focus:outline-none"
      />
      <div className="absolute inset-0 z-[1] pointer-events-none">
        <PosterImage
          src={src}
          alt={title}
          aspect={posterImageAspect}
          imgClassName="sm:group-hover:scale-105 transition-transform duration-300"
          fallbackTitle={title}
          eager={eager}
        />
      </div>

      {badge && <div className="absolute top-2 left-2 z-10 pointer-events-none">{badge}</div>}
      {topRight && <div className="absolute top-2 right-2 z-10">{topRight}</div>}

      <div className="absolute inset-x-0 bottom-0 z-[2] pt-14 pb-3 px-3 bg-gradient-to-t from-black/95 via-black/75 to-transparent pointer-events-none space-y-1.5">
        <div>
          <div className="font-display font-bold text-xs sm:text-sm text-white leading-snug line-clamp-2">
            {title}
          </div>
          {subtitle && (
            <div className="text-[11px] text-zinc-300 mt-0.5 tabular-nums truncate">{subtitle}</div>
          )}
        </div>
        {typeof progressPercent === 'number' && progressPercent > 0 && (
          <ProgressBar value={progressPercent} tone="brand" label={`Progreso de ${title}`} />
        )}
      </div>
    </div>
  );
});
MediaCard.displayName = 'MediaCard';

export interface PosterProps {
  src?: string | null;
  title: string;
  subtitle?: string;
  onClick?: () => void;
  topRight?: React.ReactNode;
  aspect?: 'poster' | 'video';
  className?: string;
}

export const Poster: React.FC<PosterProps> = ({ aspect = 'poster', ...rest }) => (
  <MediaCard aspect={aspect === 'video' ? '16/9' : '2/3'} {...rest} />
);
