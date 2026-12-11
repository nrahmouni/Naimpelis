import React, { useEffect, useRef } from 'react';

interface MagneticTiltCardProps {
  children: React.ReactNode;
  maxTiltDeg?: number;
  sheenTone?: string;
  className?: string;
}

function isTiltDisabled(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return true;
  if (document.documentElement.dataset.lite === 'true') return true;
  if (document.documentElement.dataset.reducedMotion === 'true') return true;
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

/**
 * Zero-rerender 3D magnetic tilt card driven via requestAnimationFrame and direct DOM style updates.
 */
export const MagneticTiltCard: React.FC<MagneticTiltCardProps> = React.memo(
  ({
    children,
    maxTiltDeg = 5,
    sheenTone = 'rgba(167, 139, 250, 0.14)',
    className = '',
  }) => {
    const cardRef = useRef<HTMLDivElement | null>(null);
    const sheenRef = useRef<HTMLDivElement | null>(null);
    const rafRef = useRef<number | null>(null);

    useEffect(() => {
      return () => {
        if (rafRef.current !== null) {
          window.cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
      };
    }, []);

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'touch' || isTiltDisabled()) return;
      const el = cardRef.current;
      if (!el) return;
      const clientX = e.clientX;
      const clientY = e.clientY;

      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
        const ry = (nx - 0.5) * 2 * maxTiltDeg;
        const rx = -(ny - 0.5) * 2 * maxTiltDeg;

        el.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
        if (sheenRef.current) {
          sheenRef.current.style.opacity = '1';
          sheenRef.current.style.background = `radial-gradient(circle 220px at ${Math.round(
            nx * 100
          )}% ${Math.round(ny * 100)}%, ${sheenTone}, transparent 70%)`;
        }
      });
    };

    const handlePointerLeave = () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (cardRef.current) {
        cardRef.current.style.transform = 'perspective(900px) rotateX(0deg) rotateY(0deg)';
      }
      if (sheenRef.current) {
        sheenRef.current.style.opacity = '0';
      }
    };

    return (
      <div
        ref={cardRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className={`relative overflow-hidden transition-transform duration-200 ease-out ${className}`}
        style={{ transform: 'perspective(900px) rotateX(0deg) rotateY(0deg)' }}
      >
        <div
          ref={sheenRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-200 opacity-0"
        />
        <div className="relative z-10 flex flex-col justify-between h-full">{children}</div>
      </div>
    );
  }
);
MagneticTiltCard.displayName = 'MagneticTiltCard';
