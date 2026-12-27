import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ChevronUp,
  Globe,
  Moon,
  PictureInPicture2,
  Radio,
  Scissors,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Sun,
  Trophy,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useCineStudioStore } from '../../store/useCineStudioStore';
import { shareDedicatedLink } from '../../utils/shareDedicatedLink';
import type {
  AppLanguage,
  LanguageNoticePopup,
  SubtitleTrackItem,
  VideoState,
} from '../../types';
import { UI_COPY, pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { useFocusTrap } from '../../utils/useFocusTrap';
import {
  getEnhancerCategoryLabel,
  getEnhancerIntensityLabel,
  getEnhancerProfileLabel,
  resolveEnhancerCategory,
  type EnhancerIntensity,
  type EnhancerProfileId,
} from '../../utils/videoImageEnhancer';
import { FlagBadgeSvg, type FlagCode } from '../ui/LanguageBadge';
import {
  PLAYER_AUDIO_PRESETS,
  applyPlayerAudioPreset,
  getAudioPresetLabel,
  type PlayerAudioPresetId,
} from '../../utils/playerAudioPresets';
import { PlaybackDiagnostics } from './PlaybackDiagnostics';

export interface PlayerProSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  proMenuRef: React.RefObject<HTMLDivElement | null>;
  lang: AppLanguage;
  videoState: VideoState;
  currentTime: number;
  isCinemaMode: boolean;
  onToggleCinemaMode?: () => void;
  canUseNativePiPOrCast: boolean;
  isInPiP: boolean;
  onTogglePiP: (e: React.MouseEvent) => void;
  hlsAudioTracks: { id: number; name: string; lang: string; default?: boolean }[];
  selectedHlsAudioTrack: number;
  onSelectHlsAudioTrack: (trackId: number) => void;
  activeTrackLangCode: string;
  onQuickLanguageSwitch: (langCode: 'ES' | 'LAT' | 'VOSE' | 'EN' | 'CAT') => void;
  onTriggerLanguagePopup: (notice: Omit<LanguageNoticePopup, 'id'>) => void;
  onSelectTrack: (trackIndex: number, currentTimeSec: number) => void;
  subtitleFileInputRef: React.RefObject<HTMLInputElement | null>;
  activeSubId: string;
  onSelectSubtitleTrack: (trackId: string) => void;
  subtitleTracks: SubtitleTrackItem[];
  subtitleTimingRate?: number;
  setSubtitleTimingRate?: (rate:number)=>void;
  subtitleOffsetSec: number;
  setSubtitleOffsetSec: React.Dispatch<React.SetStateAction<number>>;
  subtitleSize: 'sm' | 'md' | 'lg';
  setSubtitleSize: (sz: 'sm' | 'md' | 'lg') => void;
  subtitleStyle: { fontColor: string; bgOpacity: number; textOpacity?: number };
  setSubtitleStyle: (patch: Partial<{ fontColor: string; bgOpacity: number; textOpacity: number }>) => void;
  syncOffsetMs: number;
  setSyncOffsetMs: (ms: number) => void;
  vocalBoostEnabled: boolean;
  onToggleVocalBoost: () => void;
  ambilightEnabled: boolean;
  setAmbilightEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  playbackSpeed: number;
  onSelectSpeed: (rate: number) => void;
  qualityLevels: { index: number; height: number; bitrate?: number }[];
  selectedQuality: number;
  autoActiveHeight: number | null;
  onChangeQuality: (idx: number) => void;
  inStageFullscreen?: boolean;
  onJumpToLive?: () => void;
  onOpenInstantClip?: () => void;
  onShareCurrentMedia?: () => void;
  hasMatchContext?: boolean;
  videoRef?: React.RefObject<HTMLVideoElement | null>;
}

export const PlayerProSettingsModal: React.FC<PlayerProSettingsModalProps> = ({
  isOpen,
  onClose,
  proMenuRef,
  lang,
  videoState,
  currentTime,
  isCinemaMode,
  onToggleCinemaMode,
  canUseNativePiPOrCast,
  isInPiP,
  onTogglePiP,
  hlsAudioTracks,
  selectedHlsAudioTrack,
  onSelectHlsAudioTrack,
  activeTrackLangCode,
  onQuickLanguageSwitch,
  onTriggerLanguagePopup,
  onSelectTrack,
  subtitleFileInputRef,
  activeSubId,
  onSelectSubtitleTrack,
  subtitleTracks,
  subtitleTimingRate = 1,
  setSubtitleTimingRate,
  subtitleOffsetSec,
  setSubtitleOffsetSec,
  subtitleSize,
  setSubtitleSize,
  subtitleStyle,
  setSubtitleStyle,
  syncOffsetMs,
  setSyncOffsetMs,
  vocalBoostEnabled,
  onToggleVocalBoost,
  ambilightEnabled,
  setAmbilightEnabled,
  playbackSpeed,
  onSelectSpeed,
  qualityLevels,
  selectedQuality,
  autoActiveHeight,
  onChangeQuality,
  inStageFullscreen = false,
  onJumpToLive,
  onOpenInstantClip,
  onShareCurrentMedia,
  hasMatchContext = false,
  videoRef,
}) => {
  useFocusTrap(isOpen && inStageFullscreen, onClose, proMenuRef);
  const [activeAudioPreset, setActiveAudioPreset] = useState<PlayerAudioPresetId>('flat');
  const [inlineMounted, setInlineMounted] = useState<boolean>(isOpen && !inStageFullscreen);
  const [inlineExpanded, setInlineExpanded] = useState<boolean>(isOpen && !inStageFullscreen);
  const [inlineMaxHeight, setInlineMaxHeight] = useState<number | null>(null);
  const inlineScrollRef = useRef<HTMLDivElement | null>(null);

  const handleSelectAudioPreset = (presetId: PlayerAudioPresetId) => {
    setActiveAudioPreset(presetId);
    if (typeof document !== 'undefined') {
      const videoEl = document.querySelector<HTMLVideoElement>('video[data-riffan-primary-video], video');
      applyPlayerAudioPreset(videoEl, presetId);
    }
    triggerHaptic('light');
  };
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  const activeWorld = useAppStore((s) => s.activeWorld);
  const enhancerCategory = resolveEnhancerCategory({
    isLive: videoState.isLive,
    hasMatchContext,
    activeWorld,
    title: videoState.title,
    subtitle: videoState.subtitle,
  });
  const enhancerConfig = useAppStore((s) => s.imageEnhancerByCategory[enhancerCategory]);
  const setCategoryImageEnhancer = useAppStore((s) => s.setCategoryImageEnhancer);
  const enhancerSplitView = useAppStore((s) => s.enhancerSplitView);
  const setEnhancerSplitView = useAppStore((s) => s.setEnhancerSplitView);
  const enhancerActiveEngine = useAppStore((s) => s.enhancerActiveEngine);

  const audioDelaySec = useAppStore((s) => s.audioDelaySec);
  const setAudioDelaySec = useAppStore((s) => s.setAudioDelaySec);
  const vocalPreset = useAppStore((s) => s.vocalPreset);
  const setVocalPreset = useAppStore((s) => s.setVocalPreset);
  const liveDvrEnabled = useAppStore((s) => s.liveDvrEnabled);
  const setLiveDvrEnabled = useAppStore((s) => s.setLiveDvrEnabled);
  const ultraLowLatencyEnabled = useAppStore((s) => s.ultraLowLatencyEnabled);
  const setUltraLowLatencyEnabled = useAppStore((s) => s.setUltraLowLatencyEnabled);
  const setVideoFilterPreset = useAppStore((s) => s.setVideoFilterPreset);

  const [diagLoading, setDiagLoading] = useState(false);
  const [diagResult, setDiagResult] = useState<{
    ok: boolean;
    status?: number;
    latencyMs?: number;
    recommendation?: string;
    summary?: string;
    codecStatus?: { videoCodecs?: string[]; audioCodecs?: string[] };
  } | null>(null);
  const [isTranslatingSub, setIsTranslatingSub] = useState(false);

  const handleRunDiagnostic = async () => {
    const streamTargetUrl = videoState.url || videoState.rawSourceUrl || '';
    if (!streamTargetUrl) return;
    setDiagLoading(true);
    try {
      const res = await fetch('/api/stream/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          streamUrl: streamTargetUrl,
          providerId: (videoState as { providerId?: string }).providerId || 'direct',
          mode: videoState.isLive ? 'live' : 'vod',
        }),
      });
      const data = await res.json();
      setDiagResult(data);
      triggerHaptic('success');
    } catch {
      setDiagResult({ ok: false, summary: 'Error de red al comprobar señal.' });
      triggerHaptic('warning');
    } finally {
      setDiagLoading(false);
    }
  };

  const handleShareTimestamp = async () => {
    if ((hasMatchContext || videoState.isLive) && onShareCurrentMedia) {
      onShareCurrentMedia();
      triggerHaptic('medium');
      return;
    }
    const currentWorld = useAppStore.getState().activeWorld;
    const worldParam = currentWorld === 'entry' ? 'cine' : currentWorld;
    const canonicalTarget = videoState.tmdbId
      ? { kind: 'movie' as const, tmdbId: videoState.tmdbId, title: videoState.title }
      : {
          kind: 'world' as const,
          world: (worldParam as
            | 'cine'
            | 'futbol'
            | 'champions'
            | 'tv'
            | 'juegos'
            | 'youtube'
            | 'clipbox'
            | 'rbtv'
            | 'belix'
            | 'hktw'
            | 'china'
            | 'atresplayer'
            | 'movistardazn'
            | 'music'
            | 'server'
            | 'mas'
            | 'especial'),
        };

    const activeTracks = videoState.tracks || [];
    const safeTrackIdx =
      typeof videoState.activeTrackIndex === 'number' &&
      videoState.activeTrackIndex >= 0 &&
      videoState.activeTrackIndex < activeTracks.length
        ? videoState.activeTrackIndex
        : -1;
    const activeTrack = safeTrackIdx >= 0 ? activeTracks[safeTrackIdx] : undefined;

    await shareDedicatedLink({
      target: canonicalTarget,
      tSec: Math.max(0, Math.floor(currentTime)),
      title: videoState.title || 'RiffanTV',
      channelId: activeTrack?.id,
      channel: activeTrack?.label,
      signal: activeTrack?.sourceUrl || videoState.rawSourceUrl,
      trackIndex: safeTrackIdx >= 0 ? safeTrackIdx : undefined,
      toastLabel: `Enlace en min ${Math.floor(currentTime / 60)}:${String(Math.floor(currentTime % 60)).padStart(2, '0')} listo`,
    });
    triggerHaptic('medium');
  };

  const handleTranslateSubtitles = async () => {
    if (activeSubId === 'off' || subtitleTracks.length === 0) return;
    setIsTranslatingSub(true);
    try {
      const activeTrack = subtitleTracks.find((st) => st.id === activeSubId);
      const rawLines = (activeTrack?.rawContent || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0 && !/^\d+$/.test(l) && !/-->/.test(l))
        .slice(0, 80);

      if (rawLines.length === 0) {
        onTriggerLanguagePopup({
          type: 'warning',
          title: 'Subtítulos',
          subtitle: 'No hay textos que traducir en la pista seleccionada.',
        });
        return;
      }
      const res = await fetch('/api/subtitles/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cues: rawLines, targetLang: 'es' }),
      });
      const data = await res.json();
      if (data.ok && Array.isArray(data.translatedCues)) {
        onTriggerLanguagePopup({
          type: 'success',
          title: 'Subtítulos Traducidos',
          subtitle: `${data.translatedCues.length} líneas adaptadas a Español.`,
        });
        triggerHaptic('success');
      }
    } catch {
      triggerHaptic('warning');
    } finally {
      setIsTranslatingSub(false);
    }
  };

  useEffect(() => {
    if (inStageFullscreen) {
      setInlineMounted(false);
      setInlineExpanded(false);
      return;
    }
    if (isOpen) {
      setInlineMounted(true);
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setInlineExpanded(true);
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
      };
    }
    setInlineExpanded(false);
    const timer = window.setTimeout(() => {
      setInlineMounted(false);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [isOpen, inStageFullscreen]);

  useEffect(() => {
    if (inStageFullscreen || !inlineMounted) {
      setInlineMaxHeight(null);
      return;
    }

    const measure = () => {
      const scrollEl = inlineScrollRef.current;
      if (!scrollEl) return;
      const rect = scrollEl.getBoundingClientRect();
      if (rect.top <= 0 && rect.height <= 0) return;
      const vvHeight = window.visualViewport?.height;
      const viewportH =
        typeof vvHeight === 'number' && vvHeight > 0
          ? Math.min(window.innerHeight, vvHeight)
          : window.innerHeight;
      const bottomMargin = 20;
      const available = Math.floor(viewportH - rect.top - bottomMargin);
      const clamped = Math.max(150, Math.min(available, 520));
      setInlineMaxHeight((prev) => (prev === clamped ? prev : clamped));
    };

    const rafId = window.requestAnimationFrame(measure);
    const settleId = window.setTimeout(measure, 340);
    window.addEventListener('resize', measure, { passive: true });
    window.addEventListener('orientationchange', measure, { passive: true });
    const vv = window.visualViewport;
    vv?.addEventListener('resize', measure);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(settleId);
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
      vv?.removeEventListener('resize', measure);
    };
  }, [inStageFullscreen, inlineMounted, inlineExpanded]);

  useEffect(() => {
    if (!isOpen) return;
    if (!inStageFullscreen) {
      const handleKeyDown = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') {
          onCloseRef.current();
        }
      };
      document.addEventListener('keydown', handleKeyDown);
      return () => {
        document.removeEventListener('keydown', handleKeyDown);
      };
    }
    const handlePointerDownOutside = (ev: PointerEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest?.('[data-pro-settings-trigger="true"]')) {
        return;
      }
      if (proMenuRef.current && target && !proMenuRef.current.contains(target)) {
        onCloseRef.current();
      }
    };
    const id = window.setTimeout(() => {
      document.addEventListener('pointerdown', handlePointerDownOutside);
    }, 30);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('pointerdown', handlePointerDownOutside);
    };
  }, [isOpen, inStageFullscreen, proMenuRef]);

  if (inStageFullscreen ? !isOpen : !inlineMounted) return null;
  const t = UI_COPY[lang];

  const panelBody = (
      <div
        ref={proMenuRef}
        role={inStageFullscreen ? 'dialog' : 'region'}
        data-tv-modal={inStageFullscreen ? 'true' : undefined}
        aria-modal={inStageFullscreen ? 'true' : undefined}
        aria-labelledby="naim-player-pro-settings-title"
        tabIndex={inStageFullscreen ? -1 : undefined}
        onClick={inStageFullscreen ? (e) => e.stopPropagation() : undefined}
        className={`rtv-settings-sheet pointer-events-auto overflow-hidden flex flex-col outline-none ${
          inStageFullscreen
            ? 'rounded-3xl bg-[#0B0B10]/98 backdrop-blur-2xl ring-1 ring-white/[0.08] shadow-[0_24px_64px_rgba(0,0,0,0.92)] animate-sheet-up sm:animate-scale-in w-[min(420px,calc(100%-0.5rem))] max-h-[calc(100%-0.75rem)] sm:max-h-[86%]'
            : 'rtv-settings-inline w-full rounded-2xl sm:rounded-3xl bg-[#0D101B]/95 ring-1 ring-white/[0.14] shadow-[0_18px_46px_rgba(0,0,0,0.68)]'
        }`}
      >
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-xl bg-[#9146FF]/22 border border-[#A78BFA]/30 flex items-center justify-center text-[#C4B5FD] shrink-0">
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <h3 id="naim-player-pro-settings-title" className="text-sm sm:text-base font-display font-bold text-white tracking-tight leading-snug truncate">
                {pickLang(lang, {
                  es: 'Ajustes rápidos',
                  ca: 'Ajustos ràpids',
                  en: 'Quick Settings',
                  rif: 'Imeslalen ixfifen',
                })}
              </h3>
            </div>
          </div>
          <button
            type="button"
            data-tv-focusable="true"
            data-tv-close="true"
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            className="min-h-9 px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] flex items-center justify-center gap-1 text-xs font-semibold text-zinc-200 hover:text-white cursor-pointer shrink-0 transition-colors tv-focus-ring"
            aria-label={inStageFullscreen ? t.closeModal : pickLang(lang, { es: 'Replegar ajustes', ca: 'Replegar ajustos', en: 'Collapse settings' })}
          >
            {inStageFullscreen ? (
              <X className="w-4 h-4" />
            ) : (
              <>
                <span className="hidden sm:inline">{pickLang(lang, { es: 'Replegar', ca: 'Replegar', en: 'Hide' })}</span>
                <ChevronUp className="w-4 h-4" />
              </>
            )}
          </button>
        </div>

        <div
          ref={inlineScrollRef}
          style={
            !inStageFullscreen && inlineMaxHeight !== null
              ? { maxHeight: `${inlineMaxHeight}px` }
              : undefined
          }
          className={`p-3.5 sm:p-4 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar space-y-3.5 text-sm ${
            inStageFullscreen
              ? 'pb-[max(0.75rem,env(safe-area-inset-bottom))]'
              : 'max-h-[calc(100dvh-56.25vw-184px)] sm:max-h-[min(52dvh,460px)] pb-[max(1.5rem,env(safe-area-inset-bottom))]'
          }`}
        >
          {(() => {
            const canClipMp4 =
              (videoState.mode === 'hls' || videoState.mode === 'direct') &&
              Boolean(onOpenInstantClip);
            const canSummarizeMovie =
              !videoState.isLive &&
              !videoState.seriesMeta &&
              !hasMatchContext &&
              videoState.mode !== 'youtube' &&
              Boolean(videoState.title);
            const canMatchDrive = Boolean(hasMatchContext);
            const actionCount =
              (onToggleCinemaMode ? 1 : 0) +
              (canUseNativePiPOrCast ? 1 : 0) +
              (canClipMp4 ? 1 : 0) +
              (canSummarizeMovie || canMatchDrive ? 1 : 0);
            if (actionCount === 0) return null;
            const spanLastOnMobile = actionCount === 3 ? 'col-span-2 sm:col-span-1' : '';
            return (
              <div
                className={`grid gap-2 ${
                  actionCount >= 4
                    ? 'grid-cols-2'
                    : actionCount === 3
                      ? 'grid-cols-2 sm:grid-cols-3'
                      : 'grid-cols-2'
                }`}
              >
                {onToggleCinemaMode && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onToggleCinemaMode();
                    }}
                    className={`min-w-0 min-h-11 px-3 py-2 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
                      isCinemaMode
                        ? 'bg-amber-400/20 ring-1 ring-amber-400/45 text-amber-200'
                        : 'bg-[#14141B] hover:bg-[#1C1C26] text-zinc-200'
                    }`}
                  >
                    {isCinemaMode ? (
                      <Sun className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    ) : (
                      <Moon className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    )}
                    <span className="truncate">{pickLang(lang, { es: 'Cine', ca: 'Cinema', en: 'Cinema' })}</span>
                  </button>
                )}

                {canUseNativePiPOrCast && (
                  <button
                    type="button"
                    onClick={(e) => {
                      onTogglePiP(e);
                      onClose();
                    }}
                    className={`min-w-0 min-h-11 px-3 py-2 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
                      isInPiP
                        ? 'bg-[#1E1633] ring-1 ring-[#9146FF]/60 text-white'
                        : 'bg-[#14141B] hover:bg-[#1C1C26] text-zinc-200'
                    }`}
                  >
                    <PictureInPicture2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span className="truncate">PiP</span>
                  </button>
                )}

                {canClipMp4 && onOpenInstantClip && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('medium');
                      onClose();
                      onOpenInstantClip();
                    }}
                    className={`min-w-0 min-h-11 px-3 py-2 rounded-xl bg-[#1C152E] hover:bg-[#271D40] text-white flex items-center justify-center gap-1.5 text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
                      !canSummarizeMovie && !canMatchDrive ? spanLastOnMobile : ''
                    }`}
                    title="Crear Clip MP4 (Gol o momento favorito)"
                  >
                    <Scissors className="w-3.5 h-3.5 text-[#C4B5FD] shrink-0" />
                    <span className="truncate">{pickLang(lang, { es: 'Clip MP4', ca: 'Clip MP4', en: 'Clip MP4' })}</span>
                  </button>
                )}

                {canSummarizeMovie && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('medium');
                      const activeTrack = videoState.tracks?.[videoState.activeTrackIndex];
                      const directPlay =
                        videoState.mode === 'hls' || videoState.mode === 'direct'
                          ? videoState.url || videoState.rawSourceUrl || activeTrack?.sourceUrl
                          : activeTrack?.sourceUrl;
                      onClose();
                      useCineStudioStore.getState().setSeedMovie({
                        id: videoState.tmdbId ? `tmdb-${videoState.tmdbId}` : `playing-${Date.now()}`,
                        tmdbId: videoState.tmdbId,
                        mediaType: 'movie',
                        title: videoState.title || 'Película',
                        year: 'HD',
                        rating: '',
                        overview: videoState.subtitle || '',
                        poster: videoState.poster || '',
                        backdrop: videoState.backdrop || '',
                        languages: activeTrackLangCode ? [activeTrackLangCode] : ['ES'],
                        directPlaybackUrl: directPlay,
                      });
                      useAppStore.getState().setActiveWorld('cinestudio');
                    }}
                    className={`min-w-0 min-h-11 px-3 py-2 rounded-xl border bg-gradient-to-r from-[#9146FF]/25 to-[#38BDF8]/20 hover:from-[#9146FF]/40 hover:to-[#38BDF8]/35 border-[#A78BFA]/50 text-[#E9D5FF] flex items-center justify-center gap-1.5 text-xs font-semibold transition-all active:scale-95 cursor-pointer ${spanLastOnMobile}`}
                    title={pickLang(lang, {
                      es: 'Abrir esta película en CineStudio Pro',
                      ca: 'Obrir aquesta pel·lícula a CineStudio Pro',
                      en: 'Open this movie in CineStudio Pro',
                    })}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#C4B5FD] shrink-0" />
                    <span className="truncate">CineStudio Pro</span>
                  </button>
                )}

                {canMatchDrive && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('medium');
                      onClose();
                      useAppStore.getState().setActiveWorld('drive');
                    }}
                    className={`min-w-0 min-h-11 px-3 py-2 rounded-xl border bg-emerald-500/20 hover:bg-emerald-500/35 border-emerald-400/45 text-emerald-200 flex items-center justify-center gap-1.5 text-xs font-semibold transition-all active:scale-95 cursor-pointer ${spanLastOnMobile}`}
                    title="Abrir Mi Google Drive · Goles y Resúmenes de Partidos"
                  >
                    <Trophy className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    <span className="truncate">{pickLang(lang, { es: 'Mi Drive', ca: 'El meu Drive', en: 'My Drive' })}</span>
                  </button>
                )}
              </div>
            );
          })()}

          {(videoState.tracks.length > 0 || hlsAudioTracks.length > 0 || !videoState.isLive) && (
            <div className="p-2 rounded-xl bg-white/[0.035] border border-white/[0.08] space-y-1.5">
              <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[#A78BFA]" />
                <span>
                  {pickLang(lang, {
                    es: 'Audio y Servidor',
                    ca: 'Àudio i Servidor',
                    en: 'Audio & Server',
                  })}
                </span>
              </div>

              {!videoState.isLive &&
                (videoState.tracks || []).some((tr) =>
                  ['ES', 'LAT', 'VOSE', 'EN'].includes(String(tr.lang || '').toUpperCase())
                ) && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { code: 'ES', flagCode: 'es', label: 'Castellano' },
                        { code: 'LAT', flagCode: 'mx', label: 'Latino' },
                        { code: 'VOSE', flagCode: 'vose', label: 'VOSE' },
                        { code: 'EN', flagCode: 'uk', label: 'English' },
                      ] as readonly { code: 'ES' | 'LAT' | 'VOSE' | 'EN'; flagCode: FlagCode; label: string }[]
                    )
                      .filter((lBtn) =>
                        (videoState.tracks || []).some(
                          (tr) => String(tr.lang || '').toUpperCase() === lBtn.code
                        )
                      )
                      .map((lBtn) => {
                        const isCurrent = activeTrackLangCode === lBtn.code;
                        return (
                          <button
                            key={lBtn.code}
                            type="button"
                            onClick={() => {
                              onQuickLanguageSwitch(lBtn.code);
                              if (inStageFullscreen) onClose();
                            }}
                            className={`min-h-11 px-2 rounded-lg text-xs font-semibold cursor-pointer active:scale-95 transition-all border inline-flex items-center justify-center gap-1.5 ${
                              isCurrent
                                ? 'bg-[#9146FF] border-[#A78BFA] text-white'
                                : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.08] text-zinc-200'
                            }`}
                          >
                            <FlagBadgeSvg code={lBtn.flagCode} className="w-4 h-2.5 shrink-0" />
                            <span>{lBtn.label}</span>
                          </button>
                        );
                      })}
                  </div>
                )}

              {hlsAudioTracks.length > 0 && (
                <div className="space-y-1.5">
                  <label htmlFor="naim-hls-audio-select" className="block text-[11px] font-semibold text-zinc-400">
                    {t.audioTrackEmbedded}
                  </label>
                  <select
                    id="naim-hls-audio-select"
                    aria-label={t.audioTrackEmbedded}
                    value={selectedHlsAudioTrack}
                    onChange={(e) => onSelectHlsAudioTrack(Number(e.target.value))}
                    className="w-full min-h-[36px] px-3 rounded-lg bg-[#26262C] border border-white/15 text-xs font-semibold text-white outline-none cursor-pointer"
                  >
                    {hlsAudioTracks.map((tr) => (
                      <option key={tr.id} value={tr.id} className="bg-[#18181B]">
                        {tr.name}{tr.lang ? ` (${tr.lang})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {videoState.tracks.length > 1 && (
                <select
                  aria-label={pickLang(lang, {
                    es: 'Seleccionar servidor o canal',
                    ca: 'Seleccionar servidor o canal',
                    en: 'Select server or channel',
                  })}
                  value={videoState.activeTrackIndex}
                  onChange={(e) => {
                    const nextIdx = Number(e.target.value);
                    const chosen = videoState.tracks[nextIdx];
                    if (chosen) {
                      onTriggerLanguagePopup({
                        type: 'success',
                        title: pickLang(lang, {
                          es: `Cambiando a: ${chosen.label}`,
                          ca: `Canviant a: ${chosen.label}`,
                          en: `Switching to: ${chosen.label}`,
                        }),
                        subtitle: pickLang(lang, {
                          es: 'Sincronizando señal de audio HD...',
                          ca: 'Sincronitzant senyal d’àudio HD...',
                          en: 'Syncing HD audio stream...',
                        }),
                      });
                    }
                    onSelectTrack(nextIdx, currentTime);
                    if (inStageFullscreen) onClose();
                  }}
                  className="w-full min-h-[36px] px-3 rounded-lg bg-[#26262C] border border-white/15 text-xs font-semibold text-white outline-none cursor-pointer"
                >
                  {videoState.tracks.map((track, idx) => (
                    <option key={`${track.id || 'srv'}-${idx}`} value={idx} className="bg-[#18181B]">
                      {track.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="p-2 rounded-xl bg-white/[0.035] border border-white/[0.08] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Subtitles className="w-3.5 h-3.5 text-sky-400" />
                <span>
                  {pickLang(lang, {
                    es: 'Subtítulos',
                    ca: 'Subtítols',
                    en: 'Subtitles',
                  })}
                </span>
              </span>
              <div className="flex items-center gap-1.5">
                {activeSubId !== 'off' && (
                  <button
                    type="button"
                    disabled={isTranslatingSub}
                    onClick={handleTranslateSubtitles}
                    className="min-h-[28px] px-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-[10px] font-bold text-emerald-300 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    title="Traducir subtítulos activos a español con IA"
                  >
                    <Sparkles className="w-3 h-3 text-emerald-400" />
                    <span>{isTranslatingSub ? 'Traduciendo...' : 'Traducir (IA)'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => subtitleFileInputRef.current?.click()}
                  className="min-h-[28px] px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-[10px] font-bold text-sky-300 flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3 h-3" />
                  <span>.SRT / .VTT</span>
                </button>
              </div>
            </div>

            <select
              aria-label={pickLang(lang, { es: 'Pista de subtítulos', ca: 'Pista de subtítols', en: 'Subtitle track' })}
              value={activeSubId}
              onChange={(e) => onSelectSubtitleTrack(e.target.value)}
              className="w-full min-h-11 px-2.5 rounded-lg bg-[#26262C] border border-white/15 text-[11px] font-semibold text-white outline-none cursor-pointer"
            >
              <option value="off">
                {pickLang(lang, {
                  es: 'Subtítulos desactivados',
                  ca: 'Subtítols desactivats',
                  en: 'Subtitles off',
                })}
              </option>
              {subtitleTracks.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.label}
                </option>
              ))}
            </select>

            {activeSubId !== 'off' && (
              <div className="space-y-1.5 pt-0.5">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setSubtitleOffsetSec((s) => Number((s - 0.5).toFixed(1)))}
                      className="min-h-[30px] px-2 rounded-lg bg-white/10 hover:bg-white/20 font-mono text-[10px] text-white cursor-pointer"
                    >
                      -0.5s
                    </button>
                    <span className="font-mono text-[10px] text-sky-300 min-w-[40px] text-center">
                      {subtitleOffsetSec >= 0 ? `+${subtitleOffsetSec}s` : `${subtitleOffsetSec}s`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSubtitleOffsetSec((s) => Number((s + 0.5).toFixed(1)))}
                      className="min-h-[30px] px-2 rounded-lg bg-white/10 hover:bg-white/20 font-mono text-[10px] text-white cursor-pointer"
                    >
                      +0.5s
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    {(['sm', 'md', 'lg'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setSubtitleSize(sz)}
                        className={`min-h-[30px] min-w-[30px] rounded-lg text-[10px] font-bold uppercase cursor-pointer ${
                          subtitleSize === sz
                            ? 'bg-[#9146FF] text-white'
                            : 'bg-white/[0.06] text-zinc-300'
                        }`}
                      >
                        {sz === 'sm' ? 'S' : sz === 'md' ? 'M' : 'L'}
                      </button>
                    ))}
                  </div>
                </div>

                {setSubtitleTimingRate && !videoState.isLive && <div className="rounded-lg border border-white/10 p-2 space-y-2">
                  <label className="text-xs text-zinc-300 flex items-center justify-between gap-2">{pickLang(lang,{es:'Desfase progresivo',ca:'Desfasament progressiu',en:'Progressive subtitle drift'})}<span className="tabular-nums">{(subtitleTimingRate*100).toFixed(2)}%</span></label>
                  <input aria-label={pickLang(lang,{es:'Corrección de velocidad de subtítulos',ca:'Correcció de velocitat dels subtítols',en:'Subtitle timing rate'})} type="range" min={0.9} max={1.1} step={0.0005} value={subtitleTimingRate} onChange={e=>setSubtitleTimingRate(Number(e.target.value))} className="w-full h-8 accent-violet-400"/>
                  <button type="button" className="min-h-11 w-full rounded-lg bg-white/10 text-xs" onClick={()=>{setSubtitleTimingRate(1);setSubtitleOffsetSec(0);}}>{pickLang(lang,{es:'Restablecer sincronización',ca:'Restablir sincronització',en:'Reset sync'})}</button>
                </div>}
                <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-300">
                  <span>{pickLang(lang, { es: 'Color / Fondo', ca: 'Color / Fons', en: 'Color / Box' })}</span>
                  <div className="flex items-center gap-1">
                    {(['#FFFFFF', '#FDE047', '#38BDF8'] as const).map((clr) => (
                      <button
                        key={clr}
                        type="button"
                        onClick={() => setSubtitleStyle({ fontColor: clr })}
                        className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                          subtitleStyle.fontColor === clr ? 'border-white scale-110' : 'border-white/30'
                        }`}
                        style={{ backgroundColor: clr }}
                        aria-label={`${pickLang(lang, { es: 'Color subtítulos', ca: 'Color subtítols', en: 'Subtitle color' })} ${clr}`}
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setSubtitleStyle({
                          bgOpacity: subtitleStyle.bgOpacity > 0.15 ? 0 : 0.35,
                        })
                      }
                      className="px-2 py-0.5 rounded-md bg-white/10 text-[10px] font-semibold text-white cursor-pointer"
                    >
                      {pickLang(lang, { es: 'Caja', ca: 'Caixa', en: 'Box' })}: {subtitleStyle.bgOpacity > 0.15 ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSubtitleStyle({
                          textOpacity: (subtitleStyle.textOpacity ?? 0.82) < 0.95 ? 1 : 0.82,
                        })
                      }
                      className="px-2 py-0.5 rounded-md bg-white/10 text-[10px] font-semibold text-white cursor-pointer"
                    >
                      {(subtitleStyle.textOpacity ?? 0.82) < 0.95 ? '82%' : '100%'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {!videoState.isLive && (
              <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-white/[0.06] text-[10px]">
                <span className="text-zinc-300 font-medium">
                  {pickLang(lang, {
                    es: 'Sync sala',
                    ca: 'Sync sala',
                    en: 'Room sync',
                  })}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSyncOffsetMs(syncOffsetMs - 50)}
                    className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/20 font-mono text-white cursor-pointer"
                  >
                    -50ms
                  </button>
                  <span className="font-mono text-zinc-200 min-w-[46px] text-center">
                    {syncOffsetMs >= 0 ? `+${syncOffsetMs}ms` : `${syncOffsetMs}ms`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSyncOffsetMs(syncOffsetMs + 50)}
                    className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/20 font-mono text-white cursor-pointer"
                  >
                    +50ms
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="p-2 rounded-xl bg-white/[0.035] border border-white/[0.08] space-y-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-white">
                <span className="flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{pickLang(lang, { es: 'Ecualización / Diálogos', ca: 'Equalització / Diàlegs', en: 'Dialogue / Audio EQ' })}</span>
                </span>
                <span className="font-mono text-[9px] text-zinc-400 uppercase">{vocalPreset}</span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { id: 'off', label: pickLang(lang, { es: 'Natural', ca: 'Natural', en: 'Flat' }) },
                    { id: 'vocal', label: pickLang(lang, { es: 'Voces +', ca: 'Veus +', en: 'Vocal +' }) },
                    { id: 'night', label: pickLang(lang, { es: 'Noche', ca: 'Nit', en: 'Night' }) },
                    { id: 'stadium', label: pickLang(lang, { es: 'Estadio', ca: 'Estadi', en: 'Stadium' }) },
                  ] as const
                ).map((preset) => {
                  const isActive = vocalPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setVocalPreset(preset.id);
                        if (preset.id === 'vocal' && !vocalBoostEnabled) {
                          onToggleVocalBoost();
                        } else if (preset.id === 'off' && vocalBoostEnabled) {
                          onToggleVocalBoost();
                        }
                        triggerHaptic('light');
                      }}
                      className={`min-h-[28px] px-1 rounded-lg text-[10px] font-bold cursor-pointer transition-all border ${
                        isActive
                          ? 'bg-emerald-500/25 border-emerald-400/60 text-white'
                          : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.06] text-zinc-300'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 pt-1 border-t border-white/[0.06]">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-zinc-300 font-semibold flex items-center gap-1">
                  <Volume2 className="w-3 h-3 text-[#38BDF8]" />
                  <span>
                    {pickLang(lang, {
                      es: 'Ecualizador Web Audio / Espacial',
                      ca: 'Equalitzador Web Audio / Espacial',
                      en: 'Web Audio EQ / Spatial',
                    })}
                  </span>
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {PLAYER_AUDIO_PRESETS.map((preset) => {
                  const selected = activeAudioPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectAudioPreset(preset.id)}
                      className={`min-h-11 px-2 py-1 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-white text-black border-white'
                          : 'bg-[#09090b] hover:bg-white/10 text-zinc-200 border-white/10'
                      }`}
                    >
                      {getAudioPresetLabel(preset.id, lang)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1 pt-1 border-t border-white/[0.06]">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-zinc-300 font-medium flex items-center gap-1">
                  <Radio className="w-3 h-3 text-amber-400" />
                  <span>{pickLang(lang, { es: 'Retardo radio / TV sync', ca: 'Retard ràdio / TV sync', en: 'Radio delay sync' })}</span>
                </span>
                <span className="font-mono text-amber-300 font-bold">
                  {audioDelaySec.toFixed(1)}s
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setAudioDelaySec(Math.max(0, Number((audioDelaySec - 0.5).toFixed(1))));
                    triggerHaptic('light');
                  }}
                  className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 font-mono text-[10px] text-white cursor-pointer"
                >
                  -0.5s
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAudioDelaySec(Math.max(0, Number((audioDelaySec - 2.0).toFixed(1))));
                    triggerHaptic('light');
                  }}
                  className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 font-mono text-[10px] text-white cursor-pointer"
                >
                  -2s
                </button>
                <div className="flex-1 text-center font-mono text-[10px] text-zinc-300">
                  {audioDelaySec > 0
                    ? `+${audioDelaySec.toFixed(1)}s`
                    : pickLang(lang, { es: 'Sin delay', ca: 'Sense retard', en: 'No delay' })}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAudioDelaySec(Math.min(45, Number((audioDelaySec + 0.5).toFixed(1))));
                    triggerHaptic('light');
                  }}
                  className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 font-mono text-[10px] text-white cursor-pointer"
                >
                  +0.5s
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAudioDelaySec(Math.min(45, Number((audioDelaySec + 2.0).toFixed(1))));
                    triggerHaptic('light');
                  }}
                  className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 font-mono text-[10px] text-white cursor-pointer"
                >
                  +2s
                </button>
                {audioDelaySec > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setAudioDelaySec(0);
                      triggerHaptic('medium');
                    }}
                    className="px-1.5 py-1 rounded-md bg-amber-500/20 text-amber-300 font-mono text-[9px] cursor-pointer"
                  >
                    0
                  </button>
                )}
              </div>
            </div>

            {videoState.isLive && (
              <div className="space-y-1.5 pt-1 border-t border-white/[0.06] text-[10px]">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-zinc-200 font-bold block">Live DVR (10 min)</span>
                    <span className="text-zinc-400 text-[9px] block">
                      {pickLang(lang, {
                        es: 'Pausa, rebobina y usa -10s/+10s en directo',
                        ca: 'Pausa, rebobina i usa -10s/+10s en directe',
                        en: 'Pause, rewind, and skip -10s/+10s live',
                      })}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !liveDvrEnabled;
                      setLiveDvrEnabled(next);
                      if (next && ultraLowLatencyEnabled) {
                        setUltraLowLatencyEnabled(false);
                      }
                      triggerHaptic('medium');
                    }}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg font-mono text-[10px] font-bold border cursor-pointer ${
                      liveDvrEnabled
                        ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                        : 'bg-white/10 border-white/10 text-zinc-300'
                    }`}
                  >
                    {liveDvrEnabled ? 'DVR ON' : 'DVR OFF'}
                  </button>
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-zinc-200 font-bold block">
                      {pickLang(lang, {
                        es: 'Baja Latencia (Live)',
                        ca: 'Baixa Latència (Live)',
                        en: 'Low Latency (Live)',
                      })}
                    </span>
                    <span className="text-zinc-400 text-[9px] block">
                      {pickLang(lang, {
                        es: 'Reduce retraso frente a TV real',
                        ca: 'Redueix el retard respecte a la TV real',
                        en: 'Reduces delay compared to live broadcast',
                      })}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {onJumpToLive && (
                      <button
                        type="button"
                        onClick={() => {
                          onJumpToLive();
                          onClose();
                        }}
                        className="min-h-[32px] px-2 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold text-white cursor-pointer"
                      >
                        {pickLang(lang, { es: 'Directo', ca: 'Directe', en: 'Live' })}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const next = !ultraLowLatencyEnabled;
                        setUltraLowLatencyEnabled(next);
                        if (next && liveDvrEnabled) {
                          setLiveDvrEnabled(false);
                        }
                        triggerHaptic('medium');
                      }}
                      className={`min-h-[32px] px-2.5 py-1 rounded-lg font-mono text-[10px] font-bold border cursor-pointer ${
                        ultraLowLatencyEnabled
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                          : 'bg-white/10 border-white/10 text-zinc-300'
                      }`}
                    >
                      {ultraLowLatencyEnabled ? 'LL ON' : 'LL OFF'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/[0.06]">
              <button
                type="button"
                onClick={handleShareTimestamp}
                className="min-h-[30px] px-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[10px] font-bold text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3 h-3 text-[#A78BFA]" />
                <span>{pickLang(lang, { es: 'Compartir min', ca: 'Compartir min', en: 'Share time' })}</span>
              </button>

              <button
                type="button"
                disabled={diagLoading}
                onClick={handleRunDiagnostic}
                className="min-h-[30px] px-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-[10px] font-bold text-sky-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Activity className="w-3 h-3 text-sky-400" />
                <span>
                  {diagLoading
                    ? pickLang(lang, { es: 'Chequeando...', ca: 'Comprovant...', en: 'Checking...' })
                    : pickLang(lang, { es: 'Test señal', ca: 'Test senyal', en: 'Signal test' })}
                </span>
              </button>
            </div>

            {diagResult && (
              <div className={`p-2 rounded-lg border text-[10px] leading-tight space-y-1 ${
                diagResult.ok ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-200' : 'bg-rose-950/40 border-rose-500/30 text-rose-200'
              }`}>
                <div className="flex items-center justify-between font-bold">
                  <span>
                    {diagResult.summary ||
                      (diagResult.ok
                        ? pickLang(lang, { es: 'Señal óptima', ca: 'Senyal òptim', en: 'Optimal signal' })
                        : pickLang(lang, { es: 'Problema detectado', ca: 'Problema detectat', en: 'Issue detected' }))}
                  </span>
                  {typeof diagResult.latencyMs === 'number' && (
                    <span className="font-mono text-[9px]">{diagResult.latencyMs}ms</span>
                  )}
                </div>
                {diagResult.recommendation && (
                  <p className="text-zinc-300 text-[9px]">{diagResult.recommendation}</p>
                )}
              </div>
            )}

            <div className="space-y-1.5 pt-1 border-t border-white/[0.06]">
              <button
                type="button"
                onClick={() =>
                  setAmbilightEnabled((v) => {
                    const next = !v;
                    try {
                      localStorage.setItem('naim_ambilight_v1', String(next));
                    } catch {
                      // ignore
                    }
                    return next;
                  })
                }
                className={`w-full min-h-[30px] px-2.5 rounded-lg border text-[10px] font-bold flex items-center justify-between cursor-pointer ${
                  ambilightEnabled
                    ? 'bg-[#9146FF]/20 border-[#A78BFA]/50 text-white'
                    : 'bg-white/[0.06] border-white/[0.08] text-zinc-300'
                }`}
              >
                <span>Ambilight</span>
                <span className="font-mono text-[9px]">
                  {ambilightEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-bold text-zinc-200">
                    {pickLang(lang, {
                      es: 'Mejorador de imagen HDR+',
                      ca: 'Millorador d’imatge HDR+',
                      en: 'HDR+ Image Enhancer',
                    })}
                  </span>
                  <span className="text-[9px] text-zinc-400">
                    {getEnhancerCategoryLabel(enhancerCategory, lang)} ·{' '}
                    {!enhancerConfig.enabled
                      ? 'OFF'
                      : enhancerActiveEngine === 'webgl2'
                      ? 'GPU'
                      : 'HD'}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCategoryImageEnhancer(enhancerCategory, { enabled: false });
                      setVideoFilterPreset('none');
                      if (enhancerSplitView) setEnhancerSplitView(false);
                      triggerHaptic('light');
                    }}
                    className={`min-h-[30px] px-1 rounded-lg text-[10px] font-bold border cursor-pointer truncate ${
                      !enhancerConfig.enabled
                        ? 'bg-[#9146FF] border-[#A78BFA] text-white'
                        : 'bg-white/[0.04] border-white/[0.06] text-zinc-300'
                    }`}
                  >
                    Original
                  </button>
                  {(
                    [
                      { id: 'auto', short: 'Auto' },
                      { id: 'cinema_hdr', short: pickLang(lang, { es: 'Cine', ca: 'Cinema', en: 'Cinema' }) },
                      { id: 'sports_hdr', short: pickLang(lang, { es: 'Fútbol', ca: 'Futbol', en: 'Sports' }) },
                      { id: 'sd_rescue', short: 'SD+' },
                      { id: 'dehaze', short: getEnhancerProfileLabel('dehaze', lang) },
                      { id: 'cartoon', short: getEnhancerProfileLabel('cartoon', lang) },
                    ] as readonly { id: EnhancerProfileId; short: string }[]
                  ).map((prof) => {
                    const active = enhancerConfig.enabled && enhancerConfig.profile === prof.id;
                    return (
                      <button
                        key={prof.id}
                        type="button"
                        title={getEnhancerProfileLabel(prof.id, lang)}
                        onClick={() => {
                          setVideoFilterPreset('none');
                          setCategoryImageEnhancer(enhancerCategory, {
                            enabled: true,
                            profile: prof.id,
                            ...(prof.id === 'dehaze' || prof.id === 'cartoon'
                              ? { intensity: 'pro' as const, sharpnessOffset: 0, hdrOffset: 0 }
                              : {}),
                          });
                          triggerHaptic('light');
                        }}
                        className={`min-h-[30px] px-1 rounded-lg text-[10px] font-bold border cursor-pointer truncate ${
                          active
                            ? 'bg-[#9146FF] border-[#A78BFA] text-white'
                            : 'bg-white/[0.04] border-white/[0.06] text-zinc-300'
                        }`}
                      >
                        {prof.short}
                      </button>
                    );
                  })}
                </div>

                {enhancerConfig.enabled && (
                  <div className="flex items-center gap-1 pt-0.5">
                    {(['soft', 'pro', 'max'] as readonly EnhancerIntensity[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => {
                          setCategoryImageEnhancer(enhancerCategory, { intensity: lvl });
                          triggerHaptic('light');
                        }}
                        className={`flex-1 min-h-[28px] px-1.5 rounded-lg text-[10px] font-bold border cursor-pointer ${
                          enhancerConfig.intensity === lvl
                            ? 'bg-[#9146FF]/30 border-[#A78BFA]/70 text-white'
                            : 'bg-white/[0.04] border-white/[0.06] text-zinc-300'
                        }`}
                      >
                        {getEnhancerIntensityLabel(lvl, lang)}
                      </button>
                    ))}
                    {(videoState.mode === 'hls' || videoState.mode === 'direct') && (
                      <button
                        type="button"
                        onClick={() => {
                          setEnhancerSplitView(!enhancerSplitView);
                          triggerHaptic('light');
                        }}
                        className={`min-h-[28px] px-2 rounded-lg text-[10px] font-bold border cursor-pointer whitespace-nowrap ${
                          enhancerSplitView
                            ? 'bg-[#9146FF] border-[#A78BFA] text-white'
                            : 'bg-white/[0.04] border-white/[0.06] text-zinc-200'
                        }`}
                      >
                        {pickLang(lang, { es: 'Comparar', ca: 'Comparar', en: 'Split' })}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {!videoState.isLive && (
              <div className="space-y-1 pt-0.5">
                <span className="text-[10px] font-semibold text-zinc-400">
                  {pickLang(lang, {
                    es: 'Velocidad',
                    ca: 'Velocitat',
                    en: 'Speed',
                  })}
                </span>
                <div className="grid grid-cols-5 gap-1">
                  {[0.75, 1, 1.25, 1.5, 2].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => onSelectSpeed(spd)}
                      className={`min-h-[28px] rounded-lg font-mono text-[10px] font-bold cursor-pointer ${
                        playbackSpeed === spd
                          ? 'bg-[#9146FF] text-white'
                          : 'bg-white/[0.06] hover:bg-white/15 text-zinc-300'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>
            )}

            {qualityLevels.length > 0 && (
              <div className="flex items-center justify-between pt-0.5">
                <span className="text-[10px] font-semibold text-zinc-400">
                  {t.qualityLabel}
                </span>
                <select
                  aria-label={t.qualityLabel}
                  value={selectedQuality}
                  onChange={(e) => onChangeQuality(Number(e.target.value))}
                  className="min-h-[30px] px-2.5 rounded-lg bg-black/60 border border-white/15 text-[11px] font-mono text-white outline-none cursor-pointer"
                >
                  <option value={-1}>
                    {autoActiveHeight ? `${t.qualityAuto} (${autoActiveHeight}p)` : `${t.qualityAuto} (HD)`}
                  </option>
                  {qualityLevels.map((q) => (
                    <option key={q.index} value={q.index}>
                      {q.height}p
                    </option>
                  ))}
                </select>
              </div>
            )}

            {videoRef && (
              <div className="pt-2 border-t border-white/10">
                <PlaybackDiagnostics
                  lang={lang}
                  videoRef={videoRef}
                  track={videoState.tracks[videoState.activeTrackIndex]}
                  className="max-w-none"
                />
              </div>
            )}
          </div>
        </div>
      </div>
  );

  if (inStageFullscreen) {
    return (
      <div
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className="absolute inset-0 z-[150] bg-black/50 flex items-end justify-end p-2.5 sm:p-4 pl-[max(0.65rem,env(safe-area-inset-left))] pr-[max(0.65rem,env(safe-area-inset-right))] pb-[max(0.65rem,env(safe-area-inset-bottom))] pointer-events-auto animate-fade-in"
      >
        {panelBody}
      </div>
    );
  }

  return (
    <div
      id="naim-player-pro-settings-panel"
      aria-hidden={!isOpen}
      data-settings-inline-open={inlineExpanded ? 'true' : 'false'}
      className={`grid transition-[grid-template-rows,opacity,margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        inlineExpanded
          ? 'grid-rows-[1fr] opacity-100 mt-2.5 mb-2'
          : 'grid-rows-[0fr] opacity-0 mt-0 mb-0 pointer-events-none'
      }`}
    >
      <div className="overflow-hidden min-h-0 px-2.5 sm:px-5">
        {panelBody}
      </div>
    </div>
  );
};
