import { useCallback, useEffect, useRef, useState } from 'react';
import { safeFetchJson } from '../utils/safeFetchJson';
import type { FootballMatchDetails, VideoState } from '../types';

export interface ActiveSportsMatchMeta {
  id?: string;
  eventId?: string;
  fotmobMatchId?: string;
  homeTeam: string;
  awayTeam: string;
  competition?: string;
  statusText?: string;
  homeLogo?: string;
  awayLogo?: string;
  kickoffTime?: string;
}

interface UseLiveSportsMatchDetailsOptions {
  videoMode: VideoState['mode'];
  videoIsLive?: boolean;
  videoTitle?: string;
  videoSubtitle?: string;
  isExtracting?: boolean;
}

export function useLiveSportsMatchDetails({
  videoMode,
  videoIsLive,
  videoTitle,
  videoSubtitle,
  isExtracting,
}: UseLiveSportsMatchDetailsOptions) {
  const [activeSportsMatch, setActiveSportsMatch] = useState<ActiveSportsMatchMeta | null>(null);
  const [activeMatchDetails, setActiveMatchDetails] = useState<FootballMatchDetails | null>(null);
  const [loadingActiveMatchDetails, setLoadingActiveMatchDetails] = useState<boolean>(false);
  const [showLiveMatchDock, setShowLiveMatchDock] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);
  const activeMatchRef = useRef<ActiveSportsMatchMeta | null>(activeSportsMatch);
  activeMatchRef.current = activeSportsMatch;

  const refreshActiveMatchDetails = useCallback(async () => {
    const match = activeMatchRef.current;
    if (!match) return;

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoadingActiveMatchDetails(true);

    try {
      const params = new URLSearchParams();
      if (match.fotmobMatchId) params.set('matchId', match.fotmobMatchId);
      if (match.eventId) params.set('eventId', match.eventId);
      if (match.homeTeam) params.set('homeTeam', match.homeTeam);
      if (match.awayTeam) params.set('awayTeam', match.awayTeam);
      if (match.competition) params.set('competition', match.competition);

      const data = await safeFetchJson<{ details?: FootballMatchDetails } & Partial<FootballMatchDetails>>(
        `/api/sports/match-details?${params.toString()}`,
        { signal: ctrl.signal }
      );
      if (ctrl.signal.aborted || !data) return;
      const details = (data.details || data) as FootballMatchDetails;
      if (details && (details.homeTeam || details.awayTeam)) {
        setActiveMatchDetails(details);
      }
    } catch {
      // Keep previous details on transient poll failure
    } finally {
      if (!ctrl.signal.aborted) {
        setLoadingActiveMatchDetails(false);
      }
    }
  }, []);

  useEffect(() => {
    if (videoMode === 'idle' && !isExtracting) {
      setActiveSportsMatch(null);
      setActiveMatchDetails(null);
      setShowLiveMatchDock(false);
      return;
    }

    if (!activeSportsMatch && videoIsLive && videoTitle) {
      const vsMatch = videoTitle.match(/^(.+?)\s+(?:vs\.?|v|-)\s+(.+?)$/i);
      if (vsMatch) {
        setActiveSportsMatch({
          homeTeam: vsMatch[1].trim(),
          awayTeam: vsMatch[2].trim(),
          competition: videoSubtitle || undefined,
        });
      }
    }
  }, [activeSportsMatch, isExtracting, videoIsLive, videoMode, videoSubtitle, videoTitle]);

  useEffect(() => {
    if (!activeSportsMatch) return undefined;
    void refreshActiveMatchDetails();
    const timer = window.setInterval(() => {
      void refreshActiveMatchDetails();
    }, 35_000);
    return () => {
      window.clearInterval(timer);
      abortRef.current?.abort();
    };
  }, [activeSportsMatch, refreshActiveMatchDetails]);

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
