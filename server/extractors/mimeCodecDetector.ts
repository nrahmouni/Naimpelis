/**
 * Improvement 15 — MIME/codec detection and browser-compatible track fallback.
 *
 * RiffanTV proxies HLS masters whose variants may advertise HEVC (hvc1/hev1)
 * or AV1 (av01) codecs that several Smart TV browsers (LG webOS, Samsung
 * Tizen older firmwares) cannot decode. These helpers:
 *  - `detectCodecsFromMime`: extracts `{ videoCodec, audioCodec }` from an
 *    m3u8 `#EXT-X-STREAM-INF`/`#EXT-X-MEDIA` CODECS="..." attribute or from a
 *    `content-type: application/mp4; codecs="avc1.640028,mp4a.40.2"` header.
 *  - `selectFallbackTrack`: reorders tracks so a browser-safe rendition
 *    (H.264/AAC by default) wins over an incompatible one, keeping the
 *    original bandwidth/resolution ordering as tie-breaker.
 */

export interface DetectedCodecs {
  videoCodec?: string;
  audioCodec?: string;
}

/** Extracts the CODECS="..." attribute value from an HLS tag line or attribute list. */
function extractCodecAttrValue(input: string): string | null {
  const m = /CODECS\s*=\s*"([^"]+)"/i.exec(input);
  if (m) return m[1];
  // Also accept bare `codecs="..."` (content-type header form uses lowercase).
  const bare = /(?:^|[,;\s])codecs\s*=\s*"?([^",;]+)"?/i.exec(input);
  return bare ? bare[1] : null;
}

/**
 * Detects video/audio codecs from:
 *  - an m3u8 master/media playlist segment (`#EXT-X-STREAM-INF:...CODECS="avc1...,mp4a..."`,
 *    `#EXT-X-MEDIA:TYPE=VIDEO,AUDIO,...CODECS="..."`, or any line containing CODECS="..."),
 *  - an HTTP `content-type` header value such as
 *    `application/mp4; codecs="avc1.640028,mp4a.40.2"`.
 *
 * The CODECS attribute is a comma-separated list of RFC 6381 codec strings;
 * the first video-ish entry becomes `videoCodec`, the first audio-ish entry
 * becomes `audioCodec`. Returns `{}` when nothing recognizable is found.
 */
export function detectCodecsFromMime(mimeOrPlaylistSegment: string): DetectedCodecs {
  const input = String(mimeOrPlaylistSegment || '');
  if (!input) return {};

  const codecsAttr = extractCodecAttrValue(input);
  const entries = (codecsAttr || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  let videoCodec: string | undefined;
  let audioCodec: string | undefined;

  for (const entry of entries) {
    if (!videoCodec && isVideoCodecString(entry)) videoCodec = entry;
    else if (!audioCodec && isAudioCodecString(entry)) audioCodec = entry;
    if (videoCodec && audioCodec) break;
  }

  // Fallback: infer a single video codec from the MIME type when no CODECS
  // attribute is present (e.g. `video/webm; codecs=vp9` handled above, or
  // plain `video/x-matroska` → unknown, returns {}).
  if (!videoCodec && !audioCodec) {
    const mimeM = /^([a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+)/i.exec(input.trim());
    if (mimeM) {
      const mime = mimeM[1].toLowerCase();
      if (mime === 'video/mp2t' || mime === 'video/mp4' || mime === 'video/iso.segment') {
        // Container without codec info — leave codecs undetected.
        return {};
      }
      if (mime === 'video/webm') {
        // webm is VP8/VP9/AV1; without explicit info prefer nothing specific.
        return {};
      }
    }
  }

  const result: DetectedCodecs = {};
  if (videoCodec) result.videoCodec = videoCodec;
  if (audioCodec) result.audioCodec = audioCodec;
  return result;
}

const VIDEO_CODEC_PREFIXES = [
  'avc1', // H.264
  'avc3',
  'hvc1', // HEVC
  'hev1',
  'av01', // AV1
  'vp08',
  'vp09', // VP9
  'dvh1', // Dolby Vision
  'dvhe',
];

const AUDIO_CODEC_PREFIXES = [
  'mp4a', // AAC (ISO BMFF)
  'ac-3',
  'ec-3',
  'opus',
  'vorb', // vorbis
  'fLaC', // FLAC (case variants normalized below)
  'mp3', // MP3 / MPEG audio
];

function isVideoCodecString(codec: string): boolean {
  const c = codec.toLowerCase();
  return VIDEO_CODEC_PREFIXES.some((p) => c.startsWith(p));
}

function isAudioCodecString(codec: string): boolean {
  const c = codec.toLowerCase();
  return AUDIO_CODEC_PREFIXES.some((p) => c.toLowerCase() === p || c.startsWith(p));
}

export interface FallbackTrackInput {
  /** Opaque track identifier (URI, rendition name, index, ...). */
  id?: string;
  /** Raw CODECS attribute or content-type string used to detect codecs. */
  codecs?: string;
  /** Bandwidth in bits/s (EXT-X-STREAM-INF BANDWIDTH). */
  bandwidth?: number;
  /** "WxH" resolution string (EXT-X-STREAM-INF RESOLUTION). */
  resolution?: string;
  /** Any extra payload to carry through unchanged. */
  [key: string]: unknown;
}

export interface FallbackTrackSelectionOptions {
  /** Codec families preferred for compatibility, in priority order. Default: ['avc1', 'mp4a']. */
  preferCodecs?: string[];
  /** When true, tracks with no detectable codecs are treated as compatible. Default: true. */
  treatUnknownAsCompatible?: boolean;
}

export interface ScoredFallbackTrack<T extends FallbackTrackInput> {
  track: T;
  /** Number of preferred codec families the track matches (higher = safer). */
  compatibilityScore: number;
  detected: DetectedCodecs;
}

/**
 * Selects and reorders tracks so browser-compatible renditions come first.
 *
 * Scoring: +2 for each preferred codec family present in the track's CODECS
 * (e.g. an `avc1...,mp4a...` variant scores 2 with the default preferences,
 * an `hvc1...,mp4a...` variant scores 1, an `av01...` video-only variant 0).
 * Ties are broken by lower bandwidth first, then by lower resolution (pixels),
 * preserving the caller's original order as the final tie-breaker.
 *
 * Returns the tracks sorted best-first, each annotated with its score and
 * detected codecs. Pass the original track objects through unchanged.
 */
export function selectFallbackTrack<T extends FallbackTrackInput>(
  tracks: readonly T[],
  options: FallbackTrackSelectionOptions = {}
): ScoredFallbackTrack<T>[] {
  const prefer = (options.preferCodecs || ['avc1', 'mp4a']).map((p) => p.toLowerCase());
  const treatUnknown = options.treatUnknownAsCompatible !== false;

  const scored: (ScoredFallbackTrack<T> & { _idx: number })[] = tracks.map((track, idx) => {
    const detected = detectCodecsFromMime(String(track.codecs || ''));
    const codecStrings = [detected.videoCodec, detected.audioCodec].filter(
      (c): c is string => Boolean(c)
    );
    let compatibilityScore = 0;
    for (const pref of prefer) {
      if (codecStrings.some((c) => c.toLowerCase().startsWith(pref))) compatibilityScore += 1;
    }
    // Unknown codecs: assume compatible (many CDN masters omit CODECS entirely).
    if (treatUnknown && codecStrings.length === 0) {
      compatibilityScore = prefer.length;
    }
    return { track, compatibilityScore, detected, _idx: idx };
  });

  const withIdx = scored as (ScoredFallbackTrack<T> & { _idx: number })[];
  withIdx.sort((a, b) => {
    if (b.compatibilityScore !== a.compatibilityScore) {
      return b.compatibilityScore - a.compatibilityScore;
    }
    const bwA = Number(a.track.bandwidth) || 0;
    const bwB = Number(b.track.bandwidth) || 0;
    if (bwA !== bwB) return bwA - bwB;
    const pixA = parseResolutionPixels(a.track.resolution);
    const pixB = parseResolutionPixels(b.track.resolution);
    if (pixA !== pixB) return pixA - pixB;
    return a._idx - b._idx;
  });

  return withIdx.map(({ track, compatibilityScore, detected }) => ({
    track,
    compatibilityScore,
    detected,
  }));
}

function parseResolutionPixels(resolution: string | undefined): number {
  const m = /^(\d+)x(\d+)$/i.exec(String(resolution || '').trim());
  if (!m) return Number.MAX_SAFE_INTEGER;
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (!Number.isFinite(w) || !Number.isFinite(h)) return Number.MAX_SAFE_INTEGER;
  return w * h;
}