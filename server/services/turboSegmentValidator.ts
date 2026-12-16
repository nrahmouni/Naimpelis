/**
 * Pure media container & payload integrity validator for TurboStream.
 * Inspects only the leading bytes of a chunk/stream (zero full-file buffering)
 * so HTML/JSON error pages disguised as HTTP 200 are caught immediately.
 */
import { Transform, type TransformCallback } from 'node:stream';

export type VerifiedContainerKind = 'mpeg-ts' | 'mp4-bmff' | 'webvtt' | 'unknown';

export interface MediaInspectionResult {
  valid: boolean;
  container: VerifiedContainerKind;
  reason?: string;
}

const ISO_BMFF_BOXES = new Set([
  'ftyp',
  'styp',
  'moof',
  'moov',
  'sidx',
  'mdat',
  'free',
  'wide',
  'emsg',
  'prft',
]);

const TEXT_ERROR_PREFIXES = [
  '<!doctype',
  '<html',
  '<head',
  '<body',
  '<title',
  '<?xml',
  '{"error',
  '{"status',
  'error ',
  '404 ',
  '403 ',
  '502 ',
  '503 ',
];

function looksLikeTextErrorPayload(bytes: Uint8Array): boolean {
  if (bytes.byteLength === 0) return true;
  const sampleLen = Math.min(bytes.byteLength, 128);
  const head = Buffer.from(bytes.subarray(0, sampleLen))
    .toString('utf8')
    .trimStart()
    .toLowerCase();
  if (!head) return false;
  return TEXT_ERROR_PREFIXES.some((prefix) => head.startsWith(prefix));
}

export function isValidMpegTsBuffer(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 188) return false;
  // Standard 188-byte MPEG-TS packet alignment
  if (bytes[0] === 0x47) {
    if (bytes.byteLength < 376) return true;
    if (bytes[188] === 0x47) return true;
  }
  // 192-byte M2TS packet alignment (4-byte timestamp header + 0x47)
  if (bytes.byteLength >= 192 && bytes[4] === 0x47) {
    if (bytes.byteLength < 384) return true;
    if (bytes[196] === 0x47) return true;
  }
  // Scan first 188 bytes for sync lock when stream starts mid-packet (live TS join)
  if (bytes.byteLength >= 376) {
    const limit = Math.min(188, bytes.byteLength - 189);
    for (let i = 1; i < limit; i++) {
      if (bytes[i] === 0x47 && bytes[i + 188] === 0x47) {
        return true;
      }
    }
  }
  return false;
}

export function isValidIsoBmffBuffer(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 8) return false;
  const boxType = Buffer.from(bytes.subarray(4, 8)).toString('ascii');
  return ISO_BMFF_BOXES.has(boxType);
}

export function isValidWebVttBuffer(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 6) return false;
  const head = Buffer.from(bytes.subarray(0, Math.min(bytes.byteLength, 64)))
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trimStart();
  return head.startsWith('WEBVTT');
}

export function inspectMediaContainerHeader(
  bytes: Uint8Array,
  options: {
    expectedKind: 'live-hls' | 'vod-hls' | 'live-ts' | 'vod-mp4';
    contentType: string;
    isPartialRange?: boolean;
  }
): MediaInspectionResult {
  if (bytes.byteLength === 0) {
    return { valid: false, container: 'unknown', reason: 'Missing media body' };
  }

  const ct = options.contentType.toLowerCase();
  if (ct.includes('text/vtt') || ct.includes('webvtt')) {
    if (isValidWebVttBuffer(bytes)) {
      return { valid: true, container: 'webvtt' };
    }
    return { valid: false, container: 'unknown', reason: 'Corrupt media segment' };
  }

  // Range slices starting mid-file (e.g. bytes=4-7 or seeking inside MP4) may not start on a box header.
  if (options.isPartialRange) {
    if (looksLikeTextErrorPayload(bytes)) {
      return { valid: false, container: 'unknown', reason: 'Non-media gateway response' };
    }
    const container: VerifiedContainerKind = isValidIsoBmffBuffer(bytes)
      ? 'mp4-bmff'
      : isValidMpegTsBuffer(bytes)
        ? 'mpeg-ts'
        : options.expectedKind === 'vod-mp4'
          ? 'mp4-bmff'
          : 'unknown';
    return { valid: true, container };
  }

  if (looksLikeTextErrorPayload(bytes)) {
    return { valid: false, container: 'unknown', reason: 'Non-media gateway response' };
  }

  if (isValidIsoBmffBuffer(bytes)) {
    return { valid: true, container: 'mp4-bmff' };
  }

  if (isValidMpegTsBuffer(bytes)) {
    if (options.expectedKind === 'vod-mp4') {
      return { valid: false, container: 'mpeg-ts', reason: 'Not MP4' };
    }
    return { valid: true, container: 'mpeg-ts' };
  }

  // Allow tiny audio/AAC ADTS segments (0xFF 0xF1 / 0xFF 0xF9) or ID3-tagged HLS audio segments
  if (
    (bytes.byteLength >= 2 && bytes[0] === 0xff && (bytes[1] & 0xf0) === 0xf0) ||
    (bytes.byteLength >= 3 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33)
  ) {
    if (options.expectedKind === 'vod-mp4') {
      return { valid: false, container: 'unknown', reason: 'Not MP4' };
    }
    return { valid: true, container: 'mpeg-ts' };
  }

  return {
    valid: false,
    container: 'unknown',
    reason: options.expectedKind === 'vod-mp4' ? 'Not MP4' : 'Corrupt media segment',
  };
}

/**
 * Streaming transform that validates only the leading probe bytes (up to 512 bytes)
 * while counting forwarded bytes with strict backpressure and zero full-file buffering.
 */
export function createTurboIntegrityTransform(options: {
  expectedKind: 'live-hls' | 'vod-hls' | 'live-ts' | 'vod-mp4';
  contentType: string;
  isPartialRange: boolean;
  onValidated?: (result: MediaInspectionResult) => void;
  onChunk?: (byteLength: number) => void;
}): Transform {
  let validated = false;
  let totalBytes = 0;
  const probeChunks: Buffer[] = [];
  let probeBytes = 0;
  const MIN_PROBE_BYTES = options.isPartialRange ? 1 : 188;

  const validateAndFlush = (push: (chunk: Buffer) => void): Error | null => {
    const combined = probeChunks.length === 1 ? probeChunks[0] : Buffer.concat(probeChunks);
    probeChunks.length = 0;
    probeBytes = 0;
    const inspection = inspectMediaContainerHeader(combined, options);
    validated = true;
    if (!inspection.valid) {
      return new Error(inspection.reason || 'Corrupt media segment');
    }
    options.onValidated?.(inspection);
    push(combined);
    return null;
  };

  return new Transform({
    transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.byteLength;
      options.onChunk?.(buf.byteLength);

      if (validated) {
        callback(null, buf);
        return;
      }

      probeChunks.push(buf);
      probeBytes += buf.byteLength;

      // Wait until we have enough bytes for a reliable signature check, unless already clearly valid BMFF/VTT/error
      const enoughForQuickCheck =
        probeBytes >= MIN_PROBE_BYTES ||
        (probeBytes >= 8 && isValidIsoBmffBuffer(Buffer.concat(probeChunks))) ||
        (probeBytes >= 16 && looksLikeTextErrorPayload(Buffer.concat(probeChunks)));

      if (!enoughForQuickCheck) {
        callback();
        return;
      }

      const err = validateAndFlush((out) => this.push(out));
      callback(err);
    },
    flush(callback: TransformCallback) {
      if (!validated && probeBytes > 0) {
        const err = validateAndFlush((out) => this.push(out));
        callback(err);
        return;
      }
      if (!validated && totalBytes === 0) {
        callback(new Error('Missing media body'));
        return;
      }
      callback();
    },
  });
}
