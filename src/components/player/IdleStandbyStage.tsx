import React, { useState } from 'react';
import { ArrowLeft, Camera, Film, Sparkles, Trophy, Tv, Youtube } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { UI_COPY, pickLang } from '../../utils/i18n';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { motionAudio } from '../games/motion/motionAudio';
import {
  RiffanExitFullscreenIcon,
  RiffanFullscreenIcon,
  RiffanLiveIcon,
  RiffanWarningIcon,
} from '../ui/RiffanIcons';
import { RiffanBrandLogo } from '../NaimBrandLogo';

const MotionTvArenaStage = lazyWithRetry(() =>
  import('../games/motion/MotionTvArenaStage').then((m) => ({
    default: m.MotionTvArenaStage,
  }))
);

interface IdleStandbyStageProps {
  lang: AppLanguage;
  isTvMode: boolean;
  isFullscreen: boolean;
  roomCode?: string;
  roomDisplayName?: string;
  participantCount: number;
  extractionError?: string | null;
  onToggleFullscreen: (e?: React.MouseEvent) => void;
  onExitTvMode?: () => void;
  onOpenCatalogSection?: (section: 'movies' | 'series' | 'anime' | 'tdt' | 'sports' | 'youtube') => void;
}

export const IdleStandbyStage: React.FC<IdleStandbyStageProps> = ({
  lang,
  isTvMode,
  isFullscreen,
  roomCode,
  roomDisplayName,
  participantCount,
  extractionError,
  onToggleFullscreen,
  onExitTvMode,
  onOpenCatalogSection,
}) => {
  const t = UI_COPY[lang];
  const [showTvMotionArena, setShowTvMotionArena] = useState(false);

  if (isTvMode && showTvMotionArena) {
    return (
      <React.Suspense
        fallback={
          <div className="fixed inset-0 z-[140] bg-[#05070E] flex items-center justify-center text-base font-bold text-cyan-300">
            Iniciando Riffan Motion Arena AR...
          </div>
        }
      >
        <MotionTvArenaStage
          lang={lang}
          userName={roomDisplayName || 'Smart TV'}
          tvMode
          onClose={() => setShowTvMotionArena(false)}
        />
      </React.Suspense>
    );
  }

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center pt-14 sm:pt-8 pb-5 px-5 text-center bg-[radial-gradient(ellipse_at_50%_20%,rgba(145,70,255,0.16),#07070A_58%,#000000_100%)] overflow-y-auto">
      {isTvMode && (
        <div className="mb-4 px-4 py-1.5 rounded-full bg-emerald-500/12 border border-emerald-400/30 text-xs sm:text-sm font-semibold text-emerald-300 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>
            {pickLang(lang, {
              es: `${roomDisplayName || `Sala ${(roomCode || '').toUpperCase()}`} · ${participantCount} ${participantCount === 1 ? 'conectado' : 'conectados'}`,
              ca: `${roomDisplayName || `Sala ${(roomCode || '').toUpperCase()}`} · ${participantCount} ${participantCount === 1 ? 'connectat' : 'connectats'}`,
              en: `${roomDisplayName || `Room ${(roomCode || '').toUpperCase()}`} · ${participantCount} connected`,
            })}
          </span>
        </div>
      )}
      <div className="mb-4 flex items-center justify-center">
        <RiffanBrandLogo variant="mark" size={52} withFrame />
      </div>
      <h3 className="font-display font-bold text-lg sm:text-2xl text-white text-balance tracking-tight">
        {isTvMode
          ? pickLang(lang, {
              es: 'Televisor listo para proyectar',
              ca: 'Televisor preparat per projectar',
              en: 'TV ready to cast',
            })
          : t.standbyTitle}
      </h3>
      <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-md mt-1.5 leading-relaxed">
        {isTvMode
          ? pickLang(lang, {
              es: 'Elige una película, serie, partido en directo o vídeo desde tu móvil y empezará aquí al instante.',
              ca: 'Tria una pel·lícula, sèrie, partit en directe o vídeo des del mòbil i començarà aquí a l’instant.',
              en: 'Pick any movie, series, live match, or video on your phone and it will play here instantly.',
            })
          : t.standbySub}
      </p>
      {isTvMode && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => {
              motionAudio.unlock();
              setShowTvMotionArena(true);
            }}
            className="min-h-[48px] px-5 rounded-full bg-cyan-400 hover:bg-cyan-300 text-[#04111A] text-xs sm:text-sm font-extrabold flex items-center gap-2 cursor-pointer transition-colors shadow-[0_8px_24px_rgba(34,211,238,0.28)]"
          >
            <Camera className="w-4 h-4" />
            <span>
              {pickLang(lang, {
                es: 'Juegos Cámara AR (Motion Arena)',
                ca: 'Jocs Càmera AR (Motion Arena)',
                en: 'AR Camera Games (Motion Arena)',
              })}
            </span>
          </button>

          <button
            type="button"
            data-tv-focusable="true"
            onClick={onToggleFullscreen}
            className="min-h-[46px] px-5 rounded-full rtv-cta-primary text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer transition-colors"
          >
            {isFullscreen ? (
              <>
                <RiffanExitFullscreenIcon size={16} tone="current" />
                <span>
                  {pickLang(lang, {
                    es: 'Salir Pantalla Completa',
                    ca: 'Sortir Pantalla Completa',
                    en: 'Exit Fullscreen',
                  })}
                </span>
              </>
            ) : (
              <>
                <RiffanFullscreenIcon size={16} tone="current" />
                <span>
                  {pickLang(lang, {
                    es: 'Poner TV en Pantalla Completa',
                    ca: 'Posar TV en Pantalla Completa',
                    en: 'Enter TV Fullscreen',
                  })}
                </span>
              </>
            )}
          </button>

          {onExitTvMode && (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={onExitTvMode}
              className="min-h-[46px] px-5 rounded-lg bg-[var(--bg-elevated)] hover:bg-white/[0.14] border border-white/15 text-xs sm:text-sm font-semibold text-zinc-200 flex items-center gap-2 cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>
                {pickLang(lang, {
                  es: 'Cambiar código o salir de Modo TV',
                  ca: 'Canviar codi o sortir de Mode TV',
                  en: 'Switch code or exit TV Mode',
                })}
              </span>
            </button>
          )}
        </div>
      )}

      {extractionError && (
        <div className="mt-3 px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 max-w-md space-y-2">
          <div className="flex items-center gap-2">
            <RiffanWarningIcon size={16} animate="always" className="text-rose-400 shrink-0" />
            <span>{extractionError}</span>
          </div>
          {/antena\s*3|lasexta|atresmedia|tdt|90\.163/i.test(extractionError) && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href="https://www.atresplayer.com/directos/antena3/"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-8 px-3 rounded-lg bg-[#FF5E1A] hover:bg-[#EA580C] text-white font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                Abrir Antena 3 en Atresplayer Oficial
              </a>
            </div>
          )}
        </div>
      )}

      {onOpenCatalogSection && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => onOpenCatalogSection('movies')}
            className="min-h-[42px] px-4 rounded-xl bg-white text-black hover:bg-zinc-200 text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Film className="w-4 h-4" />
            <span>{t.tabMovies}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenCatalogSection('series')}
            className="min-h-[42px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs sm:text-sm font-medium text-zinc-100 flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Tv className="w-4 h-4 text-zinc-300" />
            <span>{t.tabSeries}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenCatalogSection('tdt')}
            className="min-h-[42px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs sm:text-sm font-medium text-zinc-100 flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
          >
            <RiffanLiveIcon size={15} animate="always" className="text-[#E50914]" />
            <span>{t.tabTdt}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenCatalogSection('sports')}
            className="min-h-[42px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs sm:text-sm font-medium text-zinc-100 flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Trophy className="w-4 h-4 text-emerald-400" />
            <span>{t.tabSports}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenCatalogSection('anime')}
            className="min-h-[42px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs sm:text-sm font-medium text-zinc-100 flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Sparkles className="w-4 h-4 text-[#B48EFF]" />
            <span>Anime</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenCatalogSection('youtube')}
            className="min-h-[42px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs sm:text-sm font-medium text-zinc-100 flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Youtube className="w-4 h-4 text-[#E50914]" />
            <span>YouTube</span>
          </button>
        </div>
      )}
    </div>
  );
};
