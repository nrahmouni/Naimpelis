/**
 * @module useCineStore
 * @description Zustand v5 atomic slice store for RiffanTV's Cine section.
 * Uses subscribeWithSelector so ambient light updates, hero auto-advance progress,
 * and per-title playback progress NEVER re-render unrelated poster rails.
 */
import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import {
  DEFAULT_AMBIENT_TOKENS,
  type AmbientColorTokens,
} from './colorExtractor';
import { createSliceDebouncer, idbGet, idbSet } from './indexedDbAdapter';

const PROGRESS_IDB_KEY = 'riffan.cine.progress.v1';

export interface CinePlaybackProgress {
  positionSec: number;
  durationSec: number;
  ratio: number; // 0..1
  updatedAt: number;
}

export interface CineStoreState {
  ambient: AmbientColorTokens;
  ambientSourceKey: string;
  heroPaused: boolean;
  heroAutoAdvanceMs: number;
  scrollSuspended: boolean;
  playerBufferRatio: number;
  progressMap: Record<string, CinePlaybackProgress>;
  progressHydrated: boolean;

  setAmbient: (tokens: AmbientColorTokens, sourceKey: string) => void;
  setHeroPaused: (paused: boolean) => void;
  setScrollSuspended: (suspended: boolean) => void;
  setPlayerBufferRatio: (ratio: number) => void;
  recordProgress: (itemKey: string, positionSec: number, durationSec: number) => void;
  hydrateProgress: () => Promise<void>;
}

const progressPersister = createSliceDebouncer<Record<string, CinePlaybackProgress>>(
  (snapshot) => {
    void idbSet(PROGRESS_IDB_KEY, snapshot);
  },
  450
);

export function clampProgressRatio(positionSec: number, durationSec: number): number {
  if (!Number.isFinite(positionSec) || !Number.isFinite(durationSec) || durationSec <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(1, positionSec / durationSec));
}

export interface BufferedTimeRangesLike {
  length: number;
  start: (index: number) => number;
  end: (index: number) => number;
}

export function computeBufferedRatio(
  buffered: BufferedTimeRangesLike | null | undefined,
  currentTime: number,
  duration: number
): number {
  if (!buffered || buffered.length <= 0 || !Number.isFinite(duration) || duration <= 0) {
    return 0;
  }
  const safeTime = Number.isFinite(currentTime) ? Math.max(0, currentTime) : 0;
  let activeEnd = 0;
  let maxAheadEnd = 0;
  try {
    for (let i = 0; i < buffered.length; i += 1) {
      const start = buffered.start(i);
      const end = buffered.end(i);
      if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
      if (safeTime >= start - 0.5 && safeTime <= end) {
        activeEnd = Math.max(activeEnd, end);
      } else if (end >= safeTime && end > maxAheadEnd) {
        maxAheadEnd = end;
      }
    }
  } catch {
    return 0;
  }
  const chosenEnd = activeEnd > 0 ? activeEnd : maxAheadEnd;
  if (chosenEnd <= 0) return 0;
  return clampProgressRatio(chosenEnd, duration);
}

export function buildCineProgressKey(
  mediaType: 'movie' | 'tv' | undefined,
  tmdbId: number | string | undefined,
  fallbackId: string
): string {
  if (tmdbId !== undefined && tmdbId !== null) {
    const raw = String(tmdbId).trim();
    const numeric = Number(raw);
    if (raw !== '' && Number.isFinite(numeric) && numeric > 0) {
      return `${mediaType === 'tv' ? 'tv' : 'movie'}:${raw}`;
    }
  }
  return fallbackId;
}

export function computeSkipIntroTarget(
  currentTime: number,
  duration: number,
  hasSeriesMeta: boolean,
  isLive: boolean,
  dismissed: boolean
): number | null {
  if (!hasSeriesMeta || isLive || dismissed) return null;
  if (!Number.isFinite(currentTime) || !Number.isFinite(duration) || duration < 480) {
    return null;
  }
  if (currentTime < 12 || currentTime >= 98) return null;
  return Math.min(105, Math.floor(duration - 30));
}

export const useCineStore = create<CineStoreState>()(
  subscribeWithSelector((set, get) => ({
    ambient: DEFAULT_AMBIENT_TOKENS,
    ambientSourceKey: '',
    heroPaused: false,
    heroAutoAdvanceMs: 7500,
    scrollSuspended: false,
    playerBufferRatio: 0,
    progressMap: {},
    progressHydrated: false,

    setAmbient: (tokens, sourceKey) => {
      const current = get();
      if (current.ambientSourceKey === sourceKey && current.ambient.rgb === tokens.rgb) {
        return;
      }
      set({ ambient: tokens, ambientSourceKey: sourceKey });
    },

    setHeroPaused: (paused) => {
      if (get().heroPaused === paused) return;
      set({ heroPaused: paused });
    },

    setScrollSuspended: (suspended) => {
      if (get().scrollSuspended === suspended) return;
      set({ scrollSuspended: suspended });
    },

    setPlayerBufferRatio: (ratio) => {
      const clamped = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0;
      const prev = get().playerBufferRatio;
      if (clamped !== 0 && clamped !== 1 && Math.abs(prev - clamped) < 0.004) {
        return;
      }
      if (prev === clamped) return;
      set({ playerBufferRatio: clamped });
    },

    recordProgress: (itemKey, positionSec, durationSec) => {
      if (!itemKey || durationSec <= 0) return;
      const ratio = clampProgressRatio(positionSec, durationSec);
      const next: Record<string, CinePlaybackProgress> = {
        ...get().progressMap,
        [itemKey]: {
          positionSec: Math.max(0, positionSec),
          durationSec,
          ratio,
          updatedAt: Date.now(),
        },
      };
      // Keep map bounded to latest 160 titles
      const entries = Object.entries(next);
      const trimmed =
        entries.length > 160
          ? Object.fromEntries(
              entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt).slice(0, 160)
            )
          : next;
      set({ progressMap: trimmed });
      progressPersister.schedule(trimmed);
    },

    hydrateProgress: async () => {
      if (get().progressHydrated) return;
      const saved = await idbGet<Record<string, CinePlaybackProgress>>(PROGRESS_IDB_KEY);
      if (saved && typeof saved === 'object') {
        set((state) => ({
          progressMap: { ...saved, ...state.progressMap },
          progressHydrated: true,
        }));
      } else {
        set({ progressHydrated: true });
      }
    },
  }))
);

export function flushCineProgressPersistence(): void {
  progressPersister.flush();
}

let lifecycleFlushRegistered = false;
if (
  !lifecycleFlushRegistered &&
  typeof window !== 'undefined' &&
  typeof document !== 'undefined'
) {
  lifecycleFlushRegistered = true;
  const handleVisibilityOrExit = () => {
    if (document.visibilityState === 'hidden') {
      flushCineProgressPersistence();
    }
  };
  document.addEventListener('visibilitychange', handleVisibilityOrExit);
  window.addEventListener('pagehide', flushCineProgressPersistence);
}
