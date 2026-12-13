import { useEffect, useRef, useState } from 'react';
import type { VideoState } from '../../types';
import type { PlayerMatchContext } from '../../components/player/playerTypes';

export type VisualFeedStatus =
  | 'live_match'
  | 'slate_waiting'
  | 'promo_trap'
  | 'live_broadcast_other'
  | 'unknown';

export interface VisualStatusEntry {
  status: VisualFeedStatus;
  confidence?: number;
  reason?: string;
  checkedAt: number;
}

interface UseLiveVisualWatchdogOptions {
  videoState: VideoState;
  matchContext: PlayerMatchContext | null;
  isMinimized: boolean;
  onSelectTrack: (trackIndex: number, currentTimeSec: number) => void;
  onSlateStuck?: (reason: string) => void;
  showTransientToast: (msg: string) => void;
}

const AUTO_SWITCH_COOLDOWN_MS = 120_000;
const STARTUP_SLATE_WINDOW_MS = 45_000;

export function lookupVisualStatus(
  trackSourceUrl: string,
  map: Record<string, VisualStatusEntry> | undefined
): VisualStatusEntry | null {
  if (!trackSourceUrl || !map) return null;
  if (map[trackSourceUrl]) return map[trackSourceUrl];
  const clean = trackSourceUrl.trim();
  if (map[clean]) return map[clean];
  return null;
}

export function useLiveVisualWatchdog({
  videoState,
  matchContext,
  isMinimized,
  onSelectTrack,
  onSlateStuck,
  showTransientToast,
}: UseLiveVisualWatchdogOptions) {
  const [visualStatusByUrl, setVisualStatusByUrl] = useState<Record<string, VisualStatusEntry>>({});
  const autoSwitchedUrlsRef = useRef<Map<string, number>>(new Map());
  const confirmedLiveUrlRef = useRef<string>('');
  const cleanBroadcastCountRef = useRef<{ url: string; count: number }>({ url: '', count: 0 });
  const consecutiveSlateCountRef = useRef<{ url: string; count: number }>({ url: '', count: 0 });
  const trackStartedAtRef = useRef<number>(Date.now());
  const onSelectTrackRef = useRef(onSelectTrack);
  onSelectTrackRef.current = onSelectTrack;
  const onSlateStuckRef = useRef(onSlateStuck);
  onSlateStuckRef.current = onSlateStuck;
  const showToastRef = useRef(showTransientToast);
  showToastRef.current = showTransientToast;
  const videoStateRef = useRef(videoState);
  videoStateRef.current = videoState;

  useEffect(() => {
    const isSportsChannelLabel =
      /\b(laliga|dazn|movistar|m\+\s*(?:liga|deportes|campeones|vamos|plus)|espn|dsports|tnt\s*sports|sky\s*sports|bein|eurosport|rbtv|hypermotion|nhl|nba|nfl|mlb|gol\s*play|teledeporte|vamos|sport\s*tv|f1|motogp|ufc|combat)\b/i.test(
        `${videoState.title || ''} ${videoState.subtitle || ''} ${
          videoState.tracks?.[videoState.activeTrackIndex]?.label || ''
        }`
      );
    const hasInspectableMultiTrack =
      Array.isArray(videoState.tracks) &&
      videoState.tracks.length > 1 &&
      videoState.tracks.some((t) =>
        /^\/api\/(?:providers\/live|futbolvivo\/live|hls-proxy)\b/i.test(String(t.sourceUrl || ''))
      );
    const canInspect =
      Boolean(videoState.isLive) &&
      (Boolean(matchContext) || isSportsChannelLabel || hasInspectableMultiTrack) &&
      !isMinimized &&
      (videoState.mode === 'hls' || videoState.mode === 'direct') &&
      Boolean(videoState.url);

    if (!canInspect) return;

    trackStartedAtRef.current = Date.now();
    consecutiveSlateCountRef.current = { url: videoState.url, count: 0 };
    cleanBroadcastCountRef.current = { url: videoState.url, count: 0 };

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let abortCtrl: AbortController | null = null;

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return;
      if (timerId) clearTimeout(timerId);
      timerId = setTimeout(() => {
        void runProbeCycle();
      }, delayMs);
    };

    const runProbeCycle = async () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.hidden) {
        scheduleNext(18_000);
        return;
      }

      const vs = videoStateRef.current;
      const tracks = Array.isArray(vs.tracks) ? vs.tracks : [];
      const activeTrack = tracks[vs.activeTrackIndex];
      const activeUrl = activeTrack?.sourceUrl || vs.rawSourceUrl || vs.url;
      if (!activeUrl) {
        scheduleNext(26_000);
        return;
      }

      // Never touch a stable stream once live action was already confirmed on it
      if (confirmedLiveUrlRef.current === vs.url) {
        return;
      }

      const payloadTracks =
        tracks.length > 0
          ? tracks.map((t, idx) => ({
              sourceUrl: t.sourceUrl,
              resolvedStreamUrl: idx === vs.activeTrackIndex ? vs.url : undefined,
              resolverType: t.resolverType || 'tdt_hls',
            }))
          : [
              {
                sourceUrl: vs.rawSourceUrl || vs.url,
                resolvedStreamUrl: vs.url,
                resolverType: 'tdt_hls',
              },
            ];

      abortCtrl?.abort();
      abortCtrl = new AbortController();

      let nextIntervalMs = 35_000;
      try {
        const res = await fetch('/api/verify/visual-health', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            activeUrl,
            tracks: payloadTracks,
          }),
          signal: abortCtrl.signal,
        });

        if (!res.ok || cancelled) {
          scheduleNext(30_000);
          return;
        }

        const data = (await res.json()) as {
          success?: boolean;
          activeStatus?: VisualFeedStatus;
          results?: Record<
            string,
            {
              status: VisualFeedStatus;
              confidence?: number;
              reason?: string;
              checkedAt?: number;
            }
          >;
          recommendedSwitchUrl?: string | null;
          recommendedSwitchIndex?: number | null;
        };

        if (cancelled || !data?.success) {
          scheduleNext(30_000);
          return;
        }

        if (data.results && typeof data.results === 'object') {
          setVisualStatusByUrl((prev) => {
            const merged = { ...prev };
            for (const [key, val] of Object.entries(data.results!)) {
              if (!val || !val.status) continue;
              merged[key] = {
                status: val.status,
                confidence: val.confidence,
                reason: val.reason,
                checkedAt: val.checkedAt || Date.now(),
              };
            }
            return merged;
          });
        }

        const activeStatus = data.activeStatus || 'unknown';
        const withinStartupWindow = Date.now() - trackStartedAtRef.current <= STARTUP_SLATE_WINDOW_MS;

        if (activeStatus === 'live_match') {
          confirmedLiveUrlRef.current = vs.url;
          consecutiveSlateCountRef.current = { url: vs.url, count: 0 };
          cleanBroadcastCountRef.current = { url: vs.url, count: 2 };
          // Live sports action confirmed: stop background visual watchdog polling
          return;
        }

        if (activeStatus === 'live_broadcast_other') {
          consecutiveSlateCountRef.current = { url: vs.url, count: 0 };
          const cleanCount =
            cleanBroadcastCountRef.current.url === vs.url
              ? cleanBroadcastCountRef.current.count + 1
              : 1;
          cleanBroadcastCountRef.current = { url: vs.url, count: cleanCount };
          // Require 2 clean frames during startup window so animated 1001 promo loops cannot slip past
          if (cleanCount >= 2 || Date.now() - trackStartedAtRef.current > 25_000) {
            confirmedLiveUrlRef.current = vs.url;
            return;
          }
          scheduleNext(6_000);
          return;
        }

        if (activeStatus === 'promo_trap') {
          consecutiveSlateCountRef.current = { url: vs.url, count: 0 };
          cleanBroadcastCountRef.current = { url: vs.url, count: 0 };
          const lastSwitchAt =
            autoSwitchedUrlsRef.current.get(activeUrl) ||
            autoSwitchedUrlsRef.current.get(vs.url) ||
            0;
          const canAutoSwitch = Date.now() - lastSwitchAt > AUTO_SWITCH_COOLDOWN_MS;
          let targetIdx =
            typeof data.recommendedSwitchIndex === 'number' &&
            data.recommendedSwitchIndex >= 0 &&
            data.recommendedSwitchIndex !== vs.activeTrackIndex
              ? data.recommendedSwitchIndex
              : -1;
          if (targetIdx < 0 && tracks.length > 1) {
            const activeProv = String(activeUrl).match(/\/api\/providers\/live\/([^/]+)\//i)?.[1] || '';
            // Prefer a track from a different provider that isn't already flagged as promo_trap
            targetIdx = tracks.findIndex((t, idx) => {
              if (idx === vs.activeTrackIndex) return false;
              const src = String(t.sourceUrl || '');
              if (data.results?.[src]?.status === 'promo_trap') return false;
              const prov = src.match(/\/api\/providers\/live\/([^/]+)\//i)?.[1] || '';
              return !activeProv || prov !== activeProv;
            });
            if (targetIdx < 0) {
              targetIdx = tracks.findIndex((t, idx) => {
                if (idx === vs.activeTrackIndex) return false;
                const src = String(t.sourceUrl || '');
                return data.results?.[src]?.status !== 'promo_trap';
              });
            }
          }
          const withinManualGrace =
            Boolean(vs.manualTrackSelectedAt) &&
            Date.now() - Number(vs.manualTrackSelectedAt) < 22_000;
          if (!withinManualGrace && canAutoSwitch && targetIdx >= 0 && targetIdx !== vs.activeTrackIndex) {
            autoSwitchedUrlsRef.current.set(activeUrl, Date.now());
            autoSwitchedUrlsRef.current.set(vs.url, Date.now());
            showToastRef.current('Señal promocional (1001) descartada · Cambiando a señal alternativa...');
            onSelectTrackRef.current(targetIdx, 0);
            return;
          }
          if (withinManualGrace) {
            scheduleNext(10_000);
            return;
          }
          const trapReason =
            data.results?.[activeUrl]?.reason ||
            'Señal promocional (1001) detectada sin emisión en directo.';
          onSlateStuckRef.current?.(trapReason);
          return;
        }

        if (activeStatus === 'slate_waiting' && withinStartupWindow) {
          const curCount =
            consecutiveSlateCountRef.current.url === vs.url
              ? consecutiveSlateCountRef.current.count + 1
              : 1;
          consecutiveSlateCountRef.current = { url: vs.url, count: curCount };

          if (curCount < 2) {
            scheduleNext(2_500);
            return;
          }
          const withinManualGrace =
            Boolean(vs.manualTrackSelectedAt) &&
            Date.now() - Number(vs.manualTrackSelectedAt) < 22_000;
          const lastSwitchAt =
            autoSwitchedUrlsRef.current.get(activeUrl) ||
            autoSwitchedUrlsRef.current.get(vs.url) ||
            0;
          const canAutoSwitch = Date.now() - lastSwitchAt > AUTO_SWITCH_COOLDOWN_MS;
          const targetIdx =
            typeof data.recommendedSwitchIndex === 'number' &&
            data.recommendedSwitchIndex >= 0 &&
            data.recommendedSwitchIndex !== vs.activeTrackIndex
              ? data.recommendedSwitchIndex
              : -1;
          if (!withinManualGrace && canAutoSwitch && targetIdx >= 0) {
            autoSwitchedUrlsRef.current.set(activeUrl, Date.now());
            autoSwitchedUrlsRef.current.set(vs.url, Date.now());
            showToastRef.current('Cartel de espera detectado · Cambiando a emisión en directo...');
            onSelectTrackRef.current(targetIdx, 0);
          }
          return;
        } else {
          consecutiveSlateCountRef.current = { url: vs.url, count: 0 };
          nextIntervalMs = activeStatus === 'unknown' ? 5_000 : 14_000;
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        nextIntervalMs = 30_000;
      }

      if (Date.now() - trackStartedAtRef.current <= STARTUP_SLATE_WINDOW_MS) {
        scheduleNext(nextIntervalMs);
      }
    };

    // Wait 2.5s so initial buffering completes while catching 1001 promo loops and slates quickly
    scheduleNext(2_500);

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
      abortCtrl?.abort();
    };
  }, [
    videoState.isLive,
    videoState.mode,
    videoState.url,
    videoState.activeTrackIndex,
    matchContext?.homeTeam,
    matchContext?.awayTeam,
    isMinimized,
  ]);

  return {
    visualStatusByUrl,
  };
}
