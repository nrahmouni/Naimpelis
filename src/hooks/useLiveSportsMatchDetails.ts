import { useCallback, useEffect, useRef, useState } from 'react';
import { subscribeMatchOnSharedSse, useLiveCatalogPush } from './useCatalogQueries';
import type {
  FootballMatchDetails,
  LiveDisallowedGoalSseSignal,
  LiveGoalSseSignal,
  SportsMatch,
  VideoState,
} from '../types';

export type ActiveSportsMatchMeta = NonNullable<SportsMatch['matchMeta']> & {
  competition?: string;
};

interface UseLiveSportsMatchDetailsOptions {
  videoMode: VideoState['mode'];
  videoIsLive: boolean;
  videoTitle: string;
  videoSubtitle?: string;
  isExtracting: boolean;
}

function buildMatchDetailsQueryParams(match: ActiveSportsMatchMeta): URLSearchParams {
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const todayMadrid = ['year','month','day'].map(type => parts.find(part => part.type === type)?.value || '').join('');
  const params = new URLSearchParams();
  if (match.eventId) params.set('eventId', match.eventId);
  if (match.fotmobMatchId) {
    params.set('fotmobMatchId', match.fotmobMatchId);
  }
  if (match.leagueSlug) {
    params.set('leagueSlug', match.leagueSlug);
  }
  if (match.homeTeam) params.set('homeTeam', match.homeTeam);
  if (match.awayTeam) params.set('awayTeam', match.awayTeam);
  params.set('date', todayMadrid);
  return params;
}

export function mergeMatchSnapshot(previous: FootballMatchDetails | null, incoming: FootballMatchDetails): FootballMatchDetails {
  if (!previous) return incoming;
  const sameMatch = (Boolean(previous.eventId && incoming.eventId && previous.eventId === incoming.eventId) ||
    Boolean(previous.fotmobMatchId && incoming.fotmobMatchId && previous.fotmobMatchId === incoming.fotmobMatchId) ||
    Boolean(previous.homeTeam && previous.awayTeam && previous.homeTeam === incoming.homeTeam && previous.awayTeam === incoming.awayTeam));
  if (!sameMatch) return incoming;
  if (previous.updatedAt && incoming.updatedAt && incoming.updatedAt < previous.updatedAt) return previous;
  return {
    ...previous, ...incoming,
    homeLineup: incoming.homeLineup?.starters?.length ? incoming.homeLineup : previous.homeLineup,
    awayLineup: incoming.awayLineup?.starters?.length ? incoming.awayLineup : previous.awayLineup,
    lineupsConfirmed: incoming.lineupsConfirmed || previous.lineupsConfirmed,
    stats: incoming.stats?.length ? incoming.stats : previous.stats,
    events: incoming.events?.length ? incoming.events : previous.events,
    commentary: incoming.commentary?.length ? incoming.commentary : previous.commentary,
    shotsMap: incoming.shotsMap?.length ? incoming.shotsMap : previous.shotsMap,
    momentum: incoming.momentum?.length ? incoming.momentum : previous.momentum,
    standings: incoming.standings?.groups?.length ? incoming.standings : previous.standings,
    statsByPeriod: incoming.statsByPeriod ? {
      all: incoming.statsByPeriod.all?.length ? incoming.statsByPeriod.all : previous.statsByPeriod?.all || [],
      firstHalf: incoming.statsByPeriod.firstHalf?.length ? incoming.statsByPeriod.firstHalf : previous.statsByPeriod?.firstHalf || [],
      secondHalf: incoming.statsByPeriod.secondHalf?.length ? incoming.statsByPeriod.secondHalf : previous.statsByPeriod?.secondHalf || [],
    } : previous.statsByPeriod,
    lastGoalSignal: previous.lastGoalSignal,
    lastDisallowedSignal: previous.lastDisallowedSignal,
  };
}

export function useLiveSportsMatchDetails({
  videoMode,
  videoIsLive,
  videoTitle,
  videoSubtitle,
  isExtracting,
}: UseLiveSportsMatchDetailsOptions) {
  const [activeSportsMatch, setActiveSportsMatch] = useState<ActiveSportsMatchMeta | null>(
    null
  );
  const [activeMatchDetails, setActiveMatchDetails] = useState<FootballMatchDetails | null>(
    null
  );
  const [loadingActiveMatchDetails, setLoadingActiveMatchDetails] = useState<boolean>(false);
  const [showLiveMatchDock, setShowLiveMatchDock] = useState<boolean>(true);
  const activeMatchAbortRef = useRef<AbortController | null>(null);
  const matchQuery = activeSportsMatch ? buildMatchDetailsQueryParams(activeSportsMatch).toString() : '';
  const matchQueryRef = useRef(matchQuery);
  matchQueryRef.current = matchQuery;
  const matchSessionActive = Boolean(matchQuery && (videoMode !== 'idle' || isExtracting));
  const matchFinishedRef = useRef(false);
  // A final score is not a complete match report. Keep polling if the
  // final snapshot lacks official lineups or match statistics.
  matchFinishedRef.current = activeMatchDetails?.statusState === 'finished' &&
    Boolean(activeMatchDetails.stats?.length && activeMatchDetails.homeLineup?.starters?.length &&
      activeMatchDetails.awayLineup?.starters?.length);

  // Keep live Football Match Center synced with room state (for host + guests joining mid-match)
  useEffect(() => {
    if (videoMode === 'idle' && !isExtracting) {
      setActiveSportsMatch(null);
      setActiveMatchDetails(null);
      return;
    }
    if (videoMode !== 'idle' && videoIsLive && !activeSportsMatch) {
      const cleanedTitle = (videoTitle || '').replace(/\s+·\s+.*$/, '').trim();
      const parts = cleanedTitle.split(/\s+(?:vs\.?|v|-)\s+/i);
      const isGenericChannelSuffix = (val: string) =>
        /^(hd|fhd|uhd|4k|sd|live|directo|en vivo|es|en|cat|tv|1|2)$/i.test(val.trim());
      if (
        parts.length === 2 &&
        parts[0].trim().length >= 2 &&
        parts[1].trim().length >= 2 &&
        !isGenericChannelSuffix(parts[1])
      ) {
        setActiveSportsMatch({
          homeTeam: parts[0].trim(),
          awayTeam: parts[1].trim(),
          competition: videoSubtitle || undefined,
        });
        setShowLiveMatchDock(true);
      }
    }
  }, [videoMode, videoIsLive, videoTitle, videoSubtitle, isExtracting, activeSportsMatch]);

  const refreshActiveMatchDetails = useCallback(
    async (showSpinner = false) => {
      if (!matchQuery || activeMatchAbortRef.current) return;
      const ctrl = new AbortController();
      const timeout = setTimeout(() => ctrl.abort(), 20_000);
      activeMatchAbortRef.current = ctrl;
      if (showSpinner) setLoadingActiveMatchDetails(true);
      try {
        const res = await fetch(`/api/sports/match-details?${matchQuery}`, {
          signal: ctrl.signal,
          cache: 'no-store',
        });
        const data = (await res.json()) as {
          success?: boolean;
          details?: FootballMatchDetails;
        };
        if (!ctrl.signal.aborted && matchQueryRef.current === matchQuery && res.ok && data?.success && data.details && data.details.source !== 'none') {
          setActiveMatchDetails(prev => mergeMatchSnapshot(prev, data.details!));
        }
      } catch {
        // ignore transient errors or aborts
      } finally {
        clearTimeout(timeout);
        const ownsRequest = activeMatchAbortRef.current === ctrl;
        if (ownsRequest) activeMatchAbortRef.current = null;
        if (ownsRequest && matchQueryRef.current === matchQuery) {
          setLoadingActiveMatchDetails(false);
        }
      }
    },
    [matchQuery]
  );

  const matchSseEnabled = Boolean(
    activeSportsMatch &&
      !(videoMode === 'idle' && !isExtracting) &&
      activeMatchDetails?.statusState !== 'finished'
  );
  useLiveCatalogPush(matchSseEnabled);

  // Initial fetch + shared multiplexed SSE Push (1 connection per tab) + 20s visibility fallback
  useEffect(() => {
    if (!matchQuery) {
      activeMatchAbortRef.current?.abort();
      activeMatchAbortRef.current = null;
      setActiveMatchDetails(null);
      setLoadingActiveMatchDetails(false);
      return;
    }

    if (!matchSessionActive) return;
    refreshActiveMatchDetails(true);

    let lastSnapshotAt = 0;
    const queryParams = new URLSearchParams(matchQuery);
    subscribeMatchOnSharedSse({
      eventId: queryParams.get('eventId') || undefined,
      fotmobMatchId: queryParams.get('fotmobMatchId') || undefined,
      leagueSlug: queryParams.get('leagueSlug') || undefined,
      homeTeam: queryParams.get('homeTeam') || undefined,
      awayTeam: queryParams.get('awayTeam') || undefined,
      dateKey: queryParams.get('date') || undefined,
    });

    const onMatchSnapshot = (ev: Event) => {
      const parsed = (ev as CustomEvent<{ details?: FootballMatchDetails }>).detail;
      if (!parsed?.details || parsed.details.source === 'none' || matchQueryRef.current !== matchQuery) return;
      const details = parsed.details;
      const normalize = (value?: string) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
      const matchesId = Boolean(queryParams.get('eventId') && queryParams.get('eventId') === details.eventId ||
        queryParams.get('fotmobMatchId') && queryParams.get('fotmobMatchId') === details.fotmobMatchId);
      const matchesTeams = Boolean(queryParams.get('homeTeam') && queryParams.get('awayTeam') &&
        normalize(queryParams.get('homeTeam') || undefined) === normalize(details.homeTeam) &&
        normalize(queryParams.get('awayTeam') || undefined) === normalize(details.awayTeam));
      if (!matchesId && !matchesTeams) return;
      // A score-only push must not permanently suppress richer HTTP data.
      if (details.stats?.length && details.homeLineup?.starters?.length && details.awayLineup?.starters?.length) lastSnapshotAt = Date.now();
      setActiveMatchDetails(prev => mergeMatchSnapshot(prev, details));
      setLoadingActiveMatchDetails(false);
    };

    const onMatchGoal = (ev: Event) => {
      const goalSignal = (ev as CustomEvent<LiveGoalSseSignal>).detail;
      if (!goalSignal) return;
      setActiveMatchDetails((prev) =>
        prev
          ? {
              ...prev,
              homeScore: String(goalSignal.homeScore),
              awayScore: String(goalSignal.awayScore),
              lastGoalSignal: goalSignal,
            }
          : prev
      );
    };

    const onMatchGoalDisallowed = (ev: Event) => {
      const varSignal = (ev as CustomEvent<LiveDisallowedGoalSseSignal>).detail;
      if (!varSignal) return;
      setActiveMatchDetails((prev) =>
        prev
          ? {
              ...prev,
              homeScore: String(varSignal.homeScore),
              awayScore: String(varSignal.awayScore),
              lastDisallowedSignal: varSignal,
            }
          : prev
      );
    };

    window.addEventListener('riffan:match-snapshot', onMatchSnapshot);
    window.addEventListener('riffan:match-goal', onMatchGoal);
    window.addEventListener('riffan:match-goal-disallowed', onMatchGoalDisallowed);

    const fallbackTimer = setInterval(() => {
      if (!matchFinishedRef.current && Date.now() - lastSnapshotAt >= 25_000 && document.visibilityState === 'visible') {
        refreshActiveMatchDetails(false);
      }
    }, 20_000);

    const onVisChange = () => {
      if (!matchFinishedRef.current && document.visibilityState === 'visible' && Date.now() - lastSnapshotAt >= 25_000) {
        refreshActiveMatchDetails(false);
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      activeMatchAbortRef.current?.abort();
      activeMatchAbortRef.current = null;
      subscribeMatchOnSharedSse(null);
      window.removeEventListener('riffan:match-snapshot', onMatchSnapshot);
      window.removeEventListener('riffan:match-goal', onMatchGoal);
      window.removeEventListener('riffan:match-goal-disallowed', onMatchGoalDisallowed);
      clearInterval(fallbackTimer);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [
    matchQuery,
    matchSessionActive,
    refreshActiveMatchDetails,
  ]);

  return {
    activeSportsMatch,
    setActiveSportsMatch,
    activeMatchDetails,
    setActiveMatchDetails,
    loadingActiveMatchDetails,
    showLiveMatchDock,
    setShowLiveMatchDock,
    refreshActiveMatchDetails,
  };
}
