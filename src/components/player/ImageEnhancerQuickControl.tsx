import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, X } from 'lucide-react';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { useAppStore } from '../../store/useAppStore';
import type { AppLanguage } from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import { pickLang } from '../../utils/i18n';
import type { EnhancerCategory } from '../../utils/videoImageEnhancer';
import { ImageEnhancerPanel } from './ImageEnhancerPanel';

interface ImageEnhancerQuickControlProps {
  lang: AppLanguage;
  category: EnhancerCategory;
  isNativeStream: boolean;
  tvHudStyle?: boolean;
}

export const ImageEnhancerQuickControl: React.FC<ImageEnhancerQuickControlProps> = ({
  lang,
  category,
  isNativeStream,
  tvHudStyle = false,
}) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const config = useAppStore((s) => s.imageEnhancerByCategory[category]);

  useBackInterceptor(open, 'player-hdr-enhancer', () => setOpen(false), { priority: 29 });

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || drawerRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={triggerRef} className="relative shrink-0">
      <button
        type="button"
        data-tv-focusable="true"
        onClick={(e) => {
          e.stopPropagation();
          triggerHaptic('light');
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={pickLang(lang, {
          es: 'Mejorador de imagen HDR+',
          ca: 'Millorador d’imatge HDR+',
          en: 'HDR+ Image Enhancer',
        })}
        className={`${
          tvHudStyle ? 'min-h-[44px] px-3 rounded-xl' : 'min-h-10 px-2.5 sm:px-3 rounded-xl'
        } border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all tv-focus-ring ${
          config.enabled
            ? 'bg-[var(--brand-primary)]/20 border-[#B48EFF]/45 text-[#E9D5FF]'
            : open
            ? 'bg-white/12 border-white/25 text-white'
            : 'bg-[#111116] hover:bg-[#191920] border-white/[0.08] text-zinc-200'
        }`}
      >
        <Sparkles
          className={`w-3.5 h-3.5 shrink-0 ${
            config.enabled ? 'text-[#C4B5FD]' : 'text-zinc-400'
          }`}
        />
        <span>{pickLang(lang, { es: 'Imagen', ca: 'Imatge', en: 'Picture' })}</span>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              aria-hidden="true"
              onClick={() => setOpen(false)}
              className="fixed inset-0 z-[10049] bg-black/65 backdrop-blur-[2px]"
            />
            <div
              ref={drawerRef}
              role="dialog"
              aria-modal="true"
              aria-label={pickLang(lang, {
                es: 'Ajustes de imagen HDR+',
                ca: 'Ajustos d’imatge HDR+',
                en: 'HDR+ picture settings',
              })}
              className="fixed inset-x-3 bottom-4 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 mx-auto max-w-md sm:w-[400px] max-h-[82dvh] flex flex-col rounded-2xl bg-[#000000]/96 backdrop-blur-2xl border border-white/[0.12] shadow-[0_24px_64px_rgba(0,0,0,0.95)] overflow-hidden z-[10050] animate-fade-in"
            >
              <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="w-4 h-4 text-[#A78BFA] shrink-0" />
                  <h3 className="text-sm font-bold text-white tracking-tight">
                    {pickLang(lang, { es: 'Imagen', ca: 'Imatge', en: 'Picture' })}
                  </h3>
                </div>
                <button
                  type="button"
                  data-tv-focusable="true"
                  data-tv-close="true"
                  onClick={() => setOpen(false)}
                  aria-label={pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
                  className="min-w-10 min-h-10 rounded-xl hover:bg-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer tv-focus-ring"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 overflow-y-auto overscroll-contain">
                <ImageEnhancerPanel
                  lang={lang}
                  category={category}
                  isNativeStream={isNativeStream}
                  onSplitActivated={() => setOpen(false)}
                />
              </div>
            </div>
          </>,
          document.body
        )}
    </div>
  );
};
