import React from 'react';
import { Columns2, RotateCcw } from 'lucide-react';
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

const PROFILES: readonly EnhancerProfileId[] = [
  'auto',
  'cinema_hdr',
  'sports_hdr',
  'sd_rescue',
  'dehaze',
  'cartoon',
];

const INTENSITIES: readonly EnhancerIntensity[] = ['soft', 'pro', 'max'];

interface ImageEnhancerPanelProps {
  lang: AppLanguage;
  category: EnhancerCategory;
  isNativeStream: boolean;
  onSplitActivated?: () => void;
}

export const ImageEnhancerPanel: React.FC<ImageEnhancerPanelProps> = ({
  lang,
  category,
  isNativeStream,
  onSplitActivated,
}) => {
  const config = useAppStore((s) => s.imageEnhancerByCategory[category]);
  const setCategoryImageEnhancer = useAppStore((s) => s.setCategoryImageEnhancer);
  const toggleCategoryImageEnhancer = useAppStore((s) => s.toggleCategoryImageEnhancer);
  const resetCategoryImageEnhancer = useAppStore((s) => s.resetCategoryImageEnhancer);
  const enhancerSplitView = useAppStore((s) => s.enhancerSplitView);
  const setEnhancerSplitView = useAppStore((s) => s.setEnhancerSplitView);
  const enhancerActiveEngine = useAppStore((s) => s.enhancerActiveEngine);
  const setVideoFilterPreset = useAppStore((s) => s.setVideoFilterPreset);

  const categoryLabel = getEnhancerCategoryLabel(category, lang);
  const engineLabel = !config.enabled
    ? pickLang(lang, { es: 'Original', ca: 'Original', en: 'Original' })
    : enhancerActiveEngine === 'webgl2'
      ? 'WebGL2 GPU'
      : 'SVG + CSS HD';
  const sharpnessPct = Math.round((config.sharpnessOffset / 0.35) * 100);
  const hdrPct = Math.round((config.hdrOffset / 0.35) * 100);

  return (
    <div className="space-y-4 text-sm">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">
            {pickLang(lang, { es: 'Imagen', ca: 'Imatge', en: 'Picture' })}
          </p>
          <p className="text-xs text-zinc-400 mt-0.5">
            {categoryLabel} · {engineLabel}
          </p>
        </div>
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
          className={`min-h-11 min-w-[4.5rem] px-3 rounded-full border text-xs font-bold cursor-pointer active:scale-95 transition-all tv-focus-ring ${
            config.enabled
              ? 'bg-[#9146FF] border-[#A78BFA] text-white'
              : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.1] text-zinc-200'
          }`}
        >
          {config.enabled ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className="space-y-2">
        <span className="text-xs font-semibold text-zinc-400 block">
          {pickLang(lang, { es: 'Perfil', ca: 'Perfil', en: 'Profile' })}
        </span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => {
              setCategoryImageEnhancer(category, { enabled: false });
              setVideoFilterPreset('none');
              if (enhancerSplitView) setEnhancerSplitView(false);
              triggerHaptic('light');
            }}
            className={`min-h-11 px-3 rounded-xl border text-left text-xs font-semibold transition-all active:scale-95 cursor-pointer tv-focus-ring ${
              !config.enabled
                ? 'bg-[#9146FF] border-[#A78BFA] text-white'
                : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-zinc-200'
            }`}
          >
            {pickLang(lang, { es: 'Original', ca: 'Original', en: 'Original' })}
          </button>
          {PROFILES.map((profileId) => {
            const active = config.enabled && config.profile === profileId;
            return (
              <button
                key={profileId}
                type="button"
                data-tv-focusable="true"
                onClick={() => {
                  triggerHaptic('light');
                  setVideoFilterPreset('none');
                  setCategoryImageEnhancer(category, {
                    enabled: true,
                    profile: profileId,
                    ...(profileId === 'dehaze' || profileId === 'cartoon'
                      ? { intensity: 'pro' as const, sharpnessOffset: 0, hdrOffset: 0 }
                      : {}),
                  });
                }}
                className={`min-h-11 px-3 rounded-xl border text-left text-xs font-semibold transition-all active:scale-95 cursor-pointer tv-focus-ring ${
                  active
                    ? 'bg-[#9146FF] border-[#A78BFA] text-white'
                    : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-zinc-200'
                }`}
              >
                {getEnhancerProfileLabel(profileId, lang)}
              </button>
            );
          })}
        </div>
      </div>

      {config.enabled && config.profile === 'dehaze' && (
        <p className="text-xs leading-relaxed text-zinc-400">
          {pickLang(lang, {
            es: 'Reduce el velo de niebla y recupera contraste. Empieza en Pro y ajusta la intensidad según el partido. No recupera detalles totalmente ocultos.',
            ca: 'Redueix el vel de boira i recupera contrast. Comença en Pro i ajusta la intensitat. No recupera detalls totalment ocults.',
            en: 'Reduces haze and restores contrast. Start at Pro and adjust intensity. Cannot recover completely obscured detail.',
          })}
        </p>
      )}
      {config.enabled && config.profile === 'cartoon' && (
        <p className="text-xs leading-relaxed text-zinc-400">
          {pickLang(lang, {
            es: 'Convierte el partido en estilo animación cel-shading con contornos de tinta suaves y color cinematográfico. Ajusta el trazo con Nitidez y el contraste con Rango HDR.',
            ca: 'Converteix el partit en estil animació cel-shading amb contorns de tinta suaus i color cinematogràfic. Ajusta el traç amb Nitidesa i el contrast amb Rang HDR.',
            en: 'Turns the match into cel-shaded animation with clean ink contours and cinematic color. Tune line weight with Sharpness and punch with HDR range.',
          })}
        </p>
      )}

      <div className="space-y-2">
        <span className="text-xs font-semibold text-zinc-400 block">
          {pickLang(lang, { es: 'Intensidad', ca: 'Intensitat', en: 'Intensity' })}
        </span>
        <div className="grid grid-cols-3 gap-2">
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
                className={`min-h-11 px-2 rounded-xl border text-xs font-semibold text-center transition-all active:scale-95 cursor-pointer tv-focus-ring ${
                  active
                    ? 'bg-[#9146FF]/25 border-[#A78BFA]/70 text-white'
                    : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
                }`}
              >
                {getEnhancerIntensityLabel(lvl, lang)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-3 pt-3 border-t border-white/[0.08]">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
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
            className="w-full h-8 accent-[#9146FF] cursor-pointer tv-focus-ring"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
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
            className="w-full h-8 accent-[#9146FF] cursor-pointer tv-focus-ring"
          />
        </div>
      </div>

      <div className="flex items-center gap-2 pt-1">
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
              if (nextSplit) onSplitActivated?.();
            }}
            className={`flex-1 min-h-11 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all tv-focus-ring ${
              enhancerSplitView
                ? 'bg-[#9146FF] border-[#A78BFA] text-white'
                : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.1] text-zinc-100'
            }`}
          >
            <Columns2 className="w-4 h-4 shrink-0" />
            <span>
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
          className="min-h-11 px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] text-xs font-semibold text-zinc-300 flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all tv-focus-ring"
        >
          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
          <span>{pickLang(lang, { es: 'Restablecer', ca: 'Restablir', en: 'Reset' })}</span>
        </button>
      </div>
    </div>
  );
};
