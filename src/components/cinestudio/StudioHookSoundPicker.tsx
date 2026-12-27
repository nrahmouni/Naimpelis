import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, Play, Square, Volume2, VolumeX } from 'lucide-react';
import {
  CINE_STUDIO_HOOK_SOUNDS,
  DEFAULT_HOOK_SOUND_ID,
  getHookSoundAudioUrl,
  normalizeHookSoundId,
  type ActiveCineStudioHookSoundId,
  type CineStudioHookSoundId,
} from '../../../shared/cineStudioHookSounds';
import { useCineStudioLang } from './cineStudioLangContext';

export interface StudioHookSoundPickerProps {
  value: CineStudioHookSoundId | undefined;
  volume?: number;
  disabled?: boolean;
  compact?: boolean;
  onChange: (nextId: CineStudioHookSoundId) => void;
  onVolumeChange?: (nextVolume: number) => void;
  onNotify?: (message: string) => void;
}

export const StudioHookSoundPicker: React.FC<StudioHookSoundPickerProps> = ({
  value,
  volume = 0.42,
  disabled = false,
  compact = false,
  onChange,
  onVolumeChange,
  onNotify,
}) => {
  const { isEn, t } = useCineStudioLang();
  const selectedId: CineStudioHookSoundId = normalizeHookSoundId(value, DEFAULT_HOOK_SOUND_ID);
  const clampedVolume = Math.max(0.1, Math.min(0.85, Number.isFinite(volume) ? volume : 0.42));

  const [playingId, setPlayingId] = useState<ActiveCineStudioHookSoundId | null>(null);
  const [errorId, setErrorId] = useState<ActiveCineStudioHookSoundId | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);

  const stopPreview = useCallback(() => {
    if (cleanupRef.current) {
      cleanupRef.current();
      cleanupRef.current = null;
    }
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audioRef.current = null;
    }
    setPlayingId(null);
  }, []);

  useEffect(() => {
    return () => {
      stopPreview();
    };
  }, [stopPreview]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = Math.max(0.15, Math.min(1, clampedVolume / 0.85));
    }
  }, [clampedVolume]);

  const handlePreview = useCallback(
    (id: ActiveCineStudioHookSoundId) => {
      if (playingId === id) {
        stopPreview();
        return;
      }

      stopPreview();
      setErrorId(null);

      const audio = new Audio(getHookSoundAudioUrl(id, false));
      audio.preload = 'auto';
      audio.volume = Math.max(0.15, Math.min(1, clampedVolume / 0.85));

      const handleEnded = () => {
        setPlayingId((curr) => (curr === id ? null : curr));
      };
      const handleError = () => {
        setPlayingId((curr) => (curr === id ? null : curr));
        setErrorId(id);
        onNotify?.(t('No se pudo reproducir la vista previa del sonido de hook.', 'Could not play hook sound preview.'));
      };

      audio.addEventListener('ended', handleEnded);
      audio.addEventListener('error', handleError);

      cleanupRef.current = () => {
        audio.removeEventListener('ended', handleEnded);
        audio.removeEventListener('error', handleError);
      };
      audioRef.current = audio;
      setPlayingId(id);

      void audio.play().catch(() => {
        setPlayingId((curr) => (curr === id ? null : curr));
        setErrorId(id);
      });
    },
    [clampedVolume, onNotify, playingId, stopPreview, t],
  );

  const handleSelect = (id: CineStudioHookSoundId) => {
    if (disabled) return;
    onChange(id);
    if (id === 'none') {
      stopPreview();
      onNotify?.(t('Sonido de hook inicial desactivado.', 'Opening hook sound disabled.'));
      return;
    }
    const preset = CINE_STUDIO_HOOK_SOUNDS.find((item) => item.id === id);
    if (preset) {
      const displayName = isEn && preset.nameEn ? preset.nameEn : preset.name;
      onNotify?.(`${t('Hook inicial:', 'Opening hook:')} ${displayName}.`);
    }
  };

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#0B0C12] p-3.5 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <h4 className="text-[13px] font-semibold tracking-tight text-zinc-100">
              {t('Sonido de hook inicial (0.0s)', 'Opening hook sound (0.0s)')}
            </h4>
          </div>
          <p className="text-xs text-zinc-400 mt-0.5">
            {t(
              'Impacto limpio y elegante al arrancar el clip para captar atención inmediata sin tapar la voz.',
              'Clean, subtle punch at clip start to grab instant attention without masking the voice.'
            )}
          </p>
        </div>

        <button
          type="button"
          disabled={disabled}
          aria-pressed={selectedId === 'none'}
          onClick={() => handleSelect(selectedId === 'none' ? DEFAULT_HOOK_SOUND_ID : 'none')}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
            selectedId === 'none'
              ? 'border-zinc-500/50 bg-zinc-800/80 text-zinc-100'
              : 'border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:text-zinc-200 hover:border-white/[0.16]'
          }`}
        >
          <VolumeX className="w-3.5 h-3.5" />
          <span>{selectedId === 'none' ? t('Desactivado', 'Disabled') : t('Sin sonido', 'Mute')}</span>
        </button>
      </div>

      <div
        className={`grid gap-2 ${
          compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-2'
        }`}
      >
        {CINE_STUDIO_HOOK_SOUNDS.map((preset) => {
          const isSelected = selectedId === preset.id;
          const isPlaying = playingId === preset.id;
          const hasError = errorId === preset.id;

          const displayName = isEn && preset.nameEn ? preset.nameEn : preset.name;
          const displayCategory = isEn && preset.categoryEn ? preset.categoryEn : preset.category;
          const displayDesc = isEn && preset.descriptionEn ? preset.descriptionEn : preset.description;

          return (
            <div
              key={preset.id}
              className={`group rounded-lg border p-2.5 transition-colors flex items-start justify-between gap-2.5 ${
                isSelected
                  ? 'border-emerald-400/50 bg-emerald-500/[0.08]'
                  : 'border-white/[0.07] bg-white/[0.02] hover:border-white/[0.15] hover:bg-white/[0.04]'
              }`}
            >
              <button
                type="button"
                disabled={disabled}
                aria-pressed={isSelected}
                onClick={() => handleSelect(preset.id)}
                className="min-w-0 flex-1 text-left cursor-pointer disabled:cursor-not-allowed"
              >
                <div className="flex items-center gap-1.5">
                  <span className="text-[13px] font-semibold text-zinc-100 truncate">
                    {displayName}
                  </span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                </div>
                <p className="text-[11px] font-medium text-zinc-400 mt-0.5">
                  {displayCategory} · {preset.durationSec.toFixed(2)}s
                </p>
                {!compact && (
                  <p className="text-[11px] leading-relaxed text-zinc-500 mt-1">
                    {displayDesc}
                  </p>
                )}
                {hasError && (
                  <p className="text-[11px] text-amber-300 mt-1">
                    {t('Error de reproducción en el navegador.', 'Playback error in the browser.')}
                  </p>
                )}
              </button>

              <div className="flex items-center gap-1 shrink-0 pt-0.5">
                <button
                  type="button"
                  onClick={() => handlePreview(preset.id)}
                  aria-label={isPlaying ? t(`Detener ${displayName}`, `Stop ${displayName}`) : t(`Escuchar ${displayName}`, `Preview ${displayName}`)}
                  title={isPlaying ? t('Detener vista previa', 'Stop preview') : t('Escuchar sonido', 'Preview sound')}
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-md border transition-colors cursor-pointer ${
                    isPlaying
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                      : 'border-white/[0.09] bg-black/40 text-zinc-300 hover:text-white hover:border-white/[0.22]'
                  }`}
                >
                  {isPlaying ? (
                    <Square className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  )}
                </button>

                <a
                  href={getHookSoundAudioUrl(preset.id, true)}
                  download={`CineStudio_Hook_${preset.id}.wav`}
                  aria-label={t(`Descargar ${displayName} en WAV`, `Download ${displayName} as WAV`)}
                  title={t('Descargar WAV 48kHz', 'Download 48kHz WAV')}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-white/[0.08] bg-black/30 text-zinc-400 hover:text-zinc-100 hover:border-white/[0.2] transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          );
        })}
      </div>

      {selectedId !== 'none' && onVolumeChange && (
        <div className="flex items-center gap-3 pt-2 border-t border-white/[0.06]">
          <label
            htmlFor="cinestudio-hook-volume"
            className="text-xs font-medium text-zinc-400 whitespace-nowrap"
          >
            {t('Nivel de impacto', 'Impact level')}
          </label>
          <input
            id="cinestudio-hook-volume"
            type="range"
            min={15}
            max={85}
            step={5}
            disabled={disabled}
            value={Math.round(clampedVolume * 100)}
            onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
            className="flex-1 accent-emerald-400 cursor-pointer"
          />
          <span className="text-xs font-semibold tabular-nums text-zinc-200 w-9 text-right">
            {Math.round(clampedVolume * 100)}%
          </span>
        </div>
      )}
    </div>
  );
};
