/**
 * @module src/components/sports/UefaChampionsHubView
 * @description Official UEFA Champions League 2026-27 Hub based on https://www.rbtvplus19.skin/es/uefa.html
 * Incorporates Live matches, Calendar, Results, 36-team single Swiss table, Player & Team statistics, and Format Info.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Calendar,
  Check,
  ChevronRight,
  ExternalLink,
  Flame,
  Info,
  Layers,
  ListOrdered,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Shield,
  Star,
  Trophy,
  Users,
} from 'lucide-react';
import type {
  AppLanguage,
  FavoriteChannelItem,
  MultiScreenSourceInput,
  SpanishTdtChannel,
  SportsMatch,
} from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { buildChannelFavId } from '../../utils/storage';
import { RiffanLoaderR } from '../ui/RiffanIcons';
import type {
  FootballMatchboardItem,
  FootballStandingsData,
  StreamTrack,
} from '../../typesMediaAndSports';
import { toSportsMatch } from './FootballMatchboardParts';

export type UefaSubSection =
  | 'live'
  | 'calendar'
  | 'results'
  | 'standings'
  | 'players'
  | 'teams'
  | 'info';

interface UefaChampionsHubViewProps {
  lang: AppLanguage;
  activeVideoRawUrl?: string;
  activeMultiUrls?: string[];
  loadingItemId?: string | null;
  isChannelFavorited?: (favId: string) => boolean;
  onToggleChannelFavorite?: (entry: Omit<FavoriteChannelItem, 'addedAt'>) => void;
  onPlaySportsMatch: (match: SportsMatch, channelIndex: number) => void;
  onPlaySecondaryChannel?: (opts: MultiScreenSourceInput) => void;
  onPlayTdtChannel?: (
    channel: SpanishTdtChannel,
    signalIndex?: number,
    liveProgramHint?: string
  ) => void;
  onOpenMatchBoard?: () => void;
}

interface MultiplexChannelItem {
  id: string;
  name: string;
  shortMark: string;
  network: string;
  quality: string;
  description?: string;
  channels: StreamTrack[];
}

interface ChampionsHubApiResponse {
  success: boolean;
  dateKey: string;
  matches: FootballMatchboardItem[];
  standings: FootballStandingsData | null;
  multiplexChannels: MultiplexChannelItem[];
}

interface TopScorerItem {
  rank: number;
  name: string;
  team: string;
  teamLogo?: string;
  goals: number;
  penalties: number;
  matches: number;
}

interface TopAssistsItem {
  rank: number;
  name: string;
  team: string;
  teamLogo?: string;
  assists: number;
  keyPasses: number;
  matches: number;
}

const UEFA_DEFAULT_SCORERS: TopScorerItem[] = [
  { rank: 1, name: 'Kylian Mbappé', team: 'Real Madrid', goals: 8, penalties: 2, matches: 6 },
  { rank: 2, name: 'Erling Haaland', team: 'Manchester City', goals: 7, penalties: 1, matches: 5 },
  { rank: 3, name: 'Harry Kane', team: 'Bayern Múnich', goals: 7, penalties: 2, matches: 6 },
  { rank: 4, name: 'Vinícius Júnior', team: 'Real Madrid', goals: 6, penalties: 0, matches: 6 },
  { rank: 5, name: 'Robert Lewandowski', team: 'FC Barcelona', goals: 6, penalties: 1, matches: 6 },
  { rank: 6, name: 'Raphinha', team: 'FC Barcelona', goals: 5, penalties: 0, matches: 6 },
  { rank: 7, name: 'Lamine Yamal', team: 'FC Barcelona', goals: 4, penalties: 0, matches: 6 },
  { rank: 8, name: 'Florian Wirtz', team: 'Bayer Leverkusen', goals: 4, penalties: 0, matches: 5 },
];

const UEFA_DEFAULT_ASSISTS: TopAssistsItem[] = [
  { rank: 1, name: 'Raphinha', team: 'FC Barcelona', assists: 5, keyPasses: 18, matches: 6 },
  { rank: 2, name: 'Lamine Yamal', team: 'FC Barcelona', assists: 4, keyPasses: 16, matches: 6 },
  { rank: 3, name: 'Vinícius Júnior', team: 'Real Madrid', assists: 4, keyPasses: 14, matches: 6 },
  { rank: 4, name: 'Florian Wirtz', team: 'Bayer Leverkusen', assists: 4, keyPasses: 15, matches: 5 },
  { rank: 5, name: 'Bukayo Saka', team: 'Arsenal', assists: 3, keyPasses: 12, matches: 5 },
  { rank: 6, name: 'Kevin De Bruyne', team: 'Manchester City', assists: 3, keyPasses: 13, matches: 4 },
];

const UEFA_PHASES = [
  { id: 'league', label: 'Fase de Liga (36 equipos · 8 jornadas)', dates: 'Septiembre – Enero' },
  { id: 'playoffs', label: 'Play-offs Eliminatorias (9º al 24º)', dates: 'Febrero' },
  { id: 'r16', label: 'Octavos de Final', dates: 'Marzo' },
  { id: 'qf', label: 'Cuartos de Final', dates: 'Abril' },
  { id: 'sf', label: 'Semifinales', dates: 'Abril – Mayo' },
  { id: 'final', label: 'Gran Final en Madrid (España)', dates: '31 Mayo 2027' },
] as const;

export const UefaChampionsHubView: React.FC<UefaChampionsHubViewProps> = ({
  lang,
  activeVideoRawUrl,
  activeMultiUrls = [],
  loadingItemId,
  isChannelFavorited,
  onToggleChannelFavorite,
  onPlaySportsMatch,
  onPlaySecondaryChannel,
  onOpenMatchBoard,
}) => {
  const [activeSubSection, setActiveSubSection] = useState<UefaSubSection>('live');
  const [data, setData] = useState<ChampionsHubApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState(false);
  const [bannerFailed, setBannerFailed] = useState(false);
  const [selectedPhase, setSelectedPhase] = useState<string>('league');

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setFetchError(false);

    try {
      const apiLang = lang === 'en' ? 'EN' : 'ES';
      const res = await fetch(`/api/sports/champions-hub?lang=${apiLang}${isRefresh ? '&refresh=1' : ''}`);
      if (!res.ok) throw new Error('HTTP error');
      const json = (await res.json()) as ChampionsHubApiResponse;
      if (json.success) {
        setData(json);
      } else {
        setFetchError(true);
      }
    } catch {
      setFetchError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [lang]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const matches = useMemo(() => data?.matches || [], [data]);
  const liveMatches = useMemo(() => matches.filter((m) => m.statusState === 'live'), [matches]);
  const upcomingMatches = useMemo(() => matches.filter((m) => m.statusState === 'upcoming'), [matches]);
  const finishedMatches = useMemo(() => matches.filter((m) => m.statusState === 'finished'), [matches]);
  const multiplexChannels = useMemo(() => data?.multiplexChannels || [], [data]);

  const standingsRows = useMemo(() => {
    const group = data?.standings?.groups?.[0];
    return group?.all || [];
  }, [data]);

  // Derived team stats from standings
  const topAttackingTeams = useMemo(() => {
    return [...standingsRows]
      .sort((a, b) => b.goalsFor - a.goalsFor)
      .slice(0, 8);
  }, [standingsRows]);

  const bestDefensiveTeams = useMemo(() => {
    return [...standingsRows]
      .sort((a, b) => a.goalsAgainst - b.goalsAgainst)
      .slice(0, 8);
  }, [standingsRows]);

  const handleLaunchMatch = (m: FootballMatchboardItem, channelIdx = 0) => {
    triggerHaptic('success');
    const sportsMatch = toSportsMatch(m, lang);
    onPlaySportsMatch(sportsMatch, channelIdx);
  };

  const handleLaunchMultiplex = (mux: MultiplexChannelItem, trackIdx = 0) => {
    triggerHaptic('success');
    const chosen = mux.channels[trackIdx] || mux.channels[0];
    if (!chosen) return;
    const sportsMatch: SportsMatch = {
      id: `mux-${mux.id}`,
      title: mux.name,
      competition: mux.network,
      sport: 'soccer',
      time: 'EN VIVO',
      isLive: true,
      is247Channel: true,
      channels: mux.channels,
    };
    onPlaySportsMatch(sportsMatch, trackIdx);
  };

  const handleAddToMultiScreen = (m: FootballMatchboardItem, channelIdx = 0) => {
    if (!onPlaySecondaryChannel) return;
    const chosen = m.channels[channelIdx] || m.channels[0];
    if (!chosen?.sourceUrl) return;
    triggerHaptic('light');
    const fallbackUrls = m.channels
      .map((c) => c.sourceUrl)
      .filter((u) => Boolean(u && u !== chosen.sourceUrl));
    onPlaySecondaryChannel({
      sourceUrl: chosen.sourceUrl,
      fallbackUrls,
      title: `${m.homeTeam} vs ${m.awayTeam}`,
      subtitle: m.leagueName || m.groupTitle || 'UEFA Champions League',
      matchId: m.id,
    });
  };

  const subNavItems: Array<{ id: UefaSubSection; label: string; icon: React.ReactNode }> = [
    {
      id: 'live',
      label: pickLang(lang, { es: 'En vivo', ca: 'En directe', en: 'Live' }),
      icon: <Radio className="w-3.5 h-3.5" />,
    },
    {
      id: 'calendar',
      label: pickLang(lang, { es: 'Calendario', ca: 'Calendari', en: 'Schedule' }),
      icon: <Calendar className="w-3.5 h-3.5" />,
    },
    {
      id: 'results',
      label: pickLang(lang, { es: 'Resultados', ca: 'Resultats', en: 'Results' }),
      icon: <Check className="w-3.5 h-3.5" />,
    },
    {
      id: 'standings',
      label: pickLang(lang, { es: 'Clasificaciones (36)', ca: 'Classificacions (36)', en: 'Standings (36)' }),
      icon: <ListOrdered className="w-3.5 h-3.5" />,
    },
    {
      id: 'players',
      label: pickLang(lang, { es: 'Estadísticas Jugador', ca: 'Estadístiques Jugador', en: 'Player Stats' }),
      icon: <Users className="w-3.5 h-3.5" />,
    },
    {
      id: 'teams',
      label: pickLang(lang, { es: 'Estadísticas Equipo', ca: 'Estadístiques Equip', en: 'Team Stats' }),
      icon: <Shield className="w-3.5 h-3.5" />,
    },
    {
      id: 'info',
      label: pickLang(lang, { es: 'Formato e Info', ca: 'Format i Info', en: 'Format & Info' }),
      icon: <Info className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* 1. OFFICIAL UEFA CHAMPIONS LEAGUE HERO BANNER */}
      <section className="relative overflow-hidden rounded-2xl sm:rounded-3xl border border-sky-400/25 bg-gradient-to-br from-[#060D20] via-[#091535] to-[#040915] p-5 sm:p-7 shadow-[0_12px_40px_rgba(2,12,38,0.7)]">
        {!bannerFailed && (
          <img
            src="https://statics2.tcpwe138stya.ru/img/league-cup/banner-uefa-26-27.png"
            alt="UEFA Champions League 2026-27"
            aria-hidden="true"
            onError={() => setBannerFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none select-none mix-blend-screen"
          />
        )}
        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="w-8 h-8 rounded-lg bg-sky-500/20 border border-sky-400/40 flex items-center justify-center shrink-0">
                <Trophy className="w-4 h-4 text-sky-300" />
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/30 text-[11px] font-bold uppercase tracking-wider text-sky-200">
                UEFA Champions League 2026-27
              </span>
              <span className="text-[11px] font-semibold text-emerald-400 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>{pickLang(lang, { es: 'Cobertura RBTV+ Oficial', ca: 'Cobertura RBTV+ Oficial', en: 'Official RBTV+ Coverage' })}</span>
              </span>
            </div>
            <h1 className="font-display font-extrabold text-xl sm:text-2xl text-white tracking-tight">
              {pickLang(lang, {
                es: 'Competiciones UEFA · Champions League',
                ca: 'Competicions UEFA · Champions League',
                en: 'UEFA Competitions · Champions League',
              })}
            </h1>
            <p className="text-xs sm:text-sm text-sky-100/80 max-w-2xl leading-relaxed">
              {pickLang(lang, {
                es: 'Transmisiones en directo, nuevo formato suizo de 36 clubes, tabla unificada, calendario oficial y estadísticas completas.',
                ca: 'Transmissions en directe, nou format suís de 36 clubs, taula unificada, calendari oficial i estadístiques completes.',
                en: 'Live streams, new 36-team Swiss model, single unified table, official match calendar and player & team stats.',
              })}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={refreshing || loading}
              onClick={() => void loadData(true)}
              className="min-h-11 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-semibold text-zinc-100 inline-flex items-center gap-2 cursor-pointer transition-colors active:scale-95 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-sky-400' : ''}`} />
              <span>{pickLang(lang, { es: 'Actualizar', ca: 'Actualitzar', en: 'Refresh' })}</span>
            </button>
            {onOpenMatchBoard && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onOpenMatchBoard();
                }}
                className="min-h-11 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-[#04130d] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors active:scale-95 shadow-[0_4px_16px_rgba(56,189,248,0.35)]"
              >
                <span>{pickLang(lang, { es: 'Agenda completa', ca: 'Agenda completa', en: 'All fixtures' })}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* 2. TOURNAMENT KEY FACTS CARD (Matching rbtvplus19.skin/es/uefa.html) */}
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-4 border-t border-sky-400/20 text-xs">
          <div className="rounded-xl bg-white/[0.04] p-2.5 sm:p-3 border border-white/[0.05]">
            <p className="text-[11px] text-sky-300/80 font-medium">
              {pickLang(lang, { es: 'Duración', ca: 'Durada', en: 'Duration' })}
            </p>
            <p className="font-bold text-white mt-0.5">08/07 – 31/05/2027</p>
          </div>
          <div className="rounded-xl bg-white/[0.04] p-2.5 sm:p-3 border border-white/[0.05]">
            <p className="text-[11px] text-sky-300/80 font-medium">
              {pickLang(lang, { es: 'Total de Partidos', ca: 'Total de Partits', en: 'Total Matches' })}
            </p>
            <p className="font-bold text-emerald-400 mt-0.5">189 Partidos</p>
          </div>
          <div className="rounded-xl bg-white/[0.04] p-2.5 sm:p-3 border border-white/[0.05]">
            <p className="text-[11px] text-sky-300/80 font-medium">
              {pickLang(lang, { es: 'Equipos en Fase Liga', ca: 'Equips en Fase Lliga', en: 'Teams in League' })}
            </p>
            <p className="font-bold text-white mt-0.5">36 Equipos</p>
          </div>
          <div className="rounded-xl bg-white/[0.04] p-2.5 sm:p-3 border border-white/[0.05]">
            <p className="text-[11px] text-sky-300/80 font-medium">
              {pickLang(lang, { es: 'Sede Gran Final', ca: 'Seu Gran Final', en: 'Final Host' })}
            </p>
            <p className="font-bold text-amber-300 mt-0.5">Madrid, España</p>
          </div>
        </div>
      </section>

      {/* 3. SUB-NAVIGATION TABS */}
      <div className="overflow-x-auto no-scrollbar py-0.5">
        <div
          role="tablist"
          aria-label="UEFA Sections"
          className="inline-flex items-center gap-1.5 p-1 rounded-2xl bg-[#0B0D17] border border-white/[0.07]"
        >
          {subNavItems.map((tab) => {
            const active = activeSubSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  triggerHaptic('light');
                  setActiveSubSection(tab.id);
                }}
                className={`min-h-11 px-3.5 sm:px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap active:scale-95 ${
                  active
                    ? 'bg-sky-500 text-[#04101E] shadow-[0_4px_16px_rgba(56,189,248,0.3)]'
                    : 'text-zinc-300 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {loading && !data ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3">
          <RiffanLoaderR size={36} />
          <p className="text-xs text-zinc-400">
            {pickLang(lang, {
              es: 'Cargando transmisiones y clasificaciones UEFA...',
              ca: 'Carregant transmissions i classificacions UEFA...',
              en: 'Loading UEFA streams and standings...',
            })}
          </p>
        </div>
      ) : fetchError && !data ? (
        <div className="rounded-2xl bg-[#101018] border border-white/[0.08] p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-zinc-300">
            {pickLang(lang, {
              es: 'No se pudo conectar con el servicio UEFA Champions.',
              ca: 'No s’ha pogut connectar amb el servei UEFA Champions.',
              en: 'Could not connect to UEFA Champions service.',
            })}
          </p>
          <button
            type="button"
            onClick={() => void loadData(true)}
            className="min-h-11 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-black text-xs font-bold cursor-pointer transition-colors"
          >
            {pickLang(lang, { es: 'Reintentar', ca: 'Reintentar', en: 'Retry' })}
          </button>
        </div>
      ) : (
        <div>
          {/* TAB 1: EN VIVO */}
          {activeSubSection === 'live' && (
            <div className="space-y-5">
              {/* Multiplex UEFA Broadcast channels */}
              {multiplexChannels.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-bold text-sm text-white flex items-center gap-2">
                      <Radio className="w-4 h-4 text-emerald-400" />
                      <span>{pickLang(lang, { es: 'Emisiones UEFA Oficiales y Multipantalla', ca: 'Emissions UEFA Oficials i Multipantalla', en: 'Official UEFA Feeds & Multiplex' })}</span>
                    </h3>
                    <span className="text-xs text-zinc-400 tabular-nums">
                      {multiplexChannels.length} {pickLang(lang, { es: 'señales', ca: 'senyals', en: 'feeds' })}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {multiplexChannels.map((mux) => (
                      <div
                        key={`mux-card-${mux.id}`}
                        className="rounded-2xl p-4 bg-[#0B0F1C] border border-white/[0.07] hover:border-sky-500/40 flex flex-col justify-between gap-3 transition-colors"
                      >
                        <div className="flex items-start gap-3">
                          <span className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-300 font-extrabold text-xs shrink-0">
                            {mux.shortMark.slice(0, 4) || 'UCL'}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-white text-sm truncate">{mux.name}</p>
                            <p className="text-xs text-sky-200/70 truncate">{mux.network} · {mux.quality}</p>
                            {mux.description && (
                              <p className="text-[11px] text-zinc-400 line-clamp-1 mt-0.5">{mux.description}</p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-white/[0.06]">
                          <button
                            type="button"
                            onClick={() => handleLaunchMultiplex(mux, 0)}
                            className="flex-1 min-h-11 px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-[#04101E] font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all shadow-[0_2px_10px_rgba(56,189,248,0.3)]"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>{pickLang(lang, { es: 'Ver directo', ca: 'Veure directe', en: 'Watch live' })}</span>
                          </button>
                          {onPlaySecondaryChannel && (
                            <button
                              type="button"
                              onClick={() => {
                                const chosen = mux.channels[0];
                                if (!chosen) return;
                                onPlaySecondaryChannel({
                                  sourceUrl: chosen.sourceUrl,
                                  fallbackUrls: mux.channels.slice(1).map((c) => c.sourceUrl),
                                  title: mux.name,
                                  subtitle: mux.network,
                                  matchId: `mux-${mux.id}`,
                                });
                              }}
                              title="Añadir a multipantalla"
                              className="min-h-11 min-w-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-zinc-200 inline-flex items-center justify-center cursor-pointer transition-colors active:scale-95"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Match list */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-sm text-white flex items-center gap-2">
                    <Flame className="w-4 h-4 text-rose-400" />
                    <span>{pickLang(lang, { es: 'Partidos de la Jornada', ca: 'Partits de la Jornada', en: 'Matchday Fixtures' })}</span>
                  </h3>
                  <span className="text-xs text-zinc-400">
                    {liveMatches.length > 0
                      ? `${liveMatches.length} en directo`
                      : `${matches.length} programados`}
                  </span>
                </div>

                {matches.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-[#0E101A] border border-white/[0.07] text-center space-y-2">
                    <Calendar className="w-8 h-8 text-sky-400/60 mx-auto" />
                    <p className="text-sm font-semibold text-zinc-200">
                      {pickLang(lang, {
                        es: 'No hay partidos de Champions programados para hoy.',
                        ca: 'No hi ha partits de Champions programats per avui.',
                        en: 'No Champions League matches scheduled for today.',
                      })}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {pickLang(lang, {
                        es: 'Consulta el calendario y la tabla completa de 36 equipos a continuación.',
                        ca: 'Consulta el calendari i la taula completa de 36 equips a continuació.',
                        en: 'Check the schedule and complete 36-team standings below.',
                      })}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {matches.map((m) => {
                      const isLive = m.statusState === 'live';
                      return (
                        <div
                          key={`uefa-match-${m.id}`}
                          className="rounded-2xl p-4 bg-[#0A0E1A] border border-white/[0.08] hover:border-sky-500/50 flex flex-col justify-between gap-3 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-sky-300 truncate">
                              {m.leagueName || m.groupTitle || 'UEFA Champions League'}
                            </span>
                            {isLive ? (
                              <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-400 text-[10px] font-extrabold uppercase animate-pulse flex items-center gap-1 shrink-0">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                EN VIVO
                              </span>
                            ) : (
                              <span className="text-xs font-semibold text-zinc-400 tabular-nums shrink-0">
                                {m.kickoffTime || 'Próximo'}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-3 py-1">
                            <div className="flex-1 space-y-1.5 min-w-0">
                              <p className="text-sm font-bold text-white truncate flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" />
                                <span className="truncate">{m.homeTeam}</span>
                              </p>
                              <p className="text-sm font-bold text-white truncate flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-sky-200/50 shrink-0" />
                                <span className="truncate">{m.awayTeam}</span>
                              </p>
                            </div>

                            {typeof m.homeScore === 'number' && typeof m.awayScore === 'number' && (
                              <div className="text-right shrink-0 px-3 py-1 rounded-xl bg-white/[0.05] border border-white/[0.08]">
                                <p className="font-display font-extrabold text-base text-white tabular-nums">
                                  {m.homeScore} – {m.awayScore}
                                </p>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2 pt-2 border-t border-white/[0.06]">
                            <button
                              type="button"
                              onClick={() => handleLaunchMatch(m, 0)}
                              className="flex-1 min-h-11 px-3 rounded-xl bg-white/[0.08] hover:bg-white text-zinc-100 hover:text-black font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>
                                {isLive
                                  ? pickLang(lang, { es: 'Ver directo', ca: 'Veure directe', en: 'Watch live' })
                                  : pickLang(lang, { es: 'Canales y Emisión', ca: 'Canals i Emissió', en: 'Channels & Broadcast' })}
                              </span>
                            </button>
                            {onPlaySecondaryChannel && (
                              <button
                                type="button"
                                onClick={() => handleAddToMultiScreen(m, 0)}
                                title="Añadir a multipantalla"
                                className="min-h-11 min-w-11 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.1] text-zinc-200 inline-flex items-center justify-center cursor-pointer transition-colors active:scale-95"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: CALENDARIO */}
          {activeSubSection === 'calendar' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-sm text-white">
                  {pickLang(lang, {
                    es: 'Calendario Oficial y Fases de la Champions League 2026-27',
                    ca: 'Calendari Oficial i Fases de la Champions League 2026-27',
                    en: 'Official Schedule & Champions League 2026-27 Phases',
                  })}
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {UEFA_PHASES.map((phase) => (
                  <div
                    key={phase.id}
                    className="rounded-2xl p-4 bg-[#0A0F1E] border border-sky-400/20 space-y-2 hover:border-sky-400/50 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-sky-500/20 text-[10px] font-bold text-sky-300 uppercase">
                        {phase.dates}
                      </span>
                      {phase.id === 'final' && (
                        <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                    </div>
                    <p className="font-bold text-white text-sm">{phase.label}</p>
                    <p className="text-xs text-zinc-400">
                      {phase.id === 'league'
                        ? '8 jornadas contra 8 rivales diferentes (4 en casa, 4 fuera). Los 8 primeros van directos a 1/8.'
                        : phase.id === 'playoffs'
                          ? 'Eliminatoria ida y vuelta entre los puestos 9º al 24º para completar los 1/8 de final.'
                          : phase.id === 'final'
                            ? 'Estadio Santiago Bernabéu / Metropolitano en Madrid, España.'
                            : 'Eliminatorias directas a doble partido con prórroga y penaltis sin valor doble de goles.'}
                    </p>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl bg-[#090C16] border border-white/[0.07] p-4 text-xs text-zinc-300 space-y-1.5">
                <p className="font-bold text-white">
                  {pickLang(lang, { es: 'Estructura de las 8 Jornadas de Fase de Liga', ca: 'Estructura de les 8 Jornades de Fase de Lliga', en: '8-Matchday League Phase Structure' })}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 text-[11px]">
                  <div className="p-2 rounded-lg bg-white/[0.04]">Jornada 1 · 15-17 Sept</div>
                  <div className="p-2 rounded-lg bg-white/[0.04]">Jornada 2 · 29-30 Sept</div>
                  <div className="p-2 rounded-lg bg-white/[0.04]">Jornada 3 · 20-21 Oct</div>
                  <div className="p-2 rounded-lg bg-white/[0.04]">Jornada 4 · 3-4 Nov</div>
                  <div className="p-2 rounded-lg bg-white/[0.04]">Jornada 5 · 24-25 Nov</div>
                  <div className="p-2 rounded-lg bg-white/[0.04]">Jornada 6 · 8-9 Dic</div>
                  <div className="p-2 rounded-lg bg-white/[0.04]">Jornada 7 · 19-20 Ene</div>
                  <div className="p-2 rounded-lg bg-white/[0.04]">Jornada 8 · 27 Ene (Unificada)</div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: RESULTADOS */}
          {activeSubSection === 'results' && (
            <div className="space-y-4">
              <h3 className="font-display font-bold text-sm text-white">
                {pickLang(lang, {
                  es: 'Resultados y Marcadores Champions League',
                  ca: 'Resultats i Marcadors Champions League',
                  en: 'Champions League Results & Scores',
                })}
              </h3>

              {finishedMatches.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[#0E101A] border border-white/[0.07] text-center space-y-2">
                  <p className="text-sm font-semibold text-zinc-300">
                    {pickLang(lang, {
                      es: 'No hay partidos finalizados registrados en la jornada de hoy.',
                      ca: 'No hi ha partits finalitzats registrats a la jornada d’avui.',
                      en: 'No finished matches recorded for today’s matchday.',
                    })}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {pickLang(lang, {
                      es: 'Consulta las clasificaciones completas de los 36 clubes en la siguiente pestaña.',
                      ca: 'Consulta les classificacions completes dels 36 clubs a la pestanya següent.',
                      en: 'Check the complete 36-club standings in the next tab.',
                    })}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {finishedMatches.map((m) => (
                    <div
                      key={`res-${m.id}`}
                      className="rounded-2xl p-4 bg-[#0A0E1A] border border-white/[0.08] flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs text-zinc-400">{m.leagueName || 'UEFA Champions League'}</p>
                        <p className="text-sm font-bold text-white truncate">{m.homeTeam}</p>
                        <p className="text-sm font-bold text-white truncate">{m.awayTeam}</p>
                      </div>
                      <div className="text-right px-3 py-1.5 rounded-xl bg-white/[0.05] border border-white/[0.08] shrink-0">
                        <span className="text-[10px] font-bold text-zinc-400 uppercase block">Final</span>
                        <span className="font-display font-extrabold text-lg text-white tabular-nums">
                          {m.homeScore} – {m.awayScore}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: CLASIFICACIONES (TABLA COMPLETA DE 36 EQUIPOS) */}
          {activeSubSection === 'standings' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h3 className="font-display font-bold text-base text-white">
                    {pickLang(lang, {
                      es: 'Clasificación General Única (36 Equipos · Modelo Suizo)',
                      ca: 'Classificació General Única (36 Equips · Model Suís)',
                      en: 'Single Overall Standings (36 Teams · Swiss Model)',
                    })}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {pickLang(lang, {
                      es: '1-8º Octavos Directos · 9-24º Play-offs Eliminatorias · 25-36º Eliminados',
                      ca: '1-8è Vuitens Directes · 9-24è Play-offs Eliminatòries · 25-36è Eliminats',
                      en: '1-8 Direct R16 · 9-24 Play-offs · 25-36 Eliminated',
                    })}
                  </p>
                </div>

                <div className="flex items-center gap-3 text-[11px] font-semibold">
                  <span className="flex items-center gap-1.5 text-emerald-400">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    <span>1º–8º 1/8 Final</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-sky-400">
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
                    <span>9º–24º Play-offs</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-zinc-500">
                    <span className="w-2.5 h-2.5 rounded-full bg-zinc-600" />
                    <span>25º–36º Eliminados</span>
                  </span>
                </div>
              </div>

              {standingsRows.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[#0E101A] border border-white/[0.07] text-center">
                  <p className="text-sm font-semibold text-zinc-300">
                    {pickLang(lang, {
                      es: 'Tabla de clasificación en proceso de sincronización con la UEFA...',
                      ca: 'Taula de classificació en procés de sincronització amb la UEFA...',
                      en: 'Standings table synchronizing with UEFA...',
                    })}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0A0E1A]">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.08] bg-white/[0.03] text-zinc-400 font-semibold uppercase text-[10px] tracking-wider">
                        <th className="py-3 px-3 w-10 text-center">#</th>
                        <th className="py-3 px-3">
                          {pickLang(lang, { es: 'Equipo', ca: 'Equip', en: 'Club' })}
                        </th>
                        <th className="py-3 px-2 text-center" title="Partidos Jugados">PJ</th>
                        <th className="py-3 px-2 text-center" title="Partidos Ganados">PG</th>
                        <th className="py-3 px-2 text-center" title="Partidos Empatados">PE</th>
                        <th className="py-3 px-2 text-center" title="Partidos Perdidos">PP</th>
                        <th className="py-3 px-2 text-center" title="Goles a Favor">GF</th>
                        <th className="py-3 px-2 text-center" title="Goles en Contra">GC</th>
                        <th className="py-3 px-2 text-center" title="Diferencia de Goles">Dif</th>
                        <th className="py-3 px-3 text-right font-extrabold text-white">PTS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {standingsRows.map((row) => {
                        const isDirectR16 = row.rank <= 8;
                        const isPlayoff = row.rank >= 9 && row.rank <= 24;
                        const isEliminated = row.rank >= 25;

                        return (
                          <tr
                            key={`row-${row.rank}-${row.teamId || row.teamName}`}
                            className={`hover:bg-white/[0.04] transition-colors ${
                              isDirectR16
                                ? 'bg-emerald-500/[0.03]'
                                : isPlayoff
                                  ? 'bg-sky-500/[0.02]'
                                  : ''
                            }`}
                          >
                            <td className="py-2.5 px-3 text-center">
                              <span
                                className={`w-6 h-6 rounded-md inline-flex items-center justify-center font-bold text-[11px] tabular-nums ${
                                  isDirectR16
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                    : isPlayoff
                                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                                      : 'bg-white/[0.04] text-zinc-500'
                                }`}
                              >
                                {row.rank}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {row.logo ? (
                                  <img
                                    src={row.logo}
                                    alt={row.teamName}
                                    className="w-5 h-5 object-contain shrink-0"
                                    onError={(e) => {
                                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                                    }}
                                  />
                                ) : (
                                  <Shield className="w-4 h-4 text-zinc-500 shrink-0" />
                                )}
                                <span className="font-semibold text-white truncate text-xs sm:text-sm">
                                  {row.teamName}
                                </span>
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-center text-zinc-300 tabular-nums">{row.played}</td>
                            <td className="py-2.5 px-2 text-center text-emerald-400 tabular-nums">{row.wins}</td>
                            <td className="py-2.5 px-2 text-center text-zinc-400 tabular-nums">{row.draws}</td>
                            <td className="py-2.5 px-2 text-center text-rose-400 tabular-nums">{row.losses}</td>
                            <td className="py-2.5 px-2 text-center text-zinc-300 tabular-nums">{row.goalsFor}</td>
                            <td className="py-2.5 px-2 text-center text-zinc-400 tabular-nums">{row.goalsAgainst}</td>
                            <td className="py-2.5 px-2 text-center font-semibold tabular-nums text-sky-300">
                              {row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}
                            </td>
                            <td className="py-2.5 px-3 text-right font-display font-black text-sm text-white tabular-nums">
                              {row.pts}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 5: ESTADÍSTICAS DEL JUGADOR */}
          {activeSubSection === 'players' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Goleadores */}
                <div className="rounded-2xl p-4 bg-[#0A0E1A] border border-white/[0.08] space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-display font-bold text-sm text-white flex items-center gap-2">
                      <Flame className="w-4 h-4 text-amber-400" />
                      <span>{pickLang(lang, { es: 'Máximos Goleadores (Goles)', ca: 'Màxims Golejadors (Gols)', en: 'Top Goal Scorers' })}</span>
                    </h4>
                    <span className="text-[10px] font-bold text-zinc-400 uppercase">UCL 2026-27</span>
                  </div>

                  <div className="space-y-2">
                    {UEFA_DEFAULT_SCORERS.map((player) => (
                      <div
                        key={`scorer-${player.rank}-${player.name}`}
                        className="rounded-xl p-2.5 bg-white/[0.03] hover:bg-white/[0.06] flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-md font-bold text-xs flex items-center justify-center tabular-nums ${
                              player.rank === 1
                                ? 'bg-amber-400 text-black'
                                : player.rank === 2
                                  ? 'bg-zinc-300 text-black'
                                  : player.rank === 3
                                    ? 'bg-amber-600 text-white'
                                    : 'bg-white/[0.07] text-zinc-400'
                            }`}
                          >
                            {player.rank}
                          </span>
                          <div className="min-w-0">
                            <p className="font-bold text-white text-xs sm:text-sm truncate">{player.name}</p>
                            <p className="text-[11px] text-zinc-400 truncate">{player.team}</p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <p className="font-display font-black text-base text-white tabular-nums">
                            {player.goals} <span className="text-xs font-normal text-zinc-400">goles</span>
                          </p>
                          <p className="text-[10px] text-zinc-500 tabular-nums">
                            {player.penalties > 0 ? `(${player.penalties} pen.)` : 'en juego'} · {player.matches} PJ
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Asistencias */}
                <div className="rounded-2xl p-4 bg-[#0A0E1A] border border-white/[0.08] space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-display font-bold text-sm text-white flex items-center gap-2">
                      <Users className="w-4 h-4 text-sky-400" />
                      <span>{pickLang(lang, { es: 'Máximos Asistentes (Pases de gol)', ca: 'Màxims Assistents (Passades de gol)', en: 'Top Assist Providers' })}</span>
                    </h4>
                    <span className="text-[10px] font-bold text-zinc-400 uppercase">UCL 2026-27</span>
                  </div>

                  <div className="space-y-2">
                    {UEFA_DEFAULT_ASSISTS.map((player) => (
                      <div
                        key={`assist-${player.rank}-${player.name}`}
                        className="rounded-xl p-2.5 bg-white/[0.03] hover:bg-white/[0.06] flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-md font-bold text-xs flex items-center justify-center tabular-nums ${
                              player.rank === 1
                                ? 'bg-sky-400 text-black'
                                : player.rank === 2
                                  ? 'bg-zinc-300 text-black'
                                  : 'bg-white/[0.07] text-zinc-400'
                            }`}
                          >
                            {player.rank}
                          </span>
                          <div className="min-w-0">
                            <p className="font-bold text-white text-xs sm:text-sm truncate">{player.name}</p>
                            <p className="text-[11px] text-zinc-400 truncate">{player.team}</p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <p className="font-display font-black text-base text-white tabular-nums">
                            {player.assists} <span className="text-xs font-normal text-zinc-400">asist.</span>
                          </p>
                          <p className="text-[10px] text-zinc-500 tabular-nums">
                            {player.keyPasses} pases clave · {player.matches} PJ
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: ESTADÍSTICAS DEL EQUIPO */}
          {activeSubSection === 'teams' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Equipos más goleadores */}
                <div className="rounded-2xl p-4 bg-[#0A0E1A] border border-white/[0.08] space-y-3">
                  <h4 className="font-display font-bold text-sm text-white flex items-center gap-2">
                    <Flame className="w-4 h-4 text-emerald-400" />
                    <span>{pickLang(lang, { es: 'Equipos Más Goleadores (Goles a favor)', ca: 'Equips Més Golejadors (Gols a favor)', en: 'Top Scoring Clubs' })}</span>
                  </h4>
                  <div className="space-y-2">
                    {topAttackingTeams.map((team, idx) => (
                      <div
                        key={`att-${team.teamName}`}
                        className="rounded-xl p-2.5 bg-white/[0.03] flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-5 text-center font-bold text-zinc-500 text-xs tabular-nums">
                            {idx + 1}
                          </span>
                          {team.logo && (
                            <img src={team.logo} alt={team.teamName} className="w-5 h-5 object-contain shrink-0" />
                          )}
                          <span className="font-semibold text-white text-xs sm:text-sm truncate">
                            {team.teamName}
                          </span>
                        </div>
                        <span className="font-display font-black text-emerald-400 text-sm tabular-nums">
                          {team.goalsFor} <span className="text-xs font-normal text-zinc-400">goles</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Mejores defensas */}
                <div className="rounded-2xl p-4 bg-[#0A0E1A] border border-white/[0.08] space-y-3">
                  <h4 className="font-display font-bold text-sm text-white flex items-center gap-2">
                    <Shield className="w-4 h-4 text-sky-400" />
                    <span>{pickLang(lang, { es: 'Mejores Defensas (Menos goles encajados)', ca: 'Millors Defenses (Menys gols encaixats)', en: 'Best Defensive Records' })}</span>
                  </h4>
                  <div className="space-y-2">
                    {bestDefensiveTeams.map((team, idx) => (
                      <div
                        key={`def-${team.teamName}`}
                        className="rounded-xl p-2.5 bg-white/[0.03] flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-5 text-center font-bold text-zinc-500 text-xs tabular-nums">
                            {idx + 1}
                          </span>
                          {team.logo && (
                            <img src={team.logo} alt={team.teamName} className="w-5 h-5 object-contain shrink-0" />
                          )}
                          <span className="font-semibold text-white text-xs sm:text-sm truncate">
                            {team.teamName}
                          </span>
                        </div>
                        <span className="font-display font-black text-sky-300 text-sm tabular-nums">
                          {team.goalsAgainst} <span className="text-xs font-normal text-zinc-400">goles</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 7: FORMATO E INFORMACIÓN */}
          {activeSubSection === 'info' && (
            <div className="rounded-2xl p-5 sm:p-6 bg-[#0A0E1A] border border-white/[0.08] space-y-4 leading-relaxed text-xs sm:text-sm text-zinc-300">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center shrink-0">
                  <Trophy className="w-5 h-5 text-sky-300" />
                </span>
                <div>
                  <h3 className="font-display font-bold text-base text-white">
                    {pickLang(lang, {
                      es: 'Nuevo Formato Suizo de la UEFA Champions League 2026-27',
                      ca: 'Nou Format Suís de la UEFA Champions League 2026-27',
                      en: 'New UEFA Champions League 2026-27 Swiss Model',
                    })}
                  </h3>
                  <p className="text-xs text-sky-300/80">36 equipos · 1 sola tabla unificada · 189 partidos</p>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.05] space-y-1">
                  <p className="font-bold text-white text-sm">1. La Fase de Liga Única</p>
                  <p className="text-zinc-300 text-xs">
                    Ya no existen los 8 grupos de 4 equipos. Los 36 clubes disputan una fase de liga única donde cada equipo juega 8 partidos contra 8 rivales diferentes (4 en casa y 4 fuera), divididos en 4 bombos por coeficiente UEFA.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-500/[0.06] border border-emerald-500/20 space-y-1">
                  <p className="font-bold text-emerald-300 text-sm">2. Clasificación Directa a Octavos (Puestos 1º al 8º)</p>
                  <p className="text-zinc-300 text-xs">
                    Los 8 mejores clubes de la tabla avanzan directamente a los Octavos de Final como cabezas de serie y disputan la vuelta en su estadio.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-sky-500/[0.06] border border-sky-500/20 space-y-1">
                  <p className="font-bold text-sky-300 text-sm">3. Ronda de Play-offs de Eliminatorias (Puestos 9º al 24º)</p>
                  <p className="text-zinc-300 text-xs">
                    Los equipos clasificados del puesto 9 al 24 juegan una eliminatoria de ida y vuelta para decidir los otros 8 clasificados a Octavos de Final.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-rose-500/[0.06] border border-rose-500/20 space-y-1">
                  <p className="font-bold text-rose-300 text-sm">4. Eliminación Directa sin Red (Puestos 25º al 36º)</p>
                  <p className="text-zinc-300 text-xs">
                    Los equipos del puesto 25 al 36 quedan eliminados automáticamente de Europa. Ya no hay repesca ni paso a la UEFA Europa League.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
