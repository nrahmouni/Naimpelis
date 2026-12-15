import React, { useLayoutEffect, useRef } from 'react';

let origin: { x: number; y: number; time: number } | undefined;

export function rememberPoster(element: HTMLElement) {
  const box = (element.querySelector('.rtv-poster-art') || element).getBoundingClientRect();
  origin = { x: box.left + box.width / 2, y: box.top + box.height / 2, time: performance.now() };
}

// The grip alone owns the gesture. Lists, video controls and close buttons
// retain their native scrolling, focus and keyboard behaviour.
export function SheetGrip({ dismiss, fromPoster = false }: { dismiss: () => void; fromPoster?: boolean }) {
  const grip = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const panel = grip.current?.parentElement;
    const point = origin;
    origin = undefined;
    if (!panel?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (!fromPoster) return;
    const rect = panel.getBoundingClientRect();
    const start = point && performance.now() - point.time < 1000
      ? 'translate(' + (point.x - rect.x - rect.width / 2) + 'px,' + (point.y - rect.y - rect.height / 2) + 'px) scale(.38)'
      : 'translateY(20px) scale(.98)';
    const animation = panel.animate([{ transform: start, opacity: .15 }, { transform: 'none', opacity: 1 }],
      { duration: 255, easing: 'cubic-bezier(.2,.8,.2,1)' });
    return () => animation.cancel();
  }, [fromPoster]);

  function finish(event: React.PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    const distance = event.clientY - drag.current.y;
    drag.current = null;
    const panel = event.currentTarget.parentElement!;
    panel.style.removeProperty('translate');
    if (event.type === 'pointerup' && distance >= 76) dismiss();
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
