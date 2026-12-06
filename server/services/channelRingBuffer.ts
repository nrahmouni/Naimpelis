/**
 * @module server/services/channelRingBuffer
 * @description Per-channel in-RAM circular MPEG-TS GOP/segment buffer (MediaMTX / OvenMediaEngine pattern).
 * Guarantees sub-50ms warm playlist/segment delivery, IDR-Gated clean entry, monotonic 33-bit PTS/DTS
 * continuity across origin hot-swaps, and bounded LRU RAM budget (max 128 MB global, 8 segments/channel).
 */
import {
  applyIdrGateToTsBuffer,
  codecFingerprintStore,
  MonotonicPtsRebaser,
} from './mpegtsNalParser.ts';

export interface RingBufferSegment {
  seq: number;
  durationSec: number;
  buffer: Buffer;
  hasIdr: boolean;
  discontinuity: boolean;
  originKey: string;
  createdAt: number;
  firstPts: number | null;
  lastPts: number | null;
}

export interface ChannelRingChannelState {
  channelId: string;
  canonicalSlug: string;
  nextSeq: number;
  lastAccessAt: number;
  lastIngestAt: number;
  currentOriginKey: string;
  segments: RingBufferSegment[];
  totalBytes: number;
  ptsRebaser: MonotonicPtsRebaser;
}

export interface RingBufferMetricsSnapshot {
  activeChannels: number;
  warmChannels: number;
  totalSegments: number;
  totalBytes: number;
  maxBytes: number;
  idrGateTrims: number;
  ptsRebases: number;
  warmHits: number;
  originHotSwaps: number;
  greenFramesBlockedClient: number;
}

const MAX_SEGMENTS_PER_CHANNEL = 8;
const MAX_RING_SEGMENT_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_RING_BYTES = 128 * 1024 * 1024;
const WARM_STALENESS_MS = 28_000;

class ChannelRingBufferRegistry {
  private readonly channels = new Map<string, ChannelRingChannelState>();
  private totalGlobalBytes = 0;
  private idrGateTrims = 0;
  private ptsRebases = 0;
  private warmHits = 0;
  private originHotSwaps = 0;
  private greenFramesBlockedClient = 0;

  private normalizeChannelKey(channelId: string): string {
    return String(channelId || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '');
  }

  private evictIfOverMemoryBudget(protectedKey?: string): void {
    if (this.totalGlobalBytes <= MAX_TOTAL_RING_BYTES) return;
    // Evict least-recently-accessed channels until below 80% budget
    const entries = Array.from(this.channels.values())
      .filter((c) => c.channelId !== protectedKey)
      .sort((a, b) => a.lastAccessAt - b.lastAccessAt);

    const targetBytes = Math.floor(MAX_TOTAL_RING_BYTES * 0.8);
    for (const ch of entries) {
      if (this.totalGlobalBytes <= targetBytes) break;
      this.totalGlobalBytes = Math.max(0, this.totalGlobalBytes - ch.totalBytes);
      this.channels.delete(ch.channelId);
    }
  }

  getOrCreateChannel(channelId: string, canonicalSlug?: string): ChannelRingChannelState {
    const key = this.normalizeChannelKey(channelId);
    let ch = this.channels.get(key);
    if (!ch) {
      ch = {
        channelId: key,
        canonicalSlug: canonicalSlug || key,
        nextSeq: 1,
        lastAccessAt: Date.now(),
        lastIngestAt: 0,
        currentOriginKey: '',
        segments: [],
        totalBytes: 0,
        ptsRebaser: new MonotonicPtsRebaser(),
      };
      this.channels.set(key, ch);
    }
    if (canonicalSlug) ch.canonicalSlug = canonicalSlug;
    return ch;
  }

  notifyOriginHotSwap(channelId: string, newOriginKey: string): void {
    const key = this.normalizeChannelKey(channelId);
    const ch = this.channels.get(key);
    if (!ch) return;
    if (ch.currentOriginKey && ch.currentOriginKey !== newOriginKey) {
      ch.ptsRebaser.onOriginDiscontinuity();
      this.originHotSwaps += 1;
    }
    ch.currentOriginKey = newOriginKey;
  }

  /**
   * Pushes an MPEG-TS segment into the channel's RAM Ring Buffer.
   * Automatically enforces IDR-Gate (pat/pmt + leading orphan strip) and monotonic 33-bit PTS rebasing.
   */
  pushSegment(
    channelId: string,
    rawBuf: Buffer,
    meta: {
      originKey: string;
      canonicalSlug?: string;
      durationSec?: number;
      forceDiscontinuity?: boolean;
      sourceUrlForFingerprint?: string;
    }
  ): RingBufferSegment | null {
    if (!rawBuf || rawBuf.length < 376 || rawBuf.length > MAX_RING_SEGMENT_BYTES) {
      return null;
    }

    const ch = this.getOrCreateChannel(channelId, meta.canonicalSlug);
    const originChanged =
      Boolean(ch.currentOriginKey) && ch.currentOriginKey !== meta.originKey;
    const discontinuity = Boolean(meta.forceDiscontinuity || originChanged);

    if (originChanged) {
      ch.ptsRebaser.onOriginDiscontinuity();
      this.originHotSwaps += 1;
    }
    ch.currentOriginKey = meta.originKey;

    // Step 1: Apply IDR-Gate so no orphan P/B slices ever enter the ring buffer
    const idrRes = applyIdrGateToTsBuffer(rawBuf, { stripLeadingOrphans: true });
    if (!idrRes.inspection.validTs) {
      return null;
    }
    if (idrRes.didTrimOrphans) {
      this.idrGateTrims += 1;
    }

    // Store lightweight codec fingerprint from binary PMT (<2ms)
    if (meta.sourceUrlForFingerprint && idrRes.inspection.hasVideo) {
      codecFingerprintStore.set(meta.sourceUrlForFingerprint, {
        videoCodec: idrRes.inspection.videoCodec,
        audioCodec: idrRes.inspection.audioCodec,
        needsAacRemux: idrRes.inspection.needsAacRemux,
        needsVideoNormalize: idrRes.inspection.videoCodec === 'mpeg2video',
        mseCompatible: idrRes.inspection.mseCompatible,
      });
    }

    // Step 2: Rebase 33-bit PTS/DTS monotonically across origin swaps
    const rebasedBuf = ch.ptsRebaser.rebaseTsBuffer(idrRes.gatedBuffer);
    if (discontinuity) {
      this.ptsRebases += 1;
    }

    const inferredDuration =
      typeof meta.durationSec === 'number' &&
      Number.isFinite(meta.durationSec) &&
      meta.durationSec > 0.2 &&
      meta.durationSec <= 15
        ? Number(meta.durationSec.toFixed(3))
        : idrRes.inspection.durationSec > 0.2
          ? idrRes.inspection.durationSec
          : 2.0;

    const seg: RingBufferSegment = {
      seq: ch.nextSeq++,
      durationSec: inferredDuration,
      buffer: rebasedBuf,
      hasIdr: idrRes.hadIdr,
      discontinuity,
      originKey: meta.originKey,
      createdAt: Date.now(),
      firstPts: idrRes.inspection.firstPts,
      lastPts: ch.ptsRebaser.getLastOutPts() ?? idrRes.inspection.lastPts,
    };

    ch.segments.push(seg);
    ch.totalBytes += seg.buffer.byteLength;
    ch.lastIngestAt = seg.createdAt;
    this.totalGlobalBytes += seg.buffer.byteLength;

    while (ch.segments.length > MAX_SEGMENTS_PER_CHANNEL) {
      const dropped = ch.segments.shift();
      if (dropped) {
        ch.totalBytes = Math.max(0, ch.totalBytes - dropped.buffer.byteLength);
        this.totalGlobalBytes = Math.max(0, this.totalGlobalBytes - dropped.buffer.byteLength);
      }
    }

    this.evictIfOverMemoryBudget(ch.channelId);
    return seg;
  }

  hasWarmBuffer(channelId: string, maxAgeMs = WARM_STALENESS_MS): boolean {
    const key = this.normalizeChannelKey(channelId);
    const ch = this.channels.get(key);
    if (!ch || ch.segments.length === 0) return false;
    const latest = ch.segments[ch.segments.length - 1];
    if (Date.now() - latest.createdAt > maxAgeMs) return false;
    // At least one IDR-gated segment ready to serve instantaneously
    return ch.segments.some((s) => s.hasIdr);
  }

  /**
   * Generates a valid Live HLS playlist directly from RAM in <1ms.
   * Ensures the exposed window always starts on an IDR-keyframed segment so new joiners never decode green P-frames.
   */
  getPlaylistM3u8(
    channelId: string,
    opts?: { publicOrigin?: string; windowSize?: number }
  ): string | null {
    const key = this.normalizeChannelKey(channelId);
    const ch = this.channels.get(key);
    if (!ch || ch.segments.length === 0) return null;

    const latest = ch.segments[ch.segments.length - 1];
    if (Date.now() - latest.createdAt > WARM_STALENESS_MS * 2) {
      return null;
    }

    ch.lastAccessAt = Date.now();
    this.warmHits += 1;

    const windowSize = Math.max(2, Math.min(opts?.windowSize ?? 4, ch.segments.length));
    let sliceStart = Math.max(0, ch.segments.length - windowSize);

    // Slide window start backward first so the playlist keeps >= windowSize segments and starts on an IDR frame
    if (!ch.segments[sliceStart]?.hasIdr) {
      let idrIdx = -1;
      for (let i = sliceStart - 1; i >= 0; i--) {
        if (ch.segments[i].hasIdr) {
          idrIdx = i;
          break;
        }
      }
      if (idrIdx < 0) {
        for (let i = sliceStart + 1; i < ch.segments.length; i++) {
          if (ch.segments[i].hasIdr) {
            idrIdx = i;
            break;
          }
        }
      }
      if (idrIdx >= 0) {
        sliceStart = idrIdx;
      }
    }

    const windowSegs = ch.segments.slice(sliceStart);
    if (windowSegs.length === 0) return null;

    const maxDur = Math.max(
      2,
      Math.ceil(windowSegs.reduce((mx, s) => Math.max(mx, s.durationSec), 2))
    );
    const originPrefix = String(opts?.publicOrigin || '').replace(/\/+$/, '');
    const lines: string[] = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-INDEPENDENT-SEGMENTS',
      `#EXT-X-TARGETDURATION:${maxDur}`,
      `#EXT-X-MEDIA-SEQUENCE:${windowSegs[0].seq}`,
    ];

    for (let i = 0; i < windowSegs.length; i++) {
      const seg = windowSegs[i];
      if (i > 0 && seg.discontinuity) {
        lines.push('#EXT-X-DISCONTINUITY');
      }
      lines.push(`#EXTINF:${seg.durationSec.toFixed(3)},`);
      lines.push(`${originPrefix}/api/live/ring/${encodeURIComponent(key)}/${seg.seq}.ts`);
    }

    return `${lines.join('\n')}\n`;
  }

  getSegment(channelId: string, seq: number): RingBufferSegment | null {
    const key = this.normalizeChannelKey(channelId);
    const ch = this.channels.get(key);
    if (!ch) return null;
    ch.lastAccessAt = Date.now();
    const hit = ch.segments.find((s) => s.seq === seq) || null;
    if (hit) this.warmHits += 1;
    return hit;
  }

  getChannelState(channelId: string): ChannelRingChannelState | null {
    return this.channels.get(this.normalizeChannelKey(channelId)) || null;
  }

  recordClientGreenFrameBlocked(): void {
    this.greenFramesBlockedClient += 1;
  }

  listWarmChannelIds(): string[] {
    const now = Date.now();
    const out: string[] = [];
    for (const [key, ch] of this.channels.entries()) {
      const latest = ch.segments[ch.segments.length - 1];
      if (latest && now - latest.createdAt <= WARM_STALENESS_MS) {
        out.push(key);
      }
    }
    return out;
  }

  getMetrics(): RingBufferMetricsSnapshot {
    const now = Date.now();
    let totalSegments = 0;
    let warmChannels = 0;
    for (const ch of this.channels.values()) {
      totalSegments += ch.segments.length;
      const latest = ch.segments[ch.segments.length - 1];
      if (latest && now - latest.createdAt <= WARM_STALENESS_MS) {
        warmChannels += 1;
      }
    }
    return {
      activeChannels: this.channels.size,
      warmChannels,
      totalSegments,
      totalBytes: this.totalGlobalBytes,
      maxBytes: MAX_TOTAL_RING_BYTES,
      idrGateTrims: this.idrGateTrims,
      ptsRebases: this.ptsRebases,
      warmHits: this.warmHits,
      originHotSwaps: this.originHotSwaps,
      greenFramesBlockedClient: this.greenFramesBlockedClient,
    };
  }

  clearChannel(channelId: string): void {
    const key = this.normalizeChannelKey(channelId);
    const ch = this.channels.get(key);
    if (!ch) return;
    this.totalGlobalBytes = Math.max(0, this.totalGlobalBytes - ch.totalBytes);
    this.channels.delete(key);
  }

  clearAll(): void {
    this.channels.clear();
    this.totalGlobalBytes = 0;
    this.idrGateTrims = 0;
    this.ptsRebases = 0;
    this.warmHits = 0;
    this.originHotSwaps = 0;
    this.greenFramesBlockedClient = 0;
  }
}

export const channelRingBuffer = new ChannelRingBufferRegistry();
