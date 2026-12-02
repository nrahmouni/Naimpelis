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
  const todayMadrid = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
  })
    .format(new Date())
    .replace(/-/g, '');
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
      if (!activeSportsMatch) return;
      activeMatchAbortRef.current?.abort();
      const ctrl = new AbortController();
      activeMatchAbortRef.current = ctrl;
      if (showSpinner) setLoadingActiveMatchDetails(true);
      try {
        const params = buildMatchDetailsQueryParams(activeSportsMatch);
        const res = await fetch(`/api/sports/match-details?${params.toString()}`, {
          signal: ctrl.signal,
        });
        const data = (await res.json()) as {
          success?: boolean;
          details?: FootballMatchDetails;
        };
        if (!ctrl.signal.aborted && data?.success && data.details) {
          setActiveMatchDetails((prev) => ({
            ...data.details!,
            lastGoalSignal: prev?.lastGoalSignal,
            lastDisallowedSignal: prev?.lastDisallowedSignal,
          }));
        }
      } catch {
        // ignore transient errors or aborts
      } finally {
        if (!ctrl.signal.aborted) {
          setLoadingActiveMatchDetails(false);
        }
      }
    },
    [activeSportsMatch]
  );

  const matchSseEnabled = Boolean(
    activeSportsMatch &&
      !(videoMode === 'idle' && !isExtracting) &&
      activeMatchDetails?.statusState !== 'finished'
  );
  useLiveCatalogPush(matchSseEnabled);

  // Initial fetch + shared multiplexed SSE Push (1 connection per tab) + 20s visibility fallback
  useEffect(() => {
    if (!activeSportsMatch) {
      activeMatchAbortRef.current?.abort();
      setActiveMatchDetails(null);
      setLoadingActiveMatchDetails(false);
      return;
    }

    refreshActiveMatchDetails(true);

    if (videoMode === 'idle' && !isExtracting) return;
    if (activeMatchDetails?.statusState === 'finished') return;

    let sseHealthy = false;
    const todayMadrid = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Madrid',
    })
      .format(new Date())
      .replace(/-/g, '');

    subscribeMatchOnSharedSse({
      eventId: activeSportsMatch.eventId,
      fotmobMatchId: activeSportsMatch.fotmobMatchId,
      leagueSlug: activeSportsMatch.leagueSlug,
      homeTeam: activeSportsMatch.homeTeam,
      awayTeam: activeSportsMatch.awayTeam,
      dateKey: todayMadrid,
    });

    const onMatchSnapshot = (ev: Event) => {
      const parsed = (ev as CustomEvent<{ details?: FootballMatchDetails }>).detail;
      if (!parsed?.details) return;
      sseHealthy = true;
      setActiveMatchDetails((prev) => ({
        ...parsed.details!,
        lastGoalSignal: prev?.lastGoalSignal,
        lastDisallowedSignal: prev?.lastDisallowedSignal,
      }));
      setLoadingActiveMatchDetails(false);
    };

    const onMatchGoal = (ev: Event) => {
      const goalSignal = (ev as CustomEvent<LiveGoalSseSignal>).detail;
      if (!goalSignal) return;
      sseHealthy = true;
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
      sseHealthy = true;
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
      if (!sseHealthy && document.visibilityState === 'visible') {
        refreshActiveMatchDetails(false);
      }
    }, 20_000);

    const onVisChange = () => {
      if (document.visibilityState === 'visible' && !sseHealthy) {
        refreshActiveMatchDetails(false);
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      subscribeMatchOnSharedSse(null);
      window.removeEventListener('riffan:match-snapshot', onMatchSnapshot);
      window.removeEventListener('riffan:match-goal', onMatchGoal);
      window.removeEventListener('riffan:match-goal-disallowed', onMatchGoalDisallowed);
      clearInterval(fallbackTimer);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [
    activeSportsMatch,
    videoMode,
    isExtracting,
    activeMatchDetails?.statusState,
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
