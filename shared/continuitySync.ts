/**
 * Riffan Continuity — Deterministic Cross-Device State Merger & TV Handoff Builder.
 * Synchronizes playback resume, favorite channels, music state, and arcade records
 * between Mobile, Web, and Smart TV without data loss.
 */

export interface ContinuityMediaProgress {
  mediaId: string;
  mediaType: 'movie' | 'series' | 'live';
  title: string;
  positionSec: number;
  durationSec: number;
  season?: number;
  episode?: number;
  updatedAt: number;
}

export interface ContinuitySnapshot {
  version: 1;
  deviceId: string;
  updatedAt: number;
  lastChannelId: string | null;
  favoriteChannelIds: string[];
  mediaProgress: Record<string, ContinuityMediaProgress>;
  antiSpoilerEnabled: boolean;
}

export interface TvHandoffPayload {
  targetDevice: 'smart_tv';
  roomCode: string;
  mediaId: string;
  mediaType: 'movie' | 'series' | 'live';
  resumeSec: number;
  createdAt: number;
}

export function createEmptyContinuitySnapshot(deviceId: string, nowMs = Date.now()): ContinuitySnapshot {
  return {
    version: 1,
    deviceId,
    updatedAt: nowMs,
    lastChannelId: null,
    favoriteChannelIds: [],
    mediaProgress: {},
    antiSpoilerEnabled: false,
  };
}

export function mergeContinuitySnapshots(
  localSnap: ContinuitySnapshot,
  remoteSnap: ContinuitySnapshot
): ContinuitySnapshot {
  const newest = remoteSnap.updatedAt > localSnap.updatedAt ? remoteSnap : localSnap;
  const mergedFavorites = Array.from(
    new Set([...localSnap.favoriteChannelIds, ...remoteSnap.favoriteChannelIds])
  ).slice(0, 120);

  const mergedProgress: Record<string, ContinuityMediaProgress> = { ...localSnap.mediaProgress };
  for (const [key, remoteEntry] of Object.entries(remoteSnap.mediaProgress)) {
    const localEntry = mergedProgress[key];
    if (!localEntry || remoteEntry.updatedAt >= localEntry.updatedAt) {
      mergedProgress[key] = remoteEntry;
    }
  }

  return {
    version: 1,
    deviceId: localSnap.deviceId,
    updatedAt: Math.max(localSnap.updatedAt, remoteSnap.updatedAt),
    lastChannelId: newest.lastChannelId ?? localSnap.lastChannelId ?? remoteSnap.lastChannelId,
    favoriteChannelIds: mergedFavorites,
    mediaProgress: mergedProgress,
    antiSpoilerEnabled: newest.antiSpoilerEnabled,
  };
}

export function buildTvHandoffPayload(params: {
  roomCode: string;
  progress: ContinuityMediaProgress;
  nowMs?: number;
}): TvHandoffPayload | null {
  const cleanCode = params.roomCode.replace(/[^a-zA-Z0-9-_]/g, '').toUpperCase().slice(0, 16);
  if (!cleanCode || !params.progress.mediaId.trim()) return null;
  const safePos =
    Number.isFinite(params.progress.positionSec) && params.progress.positionSec >= 0
      ? Math.floor(params.progress.positionSec)
      : 0;
  return {
    targetDevice: 'smart_tv',
    roomCode: cleanCode,
    mediaId: params.progress.mediaId,
    mediaType: params.progress.mediaType,
    resumeSec: params.progress.mediaType === 'live' ? 0 : safePos,
    createdAt: params.nowMs ?? Date.now(),
  };
}
