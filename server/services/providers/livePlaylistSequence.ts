import { LruTtlCache } from '../../utils/lruCache.ts';

export interface LiveSequenceState {
  lastSeq: number;
  lastKeys: string[];
  lastUpdatedAt: number;
}

const SEQUENCE_TTL_MS = 5 * 60_000;
const liveSequenceCache = new LruTtlCache<string, LiveSequenceState>(400, SEQUENCE_TTL_MS);

/** Derive a stable per-segment identity key that ignores rotating auth query params or origins. */
export function normalizeLiveSegmentKey(rawUrl: string, fallbackToken: string): string {
  try {
    const parsed = new URL(rawUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const leaf = segments[segments.length - 1];
    if (leaf && leaf.length >= 3) return leaf;
  } catch {
    // Fallback to opaque token below
  }
  return fallbackToken;
}

/**
 * Pure monotonic HLS `#EXT-X-MEDIA-SEQUENCE` resolver for live playlists whose
 * upstream panel stays stuck at 0 or resets while rotating segments.
 */
export function resolveMonotonicLiveSequence(
  prev: LiveSequenceState | null | undefined,
  incomingSeq: number,
  currentKeys: string[],
  nowMs: number
): { nextSeq: number; state: LiveSequenceState } {
  const safeIncoming = Number.isFinite(incomingSeq) && incomingSeq >= 0 ? Math.floor(incomingSeq) : 0;
  if (currentKeys.length === 0) {
    return {
      nextSeq: prev && nowMs - prev.lastUpdatedAt <= SEQUENCE_TTL_MS ? Math.max(prev.lastSeq, safeIncoming) : safeIncoming,
      state: { lastSeq: safeIncoming, lastKeys: currentKeys, lastUpdatedAt: nowMs },
    };
  }

  if (!prev || prev.lastKeys.length === 0 || nowMs - prev.lastUpdatedAt > SEQUENCE_TTL_MS) {
    return {
      nextSeq: safeIncoming,
      state: { lastSeq: safeIncoming, lastKeys: currentKeys.slice(), lastUpdatedAt: nowMs },
    };
  }

  // Forward overlap: current window begins inside the previous window.
  const firstCur = currentKeys[0];
  let matchedOverlapIdx = -1;
  for (let i = 0; i < prev.lastKeys.length; i++) {
    if (prev.lastKeys[i] !== firstCur) continue;
    const compareLen = Math.min(prev.lastKeys.length - i, currentKeys.length);
    let allMatch = true;
    for (let j = 1; j < compareLen; j++) {
      if (prev.lastKeys[i + j] !== currentKeys[j]) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      matchedOverlapIdx = i;
      break;
    }
  }

  if (matchedOverlapIdx >= 0) {
    const nextSeq = prev.lastSeq + matchedOverlapIdx;
    return {
      nextSeq,
      state: { lastSeq: nextSeq, lastKeys: currentKeys.slice(), lastUpdatedAt: nowMs },
    };
  }

  // Reverse overlap (stale/cached edge returned an earlier prefix): never regress sequence.
  const backIdx = currentKeys.indexOf(prev.lastKeys[0]);
  if (backIdx > 0) {
    const compareLen = Math.min(currentKeys.length - backIdx, prev.lastKeys.length);
    let allMatch = true;
    for (let j = 1; j < compareLen; j++) {
      if (currentKeys[backIdx + j] !== prev.lastKeys[j]) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      return {
        nextSeq: prev.lastSeq,
        state: { lastSeq: prev.lastSeq, lastKeys: prev.lastKeys.slice(), lastUpdatedAt: nowMs },
      };
    }
  }

  // Disjoint window: trust upstream only if it actually advanced past the previous sequence.
  const nextSeq =
    safeIncoming > prev.lastSeq
      ? safeIncoming
      : prev.lastSeq + prev.lastKeys.length;

  return {
    nextSeq,
    state: { lastSeq: nextSeq, lastKeys: currentKeys.slice(), lastUpdatedAt: nowMs },
  };
}

/**
 * Rewrites `#EXT-X-MEDIA-SEQUENCE` in a live media playlist using the per-stream
 * monotonic sequence tracker. Master playlists and VOD playlists are untouched.
 */
export function stabilizeLivePlaylistSequence(
  streamKey: string,
  playlistLines: string[],
  segmentKeys: string[],
  nowMs = Date.now()
): string[] {
  if (!streamKey || segmentKeys.length === 0) return playlistLines;

  let hasExtinf = false;
  let seqLineIdx = -1;
  let incomingSeq = 0;

  for (let i = 0; i < playlistLines.length; i++) {
    const trimmed = playlistLines[i].trim();
    if (
      trimmed.startsWith('#EXT-X-STREAM-INF') ||
      trimmed === '#EXT-X-ENDLIST' ||
      /^#EXT-X-PLAYLIST-TYPE:\s*VOD/i.test(trimmed)
    ) {
      return playlistLines;
    }
    if (trimmed.startsWith('#EXTINF:')) {
      hasExtinf = true;
    } else if (seqLineIdx === -1 && /^#EXT-X-MEDIA-SEQUENCE:/i.test(trimmed)) {
      seqLineIdx = i;
      const parsed = Number.parseInt(trimmed.slice('#EXT-X-MEDIA-SEQUENCE:'.length), 10);
      incomingSeq = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    }
  }

  if (!hasExtinf || seqLineIdx === -1) return playlistLines;

  const prev = liveSequenceCache.get(streamKey);
  const { nextSeq, state } = resolveMonotonicLiveSequence(prev, incomingSeq, segmentKeys, nowMs);
  liveSequenceCache.set(streamKey, state);

  if (nextSeq === incomingSeq) return playlistLines;
  const updated = playlistLines.slice();
  updated[seqLineIdx] = `#EXT-X-MEDIA-SEQUENCE:${nextSeq}`;
  return updated;
}

export function resetLiveSequenceTrackerForTests(): void {
  liveSequenceCache.clear();
}
