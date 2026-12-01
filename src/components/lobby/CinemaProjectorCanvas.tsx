import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { CinematicNebulaCanvas } from './CinematicNebulaCanvas';

export interface CinemaProjectorCanvasHandle {
  playEnterTransition: (commit: () => void) => void;
}

interface CinemaProjectorCanvasProps {
  className?: string;
}

export const CinemaProjectorCanvas = React.forwardRef<
  CinemaProjectorCanvasHandle,
  CinemaProjectorCanvasProps
>(({ className = '' }, ref) => {
  const [flareActive, setFlareActive] = useState(false);
  const timerRef = useRef<number | null>(null);
  const committedRef = useRef(false);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      playEnterTransition(commit: () => void) {
        if (committedRef.current) {
          commit();
          return;
        }
        committedRef.current = true;
        setFlareActive(true);
        const reduced =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const delayMs = reduced ? 20 : 170;
        if (timerRef.current !== null) {
          window.clearTimeout(timerRef.current);
        }
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          committedRef.current = false;
          commit();
        }, delayMs);
      },
    }),
    []
  );

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#000000] ${className}`}
      aria-hidden="true"
    >
      <CinematicNebulaCanvas />

      {/* Optical projector beam cone */}
      <div
        className={`absolute inset-x-0 top-0 h-[72vh] transition-all duration-300 ease-out ${
          flareActive ? 'opacity-100 scale-105' : 'opacity-65 scale-100'
        }`}
        style={{
          background:
            'radial-gradient(ellipse 64% 52% at 50% -6%, rgba(124, 58, 237, 0.24) 0%, rgba(56, 189, 248, 0.08) 42%, rgba(0, 0, 0, 0) 76%)',
        }}
      />

      {/* Vignette edge polish */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(0,0,0,0) 35%, rgba(0,0,0,0.78) 100%)',
        }}
      />
    </div>
  );
});

CinemaProjectorCanvas.displayName = 'CinemaProjectorCanvas';
