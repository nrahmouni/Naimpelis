import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { motion } from 'motion/react';
import {
  Check,
  ChevronDown,
  Clapperboard,
  Code2,
  Download,
  Settings,
  Shuffle,
} from 'lucide-react';
import { isCreatorStudioOwner } from '../shared/adminAccess';
import { AppLanguage } from '../types';
import { pickLang, formatRoomTitle } from '../utils/i18n';
import {
  generateRandomGuestName,
  RecentRoomEntry,
  StoredProfile,
} from '../utils/storage';
import { triggerHaptic } from '../utils/haptics';
import {
  extractRoomCodeFromInput,
  generateShortRoomCode,
} from '../utils/shortLink';
import { usePWAInstall } from '../utils/usePWAInstall';
import { NaimBrandLogo } from './NaimBrandLogo';
import { FlagBadgeSvg, type FlagCode } from './ui/LanguageBadge';
import { EffectiveViewMode, getMonogramInitials } from './MobileViewportGuard';
import { SettingsBottomSheet } from './SettingsBottomSheet';
import { PWAInstallOptionsSheet } from './PWAInstallPrompt';
import {
  CinemaProjectorCanvas,
  type CinemaProjectorCanvasHandle,
} from './lobby/CinemaProjectorCanvas';
import { MagneticTiltCard } from './ui/MagneticTiltCard';
import { useAppStore } from '../store/useAppStore';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { useBackInterceptor } from '../lib/backInterceptor';

const SpotifyYtmImportModal = lazyWithRetry(() =>
  import('./music/SpotifyYtmImportModal').then((m) => ({ default: m.SpotifyYtmImportModal }))
);

interface LobbyScreenProps {
  initialProfile: StoredProfile;
  recentRooms?: RecentRoomEntry[];
  lang: AppLanguage;
  effectiveView: EffectiveViewMode;
  isFramedMobileOnPc: boolean;
  onToggleViewMode: () => void;
  authUser: User | null;
  authLoading: boolean;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onChangeLang: (lang: AppLanguage) => void;
  onReplayIntro: () => void;
  onEnterSolo: (profile: StoredProfile) => void;
  onEnterRoom: (roomId: string, profile: StoredProfile, roomName?: string) => void;
  onOpenTvPairLobby?: () => void;
  onOpenAdsPage?: () => void;
  onOpenLinkDevice?: () => void;
  onOpenCreatorStudio?: () => void;
  onOpenReactLab?: () => void;
}

const LANG_OPTIONS: Array<{
  code: AppLanguage;
  flag: FlagCode;
  short: string;
  label: string;
}> = [
  { code: 'es', flag: 'es', short: 'ES', label: 'Español' },
  { code: 'ca', flag: 'ca', short: 'CA', label: 'Català' },
  { code: 'en', flag: 'en', short: 'EN', label: 'English' },
  { code: 'rif', flag: 'rif', short: 'RIF', label: 'Tarifit' },
  { code: 'zh', flag: 'zh', short: 'ZH', label: '中文' },
];

const TV_FOCUS_CLASS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black focus-visible:shadow-[0_0_24px_rgba(124,58,237,0.85)]';

const AVATAR_GRADIENTS = [
  'from-[var(--brand-primary)] to-[#4F46E5]',
  'from-[#8B5CF6] to-[#EC4899]',
  'from-[#6366F1] to-[#06B6D4]',
  'from-[var(--brand-primary)] to-[#10B981]',
  'from-[#9333EA] to-[#2563EB]',
  'from-[#A855F7] to-[#E11D48]',
];

function getDynamicAvatarGradient(seedName: string): string {
  const s = (seedName || 'TV').trim();
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = (hash * 31 + s.charCodeAt(i)) | 0;
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  initialProfile,
  lang,
  effectiveView,
  isFramedMobileOnPc,
  onToggleViewMode,
  authUser,
  authLoading,
  onSignIn,
  onSignOut,
  onChangeLang,
  onReplayIntro,
  onEnterSolo,
  onEnterRoom,
  onOpenTvPairLobby,
  onOpenLinkDevice,
  onOpenCreatorStudio,
  onOpenReactLab,
}) => {
  const [name, setName] = useState(
    authUser?.displayName?.trim() ||
      (initialProfile.isCustomized ? initialProfile.name : '')
  );
  const [roomCode, setRoomCode] = useState('');
  const [accessTab, setAccessTab] = useState<'enter' | 'join'>('enter');
  const [shuffleSpins, setShuffleSpins] = useState(0);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [showSettingsSheet, setShowSettingsSheet] = useState(false);
  const [showInstallSheet, setShowInstallSheet] = useState(false);
  const [isEnteringStage, setIsEnteringStage] = useState(false);

  const authNotice = useAppStore((s) => s.authNotice);
  const { isIOS, isAndroid } = usePWAInstall();
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const joinInputRef = useRef<HTMLInputElement | null>(null);
  const projectorRef = useRef<CinemaProjectorCanvasHandle | null>(null);

  useEffect(() => {
    setName(
      authUser?.displayName?.trim() ||
        (initialProfile.isCustomized ? initialProfile.name : '')
    );
  }, [authUser?.displayName, initialProfile.id, initialProfile.isCustomized, initialProfile.name]);

  useEffect(() => {
    if (!langMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLangMenuOpen(false);
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [langMenuOpen]);

  useEffect(() => {
    if (accessTab !== 'join') return;
    const timer = window.setTimeout(() => {
      joinInputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [accessTab]);

  useBackInterceptor(langMenuOpen, 'lobby-lang-menu', () => setLangMenuOpen(false), {
    priority: 20,
  });

  useBackInterceptor(accessTab === 'join', 'lobby-join-tab', () => setAccessTab('enter'), {
    priority: 8,
  });

  const buildProfile = (): StoredProfile => {
    const trimmed = name.trim();
    if (!trimmed) {
      const randomCatalanName = generateRandomGuestName(initialProfile.name);
      return {
        id: initialProfile.id,
        name: randomCatalanName.slice(0, 24),
        avatar: initialProfile.avatar || '🎬',
        color: initialProfile.color || '#7C3AED',
        isCustomized: false,
      };
    }
    return {
      id: initialProfile.id,
      name: trimmed.slice(0, 24),
      avatar: initialProfile.avatar || '🎬',
      color: initialProfile.color || '#7C3AED',
      isCustomized: true,
    };
  };

  const enterGuardTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (enterGuardTimerRef.current !== null) {
        window.clearTimeout(enterGuardTimerRef.current);
      }
    };
  }, []);

  const runCameraTransitionThen = (commit: () => void) => {
    if (isEnteringStage) return;
    setIsEnteringStage(true);
    if (enterGuardTimerRef.current !== null) {
      window.clearTimeout(enterGuardTimerRef.current);
    }
    enterGuardTimerRef.current = window.setTimeout(() => {
      enterGuardTimerRef.current = null;
      setIsEnteringStage(false);
    }, 900);
    if (projectorRef.current) {
      projectorRef.current.playEnterTransition(commit);
    } else {
      commit();
    }
  };

  const handleCreateRoom = () => {
    const profile = buildProfile();
    triggerHaptic('success');
    const code = generateShortRoomCode(4);
    const defaultRoomTitle = formatRoomTitle(lang, profile.name);
    runCameraTransitionThen(() => onEnterRoom(code, profile, defaultRoomTitle));
  };

  const handleEnterSoloApp = () => {
    const profile = buildProfile();
    triggerHaptic('medium');
    runCameraTransitionThen(() => onEnterSolo(profile));
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = extractRoomCodeFromInput(roomCode);
    if (!cleanCode) return;
    const profile = buildProfile();
    triggerHaptic('success');
    setRoomCode('');
    runCameraTransitionThen(() => onEnterRoom(cleanCode, profile));
  };

  const handleRandomName = () => {
    triggerHaptic('light');
    setShuffleSpins((n) => n + 1);
    setName(generateRandomGuestName(name));
  };

  const currentLangMeta =
    LANG_OPTIONS.find((item) => item.code === lang) || LANG_OPTIONS[0];
  const dynamicInitials = getMonogramInitials(name || initialProfile.name || 'TV');
  const dynamicAvatarGradient = getDynamicAvatarGradient(name || initialProfile.name || 'TV');

  return (
    <div className="h-dvh w-full bg-[#000000] text-white overflow-hidden relative flex flex-col select-none">
      {/* Three.js Volumetric Cinema Projector Beam, Bokeh Dust & Postprocessing */}
      <CinemaProjectorCanvas ref={projectorRef} />

      <div
        className={`relative z-10 h-full w-full flex flex-col pt-safe pb-safe transition-all duration-400 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isEnteringStage ? 'opacity-0 scale-[1.03] pointer-events-none' : 'opacity-100 scale-100'
        } ${
          isFramedMobileOnPc
            ? 'max-w-[27rem] mx-auto'
            : ''
        }`}
      >
        {/* 1. Borderless OLED Header: Logo left, compact spatial controls right */}
        <motion.header
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 shrink-0"
        >
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => {
              triggerHaptic('light');
              onReplayIntro();
            }}
            className={`flex items-center min-h-[44px] py-1 px-1.5 -ml-1.5 rounded-xl cursor-pointer text-left group whitespace-nowrap shrink-0 active:scale-95 transition-transform ${TV_FOCUS_CLASS}`}
            aria-label="Riffan TV"
          >
            <NaimBrandLogo variant="full" size={30} animated />
          </button>

          <div className="flex items-center gap-2 shrink-0">
            {/* Control 1: Install PWA */}
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => {
                triggerHaptic('light');
                setShowInstallSheet(true);
              }}
              aria-label={pickLang(lang, {
                es: 'Instalar aplicación',
                ca: 'Instal·lar aplicació',
                en: 'Install app',
                zh: '安装应用',
                rif: 'Sbedd app',
              })}
              title={pickLang(lang, {
                es: 'Instalar PWA / Smart TV',
                ca: 'Instal·lar PWA / Smart TV',
                en: 'Install PWA / Smart TV',
                zh: '安装 PWA / 智能电视',
                rif: 'Sbedd PWA / Smart TV',
              })}
              className={`min-h-[44px] min-w-[44px] rounded-xl bg-[var(--bg-surface)]/85 hover:bg-[var(--bg-elevated)] border border-white/[0.1] flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer active:scale-95 transition-all ${TV_FOCUS_CLASS}`}
            >
              <Download className="w-4 h-4 shrink-0" />
            </button>

            {/* Control 2: Compact Language Dropdown */}
            <div ref={langMenuRef} className="relative">
              <button
                type="button"
                data-tv-focusable="true"
                onClick={() => {
                  triggerHaptic('light');
                  setLangMenuOpen((v) => !v);
                }}
                aria-haspopup="listbox"
                aria-expanded={langMenuOpen}
                aria-label={pickLang(lang, {
                  es: 'Cambiar idioma',
                  ca: 'Canviar idioma',
                  en: 'Change language',
                  zh: '切换语言',
                  rif: 'Beddel tutlayt',
                })}
                className={`min-h-[44px] px-2.5 sm:px-3 rounded-xl bg-[var(--bg-surface)]/85 hover:bg-[var(--bg-elevated)] border border-white/[0.1] flex items-center gap-1.5 text-xs font-mono font-bold text-white whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all ${TV_FOCUS_CLASS}`}
              >
                <FlagBadgeSvg code={currentLangMeta.flag} className="w-4 h-3 shrink-0" />
                <span>{currentLangMeta.short}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-150 ${
                    langMenuOpen ? 'rotate-180 text-white' : ''
                  }`}
                />
              </button>

              {langMenuOpen && (
                <div
                  role="listbox"
                  aria-label={pickLang(lang, {
                    es: 'Idiomas',
                    ca: 'Idiomes',
                    en: 'Languages',
                    zh: '语言',
                    rif: 'Tutlayin',
                  })}
                  className="absolute right-0 top-full mt-2 w-44 p-1.5 rounded-xl bg-[var(--bg-surface)]/98 border border-white/[0.12] shadow-[0_24px_60px_rgba(0,0,0,0.92)] z-50 space-y-0.5"
                >
                  {LANG_OPTIONS.map((opt) => {
                    const active = opt.code === lang;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        role="option"
                        aria-selected={active}
                        data-tv-focusable="true"
                        onClick={() => {
                          triggerHaptic('light');
                          onChangeLang(opt.code);
                          setLangMenuOpen(false);
                        }}
                        className={`w-full min-h-[40px] px-2.5 rounded-lg flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer active:scale-95 transition-all ${TV_FOCUS_CLASS} ${
                          active
                            ? 'rtv-cta-primary'
                            : 'text-zinc-300 hover:bg-white/[0.08] hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <FlagBadgeSvg code={opt.flag} className="w-4 h-3 shrink-0" />
                          <span>{opt.label}</span>
                        </span>
                        <span className="text-[10px] font-mono opacity-75 shrink-0">
                          {opt.short}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Control 3: Settings */}
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => {
                triggerHaptic('light');
                setShowSettingsSheet(true);
              }}
              aria-label={pickLang(lang, {
                es: 'Ajustes',
                ca: 'Ajustos',
                en: 'Settings',
                zh: '设置',
                rif: 'Iseɣzanen',
              })}
              className={`min-h-[44px] min-w-[44px] rounded-xl bg-[var(--bg-surface)]/85 hover:bg-[var(--bg-elevated)] border border-white/[0.1] flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer active:scale-95 transition-all ${TV_FOCUS_CLASS}`}
            >
              <Settings className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </motion.header>

        {/* Centered / Split-Screen Architectural Stage */}
        <main className="flex-1 min-h-0 w-full max-w-6xl mx-auto px-4 sm:px-6 flex flex-col justify-center">
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Left / Center Editorial Typography & Access Surface */}
            <div className="lg:col-span-6 w-full max-w-[430px] mx-auto lg:mx-0 flex flex-col gap-5">
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.32, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
                className="text-center lg:text-left space-y-2.5"
              >
                <p className="rtv-kicker text-zinc-400">
                  RIFFAN TV · STREAMING ARCHITECTURE
                </p>
                <h1 className="font-display font-bold text-[2.4rem] sm:text-[3.1rem] lg:text-[3.6rem] leading-[0.98] tracking-[-0.04em] text-balance text-[var(--text-primary)]">
                  {pickLang(lang, {
                    es: 'Cine y TV juntos.',
                    ca: 'Cinema i TV junts.',
                    en: 'Movies & TV together.',
                    zh: '影视电视同步畅享。',
                    rif: 'Ssinima d talfaza aked.',
                  })}
                </h1>
                <p className="hidden sm:block text-sm text-zinc-400 max-w-md leading-relaxed">
                  {pickLang(lang, {
                    es: 'Estrenos 4K, televisión en directo, fútbol multipantalla y salas sincronizadas sin latencia.',
                    ca: 'Estrenes 4K, televisió en directe, futbol multipantalla i sales sincronitzades.',
                    en: '4K premieres, live broadcasts, multi-screen football and synchronized watch rooms.',
                  })}
                </p>
              </motion.div>

              {/* Vision Pro Dark Liquid-Glass Access Surface */}
              <motion.section
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.34, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
                className="relative overflow-hidden rounded-[22px] bg-[#06060b] border border-white/[0.11] shadow-[0_32px_90px_rgba(0,0,0,0.95),inset_0_1px_0_rgba(255,255,255,0.16),inset_0_-1px_0_rgba(255,255,255,0.04)] p-4 sm:p-5 space-y-3.5"
              >
                {/* Sliding Mode Tabs */}
                <div
                  role="tablist"
                  aria-label={pickLang(lang, {
                    es: 'Modo de acceso',
                    ca: "Mode d'accés",
                    en: 'Access mode',
                    zh: '进入模式',
                    rif: 'Abriḍ n udef',
                  })}
                  className="grid grid-cols-2 p-1 rounded-xl bg-black/55 border border-white/[0.07] gap-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={accessTab === 'enter'}
                    data-tv-focusable="true"
                    onClick={() => {
                      triggerHaptic('light');
                      setAccessTab('enter');
                    }}
                    className={`relative min-h-[40px] px-3 rounded-lg text-xs font-display font-bold transition-colors cursor-pointer active:scale-95 ${TV_FOCUS_CLASS} ${
                      accessTab === 'enter' ? 'text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {accessTab === 'enter' && (
                      <motion.span
                        layoutId="lobby-mode-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-lg rtv-cta-primary"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">
                      {pickLang(lang, {
                        es: 'Entrar / Sala',
                        ca: 'Entrar / Sala',
                        en: 'Enter / Room',
                        zh: '进入 / 建房',
                        rif: 'Adef / Taxxamt',
                      })}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={accessTab === 'join'}
                    data-tv-focusable="true"
                    onClick={() => {
                      triggerHaptic('light');
                      setAccessTab('join');
                    }}
                    className={`relative min-h-[40px] px-3 rounded-lg text-xs font-display font-bold transition-colors cursor-pointer active:scale-95 ${TV_FOCUS_CLASS} ${
                      accessTab === 'join' ? 'text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {accessTab === 'join' && (
                      <motion.span
                        layoutId="lobby-mode-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-lg rtv-cta-primary"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">
                      {pickLang(lang, {
                        es: 'Tengo código',
                        ca: 'Tinc codi',
                        en: 'Join code',
                        zh: '输入房间码',
                        rif: 'Udef s lkod',
                      })}
                    </span>
                  </button>
                </div>

                {/* Unified Profile Input Bar */}
                <div className="flex items-center gap-2.5 p-1.5 rounded-xl bg-black/70 border border-white/[0.09] focus-within:border-white/40 transition-all">
                  <div
                    aria-hidden="true"
                    className={`w-10 h-10 rounded-lg bg-gradient-to-br ${dynamicAvatarGradient} border border-white/20 flex items-center justify-center font-display font-bold text-xs text-white shrink-0 tracking-tight transition-all duration-200`}
                  >
                    {dynamicInitials}
                  </div>

                  <input
                    id="access-nickname"
                    type="text"
                    data-tv-focusable="true"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && accessTab === 'enter') {
                        e.preventDefault();
                        handleEnterSoloApp();
                      }
                    }}
                    aria-label={pickLang(lang, {
                      es: 'Tu apodo',
                      ca: 'El teu sobrenom',
                      en: 'Your nickname',
                      zh: '你的昵称',
                      rif: 'Isem-nnek',
                    })}
                    placeholder={pickLang(lang, {
                      es: 'Tu apodo',
                      ca: 'El teu sobrenom',
                      en: 'Your nickname',
                      zh: '你的昵称',
                      rif: 'Isem-nnek',
                    })}
                    maxLength={24}
                    className="flex-1 min-w-0 h-10 px-1 bg-transparent text-[15px] font-medium text-white placeholder:text-zinc-500 outline-none"
                  />

                  <button
                    type="button"
                    data-tv-focusable="true"
                    onClick={handleRandomName}
                    aria-label={pickLang(lang, {
                      es: 'Nombre aleatorio',
                      ca: 'Nom aleatori',
                      en: 'Random name',
                      zh: '随机昵称',
                      rif: 'Isem amaynut',
                    })}
                    className={`w-10 h-10 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer active:scale-95 transition-all shrink-0 ${TV_FOCUS_CLASS}`}
                  >
                    <motion.span
                      animate={{ rotate: shuffleSpins * 360 }}
                      transition={{ type: 'spring', stiffness: 260, damping: 14 }}
                      className="inline-flex items-center justify-center"
                    >
                      <Shuffle className="w-4 h-4" />
                    </motion.span>
                  </button>
                </div>

                {accessTab === 'enter' ? (
                  <div className="space-y-2.5 pt-0.5">
                    <button
                      type="button"
                      data-tv-focusable="true"
                      onClick={handleEnterSoloApp}
                      className={`rtv-cta-primary w-full min-h-[48px] px-4 rounded-xl text-sm font-display font-bold flex items-center justify-center cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap ${TV_FOCUS_CLASS}`}
                    >
                      {pickLang(lang, {
                        es: 'Entrar',
                        ca: 'Entrar',
                        en: 'Enter',
                        zh: '进入',
                        rif: 'Adef',
                      })}
                    </button>

                    <button
                      type="button"
                      data-tv-focusable="true"
                      onClick={handleCreateRoom}
                      className={`w-full min-h-[44px] px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.1] text-sm font-display font-semibold text-zinc-100 flex items-center justify-center cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap ${TV_FOCUS_CLASS}`}
                    >
                      {pickLang(lang, {
                        es: 'Crear sala',
                        ca: 'Crear sala',
                        en: 'Create room',
                        zh: '创建房间',
                        rif: 'Egg taxxamt',
                      })}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleJoinByCode} className="space-y-2.5 pt-0.5">
                    <input
                      ref={joinInputRef}
                      type="text"
                      data-tv-focusable="true"
                      value={roomCode}
                      onChange={(e) => setRoomCode(e.target.value)}
                      placeholder={pickLang(lang, {
                        es: 'Código de sala (ej. ABCD)...',
                        ca: 'Codi de sala (ex. ABCD)...',
                        en: 'Room code (e.g. ABCD)...',
                        zh: '房间码...',
                        rif: 'Lkod n texxamt...',
                      })}
                      aria-label={pickLang(lang, {
                        es: 'Código de sala',
                        ca: 'Codi de sala',
                        en: 'Room code',
                        zh: '房间码',
                        rif: 'Lkod n texxamt',
                      })}
                      className="w-full min-h-[46px] px-4 rounded-xl bg-black/70 border border-white/[0.1] focus:border-violet-400/60 focus:ring-2 focus:ring-violet-500/20 text-sm font-mono uppercase tracking-wider text-white placeholder:text-zinc-500 placeholder:normal-case placeholder:tracking-normal outline-none transition-all"
                    />
                    <button
                      type="submit"
                      data-tv-focusable="true"
                      disabled={!roomCode.trim()}
                      className={`rtv-cta-primary w-full min-h-[48px] px-4 rounded-xl disabled:opacity-40 text-sm font-display font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-all ${TV_FOCUS_CLASS}`}
                    >
                      <Check className="w-4 h-4" />
                      <span>
                        {pickLang(lang, {
                          es: 'Unirme a la sala',
                          ca: 'Unir-me a la sala',
                          en: 'Join room',
                          zh: '加入房间',
                          rif: 'Udef ɣer texxamt',
                        })}
                      </span>
                    </button>
                  </form>
                )}

                {/* Clean Hairline Separator before Google Account */}
                <div className="pt-2.5 border-t border-white/[0.08]">
                  {!authUser || authUser.isAnonymous ? (
                    <button
                      type="button"
                      data-tv-focusable="true"
                      disabled={authLoading}
                      onClick={() => {
                        triggerHaptic('medium');
                        void onSignIn();
                      }}
                      className={`w-full min-h-[44px] px-4 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.09] text-xs font-semibold text-zinc-200 hover:text-white flex items-center justify-center gap-2.5 cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap ${TV_FOCUS_CLASS}`}
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.13-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                        />
                      </svg>
                      <span>
                        {pickLang(lang, {
                          es: 'Continuar con Google',
                          ca: 'Continuar amb Google',
                          en: 'Continue with Google',
                          zh: '使用 Google 登录',
                          rif: 'Kemmel s Google',
                        })}
                      </span>
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <button
                        type="button"
                        data-tv-focusable="true"
                        onClick={() => {
                          triggerHaptic('light');
                          onOpenLinkDevice?.();
                        }}
                        className={`w-full min-h-[44px] px-4 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-400/35 text-xs font-semibold text-emerald-200 flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-all ${TV_FOCUS_CLASS}`}
                      >
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>{authUser.displayName || 'Google'}</span>
                      </button>
                      {onOpenCreatorStudio && isCreatorStudioOwner(authUser.email) && (
                        <button
                          type="button"
                          data-tv-focusable="true"
                          onClick={() => {
                            triggerHaptic('medium');
                            onOpenCreatorStudio();
                          }}
                          className={`w-full min-h-[44px] px-4 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-400/45 text-xs font-display font-bold text-violet-100 flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-all ${TV_FOCUS_CLASS}`}
                        >
                          <Clapperboard className="w-4 h-4 text-violet-300 shrink-0" />
                          <span>
                            {pickLang(lang, {
                              es: 'Abrir Estudio de Vídeo Pro',
                              ca: 'Obrir Estudi de Vídeo Pro',
                              en: 'Open Pro Video Studio',
                            })}
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {onOpenReactLab && (
                  <button
                    type="button"
                    data-tv-focusable="true"
                    onClick={() => {
                      triggerHaptic('medium');
                      onOpenReactLab();
                    }}
                    className={`w-full min-h-[42px] px-4 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-400/30 text-xs font-semibold text-emerald-300 hover:text-emerald-200 flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-all ${TV_FOCUS_CLASS}`}
                  >
                    <Code2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>
                      {pickLang(lang, {
                        es: 'React & TS Lab · Plataforma de Aprendizaje',
                        ca: 'React & TS Lab · Plataforma d’Aprenentatge',
                        en: 'React & TS Lab · Learning Platform',
                        zh: 'React & TS 实验室 · 学习平台',
                      })}
                    </span>
                  </button>
                )}

                {!authUser && authNotice && (
                  <p className="w-full rounded-lg bg-white/[0.04] border border-white/[0.08] px-3 py-1.5 text-[11px] text-zinc-300 text-center">
                    {authNotice}
                  </p>
                )}
              </motion.section>
            </div>

            {/* Right Spatial Vision Pro Glass Architectural Index (Desktop only) */}
            <motion.aside
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.38, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
              aria-hidden="true"
              className="hidden lg:grid lg:col-span-6 grid-cols-2 gap-3"
            >
              {[
                {
                  index: '01',
                  tag: '4K UHD',
                  title: pickLang(lang, { es: 'Cine y Series', ca: 'Cinema i Sèries', en: 'Cinema & Series' }),
                  desc: pickLang(lang, {
                    es: 'Catálogo global en Castellano, VOSE y Català.',
                    ca: 'Catàleg global en Català, Castellà i VOSE.',
                    en: 'Global catalog in Spanish, Catalan & VOSE.',
                  }),
                },
                {
                  index: '02',
                  tag: 'LIVE TDT',
                  title: pickLang(lang, { es: 'TV en Directo', ca: 'TV en Directe', en: 'Live TV' }),
                  desc: pickLang(lang, {
                    es: 'Emisión continua, guía EPG y dial instantáneo.',
                    ca: 'Emissió contínua, guia EPG i dial instantani.',
                    en: 'Continuous broadcast, live EPG & instant dial.',
                  }),
                },
                {
                  index: '03',
                  tag: 'MULTI 4×',
                  title: pickLang(lang, { es: 'Fútbol & Champions', ca: 'Futbol & Champions', en: 'Football & UCL' }),
                  desc: pickLang(lang, {
                    es: 'Hasta 4 partidos simultáneos con audio conmutable.',
                    ca: 'Fins a 4 partits simultanis amb àudio commutable.',
                    en: 'Up to 4 simultaneous matches with audio switching.',
                  }),
                },
                {
                  index: '04',
                  tag: 'SYNC + HI-FI',
                  title: pickLang(lang, { es: 'Salas & Música', ca: 'Sales & Música', en: 'Rooms & Music' }),
                  desc: pickLang(lang, {
                    es: 'Voz en sala, minijuegos y audio lossless 24/7.',
                    ca: 'Veu a la sala, minijocs i àudio lossless 24/7.',
                    en: 'Room voice chat, tabletop games & 24/7 lossless audio.',
                  }),
                },
              ].map((cell) => (
                <MagneticTiltCard
                  key={cell.index}
                  maxTiltDeg={4.5}
                  sheenTone="rgba(167, 139, 250, 0.14)"
                  className="rounded-xl bg-[#0b0c11] border border-white/[0.08] shadow-[0_20px_50px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.12)] p-6 flex flex-col justify-between min-h-[168px]"
                >
                  <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500">
                    <span>{cell.index}</span>
                    <span className="text-zinc-300">{cell.tag}</span>
                  </div>
                  <div className="space-y-1.5 pt-6">
                    <h2 className="font-display font-bold text-lg text-white tracking-tight">
                      {cell.title}
                    </h2>
                    <p className="text-xs text-zinc-400 leading-relaxed">{cell.desc}</p>
                  </div>
                </MagneticTiltCard>
              ))}
            </motion.aside>
          </div>
        </main>

        {/* Shared Settings Bottom Sheet */}
        <SettingsBottomSheet
          isOpen={showSettingsSheet}
          onClose={() => setShowSettingsSheet(false)}
          lang={lang}
          onChangeLang={onChangeLang}
          effectiveView={effectiveView}
          onToggleViewMode={onToggleViewMode}
          authUser={authUser}
          authLoading={authLoading}
          onSignIn={onSignIn}
          onSignOut={onSignOut}
          onOpenTvPairLobby={onOpenTvPairLobby}
          onOpenLinkDevice={onOpenLinkDevice}
        />

        {/* Shared PWA & Smart TV Install Sheet */}
        <PWAInstallOptionsSheet
          isOpen={showInstallSheet}
          onClose={() => setShowInstallSheet(false)}
          lang={lang}
          isIOS={isIOS}
          isAndroid={isAndroid}
        />

        <React.Suspense fallback={null}>
          <SpotifyYtmImportModal />
        </React.Suspense>
      </div>
    </div>
  );
};
