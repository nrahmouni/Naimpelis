import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import type {
  CineStudioSceneClip,
  CineStudioSubtitlePreset,
} from '../../../shared/cineStudioTypes';
import {
  buildCaptionGroups,
  getCaptionFrame,
  normalizeCaptionWords,
} from '../../../shared/studioCaptionMotion';
import { getCaptionStudioPresetSpec } from '../../../shared/cineStudioViralStudio';
import { useCineStudioLang } from './cineStudioLangContext';

export function StudioMotionCaptionPreview({
  scene,
  preset,
  text,
}: {
  scene: CineStudioSceneClip;
  preset: CineStudioSubtitlePreset;
  text: string;
}) {
  const { t } = useCineStudioLang();
  const reduced = useReducedMotion();
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const spec = useMemo(() => getCaptionStudioPresetSpec(preset), [preset]);

  const words = useMemo(() => {
    const actual = normalizeCaptionWords(scene.wordTimestamps || []);
    const tokens = text.trim().split(/\s+/).filter(Boolean);
    if (actual.length && actual.length === tokens.length) {
      return actual.map((w, i) => ({ ...w, text: tokens[i] }));
    }
    const step = Math.max(
      0.16,
      Math.min(0.5, (scene.sourceDurationSec || 4) / Math.max(1, tokens.length))
    );
    return tokens.map((word, i) => ({ text: word, startSec: i * step, endSec: (i + 1) * step }));
  }, [scene.wordTimestamps, scene.sourceDurationSec, text]);

  const groups = useMemo(() => buildCaptionGroups(words, preset), [words, preset]);
  const duration = groups.at(-1)?.endSec || 0;

  useEffect(() => {
    setTime(0);
    setPlaying(false);
  }, [scene.id, preset, text]);

  useEffect(() => {
    if (!playing || duration <= 0) return;
    let frame = 0;
    let previous = performance.now();
    const tick = (now: number) => {
      const delta = Math.min(0.1, (now - previous) / 1000);
      previous = now;
      setTime((t) => Math.min(duration, t + delta));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, duration]);

  useEffect(() => {
    if (playing && time >= duration) setPlaying(false);
  }, [time, duration, playing]);

  const current = getCaptionFrame(groups, time);
  if (!duration || preset === 'none') return null;

  return (
    <div className="absolute inset-x-3 bottom-5 z-10 flex flex-col items-center gap-2">
      <div className="min-h-12 flex items-center justify-center text-center pointer-events-none">
        {current && (
          <motion.div
            key={current.group.startSec}
            initial={reduced ? false : { scale: 0.92, opacity: 0.65 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.14, ease: 'easeOut' }}
            className={`inline-flex flex-wrap justify-center gap-x-1.5 gap-y-0.5 px-2.5 py-1 rounded-lg font-black leading-tight text-[clamp(12px,2vw,20px)] ${
              spec.uppercase ? 'uppercase tracking-wide' : ''
            } ${spec.backgroundPillColor ? 'bg-[#080A10]/80 border border-white/10' : ''}`}
            style={{
              textShadow: spec.backgroundPillColor
                ? '0 1px 2px rgba(0,0,0,0.8)'
                : '0 2px 3px #000,0 -1px 3px #000,2px 0 3px #000,-2px 0 3px #000',
            }}
          >
            {current.group.words.map((word, i) => {
              const isActive = i === current.active;
              const isUpcoming = spec.animation === 'progressive' && i > current.active;
              const color = isActive
                ? spec.activeColor
                : isUpcoming
                  ? spec.dimmedColor || '#94A3B8'
                  : spec.primaryColor;
              const activeY =
                !reduced && isActive && spec.animation === 'bounce' ? -3 : 0;
              const activeScale =
                !reduced && isActive && spec.animation !== 'none'
                  ? Math.min(1.14, spec.activeScale)
                  : 1;
              return (
                <motion.span
                  key={i}
                  animate={{ color, scale: activeScale, y: activeY }}
                  transition={{ duration: 0.1 }}
                >
                  {word.text}
                </motion.span>
              );
            })}
          </motion.div>
        )}
      </div>
      <div className="w-full max-w-[220px] rounded-lg bg-black/85 px-2 py-1.5 flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-300">
          <button
            type="button"
            className="min-h-8 font-semibold text-white cursor-pointer"
            onClick={() => {
              if (time >= duration) setTime(0);
              setPlaying(!playing);
            }}
          >
            {playing ? t('Pausar', 'Pause') : t('Animar subtítulos', 'Animate captions')}
          </button>
          <span className="tabular-nums">{time.toFixed(1)} s</span>
        </div>
        <input
          type="range"
          min={0}
          max={duration}
          step={0.02}
          value={Math.min(time, duration)}
          aria-label={t('Tiempo de prueba de subtítulos', 'Caption preview time')}
          onChange={(e) => {
            setPlaying(false);
            setTime(Number(e.target.value));
          }}
          className="w-full accent-emerald-400"
        />
        <span className="text-[9px] text-zinc-400 truncate">
          {spec.name} ·{' '}
          {scene.wordTimestamps?.length === words.length
            ? t('Tiempos de escena', 'Scene timings')
            : t('Estimación visual', 'Visual estimate')}
        </span>
      </div>
    </div>
  );
}
