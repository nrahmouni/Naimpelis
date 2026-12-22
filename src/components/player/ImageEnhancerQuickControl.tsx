import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Columns2, RotateCcw, Sparkles, X } from 'lucide-react';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { useAppStore } from '../../store/useAppStore';
import type { AppLanguage } from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import { pickLang } from '../../utils/i18n';
import {
  getEnhancerCategoryLabel,
  getEnhancerIntensityLabel,
  getEnhancerProfileLabel,
  type EnhancerCategory,
  type EnhancerIntensity,
  type EnhancerProfileId,
} from '../../utils/videoImageEnhancer';

interface ImageEnhancerQuickControlProps {
  lang: AppLanguage;
  category: EnhancerCategory;
  isNativeStream: boolean;
  tvHudStyle?: boolean;
}

const PROFILES: readonly EnhancerProfileId[] = [
  'auto',
  'cinema_hdr',
  'sports_hdr',
  'sd_rescue',
  'dehaze',
  'cartoon',
];

const INTENSITIES: readonly EnhancerIntensity[] = ['soft', 'pro', 'max'];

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
  const setCategoryImageEnhancer = useAppStore((s) => s.setCategoryImageEnhancer);
  const toggleCategoryImageEnhancer = useAppStore((s) => s.toggleCategoryImageEnhancer);
  const resetCategoryImageEnhancer = useAppStore((s) => s.resetCategoryImageEnhancer);
  const enhancerSplitView = useAppStore((s) => s.enhancerSplitView);
  const setEnhancerSplitView = useAppStore((s) => s.setEnhancerSplitView);
  const enhancerActiveEngine = useAppStore((s) => s.enhancerActiveEngine);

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

  const categoryLabel = getEnhancerCategoryLabel(category, lang);
  const engineLabel = !config.enabled
    ? pickLang(lang, { es: 'Original', ca: 'Original', en: 'Original' })
    : enhancerActiveEngine === 'webgl2'
    ? 'WebGL2 GPU'
    : 'SVG + CSS HD';

  const sharpnessPct = Math.round((config.sharpnessOffset / 0.35) * 100);
  const hdrPct = Math.round((config.hdrOffset / 0.35) * 100);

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
                es: 'Ajustes rápidos de imagen HDR+',
                ca: 'Ajustos ràpids d’imatge HDR+',
                en: 'Quick HDR+ Image Settings',
              })}
              className="fixed inset-x-3 bottom-4 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 mx-auto max-w-md sm:w-[400px] max-h-[82dvh] flex flex-col rounded-2xl bg-[#000000]/96 backdrop-blur-2xl border border-white/[0.12] shadow-[0_24px_64px_rgba(0,0,0,0.95)] overflow-hidden z-[10050] animate-fade-in"
            >
              {/* Header */}
              <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#A78BFA] shrink-0" />
                    <h3 className="text-sm font-bold text-white tracking-tight truncate">
                      {pickLang(lang, {
                        es: 'Mejora visual en tiempo real',
                        ca: 'Millora visual en temps real',
                        en: 'Real-time picture enhancement',
                      })}
                    </h3>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
                    {categoryLabel} · {engineLabel} · {pickLang(lang, { es: 'Ajuste de contraste y nitidez', ca: 'Ajust de contrast i nitidesa', en: 'Contrast & sharpness filter' })}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-tv-focusable="true"
                    onClick={() => {
                      triggerHaptic('medium');
                      const nextEnabled = !config.enabled;
                      toggleCategoryImageEnhancer(category);
                      if (!nextEnabled && enhancerSplitView) {
                        setEnhancerSplitView(false);
                      }
                    }}
                    className={`min-h-10 px-3 rounded-xl border text-xs font-bold cursor-pointer active:scale-95 transition-all tv-focus-ring ${
                      config.enabled
                        ? 'bg-[#9146FF] border-[#A78BFA] text-white'
                        : 'bg-[#0D0D12] hover:bg-[#16161F] border-white/[0.12] text-zinc-300'
                    }`}
                  >
                    {config.enabled ? 'ON' : 'OFF'}
                  </button>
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
              </div>

              {/* Body */}
              <div className="p-4 overflow-y-auto overscroll-contain space-y-4 text-xs">
                {/* Profile selection */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold text-zinc-400 block">
                    {pickLang(lang, {
                      es: 'Perfil de mejora',
                      ca: 'Perfil de millora',
                      en: 'Enhancement profile',
                    })}
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PROFILES.map((profileId) => {
                      const active = config.enabled && config.profile === profileId;
                      return (
                        <button
                          key={profileId}
                          type="button"
                          data-tv-focusable="true"
                          onClick={() => {
                            triggerHaptic('light');
                            setCategoryImageEnhancer(category, {
                              enabled: true,
                              profile: profileId,
                              ...(profileId === 'dehaze' || profileId === 'cartoon'
                                ? { intensity: 'pro' as const, sharpnessOffset: 0, hdrOffset: 0 }
                                : {}),
                            });
                          }}
                          className={`min-h-11 px-3 rounded-xl border text-left font-bold transition-all active:scale-95 cursor-pointer flex items-center justify-between tv-focus-ring ${
                            active
                              ? 'bg-[#9146FF] border-[#A78BFA] text-white'
                              : 'bg-[#0D0D12] hover:bg-[#16161F] border-white/[0.08] text-zinc-200'
                          }`}
                        >
                          <span className="truncate">{getEnhancerProfileLabel(profileId, lang)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {config.enabled && config.profile === 'dehaze' && <p className="text-[11px] leading-relaxed text-zinc-400">{pickLang(lang, { es: 'Reduce el velo de niebla y recupera contraste. Empieza en Pro y ajusta la intensidad según el partido. No recupera detalles totalmente ocultos.', ca: 'Redueix el vel de boira i recupera contrast. Comença en Pro i ajusta la intensitat. No recupera detalls totalment ocults.', en: 'Reduces haze and restores contrast. Start at Pro and adjust intensity. Cannot recover completely obscured detail.' })}</p>}
                {config.enabled && config.profile === 'cartoon' && <p className="text-[11px] leading-relaxed text-zinc-400">{pickLang(lang, { es: 'Convierte el partido en estilo animación cel-shading con contornos de tinta suaves y color cinematográfico. Ajusta el trazo con Nitidez y el contraste con Rango HDR.', ca: 'Converteix el partit en estil animació cel-shading amb contorns de tinta suaus i color cinematogràfic. Ajusta el traç amb Nitidesa i el contrast amb Rang HDR.', en: 'Turns the match into cel-shaded animation with clean ink contours and cinematic color. Tune line weight with Sharpness and punch with HDR range.' })}</p>}
                {/* Intensity */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold text-zinc-400 block">
                    {pickLang(lang, {
                      es: 'Intensidad',
                      ca: 'Intensitat',
                      en: 'Intensity',
                    })}
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {INTENSITIES.map((lvl) => {
                      const active = config.intensity === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          data-tv-focusable="true"
                          onClick={() => {
                            triggerHaptic('light');
                            setCategoryImageEnhancer(category, {
                              enabled: true,
                              intensity: lvl,
                            });
                          }}
                          className={`min-h-11 px-2 rounded-xl border font-bold text-center transition-all active:scale-95 cursor-pointer tv-focus-ring ${
                            active
                              ? 'bg-[#9146FF]/25 border-[#A78BFA]/70 text-white'
                              : 'bg-[#0D0D12] hover:bg-[#16161F] border-white/[0.08] text-zinc-300'
                          }`}
                        >
                          {getEnhancerIntensityLabel(lvl, lang)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Fine tuning sliders */}
                <div className="space-y-3 pt-1 border-t border-white/[0.08]">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-zinc-300">
                        {pickLang(lang, {
                          es: 'Nitidez adaptable (CAS)',
                          ca: 'Nitidesa adaptable (CAS)',
                          en: 'Adaptive sharpness (CAS)',
                        })}
                      </span>
                      <span className="font-mono tabular-nums text-zinc-300">
                        {sharpnessPct > 0 ? `+${sharpnessPct}%` : `${sharpnessPct}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      data-tv-focusable="true"
                      min={-35}
                      max={35}
                      step={5}
                      value={Math.round(config.sharpnessOffset * 100)}
                      onChange={(e) => {
                        setCategoryImageEnhancer(category, {
                          enabled: true,
                          sharpnessOffset: Number(e.target.value) / 100,
                        });
                      }}
                      aria-label={pickLang(lang, {
                        es: 'Ajuste de nitidez',
                        ca: 'Ajust de nitidesa',
                        en: 'Sharpness adjustment',
                      })}
                      className="w-full h-2 accent-[#9146FF] cursor-pointer tv-focus-ring"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-zinc-300">
                        {pickLang(lang, {
                          es: 'Rango HDR y contraste',
                          ca: 'Rang HDR i contrast',
                          en: 'HDR range & contrast',
                        })}
                      </span>
                      <span className="font-mono tabular-nums text-zinc-300">
                        {hdrPct > 0 ? `+${hdrPct}%` : `${hdrPct}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      data-tv-focusable="true"
                      min={-35}
                      max={35}
                      step={5}
                      value={Math.round(config.hdrOffset * 100)}
                      onChange={(e) => {
                        setCategoryImageEnhancer(category, {
                          enabled: true,
                          hdrOffset: Number(e.target.value) / 100,
                        });
                      }}
                      aria-label={pickLang(lang, {
                        es: 'Ajuste de contraste HDR',
                        ca: 'Ajust de contrast HDR',
                        en: 'HDR contrast adjustment',
                      })}
                      className="w-full h-2 accent-[#9146FF] cursor-pointer tv-focus-ring"
                    />
                  </div>
                </div>

                {/* Comparison + Reset Actions */}
                <div className="flex items-center gap-2 pt-2 border-t border-white/[0.08]">
                  {isNativeStream && (
                    <button
                      type="button"
                      data-tv-focusable="true"
                      onClick={() => {
                        triggerHaptic('medium');
                        const nextSplit = !enhancerSplitView;
                        if (nextSplit && !config.enabled) {
                          setCategoryImageEnhancer(category, { enabled: true });
                        }
                        setEnhancerSplitView(nextSplit);
                        if (nextSplit) {
                          setOpen(false);
                        }
                      }}
                      className={`flex-1 min-h-11 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all tv-focus-ring ${
                        enhancerSplitView
                          ? 'bg-[#9146FF] border-[#A78BFA] text-white'
                          : 'bg-[#0D0D12] hover:bg-[#16161F] border-white/[0.1] text-zinc-100'
                      }`}
                    >
                      <Columns2 className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {enhancerSplitView
                          ? pickLang(lang, {
                              es: 'Ocultar comparador',
                              ca: 'Amagar comparador',
                              en: 'Hide split view',
                            })
                          : pickLang(lang, {
                              es: 'Comparar Antes / Después',
                              ca: 'Comparar Abans / Després',
                              en: 'Compare Before / After',
                            })}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    data-tv-focusable="true"
                    onClick={() => {
                      triggerHaptic('light');
                      resetCategoryImageEnhancer(category);
                    }}
                    aria-label={pickLang(lang, {
                      es: 'Restablecer valores',
                      ca: 'Restablir valors',
                      en: 'Reset settings',
                    })}
                    className="min-h-11 px-3 rounded-xl bg-[#0D0D12] hover:bg-[#16161F] border border-white/[0.1] text-xs font-semibold text-zinc-300 flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all tv-focus-ring"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">
                      {pickLang(lang, { es: 'Restablecer', ca: 'Restablir', en: 'Reset' })}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </>,
          document.body
        )}
    </div>
  );
};
