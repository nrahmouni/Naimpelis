import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Maximize2, Minimize2, Sparkles } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';

interface AuraArStageProps {
  lang: AppLanguage;
  onBack: () => void;
}

export const AuraArStage: React.FC<AuraArStageProps> = ({ lang, onBack }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data && typeof e.data === 'object' && (e.data as { type?: string }).type === 'aura-ar-exit') {
        onBack();
      }
    };
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    window.addEventListener('message', onMessage);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('message', onMessage);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [onBack]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be unsupported on iOS Safari; iframe already uses full viewport height.
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[calc(100dvh-74px)] min-h-[560px] rounded-2xl overflow-hidden bg-black border border-cyan-400/25 shadow-[0_0_40px_rgba(0,242,254,0.12)]"
    >
      <div className="absolute top-2.5 right-2.5 z-30 flex items-center gap-1.5 pointer-events-auto">
        <button
          type="button"
          onClick={toggleFullscreen}
          className="h-9 px-3 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-white/90 text-xs font-semibold flex items-center gap-1.5 hover:bg-white/10 active:scale-95 transition"
          title={pickLang(lang, { es: 'Pantalla completa', ca: 'Pantalla completa', en: 'Fullscreen' })}
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-cyan-300" /> : <Maximize2 className="w-3.5 h-3.5 text-cyan-300" />}
          <span className="hidden sm:inline">
            {isFullscreen
              ? pickLang(lang, { es: 'Salir', ca: 'Sortir', en: 'Exit' })
              : pickLang(lang, { es: 'Full', ca: 'Full', en: 'Full' })}
          </span>
        </button>
        <button
          type="button"
          onClick={onBack}
          className="h-9 px-3 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-white/90 text-xs font-semibold flex items-center gap-1.5 hover:bg-white/10 active:scale-95 transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{pickLang(lang, { es: 'Juegos', ca: 'Jocs', en: 'Games' })}</span>
        </button>
      </div>

      <div className="sr-only">
        <Sparkles className="w-4 h-4" />
        AURA AR 3.0 PRO
      </div>

      <iframe
        src="/games/aura-ar.html"
        title="AURA AR 3.0 PRO"
        className="w-full h-full border-0 block bg-black"
        allow="camera; microphone; fullscreen; autoplay; accelerometer; gyroscope"
        allowFullScreen
      />
    </div>
  );
};
