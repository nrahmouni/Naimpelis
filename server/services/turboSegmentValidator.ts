/**
 * Pure HTTP Range, Content-Range, Content-Length, and media container integrity validator
 * for TurboStream.
 * - Strictly validates requested single byte ranges (closed, open-ended, suffix) and
 *   verifies that upstream 206 Content-Range + Content-Length match the requested range.
 * - Handles 416 Range Not Satisfiable explicitly without poisoning the circuit breaker.
 * - Distinguishes container-verified full segments from unverified mid-file partial slices
 *   (never marking a 1-byte partial slice as container-verified).
 * - Inspects only the leading bytes of a stream (zero full-file buffering in RAM).
 */
import { Transform, type TransformCallback } from 'node:stream';

export type VerifiedContainerKind = 'mpeg-ts' | 'mp4-bmff' | 'webvtt' | 'unknown';

export type IntegrityLevel = 'verified-container' | 'unverified-partial-range' | 'invalid';

export interface MediaInspectionResult {
  valid: boolean;
  container: VerifiedContainerKind;
  integrityLevel: IntegrityLevel;
  reason?: string;
}

export type ParsedRangeRequest =
  | { valid: true; kind: 'closed'; start: number; end: number }
  | { valid: true; kind: 'open'; start: number }
  | { valid: true; kind: 'suffix'; suffixLength: number }
  | { valid: false; reason: string };

export interface ParsedContentRange {
  start: number;
  end: number;
  total: number | null; // null when '*'
  expectedLength: number;
}

export interface RangeResponseValidation {
  valid: boolean;
  expectedLength: number | null;
  parsedContentRange: ParsedContentRange | null;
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

/**
 * Parse and validate a single HTTP Range header (`bytes=start-end`, `bytes=start-`, `bytes=-suffix`).
 * Rejects multi-range requests, inverted ranges (`start > end`), zero-length suffixes, and non-bytes units.
 */
export function parseSingleByteRange(raw: string): ParsedRangeRequest {
  const trimmed = raw.trim();
  const match = /^bytes=(\d*)-(\d*)$/i.exec(trimmed);
  if (!match) {
    return { valid: false, reason: 'Unsupported range' };
  }
  const [, startStr, endStr] = match;
  if (!startStr && !endStr) {
    return { valid: false, reason: 'Unsupported range' };
  }
  if (!startStr && endStr) {
    const suffixLength = Number(endStr);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
      return { valid: false, reason: 'Unsupported range' };
    }
    return { valid: true, kind: 'suffix', suffixLength };
  }
  const start = Number(startStr);
  if (!Number.isSafeInteger(start) || start < 0) {
    return { valid: false, reason: 'Unsupported range' };
  }
  if (!endStr) {
    return { valid: true, kind: 'open', start };
  }
  const end = Number(endStr);
  if (!Number.isSafeInteger(end) || end < start) {
    return { valid: false, reason: 'Unsupported range' };
  }
  return { valid: true, kind: 'closed', start, end };
}

/**
 * Returns true when an HLS manifest request either omits `Range` or uses a
 * benign player startup probe starting at byte 0 (`bytes=0-` or `bytes=0-N`
 * with `N >= 511`) so native Smart TV / FFmpeg / AVPlayer clients do not trigger
 * unnecessary fallbacks, while rejecting mid-playlist slices or multi-ranges.
 */
export function isBenignManifestRangeHeader(rangeRaw: string): boolean {
  const trimmed = String(rangeRaw || '').trim();
  if (!trimmed) return true;
  const parsed = parseSingleByteRange(trimmed);
  if (!parsed.valid) return false;
  if (parsed.kind === 'open') return parsed.start === 0;
  if (parsed.kind === 'closed') return parsed.start === 0 && parsed.end >= 511;
  return false;
}

export function parseContentRangeHeader(raw: string): ParsedContentRange | null {
  const match = /^bytes (\d+)-(\d+)\/(\d+|\*)$/i.exec(raw.trim());
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  const total = match[3] === '*' ? null : Number(match[3]);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start) {
    return null;
  }
  if (total !== null && (!Number.isSafeInteger(total) || total <= end)) {
    return null;
  }
  return { start, end, total, expectedLength: end - start + 1 };
}

export function parseStrictContentLength(raw: string | null): number | null {
  if (raw === null || raw === '') return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

/**
 * Validate upstream HTTP 206 / 200 / 416 headers against the client's Range request.
 */
export function validateRangeAndLengthResponse(params: {
  requestedRange: ParsedRangeRequest | null;
  status: number;
  contentRangeHeader: string | null;
  contentLengthHeader: string | null;
}): RangeResponseValidation {
  const declaredLength = parseStrictContentLength(params.contentLengthHeader);
  if (params.contentLengthHeader !== null && params.contentLengthHeader !== '' && declaredLength === null) {
    return {
      valid: false,
      expectedLength: null,
      parsedContentRange: null,
      reason: 'Invalid range response',
    };
  }

  // 416 Range Not Satisfiable (valid RFC 9110 response, e.g. seek past EOF)
  if (params.status === 416) {
    if (!params.requestedRange || !params.requestedRange.valid) {
      return { valid: false, expectedLength: null, parsedContentRange: null, reason: 'Invalid range response' };
    }
    const cr = (params.contentRangeHeader || '').trim();
    if (cr && !/^bytes \*\/(?:\d+|\*)$/i.test(cr)) {
      return { valid: false, expectedLength: null, parsedContentRange: null, reason: 'Invalid range response' };
    }
    return { valid: true, expectedLength: 0, parsedContentRange: null };
  }

  if (params.requestedRange && params.requestedRange.valid) {
    if (params.status !== 206) {
      return {
        valid: false,
        expectedLength: null,
        parsedContentRange: null,
        reason: 'Invalid range response',
      };
    }
    if (!params.contentRangeHeader) {
      return {
        valid: false,
        expectedLength: null,
        parsedContentRange: null,
        reason: 'Invalid range response',
      };
    }
    const parsed = parseContentRangeHeader(params.contentRangeHeader);
    if (!parsed) {
      return {
        valid: false,
        expectedLength: null,
        parsedContentRange: null,
        reason: 'Invalid range response',
      };
    }

    // Verify Content-Range matches the requested byte span
    if (params.requestedRange.kind === 'closed') {
      if (parsed.start !== params.requestedRange.start) {
        return { valid: false, expectedLength: null, parsedContentRange: null, reason: 'Invalid range response' };
      }
      // RFC 9110: end must equal requested end, or clamp to total - 1 when requested end >= total
      const clampedEnd =
        parsed.total !== null
          ? Math.min(params.requestedRange.end, parsed.total - 1)
          : params.requestedRange.end;
      if (parsed.end !== clampedEnd) {
        return { valid: false, expectedLength: null, parsedContentRange: null, reason: 'Invalid range response' };
      }
    } else if (params.requestedRange.kind === 'open') {
      if (parsed.start !== params.requestedRange.start) {
        return { valid: false, expectedLength: null, parsedContentRange: null, reason: 'Invalid range response' };
      }
      if (parsed.total !== null && parsed.end !== parsed.total - 1) {
        return { valid: false, expectedLength: null, parsedContentRange: null, reason: 'Invalid range response' };
      }
    } else if (params.requestedRange.kind === 'suffix') {
      if (parsed.total !== null) {
        const expectedStart = Math.max(0, parsed.total - params.requestedRange.suffixLength);
        if (parsed.start !== expectedStart || parsed.end !== parsed.total - 1) {
          return { valid: false, expectedLength: null, parsedContentRange: null, reason: 'Invalid range response' };
        }
      } else if (parsed.expectedLength > params.requestedRange.suffixLength) {
        return { valid: false, expectedLength: null, parsedContentRange: null, reason: 'Invalid range response' };
      }
    }

    if (declaredLength !== null && declaredLength !== parsed.expectedLength) {
      return {
        valid: false,
        expectedLength: null,
        parsedContentRange: null,
        reason: 'Invalid range response',
      };
    }
    return { valid: true, expectedLength: parsed.expectedLength, parsedContentRange: parsed };
  }

  // Non-range response must not unexpectedly return 206
  if (params.status === 206) {
    return { valid: false, expectedLength: null, parsedContentRange: null, reason: 'Invalid range response' };
  }

  return { valid: true, expectedLength: declaredLength, parsedContentRange: null };
}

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
  if (bytes[0] === 0x47) {
    if (bytes.byteLength < 376) return true;
    if (bytes[188] === 0x47) return true;
  }
  if (bytes.byteLength >= 192 && bytes[4] === 0x47) {
    if (bytes.byteLength < 384) return true;
    if (bytes[196] === 0x47) return true;
  }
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
    rangeStart?: number;
  }
): MediaInspectionResult {
  if (bytes.byteLength === 0) {
    return { valid: false, container: 'unknown', integrityLevel: 'invalid', reason: 'Missing media body' };
  }

  const ct = options.contentType.toLowerCase();
  if (ct.includes('text/vtt') || ct.includes('webvtt')) {
    if (isValidWebVttBuffer(bytes)) {
      return { valid: true, container: 'webvtt', integrityLevel: 'verified-container' };
    }
    return { valid: false, container: 'unknown', integrityLevel: 'invalid', reason: 'Corrupt media segment' };
  }

  if (looksLikeTextErrorPayload(bytes)) {
    return { valid: false, container: 'unknown', integrityLevel: 'invalid', reason: 'Non-media gateway response' };
  }

  // Partial byte ranges (HTTP 206):
  // - If range starts at byte 0 and covers >= 8 bytes (BMFF) or >= 188 bytes (TS), we CAN verify the container!
  // - Otherwise (mid-file seek or tiny slice like bytes=4-7), do NOT mark as container-verified;
  //   classify explicitly as 'unverified-partial-range' so metrics never conflate partial slices with verified containers.
  if (options.isPartialRange) {
    const startsAtZero = options.rangeStart === 0;
    if (startsAtZero) {
      if (isValidIsoBmffBuffer(bytes)) {
        return { valid: true, container: 'mp4-bmff', integrityLevel: 'verified-container' };
      }
      if (isValidMpegTsBuffer(bytes)) {
        if (options.expectedKind === 'vod-mp4') {
          return { valid: false, container: 'mpeg-ts', integrityLevel: 'invalid', reason: 'Not MP4' };
        }
        return { valid: true, container: 'mpeg-ts', integrityLevel: 'verified-container' };
      }
      if (options.expectedKind === 'vod-mp4' && bytes.byteLength >= 8) {
        return { valid: false, container: 'unknown', integrityLevel: 'invalid', reason: 'Not MP4' };
      }
    }
    // Mid-file range slice: explicitly unverified-partial-range (only blocked if HTML/JSON error payload)
    const detectedContainer: VerifiedContainerKind = isValidIsoBmffBuffer(bytes)
      ? 'mp4-bmff'
      : isValidMpegTsBuffer(bytes)
        ? 'mpeg-ts'
        : 'unknown';
    return {
      valid: true,
      container: detectedContainer,
      integrityLevel: 'unverified-partial-range',
    };
  }

  if (isValidIsoBmffBuffer(bytes)) {
    return { valid: true, container: 'mp4-bmff', integrityLevel: 'verified-container' };
  }

  if (isValidMpegTsBuffer(bytes)) {
    if (options.expectedKind === 'vod-mp4') {
      return { valid: false, container: 'mpeg-ts', integrityLevel: 'invalid', reason: 'Not MP4' };
    }
    return { valid: true, container: 'mpeg-ts', integrityLevel: 'verified-container' };
  }

  // Allow AAC ADTS segments (0xFF 0xF1 / 0xFF 0xF9) or ID3-tagged HLS audio segments
  if (
    (bytes.byteLength >= 2 && bytes[0] === 0xff && (bytes[1] & 0xf0) === 0xf0) ||
    (bytes.byteLength >= 3 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33)
  ) {
    if (options.expectedKind === 'vod-mp4') {
      return { valid: false, container: 'unknown', integrityLevel: 'invalid', reason: 'Not MP4' };
    }
    return { valid: true, container: 'mpeg-ts', integrityLevel: 'verified-container' };
  }

  return {
    valid: false,
    container: 'unknown',
    integrityLevel: 'invalid',
    reason: options.expectedKind === 'vod-mp4' ? 'Not MP4' : 'Corrupt media segment',
  };
}

/**
 * Streaming transform that validates only the leading probe bytes while counting
 * forwarded bytes with strict backpressure and zero full-file buffering.
 */
export function createTurboIntegrityTransform(options: {
  expectedKind: 'live-hls' | 'vod-hls' | 'live-ts' | 'vod-mp4';
  contentType: string;
  isPartialRange: boolean;
  rangeStart?: number;
  onValidated?: (result: MediaInspectionResult) => void;
  onChunk?: (byteLength: number) => void;
}): Transform {
  let validated = false;
  let totalBytes = 0;
  const probeChunks: Buffer[] = [];
  let probeBytes = 0;
  const MIN_PROBE_BYTES = options.isPartialRange ? 16 : 188;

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
