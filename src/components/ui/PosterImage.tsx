import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Film } from 'lucide-react';
import { adaptTmdbImageUrl } from '../../utils/networkAdaptation';
import { buildBackdropSrcSet, buildPosterSrcSet } from '../../utils/imageUrl';

export interface PosterImageProps {
  src?: string | null;
  alt: string;
  aspect?: 'poster' | 'video' | 'square' | 'none';
  className?: string;
  imgClassName?: string;
  priority?: boolean;
  fallbackTitle?: string;
  fallbackIcon?: React.ReactNode;
}

const ASPECT_CLASSES: Record<NonNullable<PosterImageProps['aspect']>, string> = {
  poster: 'aspect-[2/3]',
  video: 'aspect-video',
  square: 'aspect-square',
  none: '',
};

/**
 * Fixed-aspect progressive artwork frame preventing Cumulative Layout Shift (CLS = 0)
 * with a subtle shimmer skeleton until loaded and clean broken-image fallback.
 */
export const PosterImage: React.FC<PosterImageProps> = React.memo(({
  src,
  alt,
  aspect = 'poster',
  className = '',
  imgClassName = 'object-cover',
  priority = false,
  fallbackTitle,
  fallbackIcon,
}) => {
  const rawSrc = typeof src === 'string' ? src.trim() : '';
  const cleanSrc = rawSrc
    ? adaptTmdbImageUrl(rawSrc, aspect === 'video' ? 'backdrop' : 'poster')
    : '';
  const srcSet = useMemo(() => {
    if (!cleanSrc) return undefined;
    return aspect === 'video' ? buildBackdropSrcSet(cleanSrc) : buildPosterSrcSet(cleanSrc);
  }, [cleanSrc, aspect]);
  const sizesAttr =
    aspect === 'video'
      ? '(max-width: 640px) 92vw, (max-width: 1024px) 50vw, 480px'
      : '(max-width: 640px) 44vw, (max-width: 1024px) 22vw, 220px';
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>(
    cleanSrc ? 'loading' : 'error'
  );
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!cleanSrc) {
      setStatus((prev) => (prev === 'error' ? prev : 'error'));
      return;
    }
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setStatus((prev) => (prev === 'loaded' ? prev : 'loaded'));
    } else {
      setStatus((prev) => (prev === 'loading' ? prev : 'loading'));
    }
  }, [cleanSrc]);

  return (
    <div
      className={`relative overflow-hidden bg-[var(--bg-elevated)] ${ASPECT_CLASSES[aspect]} ${className}`}
    >
      {status === 'loading' && (
        <div
          aria-hidden="true"
          className="absolute inset-0 skeleton-shimmer bg-[#08080D]"
        />
      )}

      {cleanSrc && status !== 'error' ? (
        <img
          ref={imgRef}
          src={cleanSrc}
          srcSet={srcSet}
          sizes={srcSet ? sizesAttr : undefined}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={priority ? 'high' : 'low'}
          referrerPolicy="no-referrer"
          onLoad={() => setStatus((prev) => (prev === 'loaded' ? prev : 'loaded'))}
          onError={() => setStatus((prev) => (prev === 'error' ? prev : 'error'))}
          className={`w-full h-full transition-opacity duration-300 ease-out ${imgClassName} ${
            status === 'loaded' ? 'opacity-100' : 'opacity-0'
          }`}
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-3 text-center bg-gradient-to-br from-[#0F0F16] via-[#09090E] to-[#000000] text-zinc-400">
          <div className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center mb-1.5 text-zinc-400">
            {fallbackIcon ?? <Film className="w-4 h-4" />}
          </div>
          {fallbackTitle && (
            <span className="text-[11px] font-semibold text-zinc-300 line-clamp-2 leading-snug">
              {fallbackTitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
});
PosterImage.displayName = 'PosterImage';
