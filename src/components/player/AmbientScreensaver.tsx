import React, { useState, useEffect } from 'react';
import { Film } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

interface AmbientScreensaverProps {
  isPaused: boolean;
  pausedDurationSec?: number;
  idleTriggerSec?: number;
  backdropUrl?: string;
  title?: string;
  onDismiss?: () => void;
}

export const AmbientScreensaver: React.FC<AmbientScreensaverProps> = ({
  isPaused,
  idleTriggerSec = 180, // 3 minutes
  backdropUrl,
  title,
  onDismiss,
}) => {
  const [isActive, setIsActive] = useState(false);
  const [currentTimeStr, setCurrentTimeStr] = useState('');
  const [currentDateStr, setCurrentDateStr] = useState('');
  const ambientScreensaverEnabled = useAppStore((s) => s.ambientScreensaverEnabled);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTimeStr(
        now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
      );
      setCurrentDateStr(
        now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!ambientScreensaverEnabled || !isPaused) {
      setIsActive(false);
      return;
    }

    const timer = setTimeout(() => {
      setIsActive(true);
    }, idleTriggerSec * 1000);

    return () => clearTimeout(timer);
  }, [ambientScreensaverEnabled, isPaused, idleTriggerSec]);

  if (!isActive) return null;

  return (
    <div
      onClick={() => {
        setIsActive(false);
        if (onDismiss) onDismiss();
      }}
      className="fixed inset-0 z-[300] bg-black cursor-pointer overflow-hidden select-none flex flex-col justify-between p-8 sm:p-14 animate-fade-in"
    >
      {/* Subtle floating background poster with slow pan */}
      {backdropUrl && (
        <div
          className="absolute inset-0 opacity-15 scale-110 blur-xl bg-cover bg-center animate-pulse"
          style={{ backgroundImage: `url(${backdropUrl})`, animationDuration: '8s' }}
        />
      )}

      {/* Top Brand / Indicator */}
      <div className="relative z-10 flex items-center justify-between text-zinc-500 text-xs font-mono">
        <div className="flex items-center gap-2">
          <Film className="w-4 h-4 text-emerald-400" />
          <span>RIFFANTV AMBIENT OLED</span>
        </div>
        <span>Toca cualquier tecla o pantalla para volver</span>
      </div>

      {/* Center Clock & Date with anti-burn-in drift */}
      <div className="relative z-10 my-auto text-center space-y-2">
        <h1 className="text-7xl sm:text-9xl font-black font-mono tracking-tighter text-white drop-shadow-[0_10px_20px_rgba(0,0,0,0.8)]">
          {currentTimeStr}
        </h1>
        <p className="text-base sm:text-xl font-medium text-zinc-400 capitalize">
          {currentDateStr}
        </p>
        {title && (
          <p className="text-xs sm:text-sm text-zinc-500 font-mono pt-4">
            Pausado: {title}
          </p>
        )}
      </div>

      {/* Bottom Hint */}
      <div className="relative z-10 flex justify-between items-center text-[11px] text-zinc-600 font-mono">
        <span>4K HDR Ambient Protection</span>
        <span>Modo Reposo Inteligente</span>
      </div>
    </div>
  );
};
