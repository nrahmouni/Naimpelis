import React, { useLayoutEffect, useRef } from 'react';

let origin: { art: Element; time: number } | undefined;
const targets = new WeakMap<HTMLElement, Element>();

export function rememberPoster(element: HTMLElement) {
  const art = element.closest('.rtv-art-frame') || element.querySelector('.rtv-poster-art') || element;
  origin = { art, time: performance.now() };
}

function posterTransform(panel: HTMLElement) {
  const box = targets.get(panel)?.getBoundingClientRect();
  if (!box || !box.width || box.bottom <= 0 || box.top >= window.innerHeight ||
      box.right <= 0 || box.left >= window.innerWidth) return 'translateY(22px) scale(.97)';
  const rect = panel.getBoundingClientRect();
  const x = box.left + box.width / 2 - rect.left - rect.width / 2;
  const y = box.top + box.height / 2 - rect.top - rect.height / 2;
  const scale = Math.min(.85, box.width / rect.width, box.height / rect.height);
  return `translate(${x}px,${y}px) scale(${scale})`;
}

export function dismissDetails(panel: HTMLElement | null, close: () => void) {
  if (!panel?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return close();
  if (panel.dataset.closing) return;
  panel.dataset.closing = 'true';
  const exit = panel.animate([{ transform: 'none', opacity: 1 }, { transform: posterTransform(panel), opacity: 0 }],
    { duration: 185, easing: 'cubic-bezier(.4,0,.7,.5)', fill: 'forwards' });
  exit.onfinish = () => {
    if (panel.isConnected) close();
  };
}

// The grip alone owns the gesture. Lists, video controls and close buttons
// retain their native scrolling, focus and keyboard behaviour.
export function SheetGrip({ dismiss, fromPoster = false }: { dismiss: () => void; fromPoster?: boolean }) {
  const grip = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const panel = grip.current?.parentElement;
    const point = origin;
    if (fromPoster) origin = undefined;
    if (!panel?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (fromPoster && point && performance.now() - point.time < 1200) targets.set(panel, point.art);
    const start = fromPoster ? posterTransform(panel) : 'translateY(28px)';
    const animation = panel.animate([{ transform: start, opacity: .15 }, { transform: 'none', opacity: 1 }],
      { duration: fromPoster ? 315 : 225, easing: 'cubic-bezier(.2,.8,.2,1)' });
    return () => animation.cancel();
  }, [fromPoster]);

  // Reserve the inner edge for a horizontal back gesture. Leave the outer
  // edge to the OS and ignore controls, horizontal rails and vertical scroll.
  useLayoutEffect(() => {
    const panel = grip.current?.parentElement;
    if (!panel) return;
    let start: Touch | undefined;
    function begin(event: TouchEvent) {
      start = undefined;
      if (!panel || event.touches.length !== 1 || !(event.target instanceof Element)) return;
      if (event.target.closest('button,a,input,video,iframe,select,[role=slider],.overflow-x-auto')) return;
      const touch = event.touches[0];
      const x = touch.clientX - panel.getBoundingClientRect().left;
      if (x >= 20 && x <= 52) start = touch;
    }
    function end(event: TouchEvent) {
      const first = start;
      start = undefined;
      const last = event.changedTouches[0];
      if (!first || !last || first.identifier !== last.identifier || event.touches.length) return;
      const dx = last.clientX - first.clientX;
      if (panel && dx > 96 && Math.abs(last.clientY - first.clientY) < 36) dismissDetails(panel, dismiss);
    }
    panel.addEventListener('touchstart', begin, { passive: true });
    panel.addEventListener('touchend', end, { passive: true });
    return () => {
      panel.removeEventListener('touchstart', begin);
      panel.removeEventListener('touchend', end);
    };
  }, [dismiss]);

  function finish(event: React.PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    const distance = event.clientY - drag.current.y;
    drag.current = null;
    const panel = event.currentTarget.parentElement!;
    panel.style.removeProperty('translate');
    const closing = event.type === 'pointerup' && distance >= 76;
    if (!panel.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      if (closing) dismiss();
      return;
    }
    const offset = Math.max(0, Math.min(140, distance * .75));
    const settle = panel.animate([
      { translate: '0 ' + offset + 'px', opacity: 1 },
      { translate: closing ? '0 100%' : '0 0', opacity: closing ? 0 : 1 },
    ], { duration: closing ? 180 : 240, easing: 'cubic-bezier(.2,.8,.25,1)' });
    if (closing) settle.onfinish = () => { if (panel.isConnected) dismiss(); };
  }

  return <div ref={grip} aria-hidden="true" className="rtv-sheet-grip"
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { id: event.pointerId, y: event.clientY };
    }}
    onPointerMove={event => {
      if (drag.current?.id !== event.pointerId || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      const dy = Math.max(0, event.clientY - drag.current.y);
      event.currentTarget.parentElement!.style.translate = '0 ' + Math.min(140, dy * .75) + 'px';
    }}
    onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
  />;
}
