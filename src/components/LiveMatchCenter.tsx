import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Loader2,
  MapPin,
  Radio,
  RefreshCw,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  AppLanguage,
  FootballMatchDetails,
  FootballMatchLineupPlayer,
  FootballMatchShotItem,
  FootballMatchStatItem,
  StreamTrack,
} from '../types';
import { triggerHaptic } from '../utils/haptics';
import { pickLang } from '../utils/i18n';
import { resolveCanonicalMatchState, sanitizeMatchScoreValue } from '../../shared/sportsMatchState';
import { useSportsAntiSpoiler } from '../utils/sportsAntiSpoiler';
import {
  ClubLogoImg,
  LineupMetric,
  MatchCenterTab,
  StatsPeriod,
} from './liveMatch/matchCenterUtils';
import { LineupsTab } from './liveMatch/LineupsTab';
import { StatsAndShotsTab } from './liveMatch/StatsAndShotsTab';
import { CommentaryTab, EventsTab } from './liveMatch/CommentaryAndEventsTabs';
import { StandingsTab } from './liveMatch/StandingsTab';

export type { MatchCenterTab };

interface LiveMatchCenterProps {
  lang: AppLanguage;
  details: FootballMatchDetails | null;
  loading?: boolean;
  homeTeam: string;
  awayTeam: string;
  homeShort?: string;
  awayShort?: string;
  homeLogo?: string;
  awayLogo?: string;
  homeScore?: string;
  awayScore?: string;
  statusState?: 'live' | 'upcoming' | 'finished';
  statusLabel?: string;
  competition?: string;
  variant?: 'expanded' | 'docked';
  onRefresh?: () => void;
  onCloseDock?: () => void;
  defaultTab?: MatchCenterTab;
  tracks?: StreamTrack[];
  activeTrackIndex?: number;
  onSelectTrack?: (index: number) => void;
}

export const LiveMatchCenter: React.FC<LiveMatchCenterProps> = ({
  lang,
  details,
  loading = false,
  homeTeam,
  awayTeam,
  homeShort,
  awayShort,
  homeLogo,
  awayLogo,
  homeScore,
  awayScore,
  statusState,
  statusLabel,
  competition,
  variant = 'expanded',
  onRefresh,
  onCloseDock,
  defaultTab = 'lineups',
  tracks,
  activeTrackIndex,
  onSelectTrack,
}) => {
  const [activeTab, setActiveTab] = useState<MatchCenterTab>(defaultTab);
  const [lineupMetric, setLineupMetric] = useState<LineupMetric>('rating');
  const [lineupTeamView, setLineupTeamView] = useState<'both' | 'home' | 'away'>('both');
  const [statsPeriod, setStatsPeriod] = useState<StatsPeriod>('all');
  const [shotFilter, setShotFilter] = useState<'all' | 'onTarget'>('all');
  const [selectedShot, setSelectedShot] = useState<FootballMatchShotItem | null>(null);
  const [selectedPlayer, setSelectedPlayer] = useState<FootballMatchLineupPlayer | null>(null);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [antiSpoilerEnabled, toggleAntiSpoiler] = useSportsAntiSpoiler();

  const normalizeBoardScore = (raw?: string): string => {
    const clean = String(raw ?? '').trim();
    return !clean || clean === '•' || clean === '·' ? '-' : clean;
  };

  const resolvedHomeTeam = details?.homeTeam || homeTeam;
  const resolvedAwayTeam = details?.awayTeam || awayTeam;
  const candidateHomeShort = details?.homeShort || homeShort;
  const candidateAwayShort = details?.awayShort || awayShort;
  const duplicateShort = Boolean(candidateHomeShort && candidateAwayShort &&
    candidateHomeShort.toUpperCase() === candidateAwayShort.toUpperCase());
  const distinctShort = (name: string) => name.trim().split(/\s+/).pop()?.slice(0, 3).toUpperCase() || name;
  const displayHomeShort = duplicateShort ? distinctShort(resolvedHomeTeam) : candidateHomeShort;
  const displayAwayShort = duplicateShort ? distinctShort(resolvedAwayTeam) : candidateAwayShort;
  const resolvedHomeLogo = details?.homeLogo || homeLogo;
  const resolvedAwayLogo = details?.awayLogo || awayLogo;
  const canonicalDetail = resolveCanonicalMatchState({
    rawState: details?.statusState || statusState || 'upcoming',
    kickoffIso: (details as { kickoffIso?: string } | null)?.kickoffIso,
  });
  const resolvedState = canonicalDetail.statusState;
  const resolvedHomeScore = sanitizeMatchScoreValue(details?.homeScore ?? homeScore, resolvedState);
  const resolvedAwayScore = sanitizeMatchScoreValue(details?.awayScore ?? awayScore, resolvedState);
  const rawStatusLabel = String(details?.statusLabel || statusLabel || '').trim();
  const resolvedStatusLabel =
    resolvedState === 'live' && /^(?:en vivo|live)$/i.test(rawStatusLabel) ? '' : rawStatusLabel;
  const antiSpoilerActive =
    antiSpoilerEnabled && (resolvedState === 'live' || resolvedState === 'finished');

  const periodStats: FootballMatchStatItem[] = useMemo(() => {
    if (!details) return [];
    if (statsPeriod === 'firstHalf' && details.statsByPeriod?.firstHalf?.length) {
      return details.statsByPeriod.firstHalf;
    }
    if (statsPeriod === 'secondHalf' && details.statsByPeriod?.secondHalf?.length) {
      return details.statsByPeriod.secondHalf;
    }
    return details.statsByPeriod?.all?.length ? details.statsByPeriod.all : details.stats || [];
  }, [details, statsPeriod]);

  const possessionStat = useMemo(
    () => periodStats.find((s) => /posesi|possess/i.test(s.label) || /possess/i.test(s.key)),
    [periodStats]
  );

  const otherStats = useMemo(
    () =>
      periodStats.filter(
        (s) =>
          s !== possessionStat &&
          !/xG en jugada|xG a balón parado|Toques en área/i.test(s.label)
      ),
    [periodStats, possessionStat]
  );

  const shotsTotalStat = useMemo(
    () => periodStats.find((s) => s.key === 'total_shots' || /tiros totales/i.test(s.label)),
    [periodStats]
  );
  const shotsOnTargetStat = useMemo(
    () => periodStats.find((s) => s.key === 'ShotsOnTarget' || /tiros a puerta/i.test(s.label)),
    [periodStats]
  );

  const visibleShots = useMemo(() => {
    const list = details?.shotsMap || [];
    if (shotFilter === 'onTarget') return list.filter((s) => s.onTarget);
    return list;
  }, [details?.shotsMap, shotFilter]);

  const shotsWithGoalFrame = useMemo(
    () => visibleShots.filter((s) => s.onGoalShot != null),
    [visibleShots]
  );

  const hasFirstHalfStats = Boolean(details?.statsByPeriod?.firstHalf?.length);
  const hasSecondHalfStats = Boolean(details?.statsByPeriod?.secondHalf?.length);
  const hasAnyHeight = Boolean(
    details?.homeLineup?.starters.some((p) => Boolean(p.height)) ||
      details?.awayLineup?.starters.some((p) => Boolean(p.height))
  );

  return (
    <div
      data-match-center={variant}
      className={
        variant === 'docked'
          ? 'rounded-2xl bg-[#0D0D13] ring-1 ring-white/[0.06] shadow-[0_20px_52px_rgba(0,0,0,0.82)] overflow-hidden'
          : 'space-y-4'
      }
    >
      {/* Scoreboard Header */}
      {variant === 'docked' && (
        <div className="rtv-match-header px-4 py-3.5 bg-[#12121A] border-b border-white/[0.06] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {resolvedState === 'live' ? (
                <span className="inline-flex items-center gap-1.5 text-rose-400 font-bold text-xs whitespace-nowrap shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E50914] shrink-0" />
                  {pickLang(lang, { es: 'En directo', ca: 'En directe', en: 'Live' })}
                </span>
              ) : (
                <span className="text-zinc-300 font-semibold whitespace-nowrap shrink-0">
                  {resolvedState === 'finished'
                    ? pickLang(lang, { es: 'Finalizado', ca: 'Finalitzat', en: 'Finished' })
                    : pickLang(lang, { es: 'Previa', ca: 'Prèvia', en: 'Preview' })}
                </span>
              )}
              <span aria-hidden="true" className="text-zinc-600 shrink-0">·</span>
              <span className="text-zinc-400 truncate">
                {details?.tournamentName ||
                  competition ||
                  pickLang(lang, { es: 'Fútbol en Directo', ca: 'Futbol en Directe', en: 'Live Football' })}
                {details?.venue ? ` · ${details.venue}` : ''}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {(resolvedState === 'live' || resolvedState === 'finished') && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    toggleAntiSpoiler();
                  }}
                  aria-pressed={antiSpoilerEnabled}
                  aria-label={pickLang(lang, {
                    es: antiSpoilerEnabled ? 'Desactivar Anti-Spoiler' : 'Activar Anti-Spoiler',
                    ca: antiSpoilerEnabled ? 'Desactivar Anti-Espòiler' : 'Activar Anti-Espòiler',
                    en: antiSpoilerEnabled ? 'Disable Anti-Spoiler' : 'Enable Anti-Spoiler',
                  })}
                  className={`h-9 px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                    antiSpoilerEnabled
                      ? 'bg-[#1E1633] ring-1 ring-[#9146FF]/60 text-[#E9D5FF]'
                      : 'bg-white/[0.06] hover:bg-white/[0.11] text-zinc-300 hover:text-white'
                  }`}
                >
                  {antiSpoilerEnabled ? <EyeOff className="w-3.5 h-3.5 shrink-0" /> : <Eye className="w-3.5 h-3.5 shrink-0" />}
                  <span className="hidden min-[380px]:inline">Anti-Spoiler</span>
                </button>
              )}
              {onRefresh && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onRefresh();
                  }}
                  aria-label={pickLang(lang, {
                    es: 'Actualizar datos en vivo',
                    ca: 'Actualitzar dades en directe',
                    en: 'Refresh live data',
                  })}
                  title={pickLang(lang, {
                    es: 'Actualizar datos en vivo',
                    ca: 'Actualitzar dades en directe',
                    en: 'Refresh live data',
                  })}
                  className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer transition-colors"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-white' : ''}`} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsCollapsed((c) => !c)}
                aria-label={
                  isCollapsed
                    ? pickLang(lang, {
                        es: 'Expandir estadísticas y alineaciones',
                        ca: 'Expandir estadístiques i alineacions',
                        en: 'Expand stats and lineups',
                      })
                    : pickLang(lang, {
                        es: 'Contraer panel',
                        ca: 'Contraure panell',
                        en: 'Collapse panel',
                      })
                }
                title={
                  isCollapsed
                    ? pickLang(lang, {
                        es: 'Expandir estadísticas y alineaciones',
                        ca: 'Expandir estadístiques i alineacions',
                        en: 'Expand stats and lineups',
                      })
                    : pickLang(lang, {
                        es: 'Contraer panel',
                        ca: 'Contraure panell',
                        en: 'Collapse panel',
                      })
                }
                className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer transition-colors"
              >
                {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
              </button>
              {onCloseDock && (
                <button
                  type="button"
                  onClick={onCloseDock}
                  aria-label={pickLang(lang, {
                    es: 'Cerrar panel de datos en vivo',
                    ca: 'Tancar panell de dades en directe',
                    en: 'Close live match panel',
                  })}
                  title={pickLang(lang, {
                    es: 'Cerrar panel de datos en vivo',
                    ca: 'Tancar panell de dades en directe',
                    en: 'Close live match panel',
                  })}
                  className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-rose-500/20 flex items-center justify-center text-zinc-400 hover:text-rose-300 cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-center gap-3 sm:gap-6 py-1">
            <div className="flex items-center justify-end gap-2.5 flex-1 min-w-0">
              <span className="font-display font-bold text-xs sm:text-sm md:text-base text-white line-clamp-2 leading-tight text-right break-words">
                {resolvedHomeTeam}
              </span>
              <ClubLogoImg src={resolvedHomeLogo} alt={resolvedHomeTeam} shortCode={homeShort} size="w-8 h-8 sm:w-9 sm:h-9" />
            </div>

            {antiSpoilerActive ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  toggleAntiSpoiler(false);
                }}
                title={pickLang(lang, {
                  es: 'Tocar para ver marcador real',
                  ca: 'Tocar per veure marcador real',
                  en: 'Tap to reveal live score',
                })}
                className="flex flex-col items-center shrink-0 min-w-[84px] px-2.5 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] cursor-pointer transition-colors"
              >
                <div className="text-lg sm:text-xl font-mono font-black tabular-nums tracking-widest text-zinc-300 flex items-center gap-1.5">
                  <EyeOff className="w-3.5 h-3.5 text-[#C4B5FD]" />
                  <span>• - •</span>
                </div>
                <span className="text-[10px] font-semibold text-zinc-400">
                  {pickLang(lang, { es: 'Sin spoilers', ca: 'Sense espòilers', en: 'Spoiler-free' })}
                </span>
              </button>
            ) : (
              <div className="flex flex-col items-center shrink-0 min-w-[72px]">
                <div
                  key={resolvedHomeScore + ":" + resolvedAwayScore}
                  className={`rtv-score-value text-xl sm:text-2xl font-mono font-black tabular-nums tracking-tight ${
                    resolvedState === 'live' ? 'text-rose-400' : 'text-white'
                  }`}
                >
                  {resolvedHomeScore} - {resolvedAwayScore}
                </div>
                {resolvedStatusLabel && (
                  <span className="text-[11px] font-mono font-bold text-rose-300 tabular-nums">
                    {resolvedStatusLabel}
                  </span>
                )}
              </div>
            )}

            <div className="flex items-center justify-start gap-2.5 flex-1 min-w-0">
              <ClubLogoImg src={resolvedAwayLogo} alt={resolvedAwayTeam} shortCode={awayShort} size="w-8 h-8 sm:w-9 sm:h-9" />
              <span className="font-display font-bold text-xs sm:text-sm md:text-base text-white line-clamp-2 leading-tight text-left break-words">
                {resolvedAwayTeam}
              </span>
            </div>
          </div>

          {tracks && tracks.length > 0 && onSelectTrack && (
            <div className="pt-2.5 border-t border-white/[0.05] space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-400">
                <Radio className="w-3.5 h-3.5 text-[#C4B5FD]" />
                <span>
                  {pickLang(lang, {
                    es: 'Canales de emisión disponibles',
                    ca: 'Canals d’emissió disponibles',
                    en: 'Available broadcast channels',
                  })}
                </span>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {tracks.map((tr, idx) => {
                  const isActiveSignal = idx === (activeTrackIndex ?? 0);
                  return (
                    <button
                      aria-pressed={isActiveSignal}
                      key={`${tr.id || 'signal'}-${idx}`}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        onSelectTrack(idx);
                      }}
                      className={`min-h-9 px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-colors flex items-center gap-1.5 ${
                        isActiveSignal
                          ? 'bg-white text-zinc-950'
                          : 'bg-[#191923] hover:bg-[#232331] text-zinc-300 hover:text-white'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isActiveSignal ? 'bg-emerald-500' : 'bg-zinc-500'
                        }`}
                      />
                      <span>{tr.label || `Canal ${idx + 1}`}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {!isCollapsed && (
        <div className={variant === 'docked' ? 'p-3.5 sm:p-4 space-y-4' : 'space-y-4'}>
          <div className="rtv-match-tabs flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-2.5 border-b border-white/[0.06]">
            {(
              [
                {
                  key: 'commentary',
                  es: 'Comentario',
                  ca: 'Comentari',
                  en: 'Commentary',
                  liveDot: resolvedState === 'live',
                },
                { key: 'lineups', es: 'Alineaciones', ca: 'Alineacions', en: 'Lineups' },
                { key: 'stats', es: 'Estadísticas', ca: 'Estadístiques', en: 'Statistics' },
                {
                  key: 'standings',
                  es: 'Clasificación',
                  ca: 'Classificació',
                  en: 'Standings',
                  liveDot: Boolean(
                    details?.standings?.hasLiveMatches ||
                      (resolvedState === 'live' && details?.standings?.groups?.length)
                  ),
                },
                { key: 'events', es: 'Eventos', ca: 'Esdeveniments', en: 'Events' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                aria-pressed={tab.key === activeTab}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setActiveTab(tab.key);
                }}
                className={`min-h-10 px-3.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors flex items-center gap-1.5 ${
                  activeTab === tab.key
                    ? 'bg-white text-zinc-950'
                    : 'bg-[#15151E] hover:bg-[#1E1E2A] text-zinc-300 hover:text-white'
                }`}
              >
                {'liveDot' in tab && tab.liveDot && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#EB0400]" />
                )}
                <span>{pickLang(lang, tab)}</span>
              </button>
            ))}

            <div className="ml-auto pb-2 flex items-center gap-2 text-[11px] text-zinc-400 shrink-0">
              {details?.referee && (
                <span className="hidden md:inline truncate max-w-[160px]">
                  {pickLang(lang, { es: 'Árb:', ca: 'Àrb:', en: 'Ref:' })} {details.referee}
                </span>
              )}
              {variant === 'expanded' && onRefresh && (
                <button
                  type="button"
                  onClick={onRefresh}
                  aria-label={pickLang(lang, { es: 'Actualizar', ca: 'Actualitzar', en: 'Refresh' })}
                  className="p-1 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
                  title={pickLang(lang, { es: 'Actualizar', ca: 'Actualitzar', en: 'Refresh' })}
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-white' : ''}`} />
                </button>
              )}
            </div>
          </div>

          {loading && !details ? (
            <div className="py-10 flex items-center justify-center gap-2.5 text-xs text-zinc-300">
              <Loader2 className="w-5 h-5 animate-spin text-white" />
              <span>
                {pickLang(lang, {
                  es: 'Sincronizando datos en tiempo real del partido...',
                  ca: 'Sincronitzant dades en temps real del partit...',
                  en: 'Syncing live match intelligence...',
                })}
              </span>
            </div>
          ) : activeTab === 'lineups' ? (
            <LineupsTab
              lang={lang}
              details={details}
              resolvedState={resolvedState}
              homeShort={displayHomeShort}
              awayShort={displayAwayShort}
              hasAnyHeight={hasAnyHeight}
              lineupMetric={lineupMetric}
              setLineupMetric={setLineupMetric}
              lineupTeamView={lineupTeamView}
              setLineupTeamView={setLineupTeamView}
              selectedPlayer={selectedPlayer}
              setSelectedPlayer={setSelectedPlayer}
              hideMatchEvents={antiSpoilerActive}
            />
          ) : antiSpoilerActive ? (
            <div className="p-6 rounded-xl bg-[#0B0D14] border border-white/[0.08] flex flex-col items-center justify-center text-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#9146FF]/15 border border-[#A78BFA]/35 flex items-center justify-center text-[#C4B5FD]">
                <EyeOff className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-sm">
                <p className="text-xs sm:text-sm font-bold text-white">
                  {pickLang(lang, {
                    es: 'Modo Anti-Spoiler activo',
                    ca: 'Mode Anti-Espòiler actiu',
                    en: 'Anti-Spoiler Mode active',
                  })}
                </p>
                <p className="text-[11px] text-zinc-400">
                  {pickLang(lang, {
                    es: 'Marcador y eventos en vivo ocultos para no adelantarte goles respecto a tu emisión.',
                    ca: 'Marcador i esdeveniments en directe ocults per no avançar-te gols.',
                    en: 'Live score and events hidden so your stream is never spoiled.',
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  toggleAntiSpoiler(false);
                }}
                className="h-9 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.12] text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>
                  {pickLang(lang, {
                    es: 'Mostrar marcador real',
                    ca: 'Mostrar marcador real',
                    en: 'Show real-time score',
                  })}
                </span>
              </button>
            </div>
          ) : activeTab === 'stats' ? (
            <StatsAndShotsTab
              lang={lang}
              details={details}
              resolvedState={resolvedState}
              statsPeriod={statsPeriod}
              setStatsPeriod={setStatsPeriod}
              hasFirstHalfStats={hasFirstHalfStats}
              hasSecondHalfStats={hasSecondHalfStats}
              possessionStat={possessionStat}
              otherStats={otherStats}
              shotsTotalStat={shotsTotalStat}
              shotsOnTargetStat={shotsOnTargetStat}
              shotFilter={shotFilter}
              setShotFilter={setShotFilter}
              visibleShots={visibleShots}
              shotsWithGoalFrame={shotsWithGoalFrame}
              selectedShot={selectedShot}
              setSelectedShot={setSelectedShot}
            />
          ) : activeTab === 'commentary' ? (
            <CommentaryTab
              lang={lang}
              details={details}
              resolvedState={resolvedState}
              homeShort={displayHomeShort}
              awayShort={displayAwayShort}
            />
          ) : activeTab === 'standings' ? (
            <StandingsTab
              lang={lang}
              details={details}
              resolvedHomeTeam={resolvedHomeTeam}
              resolvedAwayTeam={resolvedAwayTeam}
              homeShort={displayHomeShort}
              awayShort={displayAwayShort}
              resolvedState={resolvedState}
            />
          ) : (
            <EventsTab
              lang={lang}
              details={details}
              resolvedState={resolvedState}
              resolvedHomeTeam={resolvedHomeTeam}
              resolvedAwayTeam={resolvedAwayTeam}
              homeShort={displayHomeShort}
              awayShort={displayAwayShort}
            />
          )}

          {(details?.venue || details?.attendance) && variant === 'expanded' && (
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400 px-1 pt-1">
              {details.venue && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-zinc-500" />
                  {details.venue}
                </span>
              )}
              {details.attendance && (
                <span className="inline-flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5 text-zinc-500" />
                  {details.attendance}{' '}
                  {pickLang(lang, { es: 'espectadores', ca: 'espectadors', en: 'attendance' })}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
