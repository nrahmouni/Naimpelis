import React from 'react';
import {
  ChevronRight,
  Bot,
  Box,
  Clapperboard,
  Banknote,
  Download,
  Gamepad2,
  HardDrive,
  Mic,
  Monitor,
  Radio,
  Settings,
  Smartphone,
  Sparkles,
  Tv,
  Users,
  Youtube,
} from 'lucide-react';
import type { AppLanguage } from '../../types';
import type { PrimaryWorldId, WorldId } from '../../store/useAppStore';
import { useCineStudioStore } from '../../store/useCineStudioStore';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { RiffanMusicLogo } from '../music/RiffanMusicLogo';
import { ServersPortalHub } from '../providers/ServersPortalHub';

interface MasHubWorldViewProps {
  lang: AppLanguage;
  sessionMode?: 'solo' | 'party';
  roomParticipantsCount?: number;
  hasConnectedSmartTv?: boolean;
  onPreloadWorld?: (world: PrimaryWorldId) => void;
  onSelectWorld: (
    world: WorldId,
    originRect?: { left: number; top: number; width: number; height: number }
  ) => void;
  onOpenServerPortal: (
    serverId: string,
    originRect?: { left: number; top: number; width: number; height: number }
  ) => void;
  onOpenSmartTvModal: () => void;
  onOpenInstallModal: () => void;
  onOpenSettingsModal: () => void;
  onOpenVoiceAssistant: () => void;
  onOpenControllerPage: () => void;
}

export const MasHubWorldView: React.FC<MasHubWorldViewProps> = ({
  lang,
  sessionMode = 'solo',
  roomParticipantsCount = 1,
  hasConnectedSmartTv = false,
  onPreloadWorld,
  onSelectWorld,
  onOpenServerPortal,
  onOpenSmartTvModal,
  onOpenInstallModal,
  onOpenSettingsModal,
  onOpenVoiceAssistant,
  onOpenControllerPage,
}) => {
  const handleWorldClick = (
    world: PrimaryWorldId | 'youtube',
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    triggerHaptic('medium');
    const rect = e.currentTarget.getBoundingClientRect();
    onSelectWorld(world, {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    });
  };

  const communityAndLeisureCards: Array<{
    id: PrimaryWorldId | 'youtube';
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    accentBorder: string;
  }> = [
    {
      id: 'sala',
      title: pickLang(lang, {
        es: 'Salas Watch Party',
        ca: 'Sales Watch Party',
        en: 'Watch Party Rooms',
      }),
      subtitle:
        sessionMode === 'solo'
          ? pickLang(lang, {
              es: 'Crea una sala privada con chat y voz',
              ca: 'Crea una sala privada amb xat i veu',
              en: 'Create a synced room with chat & voice',
            })
          : pickLang(lang, {
              es: `${Math.max(1, roomParticipantsCount)} en sala · Chat y voz espacial`,
              ca: `${Math.max(1, roomParticipantsCount)} a la sala · Xat i veu`,
              en: `${Math.max(1, roomParticipantsCount)} in room · Chat & voice`,
            }),
      icon: (
        <span className="w-11 h-11 rounded-xl bg-[var(--brand-primary)]/16 border border-[var(--brand-primary)]/30 flex items-center justify-center text-[var(--brand-glow)] shrink-0">
          <Users className="w-5 h-5" />
        </span>
      ),
      accentBorder: 'hover:border-[var(--brand-primary)]/60',
    },
    {
      id: 'music',
      title: 'Riffan Music',
      subtitle: pickLang(lang, {
        es: 'Audio Hi-Fi, letras sincronizadas y radios 24/7',
        ca: 'Àudio Hi-Fi, lletres sincronitzades i ràdios 24/7',
        en: 'Hi-Fi audio, synced lyrics & 24/7 radios',
      }),
      icon: <RiffanMusicLogo variant="mark" size={44} frameStyle="obsidian" />,
      accentBorder: 'hover:border-[#3B82F6]/60',
    },
    {
      id: 'juegos',
      title: pickLang(lang, {
        es: 'Juegos de Sala',
        ca: 'Jocs de Sala',
        en: 'Room Games',
      }),
      subtitle: pickLang(lang, {
        es: 'Billar, Parchís, UNO, Pinturillo y Arcade 3D',
        ca: 'Billar, Parxís, UNO, Pinturillo i Arcade 3D',
        en: 'Pool, Parchís, UNO, Pictionary & 3D Arcade',
      }),
      icon: (
        <span className="w-11 h-11 rounded-xl bg-fuchsia-500/15 border border-fuchsia-400/30 flex items-center justify-center text-fuchsia-300 shrink-0">
          <Gamepad2 className="w-5 h-5" />
        </span>
      ),
      accentBorder: 'hover:border-fuchsia-400/60',
    },
    {
      id: 'youtube',
      title: 'YouTube Sync',
      subtitle: pickLang(lang, {
        es: 'Busca y proyecta vídeos en sala o modo solo',
        ca: 'Cerca i projecta vídeos en sala o mode sol',
        en: 'Search & stream videos in sync or solo',
      }),
      icon: (
        <span className="w-11 h-11 rounded-xl bg-red-500/15 border border-red-400/30 flex items-center justify-center text-red-400 shrink-0">
          <Youtube className="w-5 h-5" />
        </span>
      ),
      accentBorder: 'hover:border-red-400/60',
    },
    {
      id: 'drive',
      title: pickLang(lang, {
        es: 'Mi Drive · Goles y Resúmenes',
        ca: 'El meu Drive · Gols i Resums',
        en: 'My Drive · Goals & Recaps',
      }),
      subtitle: pickLang(lang, {
        es: 'Guarda goles, resúmenes de partidos y películas en Drive',
        ca: 'Desa gols, resums de partits i pel·lícules a Drive',
        en: 'Save goals, match recaps & 10-min movie recaps to Drive',
      }),
      icon: (
        <span className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400 shrink-0">
          <HardDrive className="w-5 h-5" />
        </span>
      ),
      accentBorder: 'hover:border-sky-400/60',
    },
    {
      id: 'cinestudio',
      title: 'CineStudio Pro',
      subtitle: pickLang(lang, {
        es: 'Analiza películas, edita escenas y exporta MP4 + ZIP',
        ca: 'Analitza pel·lícules, edita escenes i exporta MP4 + ZIP',
        en: 'Analyze movies, edit tracks & export MP4 + ZIP',
      }),
      icon: (
        <span className="w-11 h-11 rounded-xl bg-[#9146FF]/18 border border-[#9146FF]/35 flex items-center justify-center text-[#C4B5FD] shrink-0">
          <Clapperboard className="w-5 h-5" />
        </span>
      ),
      accentBorder: 'hover:border-[#9146FF]/60',
    },
    {
      id: 'moneyprinter',
      title: 'MoneyPrinter Turbo',
      subtitle: pickLang(lang, {
        es: 'Vídeos cortos 1 clic: guion IA, voz, stock y FFmpeg 100% gratis',
        ca: 'Vídeos curts 1 clic: guió IA, veu, stock i FFmpeg 100% gratuït',
        en: '1-click shorts: free AI script, voice, stock clips & FFmpeg',
      }),
      icon: (
        <span className="w-11 h-11 rounded-xl bg-lime-500/15 border border-lime-400/35 flex items-center justify-center text-lime-300 shrink-0">
          <Banknote className="w-5 h-5" />
        </span>
      ),
      accentBorder: 'hover:border-lime-400/60',
    },
    {
      id: 'cinetic',
      title: 'Cinetic Studio',
      subtitle: pickLang(lang, {
        es: 'Idea → película animada con música y código editable',
        ca: 'Idea → pel·lícula animada amb música i codi editable',
        en: 'Idea → animated film with music and editable code',
      }),
      icon: (
        <span className="w-11 h-11 rounded-xl bg-violet-500/15 border border-violet-400/35 flex items-center justify-center text-violet-300 shrink-0">
          <Sparkles className="w-5 h-5" />
        </span>
      ),
      accentBorder: 'hover:border-violet-400/60',
    },
    {
      id: 'reelsstudio',
      title: 'ReelsStudio',
      subtitle: pickLang(lang, {
        es: 'Estudio 9:16 gratuito: HyperFrames, FFmpeg, Whisper y Edge TTS',
        ca: 'Estudi 9:16 gratuït: HyperFrames, FFmpeg, Whisper i Edge TTS',
        en: 'Free 9:16 studio: HyperFrames, FFmpeg, Whisper & Edge TTS',
      }),
      icon: (
        <span className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shrink-0">
          <Clapperboard className="w-5 h-5" />
        </span>
      ),
      accentBorder: 'hover:border-emerald-400/60',
    },
    {
      id: 'world2code',
      title: 'World2Code',
      subtitle: pickLang(lang, {
        es: 'Mundos 3D jugables, Replay, Take over y estudio IA',
        ca: 'Mons 3D jugables, Replay, Take over i estudi IA',
        en: 'Playable 3D worlds, Replay, Take over & AI studio',
      }),
      icon: (
        <span className="w-11 h-11 rounded-xl bg-teal-500/15 border border-teal-400/30 flex items-center justify-center text-teal-300 shrink-0">
          <Box className="w-5 h-5" />
        </span>
      ),
      accentBorder: 'hover:border-teal-400/60',
    },
    {
      id: 'rbtv',
      title: 'RBTV+ Deportes',
      subtitle: pickLang(lang, {
        es: 'Tu centro personalizado de partidos y canales 24/7',
        ca: 'El teu centre personalitzat de partits i canals 24/7',
        en: 'Your custom live sports & 24/7 channels hub',
      }),
      icon: (
        <span className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
          <Radio className="w-5 h-5" />
        </span>
      ),
      accentBorder: 'hover:border-amber-400/60',
    },
  ];

  const deviceAndSystemActions = [
    {
      id: 'cinestudio-pro-launch',
      title: pickLang(lang, {
        es: 'CineStudio Pro · Nuevo Montaje',
        ca: 'CineStudio Pro · Nou Muntatge',
        en: 'CineStudio Pro · New Edit',
      }),
      subtitle: pickLang(lang, {
        es: 'Timeline multipista, voz neural, karaoke .ass y descarga HD',
        ca: 'Timeline multipista, veu neural, karaoke .ass i descàrrega HD',
        en: 'Multi-track timeline, neural TTS, karaoke captions & HD MP4',
      }),
      icon: <Sparkles className="w-5 h-5 text-[#C4B5FD]" />,
      onClick: () => {
        useCineStudioStore.getState().setSeedMovie(null);
        onSelectWorld('cinestudio');
      },
    },
    {
      id: 'smarttv',
      title: pickLang(lang, {
        es: 'Conectar Smart TV',
        ca: 'Connectar Smart TV',
        en: 'Pair Smart TV',
      }),
      subtitle: hasConnectedSmartTv
        ? pickLang(lang, {
            es: 'Televisor vinculado · Control activo',
            ca: 'Televisor vinculat · Control actiu',
            en: 'TV paired · Remote active',
          })
        : pickLang(lang, {
            es: 'Samsung Tizen · LG webOS · Android TV (/tv)',
            ca: 'Samsung Tizen · LG webOS · Android TV (/tv)',
            en: 'Samsung Tizen · LG webOS · Android TV (/tv)',
          }),
      icon: <Tv className="w-5 h-5 text-sky-400" />,
      onClick: onOpenSmartTvModal,
    },
    {
      id: 'controller',
      title: pickLang(lang, {
        es: 'Mando Móvil para TV',
        ca: 'Comandament Mòbil per TV',
        en: 'Mobile TV Controller',
      }),
      subtitle: pickLang(lang, {
        es: 'Usa tu teléfono como mando o volante en juegos',
        ca: 'Usa el telèfon com a comandament o volant',
        en: 'Use your phone as remote or game wheel',
      }),
      icon: <Smartphone className="w-5 h-5 text-emerald-400" />,
      onClick: onOpenControllerPage,
    },
    {
      id: 'install',
      title: pickLang(lang, {
        es: 'Instalar App (Android / PWA)',
        ca: 'Instal·lar App (Android / PWA)',
        en: 'Install App (Android / PWA)',
      }),
      subtitle: pickLang(lang, {
        es: 'APK Android, Android TV, iOS y escritorio',
        ca: 'APK Android, Android TV, iOS i escriptori',
        en: 'Android APK, Android TV, iOS & desktop',
      }),
      icon: <Download className="w-5 h-5 text-[var(--brand-glow)]" />,
      onClick: onOpenInstallModal,
    },
    {
      id: 'voice',
      title: pickLang(lang, {
        es: 'Control por Voz',
        ca: 'Control per Veu',
        en: 'Voice Control',
      }),
      subtitle: pickLang(lang, {
        es: 'Pide canales, partidos o películas con tu voz',
        ca: 'Demana canals, partits o pel·lícules amb la veu',
        en: 'Ask for channels, matches or movies by voice',
      }),
      icon: <Mic className="w-5 h-5 text-amber-300" />,
      onClick: onOpenVoiceAssistant,
    },
    {
      id: 'settings',
      title: pickLang(lang, {
        es: 'Ajustes de Reproducción',
        ca: 'Ajustos de Reproducció',
        en: 'Playback Settings',
      }),
      subtitle: pickLang(lang, {
        es: 'Idioma, subtítulos, calidad adaptativa y cuenta',
        ca: 'Idioma, subtítols, qualitat adaptativa i compte',
        en: 'Language, subtitles, adaptive quality & account',
      }),
      icon: <Settings className="w-5 h-5 text-zinc-300" />,
      onClick: onOpenSettingsModal,
    },
    {
      id: 'servers',
      title: pickLang(lang, {
        es: 'Explorador Multifuente',
        ca: 'Explorador Multifont',
        en: 'Multi-Source Explorer',
      }),
      subtitle: pickLang(lang, {
        es: 'Acceso completo a los 11 servidores HD y 4K',
        ca: 'Accés complet als 11 servidors HD i 4K',
        en: 'Full access to all 11 HD & 4K servers',
      }),
      icon: <Monitor className="w-5 h-5 text-violet-300" />,
      onClick: () => {
        triggerHaptic('medium');
        onOpenServerPortal('all');
      },
    },
  ];

  return (
    <div className="rtv-more-hub space-y-6 pb-8">
      <button
        type="button"
        data-tv-focusable="true"
        onPointerEnter={() => onPreloadWorld?.('aichat')}
        onClick={(e) => handleWorldClick('aichat', e)}
        className="w-full min-h-[88px] p-4 rounded-2xl bg-gradient-to-r from-[#9146FF]/22 via-[#151822] to-[#0e1016] border border-[#9146FF]/40 hover:border-[#9146FF]/70 flex items-center gap-3.5 text-left cursor-pointer active:scale-[0.99] transition-all tv-focus-ring"
      >
        <span className="w-12 h-12 rounded-2xl bg-[#9146FF]/20 border border-[#9146FF]/40 flex items-center justify-center text-[#C4B5FD] shrink-0">
          <Bot className="w-6 h-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display font-bold text-lg text-white">AICHAT</p>
          <p className="text-xs sm:text-sm text-zinc-300 mt-0.5">
            {pickLang(lang, {
              es: 'Chat y laboratorio de todas tus IAs 100% gratuitas',
              ca: 'Xat i laboratori de totes les teves IAs 100% gratuïtes',
              en: 'Chat playground for every 100% free AI model',
            })}
          </p>
        </div>
        <ChevronRight className="w-5 h-5 text-[#C4B5FD] shrink-0" />
      </button>

      <button
        type="button"
        data-tv-focusable="true"
        onPointerEnter={() => onPreloadWorld?.('moneyprinter')}
        onClick={(e) => handleWorldClick('moneyprinter', e)}
        className="w-full min-h-[88px] p-4 rounded-2xl bg-gradient-to-r from-lime-500/18 via-[#151822] to-[#0e1016] border border-lime-400/35 hover:border-lime-400/65 flex items-center gap-3.5 text-left cursor-pointer active:scale-[0.99] transition-all tv-focus-ring"
      >
        <span className="w-12 h-12 rounded-2xl bg-lime-500/18 border border-lime-400/40 flex items-center justify-center text-lime-300 shrink-0">
          <Banknote className="w-6 h-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display font-bold text-lg text-white">MoneyPrinter Turbo</p>
          <p className="text-xs sm:text-sm text-zinc-300 mt-0.5">
            {pickLang(lang, {
              es: 'Tema → guion editable → clips de stock + voz Edge → MP4 listo',
              ca: 'Tema → guió editable → clips stock + veu Edge → MP4 llest',
              en: 'Topic → editable script → stock clips + Edge voice → ready MP4',
            })}
          </p>
        </div>
        <ChevronRight className="w-5 h-5 text-lime-300 shrink-0" />
      </button>

      <button
        type="button"
        data-tv-focusable="true"
        onPointerEnter={() => onPreloadWorld?.('cinetic')}
        onClick={(e) => handleWorldClick('cinetic', e)}
        className="w-full min-h-[88px] p-4 rounded-2xl bg-gradient-to-r from-violet-500/18 via-[#151822] to-[#0e1016] border border-violet-400/35 hover:border-violet-400/65 flex items-center gap-3.5 text-left cursor-pointer active:scale-[0.99] transition-all tv-focus-ring"
      >
        <span className="w-12 h-12 rounded-2xl bg-violet-500/18 border border-violet-400/40 flex items-center justify-center text-violet-300 shrink-0">
          <Sparkles className="w-6 h-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display font-bold text-lg text-white">Cinetic Studio</p>
          <p className="text-xs sm:text-sm text-zinc-300 mt-0.5">
            {pickLang(lang, {
              es: 'Idea → animación IA → música + código editable → MP4',
              ca: 'Idea → animació IA → música + codi editable → MP4',
              en: 'Idea → AI animation → music + editable code → MP4',
            })}
          </p>
        </div>
        <ChevronRight className="w-5 h-5 text-violet-300 shrink-0" />
      </button>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h2 className="font-display font-bold text-base sm:text-lg text-white tracking-tight">
            {pickLang(lang, {
              es: 'Salas, Música y Ocio',
              ca: 'Sales, Música i Oci',
              en: 'Rooms, Music & Play',
            })}
          </h2>
          <span className="text-xs text-zinc-400">
            {pickLang(lang, {
              es: 'Sincronizado en tiempo real',
              ca: 'Sincronitzat en temps real',
              en: 'Synced in real time',
            })}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {communityAndLeisureCards.map((item) => (
            <button
              key={item.id}
              type="button"
              data-tv-focusable="true"
              onPointerEnter={() => {
                if (item.id !== 'youtube') onPreloadWorld?.(item.id);
              }}
              onTouchStart={() => {
                if (item.id !== 'youtube') onPreloadWorld?.(item.id);
              }}
              onClick={(e) => handleWorldClick(item.id, e)}
              className={`group min-h-[76px] p-4 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-white/[0.08] ${item.accentBorder} flex items-center gap-3.5 text-left cursor-pointer active:scale-[0.98] transition-all tv-focus-ring`}
            >
              {item.icon}
              <div className="min-w-0 flex-1">
                <p className="font-display font-bold text-[15px] text-white truncate">
                  {item.title}
                </p>
                <p className="text-xs text-zinc-400 truncate mt-0.5">{item.subtitle}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-600 group-hover:text-white shrink-0 transition-colors" />
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h2 className="font-display font-bold text-base sm:text-lg text-white tracking-tight">
            {pickLang(lang, {
              es: 'Dispositivos y Apps',
              ca: 'Dispositius i Apps',
              en: 'Devices & Apps',
            })}
          </h2>
          <span className="text-xs text-zinc-400 inline-flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-[var(--brand-glow)]" />
            <span>Móvil · Web · Android · Smart TV</span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {deviceAndSystemActions.map((action) => (
            <button
              key={action.id}
              type="button"
              data-tv-focusable="true"
              onClick={() => {
                triggerHaptic('light');
                action.onClick();
              }}
              className="group min-h-[68px] p-3.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-white/[0.08] hover:border-white/20 flex items-center gap-3 text-left cursor-pointer active:scale-[0.98] transition-all tv-focus-ring"
            >
              <span className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0">
                {action.icon}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display font-semibold text-sm text-white truncate">
                  {action.title}
                </p>
                <p className="text-xs text-zinc-400 truncate mt-0.5">{action.subtitle}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-600 group-hover:text-zinc-300 shrink-0 transition-colors" />
            </button>
          ))}
        </div>
      </section>

      <ServersPortalHub
        lang={lang}
        onPreloadServer={() => onPreloadWorld?.('server')}
        onSelectServer={(serverId, originRect) => onOpenServerPortal(serverId, originRect)}
      />
    </div>
  );
};
