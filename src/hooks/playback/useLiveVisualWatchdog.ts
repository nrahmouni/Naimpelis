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

const EMPTY_VISUAL_STATUS: Record<string, VisualStatusEntry> = {};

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

/**
 * Intentionally inert: background visual probing opened competing upstream sockets
 * against single-slot IPTV providers and caused unsolicited mid-playback channel switches
 * and error banners during commercials or brief buffering.
 */
export function useLiveVisualWatchdog(_options: UseLiveVisualWatchdogOptions) {
  return {
    visualStatusByUrl: EMPTY_VISUAL_STATUS,
  };
}
