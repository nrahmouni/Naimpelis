import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVisibilityInterval } from '../../utils/visibilityInterval';
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Loader2,
  Play,
  Radio,
  RefreshCw,
  Shield,
  Signal,
  Trophy,
  Tv,
  Users,
} from 'lucide-react';
import type {
  AppLanguage,
  FootballMatchDetails,
  FootballMatchLineupPlayer,
  SportsMatch,
  StreamTrack,
} from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { formatLocalKickoffTime } from '../../utils/localMatchTime';
import {
  formatSpecialMatchCountdown,
  isBlocked1001TrackLabel,
  pickTodaySpecialMatch,
} from '../home/barcaMadridHomeHelper';
import { LineupsTab } from '../liveMatch/LineupsTab';
import { CommentaryTab } from '../liveMatch/CommentaryAndEventsTabs';
import type { LineupMetric } from '../liveMatch/matchCenterUtils';

interface SpecialMatchRoomWorldViewProps {
  lang: AppLanguage;
  liveMatches: SportsMatch[];
  activeVideoRawUrl?: string;
  loadingItemId?: string | null;
  onPlaySportsMatch: (match: SportsMatch, channelIndex?: number) => void;
  onOpenChampionsHub?: () => void;
  onOpenFootballHub?: () => void;
}

type SpecialRoomTab = 'previa' | 'alineaciones' | 'envivo';

interface VerifySummary {
  up: number;
  degraded: number;
  down: number;
  unknown: number;
}

function cleanChannelDisplayName(rawLabel: string): { title: string; provider: string } {
  const cleaned = String(rawLabel || '')
    .replace(/\s*\([^)]*Gu[ií]a\s*TV[^)]*\)/gi, '')
    .replace(/^(?:ES|UK|EN)\s*[|:]\s*/i, '')
    .replace(/\s*\[[A-Z0-9]+\]\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  const parts = cleaned.split('·').map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 2) {
    return { title: parts[0], provider: parts.slice(1).join(' · ') };
  }
  return { title: cleaned || 'Señal HD', provider: 'Directo HLS' };
}

function isSpanishMovistarTrack(ch: StreamTrack): boolean {
  const lbl = String(ch.label || '').toLowerCase();
  const lang = String(ch.lang || '').toUpperCase();
  return (
    lang === 'ES' ||
    /(?:m\+|movistar|liga\s*de\s*campeones|lcampeons)/i.test(lbl)
  );
}

function isMovistarPrimaryTrack(ch: StreamTrack): boolean {
  const lbl = String(ch.label || '').toLowerCase();
  return /(?:m\+|movistar)\s*(?:liga\s*de\s*campeones|lcampeons|campeones|plus)|\bliga\s*de\s*campeones\b|\blcampeons\b/i.test(
    lbl
  );
}

function formatLiveCountdownUnits(diffMs: number): { h: string; m: string; s: string } {
  const totalSec = Math.max(0, Math.floor(diffMs / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return {
    h: String(h).padStart(2, '0'),
    m: String(m).padStart(2, '0'),
    s: String(s).padStart(2, '0'),
  };
}

function boardItemToSportsMatch(m: any): SportsMatch {
  const isLive = m.statusState === 'live';
  return {
    id: String(m.id || ''),
    title: `${m.homeTeam} vs ${m.awayTeam}`,
    competition: `${m.regionName || 'Europa'}: ${m.leagueName || 'UEFA Champions League'}`,
    time: isLive ? m.statusLabel || 'EN VIVO' : m.kickoffTime || 'HOY',
    isLive,
    sport: 'soccer',
    channels: Array.isArray(m.channels) ? m.channels : [],
    matchMeta: {
      eventId: m.eventId,
      fotmobMatchId: m.fotmobMatchId,
      leagueSlug: m.leagueSlug,
      leagueName: m.leagueName,
      homeTeam: m.homeTeam,
      awayTeam: m.awayTeam,
      homeShort: m.homeShort,
      awayShort: m.awayShort,
      homeLogo: m.homeLogo,
      awayLogo: m.awayLogo,
      homeScore: m.homeScore,
      awayScore: m.awayScore,
      statusState: m.statusState,
      statusLabel: m.statusLabel,
      kickoffIso: m.kickoffIso,
      kickoffMs: m.kickoffMs,
      kickoffTime: m.kickoffTime,
      spanishBroadcaster: m.spanishBroadcaster || null,
    },
  };
}

const TeamCrestLarge: React.FC<{ src?: string; code: string; alt: string }> = ({
  src,
  code,
  alt,
}) => {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-full bg-white/[0.06] border border-white/[0.12] flex items-center justify-center text-sm sm:text-lg font-display font-bold text-white shrink-0">
        {code.slice(0, 3).toUpperCase() || <Shield className="w-6 h-6 text-zinc-400" />}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-14 h-14 sm:w-20 sm:h-20 object-contain shrink-0 drop-shadow-[0_10px_24px_rgba(0,0,0,0.6)]"
    />
  );
};

export const SpecialMatchRoomWorldView: React.FC<SpecialMatchRoomWorldViewProps> = ({
  lang,
  liveMatches,
  activeVideoRawUrl = '',
  loadingItemId = null,
  onPlaySportsMatch,
  onOpenChampionsHub,
  onOpenFootballHub,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [fetchedMatches, setFetchedMatches] = useState<SportsMatch[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [activeTab, setActiveTab] = useState<SpecialRoomTab>('previa');

  // On-demand signal health verification state
  const [verifiedChannels, setVerifiedChannels] = useState<StreamTrack[] | null>(null);
  const [verifySummary, setVerifySummary] = useState<VerifySummary | null>(null);
  const [verifyingSignals, setVerifyingSignals] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [showAllBackups, setShowAllBackups] = useState(false);
  const autoVerifiedMatchIdRef = useRef<string | null>(null);

  // Real live match details state (lineups, stats, events, commentary)
  const [details, setDetails] = useState<FootballMatchDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [lineupMetric, setLineupMetric] = useState<LineupMetric>('rating');
  const [lineupTeamView, setLineupTeamView] = useState<'both' | 'home' | 'away'>('both');
  const [selectedPlayer, setSelectedPlayer] = useState<FootballMatchLineupPlayer | null>(null);

  // 1-second local countdown ticker (pauses when tab hidden)
  useVisibilityInterval(() => setNowMs(Date.now()), 1000);

  // Fetch football board standalone if user opened /especial-partido directly or matches haven't hydrated
  const fetchFreshBoard = useCallback(async (forceRefresh = false) => {
    setLoadingBoard(true);
    try {
      const qs = new URLSearchParams({ lang });
      if (forceRefresh) qs.set('refresh', '1');
      const res = await fetch(`/api/sports/football-board?${qs.toString()}`);
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.matches)) {
        setFetchedMatches(data.matches.map(boardItemToSportsMatch));
      }
    } catch {
      // Keep existing liveMatches fallback
    } finally {
      setLoadingBoard(false);
    }
  }, [lang]);

  useEffect(() => {
    if (liveMatches.length === 0) {
      void fetchFreshBoard(false);
    }
  }, [liveMatches.length, fetchFreshBoard]);

  const effectivePool = useMemo(() => {
    if (fetchedMatches.length > 0) return fetchedMatches;
    return liveMatches;
  }, [fetchedMatches, liveMatches]);

  const baseMatch = useMemo<SportsMatch | null>(() => {
    const special = pickTodaySpecialMatch(effectivePool, nowMs);
    if (special) return special;
    // Fallback to top Champions League or first active football match
    return (
      effectivePool.find(
        (m) =>
          !m.is247Channel &&
          m.matchMeta?.statusState !== 'finished' &&
          /champions/i.test(`${m.matchMeta?.leagueSlug || ''} ${m.competition || ''}`) &&
          (m.channels || []).length > 0
      ) ||
      effectivePool.find(
        (m) =>
          !m.is247Channel &&
          m.matchMeta?.statusState !== 'finished' &&
          (m.channels || []).length > 0
      ) ||
      null
    );
  }, [effectivePool, nowMs]);

  // Clean channels (guaranteed zero 1001 channels)
  const effectiveChannels = useMemo<StreamTrack[]>(() => {
    const raw = verifiedChannels && verifiedChannels.length > 0
      ? verifiedChannels
      : baseMatch?.channels || [];
    return raw.filter((ch) => !isBlocked1001TrackLabel(ch.label, ch.sourceUrl));
  }, [verifiedChannels, baseMatch]);

  const activeMatchWithVerifiedChannels = useMemo<SportsMatch | null>(() => {
    if (!baseMatch) return null;
    return {
      ...baseMatch,
      channels: effectiveChannels,
    };
  }, [baseMatch, effectiveChannels]);

  // Verify channels in real time against server
  const runSignalVerification = useCallback(
    async (matchToVerify: SportsMatch, force = false) => {
      const clean = (matchToVerify.channels || []).filter(
        (ch) => !isBlocked1001TrackLabel(ch.label, ch.sourceUrl)
      );
      if (clean.length === 0) return;
      setVerifyingSignals(true);
      setVerifyError(null);
      try {
        const res = await fetch('/api/sports/verify-match-channels', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            channels: clean,
            leagueSlug: matchToVerify.matchMeta?.leagueSlug || 'uefa.champions',
            preferredLang: lang,
            force,
          }),
        });
        if (!res.ok) throw new Error('verify_http_error');
        const data = await res.json();
        if (Array.isArray(data?.channels) && data.channels.length > 0) {
          setVerifiedChannels(data.channels);
          setVerifySummary(data.summary || null);
          setLastCheckedAt(Number(data.checkedAt || Date.now()));
        }
      } catch {
        setVerifyError(
          pickLang(lang, {
            es: 'No se pudo completar la comprobación ahora. Las señales siguen disponibles.',
            ca: 'No s’ha pogut completar la comprovació ara. Les senyals continuen disponibles.',
            en: 'Could not complete check right now. Signals remain available.',
          })
        );
      } finally {
        setVerifyingSignals(false);
      }
    },
    [lang]
  );

  // Auto-verify once when entering the Special Room for a match
  useEffect(() => {
    if (!baseMatch?.id) return;
    if (autoVerifiedMatchIdRef.current === baseMatch.id) return;
    autoVerifiedMatchIdRef.current = baseMatch.id;
    setVerifiedChannels(null);
    setVerifySummary(null);
    void runSignalVerification(baseMatch, false);
  }, [baseMatch, runSignalVerification]);

  // Fetch real live match details (lineups, venue, stats, events, commentary)
  const loadMatchDetails = useCallback(async (match: SportsMatch) => {
    const meta = match.matchMeta;
    if (!meta) return;
    setLoadingDetails(true);
    try {
      const qs = new URLSearchParams();
      if (meta.eventId) qs.set('eventId', meta.eventId);
      if (meta.fotmobMatchId) qs.set('fotmobMatchId', meta.fotmobMatchId);
      if (meta.leagueSlug) qs.set('leagueSlug', meta.leagueSlug);
      if (meta.homeTeam) qs.set('homeTeam', meta.homeTeam);
      if (meta.awayTeam) qs.set('awayTeam', meta.awayTeam);
      const res = await fetch(`/api/sports/match-details?${qs.toString()}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data?.details) {
        setDetails(data.details as FootballMatchDetails);
      }
    } catch {
      // Non-fatal
    } finally {
      setLoadingDetails(false);
    }
  }, []);

  const detailsPollKickoffMs = Number(baseMatch?.matchMeta?.kickoffMs || 0);
  const isNearOrLive = Boolean(
    baseMatch &&
      (baseMatch.isLive ||
        baseMatch.matchMeta?.statusState === 'live' ||
        (detailsPollKickoffMs > 0 && detailsPollKickoffMs - Date.now() <= 60 * 60 * 1000))
  );
  const matchDetailsPollMs = baseMatch ? (isNearOrLive ? 25_000 : 60_000) : null;

  useEffect(() => {
    if (!baseMatch) return;
    void loadMatchDetails(baseMatch);
  }, [baseMatch?.id, loadMatchDetails]);

  useVisibilityInterval(() => {
    if (baseMatch) {
      void loadMatchDetails(baseMatch);
    }
  }, matchDetailsPollMs);

  if (!activeMatchWithVerifiedChannels || !activeMatchWithVerifiedChannels.matchMeta) {
    return (
      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-10">
        <div className="rounded-2xl bg-[#0D0D12] border border-white/[0.08] p-8 text-center space-y-4">
          {loadingBoard ? (
            <>
              <Loader2 className="w-8 h-8 animate-spin text-[#9146FF] mx-auto" />
              <p className="text-sm text-zinc-300">
                {pickLang(lang, {
                  es: 'Cargando el Especial del Partido y comprobando señales...',
                  ca: 'Carregant l’Especial del Partit i comprovant senyals...',
                  en: 'Loading Match Special and checking live signals...',
                })}
              </p>
            </>
          ) : (
            <>
              <Trophy className="w-9 h-9 text-sky-400 mx-auto" />
              <h2 className="font-display font-bold text-xl text-white">
                {pickLang(lang, {
                  es: 'No hay ningún partido especial activo ahora mismo',
                  ca: 'No hi ha cap partit especial actiu ara mateix',
                  en: 'No special match active right now',
                })}
              </h2>
              <p className="text-sm text-zinc-400 max-w-md mx-auto">
                {pickLang(lang, {
                  es: 'Puedes consultar todos los encuentros de Champions League y el resto de ligas en directo.',
                  ca: 'Pots consultar tots els partits de Champions League i la resta de lligues en directe.',
                  en: 'Browse all Champions League fixtures and live leagues in the football hub.',
                })}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                {onOpenChampionsHub && (
                  <button
                    type="button"
                    onClick={onOpenChampionsHub}
                    className="rtv-cta-primary min-h-11 px-5 rounded-xl text-sm font-bold cursor-pointer whitespace-nowrap"
                  >
                    Champions League
                  </button>
                )}
                {onOpenFootballHub && (
                  <button
                    type="button"
                    onClick={onOpenFootballHub}
                    className="min-h-11 px-5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-sm font-semibold text-white cursor-pointer whitespace-nowrap"
                  >
                    {pickLang(lang, { es: 'Ver todo el Fútbol', ca: 'Veure tot el Futbol', en: 'All Football' })}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  const match = activeMatchWithVerifiedChannels;
  const meta = match.matchMeta!;
  const kickoffMs = Number(meta.kickoffMs || 0);
  const diffMs = kickoffMs > 0 ? kickoffMs - nowMs : 0;
  const isPrematureFuture = kickoffMs > 0 && diffMs > 15 * 60 * 1000;
  const isLiveNow = Boolean((match.isLive || meta.statusState === 'live') && !isPrematureFuture);
  const resolvedState: 'live' | 'upcoming' | 'finished' = isLiveNow
    ? 'live'
    : meta.statusState === 'finished'
      ? 'finished'
      : 'upcoming';

  const localKickoffTime = formatLocalKickoffTime(
    kickoffMs > 0 ? kickoffMs : meta.kickoffIso,
    String(meta.kickoffTime || match.time || '').trim()
  );
  const countdownText = !isLiveNow && kickoffMs > 0 ? formatSpecialMatchCountdown(diffMs, lang) : '';
  const countdownUnits = !isLiveNow && kickoffMs > 0 ? formatLiveCountdownUnits(diffMs) : null;

  const homeScore = isLiveNow ? String(details?.homeScore ?? meta.homeScore ?? '').trim() : '';
  const awayScore = isLiveNow ? String(details?.awayScore ?? meta.awayScore ?? '').trim() : '';
  const hasRealScore = isLiveNow && /^\d+$/.test(homeScore) && /^\d+$/.test(awayScore);

  const spanishChannels = effectiveChannels
    .map((ch, index) => ({ ch, index }))
    .filter(({ ch }) => isSpanishMovistarTrack(ch));
  const intlChannels = effectiveChannels
    .map((ch, index) => ({ ch, index }))
    .filter(({ ch }) => !isSpanishMovistarTrack(ch));

  const primaryPlayIndex = spanishChannels[0]?.index ?? 0;
  const primaryChannel = effectiveChannels[primaryPlayIndex] || effectiveChannels[0];
  const primaryChannelClean = primaryChannel ? cleanChannelDisplayName(primaryChannel.label) : null;
  const isStartingPrimary = Boolean(loadingItemId && loadingItemId.startsWith(`${match.id}-`));

  const visibleSpanishChannels = showAllBackups ? spanishChannels : spanishChannels.slice(0, 6);

  const hasAnyHeight = Boolean(
    details?.homeLineup?.starters?.some((p) => Boolean(p.height)) ||
      details?.awayLineup?.starters?.some((p) => Boolean(p.height))
  );
  const hasLineups = Boolean(
    (details?.homeLineup?.starters?.length || 0) > 0 ||
      (details?.awayLineup?.starters?.length || 0) > 0
  );
  const hasLiveStats = Boolean(details?.stats && details.stats.length > 0);
  const hasEvents = Boolean(details?.events && details.events.length > 0);

  const verifiedUpCount =
    verifySummary?.up ??
    effectiveChannels.filter((c) => c.health?.status === 'up').length;

  return (
    <div className="rtv-match-room w-full max-w-[1440px] mx-auto px-3 sm:px-6 pt-3 pb-2 space-y-6">
      {/* 1. MATCHDAY SCOREBOARD HEADER */}
      <section className="rtv-match-room-hero rounded-2xl bg-[#0D0D12] border border-white/[0.09] overflow-hidden relative">
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_75%_65%_at_50%_0%,rgba(37,99,235,0.22),rgba(145,70,255,0.08)_50%,transparent_80%)]"
        />
        <div className="relative z-10 p-5 sm:p-7 space-y-6">
          {/* Clean unboxed metadata header */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`font-bold ${isLiveNow ? 'text-rose-400' : 'text-sky-300'}`}>
                {isLiveNow
                  ? pickLang(lang, { es: 'En directo', ca: 'En directe', en: 'Live now' })
                  : pickLang(lang, { es: 'Especial hoy', ca: 'Especial avui', en: 'Today special' })}
              </span>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span className="font-semibold text-white">
                {meta.leagueName || 'UEFA Champions League'}
              </span>
              {details?.venue && (
                <>
                  <span aria-hidden="true" className="text-zinc-600">·</span>
                  <span className="text-zinc-400">{details.venue}</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 font-mono tabular-nums text-zinc-300">
              <CalendarClock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>{localKickoffTime || '—'}</span>
              {primaryChannelClean && (
                <>
                  <span aria-hidden="true" className="text-zinc-600">·</span>
                  <span className="text-emerald-300 font-sans font-semibold">
                    {primaryChannelClean.title}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Teams + Center Score / Countdown */}
          <div className="rtv-match-room-score grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-8 py-1">
            <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5 sm:gap-4 min-w-0 text-center sm:text-right">
              <div className="order-2 sm:order-1 min-w-0">
                <h1 className="font-display font-black text-base sm:text-2xl lg:text-3xl text-white leading-tight text-balance">
                  {meta.homeTeam}
                </h1>
                <p className="text-[11px] text-zinc-400 mt-0.5 hidden sm:block">
                  {pickLang(lang, { es: 'Local', ca: 'Local', en: 'Home' })}
                </p>
              </div>
              <div className="order-1 sm:order-2">
                <TeamCrestLarge
                  src={meta.homeLogo}
                  code={meta.homeShort || meta.homeTeam}
                  alt={meta.homeTeam}
                />
              </div>
            </div>

            <div className="shrink-0 flex flex-col items-center justify-center px-3 sm:px-6 py-2.5 sm:py-3 rounded-xl bg-black/60 border border-white/[0.1] min-w-[96px] sm:min-w-[148px]">
              {isLiveNow && hasRealScore ? (
                <>
                  <div className="font-display font-black text-2xl sm:text-4xl text-white tabular-nums tracking-tight">
                    {homeScore} – {awayScore}
                  </div>
                  <div className="text-[11px] font-mono font-bold text-rose-400 tabular-nums mt-0.5">
                    {details?.statusLabel || meta.statusLabel || 'EN DIRECTO'}
                  </div>
                </>
              ) : countdownUnits ? (
                <>
                  <div className="font-mono font-black text-lg sm:text-2xl text-white tabular-nums tracking-tight">
                    {countdownUnits.h}:{countdownUnits.m}:{countdownUnits.s}
                  </div>
                  <div className="text-[11px] font-semibold text-sky-300 mt-0.5 whitespace-nowrap">
                    {pickLang(lang, { es: `Inicio ${localKickoffTime}`, ca: `Inici ${localKickoffTime}`, en: `Kickoff ${localKickoffTime}` })}
                  </div>
                </>
              ) : (
                <>
                  <div className="font-display font-black text-xl sm:text-2xl text-white tabular-nums">
                    {localKickoffTime || 'VS'}
                  </div>
                  <div className="text-[11px] text-emerald-300 font-semibold mt-0.5">
                    {countdownText || 'HOY'}
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-start gap-2.5 sm:gap-4 min-w-0 text-center sm:text-left">
              <TeamCrestLarge
                src={meta.awayLogo}
                code={meta.awayShort || meta.awayTeam}
                alt={meta.awayTeam}
              />
              <div className="min-w-0">
                <h2 className="font-display font-black text-base sm:text-2xl lg:text-3xl text-white leading-tight text-balance">
                  {meta.awayTeam}
                </h2>
                <p className="text-[11px] text-zinc-400 mt-0.5 hidden sm:block">
                  {pickLang(lang, { es: 'Visitante', ca: 'Visitant', en: 'Away' })}
                </p>
              </div>
            </div>
          </div>

          {/* Primary Action Bar */}
          <div className="rtv-match-room-actions pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={isStartingPrimary || effectiveChannels.length === 0}
                onClick={() => {
                  triggerHaptic('success');
                  onPlaySportsMatch(match, primaryPlayIndex);
                }}
                className="rtv-cta-primary min-h-12 px-6 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap flex-1 sm:flex-initial"
              >
                {isStartingPrimary ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Play className="w-4 h-4 fill-current shrink-0" />
                )}
                <span>
                  {isLiveNow
                    ? pickLang(lang, { es: 'Ver partido en directo', ca: 'Veure partit en directe', en: 'Watch live match' })
                    : pickLang(lang, { es: 'Abrir señal Movistar ahora', ca: 'Obrir senyal Movistar ara', en: 'Open Movistar feed now' })}
                </span>
              </button>

              <button
                type="button"
                disabled={verifyingSignals}
                onClick={() => {
                  triggerHaptic('light');
                  void runSignalVerification(match, true);
                }}
                className="min-h-12 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-xs sm:text-sm font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 text-sky-400 shrink-0 ${verifyingSignals ? 'animate-spin' : ''}`} />
                <span>
                  {verifyingSignals
                    ? pickLang(lang, { es: 'Comprobando señales...', ca: 'Comprovant senyals...', en: 'Checking feeds...' })
                    : pickLang(lang, { es: 'Verificar señales', ca: 'Verificar senyals', en: 'Verify feeds' })}
                </span>
              </button>
            </div>

            <div className="text-xs text-zinc-400 flex flex-wrap items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="tabular-nums">
                {verifiedUpCount > 0
                  ? pickLang(lang, {
                      es: `${verifiedUpCount} señal${verifiedUpCount > 1 ? 'es' : ''} confirmada${verifiedUpCount > 1 ? 's' : ''} en vivo · Prioridad M+ Liga de Campeones`,
                      ca: `${verifiedUpCount} senyal${verifiedUpCount > 1 ? 's' : ''} confirmada${verifiedUpCount > 1 ? 's' : ''} · Prioritat M+ Lliga de Campions`,
                      en: `${verifiedUpCount} verified live feed${verifiedUpCount > 1 ? 's' : ''} · M+ Champions priority`,
                    })
                  : pickLang(lang, {
                      es: `${spanishChannels.length} señales en español listadas · Disponibilidad sin confirmar`,
                      ca: `${spanishChannels.length} senyals en espanyol llistades · Disponibilitat sense confirmar`,
                      en: `${spanishChannels.length} listed Spanish feeds · Availability unconfirmed`,
                    })}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. MAIN TWO-COLUMN SPLIT: VERIFIED MOVISTAR SIGNALS + PREVIA / ALINEACIONES / EN VIVO */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] gap-6 items-start">
        {/* LEFT COLUMN: VERIFIED SIGNALS SELECTOR */}
        <section className="rounded-2xl bg-[#0D0D12] border border-white/[0.08] p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-base sm:text-lg text-white">
                {pickLang(lang, {
                  es: 'Señales verificadas en Español',
                  ca: 'Senyals verificades en Espanyol',
                  en: 'Verified Spanish Broadcasts',
                })}
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                {pickLang(lang, {
                  es: 'Prioridad M+ Liga de Campeones y Movistar Plus+ con respaldo automático.',
                  ca: 'Prioritat M+ Lliga de Campions i Movistar Plus+ amb suport automàtic.',
                  en: 'M+ Liga de Campeones & Movistar Plus+ priority with automatic failover.',
                })}
              </p>
            </div>
            {lastCheckedAt && (
              <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                {new Date(lastCheckedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>

          {verifyError && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
              <span>{verifyError}</span>
            </div>
          )}

          {/* Spanish Movistar signals list */}
          <div className="divide-y divide-white/[0.07] border-t border-b border-white/[0.07]">
            {visibleSpanishChannels.map(({ ch, index }, rowIdx) => {
              const clean = cleanChannelDisplayName(ch.label);
              const isPlaying = Boolean(activeVideoRawUrl && activeVideoRawUrl === ch.sourceUrl);
              const isPrimaryMplus = isMovistarPrimaryTrack(ch);
              const status = ch.health?.status;
              const latency = ch.health?.latencyMs;
              const statusText =
                status === 'up'
                  ? latency
                    ? `Activa · ${latency} ms`
                    : 'Activa'
                  : status === 'degraded'
                    ? latency
                      ? `Lenta · ${latency} ms`
                      : 'Lenta'
                    : status === 'down'
                      ? 'Caída'
                      : verifyingSignals && rowIdx < 6
                        ? 'Comprobando...'
                        : 'Lista';
              const statusColor =
                status === 'up'
                  ? 'text-emerald-400'
                  : status === 'degraded'
                    ? 'text-amber-300'
                    : status === 'down'
                      ? 'text-rose-400'
                      : 'text-zinc-400';

              return (
                <button
                  key={`${ch.id}-${index}`}
                  type="button"
                  onClick={() => {
                    triggerHaptic('medium');
                    onPlaySportsMatch(match, index);
                  }}
                  className={`w-full min-h-[60px] py-3 px-2.5 sm:px-3 text-left flex items-center justify-between gap-3 cursor-pointer transition-colors rounded-lg ${
                    isPlaying
                      ? 'bg-[#9146FF]/15 text-white'
                      : 'hover:bg-white/[0.04] text-zinc-100'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        isPlaying
                          ? 'bg-[#9146FF] text-white'
                          : isPrimaryMplus
                            ? 'bg-sky-500/15 text-sky-300'
                            : 'bg-white/[0.06] text-zinc-300'
                      }`}
                    >
                      {isPlaying ? (
                        <Radio className="w-4 h-4" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-display font-bold text-sm text-white truncate">
                          {clean.title}
                        </span>
                        {rowIdx === 0 && (
                          <span className="text-[11px] font-semibold text-[#A78BFA] shrink-0">
                            · Recomendada
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-zinc-400 truncate mt-0.5 flex items-center gap-1.5">
                        <span>{clean.provider}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{ch.quality || '1080p'}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-medium tabular-nums ${statusColor}`}>
                          {statusText}
                        </span>
                      </div>
                    </div>
                  </div>

                  <span className="text-xs font-semibold text-zinc-300 shrink-0 whitespace-nowrap">
                    {isPlaying
                      ? pickLang(lang, { es: 'Reproduciendo', ca: 'Reproduint', en: 'Playing' })
                      : pickLang(lang, { es: 'Abrir', ca: 'Obrir', en: 'Open' })}
                  </span>
                </button>
              );
            })}
          </div>

          {spanishChannels.length > 6 && (
            <button
              type="button"
              onClick={() => setShowAllBackups((v) => !v)}
              className="w-full min-h-11 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-zinc-200 cursor-pointer transition-colors"
            >
              {showAllBackups
                ? pickLang(lang, { es: 'Mostrar menos respaldos', ca: 'Mostrar menys suports', en: 'Show fewer backups' })
                : pickLang(lang, {
                    es: `Ver las ${spanishChannels.length - 6} señales españolas adicionales`,
                    ca: `Veure les ${spanishChannels.length - 6} senyals addicionals`,
                    en: `Show ${spanishChannels.length - 6} more Spanish backups`,
                  })}
            </button>
          )}

          {/* Optional International Backup Section */}
          {intlChannels.length > 0 && (
            <div className="pt-2 space-y-2.5">
              <div className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5">
                <Signal className="w-3.5 h-3.5 text-zinc-500" />
                <span>
                  {pickLang(lang, {
                    es: 'Respaldo internacional (Inglés · TNT Sports UK)',
                    ca: 'Suport internacional (Anglès · TNT Sports UK)',
                    en: 'International backup (English · TNT Sports UK)',
                  })}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {intlChannels.slice(0, 4).map(({ ch, index }) => {
                  const clean = cleanChannelDisplayName(ch.label);
                  return (
                    <button
                      key={`${ch.id}-intl-${index}`}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        onPlaySportsMatch(match, index);
                      }}
                      className="min-h-11 px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.07] text-left flex items-center justify-between gap-2 cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-200 truncate">{clean.title}</p>
                        <p className="text-[11px] text-zinc-500 truncate">{clean.provider}</p>
                      </div>
                      <Play className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* RIGHT COLUMN: PREVIA · ALINEACIONES · EN VIVO / ESTADÍSTICAS */}
        <section className="rounded-2xl bg-[#0D0D12] border border-white/[0.08] p-4 sm:p-6 space-y-5">
          {/* Segmented interactive tab switcher */}
          <div
            role="tablist"
            aria-label={pickLang(lang, { es: 'Información del partido', ca: 'Informació del partit', en: 'Match info' })}
            className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-black/50 border border-white/[0.08]"
          >
            {(
              [
                {
                  id: 'previa' as const,
                  label: pickLang(lang, { es: 'Previa', ca: 'Prèvia', en: 'Pre-match' }),
                  Icon: Tv,
                },
                {
                  id: 'alineaciones' as const,
                  label: pickLang(lang, { es: 'Alineaciones', ca: 'Alineacions', en: 'Lineups' }),
                  Icon: Users,
                },
                {
                  id: 'envivo' as const,
                  label: pickLang(lang, { es: 'En Vivo', ca: 'En Viu', en: 'Live Stats' }),
                  Icon: Activity,
                },
              ] as const
            ).map(({ id, label, Icon }) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    triggerHaptic('light');
                    setActiveTab(id);
                  }}
                  className={`min-h-11 px-3 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-[#9146FF] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {activeTab === 'previa' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <h3 className="font-display font-bold text-base text-white">
                  {pickLang(lang, {
                    es: 'Guía rápida de emisión para hoy',
                    ca: 'Guia ràpida d’emissió per avui',
                    en: 'Today’s broadcast guide',
                  })}
                </h3>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  {pickLang(lang, {
                    es: `Retransmisión confirmada en España a través de M+ Liga de Campeones y Movistar Plus+. Todas las señales están limpias de canales 1001 y ordenadas por estabilidad en tiempo real.`,
                    ca: `Retransmissió confirmada a través de M+ Lliga de Campions i Movistar Plus+. Totes les senyals estan netes de canals 1001 i ordenades per estabilitat.`,
                    en: `Confirmed broadcast via M+ Liga de Campeones and Movistar Plus+. All feeds are filtered from 1001 channels and ranked by real-time stream health.`,
                  })}
                </p>
              </div>

              <dl className="divide-y divide-white/[0.07] border-t border-b border-white/[0.07] text-sm">
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-zinc-400">
                    {pickLang(lang, { es: 'Competición', ca: 'Competició', en: 'Competition' })}
                  </dt>
                  <dd className="font-semibold text-white text-right">
                    {meta.leagueName || 'UEFA Champions League'}
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-zinc-400">
                    {pickLang(lang, { es: 'Hora local de inicio', ca: 'Hora local d’inici', en: 'Local kickoff' })}
                  </dt>
                  <dd className="font-mono font-bold text-white tabular-nums text-right">
                    {localKickoffTime || '—'}
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-zinc-400">
                    {pickLang(lang, { es: 'Canal principal', ca: 'Canal principal', en: 'Primary channel' })}
                  </dt>
                  <dd className="font-semibold text-emerald-300 text-right">
                    {meta.spanishBroadcaster?.name || 'M+ Liga de Campeones · Movistar Plus+'}
                  </dd>
                </div>
                {details?.venue && (
                  <div className="py-3 flex items-center justify-between gap-4">
                    <dt className="text-zinc-400">
                      {pickLang(lang, { es: 'Estadio', ca: 'Estadi', en: 'Stadium' })}
                    </dt>
                    <dd className="font-semibold text-white text-right">{details.venue}</dd>
                  </div>
                )}
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-zinc-400">
                    {pickLang(lang, { es: 'Estado real', ca: 'Estat real', en: 'Match status' })}
                  </dt>
                  <dd className="font-semibold text-sky-300 text-right tabular-nums">
                    {isLiveNow
                      ? details?.statusLabel || meta.statusLabel || 'En juego'
                      : countdownText || pickLang(lang, { es: 'Por empezar', ca: 'Per començar', en: 'Scheduled' })}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {onOpenChampionsHub && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onOpenChampionsHub();
                    }}
                    className="min-h-11 px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-zinc-200 hover:text-white cursor-pointer transition-colors whitespace-nowrap"
                  >
                    {pickLang(lang, { es: 'Ver toda la jornada Champions', ca: 'Veure tota la jornada Champions', en: 'Full Champions matchday' })}
                  </button>
                )}
                {onOpenFootballHub && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onOpenFootballHub();
                    }}
                    className="min-h-11 px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-zinc-200 hover:text-white cursor-pointer transition-colors whitespace-nowrap"
                  >
                    {pickLang(lang, { es: 'Ir a Fútbol en Directo', ca: 'Anar a Futbol en Directe', en: 'Go to Football Hub' })}
                  </button>
                )}
              </div>
            </div>
          )}

          {activeTab === 'alineaciones' && (
            <div>
              {loadingDetails && !hasLineups ? (
                <div className="py-10 flex flex-col items-center gap-2 text-xs text-zinc-400">
                  <Loader2 className="w-5 h-5 animate-spin text-[#9146FF]" />
                  <span>Cargando alineaciones oficiales...</span>
                </div>
              ) : hasLineups ? (
                <LineupsTab
                  lang={lang}
                  details={details}
                  resolvedState={resolvedState}
                  homeShort={meta.homeShort}
                  awayShort={meta.awayShort}
                  hasAnyHeight={hasAnyHeight}
                  lineupMetric={lineupMetric}
                  setLineupMetric={setLineupMetric}
                  lineupTeamView={lineupTeamView}
                  setLineupTeamView={setLineupTeamView}
                  selectedPlayer={selectedPlayer}
                  setSelectedPlayer={setSelectedPlayer}
                />
              ) : (
                <div className="py-10 text-center space-y-2">
                  <Users className="w-7 h-7 text-zinc-500 mx-auto" />
                  <p className="text-sm font-semibold text-zinc-200">
                    {pickLang(lang, {
                      es: 'Alineaciones oficiales pendientes de publicación',
                      ca: 'Alineacions oficials pendents de publicació',
                      en: 'Official lineups not published yet',
                    })}
                  </p>
                  <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                    {pickLang(lang, {
                      es: 'La UEFA publica los onces titulares aproximadamente una hora antes del inicio. Esta vista se actualiza sola.',
                      ca: 'La UEFA publica els onzes titulars aproximadament una hora abans de l’inici.',
                      en: 'Official starting XIs are released roughly 60 minutes before kickoff and refresh automatically here.',
                    })}
                  </p>
                </div>
              )}
            </div>
          )}

          {activeTab === 'envivo' && (
            <div className="space-y-5">
              {hasLiveStats && details?.stats && (
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-zinc-400">
                    {pickLang(lang, { es: 'Estadísticas en vivo', ca: 'Estadístiques en viu', en: 'Live statistics' })}
                  </h3>
                  <div className="space-y-3">
                    {details.stats.slice(0, 8).map((st) => {
                      const hNum = parseFloat(String(st.homeValue || '0').replace(/[^0-9.]/g, '')) || 0;
                      const aNum = parseFloat(String(st.awayValue || '0').replace(/[^0-9.]/g, '')) || 0;
                      const total = hNum + aNum || 1;
                      const hPct = Math.round((hNum / total) * 100);
                      return (
                        <div key={st.key || st.label} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-mono font-bold text-white tabular-nums">
                              {st.homeValue}
                            </span>
                            <span className="text-zinc-400">{st.label}</span>
                            <span className="font-mono font-bold text-white tabular-nums">
                              {st.awayValue}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden flex">
                            <div
                              className="h-full bg-sky-400"
                              style={{ width: `${hPct}%` }}
                            />
                            <div
                              className="h-full bg-[#9146FF]"
                              style={{ width: `${100 - hPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {hasEvents || (details?.commentary && details.commentary.length > 0) ? (
                <CommentaryTab
                  lang={lang}
                  details={details}
                  resolvedState={resolvedState}
                  homeShort={meta.homeShort}
                  awayShort={meta.awayShort}
                />
              ) : !hasLiveStats ? (
                <div className="py-10 text-center space-y-2">
                  <Activity className="w-7 h-7 text-zinc-500 mx-auto" />
                  <p className="text-sm font-semibold text-zinc-200">
                    {pickLang(lang, {
                      es: 'El partido aún no ha comenzado',
                      ca: 'El partit encara no ha començat',
                      en: 'The match has not kicked off yet',
                    })}
                  </p>
                  <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                    {pickLang(lang, {
                      es: `Cuando empiece a las ${localKickoffTime || '—'}, aquí verás el marcador, goles, tarjetas y estadísticas reales al instante.`,
                      ca: `Quan comenci a les ${localKickoffTime || '—'}, aquí veuràs el marcador i les estadístiques en directe.`,
                      en: `Once kickoff begins at ${localKickoffTime || '—'}, live score, goals, cards, and real match stats will update automatically here.`,
                    })}
                  </p>
                </div>
              ) : null}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
