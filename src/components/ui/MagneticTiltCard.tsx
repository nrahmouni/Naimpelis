import React, { useRef, useState } from 'react';

interface MagneticTiltCardProps {
  children: React.ReactNode;
  maxTiltDeg?: number;
  sheenTone?: string;
  className?: string;
}

export const MagneticTiltCard: React.FC<MagneticTiltCardProps> = ({
  children,
  maxTiltDeg = 5,
  sheenTone = 'rgba(167, 139, 250, 0.14)',
  className = '',
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState<{ rx: number; ry: number; px: number; py: number; active: boolean }>({
    rx: 0,
    ry: 0,
    px: 50,
    py: 50,
    active: false,
  });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const ry = (nx - 0.5) * 2 * maxTiltDeg;
    const rx = -(ny - 0.5) * 2 * maxTiltDeg;
    setTilt({
      rx,
      ry,
      px: Math.round(nx * 100),
      py: Math.round(ny * 100),
      active: true,
    });
  };

  const handlePointerLeave = () => {
    setTilt({ rx: 0, ry: 0, px: 50, py: 50, active: false });
  };

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative overflow-hidden transition-transform duration-200 ease-out will-change-transform ${className}`}
      style={{
        transform: tilt.active
          ? `perspective(900px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`
          : 'perspective(900px) rotateX(0deg) rotateY(0deg)',
      }}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 transition-opacity duration-200 ${
          tilt.active ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          background: `radial-gradient(circle 220px at ${tilt.px}% ${tilt.py}%, ${sheenTone}, transparent 70%)`,
        }}
      />
      <div className="relative z-10 flex flex-col justify-between h-full">{children}</div>
    </div>
  );
};
