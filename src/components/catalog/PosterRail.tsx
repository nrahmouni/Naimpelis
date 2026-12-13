import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';

export function PosterRail({ lang, children, className }: React.PropsWithChildren<{ lang: AppLanguage; className: string }>) {
  const rail = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  useEffect(() => {
    const node = rail.current!;
    function measure() {
      const start = node.scrollLeft <= 1;
      const end = node.scrollLeft + node.clientWidth >= node.scrollWidth - 1;
      setEdges(old => old.start === start && old.end === end ? old : { start, end });
    }
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(node);
    node.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      node.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [React.Children.count(children)]);
  function move(direction: number) {
    const node = rail.current!;
    node.scrollBy({ left: direction * node.clientWidth * .86,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  return <div className="poster-shelf">
    <button className="shelf-step" disabled={edges.start} type="button" onClick={() => move(-1)}
      aria-label={pickLang(lang,{es:'Títulos anteriores',ca:'Títols anteriors',en:'Previous titles'})}><ChevronLeft /></button>
    <div ref={rail} className={className}>{children}</div>
    <button className="shelf-step" disabled={edges.end} type="button" onClick={() => move(1)}
      aria-label={pickLang(lang,{es:'Más títulos',ca:'Més títols',en:'More titles'})}><ChevronRight /></button>
  </div>;
}
