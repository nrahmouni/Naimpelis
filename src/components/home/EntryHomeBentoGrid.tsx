import React from 'react';
import { motion } from 'motion/react';
import { ChevronRight, Compass, Pause, Play } from 'lucide-react';
import type { AppLanguage, CatalogMovie } from '../../types';
import type { PrimaryWorldId } from '../../store/useAppStore';
import { useMusicStore } from '../../store/useMusicStore';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import {
  RiffanChannelsIcon,
  RiffanFootballIcon,
  RiffanMoviesIcon,
  RiffanUsersIcon,
} from '../ui/RiffanIcons';
import { RiffanMusicLogo } from '../music/RiffanMusicLogo';
import { CoverArt } from '../music/CoverArt';

interface EntryHomeBentoGridProps {
  lang: AppLanguage;
  sessionMode?: 'solo' | 'party';
  lastUsedWorld: PrimaryWorldId | null;
  heroPosters?: CatalogMovie[];
  featuredChannels?: Array<{ id: string; mark: string; tone: string }>;
  liveMatchesCount: number;
  featuredLiveMatch: string | null;
  roomParticipantsCount: number;
  onPreloadWorld?: (world: PrimaryWorldId) => void;
  onCardClick: (worldId: PrimaryWorldId, e?: React.MouseEvent<HTMLButtonElement>) => void;
}

export const EntryHomeBentoGrid: React.FC<EntryHomeBentoGridProps> = ({
  lang,
  sessionMode = 'party',
  lastUsedWorld,
  liveMatchesCount,
  featuredLiveMatch,
  roomParticipantsCount,
  onPreloadWorld,
  onCardClick,
}) => {
  const currentTrack = useMusicStore((s) => s.currentTrack);
  const activeRadio = useMusicStore((s) => s.activeRadio);
  const isPlaying = useMusicStore((s) => s.isPlaying);
  const likedCount = useMusicStore((s) => s.likedTracks.length);
  const togglePlayPause = useMusicStore((s) => s.togglePlayPause);

  const flagshipTiles: Array<{
    id: PrimaryWorldId;
    title: string;
    subtitle: string;
    meta: string;
    icon: React.ReactNode;
    accentBorder: string;
  }> = [
    {
      id: 'tv',
      title: pickLang(lang, { es: 'TV Directo', ca: 'TV Directe', en: 'Live TV' }),
      subtitle: pickLang(lang, {
        es: 'TDT España, autonómicas y canales 24/7',
        ca: 'TDT Espanya, autonòmiques i canals 24/7',
        en: 'Spain DTT, regional & 24/7 channels',
      }),
      meta: pickLang(lang, {
        es: 'Señal múltiple verificada',
        ca: 'Senyal múltiple verificat',
        en: 'Verified multi-signal',
      }),
      icon: (
        <span className="w-12 h-12 rounded-2xl bg-sky-500/14 border border-sky-400/25 flex items-center justify-center text-sky-400 shrink-0">
          <RiffanChannelsIcon size={22} animate="hover" />
        </span>
      ),
      accentBorder: 'hover:border-sky-400/60',
    },
    {
      id: 'futbol',
      title: pickLang(lang, { es: 'Fútbol', ca: 'Futbol', en: 'Football', rif: 'Lkurat' }),
      subtitle:
        featuredLiveMatch ||
        pickLang(lang, {
          es: 'Partidos en vivo, MultiChampions y DAZN / M+',
          ca: 'Partits en directe, MultiChampions i DAZN / M+',
          en: 'Live matches, MultiChampions & DAZN / M+',
          rif: 'Timdyazin direkt · MultiChampions',
        }),
      meta:
        liveMatchesCount > 0
          ? pickLang(lang, {
              es: `${liveMatchesCount} en directo`,
              ca: `${liveMatchesCount} en directe`,
              en: `${liveMatchesCount} live`,
              rif: `${liveMatchesCount} direkt`,
            })
          : pickLang(lang, {
              es: 'Agenda y Multi-Pantalla',
              ca: 'Agenda i Multi-Pantalla',
              en: 'Schedule & Multi-Screen',
            }),
      icon: (
        <span className="w-12 h-12 rounded-2xl bg-emerald-500/14 border border-emerald-400/25 flex items-center justify-center text-emerald-400 shrink-0">
          <RiffanFootballIcon size={22} animate="hover" />
        </span>
      ),
      accentBorder: 'hover:border-emerald-400/60',
    },
    {
      id: 'cine',
      title: pickLang(lang, { es: 'Cine y Series', ca: 'Cine i Sèries', en: 'Movies & Series' }),
      subtitle: pickLang(lang, {
        es: 'Estrenos, sagas 4K, anime y Català',
        ca: 'Estrenes, sagues 4K, anime i Català',
        en: 'Premieres, 4K sagas & series',
      }),
      meta: pickLang(lang, {
        es: 'ES · Català · VOSE',
        ca: 'ES · Català · VOSE',
        en: 'ES · CAT · VOSE',
      }),
      icon: (
        <span className="w-12 h-12 rounded-2xl bg-[#7C3AED]/16 border border-[#7C3AED]/30 flex items-center justify-center text-[#A78BFA] shrink-0">
          <RiffanMoviesIcon size={22} animate="hover" />
        </span>
      ),
      accentBorder: 'hover:border-[#7C3AED]/65',
    },
  ];

  const secondaryTiles: Array<{
    id: PrimaryWorldId;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    accentBorder: string;
  }> = [
    {
      id: 'sala',
      title: pickLang(lang, { es: 'Salas Watch Party', ca: 'Sales Watch Party', en: 'Watch Party' }),
      subtitle:
        sessionMode === 'solo'
          ? pickLang(lang, {
              es: 'Ver juntos con chat y voz',
              ca: 'Veure junts amb xat i veu',
              en: 'Watch together in sync',
            })
          : pickLang(lang, {
              es: `${Math.max(1, roomParticipantsCount)} en sala · Voz y chat`,
              ca: `${Math.max(1, roomParticipantsCount)} a la sala · Veu i xat`,
              en: `${Math.max(1, roomParticipantsCount)} in room · Voice & chat`,
            }),
      icon: (
        <span className="w-10 h-10 rounded-xl bg-[#7C3AED]/14 border border-[#7C3AED]/25 flex items-center justify-center text-[#A78BFA] shrink-0">
          <RiffanUsersIcon size={18} animate="hover" />
        </span>
      ),
      accentBorder: 'hover:border-[#7C3AED]/55',
    },
    {
      id: 'music',
      title: 'Riffan Music',
      subtitle:
        likedCount > 0
          ? pickLang(lang, {
              es: `Hi-Fi y radios · ${likedCount} favoritas`,
              ca: `Hi-Fi i ràdios · ${likedCount} preferides`,
              en: `Hi-Fi & radios · ${likedCount} liked`,
            })
          : pickLang(lang, {
              es: 'Música Hi-Fi, letras y radios',
              ca: 'Música Hi-Fi, lletres i ràdios',
              en: 'Hi-Fi music, lyrics & radios',
            }),
      icon: <RiffanMusicLogo variant="mark" size={40} frameStyle="obsidian" />,
      accentBorder: 'hover:border-[#3B82F6]/60',
    },
    {
      id: 'mas',
      title: pickLang(lang, { es: 'Salas y Más', ca: 'Sales i Més', en: 'More & Devices' }),
      subtitle: pickLang(lang, {
        es: 'Juegos, servidores y Smart TV',
        ca: 'Jocs, servidors i Smart TV',
        en: 'Games, servers & Smart TV',
      }),
      icon: (
        <span className="w-10 h-10 rounded-xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-center text-zinc-200 shrink-0">
          <Compass className="w-4.5 h-4.5 text-[#A78BFA]" />
        </span>
      ),
      accentBorder: 'hover:border-white/25',
    },
  ];

  const activeTitle = activeRadio ? activeRadio.name : currentTrack?.title || '';
  const activeSubtitle = activeRadio
    ? `${activeRadio.country} · FM 24/7`
    : currentTrack?.artist.name || '';
  const activeCover = activeRadio
    ? activeRadio.favicon
    : currentTrack?.album.coverXl || currentTrack?.album.cover || '';

  return (
    <div className="space-y-4">
      {(currentTrack || activeRadio) && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.14 }}
          className="flex items-center justify-between gap-3 p-2.5 sm:p-3 rounded-2xl bg-[#0D0D12] border border-[#3B82F6]/30 shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
        >
          <button
            type="button"
            onClick={(e) => onCardClick('music', e)}
            onPointerEnter={() => onPreloadWorld?.('music')}
            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
          >
            <CoverArt
              src={activeCover}
              alt={activeTitle}
              fallbackLabel={activeSubtitle || activeTitle}
              className="w-12 h-12 rounded-xl object-cover shrink-0 border border-white/10"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-[#60A5FA] leading-tight">
                {pickLang(lang, {
                  es: 'Escuchando ahora · Riffan Music',
                  ca: 'Escoltant ara · Riffan Music',
                  en: 'Listening now · Riffan Music',
                })}
              </p>
              <p className="text-sm font-bold text-white truncate mt-0.5">{activeTitle}</p>
              <p className="text-xs text-zinc-400 truncate">{activeSubtitle}</p>
            </div>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                togglePlayPause();
              }}
              aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
              className="w-11 h-11 rounded-full bg-[#3B82F6] hover:bg-[#2563EB] text-white flex items-center justify-center cursor-pointer active:scale-95 transition-all"
            >
              {isPlaying ? (
                <Pause className="w-4.5 h-4.5 fill-current" />
              ) : (
                <Play className="w-4.5 h-4.5 fill-current ml-0.5" />
              )}
            </button>
          </div>
        </motion.div>
      )}

      {/* FLAGSHIP 3 PILLARS: TV DIRECTO · FÚTBOL · CINE Y SERIES */}
      <section aria-label={pickLang(lang, { es: 'Experiencias principales', ca: 'Experiències principals', en: 'Primary worlds' })}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
          {flagshipTiles.map((tile, idx) => {
            const isRecent = lastUsedWorld === tile.id;
            return (
              <motion.button
                key={tile.id}
                type="button"
                data-tv-focusable="true"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.14, delay: idx * 0.02 }}
                whileTap={{ scale: 0.98 }}
                onPointerEnter={() => onPreloadWorld?.(tile.id)}
                onTouchStart={() => onPreloadWorld?.(tile.id)}
                onClick={(e) => onCardClick(tile.id, e)}
                className={`group flex flex-row sm:flex-col items-center sm:items-start justify-between gap-3 min-h-[72px] sm:min-h-[116px] px-3.5 py-3 sm:p-4 rounded-2xl bg-[#0D0D12] hover:bg-[#14141C] border border-white/[0.08] ${tile.accentBorder} text-left cursor-pointer transition-all duration-150 tv-focus-ring`}
              >
                <div className="flex items-center sm:justify-between gap-3 sm:w-full shrink-0">
                  {tile.icon}
                  <ChevronRight className="hidden sm:block w-4 h-4 text-zinc-600 group-hover:text-white shrink-0 transition-colors mt-1" />
                </div>

                <div className="min-w-0 flex-1 sm:w-full space-y-0.5 sm:space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-display font-bold text-[15px] sm:text-lg text-white truncate tracking-tight">
                      {tile.title}
                    </h2>
                    <span
                      className={`text-[11px] font-semibold shrink-0 tabular-nums ${
                        tile.id === 'futbol' && liveMatchesCount > 0
                          ? 'text-emerald-400'
                          : isRecent
                          ? 'text-[#A78BFA]'
                          : 'text-zinc-500'
                      }`}
                    >
                      {tile.meta}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 truncate">{tile.subtitle}</p>
                </div>

                <ChevronRight className="sm:hidden w-4 h-4 text-zinc-600 group-hover:text-white shrink-0 transition-colors" />
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* SECONDARY COMPACT ACCESS: SALAS · MÚSICA · MÁS Y DISPOSITIVOS */}
      <section aria-label={pickLang(lang, { es: 'Salas, música y dispositivos', ca: 'Sales, música i dispositius', en: 'Rooms, music and devices' })}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {secondaryTiles.map((tile) => (
            <button
              key={tile.id}
              type="button"
              data-tv-focusable="true"
              onPointerEnter={() => onPreloadWorld?.(tile.id)}
              onTouchStart={() => onPreloadWorld?.(tile.id)}
              onClick={(e) => onCardClick(tile.id, e)}
              className={`group flex items-center gap-3 min-h-[64px] px-3.5 py-2.5 rounded-2xl bg-[#0D0D12] hover:bg-[#14141C] border border-white/[0.08] ${tile.accentBorder} text-left cursor-pointer active:scale-[0.98] transition-all tv-focus-ring`}
            >
              {tile.icon}
              <div className="min-w-0 flex-1">
                <p className="font-display font-bold text-sm text-white truncate">
                  {tile.title}
                </p>
                <p className="text-[11px] text-zinc-400 truncate mt-0.5">{tile.subtitle}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-600 group-hover:text-zinc-300 shrink-0 transition-colors" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
