import React, { useEffect, useRef } from 'react';
import { computeMagneticCardTransform } from '../../utils/spatialCinemaMath';

interface MagneticTiltCardProps {
  children: React.ReactNode;
  className?: string;
  maxTiltDeg?: number;
  sheenRadiusPx?: number;
  sheenTone?: string;
  disabled?: boolean;
}

/**
 * Compositor-friendly 3D magnetic tilt & cursor-reactive specular sheen wrapper.
 * Mutates only CSS custom properties and transform directly on the DOM node (zero React re-renders).
 */
export const MagneticTiltCard: React.FC<MagneticTiltCardProps> = ({
  children,
  className = '',
  maxTiltDeg = 6,
  sheenRadiusPx = 220,
  sheenTone = 'rgba(255, 255, 255, 0.14)',
  disabled = false,
}) => {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const sheenRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({
    targetX: 0,
    targetY: 0,
    currentX: 0,
    currentY: 0,
    targetOpacity: 0,
    currentOpacity: 0,
    glowX: 50,
    glowY: 50,
    rafId: 0,
    active: false,
  });

  useEffect(() => {
    const s = stateRef.current;
    return () => {
      if (s.rafId) {
        window.cancelAnimationFrame(s.rafId);
        s.rafId = 0;
      }
    };
  }, []);

  const canAnimate = (): boolean => {
    if (disabled || typeof window === 'undefined') return false;
    if (document.body.classList.contains('rtv-video-playing')) return false;
    if (document.body.classList.contains('rtv-perf-lite')) return false;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    if (window.matchMedia?.('(hover: none)').matches) return false;
    return true;
  };

  const stepAnimation = () => {
    const s = stateRef.current;
    const el = outerRef.current;
    const sheen = sheenRef.current;
    if (!el) {
      s.rafId = 0;
      return;
    }

    s.currentX += (s.targetX - s.currentX) * 0.16;
    s.currentY += (s.targetY - s.currentY) * 0.16;
    s.currentOpacity += (s.targetOpacity - s.currentOpacity) * 0.16;

    const { rotateX, rotateY } = computeMagneticCardTransform(s.currentX, s.currentY, maxTiltDeg);

    el.style.transform = `perspective(920px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) translateZ(0)`;
    if (sheen) {
      sheen.style.opacity = s.currentOpacity.toFixed(3);
      sheen.style.background = `radial-gradient(${sheenRadiusPx}px circle at ${s.glowX}% ${s.glowY}%, ${sheenTone}, transparent 68%)`;
    }

    const done =
      !s.active &&
      Math.abs(s.currentX - s.targetX) < 0.002 &&
      Math.abs(s.currentY - s.targetY) < 0.002 &&
      s.currentOpacity < 0.005;

    if (done) {
      el.style.transform = '';
      if (sheen) sheen.style.opacity = '0';
      s.rafId = 0;
      return;
    }

    s.rafId = window.requestAnimationFrame(stepAnimation);
  };

  const ensureRaf = () => {
    const s = stateRef.current;
    if (!s.rafId && typeof window !== 'undefined') {
      s.rafId = window.requestAnimationFrame(stepAnimation);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || !canAnimate()) return;
    const el = outerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const normX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const normY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    const solved = computeMagneticCardTransform(normX, normY, maxTiltDeg);

    stateRef.current.active = true;
    stateRef.current.targetX = normX;
    stateRef.current.targetY = normY;
    stateRef.current.glowX = solved.glowX;
    stateRef.current.glowY = solved.glowY;
    stateRef.current.targetOpacity = solved.sheenOpacity;
    ensureRaf();
  };

  const handlePointerLeave = () => {
    stateRef.current.active = false;
    stateRef.current.targetX = 0;
    stateRef.current.targetY = 0;
    stateRef.current.targetOpacity = 0;
    ensureRaf();
  };

  return (
    <div
      ref={outerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative will-change-transform ${className}`}
      style={{ transformStyle: 'preserve-3d' }}
    >
      {children}
      <div
        ref={sheenRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-200 z-10 mix-blend-screen"
      />
    </div>
  );
};
