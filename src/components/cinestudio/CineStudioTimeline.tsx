import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Mic,
  Music,
  Redo2,
  Scissors,
  Subtitles,
  Trash2,
  Undo2,
  Video,
  Volume2,
} from 'lucide-react';
import type { CineStudioProject } from '../../../shared/cineStudioTypes';
import { computeEffectiveSceneDuration, computeTimelineLayout } from './timelineLayout';
import { useCineStudioLang } from './cineStudioLangContext';

export { computeEffectiveSceneDuration };

interface CineStudioTimelineProps {
  project: CineStudioProject;
  selectedSceneId: string | null;
  playheadSec: number;
  canUndo: boolean;
  canRedo: boolean;
  onSelectScene: (sceneId: string, startSec: number) => void;
  onScrubTimeline: (sec: number, sceneId: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onSplitScene: (sceneId: string) => void;
  onDuplicateScene: (sceneId: string) => void;
  onMoveScene: (sceneId: string, dir: 'left' | 'right') => void;
  onDeleteScene: (sceneId: string) => void;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export const CineStudioTimeline: React.FC<CineStudioTimelineProps> = ({
  project,
  selectedSceneId,
  playheadSec,
  canUndo,
  canRedo,
  onSelectScene,
  onScrubTimeline,
  onUndo,
  onRedo,
  onSplitScene,
  onDuplicateScene,
  onMoveScene,
  onDeleteScene,
}) => {
  const { t } = useCineStudioLang();
  const [pxPerSec, setPxPerSec] = useState<number>(11);

  const layout = useMemo(() => computeTimelineLayout(project, pxPerSec), [project, pxPerSec]);

  const selectedIndex = project.scenes.findIndex((s) => s.id === selectedSceneId);
  const totalWidthPx = layout.totalWidthPx;
  const playheadLeftPx = Math.min(totalWidthPx, Math.max(0, playheadSec * pxPerSec));

  const handleRulerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = Math.max(0, e.clientX - rect.left);
    const sec = Math.min(layout.totalDurationSec, clickX / pxPerSec);
    const hit =
      layout.rows.find((r) => sec >= r.startSec && sec <= r.endSec) || layout.rows[0];
    if (hit) {
      onScrubTimeline(sec, hit.scene.id);
    }
  };

  return (
    <section
      aria-label={t('Línea de tiempo multipista', 'Multi-track timeline')}
      className="rounded-xl bg-[#090A0F] border border-white/[0.08] overflow-hidden"
    >
      {/* Timeline Toolbar */}
      <div className="px-3 py-2 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 bg-[#0C0D14]">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="font-mono text-xs font-semibold text-zinc-200 tabular-nums mr-1">
            {formatClock(playheadSec)} / {formatClock(layout.totalDurationSec)}
          </span>

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title={t('Deshacer', 'Undo')}
            className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] disabled:opacity-35 border border-white/[0.08] text-xs text-zinc-200 inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('Deshacer', 'Undo')}</span>
          </button>

          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title={t('Rehacer', 'Redo')}
            className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] disabled:opacity-35 border border-white/[0.08] text-xs text-zinc-200 inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <span className="h-4 w-px bg-white/[0.08] mx-0.5" />

          {selectedSceneId && (
            <>
              <button
                type="button"
                onClick={() => onSplitScene(selectedSceneId)}
                className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Scissors className="w-3.5 h-3.5 text-[#38BDF8]" />
                <span>{t('Dividir', 'Split')}</span>
              </button>

              <button
                type="button"
                onClick={() => onDuplicateScene(selectedSceneId)}
                className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Copy className="w-3.5 h-3.5 text-zinc-300" />
                <span className="hidden sm:inline">{t('Duplicar', 'Duplicate')}</span>
              </button>

              <button
                type="button"
                onClick={() => onMoveScene(selectedSceneId, 'left')}
                disabled={selectedIndex <= 0}
                title={t('Mover escena antes', 'Move scene earlier')}
                className="h-8 w-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] disabled:opacity-35 border border-white/[0.08] text-zinc-200 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onMoveScene(selectedSceneId, 'right')}
                disabled={selectedIndex < 0 || selectedIndex >= project.scenes.length - 1}
                title={t('Mover escena después', 'Move scene later')}
                className="h-8 w-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] disabled:opacity-35 border border-white/[0.08] text-zinc-200 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onDeleteScene(selectedSceneId)}
                disabled={project.scenes.length <= 1}
                title={t('Eliminar escena', 'Delete scene')}
                className="h-8 px-2.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-35 border border-rose-500/30 text-xs text-rose-200 inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono text-zinc-400 tabular-nums">Zoom</span>
          <input
            type="range"
            min={6}
            max={28}
            step={1}
            value={pxPerSec}
            onChange={(e) => setPxPerSec(Number(e.target.value))}
            aria-label={t('Zoom de línea de tiempo', 'Timeline zoom')}
            className="w-24 accent-[#9146FF] cursor-pointer"
          />
        </div>
      </div>

      {/* Multi-Track Canvas */}
      <div className="flex min-w-0">
        {/* Track Labels Column */}
        <div className="w-24 sm:w-28 shrink-0 border-r border-white/[0.08] bg-[#0B0C12] divide-y divide-white/[0.06] select-none">
          <div className="h-6 px-2.5 flex items-center text-[10px] font-mono text-zinc-500 uppercase tracking-wider">
            {t('Partes', 'Parts')}
          </div>
          <div className="h-7 px-2.5 flex items-center text-[10px] font-mono text-zinc-500 uppercase tracking-wider">
            {t('Tiempo', 'Time')}
          </div>
          <div className="h-16 px-2.5 flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
            <Video className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
            <span className="truncate">{t('V1 Vídeo', 'V1 Video')}</span>
          </div>
          <div className="h-11 px-2.5 flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
            <Mic className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
            <span className="truncate">{t('A1 Voz', 'A1 Voice')}</span>
          </div>
          <div className="h-9 px-2.5 flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
            <Volume2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">A2 Orig</span>
          </div>
          <div className="h-9 px-2.5 flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
            <Music className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="truncate">{t('A3 Música', 'A3 Music')}</span>
          </div>
          <div className="h-10 px-2.5 flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
            <Subtitles className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            <span className="truncate">S1 Subs</span>
          </div>
        </div>

        {/* Scrollable Tracks Area */}
        <div className="flex-1 min-w-0 overflow-x-auto custom-scrollbar relative bg-[#07080D]">
          <div style={{ width: `${totalWidthPx}px` }} className="relative select-none">
            {/* Vertical Part Separators across all tracks */}
            {layout.parts.slice(1).map((part) => (
              <div
                key={`part-div-${part.partIndex}`}
                style={{ left: `${part.leftPx}px` }}
                className="absolute top-0 bottom-0 border-l border-dashed border-[#A78BFA]/45 z-10 pointer-events-none"
              />
            ))}

            {/* Playhead vertical cursor (100% synced to exact seconds * pxPerSec) */}
            <div
              style={{ left: `${playheadLeftPx}px` }}
              className="absolute top-0 bottom-0 w-0.5 bg-rose-500 z-20 pointer-events-none"
            >
              <div className="w-2.5 h-2.5 -ml-1 bg-rose-500 rotate-45" />
            </div>

            {/* Part Spans Header with per-part total duration badges */}
            <div className="h-6 border-b border-white/[0.06] bg-[#0E1019] relative">
              {layout.parts.map((part) => (
                <div
                  key={`part-hdr-${part.partIndex}`}
                  style={{ left: `${part.leftPx}px`, width: `${Math.max(24, part.widthPx)}px` }}
                  className="absolute top-0 bottom-0 border-r border-white/[0.1] px-1.5 flex items-center justify-between gap-1 overflow-hidden bg-[#9146FF]/[0.07]"
                >
                  <span className="text-[10px] font-semibold text-[#C4B5FD] truncate">
                    {t(`Parte ${part.partNumber}`, `Part ${part.partNumber}`)}
                  </span>
                  <span className="text-[10px] font-mono text-zinc-300 tabular-nums shrink-0">
                    {formatClock(part.durationSec)}
                  </span>
                </div>
              ))}
            </div>

            {/* Ruler */}
            <div
              onClick={handleRulerClick}
              className="h-7 border-b border-white/[0.08] bg-[#0B0C12] relative cursor-pointer"
            >
              {Array.from({ length: Math.ceil(layout.totalDurationSec / 10) + 1 }).map((_, idx) => {
                const sec = idx * 10;
                return (
                  <div
                    key={sec}
                    style={{ left: `${sec * pxPerSec}px` }}
                    className="absolute top-0 bottom-0 border-l border-white/[0.1] pl-1 flex items-center font-mono text-[10px] text-zinc-500 tabular-nums"
                  >
                    {formatClock(sec)}
                  </div>
                );
              })}
            </div>

            {/* V1: Video Scenes Track */}
            <div className="h-16 border-b border-white/[0.06] relative">
              {project.introCardEnabled && layout.introWidthPx > 0 && (
                <div
                  style={{ left: '0px', width: `${Math.max(2, layout.introWidthPx - 1)}px` }}
                  className="absolute top-1 bottom-1 rounded-md bg-white/[0.05] border border-white/[0.12] px-1 flex items-center justify-center text-[10px] font-mono text-zinc-400 overflow-hidden"
                >
                  INTRO
                </div>
              )}

              {layout.rows.map(({ scene, startSec, durationSec, leftPx, widthPx }, idx) => {
                const active = scene.id === selectedSceneId;
                const multiShotCount = Array.isArray(scene.visuals) ? scene.visuals.length : 0;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => onSelectScene(scene.id, startSec)}
                    style={{ left: `${leftPx}px`, width: `${Math.max(2, widthPx - 1)}px` }}
                    title={`${idx + 1}. ${scene.actTitle} · ${durationSec.toFixed(1)}s @${formatClock(scene.sourceStartSec)}`}
                    className={`absolute top-1 bottom-1 rounded-md border overflow-hidden text-left cursor-pointer transition-colors ${
                      active
                        ? 'border-[#9146FF] bg-[#9146FF]/20 z-10'
                        : 'border-white/[0.12] bg-[#12131C] hover:border-white/30'
                    }`}
                  >
                    {scene.thumbnailDataUrl && (
                      <img
                        src={scene.thumbnailDataUrl}
                        alt=""
                        className="absolute inset-0 w-full h-full object-cover opacity-45"
                      />
                    )}
                    <div className="relative z-10 h-full p-1.5 flex flex-col justify-between bg-gradient-to-t from-black/85 via-black/35 to-black/45">
                      <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-zinc-200 tabular-nums">
                        <span className="truncate font-sans font-semibold text-white">
                          {idx + 1}. {scene.actTitle}
                        </span>
                        <span className="shrink-0">{durationSec.toFixed(1)}s</span>
                      </div>
                      <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-zinc-300 tabular-nums">
                        <span className="truncate">@{formatClock(scene.sourceStartSec)}</span>
                        {multiShotCount > 1 && (
                          <span className="shrink-0 text-[#A78BFA]">{multiShotCount}p</span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* A1: Guided Voice Track */}
            <div className="h-11 border-b border-white/[0.06] relative">
              {layout.rows.map(({ scene, startSec, durationSec, leftPx, widthPx }) => {
                const effectiveAudioMode =
                  project.viralAudioMode ||
                  (project.viralFactoryMode && !project.narrationEnabled ? 'original_only' : 'interleaved_hybrid');
                const hasVoice =
                  project.narrationEnabled &&
                  effectiveAudioMode !== 'original_only' &&
                  !scene.keepOriginalDialogue &&
                  Boolean(scene.narrationText);
                const leadIn =
                  typeof scene.narrationDelaySec === 'number'
                    ? scene.narrationDelaySec
                    : effectiveAudioMode === 'interleaved_hybrid'
                      ? (project.interleaveLeadInSec ?? 2.4)
                      : 0;
                return (
                  <button
                    key={`a1-${scene.id}`}
                    type="button"
                    onClick={() => onSelectScene(scene.id, startSec)}
                    style={{ left: `${leftPx}px`, width: `${Math.max(2, widthPx - 1)}px` }}
                    className={`absolute top-1.5 bottom-1.5 rounded border px-1.5 flex items-center gap-1.5 text-[10px] truncate cursor-pointer ${
                      hasVoice
                        ? 'bg-[#38BDF8]/16 border-[#38BDF8]/45 text-sky-100'
                        : 'bg-white/[0.02] border-dashed border-white/[0.08] text-zinc-500'
                    }`}
                  >
                    <span className="font-mono tabular-nums shrink-0">
                      {hasVoice
                        ? leadIn > 0
                          ? `+${leadIn.toFixed(1)}s → ${Math.round(scene.narrationDurationSec || 4)}s`
                          : `${Math.round(scene.narrationDurationSec || durationSec)}s`
                        : '—'}
                    </span>
                    <span className="truncate">
                      {hasVoice ? scene.narrationText : t('100% Voz Película', '100% Movie Audio')}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* A2: Original Movie Audio Track */}
            <div className="h-9 border-b border-white/[0.06] relative">
              {layout.rows.map(({ scene, startSec, leftPx, widthPx }) => {
                const isInterleaved =
                  !scene.keepOriginalDialogue &&
                  project.narrationEnabled &&
                  (project.viralAudioMode || 'interleaved_hybrid') === 'interleaved_hybrid';
                return (
                  <button
                    key={`a2-${scene.id}`}
                    type="button"
                    onClick={() => onSelectScene(scene.id, startSec)}
                    style={{ left: `${leftPx}px`, width: `${Math.max(2, widthPx - 1)}px` }}
                    className={`absolute top-1.5 bottom-1.5 rounded border px-1.5 flex items-center text-[10px] font-mono tabular-nums truncate cursor-pointer ${
                      scene.keepOriginalDialogue
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                        : isInterleaved
                          ? 'bg-amber-500/18 border-amber-400/45 text-amber-200'
                          : 'bg-white/[0.03] border-white/[0.08] text-zinc-400'
                    }`}
                  >
                    {scene.keepOriginalDialogue
                      ? t('🎬 DIÁLOGO PELI 100%', '🎬 100% MOVIE DIALOGUE')
                      : isInterleaved
                        ? t('⚡ INTERCALADO 100% ↔ VOZ', '⚡ INTERLEAVED 100% ↔ VOICE')
                        : `${t('Fondo', 'Bed')} ${Math.round((scene.originalVolume || 0.54) * 100)}%`}
                  </button>
                );
              })}
            </div>

            {/* A3: Adaptive Music Track */}
            <div className="h-9 border-b border-white/[0.06] relative flex items-center py-1 px-0.5">
              <div className="w-full h-6 rounded border border-amber-400/30 bg-amber-500/10 px-2 flex items-center justify-between text-[10px] font-mono text-amber-200">
                <span className="truncate">
                  {project.musicMood === 'none'
                    ? t('Sin banda sonora', 'No soundtrack')
                    : `${t('Banda Sonora', 'Soundtrack')}: ${project.musicMood} · Vol ${Math.round(project.musicVolume * 100)}%${project.duckingEnabled ? ' · Sidechain Ducking' : ''}`}
                </span>
                <span className="tabular-nums shrink-0">{formatClock(layout.totalDurationSec)}</span>
              </div>
            </div>

            {/* S1: Subtitles Track */}
            <div className="h-10 relative">
              {layout.rows.map(({ scene, startSec, leftPx, widthPx }) => (
                <button
                  key={`s1-${scene.id}`}
                  type="button"
                  onClick={() => onSelectScene(scene.id, startSec)}
                  style={{ left: `${leftPx}px`, width: `${Math.max(2, widthPx - 1)}px` }}
                  className="absolute top-1.5 bottom-1.5 rounded border border-white/[0.1] bg-white/[0.04] hover:border-[#9146FF]/50 px-1.5 text-[10px] text-zinc-200 truncate text-left cursor-pointer"
                >
                  {project.subtitlePreset === 'none' ? t('Oculto', 'Hidden') : scene.subtitleText || scene.narrationText}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
