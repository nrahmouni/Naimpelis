import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Cast,
  ChevronUp,
  Globe,
  Moon,
  PictureInPicture2,
  Play,
  Radio,
  Scissors,
  Share2,
  Sparkles,
  Sun,
  Trophy,
  Tv,
  Upload,
  Users,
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
import { resolveEnhancerCategory } from '../../utils/videoImageEnhancer';
import { FlagBadgeSvg, type FlagCode } from '../ui/LanguageBadge';
import {
  PLAYER_AUDIO_PRESETS,
  applyPlayerAudioPreset,
  getAudioPresetLabel,
  type PlayerAudioPresetId,
} from '../../utils/playerAudioPresets';
import { PlaybackDiagnostics } from './PlaybackDiagnostics';
import { ImageEnhancerPanel } from './ImageEnhancerPanel';

type SettingsTabId = 'source' | 'subs' | 'picture' | 'more';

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
  isCastingToTv?: boolean;
  hasConnectedSmartTv?: boolean;
  batterySaverTvMode?: boolean;
  onToggleBatterySaverTvMode?: () => void;
  onDirectCastToTv?: () => void;
  onOpenControlledExternalWindow?: () => void;
  onOpenInCloudBrowser?: (url: string) => void;
  isMobileExternal?: boolean;
  sessionMode?: 'solo' | 'party';
  onUpgradeSoloToParty?: () => void;
  voiceSlot?: React.ReactNode;
}

const tabBtnClass = (active: boolean) =>
  `min-h-11 px-3 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors tv-focus-ring ${
    active ? 'bg-white text-black' : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
  }`;

const choiceBtnClass = (active: boolean) =>
  `min-h-11 px-3 rounded-xl text-xs font-semibold cursor-pointer active:scale-95 transition-all border inline-flex items-center justify-center gap-1.5 tv-focus-ring ${
    active
      ? 'bg-[#9146FF] border-[#A78BFA] text-white'
      : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.08] text-zinc-200'
  }`;

const actionRowClass =
  'w-full min-h-11 px-3 rounded-xl hover:bg-white/[0.08] text-left text-sm font-medium text-white flex items-center gap-2.5 cursor-pointer transition-colors tv-focus-ring';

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
  isCastingToTv = false,
  hasConnectedSmartTv = false,
  batterySaverTvMode = false,
  onToggleBatterySaverTvMode,
  onDirectCastToTv,
  onOpenControlledExternalWindow,
  onOpenInCloudBrowser,
  isMobileExternal = false,
  sessionMode = 'party',
  onUpgradeSoloToParty,
  voiceSlot,
}) => {
  useFocusTrap(isOpen && inStageFullscreen, onClose, proMenuRef);
  const [activeAudioPreset, setActiveAudioPreset] = useState<PlayerAudioPresetId>('flat');
  const [activeTab, setActiveTab] = useState<SettingsTabId>('source');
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

  const audioDelaySec = useAppStore((s) => s.audioDelaySec);
  const setAudioDelaySec = useAppStore((s) => s.setAudioDelaySec);
  const vocalPreset = useAppStore((s) => s.vocalPreset);
  const setVocalPreset = useAppStore((s) => s.setVocalPreset);
  const liveDvrEnabled = useAppStore((s) => s.liveDvrEnabled);
  const setLiveDvrEnabled = useAppStore((s) => s.setLiveDvrEnabled);
  const ultraLowLatencyEnabled = useAppStore((s) => s.ultraLowLatencyEnabled);
  const setUltraLowLatencyEnabled = useAppStore((s) => s.setUltraLowLatencyEnabled);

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

  const openCineStudio = () => {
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
  }, [inStageFullscreen, inlineMounted, inlineExpanded, activeTab]);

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

  const canClipMp4 =
    (videoState.mode === 'hls' || videoState.mode === 'direct') &&
    Boolean(onOpenInstantClip);
  const canSummarizeMovie =
    !videoState.isLive &&
    !videoState.seriesMeta &&
    !hasMatchContext &&
    videoState.mode !== 'youtube' &&
    Boolean(videoState.title);
  const activeEmbedUrl =
    videoState.tracks[videoState.activeTrackIndex]?.sourceUrl || videoState.url;

  const tabs: { id: SettingsTabId; label: string }[] = [
    { id: 'source', label: pickLang(lang, { es: 'Fuente', ca: 'Font', en: 'Source' }) },
    { id: 'subs', label: pickLang(lang, { es: 'Subtítulos', ca: 'Subtítols', en: 'Subtitles' }) },
    { id: 'picture', label: pickLang(lang, { es: 'Imagen', ca: 'Imatge', en: 'Picture' }) },
    { id: 'more', label: pickLang(lang, { es: 'Más', ca: 'Més', en: 'More' }) },
  ];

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
        <h3 id="naim-player-pro-settings-title" className="sr-only">
          {pickLang(lang, { es: 'Ajustes', ca: 'Ajustos', en: 'Settings' })}
        </h3>

        <div className="px-3 pt-3 pb-2 flex items-center gap-2 shrink-0">
          <div
            role="tablist"
            aria-label={pickLang(lang, { es: 'Ajustes', ca: 'Ajustos', en: 'Settings' })}
            className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto custom-scrollbar"
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`naim-settings-tab-${tab.id}`}
                aria-selected={activeTab === tab.id}
                aria-controls={`naim-settings-panel-${tab.id}`}
                data-tv-focusable="true"
                onClick={() => {
                  triggerHaptic('light');
                  setActiveTab(tab.id);
                }}
                className={tabBtnClass(activeTab === tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            data-tv-focusable="true"
            data-tv-close="true"
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            className="min-h-11 min-w-11 rounded-full bg-white/[0.08] hover:bg-white/[0.14] flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer shrink-0 transition-colors tv-focus-ring"
            aria-label={inStageFullscreen ? t.closeModal : pickLang(lang, { es: 'Replegar ajustes', ca: 'Replegar ajustos', en: 'Collapse settings' })}
          >
            {inStageFullscreen ? <X className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>

        {(onToggleCinemaMode || canUseNativePiPOrCast) && (
          <div className="px-3 pb-2 flex items-center gap-2 shrink-0">
            {onToggleCinemaMode && (
              <button
                type="button"
                data-tv-focusable="true"
                onClick={() => {
                  triggerHaptic('light');
                  onToggleCinemaMode();
                }}
                className={`min-h-11 px-3.5 rounded-full flex items-center justify-center gap-1.5 text-xs font-semibold transition-all active:scale-95 cursor-pointer tv-focus-ring ${
                  isCinemaMode
                    ? 'bg-amber-400/20 ring-1 ring-amber-400/45 text-amber-200'
                    : 'bg-white/[0.06] hover:bg-white/[0.1] text-zinc-200'
                }`}
              >
                {isCinemaMode ? (
                  <Sun className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                )}
                <span>{pickLang(lang, { es: 'Cine', ca: 'Cinema', en: 'Cinema' })}</span>
              </button>
            )}
            {canUseNativePiPOrCast && (
              <button
                type="button"
                data-tv-focusable="true"
                onClick={(e) => {
                  onTogglePiP(e);
                  onClose();
                }}
                className={`min-h-11 px-3.5 rounded-full flex items-center justify-center gap-1.5 text-xs font-semibold transition-all active:scale-95 cursor-pointer tv-focus-ring ${
                  isInPiP
                    ? 'bg-[#1E1633] ring-1 ring-[#9146FF]/60 text-white'
                    : 'bg-white/[0.06] hover:bg-white/[0.1] text-zinc-200'
                }`}
              >
                <PictureInPicture2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>PiP</span>
              </button>
            )}
          </div>
        )}

        <div
          ref={inlineScrollRef}
          style={
            !inStageFullscreen && inlineMaxHeight !== null
              ? { maxHeight: `${inlineMaxHeight}px` }
              : undefined
          }
          className={`px-3.5 sm:px-4 pb-4 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar text-sm ${
            inStageFullscreen
              ? 'pb-[max(0.75rem,env(safe-area-inset-bottom))]'
              : 'max-h-[calc(100dvh-56.25vw-184px)] sm:max-h-[min(52dvh,460px)] pb-[max(1.5rem,env(safe-area-inset-bottom))]'
          }`}
        >
          {activeTab === 'source' && (
            <div
              role="tabpanel"
              id="naim-settings-panel-source"
              aria-labelledby="naim-settings-tab-source"
              className="space-y-4 pt-1"
            >
              {!videoState.isLive &&
                (videoState.tracks || []).some((tr) =>
                  ['ES', 'LAT', 'VOSE', 'EN'].includes(String(tr.lang || '').toUpperCase())
                ) && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-zinc-400">
                      {pickLang(lang, { es: 'Idioma', ca: 'Idioma', en: 'Language' })}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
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
                              data-tv-focusable="true"
                              onClick={() => {
                                onQuickLanguageSwitch(lBtn.code);
                                if (inStageFullscreen) onClose();
                              }}
                              className={choiceBtnClass(isCurrent)}
                            >
                              <FlagBadgeSvg code={lBtn.flagCode} className="w-4 h-2.5 shrink-0" />
                              <span>{lBtn.label}</span>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}

              {hlsAudioTracks.length > 0 && (
                <div className="space-y-2">
                  <label htmlFor="naim-hls-audio-select" className="block text-xs font-semibold text-zinc-400">
                    {t.audioTrackEmbedded}
                  </label>
                  <select
                    id="naim-hls-audio-select"
                    data-tv-focusable="true"
                    aria-label={t.audioTrackEmbedded}
                    value={selectedHlsAudioTrack}
                    onChange={(e) => onSelectHlsAudioTrack(Number(e.target.value))}
                    className="w-full min-h-11 px-3 rounded-xl bg-white/[0.06] border border-white/12 text-sm font-semibold text-white outline-none cursor-pointer tv-focus-ring"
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
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-zinc-400">
                    {pickLang(lang, { es: 'Servidor', ca: 'Servidor', en: 'Server' })}
                  </label>
                  <select
                    data-tv-focusable="true"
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
                    className="w-full min-h-11 px-3 rounded-xl bg-white/[0.06] border border-white/12 text-sm font-semibold text-white outline-none cursor-pointer tv-focus-ring"
                  >
                    {videoState.tracks.map((track, idx) => (
                      <option key={`${track.id || 'srv'}-${idx}`} value={idx} className="bg-[#18181B]">
                        {track.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {qualityLevels.length > 0 && (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-zinc-400">{t.qualityLabel}</label>
                  <select
                    data-tv-focusable="true"
                    aria-label={t.qualityLabel}
                    value={selectedQuality}
                    onChange={(e) => onChangeQuality(Number(e.target.value))}
                    className="w-full min-h-11 px-3 rounded-xl bg-white/[0.06] border border-white/12 text-sm font-semibold text-white outline-none cursor-pointer tv-focus-ring"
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

              <div className="space-y-2 pt-3 border-t border-white/[0.08]">
                <div className="flex items-center justify-between text-xs font-semibold text-white">
                  <span className="flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{pickLang(lang, { es: 'Diálogos', ca: 'Diàlegs', en: 'Dialogue' })}</span>
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                        data-tv-focusable="true"
                        onClick={() => {
                          setVocalPreset(preset.id);
                          if (preset.id === 'vocal' && !vocalBoostEnabled) {
                            onToggleVocalBoost();
                          } else if (preset.id === 'off' && vocalBoostEnabled) {
                            onToggleVocalBoost();
                          }
                          triggerHaptic('light');
                        }}
                        className={choiceBtnClass(isActive)}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-zinc-400">
                  {pickLang(lang, {
                    es: 'Ecualizador',
                    ca: 'Equalitzador',
                    en: 'Equalizer',
                  })}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {PLAYER_AUDIO_PRESETS.map((preset) => {
                    const selected = activeAudioPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-tv-focusable="true"
                        onClick={() => handleSelectAudioPreset(preset.id)}
                        className={choiceBtnClass(selected)}
                      >
                        {getAudioPresetLabel(preset.id, lang)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'subs' && (
            <div
              role="tabpanel"
              id="naim-settings-panel-subs"
              aria-labelledby="naim-settings-tab-subs"
              className="space-y-4 pt-1"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-zinc-400">
                  {pickLang(lang, { es: 'Pista', ca: 'Pista', en: 'Track' })}
                </p>
                <div className="flex items-center gap-2">
                  {activeSubId !== 'off' && (
                    <button
                      type="button"
                      data-tv-focusable="true"
                      disabled={isTranslatingSub}
                      onClick={handleTranslateSubtitles}
                      className="min-h-11 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 tv-focus-ring"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{isTranslatingSub ? pickLang(lang, { es: 'Traduciendo...', ca: 'Traduint...', en: 'Translating...' }) : pickLang(lang, { es: 'Traducir', ca: 'Traduir', en: 'Translate' })}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-tv-focusable="true"
                    onClick={() => subtitleFileInputRef.current?.click()}
                    className="min-h-11 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-xs font-semibold text-sky-300 flex items-center gap-1.5 cursor-pointer tv-focus-ring"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>.SRT / .VTT</span>
                  </button>
                </div>
              </div>

              <select
                data-tv-focusable="true"
                aria-label={pickLang(lang, { es: 'Pista de subtítulos', ca: 'Pista de subtítols', en: 'Subtitle track' })}
                value={activeSubId}
                onChange={(e) => onSelectSubtitleTrack(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl bg-white/[0.06] border border-white/12 text-sm font-semibold text-white outline-none cursor-pointer tv-focus-ring"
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
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-tv-focusable="true"
                        onClick={() => setSubtitleOffsetSec((s) => Number((s - 0.5).toFixed(1)))}
                        className="min-h-11 px-3 rounded-xl bg-white/10 hover:bg-white/20 font-mono text-xs text-white cursor-pointer tv-focus-ring"
                      >
                        -0.5s
                      </button>
                      <span className="font-mono text-xs text-sky-300 min-w-[48px] text-center">
                        {subtitleOffsetSec >= 0 ? `+${subtitleOffsetSec}s` : `${subtitleOffsetSec}s`}
                      </span>
                      <button
                        type="button"
                        data-tv-focusable="true"
                        onClick={() => setSubtitleOffsetSec((s) => Number((s + 0.5).toFixed(1)))}
                        className="min-h-11 px-3 rounded-xl bg-white/10 hover:bg-white/20 font-mono text-xs text-white cursor-pointer tv-focus-ring"
                      >
                        +0.5s
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(['sm', 'md', 'lg'] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          data-tv-focusable="true"
                          onClick={() => setSubtitleSize(sz)}
                          className={`min-h-11 min-w-11 rounded-xl text-xs font-bold uppercase cursor-pointer tv-focus-ring ${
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

                  {setSubtitleTimingRate && !videoState.isLive && (
                    <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                      <label className="text-xs text-zinc-300 flex items-center justify-between gap-2">
                        {pickLang(lang,{es:'Desfase progresivo',ca:'Desfasament progressiu',en:'Progressive subtitle drift'})}
                        <span className="tabular-nums">{(subtitleTimingRate*100).toFixed(2)}%</span>
                      </label>
                      <input
                        data-tv-focusable="true"
                        aria-label={pickLang(lang,{es:'Corrección de velocidad de subtítulos',ca:'Correcció de velocitat dels subtítols',en:'Subtitle timing rate'})}
                        type="range"
                        min={0.9}
                        max={1.1}
                        step={0.0005}
                        value={subtitleTimingRate}
                        onChange={e=>setSubtitleTimingRate(Number(e.target.value))}
                        className="w-full h-8 accent-violet-400 tv-focus-ring"
                      />
                      <button
                        type="button"
                        data-tv-focusable="true"
                        className="min-h-11 w-full rounded-xl bg-white/10 text-xs font-semibold tv-focus-ring"
                        onClick={()=>{setSubtitleTimingRate(1);setSubtitleOffsetSec(0);}}
                      >
                        {pickLang(lang,{es:'Restablecer sincronización',ca:'Restablir sincronització',en:'Reset sync'})}
                      </button>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-300">
                    <span>{pickLang(lang, { es: 'Color / Fondo', ca: 'Color / Fons', en: 'Color / Box' })}</span>
                    <div className="flex items-center gap-2">
                      {(['#FFFFFF', '#FDE047', '#38BDF8'] as const).map((clr) => (
                        <button
                          key={clr}
                          type="button"
                          data-tv-focusable="true"
                          onClick={() => setSubtitleStyle({ fontColor: clr })}
                          className={`w-8 h-8 rounded-full border-2 cursor-pointer tv-focus-ring ${
                            subtitleStyle.fontColor === clr ? 'border-white scale-110' : 'border-white/30'
                          }`}
                          style={{ backgroundColor: clr }}
                          aria-label={`${pickLang(lang, { es: 'Color subtítulos', ca: 'Color subtítols', en: 'Subtitle color' })} ${clr}`}
                        />
                      ))}
                      <button
                        type="button"
                        data-tv-focusable="true"
                        onClick={() =>
                          setSubtitleStyle({
                            bgOpacity: subtitleStyle.bgOpacity > 0.15 ? 0 : 0.35,
                          })
                        }
                        className="min-h-11 px-3 rounded-xl bg-white/10 text-xs font-semibold text-white cursor-pointer tv-focus-ring"
                      >
                        {pickLang(lang, { es: 'Caja', ca: 'Caixa', en: 'Box' })}: {subtitleStyle.bgOpacity > 0.15 ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-tv-focusable="true"
                    onClick={() =>
                      setSubtitleStyle({
                        textOpacity: (subtitleStyle.textOpacity ?? 0.82) < 0.95 ? 1 : 0.82,
                      })
                    }
                    className="min-h-11 px-3 rounded-xl bg-white/10 text-xs font-semibold text-white cursor-pointer tv-focus-ring"
                  >
                    {(subtitleStyle.textOpacity ?? 0.82) < 0.95 ? '82%' : '100%'}
                  </button>
                </div>
              )}

              {!videoState.isLive && (
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/[0.08] text-xs">
                  <span className="text-zinc-300 font-medium">
                    {pickLang(lang, { es: 'Sync sala', ca: 'Sync sala', en: 'Room sync' })}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-tv-focusable="true"
                      onClick={() => setSyncOffsetMs(syncOffsetMs - 50)}
                      className="min-h-11 px-3 rounded-xl bg-white/10 hover:bg-white/20 font-mono text-white cursor-pointer tv-focus-ring"
                    >
                      -50ms
                    </button>
                    <span className="font-mono text-zinc-200 min-w-[56px] text-center">
                      {syncOffsetMs >= 0 ? `+${syncOffsetMs}ms` : `${syncOffsetMs}ms`}
                    </span>
                    <button
                      type="button"
                      data-tv-focusable="true"
                      onClick={() => setSyncOffsetMs(syncOffsetMs + 50)}
                      className="min-h-11 px-3 rounded-xl bg-white/10 hover:bg-white/20 font-mono text-white cursor-pointer tv-focus-ring"
                    >
                      +50ms
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'picture' && (
            <div
              role="tabpanel"
              id="naim-settings-panel-picture"
              aria-labelledby="naim-settings-tab-picture"
              className="space-y-4 pt-1"
            >
              <ImageEnhancerPanel
                lang={lang}
                category={enhancerCategory}
                isNativeStream={videoState.mode === 'hls' || videoState.mode === 'direct'}
              />
              <button
                type="button"
                data-tv-focusable="true"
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
                className={`w-full min-h-11 px-3 rounded-xl border text-sm font-semibold flex items-center justify-between cursor-pointer tv-focus-ring ${
                  ambilightEnabled
                    ? 'bg-[#9146FF]/20 border-[#A78BFA]/50 text-white'
                    : 'bg-white/[0.05] border-white/[0.08] text-zinc-300'
                }`}
              >
                <span>Ambilight</span>
                <span className="font-mono text-xs">{ambilightEnabled ? 'ON' : 'OFF'}</span>
              </button>
            </div>
          )}

          {activeTab === 'more' && (
            <div
              role="tabpanel"
              id="naim-settings-panel-more"
              aria-labelledby="naim-settings-tab-more"
              className="space-y-1 pt-1"
            >
              {onDirectCastToTv && (
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => {
                    onClose();
                    onDirectCastToTv();
                  }}
                  className={actionRowClass}
                >
                  <Cast size={18} aria-hidden="true" className={isCastingToTv || hasConnectedSmartTv ? "text-emerald-300" : ""}/>
                  <span>
                    {isCastingToTv
                      ? pickLang(lang, { es: 'Transmitiendo a TV', ca: 'Transmetent a TV', en: 'Casting to TV' })
                      : pickLang(lang,{es:'Enviar a TV',ca:'Enviar a TV',en:'Cast to TV'})}
                  </span>
                </button>
              )}

              {canSummarizeMovie && (
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => {
                    triggerHaptic('medium');
                    openCineStudio();
                  }}
                  className={actionRowClass}
                >
                  <Sparkles className="w-4 h-4 text-[#C4B5FD] shrink-0" />
                  <span>CineStudio Pro</span>
                </button>
              )}

              {hasConnectedSmartTv && onToggleBatterySaverTvMode && (
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => {
                    triggerHaptic('light');
                    onToggleBatterySaverTvMode();
                  }}
                  className={actionRowClass}
                >
                  <Tv className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>
                    {batterySaverTvMode
                      ? pickLang(lang, { es: 'Solo Mando ✓', ca: 'Només Comandament ✓', en: 'Remote Only ✓' })
                      : pickLang(lang, { es: 'Solo Mando TV', ca: 'Només Comandament TV', en: 'TV Remote Only' })}
                  </span>
                </button>
              )}

              {videoState.mode === 'embed' && onOpenControlledExternalWindow && (
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => {
                    triggerHaptic('medium');
                    onClose();
                    onOpenControlledExternalWindow();
                  }}
                  className={actionRowClass}
                >
                  <Play size={18} aria-hidden="true"/>
                  <span>
                    {isMobileExternal
                      ? pickLang(lang, { es: 'Abrir en pestaña', ca: 'Obrir en pestanya', en: 'Open in tab' })
                      : pickLang(lang, { es: 'Abrir en ventana', ca: 'Obrir en finestra', en: 'Open in window' })}
                  </span>
                </button>
              )}

              {videoState.mode === 'embed' && onOpenInCloudBrowser && (
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => {
                    triggerHaptic('medium');
                    onClose();
                    onOpenInCloudBrowser(activeEmbedUrl);
                  }}
                  className={`${actionRowClass} text-emerald-300`}
                >
                  <Globe className="w-4 h-4 shrink-0" />
                  <span>{pickLang(lang,{es:'Abrir navegador remoto',ca:'Obrir navegador remot',en:'Open remote browser'})}</span>
                </button>
              )}

              {sessionMode === 'solo' && onUpgradeSoloToParty && (
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => {
                    triggerHaptic('medium');
                    onClose();
                    onUpgradeSoloToParty();
                  }}
                  className={actionRowClass}
                >
                  <Users className="w-4 h-4 shrink-0" />
                  <span>
                    {pickLang(lang, {
                      es: 'Ver con amigos',
                      ca: 'Veure amb amics',
                      en: 'Watch party',
                    })}
                  </span>
                </button>
              )}

              {hasMatchContext && (
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => {
                    triggerHaptic('medium');
                    onClose();
                    useAppStore.getState().setActiveWorld('drive');
                  }}
                  className={`${actionRowClass} text-emerald-300`}
                >
                  <Trophy className="w-4 h-4 shrink-0" />
                  <span>
                    {pickLang(lang, {
                      es: 'Mi Drive · Goles y Resúmenes',
                      ca: 'El meu Drive · Gols i Resums',
                      en: 'My Drive · Goals & Recaps',
                    })}
                  </span>
                </button>
              )}

              {canClipMp4 && onOpenInstantClip && (
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => {
                    triggerHaptic('medium');
                    onClose();
                    onOpenInstantClip();
                  }}
                  className={actionRowClass}
                >
                  <Scissors className="w-4 h-4 text-[#C4B5FD] shrink-0" />
                  <span>{pickLang(lang, { es: 'Clip MP4', ca: 'Clip MP4', en: 'Clip MP4' })}</span>
                </button>
              )}

              <button
                type="button"
                data-tv-focusable="true"
                onClick={() => {
                  if (onShareCurrentMedia && !hasMatchContext && !videoState.isLive) {
                    triggerHaptic('light');
                    onClose();
                    onShareCurrentMedia();
                    return;
                  }
                  void handleShareTimestamp();
                }}
                className={actionRowClass}
              >
                <Share2 className="w-4 h-4 text-[#A78BFA] shrink-0" />
                <span>
                  {pickLang(lang, { es: 'Compartir enlace', ca: 'Compartir enllaç', en: 'Share link' })}
                </span>
              </button>

              {voiceSlot && <div className="px-1 py-2 flex items-center">{voiceSlot}</div>}

              <div className="space-y-2 pt-3 mt-2 border-t border-white/[0.08]">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300 font-medium flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5 text-amber-400" />
                    <span>{pickLang(lang, { es: 'Retardo radio / TV sync', ca: 'Retard ràdio / TV sync', en: 'Radio delay sync' })}</span>
                  </span>
                  <span className="font-mono text-amber-300 font-bold">{audioDelaySec.toFixed(1)}s</span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button type="button" data-tv-focusable="true" onClick={() => { setAudioDelaySec(Math.max(0, Number((audioDelaySec - 0.5).toFixed(1)))); triggerHaptic('light'); }} className="min-h-11 px-3 rounded-xl bg-white/10 hover:bg-white/20 font-mono text-xs text-white cursor-pointer tv-focus-ring">-0.5s</button>
                  <button type="button" data-tv-focusable="true" onClick={() => { setAudioDelaySec(Math.max(0, Number((audioDelaySec - 2.0).toFixed(1)))); triggerHaptic('light'); }} className="min-h-11 px-3 rounded-xl bg-white/10 hover:bg-white/20 font-mono text-xs text-white cursor-pointer tv-focus-ring">-2s</button>
                  <div className="flex-1 min-w-[72px] text-center font-mono text-xs text-zinc-300">
                    {audioDelaySec > 0 ? `+${audioDelaySec.toFixed(1)}s` : pickLang(lang, { es: 'Sin delay', ca: 'Sense retard', en: 'No delay' })}
                  </div>
                  <button type="button" data-tv-focusable="true" onClick={() => { setAudioDelaySec(Math.min(45, Number((audioDelaySec + 0.5).toFixed(1)))); triggerHaptic('light'); }} className="min-h-11 px-3 rounded-xl bg-white/10 hover:bg-white/20 font-mono text-xs text-white cursor-pointer tv-focus-ring">+0.5s</button>
                  <button type="button" data-tv-focusable="true" onClick={() => { setAudioDelaySec(Math.min(45, Number((audioDelaySec + 2.0).toFixed(1)))); triggerHaptic('light'); }} className="min-h-11 px-3 rounded-xl bg-white/10 hover:bg-white/20 font-mono text-xs text-white cursor-pointer tv-focus-ring">+2s</button>
                  {audioDelaySec > 0 && (
                    <button type="button" data-tv-focusable="true" onClick={() => { setAudioDelaySec(0); triggerHaptic('medium'); }} className="min-h-11 px-3 rounded-xl bg-amber-500/20 text-amber-300 font-mono text-xs cursor-pointer tv-focus-ring">0</button>
                  )}
                </div>
              </div>

              {videoState.isLive && (
                <div className="space-y-3 pt-3 border-t border-white/[0.08] text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <span className="text-zinc-200 font-semibold block">Live DVR (10 min)</span>
                      <span className="text-zinc-400 text-xs block">
                        {pickLang(lang, {
                          es: 'Pausa, rebobina y usa -10s/+10s en directo',
                          ca: 'Pausa, rebobina i usa -10s/+10s en directe',
                          en: 'Pause, rewind, and skip -10s/+10s live',
                        })}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-tv-focusable="true"
                      onClick={() => {
                        const next = !liveDvrEnabled;
                        setLiveDvrEnabled(next);
                        if (next && ultraLowLatencyEnabled) setUltraLowLatencyEnabled(false);
                        triggerHaptic('medium');
                      }}
                      className={`min-h-11 px-3 rounded-xl font-mono text-xs font-bold border cursor-pointer tv-focus-ring ${
                        liveDvrEnabled
                          ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                          : 'bg-white/10 border-white/10 text-zinc-300'
                      }`}
                    >
                      {liveDvrEnabled ? 'DVR ON' : 'DVR OFF'}
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <span className="text-zinc-200 font-semibold block">
                        {pickLang(lang, { es: 'Baja Latencia (Live)', ca: 'Baixa Latència (Live)', en: 'Low Latency (Live)' })}
                      </span>
                      <span className="text-zinc-400 text-xs block">
                        {pickLang(lang, {
                          es: 'Reduce retraso frente a TV real',
                          ca: 'Redueix el retard respecte a la TV real',
                          en: 'Reduces delay compared to live broadcast',
                        })}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {onJumpToLive && (
                        <button
                          type="button"
                          data-tv-focusable="true"
                          onClick={() => { onJumpToLive(); onClose(); }}
                          className="min-h-11 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white cursor-pointer tv-focus-ring"
                        >
                          {pickLang(lang, { es: 'Directo', ca: 'Directe', en: 'Live' })}
                        </button>
                      )}
                      <button
                        type="button"
                        data-tv-focusable="true"
                        onClick={() => {
                          const next = !ultraLowLatencyEnabled;
                          setUltraLowLatencyEnabled(next);
                          if (next && liveDvrEnabled) setLiveDvrEnabled(false);
                          triggerHaptic('medium');
                        }}
                        className={`min-h-11 px-3 rounded-xl font-mono text-xs font-bold border cursor-pointer tv-focus-ring ${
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

              {!videoState.isLive && (
                <div className="space-y-2 pt-3 border-t border-white/[0.08]">
                  <span className="text-xs font-semibold text-zinc-400">
                    {pickLang(lang, { es: 'Velocidad', ca: 'Velocitat', en: 'Speed' })}
                  </span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[0.75, 1, 1.25, 1.5, 2].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        data-tv-focusable="true"
                        onClick={() => onSelectSpeed(spd)}
                        className={`min-h-11 rounded-xl font-mono text-xs font-bold cursor-pointer tv-focus-ring ${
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

              <div className="pt-3 border-t border-white/[0.08]">
                <button
                  type="button"
                  data-tv-focusable="true"
                  disabled={diagLoading}
                  onClick={handleRunDiagnostic}
                  className="w-full min-h-11 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-xs font-semibold text-sky-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 tv-focus-ring"
                >
                  <Activity className="w-3.5 h-3.5 text-sky-400" />
                  <span>
                    {diagLoading
                      ? pickLang(lang, { es: 'Chequeando...', ca: 'Comprovant...', en: 'Checking...' })
                      : pickLang(lang, { es: 'Test señal', ca: 'Test senyal', en: 'Signal test' })}
                  </span>
                </button>
              </div>

              {diagResult && (
                <div className={`mt-2 p-3 rounded-xl border text-xs leading-tight space-y-1 ${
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
                      <span className="font-mono text-xs">{diagResult.latencyMs}ms</span>
                    )}
                  </div>
                  {diagResult.recommendation && (
                    <p className="text-zinc-300 text-xs">{diagResult.recommendation}</p>
                  )}
                </div>
              )}

              {videoRef && (
                <div className="pt-3 mt-2 border-t border-white/10">
                  <PlaybackDiagnostics
                    lang={lang}
                    videoRef={videoRef}
                    track={videoState.tracks[videoState.activeTrackIndex]}
                    className="max-w-none"
                  />
                </div>
              )}
            </div>
          )}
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
