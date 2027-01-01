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
  /** Above-the-fold hero/LCP artwork: forces eager loading + high fetch priority. */
  eager?: boolean;
}

const ASPECT_CLASSES: Record<NonNullable<PosterImageProps['aspect']>, string> = {
  poster: 'aspect-[2/3]',
  video: 'aspect-video',
  square: 'aspect-square',
  none: '',
};

const MAX_DECODED_POSTER_CACHE = 320;
const decodedPosterUrlCache = new Set<string>();

function rememberDecodedPosterUrl(url: string): void {
  if (!url) return;
  if (decodedPosterUrlCache.has(url)) return;
  if (decodedPosterUrlCache.size >= MAX_DECODED_POSTER_CACHE) {
    const oldest = decodedPosterUrlCache.values().next().value;
    if (oldest) decodedPosterUrlCache.delete(oldest);
  }
  decodedPosterUrlCache.add(url);
}

/**
 * Fixed-aspect progressive artwork frame preventing Cumulative Layout Shift (CLS = 0)
 * with instant paint for already-decoded URLs, shimmer skeleton until loaded, and clean fallback.
 */
export const PosterImage: React.FC<PosterImageProps> = React.memo(({
  src,
  alt,
  aspect = 'poster',
  className = '',
  imgClassName = 'object-cover',
  priority = false,
  eager = false,
  fallbackTitle,
  fallbackIcon,
}) => {
  const rawSrc = typeof src === 'string' ? src.trim() : '';
  const cleanSrc = rawSrc
    ? adaptTmdbImageUrl(rawSrc, aspect === 'video' ? 'backdrop' : 'poster')
    : '';
  const isKnownDecoded = Boolean(cleanSrc && decodedPosterUrlCache.has(cleanSrc));
  const srcSet = useMemo(() => {
    if (!cleanSrc) return undefined;
    return aspect === 'video' ? buildBackdropSrcSet(cleanSrc) : buildPosterSrcSet(cleanSrc);
  }, [cleanSrc, aspect]);
  const sizesAttr =
    aspect === 'video'
      ? '(max-width: 640px) 92vw, (max-width: 1024px) 50vw, 480px'
      : '(max-width: 640px) 44vw, (max-width: 1024px) 22vw, 220px';
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>(
    !cleanSrc ? 'error' : isKnownDecoded ? 'loaded' : 'loading'
  );
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!cleanSrc) {
      setStatus((prev) => (prev === 'error' ? prev : 'error'));
      return;
    }
    if (decodedPosterUrlCache.has(cleanSrc)) {
      setStatus((prev) => (prev === 'loaded' ? prev : 'loaded'));
      return;
    }
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      rememberDecodedPosterUrl(cleanSrc);
      setStatus((prev) => (prev === 'loaded' ? prev : 'loaded'));
    } else {
      setStatus((prev) => (prev === 'loading' ? prev : 'loading'));
    }
  }, [cleanSrc]);

  return (
    <div
      className={`rtv-poster-frame relative overflow-hidden bg-[#08080C] ${ASPECT_CLASSES[aspect]} ${className}`}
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
          loading={priority || eager ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={priority || eager ? 'high' : 'low'}
          referrerPolicy="no-referrer"
          onLoad={() => {
            rememberDecodedPosterUrl(cleanSrc);
            setStatus((prev) => (prev === 'loaded' ? prev : 'loaded'));
          }}
          onError={() => setStatus((prev) => (prev === 'error' ? prev : 'error'))}
          className={`w-full h-full ${
            /\bobject-(contain|fill|none|scale-down|cover)\b/.test(imgClassName) ? '' : 'object-cover '
          }transition-opacity duration-300 ease-out ${imgClassName} ${
            status === 'loaded' ? 'opacity-100' : 'opacity-0'
          }`}
        />
      ) : (
        <div className="rtv-poster-fallback absolute inset-0 flex flex-col items-center justify-center p-2 text-center text-zinc-200">
          <div className="w-8 h-8 rounded-xl bg-white/[0.08] border border-white/[0.12] flex items-center justify-center mb-1 text-zinc-100">
            {fallbackIcon ?? <Film className="w-4 h-4" />}
          </div>
          {fallbackTitle && (
            <span className="rtv-poster-fallback-title text-[11px] font-semibold text-zinc-100 line-clamp-2 leading-snug px-1">
              {fallbackTitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
});
PosterImage.displayName = 'PosterImage';
