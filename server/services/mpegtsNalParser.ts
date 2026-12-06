/**
 * @module server/services/mpegtsNalParser
 * @description Pure TypeScript MPEG-TS 188-byte packet scanner, PAT/PMT & Annex-B NAL parser,
 * IDR-Gate (MediaMTX / mpegts.js pattern), Monotonic 33-bit PTS/DTS Rebaser, and 12h Codec Fingerprint Store.
 * Runs in <2ms in RAM with ZERO child processes (no ffprobe/ffmpeg spawn on the hot path).
 */
import { LruTtlCache } from '../utils/lruCache.ts';

export const TS_PACKET_SIZE = 188;
export const TS_SYNC_BYTE = 0x47;
export const PTS_MODULO = 8589934592; // 2^33 (90kHz MPEG-TS clock)

export interface MpegTsInspection {
  validTs: boolean;
  syncOffset: number;
  packetCount: number;
  pmtPid: number | null;
  videoPid: number | null;
  audioPid: number | null;
  videoStreamType: number | null;
  audioStreamType: number | null;
  videoCodec: 'h264' | 'hevc' | 'mpeg2video' | 'unknown';
  audioCodec: 'aac' | 'aac_latm' | 'mp3' | 'ac3' | 'eac3' | 'unknown';
  hasVideo: boolean;
  hasAudio: boolean;
  hasPat: boolean;
  hasPmt: boolean;
  hasSps: boolean;
  hasPps: boolean;
  hasIdr: boolean;
  firstPatOffset: number;
  firstPmtOffset: number;
  firstIdrPacketOffset: number;
  leadingOrphanVideoPackets: number;
  firstPts: number | null;
  lastPts: number | null;
  durationSec: number;
  mseCompatible: boolean;
  needsAacRemux: boolean;
}

export interface IdrGateResult {
  gatedBuffer: Buffer;
  didTrimOrphans: boolean;
  strippedPackets: number;
  hadIdr: boolean;
  inspection: MpegTsInspection;
}

export interface CodecFingerprintEntry {
  videoCodec: string;
  audioCodec: string;
  pixFmt?: string;
  width?: number;
  height?: number;
  hasBFrames?: number;
  needsAacRemux: boolean;
  needsVideoNormalize: boolean;
  mseCompatible: boolean;
  updatedAt: number;
}

const CODEC_FINGERPRINT_TTL_MS = 12 * 60 * 60 * 1000;
const codecFingerprintCache = new LruTtlCache<string, CodecFingerprintEntry>(
  800,
  CODEC_FINGERPRINT_TTL_MS
);

export const codecFingerprintStore = {
  get(key: string): CodecFingerprintEntry | null {
    const clean = String(key || '').trim();
    if (!clean) return null;
    return codecFingerprintCache.get(clean) || null;
  },
  set(key: string, entry: Omit<CodecFingerprintEntry, 'updatedAt'>): void {
    const clean = String(key || '').trim();
    if (!clean) return;
    codecFingerprintCache.set(
      clean,
      {
        ...entry,
        updatedAt: Date.now(),
      },
      CODEC_FINGERPRINT_TTL_MS
    );
  },
  delete(key: string): void {
    const clean = String(key || '').trim();
    if (clean) codecFingerprintCache.delete(clean);
  },
  clear(): void {
    codecFingerprintCache.clear();
  },
  size(): number {
    return codecFingerprintCache.size;
  },
};

export function findAlignedTsOffset(buf: Buffer): number {
  if (!buf || buf.length < TS_PACKET_SIZE) return -1;
  const maxTripleOffset = Math.min(buf.length - TS_PACKET_SIZE * 2 - 1, 1024);
  for (let i = 0; i <= maxTripleOffset; i++) {
    if (
      buf[i] === TS_SYNC_BYTE &&
      buf[i + TS_PACKET_SIZE] === TS_SYNC_BYTE &&
      buf[i + TS_PACKET_SIZE * 2] === TS_SYNC_BYTE
    ) {
      return i;
    }
  }
  const maxPairOffset = Math.min(buf.length - TS_PACKET_SIZE - 1, 1024);
  for (let i = 0; i <= maxPairOffset; i++) {
    if (buf[i] === TS_SYNC_BYTE && buf[i + TS_PACKET_SIZE] === TS_SYNC_BYTE) {
      return i;
    }
  }
  return buf[0] === TS_SYNC_BYTE ? 0 : -1;
}

function mapVideoStreamType(st: number | null): MpegTsInspection['videoCodec'] {
  if (st === 0x1b) return 'h264';
  if (st === 0x24) return 'hevc';
  if (st === 0x01 || st === 0x02) return 'mpeg2video';
  return 'unknown';
}

function mapAudioStreamType(st: number | null): MpegTsInspection['audioCodec'] {
  if (st === 0x0f) return 'aac';
  if (st === 0x11) return 'aac_latm';
  if (st === 0x03 || st === 0x04) return 'mp3';
  if (st === 0x81) return 'ac3';
  if (st === 0x87 || st === 0x06) return 'eac3';
  return 'unknown';
}

function isVideoStreamType(st: number): boolean {
  return st === 0x1b || st === 0x24 || st === 0x01 || st === 0x02 || st === 0x10;
}

function isAudioStreamType(st: number): boolean {
  return st === 0x0f || st === 0x11 || st === 0x03 || st === 0x04 || st === 0x81 || st === 0x87;
}

function getTsPayloadOffset(packet: Buffer): number {
  if (packet.length < TS_PACKET_SIZE || packet[0] !== TS_SYNC_BYTE) return -1;
  const afc = (packet[3] >> 4) & 0x03;
  // 0x01 = payload only, 0x03 = adaptation + payload
  if (afc === 0 || afc === 2) return -1;
  let offset = 4;
  if (afc === 3) {
    const adaptLen = packet[4];
    offset = 5 + adaptLen;
  }
  return offset < TS_PACKET_SIZE ? offset : -1;
}

function parsePatPmtPid(payload: Buffer, pusi: boolean): number | null {
  let ptr = 0;
  if (pusi) {
    if (payload.length < 1) return null;
    ptr += 1 + payload[0];
  }
  if (ptr + 12 > payload.length) return null;
  if (payload[ptr] !== 0x00) return null; // table_id 0x00 = PAT
  const sectionLength = ((payload[ptr + 1] & 0x0f) << 8) | payload[ptr + 2];
  const sectionEnd = Math.min(payload.length, ptr + 3 + sectionLength - 4);
  let pos = ptr + 8;
  while (pos + 4 <= sectionEnd) {
    const programNumber = (payload[pos] << 8) | payload[pos + 1];
    const pid = ((payload[pos + 2] & 0x1f) << 8) | payload[pos + 3];
    if (programNumber !== 0 && pid >= 0x10) {
      return pid;
    }
    pos += 4;
  }
  return null;
}

function parsePmtStreams(
  payload: Buffer,
  pusi: boolean
): {
  videoPid: number | null;
  videoStreamType: number | null;
  audioPid: number | null;
  audioStreamType: number | null;
} | null {
  let ptr = 0;
  if (pusi) {
    if (payload.length < 1) return null;
    ptr += 1 + payload[0];
  }
  if (ptr + 12 > payload.length) return null;
  if (payload[ptr] !== 0x02) return null; // table_id 0x02 = PMT
  const sectionLength = ((payload[ptr + 1] & 0x0f) << 8) | payload[ptr + 2];
  const sectionEnd = Math.min(payload.length, ptr + 3 + sectionLength - 4);
  const programInfoLen = ((payload[ptr + 10] & 0x0f) << 8) | payload[ptr + 11];
  let pos = ptr + 12 + programInfoLen;

  let videoPid: number | null = null;
  let videoStreamType: number | null = null;
  let audioPid: number | null = null;
  let audioStreamType: number | null = null;

  while (pos + 5 <= sectionEnd) {
    const streamType = payload[pos];
    const esPid = ((payload[pos + 1] & 0x1f) << 8) | payload[pos + 2];
    const esInfoLen = ((payload[pos + 3] & 0x0f) << 8) | payload[pos + 4];
    if (isVideoStreamType(streamType) && videoPid === null) {
      videoPid = esPid;
      videoStreamType = streamType;
    } else if (isAudioStreamType(streamType) && audioPid === null) {
      audioPid = esPid;
      audioStreamType = streamType;
    }
    pos += 5 + esInfoLen;
  }

  return { videoPid, videoStreamType, audioPid, audioStreamType };
}

export function decode33BitTimestamp(buf: Buffer, offset: number): number | null {
  if (offset + 5 > buf.length) return null;
  const b0 = buf[offset];
  const b1 = buf[offset + 1];
  const b2 = buf[offset + 2];
  const b3 = buf[offset + 3];
  const b4 = buf[offset + 4];
  const high = (b0 >> 1) & 0x07;
  const mid = (b1 << 7) | ((b2 >> 1) & 0x7f);
  const low = (b3 << 7) | ((b4 >> 1) & 0x7f);
  return high * 1073741824 + mid * 32768 + low;
}

export function encode33BitTimestamp(buf: Buffer, offset: number, pts: number, markerTopNibble: number): void {
  if (offset + 5 > buf.length) return;
  const modPts = ((Math.floor(pts) % PTS_MODULO) + PTS_MODULO) % PTS_MODULO;
  const b32_30 = Math.floor(modPts / 1073741824) & 0x07;
  const rem30 = modPts - b32_30 * 1073741824;
  const b29_15 = Math.floor(rem30 / 32768) & 0x7fff;
  const b14_0 = rem30 % 32768;

  buf[offset] = ((markerTopNibble & 0x0f) << 4) | (b32_30 << 1) | 0x01;
  buf[offset + 1] = (b29_15 >> 7) & 0xff;
  buf[offset + 2] = ((b29_15 & 0x7f) << 1) | 0x01;
  buf[offset + 3] = (b14_0 >> 7) & 0xff;
  buf[offset + 4] = ((b14_0 & 0x7f) << 1) | 0x01;
}

export function parsePesPts(payload: Buffer): {
  pts: number | null;
  dts: number | null;
  pesHeaderLen: number;
} {
  if (
    payload.length < 9 ||
    payload[0] !== 0x00 ||
    payload[1] !== 0x00 ||
    payload[2] !== 0x01
  ) {
    return { pts: null, dts: null, pesHeaderLen: 0 };
  }
  const streamId = payload[3];
  // Video 0xE0..0xEF or Audio 0xC0..0xDF or Private Stream 1 0xBD
  const hasOptHeader =
    (streamId >= 0xc0 && streamId <= 0xef) || streamId === 0xbd;
  if (!hasOptHeader || payload.length < 9) {
    return { pts: null, dts: null, pesHeaderLen: 6 };
  }
  const ptsDtsFlags = (payload[7] >> 6) & 0x03;
  const headerDataLen = payload[8];
  const pesHeaderLen = 9 + headerDataLen;
  let pts: number | null = null;
  let dts: number | null = null;
  if ((ptsDtsFlags === 2 || ptsDtsFlags === 3) && payload.length >= 14) {
    pts = decode33BitTimestamp(payload, 9);
  }
  if (ptsDtsFlags === 3 && payload.length >= 19) {
    dts = decode33BitTimestamp(payload, 14);
  }
  return { pts, dts, pesHeaderLen };
}

function scanAnnexBNals(
  data: Buffer,
  codec: 'h264' | 'hevc' | 'mpeg2video' | 'unknown'
): { hasSps: boolean; hasPps: boolean; hasIdr: boolean } {
  let hasSps = false;
  let hasPps = false;
  let hasIdr = false;
  if (data.length < 5) return { hasSps, hasPps, hasIdr };

  for (let i = 0; i < data.length - 4; i++) {
    if (data[i] === 0x00 && data[i + 1] === 0x00) {
      let scLen = 0;
      if (data[i + 2] === 0x01) {
        scLen = 3;
      } else if (data[i + 2] === 0x00 && data[i + 3] === 0x01) {
        scLen = 4;
      }
      if (scLen > 0) {
        const nalBytePos = i + scLen;
        if (nalBytePos < data.length) {
          if (codec === 'hevc') {
            const nalType = (data[nalBytePos] >> 1) & 0x3f;
            if (nalType === 32 || nalType === 33) hasSps = true;
            else if (nalType === 34) hasPps = true;
            else if (nalType === 19 || nalType === 20 || nalType === 21) hasIdr = true;
          } else {
            // H.264 default
            const nalType = data[nalBytePos] & 0x1f;
            if (nalType === 7) hasSps = true;
            else if (nalType === 8) hasPps = true;
            else if (nalType === 5) hasIdr = true;
          }
        }
        i += scLen;
      }
    }
  }
  return { hasSps, hasPps, hasIdr };
}

export function inspectMpegTsBuffer(buf: Buffer): MpegTsInspection {
  const syncOffset = findAlignedTsOffset(buf);
  const empty: MpegTsInspection = {
    validTs: false,
    syncOffset,
    packetCount: 0,
    pmtPid: null,
    videoPid: null,
    audioPid: null,
    videoStreamType: null,
    audioStreamType: null,
    videoCodec: 'unknown',
    audioCodec: 'unknown',
    hasVideo: false,
    hasAudio: false,
    hasPat: false,
    hasPmt: false,
    hasSps: false,
    hasPps: false,
    hasIdr: false,
    firstPatOffset: -1,
    firstPmtOffset: -1,
    firstIdrPacketOffset: -1,
    leadingOrphanVideoPackets: 0,
    firstPts: null,
    lastPts: null,
    durationSec: 0,
    mseCompatible: false,
    needsAacRemux: false,
  };

  if (syncOffset < 0) return empty;

  let pmtPid: number | null = null;
  let videoPid: number | null = null;
  let audioPid: number | null = null;
  let videoStreamType: number | null = null;
  let audioStreamType: number | null = null;
  let hasPat = false;
  let hasPmt = false;
  let hasSps = false;
  let hasPps = false;
  let hasIdr = false;
  let firstPatOffset = -1;
  let firstPmtOffset = -1;
  let firstIdrPacketOffset = -1;
  let leadingOrphanVideoPackets = 0;
  let firstPts: number | null = null;
  let lastPts: number | null = null;
  let packetCount = 0;

  // Track current PES frame start offset so if IDR appears in a subsequent packet of the same PES unit
  // we align the IDR gate to that video PES start (PUSI=1).
  let currentVideoPesStartOffset = -1;
  let currentPesAccum: Buffer[] = [];
  let currentPesBytes = 0;

  for (let off = syncOffset; off + TS_PACKET_SIZE <= buf.length; off += TS_PACKET_SIZE) {
    if (buf[off] !== TS_SYNC_BYTE) {
      // Try re-sync once if single byte glitch occurred
      const resync = buf.indexOf(TS_SYNC_BYTE, off + 1);
      if (resync < 0 || resync + TS_PACKET_SIZE > buf.length) break;
      off = resync - TS_PACKET_SIZE;
      continue;
    }

    packetCount += 1;
    const packet = buf.subarray(off, off + TS_PACKET_SIZE);
    const pusi = Boolean(packet[1] & 0x40);
    const pid = ((packet[1] & 0x1f) << 8) | packet[2];
    const payloadStart = getTsPayloadOffset(packet);
    if (payloadStart < 0) continue;
    const payload = packet.subarray(payloadStart);

    if (pid === 0x0000) {
      const parsedPmt = parsePatPmtPid(payload, pusi);
      if (parsedPmt !== null) {
        hasPat = true;
        if (firstPatOffset < 0) firstPatOffset = off;
        if (pmtPid === null) pmtPid = parsedPmt;
      }
      continue;
    }

    if (pmtPid !== null && pid === pmtPid) {
      const pmt = parsePmtStreams(payload, pusi);
      if (pmt) {
        hasPmt = true;
        if (firstPmtOffset < 0) firstPmtOffset = off;
        if (pmt.videoPid !== null) {
          videoPid = pmt.videoPid;
          videoStreamType = pmt.videoStreamType;
        }
        if (pmt.audioPid !== null) {
          audioPid = pmt.audioPid;
          audioStreamType = pmt.audioStreamType;
        }
      }
      continue;
    }

    // Also infer PES streams even if PAT/PMT came later or were stripped from a slice
    if (pusi) {
      const pesInfo = parsePesPts(payload);
      if (pesInfo.pts !== null) {
        if (firstPts === null) firstPts = pesInfo.pts;
        lastPts = pesInfo.pts;
      }
      if (videoPid === null && payload[0] === 0x00 && payload[1] === 0x00 && payload[2] === 0x01) {
        const sid = payload[3];
        if (sid >= 0xe0 && sid <= 0xef) {
          videoPid = pid;
        } else if (sid >= 0xc0 && sid <= 0xdf && audioPid === null) {
          audioPid = pid;
        }
      }
    }

    if (videoPid !== null && pid === videoPid) {
      const vCodecGuess = mapVideoStreamType(videoStreamType);
      if (pusi) {
        currentVideoPesStartOffset = off;
        currentPesAccum = [payload];
        currentPesBytes = payload.length;
      } else if (currentVideoPesStartOffset >= 0 && currentPesBytes < 16_384) {
        currentPesAccum.push(payload);
        currentPesBytes += payload.length;
      }

      if (!hasIdr) {
        if (currentVideoPesStartOffset < 0) {
          leadingOrphanVideoPackets += 1;
        }
        const scanTarget =
          currentPesAccum.length === 1
            ? currentPesAccum[0]
            : currentPesAccum.length > 1
              ? Buffer.concat(currentPesAccum)
              : payload;
        const nalRes = scanAnnexBNals(
          scanTarget,
          vCodecGuess === 'unknown' ? 'h264' : vCodecGuess
        );
        if (nalRes.hasSps) hasSps = true;
        if (nalRes.hasPps) hasPps = true;
        if (nalRes.hasIdr) {
          hasIdr = true;
          firstIdrPacketOffset =
            currentVideoPesStartOffset >= 0 ? currentVideoPesStartOffset : off;
        } else if (pusi) {
          leadingOrphanVideoPackets += 1;
        }
      }
    }
  }

  const videoCodec = mapVideoStreamType(videoStreamType);
  const audioCodec = mapAudioStreamType(audioStreamType);
  const hasVideo = videoPid !== null;
  const hasAudio = audioPid !== null;
  let durationSec = 0;
  if (firstPts !== null && lastPts !== null) {
    let delta = lastPts - firstPts;
    if (delta < 0) delta += PTS_MODULO;
    if (delta > 0 && delta < 90_000 * 120) {
      durationSec = Number((delta / 90_000).toFixed(3));
    }
  }
  const needsAacRemux = Boolean(
    hasAudio &&
      (audioCodec === 'ac3' ||
        audioCodec === 'eac3' ||
        audioCodec === 'aac_latm')
  );
  const mseCompatible = Boolean(
    hasVideo &&
      videoCodec !== 'hevc' &&
      videoCodec !== 'mpeg2video' &&
      !needsAacRemux
  );

  return {
    validTs: packetCount >= 2,
    syncOffset,
    packetCount,
    pmtPid,
    videoPid,
    audioPid,
    videoStreamType,
    audioStreamType,
    videoCodec,
    audioCodec,
    hasVideo,
    hasAudio,
    hasPat,
    hasPmt,
    hasSps,
    hasPps,
    hasIdr,
    firstPatOffset,
    firstPmtOffset,
    firstIdrPacketOffset,
    leadingOrphanVideoPackets,
    firstPts,
    lastPts,
    durationSec,
    mseCompatible,
    needsAacRemux,
  };
}

/**
 * MediaMTX-style IDR-Gate for MPEG-TS segments:
 * Strips leading orphan P/B video frames prior to the first clean PAT/PMT + IDR keyframe
 * while preserving/prepending PAT and PMT packets so MSE decoders never render `#005200` green frames.
 */
export function applyIdrGateToTsBuffer(
  buf: Buffer,
  opts?: { stripLeadingOrphans?: boolean }
): IdrGateResult {
  const inspection = inspectMpegTsBuffer(buf);
  if (!inspection.validTs || inspection.syncOffset < 0) {
    return {
      gatedBuffer: buf,
      didTrimOrphans: false,
      strippedPackets: 0,
      hadIdr: false,
      inspection,
    };
  }

  const alignedBuf =
    inspection.syncOffset > 0 ? buf.subarray(inspection.syncOffset) : buf;

  if (!inspection.hasIdr || inspection.firstIdrPacketOffset < 0) {
    return {
      gatedBuffer: alignedBuf,
      didTrimOrphans: false,
      strippedPackets: 0,
      hadIdr: false,
      inspection,
    };
  }

  const idrRelOffset = inspection.firstIdrPacketOffset - inspection.syncOffset;
  if (idrRelOffset <= 0 || opts?.stripLeadingOrphans === false) {
    return {
      gatedBuffer: alignedBuf,
      didTrimOrphans: inspection.syncOffset > 0,
      strippedPackets: 0,
      hadIdr: true,
      inspection,
    };
  }

  // Collect latest PAT and PMT packets found anywhere before or after the IDR point
  let patPacket: Buffer | null = null;
  let pmtPacket: Buffer | null = null;
  const keptPackets: Buffer[] = [];
  let strippedPackets = 0;

  for (let off = 0; off + TS_PACKET_SIZE <= alignedBuf.length; off += TS_PACKET_SIZE) {
    if (alignedBuf[off] !== TS_SYNC_BYTE) break;
    const pkt = alignedBuf.subarray(off, off + TS_PACKET_SIZE);
    const pid = ((pkt[1] & 0x1f) << 8) | pkt[2];

    if (pid === 0x0000 && !patPacket) {
      patPacket = pkt;
    } else if (inspection.pmtPid !== null && pid === inspection.pmtPid && !pmtPacket) {
      pmtPacket = pkt;
    }

    if (off < idrRelOffset) {
      // Discard orphaned video/audio/PSI packets before the clean IDR entry;
      // PAT/PMT will be prepended once cleanly right before IDR.
      if (inspection.videoPid !== null && pid === inspection.videoPid) {
        strippedPackets += 1;
      }
      continue;
    }

    keptPackets.push(pkt);
  }

  if (keptPackets.length === 0) {
    return {
      gatedBuffer: alignedBuf,
      didTrimOrphans: false,
      strippedPackets: 0,
      hadIdr: true,
      inspection,
    };
  }

  const prefix: Buffer[] = [];
  const firstKeptPid = ((keptPackets[0][1] & 0x1f) << 8) | keptPackets[0][2];
  if (patPacket && firstKeptPid !== 0x0000) {
    prefix.push(patPacket);
  }
  if (pmtPacket && (inspection.pmtPid === null || firstKeptPid !== inspection.pmtPid)) {
    // Only prepend PMT if first packets in keptPackets don't already start with PAT+PMT
    const secondPid =
      keptPackets.length > 1 ? ((keptPackets[1][1] & 0x1f) << 8) | keptPackets[1][2] : -1;
    if (firstKeptPid !== inspection.pmtPid && secondPid !== inspection.pmtPid) {
      prefix.push(pmtPacket);
    }
  }

  if (prefix.length === 0 && strippedPackets === 0 && idrRelOffset === 0) {
    return {
      gatedBuffer: alignedBuf,
      didTrimOrphans: false,
      strippedPackets: 0,
      hadIdr: true,
      inspection,
    };
  }

  const gatedBuffer = Buffer.concat([...prefix, ...keptPackets]);
  return {
    gatedBuffer,
    didTrimOrphans: strippedPackets > 0 || prefix.length > 0,
    strippedPackets,
    hadIdr: true,
    inspection,
  };
}

/**
 * Stateful monotonic 33-bit PTS/DTS rebaser for origin hot-swaps.
 * Ensures MSE never encounters backward timestamp jumps (`BUFFER_APPEND_ERROR`)
 * when the ChannelStreamSupervisor switches from Origin A to Origin B.
 */
export class MonotonicPtsRebaser {
  private ptsOffset = 0;
  private lastOutPts: number | null = null;
  private pendingDiscontinuity = false;

  onOriginDiscontinuity(): void {
    this.pendingDiscontinuity = true;
  }

  reset(): void {
    this.ptsOffset = 0;
    this.lastOutPts = null;
    this.pendingDiscontinuity = false;
  }

  getLastOutPts(): number | null {
    return this.lastOutPts;
  }

  rebaseTsBuffer(buf: Buffer): Buffer {
    const syncOffset = findAlignedTsOffset(buf);
    if (syncOffset < 0) return buf;

    const out = Buffer.from(buf);
    let offsetResolvedForSegment = !this.pendingDiscontinuity;

    for (let off = syncOffset; off + TS_PACKET_SIZE <= out.length; off += TS_PACKET_SIZE) {
      if (out[off] !== TS_SYNC_BYTE) break;
      const packet = out.subarray(off, off + TS_PACKET_SIZE);
      const pusi = Boolean(packet[1] & 0x40);
      if (!pusi) continue;
      const payloadStart = getTsPayloadOffset(packet);
      if (payloadStart < 0) continue;
      const payload = packet.subarray(payloadStart);
      const pesInfo = parsePesPts(payload);
      if (pesInfo.pts === null) continue;

      if (!offsetResolvedForSegment) {
        if (this.lastOutPts !== null) {
          // Advance cleanly by 3600 ticks (40ms = 1 frame @ 25fps) past the previous origin's last PTS
          const targetStart = (this.lastOutPts + 3600) % PTS_MODULO;
          this.ptsOffset = (targetStart - pesInfo.pts + PTS_MODULO) % PTS_MODULO;
        }
        offsetResolvedForSegment = true;
        this.pendingDiscontinuity = false;
      }

      if (this.ptsOffset !== 0) {
        const rebasedPts = (pesInfo.pts + this.ptsOffset) % PTS_MODULO;
        const ptsDtsFlags = (payload[7] >> 6) & 0x03;
        encode33BitTimestamp(payload, 9, rebasedPts, ptsDtsFlags === 3 ? 0x03 : 0x02);
        if (ptsDtsFlags === 3 && pesInfo.dts !== null && payload.length >= 19) {
          const rebasedDts = (pesInfo.dts + this.ptsOffset) % PTS_MODULO;
          encode33BitTimestamp(payload, 14, rebasedDts, 0x01);
        }
        this.lastOutPts = rebasedPts;
      } else {
        this.lastOutPts = pesInfo.pts;
      }
    }

    return out;
  }
}
