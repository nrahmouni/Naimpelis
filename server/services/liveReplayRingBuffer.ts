/**
 * @module server/services/liveReplayRingBuffer
 * @description Bounded per-channel rolling MPEG-TS ring-buffer enabling instant `-25s`
 * live replay without disk writes or unbounded heap growth (Dokploy 1536MB safe).
 */

export interface ReplaySegmentEntry {
  seq: number;
  durationSec: number;
  buffer: Buffer;
  contentType: string;
  ts: number;
}

export interface ReplayChannelStatus {
  channelId: string;
  available: boolean;
  segmentCount: number;
  bufferedSeconds: number;
  targetWindowSec: number;
  bytesBuffered: number;
  oldestSeq: number | null;
  newestSeq: number | null;
  playlistUrl: string;
}

interface ChannelRingState {
  channelId: string;
  segments: ReplaySegmentEntry[];
  nextSeq: number;
  totalBytes: number;
  lastAccessedAt: number;
}

export const REPLAY_TARGET_WINDOW_SEC = 25;
const MAX_SEGMENTS_PER_CHANNEL = 12;
const MAX_ACTIVE_CHANNELS = 16;
const MAX_SINGLE_SEGMENT_BYTES = 3 * 1024 * 1024; // 3 MB
const MAX_GLOBAL_REPLAY_BYTES = 24 * 1024 * 1024; // 24 MB hard memory ceiling
const STALE_CHANNEL_TTL_MS = 10 * 60 * 1000; // 10 minutes

const channelRings = new Map<string, ChannelRingState>();
let globalBufferedBytes = 0;

export function sanitizeReplayChannelId(rawId: string): string {
  return String(rawId || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 64);
}

function evictChannel(channelId: string): void {
  const existing = channelRings.get(channelId);
  if (!existing) return;
  globalBufferedBytes = Math.max(0, globalBufferedBytes - existing.totalBytes);
  channelRings.delete(channelId);
}

function evictStaleAndEnforceGlobalCap(now: number, protectedChannelId?: string): void {
  for (const [id, state] of channelRings.entries()) {
    if (now - state.lastAccessedAt > STALE_CHANNEL_TTL_MS) {
      evictChannel(id);
    }
  }

  while (channelRings.size > MAX_ACTIVE_CHANNELS) {
    let oldestId: string | null = null;
    let oldestTs = Infinity;
    for (const [id, state] of channelRings.entries()) {
      if (id === protectedChannelId) continue;
      if (state.lastAccessedAt < oldestTs) {
        oldestTs = state.lastAccessedAt;
        oldestId = id;
      }
    }
    if (!oldestId) break;
    evictChannel(oldestId);
  }

  while (globalBufferedBytes > MAX_GLOBAL_REPLAY_BYTES) {
    let victimId: string | null = null;
    let oldestTs = Infinity;
    for (const [id, state] of channelRings.entries()) {
      if (state.segments.length === 0) continue;
      if (id === protectedChannelId && channelRings.size > 1) continue;
      if (state.lastAccessedAt < oldestTs) {
        oldestTs = state.lastAccessedAt;
        victimId = id;
      }
    }
    if (!victimId) break;
    const victim = channelRings.get(victimId);
    if (!victim || victim.segments.length === 0) {
      evictChannel(victimId);
      continue;
    }
    const dropped = victim.segments.shift();
    if (dropped) {
      victim.totalBytes = Math.max(0, victim.totalBytes - dropped.buffer.length);
      globalBufferedBytes = Math.max(0, globalBufferedBytes - dropped.buffer.length);
    }
    if (victim.segments.length === 0) {
      channelRings.delete(victimId);
    }
  }
}

export interface IngestReplaySegmentInput {
  buffer: Buffer;
  durationSec?: number;
  seq?: number;
  contentType?: string;
  ts?: number;
}

/**
 * Appends a clean MPEG-TS segment into the channel's rolling `-25s` ring-buffer.
 */
export function ingestReplaySegment(
  rawChannelId: string,
  input: IngestReplaySegmentInput
): ReplaySegmentEntry | null {
  const channelId = sanitizeReplayChannelId(rawChannelId);
  if (!channelId) return null;
  if (!Buffer.isBuffer(input.buffer) || input.buffer.length === 0) return null;
  if (input.buffer.length > MAX_SINGLE_SEGMENT_BYTES) return null;

  const now = typeof input.ts === 'number' && Number.isFinite(input.ts) ? input.ts : Date.now();
  const durationSec =
    typeof input.durationSec === 'number' && Number.isFinite(input.durationSec) && input.durationSec > 0.2
      ? Math.min(12, Number(input.durationSec.toFixed(3)))
      : 4;

  let state = channelRings.get(channelId);
  if (!state) {
    state = {
      channelId,
      segments: [],
      nextSeq: 1,
      totalBytes: 0,
      lastAccessedAt: now,
    };
    channelRings.set(channelId, state);
  }

  const seq =
    typeof input.seq === 'number' && Number.isInteger(input.seq) && input.seq >= 0
      ? input.seq
      : state.nextSeq;
  state.nextSeq = Math.max(state.nextSeq + 1, seq + 1);
  state.lastAccessedAt = now;

  // Deduplicate identical sequence numbers
  const dupIdx = state.segments.findIndex((s) => s.seq === seq);
  if (dupIdx !== -1) {
    const prev = state.segments[dupIdx];
    state.totalBytes = Math.max(0, state.totalBytes - prev.buffer.length);
    globalBufferedBytes = Math.max(0, globalBufferedBytes - prev.buffer.length);
    state.segments.splice(dupIdx, 1);
  }

  const entry: ReplaySegmentEntry = {
    seq,
    durationSec,
    buffer: Buffer.from(input.buffer),
    contentType: String(input.contentType || 'video/mp2t'),
    ts: now,
  };

  state.segments.push(entry);
  state.totalBytes += entry.buffer.length;
  globalBufferedBytes += entry.buffer.length;

  // Keep roughly >= 25s window while capping segment count
  const calcDuration = (list: ReplaySegmentEntry[]) =>
    list.reduce((sum, item) => sum + item.durationSec, 0);

  while (
    state.segments.length > MAX_SEGMENTS_PER_CHANNEL ||
    (state.segments.length > 2 &&
      calcDuration(state.segments) - state.segments[0].durationSec >= REPLAY_TARGET_WINDOW_SEC + 6)
  ) {
    const removed = state.segments.shift();
    if (!removed) break;
    state.totalBytes = Math.max(0, state.totalBytes - removed.buffer.length);
    globalBufferedBytes = Math.max(0, globalBufferedBytes - removed.buffer.length);
  }

  evictStaleAndEnforceGlobalCap(now, channelId);
  return entry;
}

export function getReplayStatus(rawChannelId: string): ReplayChannelStatus {
  const channelId = sanitizeReplayChannelId(rawChannelId);
  const state = channelId ? channelRings.get(channelId) : undefined;
  const segments = state?.segments ?? [];
  const bufferedSeconds = Number(
    segments.reduce((acc, seg) => acc + seg.durationSec, 0).toFixed(2)
  );
  return {
    channelId,
    available: segments.length > 0,
    segmentCount: segments.length,
    bufferedSeconds,
    targetWindowSec: REPLAY_TARGET_WINDOW_SEC,
    bytesBuffered: state?.totalBytes ?? 0,
    oldestSeq: segments.length > 0 ? segments[0].seq : null,
    newestSeq: segments.length > 0 ? segments[segments.length - 1].seq : null,
    playlistUrl: `/api/live-replay/${encodeURIComponent(channelId)}/index.m3u8`,
  };
}

/**
 * Generates an HLS `#EXTM3U` VOD-like replay playlist covering the buffered `-25s` rolling window.
 */
export function buildReplayPlaylist(
  rawChannelId: string,
  basePath = '/api/live-replay'
): string | null {
  const channelId = sanitizeReplayChannelId(rawChannelId);
  if (!channelId) return null;
  const state = channelRings.get(channelId);
  if (!state || state.segments.length === 0) return null;

  state.lastAccessedAt = Date.now();
  const segments = state.segments;
  const maxDur = Math.max(
    2,
    Math.ceil(segments.reduce((m, s) => Math.max(m, s.durationSec), 4))
  );
  const mediaSeq = segments[0].seq;
  const cleanBase = basePath.replace(/\/+$/, '');

  const lines: string[] = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXT-X-PLAYLIST-TYPE:EVENT',
    `#EXT-X-TARGETDURATION:${maxDur}`,
    `#EXT-X-MEDIA-SEQUENCE:${mediaSeq}`,
  ];

  for (const seg of segments) {
    lines.push(`#EXTINF:${seg.durationSec.toFixed(3)},`);
    lines.push(`${cleanBase}/${encodeURIComponent(channelId)}/seg/${seg.seq}.ts`);
  }

  return `${lines.join('\n')}\n`;
}

export function getReplaySegment(
  rawChannelId: string,
  seq: number
): ReplaySegmentEntry | null {
  const channelId = sanitizeReplayChannelId(rawChannelId);
  if (!channelId || !Number.isInteger(seq) || seq < 0) return null;
  const state = channelRings.get(channelId);
  if (!state) return null;
  state.lastAccessedAt = Date.now();
  return state.segments.find((s) => s.seq === seq) ?? null;
}

export function getReplayGlobalStats(): {
  activeChannels: number;
  totalBytes: number;
  maxGlobalBytes: number;
} {
  return {
    activeChannels: channelRings.size,
    totalBytes: globalBufferedBytes,
    maxGlobalBytes: MAX_GLOBAL_REPLAY_BYTES,
  };
}

export function clearReplayBuffer(rawChannelId?: string): void {
  if (rawChannelId) {
    const channelId = sanitizeReplayChannelId(rawChannelId);
    if (channelId) evictChannel(channelId);
    return;
  }
  channelRings.clear();
  globalBufferedBytes = 0;
}
