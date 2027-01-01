import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { useRailKeyboardNav } from '../../hooks/useRailKeyboardNav';

export function PosterRail({ lang, children, className }: React.PropsWithChildren<{ lang: AppLanguage; className: string }>) {
  const rail = useRef<HTMLDivElement>(null);
  const shelf = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true, page: 0, totalPages: 1 });

  useEffect(() => {
    const node = rail.current;
    if (!node) return;
    function measure() {
      if (!node) return;
      const start = node.scrollLeft <= 2;
      const end = node.scrollLeft + node.clientWidth >= node.scrollWidth - 2;
      const totalPages = Math.max(1, Math.min(6, Math.ceil(node.scrollWidth / Math.max(1, node.clientWidth))));
      const maxScroll = Math.max(1, node.scrollWidth - node.clientWidth);
      const ratio = Math.min(1, Math.max(0, node.scrollLeft / maxScroll));
      const page = totalPages > 1 ? Math.round(ratio * (totalPages - 1)) : 0;
      setEdges((old) =>
        old.start === start && old.end === end && old.page === page && old.totalPages === totalPages
          ? old
          : { start, end, page, totalPages }
      );
    }
    let frame = 0;
    function schedule() {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; measure(); });
    }
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(node);
    node.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      node.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', measure);
    };
  }, [React.Children.count(children)]);

  useEffect(() => {
    const node = shelf.current;
    if (!node || typeof IntersectionObserver !== 'function' ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Never hide offscreen rows or animate a row that already contains keyboard focus.
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      if (!node.contains(document.activeElement) &&
          window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
        node.setAttribute('data-obsidian-arrived', 'true');
      }
      observer.disconnect();
    }, { threshold: 0.15 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  function move(direction: number) {
    const node = rail.current;
    if (!node) return;
    // Advance whole cards and leave a familiar title at the edge for orientation.
    const first = node.children[0] as HTMLElement | undefined;
    const second = node.children[1] as HTMLElement | undefined;
    const step = first && second ? second.offsetLeft - first.offsetLeft : 0;
    const page = step > 0 ? Math.max(1, Math.floor(node.clientWidth / step) - 1) : 1;
    const left = step > 0
      ? (Math.round(node.scrollLeft / step) + direction * page) * step
      : node.scrollLeft + direction * node.clientWidth;
    node.scrollTo({
      left,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }

  // Mejora 49: shared keyboard nav (Home/End jump to the edges, Enter opens
  // the first/last card) layered on the existing whole-card page stepping
  // used by the chevron buttons.
  const railNav = useRailKeyboardNav<HTMLDivElement>({
    railLabel: pickLang(lang, {
      es: 'Fila de títulos desplazable. Usa las flechas para explorar, Enter para abrir',
      ca: 'Fila de títols desplaçable. Fes servir les fletxes per explorar, Enter per obrir',
      en: 'Scrollable titles row. Use arrow keys to explore, Enter to open',
    }),
  });

  // Arrow keys keep the card-snapped page step; Home/End/Enter delegate to
  // the shared hook (which skips keys it does not handle).
  const handleRailKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      move(1);
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      move(-1);
      return;
    }
    railNav.handleKeyDown(e);
  };

  return (
    <div ref={shelf} className="poster-shelf group/shelf relative">
      <button
        className="shelf-step"
        disabled={edges.start}
        type="button"
        onClick={() => move(-1)}
        aria-label={pickLang(lang, { es: 'Títulos anteriores', ca: 'Títols anteriors', en: 'Previous titles' })}
      >
        <ChevronLeft className="w-5 h-5" aria-hidden="true" />
      </button>
      <div
        ref={railNav.ref}
        role="region"
        aria-label={railNav.ariaLabel}
        tabIndex={0}
        data-rail-keyboard-nav="true"
        onKeyDown={handleRailKeyDown}
        className={`${className} rtv-scroll-fade-x no-scrollbar`}
      >
        {children}
      </div>
      <button
        className="shelf-step"
        disabled={edges.end}
        type="button"
        onClick={() => move(1)}
        aria-label={pickLang(lang, { es: 'Más títulos', ca: 'Més títols', en: 'More titles' })}
      >
        <ChevronRight className="w-5 h-5" aria-hidden="true" />
      </button>
      {edges.totalPages > 1 && (
        <div className="flex items-center justify-end gap-1 pt-1.5 pr-1" aria-hidden="true">
          {Array.from({ length: edges.totalPages }).map((_, idx) => (
            <span
              key={idx}
              className={`h-[3px] rounded-full transition-all duration-200 ${
                idx === edges.page ? 'w-5 bg-white/85' : 'w-2 bg-white/20'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
