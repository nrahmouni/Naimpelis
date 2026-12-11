import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { prefetchRailWindowImages } from '../../utils/predictivePrefetch';

export interface VirtualizedRailProps<T> {
  items: T[];
  itemWidth: number;
  gap?: number;
  overscan?: number;
  minTrackHeight?: number;
  getKey: (item: T, index: number) => string;
  getImageUrl?: (item: T) => string | undefined | null;
  renderItem: (item: T, index: number) => React.ReactNode;
  className?: string;
  ariaLabel?: string;
}

/**
 * GPU-Accelerated Virtualized Horizontal Rail (Netflix Smart-TV Model)
 * - Mounts ONLY items visible inside the scroll viewport + `overscan` (default 3) buffer items per side.
 * - Uses `transform: translate3d(x, 0, 0)` positioning inside a single sized track so scrolling avoids layout thrash.
 * - Auto-measures child height cleanly so the track never collapses vertically.
 * - Automatically triggers directional image prefetching for the next 10 cards in scroll direction.
 */
export function VirtualizedRail<T>({
  items,
  itemWidth,
  gap = 12,
  overscan = 3,
  minTrackHeight = 80,
  getKey,
  getImageUrl,
  renderItem,
  className = '',
  ariaLabel,
}: VirtualizedRailProps<T>) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const firstChildRef = useRef<HTMLDivElement>(null);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(1120);
  const [measuredHeight, setMeasuredHeight] = useState<number>(minTrackHeight);
  const isLiteMode =
    typeof document !== 'undefined' && document.documentElement.dataset.lite === 'true';
  const lastScrollRef = useRef(0);
  const directionRef = useRef<1 | -1>(1);
  const rafRef = useRef<number | null>(null);

  const stride = Math.max(40, itemWidth + gap);
  const totalWidth = items.length > 0 ? items.length * stride - gap : 0;

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || 1120;
      setViewportWidth((prev) => (prev === w ? prev : w));
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure, { passive: true });
    return () => window.removeEventListener('resize', measure);
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      const nextLeft = el.scrollLeft;
      directionRef.current = nextLeft >= lastScrollRef.current ? 1 : -1;
      lastScrollRef.current = nextLeft;
      setScrollLeft(nextLeft);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const { startIndex, endIndex } = useMemo(() => {
    if (items.length === 0) return { startIndex: 0, endIndex: -1 };
    const firstVisible = Math.floor(scrollLeft / stride);
    const visibleCount = Math.ceil(viewportWidth / stride);
    const start = Math.max(0, firstVisible - overscan);
    const end = Math.min(items.length - 1, firstVisible + visibleCount + overscan);
    return { startIndex: start, endIndex: end };
  }, [items.length, scrollLeft, stride, viewportWidth, overscan]);

  const imageUrls = useMemo(
    () => (getImageUrl ? items.map((it) => getImageUrl(it)) : []),
    [items, getImageUrl]
  );

  useEffect(() => {
    if (!imageUrls.length || endIndex < startIndex) return;
    const anchor = directionRef.current >= 0 ? endIndex : startIndex;
    prefetchRailWindowImages(imageUrls, anchor, directionRef.current, 10);
  }, [imageUrls, startIndex, endIndex]);

  const visibleSlice = useMemo(() => {
    if (endIndex < startIndex) return [] as Array<{ item: T; index: number }>;
    const slice: Array<{ item: T; index: number }> = [];
    for (let i = startIndex; i <= endIndex; i++) {
      slice.push({ item: items[i], index: i });
    }
    return slice;
  }, [items, startIndex, endIndex]);

  useLayoutEffect(() => {
    const node = firstChildRef.current;
    if (!node) return;
    const updateH = () => {
      const h = Math.ceil(node.getBoundingClientRect().height);
      if (h > 20) {
        setMeasuredHeight((prev) => (Math.abs(prev - h) > 2 ? h : prev));
      }
    };
    updateH();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateH);
      ro.observe(node);
      return () => ro.disconnect();
    }
    return undefined;
  }, [visibleSlice.length, itemWidth]);

  // Keyboard navigation across virtualized horizontal rail
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const el = scrollerRef.current;
      if (!el || items.length === 0) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        el.scrollBy({ left: stride * 2, behavior: 'smooth' });
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        el.scrollBy({ left: -stride * 2, behavior: 'smooth' });
      } else if (e.key === 'Home') {
        e.preventDefault();
        el.scrollTo({ left: 0, behavior: 'smooth' });
      } else if (e.key === 'End') {
        e.preventDefault();
        el.scrollTo({ left: totalWidth, behavior: 'smooth' });
      }
    },
    [items.length, stride, totalWidth]
  );

  // Keep TV/keyboard focused cards centered smoothly inside horizontal scroller
  const handleFocusCapture = useCallback((e: React.FocusEvent<HTMLDivElement>) => {
    const el = scrollerRef.current;
    const target = e.target as HTMLElement | null;
    if (!el || !target || target === el) return;
    const containerRect = el.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const targetCenter = targetRect.left - containerRect.left + el.scrollLeft + targetRect.width / 2;
    const desiredLeft = Math.max(0, targetCenter - el.clientWidth / 2);
    if (Math.abs(desiredLeft - el.scrollLeft) > 32) {
      el.scrollTo({ left: desiredLeft, behavior: 'smooth' });
    }
  }, []);

  return (
    <div
      ref={scrollerRef}
      role="region"
      aria-roledescription={ariaLabel ? 'carousel' : undefined}
      aria-label={ariaLabel}
      onScroll={handleScroll}
      onKeyDown={handleKeyDown}
      onFocusCapture={handleFocusCapture}
      className={`relative w-full overflow-x-auto no-scrollbar pb-2 ${className}`}
      style={{ WebkitOverflowScrolling: 'touch', contain: 'layout style' }}
    >
      <div
        className="relative"
        style={{ width: `${totalWidth}px`, height: `${measuredHeight}px` }}
      >
        {visibleSlice.map(({ item, index }, sliceIdx) => (
          <div
            key={getKey(item, index)}
            ref={sliceIdx === 0 ? firstChildRef : undefined}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: `${itemWidth}px`,
              transform: `translate3d(${index * stride}px, 0, 0)`,
              willChange: isLiteMode ? 'auto' : 'transform',
            }}
          >
            {renderItem(item, index)}
          </div>
        ))}
      </div>
    </div>
  );
}
