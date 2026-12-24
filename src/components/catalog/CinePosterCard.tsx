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
import { CinematicTrailerPreview } from '../ui/CinematicTrailerPreview';
import { getTheatricalReleaseState } from '../../utils/theatricalRelease';
import { computeCineCardTilt, MAX_CINE_TILT_DEG } from '../../core/cine/cineTiltMath';
import { buildCineProgressKey, useCineStore } from '../../core/cine/useCineStore';
import { Info, Play } from 'lucide-react';
import { WatchlistMorphIcon } from '../../design-system/primitives/WatchlistMorphIcon';
import { sanitizeCatalogSynopsis } from '../../utils/editorialText';

export interface CinePosterCardProps {
  item: CatalogMovie;
  lang?: AppLanguage;
  forcedKind?: 'movie' | 'tv';
  force4kGlow?: boolean;
  rankIndex?: number;
  variant?: 'poster' | 'tall' | 'ranked' | 'landscape';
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
  variant = 'poster',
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
  const isLandscape = variant === 'landscape';
  const isTall = variant === 'tall';
  const isRanked = variant === 'ranked' && typeof rankIndex === 'number';
  const aspectClass = isLandscape ? 'aspect-video' : isTall ? 'aspect-[9/14]' : 'aspect-[2/3]';
  const artSrc = isLandscape ? normalized.backdrop || normalized.poster : normalized.poster || normalized.backdrop;
  const theatrical = getTheatricalReleaseState(normalized, lang);
  const is4kCard = normalized.is4k === true;
  const ratingFormatted = formatRatingTen(normalized.rating);
  const overview = sanitizeCatalogSynopsis(normalized.overview, '', 140);
  const [previewActive, setPreviewActive] = React.useState(false);
  const [previewMounted, setPreviewMounted] = React.useState(false);
  const previewTimerRef = React.useRef<number | null>(null);
  const prefetchedBackdropRef = React.useRef<string>('');
  const progressKey = buildCineProgressKey(
    normalized.mediaType,
    normalized.tmdbId,
    normalized.id
  );
  const progressRatio = useCineStore((s) => s.progressMap[progressKey]?.ratio ?? 0);

  React.useEffect(() => () => {
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
  }, []);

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

  // Update only the active card's CSS custom properties on GPU; zero React re-renders.
  const movePoster = (event: React.PointerEvent<HTMLDivElement>) => {
    if (
      event.pointerType !== 'mouse' ||
      document.documentElement.dataset.lite === 'true' ||
      !window.matchMedia('(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)').matches
    ) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const tilt = computeCineCardTilt(
      event.clientX - rect.left,
      event.clientY - rect.top,
      rect.width,
      rect.height,
      MAX_CINE_TILT_DEG
    );
    const style = event.currentTarget.style;
    style.setProperty('--cine-rx', `${tilt.rx}deg`);
    style.setProperty('--cine-ry', `${tilt.ry}deg`);
    style.setProperty('--cine-tx', `${tilt.tx}px`);
    style.setProperty('--cine-ty', `${tilt.ty}px`);
    style.setProperty('--cine-glare-x', `${tilt.glareX}%`);
    style.setProperty('--cine-glare-y', `${tilt.glareY}%`);
  };

  const resetPoster = (event: React.PointerEvent<HTMLDivElement>) => {
    const style = event.currentTarget.style;
    style.removeProperty('--cine-rx');
    style.removeProperty('--cine-ry');
    style.removeProperty('--cine-tx');
    style.removeProperty('--cine-ty');
    style.removeProperty('--cine-glare-x');
    style.removeProperty('--cine-glare-y');
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
  };

  const prefetchBackdrop = () => {
    const backdropUrl = normalized.backdrop;
    if (!backdropUrl || backdropUrl === normalized.poster || prefetchedBackdropRef.current === backdropUrl) {
      return;
    }
    prefetchedBackdropRef.current = backdropUrl;
    const img = new Image();
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.src = backdropUrl;
    void img.decode().catch(() => {});
  };

  const handleWarmIntent = () => {
    prefetchBackdrop();
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
    }
    previewTimerRef.current = window.setTimeout(() => {
      previewTimerRef.current = null;
      setPreviewMounted(true);
    }, 720);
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
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    if (normalized.tmdbId) {
      cancelFocusDwellPrewarm(String(normalized.tmdbId));
    }
  };

  return (
    <div
      data-preview-active={previewActive}
      onPointerMove={movePoster}
      onPointerLeave={resetPoster}
      onPointerCancel={resetPoster}
      className={`group relative flex flex-col gap-1.5 min-w-0 rtv-contain-card rtv-poster-tile rtv-cinematic-card rtv-motion-poster rtv-tilt-stage ${isRanked ? 'rtv-rank-card pl-6 sm:pl-8' : ''} ${className}`}
    >
      <div className="relative rtv-tilt-plane">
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
          <div className={`rtv-poster-art relative ${aspectClass} w-full rounded-xl overflow-hidden bg-[var(--bg-elevated)] border border-white/[0.06]`}>
            <div className="w-full h-full">
              <PosterImage
                src={artSrc}
                alt={normalized.title}
                aspect={isLandscape ? 'video' : 'poster'}
                priority={priority}
                imgClassName="rtv-obsidian-poster-image"
                fallbackTitle={normalized.title}
                fallbackIcon={fallbackIcon}
              />

              <span className="rtv-cine-card-glare" aria-hidden="true" />
              <span className="rtv-motion-poster-light" aria-hidden="true"/>
              <span className="rtv-motion-glow" aria-hidden="true"/>
              {typeof rankIndex === 'number' && !isRanked && (
                <span className="rtv-ranking pointer-events-none absolute -bottom-1 left-2 font-display font-black text-5xl sm:text-6xl leading-none text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.95)] tabular-nums tracking-tighter">
                  {rankIndex}
                </span>
              )}

              {theatrical?.isTheatricalOnly ? (
                <span
                  title={theatrical.noticeText}
                  className="pointer-events-none absolute top-2 left-2 max-w-[calc(100%-3.25rem)] z-10 px-2 py-0.5 rounded-md bg-black/88 text-[10px] sm:text-[11px] font-semibold text-amber-200 leading-tight"
                >
                  {theatrical.badgeText}
                </span>
              ) : is4kCard ? (
                <span className="pointer-events-none absolute top-2 left-2 z-10 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-bold tracking-wide text-white">
                  4K
                </span>
              ) : null}

              {progressRatio > 0.02 && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-2 bottom-2 z-10 h-1 rounded-full bg-white/25 overflow-hidden"
                >
                  <span
                    className="block h-full rounded-full bg-white origin-left"
                    style={{ transform: `scaleX(${Math.min(1, progressRatio)})` }}
                  />
                </span>
              )}
            </div>
          </div>

          <div className="rtv-poster-caption px-0.5 pt-1.5 min-w-0">
            <p className="font-semibold text-[13px] sm:text-sm text-[var(--text-primary)] leading-snug line-clamp-1">
              {normalized.title}
            </p>
            {(primaryLabel || ratingFormatted) && (
              <p className="flex items-center gap-1 text-xs text-zinc-400 mt-0.5 tabular-nums leading-tight truncate">
                {primaryLabel && <span className="truncate">{primaryLabel}</span>}
                {primaryLabel && ratingFormatted && (
                  <span aria-hidden="true" className="text-zinc-600 shrink-0">·</span>
                )}
                {ratingFormatted && (
                  <span
                    title={pickLang(lang, {
                      es: `Valoración media: ${ratingFormatted}`,
                      ca: `Valoració mitjana: ${ratingFormatted}`,
                      en: `Average rating: ${ratingFormatted}`,
                    })}
                    className="inline-flex items-center gap-0.5 text-zinc-200 font-medium shrink-0"
                  >
                    <span aria-hidden="true" className="text-amber-400">★</span>
                    <span>{ratingFormatted}</span>
                  </span>
                )}
              </p>
            )}
          </div>
        </a>

        {isRanked && (
          <span aria-hidden="true" className="rtv-rank-stroke pointer-events-none absolute -left-6 sm:-left-8 bottom-12 z-20 text-[64px] sm:text-[80px] transition-transform duration-300">
            {rankIndex}
          </span>
        )}
        <div className={`rtv-obsidian-overlay pointer-events-none absolute inset-x-0 top-0 ${aspectClass} z-10 rounded-xl`}>
          <div className="rtv-obsidian-card-panel">
            <div className="rtv-obsidian-card-actions">
              <button type="button"
                aria-label={pickLang(lang, { es: onPlay && !theatrical?.isTheatricalOnly ? (normalized.mediaType === 'tv' ? 'Ver episodios' : 'Reproducir') : 'Ver detalles', ca: onPlay && !theatrical?.isTheatricalOnly ? (normalized.mediaType === 'tv' ? 'Veure episodis' : 'Reproduir') : 'Veure detalls', en: onPlay && !theatrical?.isTheatricalOnly ? (normalized.mediaType === 'tv' ? 'Episodes' : 'Play') : 'View details' }) + ': ' + normalized.title}
                onClick={(event) => {
                  event.stopPropagation();
                  rememberPoster(event.currentTarget);
                  triggerHaptic('light');
                  if (onPlay && !theatrical?.isTheatricalOnly) onPlay(normalized);
                  else onSelect(normalized);
                }}
                className="rtv-obsidian-play">
                {onPlay && !theatrical?.isTheatricalOnly ? <Play className="w-5 h-5 ml-0.5 fill-current" aria-hidden="true" /> : <Info className="w-5 h-5" aria-hidden="true" />}
              </button>
              <span className="rtv-obsidian-action-label" aria-hidden="true">
                {onPlay && !theatrical?.isTheatricalOnly
                  ? pickLang(lang, { es: normalized.mediaType === 'tv' ? 'Episodios' : 'Reproducir', ca: normalized.mediaType === 'tv' ? 'Episodis' : 'Reproduir', en: normalized.mediaType === 'tv' ? 'Episodes' : 'Play' })
                  : pickLang(lang, { es: 'Detalles', ca: 'Detalls', en: 'Details' })}
              </span>
            </div>
            <div className="rtv-obsidian-card-meta" aria-hidden="true">
              {ratingFormatted && <strong>★ {ratingFormatted}</strong>}
              {[normalized.year, genreOrDuration].filter(Boolean).join(' · ')}
            </div>
            {overview && <p className="rtv-obsidian-card-synopsis" aria-hidden="true">{overview}</p>}
          </div>
        </div>
        {normalized.tmdbId && previewMounted && <CinematicTrailerPreview key={String(normalized.mediaType)+':'+normalized.tmdbId} item={normalized} kind={normalized.mediaType==='tv'?'tv':'movie'} lang={lang} compact onActiveChange={setPreviewActive}/>}
        <span className="sr-only" aria-live="polite">{isBookmarked?pickLang(lang,{es:'En mi lista',ca:'A la meva llista',en:'In my list'}):''}</span>
        {onToggleBookmark && (
          <button
            data-riffi-stealable="true"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic('light');
              onToggleBookmark(normalized, e);
            }}
            aria-label={isBookmarked ? pickLang(lang, { es: 'Quitar de mi lista', ca: 'Treure de la meva llista', en: 'Remove from my list' }) + ': ' + normalized.title : pickLang(lang, { es: 'Guardar en mi lista', ca: 'Desar a la meva llista', en: 'Save to my list' }) + ': ' + normalized.title}
            title={isBookmarked ? pickLang(lang, { es: 'Quitar de Mi lista', ca: 'Treure de La meva llista', en: 'Remove from My list' }) : pickLang(lang, { es: 'Guardar en Mi lista', ca: 'Desar a La meva llista', en: 'Save to My list' })}
            aria-pressed={isBookmarked}
            className={`rtv-poster-save absolute top-1.5 right-1.5 z-20 w-10 h-10 rounded-full flex items-center justify-center cursor-pointer active:scale-90 transition-all ${
              isBookmarked
                ? 'bg-white text-black opacity-100 shadow-md'
                : 'bg-black/78 text-white opacity-100 pointer-events-auto sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-visible:opacity-100 hover:bg-black/92 border border-white/15'
            }`}
          >
            <WatchlistMorphIcon saved={isBookmarked} size={20} />
          </button>
        )}
      </div>
    </div>
  );
});
CinePosterCard.displayName = 'CinePosterCard';
