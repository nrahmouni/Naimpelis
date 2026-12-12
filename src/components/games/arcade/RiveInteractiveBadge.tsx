import React, { useEffect, useRef, useState } from 'react';
import { resolveGameAssetUrl } from '../../../shared/gameAssetsCdn';

export type RiveBadgeTheme = 'skills' | 'vehicles';

interface RiveInteractiveBadgeProps {
  theme?: RiveBadgeTheme;
  className?: string;
  label?: string;
  interactive?: boolean;
}

export const RiveInteractiveBadge: React.FC<RiveInteractiveBadgeProps> = ({
  theme = 'vehicles',
  className = 'w-14 h-14',
  label = 'Animación Rive interactiva',
  interactive = false,
}) => {
  const [burstActive, setBurstActive] = useState(false);
  const burstTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (burstTimerRef.current !== null) {
        window.clearTimeout(burstTimerRef.current);
      }
    };
  }, []);

  const handleInteract = () => {
    if (!interactive) return;
    setBurstActive(true);
    if (burstTimerRef.current !== null) window.clearTimeout(burstTimerRef.current);
    burstTimerRef.current = window.setTimeout(() => setBurstActive(false), 320);
  };

  return (
      <div
        onClick={interactive ? handleInteract : undefined}
        onPointerEnter={interactive ? handleInteract : undefined}
        className={`relative flex items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/20 to-violet-500/20 border border-white/10 transition-transform duration-200 ${interactive ? 'cursor-pointer' : ''} ${burstActive ? 'scale-105 drop-shadow-[0_0_14px_rgba(56,189,248,0.85)]' : ''} ${className}`}
        aria-label={label}
      >
        <img
          src={resolveGameAssetUrl(
            theme === 'vehicles'
              ? 'assets/games/space/playerShip1_blue.png'
              : 'assets/games/toon/male_cheer0.png'
          )}
          crossOrigin="anonymous"
          referrerPolicy="no-referrer"
          alt={label}
          className="w-4/5 h-4/5 object-contain drop-shadow-[0_2px_8px_rgba(56,189,248,0.5)]"
        />
      </div>
  );
};
