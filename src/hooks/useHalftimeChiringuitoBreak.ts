import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { safeFetchJson } from '../utils/safeFetchJson';
import type { FootballMatchDetails, VideoState } from '../types';
import type { ActiveSportsMatchMeta } from './useLiveSportsMatchDetails';

export interface ChiringuitoLiveCandidate {
  videoId: string;
  title: string;
  channelName?: string;
  viewerText?: string;
}

export interface ChiringuitoLiveProbe {
  isLiveNow: boolean;
  activeStream?: ChiringuitoLiveCandidate | null;
  candidates?: ChiringuitoLiveCandidate[];
}

export interface HalftimeBreakSnapshot {
  savedVideoState: VideoState;
  homeTeam: string;
  awayTeam: string;
  chiringuitoTitle: string;
  chiringuitoStreamKey?: string;
  autoReturnEnabled: boolean;
}

export interface HalftimeChiringuitoState {
  showPrompt: boolean;
  isWatchingChiringuitoBreak: boolean;
  isSwitching: boolean;
  statusNotice: string | null;
  liveProbe: ChiringuitoLiveProbe | null;
  snapshot: HalftimeBreakSnapshot | null;
  matchSummary: {
    homeTeam: string;
    awayTeam: string;
    homeScore: string;
    awayScore: string;
    statusLabel: string;
  };
  switchToChiringuitoInside: (
    mode: 'inside' | 'mega',
    candidate?: ChiringuitoLiveCandidate
  ) => Promise<void>;
  refreshChiringuitoProbe: () => Promise<void>;
  returnToSavedMatch: () => void;
  toggleAutoReturn: () => void;
  dismissPrompt: () => void;
}

interface UseHalftimeChiringuitoBreakOptions {
  videoState: VideoState;
  activeSportsMatch: ActiveSportsMatchMeta | null;
  activeMatchDetails: FootballMatchDetails | null;
  userName: string;
  onSyncAction: (
    action: 'play' | 'pause' | 'seek' | 'change_url',
    overrides?: Partial<VideoState>
  ) => void;
}

function isMatchHalftimeStatus(statusText: string): boolean {
  const s = statusText.toLowerCase();
  return /\b(ht|descanso|half\s*time|entretiempo|mitja\s*part|break)\b/.test(s);
}

function isMatchSecondHalfResumed(statusText: string): boolean {
  const s = statusText.toLowerCase();
  const minMatch = s.match(/(\d{2})'/);
  if (minMatch) {
    const minute = Number(minMatch[1]);
    if (minute >= 46 && minute <= 125) return true;
  }
  return /\b(2nd|2a\s*parte|second\s*half)\b/.test(s);
}

export function useHalftimeChiringuitoBreak({
  videoState,
  activeSportsMatch,
  activeMatchDetails,
  userName,
  onSyncAction,
}: UseHalftimeChiringuitoBreakOptions): HalftimeChiringuitoState {
  const [snapshot, setSnapshot] = useState<HalftimeBreakSnapshot | null>(null);
  const [dismissedMatchKey, setDismissedMatchKey] = useState<string>('');
  const [isSwitching, setIsSwitching] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [liveProbe, setLiveProbe] = useState<ChiringuitoLiveProbe | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const matchSummary = useMemo(() => {
    const homeTeam = activeMatchDetails?.homeTeam || activeSportsMatch?.homeTeam || '';
    const awayTeam = activeMatchDetails?.awayTeam || activeSportsMatch?.awayTeam || '';
    const homeScore = String(activeMatchDetails?.homeScore ?? '0');
    const awayScore = String(activeMatchDetails?.awayScore ?? '0');
    const statusLabel = String(
      activeMatchDetails?.statusText || activeSportsMatch?.statusText || ''
    );
    return { homeTeam, awayTeam, homeScore, awayScore, statusLabel };
  }, [activeMatchDetails, activeSportsMatch]);

  const matchKey = `${matchSummary.homeTeam}|${matchSummary.awayTeam}`;
  const isHalftime = Boolean(
    activeSportsMatch &&
      videoState.mode !== 'idle' &&
      isMatchHalftimeStatus(matchSummary.statusLabel)
  );
  const isWatchingChiringuitoBreak = Boolean(snapshot);
  const showPrompt =
    isHalftime && !isWatchingChiringuitoBreak && dismissedMatchKey !== matchKey;

  const refreshChiringuitoProbe = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const data = await safeFetchJson<ChiringuitoLiveProbe>('/api/sports/chiringuito-live', {
        signal: ctrl.signal,
      });
      if (!ctrl.signal.aborted && data) {
        setLiveProbe(data);
      }
    } catch {
      // ignore probe errors
    }
  }, []);

  useEffect(() => {
    if (!showPrompt && !isWatchingChiringuitoBreak) return undefined;
    void refreshChiringuitoProbe();
    return () => {
      abortRef.current?.abort();
    };
  }, [isWatchingChiringuitoBreak, refreshChiringuitoProbe, showPrompt]);

  const returnToSavedMatch = useCallback(() => {
    if (!snapshot) return;
    const saved = snapshot.savedVideoState;
    setSnapshot(null);
    setStatusNotice(null);
    onSyncAction('change_url', {
      ...saved,
      isPlaying: true,
      lastUpdated: Date.now(),
      updatedBy: userName,
    });
  }, [onSyncAction, snapshot, userName]);

  useEffect(() => {
    if (!snapshot || !snapshot.autoReturnEnabled) return;
    if (isMatchSecondHalfResumed(matchSummary.statusLabel)) {
      returnToSavedMatch();
    }
  }, [matchSummary.statusLabel, returnToSavedMatch, snapshot]);

  const switchToChiringuitoInside = useCallback(
    async (mode: 'inside' | 'mega', candidate?: ChiringuitoLiveCandidate) => {
      setIsSwitching(true);
      setStatusNotice(null);
      try {
        const savedVideoState: VideoState = snapshot?.savedVideoState ?? { ...videoState };
        if (mode === 'inside') {
          const picked = candidate || liveProbe?.activeStream || liveProbe?.candidates?.[0];
          if (!picked?.videoId) {
            setStatusNotice('El Chiringuito Inside no está emitiendo en directo en este momento.');
            return;
          }
          const ytUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(picked.videoId)}`;
          setSnapshot({
            savedVideoState,
            homeTeam: matchSummary.homeTeam || 'Partido',
            awayTeam: matchSummary.awayTeam || '',
            chiringuitoTitle: picked.title || 'El Chiringuito Inside',
            chiringuitoStreamKey: `inside:${picked.videoId}`,
            autoReturnEnabled: snapshot?.autoReturnEnabled ?? true,
          });
          onSyncAction('change_url', {
            mode: 'youtube',
            url: ytUrl,
            rawSourceUrl: ytUrl,
            title: picked.title || 'El Chiringuito Inside',
            subtitle: 'Descanso · El Chiringuito Inside',
            isLive: true,
            isPlaying: true,
            currentTime: 0,
            tracks: [],
            activeTrackIndex: 0,
            lastUpdated: Date.now(),
            updatedBy: userName,
          });
        } else {
          const megaData = await safeFetchJson<{ streamUrl?: string; mode?: VideoState['mode'] }>(
            '/api/extract/tdt-stream?channel=mega'
          );
          if (!megaData?.streamUrl) {
            setStatusNotice('No se pudo conectar con MEGA en directo ahora mismo.');
            return;
          }
          setSnapshot({
            savedVideoState,
            homeTeam: matchSummary.homeTeam || 'Partido',
            awayTeam: matchSummary.awayTeam || '',
            chiringuitoTitle: 'MEGA · El Chiringuito',
            chiringuitoStreamKey: 'mega',
            autoReturnEnabled: snapshot?.autoReturnEnabled ?? true,
          });
          onSyncAction('change_url', {
            mode: megaData.mode || 'hls',
            url: megaData.streamUrl,
            rawSourceUrl: megaData.streamUrl,
            title: 'MEGA · El Chiringuito',
            subtitle: 'Descanso · MEGA TV',
            isLive: true,
            isPlaying: true,
            currentTime: 0,
            tracks: [
              {
                label: 'MEGA HD',
                lang: 'ES',
                quality: 'HD',
                sourceUrl: megaData.streamUrl,
                resolverType: 'tdt_hls',
                resolvedStreamUrl: megaData.streamUrl,
              },
            ],
            activeTrackIndex: 0,
            lastUpdated: Date.now(),
            updatedBy: userName,
          });
        }
      } catch {
        setStatusNotice('No se pudo abrir la emisión de descanso.');
      } finally {
        setIsSwitching(false);
      }
    },
    [liveProbe, matchSummary.awayTeam, matchSummary.homeTeam, onSyncAction, snapshot, userName, videoState]
  );

  const toggleAutoReturn = useCallback(() => {
    setSnapshot((prev) =>
      prev ? { ...prev, autoReturnEnabled: !prev.autoReturnEnabled } : prev
    );
  }, []);

  const dismissPrompt = useCallback(() => {
    setDismissedMatchKey(matchKey);
  }, [matchKey]);

  return {
    showPrompt,
    isWatchingChiringuitoBreak,
    isSwitching,
    statusNotice,
    liveProbe,
    snapshot,
    matchSummary,
    switchToChiringuitoInside,
    refreshChiringuitoProbe,
    returnToSavedMatch,
    toggleAutoReturn,
    dismissPrompt,
  };
}
