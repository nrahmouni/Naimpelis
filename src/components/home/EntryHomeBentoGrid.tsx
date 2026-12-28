import React from 'react';
import { motion } from 'motion/react';
import {
  ChevronRight,
  Clapperboard,
  Globe,
  Pause,
  Play,
  Server,
  Trophy,
  Tv,
} from 'lucide-react';
import type { AppLanguage, CatalogMovie } from '../../types';
import { DEFAULT_PROVIDER_SUMMARIES } from '../../config/publicProviderSummaries';
import { useXtreamProvidersCatalog } from '../../hooks/useXtreamProvidersCatalog';
import type { PrimaryWorldId } from '../../store/useAppStore';
import { useMusicStore } from '../../store/useMusicStore';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import {
  RiffanChannelsIcon,
  RiffanDiceIcon,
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
  section?: 'worlds' | 'platforms' | 'both';
  onPreloadWorld?: (world: PrimaryWorldId) => void;
  onCardClick: (worldId: PrimaryWorldId, e?: React.MouseEvent<HTMLButtonElement>) => void;
}

export const EntryHomeBentoGrid: React.FC<EntryHomeBentoGridProps> = React.memo(({
  lang,
  sessionMode = 'party',
  lastUsedWorld,
  liveMatchesCount,
  featuredLiveMatch,
  roomParticipantsCount,
  section = 'both',
  onPreloadWorld,
  onCardClick,
}) => {
  const currentTrack = useMusicStore((s) => s.currentTrack);
  const activeRadio = useMusicStore((s) => s.activeRadio);
  const isPlaying = useMusicStore((s) => s.isPlaying);
  const likedCount = useMusicStore((s) => s.likedTracks.length);
  const togglePlayPause = useMusicStore((s) => s.togglePlayPause);
  const { orderedSlots } = useXtreamProvidersCatalog(false);
  const providersCount = orderedSlots.length > 0 ? orderedSlots.length : DEFAULT_PROVIDER_SUMMARIES.length;

  const primaryTiles: Array<{
    id: PrimaryWorldId;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    accentClass: string;
    highlightBadge?: string;
  }> = [
    {
      id: 'cine',
      title: pickLang(lang, { es: 'Cine y Series', ca: 'Cine i Sèries', en: 'Movies & TV' }),
      subtitle: pickLang(lang, {
        es: 'Estrenos, series y anime 4K',
        ca: 'Estrenes, sèries i anime 4K',
        en: 'Movies, series & anime 4K',
      }),
      icon: (
        <span className="w-9 h-9 rounded-xl bg-white/[0.08] border border-white/[0.1] text-white flex items-center justify-center shrink-0">
          <RiffanMoviesIcon size={18} animate="hover" />
        </span>
      ),
      accentClass: 'hover:border-white/25',
    },
    {
      id: 'tv',
      title: pickLang(lang, { es: 'TV en Directo', ca: 'TV en Directe', en: 'Live TV' }),
      subtitle: pickLang(lang, {
        es: 'TDT España y canales 24/7',
        ca: 'TDT Espanya i canals 24/7',
        en: 'DTT & 24/7 live channels',
      }),
      icon: (
        <span className="w-9 h-9 rounded-xl bg-sky-500/18 text-sky-300 flex items-center justify-center shrink-0">
          <RiffanChannelsIcon size={18} animate="hover" />
        </span>
      ),
      accentClass: 'hover:border-white/25',
    },
    {
      id: 'futbol',
      title: pickLang(lang, { es: 'Fútbol', ca: 'Futbol', en: 'Football', rif: 'Lkurat' }),
      subtitle:
        liveMatchesCount > 0
          ? featuredLiveMatch ||
            pickLang(lang, {
              es: `${liveMatchesCount} en directo`,
              ca: `${liveMatchesCount} en directe`,
              en: `${liveMatchesCount} live`,
            })
          : featuredLiveMatch ||
            pickLang(lang, {
              es: 'Barça, Madrid y agenda',
              ca: 'Barça, Madrid i agenda',
              en: 'Barça, Madrid & schedule',
            }),
      icon: (
        <span className="w-9 h-9 rounded-xl bg-emerald-500/18 text-emerald-300 flex items-center justify-center shrink-0">
          <RiffanFootballIcon size={18} animate="hover" />
        </span>
      ),
      accentClass: 'hover:border-white/25',
      highlightBadge:
        liveMatchesCount > 0
          ? pickLang(lang, {
              es: `${liveMatchesCount} VIVO`,
              ca: `${liveMatchesCount} DIRECTE`,
              en: `${liveMatchesCount} LIVE`,
            })
          : undefined,
    },
    {
      id: 'champions',
      title: 'Champions',
      subtitle: pickLang(lang, {
        es: 'MultiView hasta 4 partidos',
        ca: 'MultiView fins a 4 partits',
        en: 'MultiView up to 4 feeds',
      }),
      icon: (
        <span className="w-9 h-9 rounded-xl bg-sky-500/18 text-sky-300 flex items-center justify-center shrink-0">
          <Trophy className="w-4.5 h-4.5" />
        </span>
      ),
      accentClass: 'hover:border-white/25',
      highlightBadge: '4x',
    },
    {
      id: 'music',
      title: 'Riffan Music',
      subtitle:
        likedCount > 0
          ? pickLang(lang, {
              es: `Hi-Fi · ${likedCount} favoritas`,
              ca: `Hi-Fi · ${likedCount} preferides`,
              en: `Hi-Fi · ${likedCount} liked`,
            })
          : pickLang(lang, {
              es: 'Hi-Fi, letras y radios',
              ca: 'Hi-Fi, lletres i ràdios',
              en: 'Hi-Fi, lyrics & radio',
            }),
      icon: <RiffanMusicLogo variant="mark" size={36} frameStyle="obsidian" />,
      accentClass: 'hover:border-white/25',
    },
    {
      id: 'sala',
      title: pickLang(lang, { es: 'Sala', ca: 'Sala', en: 'Watch Party' }),
      subtitle:
        sessionMode === 'solo'
          ? pickLang(lang, {
              es: 'Ver sincronizado con amigos',
              ca: 'Veure sincronitzat amb amics',
              en: 'Watch in sync together',
            })
          : pickLang(lang, {
              es: `${roomParticipantsCount > 0 ? roomParticipantsCount : 1} conectados · Chat y voz`,
              ca: `${roomParticipantsCount > 0 ? roomParticipantsCount : 1} connectats · Xat i veu`,
              en: `${roomParticipantsCount > 0 ? roomParticipantsCount : 1} online · Chat & voice`,
            }),
      icon: (
        <span className="w-9 h-9 rounded-xl bg-white/[0.08] border border-white/[0.1] text-zinc-100 flex items-center justify-center shrink-0">
          <RiffanUsersIcon size={18} animate="hover" />
        </span>
      ),
      accentClass: 'hover:border-white/25',
    },
    {
      id: 'juegos',
      title: pickLang(lang, { es: 'Juegos', ca: 'Jocs', en: 'Games' }),
      subtitle: pickLang(lang, {
        es: 'Billar, Parchís, UNO y más',
        ca: 'Billar, Parxís, UNO i més',
        en: 'Pool, Parchís, UNO & more',
      }),
      icon: (
        <span className="w-9 h-9 rounded-xl bg-white/[0.08] border border-white/[0.1] text-zinc-100 flex items-center justify-center shrink-0">
          <RiffanDiceIcon size={18} animate="hover" />
        </span>
      ),
      accentClass: 'hover:border-white/25',
    },
    {
      id: 'cinestudio',
      title: 'CineStudio Pro',
      subtitle: pickLang(lang, {
        es: 'Editor de resúmenes de cine MP4',
        ca: 'Editor de resums de cine MP4',
        en: 'Pro movie recap NLE editor',
      }),
      icon: (
        <span className="w-9 h-9 rounded-xl bg-[#9146FF]/18 text-[#C4B5FD] flex items-center justify-center shrink-0">
          <Clapperboard className="w-4 h-4" />
        </span>
      ),
      accentClass: 'hover:border-[#9146FF]/50',
    },
    {
      id: 'moneyprinter',
      title: 'MoneyPrinter Turbo',
      subtitle: pickLang(lang, {
        es: 'Shorts 1 clic con IA y stock gratis',
        ca: 'Shorts 1 clic amb IA i stock gratuït',
        en: '1-click shorts with free AI & stock',
      }),
      icon: (
        <span className="w-9 h-9 rounded-xl bg-lime-500/15 text-lime-300 flex items-center justify-center shrink-0">
          <Clapperboard className="w-4 h-4" />
        </span>
      ),
      accentClass: 'hover:border-lime-400/50',
    },
    {
      id: 'cinetic',
      title: 'Cinetic Studio',
      subtitle: pickLang(lang, {
        es: 'Idea → animación IA, música y código editable',
        ca: 'Idea → animació IA, música i codi editable',
        en: 'Idea → AI animation, music & editable code',
      }),
      icon: (
        <span className="w-9 h-9 rounded-xl bg-violet-500/15 text-violet-300 flex items-center justify-center shrink-0">
          <Clapperboard className="w-4 h-4" />
        </span>
      ),
      accentClass: 'hover:border-violet-400/50',
    },
    {
      id: 'reelsstudio',
      title: 'ReelsStudio',
      subtitle: pickLang(lang, {
        es: 'Reels 9:16 con HyperFrames + Whisper',
        ca: 'Reels 9:16 amb HyperFrames + Whisper',
        en: '9:16 reels with HyperFrames + Whisper',
      }),
      icon: (
        <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-300 flex items-center justify-center shrink-0">
          <Clapperboard className="w-4 h-4" />
        </span>
      ),
      accentClass: 'hover:border-emerald-400/50',
    },
  ];

  const platformTiles: Array<{
    id: PrimaryWorldId;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    accentBorder: string;
  }> = [
    {
      id: 'movistardazn',
      title: 'DAZN & Movistar+',
      subtitle: pickLang(lang, {
        es: 'Deporte en vivo y Originales M+',
        ca: 'Esport en directe i Originals M+',
        en: 'Live sports & M+ Originals',
      }),
      icon: (
        <span className="w-9 h-9 rounded-xl bg-[#00A9E0]/15 text-[var(--accent-cyan)] flex items-center justify-center shrink-0">
          <Trophy className="w-4 h-4" />
        </span>
      ),
      accentBorder: 'hover:border-[#00A9E0]/50',
    },
    {
      id: 'atresplayer',
      title: 'Atresmedia',
      subtitle: pickLang(lang, {
        es: 'Antena 3, laSexta y programas',
        ca: 'Antena 3, laSexta i programes',
        en: 'Antena 3, laSexta & shows',
      }),
      icon: (
        <span className="w-9 h-9 rounded-xl bg-[#FF5E1A]/15 text-[#FF7A3D] flex items-center justify-center shrink-0">
          <Tv className="w-4 h-4" />
        </span>
      ),
      accentBorder: 'hover:border-[#FF5E1A]/50',
    },
    {
      id: 'belix',
      title: 'Belix TV',
      subtitle: pickLang(lang, {
        es: 'Parrilla y directos',
        ca: 'Graella i directes',
        en: 'Lineup & live feeds',
      }),
      icon: (
        <span className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-300 flex items-center justify-center shrink-0">
          <Server className="w-4 h-4" />
        </span>
      ),
      accentBorder: 'hover:border-rose-400/50',
    },
    {
      id: 'hktw',
      title: 'Hong Kong · Taiwán',
      subtitle: pickLang(lang, {
        es: 'ELTA Sports, beIN HK y TV HK/TW',
        ca: 'ELTA Sports, beIN HK i TV HK/TW',
        en: 'ELTA Sports, beIN HK & HK/TW TV',
        zh: '香港 · 台湾体育及综合',
      }),
      icon: (
        <span className="w-9 h-9 rounded-xl bg-teal-500/15 text-teal-300 flex items-center justify-center shrink-0">
          <Globe className="w-4 h-4" />
        </span>
      ),
      accentBorder: 'hover:border-teal-400/50',
    },
    {
      id: 'china',
      title: pickLang(lang, {
        es: 'China TV',
        ca: 'Xina TV',
        en: 'China TV',
        zh: '中国频道 · CCTV',
      }),
      subtitle: pickLang(lang, {
        es: 'CCTV-5, Migu, deportes y 卫视',
        ca: 'CCTV-5, Migu, esports i 卫视',
        en: 'CCTV-5, Migu, sports & TV',
        zh: '央视体育 · 卫视直播 · 体育赛事',
      }),
      icon: (
        <span className="w-9 h-9 rounded-xl bg-red-500/15 text-red-300 flex items-center justify-center shrink-0">
          <Tv className="w-4 h-4" />
        </span>
      ),
      accentBorder: 'hover:border-red-400/50',
    },
    {
      id: 'server',
      title: pickLang(lang, {
        es: 'Catálogo Total',
        ca: 'Catàleg Total',
        en: 'All Servers',
        zh: '全部服务器',
      }),
      subtitle: pickLang(lang, {
        es: `${providersCount} servidores verificados HD y 4K`,
        ca: `${providersCount} servidors verificats HD i 4K`,
        en: `${providersCount} verified HD & 4K servers`,
        zh: `${providersCount} 个已验证片源服务器`,
      }),
      icon: (
        <span className="w-9 h-9 rounded-xl bg-white/[0.08] border border-white/[0.1] text-zinc-100 flex items-center justify-center shrink-0">
          <Server className="w-4 h-4" />
        </span>
      ),
      accentBorder: 'hover:border-white/30',
    },
  ];

  const activeTitle = activeRadio ? activeRadio.name : currentTrack?.title || '';
  const activeSubtitle = activeRadio
    ? `${activeRadio.country} · FM 24/7`
    : currentTrack?.artist.name || '';
  const activeCover = activeRadio
    ? activeRadio.favicon
    : currentTrack?.album.coverXl || currentTrack?.album.cover || '';

  const showWorlds = section === 'worlds' || section === 'both';
  const showPlatforms = section === 'platforms' || section === 'both';

  return (
    <div className="space-y-5">
      {/* ACTIVE RIFFAN MUSIC NOW PLAYING BAR */}
      {showWorlds && (currentTrack || activeRadio) && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.14 }}
          className="flex items-center justify-between gap-3 p-2.5 sm:p-3 rounded-lg bg-white/[0.04] border border-white/[0.08] shadow-[0_12px_32px_rgba(0,0,0,0.4)]"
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
              className="w-11 h-11 rounded-xl object-cover shrink-0 border border-white/10"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-sky-400 leading-tight">
                {pickLang(lang, {
                  es: 'Sonando ahora · Riffan Music',
                  ca: 'Sonant ara · Riffan Music',
                  en: 'Now playing · Riffan Music',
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
              className="w-10 h-10 rounded-full rtv-cta-primary flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={(e) => onCardClick('music', e)}
              className="hidden sm:inline-flex min-h-10 px-3.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-zinc-100 items-center gap-1 cursor-pointer transition-colors"
            >
              <span>
                {pickLang(lang, {
                  es: 'Abrir Música',
                  ca: 'Obrir Música',
                  en: 'Open Music',
                })}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
            </button>
          </div>
        </motion.div>
      )}

      {/* SECTION 1: SLEEK HORIZONTAL WORLDS DOCK (NO VERTICAL GREY WALL ON MOBILE) */}
      {showWorlds && (
        <section aria-label="Explorar mundos">
          <div className="streamvid-rail md:grid md:grid-cols-4 md:overflow-visible no-scrollbar">
            {primaryTiles.map((tile) => {
              const isRecent = lastUsedWorld === tile.id;
              return (
                <button
                  key={tile.id}
                  type="button"
                  data-tv-focusable="true"
                  onPointerEnter={() => onPreloadWorld?.(tile.id)}
                  onTouchStart={() => onPreloadWorld?.(tile.id)}
                  onClick={(e) => onCardClick(tile.id, e)}
                  className={`scroll-snap-item rtv-contain-card group flex items-center gap-3 min-w-[205px] md:min-w-0 min-h-[60px] px-3 py-2.5 rounded-lg bg-[#08080C] hover:bg-[#11111A] border border-white/[0.08] ${tile.accentClass} text-left cursor-pointer active:scale-[0.98] transition-all tv-focus-ring shrink-0`}
                >
                  {tile.icon}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-display font-bold text-xs sm:text-[13px] text-white truncate">
                        {tile.title}
                      </span>
                      {tile.highlightBadge ? (
                        <span className="text-[10px] font-bold text-rose-400 shrink-0 tabular-nums">
                          {tile.highlightBadge}
                        </span>
                      ) : isRecent ? (
                        <span className="text-[10px] font-semibold text-zinc-400 shrink-0">
                          •
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-zinc-400 truncate mt-0.5">{tile.subtitle}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* SECTION 2: CANALES Y PLATAFORMAS (COMPACT RAIL ON MOBILE, CLEAN GRID ON DESKTOP) */}
      {showPlatforms && (
        <section className="space-y-2.5">
          <h2 className="font-display font-bold text-sm sm:text-base text-white tracking-tight px-0.5">
            {pickLang(lang, {
              es: 'Canales y Plataformas',
              ca: 'Canals i Plataformes',
              en: 'Channels & Platforms',
            })}
          </h2>

          <div className="streamvid-rail sm:grid sm:grid-cols-3 lg:grid-cols-4 sm:overflow-visible no-scrollbar">
            {platformTiles.map((tile) => (
              <button
                key={tile.id}
                type="button"
                data-tv-focusable="true"
                onPointerEnter={() => onPreloadWorld?.(tile.id)}
                onTouchStart={() => onPreloadWorld?.(tile.id)}
                onClick={(e) => onCardClick(tile.id, e)}
                className={`scroll-snap-item rtv-contain-card group flex items-center gap-2.5 min-w-[186px] sm:min-w-0 min-h-[56px] p-2.5 rounded-lg bg-[#08080C] hover:bg-[#11111A] border border-white/[0.08] ${tile.accentBorder} text-left cursor-pointer active:scale-97 transition-all tv-focus-ring shrink-0`}
              >
                {tile.icon}
                <div className="min-w-0 flex-1">
                  <p className="font-display font-bold text-xs sm:text-[13px] text-white truncate">
                    {tile.title}
                  </p>
                  <p className="text-[11px] text-zinc-400 truncate mt-0.5">{tile.subtitle}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
});
EntryHomeBentoGrid.displayName = 'EntryHomeBentoGrid';
