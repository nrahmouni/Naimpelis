import { useCallback, useRef, useState } from 'react';
import type { SportsMatch } from '../../types';
import type { ActiveGoalSyncStatus, GoalReplayItem } from './GoalReplaysGallery';
import {
  loadPreferredClipAspect,
  type ClipAspectRatio,
} from '../../utils/instantClipRecorder';
import type { HlsSegmentDvrBuffer } from '../../utils/hlsSegmentDvrBuffer';

export interface UseAutoGoalSyncOptions {
  matchContext?: SportsMatch | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isLive?: boolean;
  videoTitle?: string;
  isMinimized?: boolean;
  hlsDvrBufferRef: React.RefObject<HlsSegmentDvrBuffer | null>;
  showTransientToast: (msg: string) => void;
  lang: string;
}

export function useAutoGoalSync({
  matchContext,
  videoRef,
  isLive,
  videoTitle,
  isMinimized,
  hlsDvrBufferRef,
  showTransientToast,
}: UseAutoGoalSyncOptions) {
  const [autoGoalClipEnabled, setAutoGoalClipEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('riffan_auto_goal_clip_v1') === '1';
    } catch {
      return false;
    }
  });

  const [activeGoalSync, setActiveGoalSync] = useState<ActiveGoalSyncStatus | null>(null);
  const [goalReplays, setGoalReplays] = useState<GoalReplayItem[]>([]);
  const [shiftingReplayId, setShiftingReplayId] = useState<string | null>(null);
  const [preferredAspect, setPreferredAspect] = useState<ClipAspectRatio>(loadPreferredClipAspect);

  const goalReplaysRef = useRef<GoalReplayItem[]>([]);
  goalReplaysRef.current = goalReplays;

  const recordedGoalKeysRef = useRef<Set<string>>(new Set());
  const activeGoalSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastGoalSnapshotRef = useRef<{
    matchKey: string;
    homeScore: number;
    awayScore: number;
    goalCount: number;
  }>({
    matchKey: '',
    homeScore: 0,
    awayScore: 0,
    goalCount: 0,
  });
  const lastGoalScoreSigRef = useRef<string>('');
  const lastGoalSseIdRef = useRef<string>('');

  const toggleAutoGoalClip = useCallback((enabled?: boolean) => {
    setAutoGoalClipEnabled((curr) => {
      const next = typeof enabled === 'boolean' ? enabled : !curr;
      try {
        localStorage.setItem('riffan_auto_goal_clip_v1', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  return {
    autoGoalClipEnabled,
    toggleAutoGoalClip,
    activeGoalSync,
    setActiveGoalSync,
    goalReplays,
    setGoalReplays,
    shiftingReplayId,
    setShiftingReplayId,
    preferredAspect,
    setPreferredAspect,
    goalReplaysRef,
    recordedGoalKeysRef,
    activeGoalSyncTimerRef,
    lastGoalSnapshotRef,
    lastGoalScoreSigRef,
    lastGoalSseIdRef,
  };
}
