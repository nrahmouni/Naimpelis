import { spawn } from 'node:child_process';
import { formatSecToTimestamp } from '../../shared/cineStudioV3.js';
import type { CineStudioDialoguePeak } from '../../shared/cineStudioTypes.js';
import { ENV } from '../config/env.js';
import { FFMPEG_BIN } from '../routes/proxies/proxyUtils.js';

export interface ParsedSrtCue {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
}

export interface VideoTimingCompensation {
  srtOffsetMs: number;
  srtDriftRatio: number;
  streamStartTimeSec?: number;
}

export interface SrtAutoCalibrationResult {
  srtOffsetMs: number;
  srtDriftRatio: number;
  syncConfidence: number;
  earlyOffsetMs: number;
  lateOffsetMs: number;
  earlyScore: number;
  lateScore: number;
  warning?: string;
}

export interface SilenceValleySnapResult {
  snappedSec: number;
  originalSec: number;
  deltaMs: number;
  valleyEnergy: number;
}

const CREDIT_SUBTITLE_RE = /(?:subt[ií]tulos?\s+(?:por|de)|traduc(?:ido|ci[oó]n)\s+(?:por|de)|synced?\s+by|subtitles?\s+by|opensubtitles\.org|subdivx\.com|argenteam|tusubtitulo|www\.[a-z0-9.-]+\.[a-z]{2,})/i;
const SDH_BRACKET_RE = /\[[^\]]{1,48}\]|\([^)]{1,48}\)|♪[^♪]*♪/g;
const HTML_ASS_TAG_RE = /<[^>]+>|\{\\[^}]*\}/g;

/**
 * Decodes raw SRT bytes safely handling UTF-8 BOM, valid UTF-8, and Windows-1252/ISO-8859-1 fallback.
 */
export function decodeSrtBufferSafe(input: Buffer | string): string {
  if (typeof input === 'string') {
    return input.replace(/^\uFEFF/, '');
  }
  if (input.length >= 3 && input[0] === 0xef && input[1] === 0xbb && input[2] === 0xbf) {
    return input.subarray(3).toString('utf8');
  }
  const utf8Text = input.toString('utf8');
  // Replacement char \uFFFD indicates invalid UTF-8 sequences (often Windows-1252 / Latin-1)
  if (!utf8Text.includes('\uFFFD')) {
    return utf8Text.replace(/^\uFEFF/, '');
  }
  // Decode as latin1 and repair Windows-1252 C1 printable chars (0x80..0x9F)
  const latin1 = input.toString('latin1');
  return latin1
    .replace(/\u0080/g, '€')
    .replace(/\u0085/g, '…')
    .replace(/\u0091/g, '‘')
    .replace(/\u0092/g, '’')
    .replace(/\u0093/g, '“')
    .replace(/\u0094/g, '”')
    .replace(/\u0096/g, '–')
    .replace(/\u0097/g, '—')
    .replace(/^\uFEFF/, '');
}

export function cleanSubtitleCueText(raw: string | undefined | null): string {
  let clean = String(raw ?? '')
    .replace(HTML_ASS_TAG_RE, ' ')
    .replace(SDH_BRACKET_RE, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.trim().replace(/^[—–―-]+\s*/, '').trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!clean || CREDIT_SUBTITLE_RE.test(clean)) {
    return '';
  }
  return clean;
}

function parseSrtTimestampSec(ts: string): number {
  const m = ts.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (!m) return NaN;
  const h = Number(m[1]);
  const min = Number(m[2]);
  const sec = Number(m[3]);
  const ms = Number(m[4].padEnd(3, '0'));
  return h * 3600 + min * 60 + sec + ms / 1000;
}

export function parseSrtCuesRobust(rawInput: Buffer | string): ParsedSrtCue[] {
  const content = decodeSrtBufferSafe(rawInput).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = content.split(/\n{2,}/);
  const cues: ParsedSrtCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd());
    if (lines.length < 2) continue;

    let timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx < 0) continue;

    const timeMatch = lines[timeLineIdx].match(
      /(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})/,
    );
    if (!timeMatch) continue;

    const startSec = parseSrtTimestampSec(timeMatch[1]);
    const endSec = parseSrtTimestampSec(timeMatch[2]);
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) continue;

    const rawText = lines.slice(timeLineIdx + 1).join('\n');
    const text = cleanSubtitleCueText(rawText);
    if (!text) continue;

    const indexCandidate = timeLineIdx > 0 ? Number(lines[timeLineIdx - 1].trim()) : NaN;
    cues.push({
      index: Number.isFinite(indexCandidate) ? indexCandidate : cues.length + 1,
      startSec,
      endSec,
      text,
    });
  }

  return cues;
}

/**
 * Single centralized formula converting SRT subtitle timestamp (in seconds) into real container video seek time.
 * Compensates drift ratio, global offset (ms), and non-zero stream start_time.
 */
export function srtTimeToVideoSec(srtSec: number, timing: VideoTimingCompensation): number {
  const drift = Number.isFinite(timing.srtDriftRatio) && timing.srtDriftRatio >= 0.9 && timing.srtDriftRatio <= 1.1
    ? timing.srtDriftRatio
    : 1.0;
  const offsetSec = (Number.isFinite(timing.srtOffsetMs) ? timing.srtOffsetMs : 0) / 1000;
  const streamStart = Number.isFinite(timing.streamStartTimeSec) && (timing.streamStartTimeSec ?? 0) > 0
    ? (timing.streamStartTimeSec ?? 0)
    : 0;
  return Math.max(0, srtSec * drift + offsetSec + streamStart);
}

function selectDialogueRichWindow(
  cues: ParsedSrtCue[],
  rangeStartSec: number,
  rangeEndSec: number,
  windowDurationSec: number,
): number {
  let bestCenter = (rangeStartSec + rangeEndSec) / 2;
  let bestScore = -1;
  const step = 12;

  for (let start = rangeStartSec; start <= Math.max(rangeStartSec, rangeEndSec - windowDurationSec); start += step) {
    const end = start + windowDurationSec;
    let activeSec = 0;
    let cueCount = 0;
    for (const cue of cues) {
      if (cue.endSec < start || cue.startSec > end) continue;
      const overlap = Math.min(end, cue.endSec) - Math.max(start, cue.startSec);
      if (overlap > 0.15) {
        activeSec += overlap;
        cueCount += 1;
      }
    }
    const coverage = activeSec / windowDurationSec;
    // Ideal speech window has 25%-65% dialogue density and distinct pauses to correlate against
    const densityScore = coverage > 0.12 && coverage < 0.8 ? coverage * cueCount : coverage * 0.3;
    if (densityScore > bestScore) {
      bestScore = densityScore;
      bestCenter = start + windowDurationSec / 2;
    }
  }
  return bestCenter;
}

async function extractMono8kPcmWindow(
  videoUrl: string,
  seekStartSec: number,
  durationSec: number,
  audioStreamIndex?: number,
  headers?: Record<string, string>,
  signal?: AbortSignal,
): Promise<Buffer> {
  if (signal?.aborted) {
    throw new Error('Audio calibration aborted');
  }
  const args: string[] = [
    '-hide_banner',
    '-loglevel', 'error',
  ];

  if (/^https?:\/\//i.test(videoUrl)) {
    args.push('-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '4');
    if (headers && Object.keys(headers).length > 0) {
      const uaEntry = Object.entries(headers).find(([k]) => k.toLowerCase() === 'user-agent');
      if (uaEntry && uaEntry[1]) {
        args.push('-user_agent', uaEntry[1]);
      }
      const remainingHeaders = Object.entries(headers).filter(
        ([k, v]) => k.toLowerCase() !== 'user-agent' && Boolean(v)
      );
      if (remainingHeaders.length > 0) {
        const headerLines = remainingHeaders.map(([k, v]) => `${k}: ${v}`).join('\r\n');
        args.push('-headers', `${headerLines}\r\n`);
      }
    }
  }

  const audioMap = typeof audioStreamIndex === 'number' && audioStreamIndex >= 0
    ? `0:${audioStreamIndex}`
    : '0:a:0?';

  args.push(
    '-ss', Math.max(0, seekStartSec).toFixed(3),
    '-t', durationSec.toFixed(3),
    '-i', videoUrl,
    '-map', audioMap,
    '-vn',
    '-af', 'highpass=f=250,lowpass=f=3200,aresample=8000',
    '-ac', '1',
    '-f', 's16le',
    '-acodec', 'pcm_s16le',
    'pipe:1',
  );

  return new Promise<Buffer>((resolve, reject) => {
    const proc = spawn(FFMPEG_BIN, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let settled = false;

    const cleanup = () => {
      clearTimeout(timeout);
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      reject(new Error('Audio calibration aborted'));
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      reject(new Error('Audio calibration extract timeout'));
    }, 25_000);

    proc.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    proc.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));
    proc.on('error', (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    });
    proc.on('close', (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      const out = Buffer.concat(chunks);
      if (code === 0 && out.length >= 1600) {
        resolve(out);
      } else {
        const errMsg = Buffer.concat(stderrChunks).toString('utf8').slice(0, 240);
        reject(new Error(`FFmpeg calibration failed (${code}): ${errMsg}`));
      }
    });
  });
}

function computeRmsEnvelope50ms(pcmS16Le: Buffer, sampleRate = 8000): number[] {
  const frameSamples = Math.floor(sampleRate * 0.05); // 50ms -> 400 samples
  const totalSamples = Math.floor(pcmS16Le.length / 2);
  const frameCount = Math.floor(totalSamples / frameSamples);
  const envelope = new Array<number>(frameCount);

  for (let f = 0; f < frameCount; f += 1) {
    let sumSq = 0;
    const base = f * frameSamples;
    for (let s = 0; s < frameSamples; s += 1) {
      const sample = pcmS16Le.readInt16LE((base + s) * 2) / 32768;
      sumSq += sample * sample;
    }
    envelope[f] = Math.sqrt(sumSq / frameSamples);
  }

  // Z-score normalize envelope so volume differences between movies do not bias correlation
  if (frameCount === 0) return envelope;
  let mean = 0;
  for (let i = 0; i < frameCount; i += 1) mean += envelope[i];
  mean /= frameCount;
  let variance = 0;
  for (let i = 0; i < frameCount; i += 1) {
    const d = envelope[i] - mean;
    variance += d * d;
  }
  const std = Math.sqrt(variance / frameCount) || 1;
  for (let i = 0; i < frameCount; i += 1) {
    envelope[i] = Math.max(-2, Math.min(3, (envelope[i] - mean) / std));
  }
  return envelope;
}

function buildSrtSpeechMask50ms(
  cues: ParsedSrtCue[],
  windowStartSec: number,
  frameCount: number,
): number[] {
  const mask = new Array<number>(frameCount).fill(0);
  for (let i = 0; i < frameCount; i += 1) {
    const tSec = windowStartSec + i * 0.05 + 0.025;
    for (const cue of cues) {
      if (tSec >= cue.startSec && tSec <= cue.endSec) {
        mask[i] = 1;
        break;
      }
    }
  }
  let mean = 0;
  for (let i = 0; i < frameCount; i += 1) mean += mask[i];
  mean /= Math.max(1, frameCount);
  for (let i = 0; i < frameCount; i += 1) mask[i] -= mean;
  return mask;
}

function crossCorrelateEnvelopeVsSrt(
  audioEnv: number[],
  cues: ParsedSrtCue[],
  audioStartSec: number,
  maxLagSec = 20,
): { bestLagMs: number; confidence: number } {
  const frameCount = audioEnv.length;
  if (frameCount < 40) return { bestLagMs: 0, confidence: 0 };

  const maxLagFrames = Math.round(maxLagSec / 0.05);
  let bestLagFrames = 0;
  let bestCorr = -Infinity;
  let secondBestCorr = -Infinity;

  for (let lag = -maxLagFrames; lag <= maxLagFrames; lag += 1) {
    // lag > 0 means video audio happens LATER than SRT (video = srt + lag)
    const srtWindowStart = audioStartSec - lag * 0.05;
    const srtMask = buildSrtSpeechMask50ms(cues, srtWindowStart, frameCount);

    let dot = 0;
    let normA = 0;
    let normS = 0;
    for (let i = 0; i < frameCount; i += 1) {
      dot += audioEnv[i] * srtMask[i];
      normA += audioEnv[i] * audioEnv[i];
      normS += srtMask[i] * srtMask[i];
    }
    const denom = Math.sqrt(normA * normS) || 1;
    const corr = dot / denom;
    if (corr > bestCorr) {
      secondBestCorr = bestCorr;
      bestCorr = corr;
      bestLagFrames = lag;
    } else if (corr > secondBestCorr) {
      secondBestCorr = corr;
    }
  }

  const sharpness = Math.max(0, bestCorr - Math.max(0, secondBestCorr));
  const confidence = Math.max(0, Math.min(1, bestCorr * 1.4 + sharpness * 1.8));
  return {
    bestLagMs: Math.round(bestLagFrames * 50),
    confidence: Number(confidence.toFixed(3)),
  };
}

/**
 * Lightweight 2-point VAD RMS 1D cross-correlation (<10s, <1MB PCM pipe) to automatically
 * estimate srtOffsetMs and srtDriftRatio without downloading the full movie.
 */
export async function calibrateSrtAgainstVideoAudio(params: {
  videoUrl: string;
  cues: ParsedSrtCue[];
  videoDurationSec: number;
  audioStreamIndex?: number;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}): Promise<SrtAutoCalibrationResult> {
  const { videoUrl, cues, videoDurationSec, audioStreamIndex, headers, signal } = params;
  if (cues.length < 10 || !Number.isFinite(videoDurationSec) || videoDurationSec < 180) {
    return {
      srtOffsetMs: 0,
      srtDriftRatio: 1.0,
      syncConfidence: 0,
      earlyOffsetMs: 0,
      lateOffsetMs: 0,
      earlyScore: 0,
      lateScore: 0,
      warning: 'Película o archivo SRT demasiado corto para calibración automática de 2 puntos.',
    };
  }

  const windowDur = 50;
  const earlyCenter = selectDialogueRichWindow(
    cues,
    Math.max(45, videoDurationSec * 0.05),
    Math.min(videoDurationSec * 0.22, videoDurationSec - 120),
    windowDur,
  );
  const lateCenter = selectDialogueRichWindow(
    cues,
    Math.max(earlyCenter + 120, videoDurationSec * 0.78),
    Math.min(videoDurationSec * 0.94, videoDurationSec - 30),
    windowDur,
  );

  const earlyStart = Math.max(10, earlyCenter - windowDur / 2);
  const lateStart = Math.max(earlyStart + 60, lateCenter - windowDur / 2);

  const [earlyPcm, latePcm] = await Promise.all([
    extractMono8kPcmWindow(videoUrl, earlyStart, windowDur, audioStreamIndex, headers, signal),
    extractMono8kPcmWindow(videoUrl, lateStart, windowDur, audioStreamIndex, headers, signal),
  ]);

  const earlyEnv = computeRmsEnvelope50ms(earlyPcm);
  const lateEnv = computeRmsEnvelope50ms(latePcm);

  const earlyMatch = crossCorrelateEnvelopeVsSrt(earlyEnv, cues, earlyStart, 20);
  const lateMatch = crossCorrelateEnvelopeVsSrt(lateEnv, cues, lateStart, 20);

  const avgConfidence = Number(((earlyMatch.confidence + lateMatch.confidence) / 2).toFixed(3));
  const dt = lateCenter - earlyCenter;
  const rawDrift = dt > 60
    ? 1 + (lateMatch.bestLagMs - earlyMatch.bestLagMs) / (dt * 1000)
    : 1.0;

  let srtDriftRatio = 1.0;
  let srtOffsetMs = 0;
  let warning: string | undefined;

  if (avgConfidence < 0.28 || rawDrift < 0.95 || rawDrift > 1.05) {
    // Low confidence or suspicious outlier drift -> safe fallback to offset-only or 0
    srtDriftRatio = 1.0;
    srtOffsetMs = avgConfidence >= 0.2
      ? Math.round((earlyMatch.bestLagMs + lateMatch.bestLagMs) / 2)
      : 0;
    warning = 'Confianza moderada/baja en la correlación automática; usa "Comprobar sync (2 puntos)" antes de exportar.';
  } else {
    srtDriftRatio = Number(rawDrift.toFixed(6));
    // Snap near-1.0 drift (<0.0002, i.e. <0.2s over 1000s) to clean 1.0
    if (Math.abs(srtDriftRatio - 1.0) < 0.0002) {
      srtDriftRatio = 1.0;
    }
    srtOffsetMs = Math.round(earlyMatch.bestLagMs - earlyCenter * 1000 * (srtDriftRatio - 1));
  }

  return {
    srtOffsetMs,
    srtDriftRatio,
    syncConfidence: avgConfidence,
    earlyOffsetMs: earlyMatch.bestLagMs,
    lateOffsetMs: lateMatch.bestLagMs,
    earlyScore: earlyMatch.confidence,
    lateScore: lateMatch.confidence,
    warning,
  };
}

/**
 * Snaps a target clip boundary timestamp (±300ms search window) to the lowest RMS silence valley
 * so original dialogue clips never get chopped mid-syllable.
 */
export function pickWeightedSilenceValleyFrame(
  rmsValues: number[],
  centerIdx: number,
  proximityPenaltyWeight = 0.65
): { index: number; rms: number } {
  if (rmsValues.length === 0) return { index: 0, rms: 0 };
  const clampedCenter = Math.max(0, Math.min(rmsValues.length - 1, centerIdx));
  const maxDist = Math.max(1, rmsValues.length - 1);
  let bestScore = Infinity;
  let bestIdx = clampedCenter;
  for (let f = 0; f < rmsValues.length; f += 1) {
    const rms = rmsValues[f];
    const normDist = Math.abs(f - clampedCenter) / maxDist;
    // Penalize moving far from the requested cut point so closer low-energy valleys win over distant pauses
    const score = (rms + 0.002) * (1 + proximityPenaltyWeight * normDist);
    if (score < bestScore) {
      bestScore = score;
      bestIdx = f;
    }
  }
  return { index: bestIdx, rms: rmsValues[bestIdx] };
}

export async function snapClipBoundaryToSilenceValley(params: {
  videoUrl: string;
  targetSec: number;
  audioStreamIndex?: number;
  headers?: Record<string, string>;
  searchRadiusSec?: number;
  signal?: AbortSignal;
}): Promise<SilenceValleySnapResult> {
  const radius = Math.min(0.45, Math.max(0.15, params.searchRadiusSec ?? 0.3));
  const originalSec = Math.max(0, params.targetSec);
  const windowStart = Math.max(0, originalSec - radius);
  const windowDur = radius * 2;
  if (params.signal?.aborted) {
    return { snappedSec: originalSec, originalSec, deltaMs: 0, valleyEnergy: 0 };
  }

  try {
    const pcm = await extractMono8kPcmWindow(
      params.videoUrl,
      windowStart,
      windowDur,
      params.audioStreamIndex,
      params.headers,
      params.signal,
    );
    const frameSamples = 160; // 20ms at 8000 Hz
    const totalFrames = Math.floor(pcm.length / 2 / frameSamples);
    if (totalFrames < 4) {
      return { snappedSec: originalSec, originalSec, deltaMs: 0, valleyEnergy: 0 };
    }

    const rmsValues: number[] = new Array(totalFrames);
    for (let f = 0; f < totalFrames; f += 1) {
      let sumSq = 0;
      const base = f * frameSamples;
      for (let s = 0; s < frameSamples; s += 1) {
        const sample = pcm.readInt16LE((base + s) * 2) / 32768;
        sumSq += sample * sample;
      }
      rmsValues[f] = Math.sqrt(sumSq / frameSamples);
    }

    const targetCenterIdx = Math.max(
      0,
      Math.min(totalFrames - 1, Math.round((originalSec - windowStart) / 0.02))
    );
    const chosen = pickWeightedSilenceValleyFrame(rmsValues, targetCenterIdx);
    const snappedSec = Number((windowStart + (chosen.index + 0.5) * 0.02).toFixed(3));
    return {
      snappedSec,
      originalSec,
      deltaMs: Math.round((snappedSec - originalSec) * 1000),
      valleyEnergy: Number(chosen.rms.toFixed(5)),
    };
  } catch {
    return { snappedSec: originalSec, originalSec, deltaMs: 0, valleyEnergy: 0 };
  }
}

/**
 * Identifies the most explosive, emotionally dense dialogue windows across the SRT
 * using a 30s sliding window so external AIs can anchor hooks and Top 3 viralClips[]
 * without scanning thousands of raw lines manually.
 */
const SUBTITLE_CREDIT_NOISE_RE =
  /\b(subtitulaje|subtitulos|subtítulos|traducci[oó]n\s*(?:de|por)|central\s*enter|opensubtitles|subscene|addic7ed|sincronizad[oa]\s*por|correcci[oó]n\s*de|latin\s*american\s*spanish|castilian\s*spanish|sync\s*(?:&|and)\s*corrections|www\.|\.com\b|\.org\b|\.net\b)\b/i;

const DRAMATIC_TENSION_RE =
  /\b(corre|corres|corran|huye|huyan|run|run away|muere|morir|matar|mata|matarte|asesin\w*|kill|die|dead|murder|peligro|trampa|danger|trap|secreto|mentira|mentiste|secret|lie|liar|truth|verdad|nunca|jam[aá]s|never|basta|para|detente|stop|wait|espera|cuidado|watch out|no puedes|you can't|no te atrevas|don't|polic[ií]a|sangre|arma|pistola|cuchillo|dispara|explosi[oó]n|blood|gun|knife|shoot|bomb|grita|ayuda|socorro|help|scream|perd[oó]n|traici[oó]n|traidor|betray|error|culpa|fault|monstruo|demonio|venganza|vengeance|monster|ahora|now|mira|look|quieto|freeze|su[eé]ltame|let go)\b/i;

const FLAT_EXPOSITION_RE =
  /\b(hola|buenos d[ií]as|buenas tardes|buenas noches|c[oó]mo est[aá]s|soy\s+[a-záéíóúñ]+|mucho gusto|encantado|gracias|de nada|reuni[oó]n|informe|oficina|correo|departamento|proyecto|presupuesto|revisar el|meeting|report|office|department|budget|hello|how are you|nice to meet)\b/i;

export function extractSrtDialoguePeaks(
  cues: ParsedSrtCue[],
  opts?: {
    windowSec?: number;
    stepSec?: number;
    maxPeaks?: number;
    durationSec?: number;
  },
): CineStudioDialoguePeak[] {
  if (!Array.isArray(cues) || cues.length < 4) return [];
  const filteredCues = cues.filter((c) => {
    const t = String(c.text || '').trim();
    return t.length >= 2 && !SUBTITLE_CREDIT_NOISE_RE.test(t);
  });
  if (filteredCues.length < 4) return [];

  const windowSec = Math.max(18, Math.min(45, opts?.windowSec ?? 30));
  const stepSec = Math.max(5, Math.min(20, opts?.stepSec ?? 10));
  const maxPeaks = Math.max(3, Math.min(18, opts?.maxPeaks ?? 12));

  const lastCueEnd = filteredCues[filteredCues.length - 1]?.endSec ?? 0;
  const totalDur =
    typeof opts?.durationSec === 'number' && Number.isFinite(opts.durationSec) && opts.durationSec > 60
      ? opts.durationSec
      : lastCueEnd;
  if (totalDur <= 60) return [];

  const minStart = 20;
  const maxEnd = totalDur * 0.94;
  if (maxEnd - minStart <= windowSec) return [];

  interface CandidatePeak {
    startSec: number;
    endSec: number;
    score: number;
    cueCount: number;
    act: 0 | 1 | 2;
    sampleLines: string[];
  }

  const candidates: CandidatePeak[] = [];
  for (let wStart = minStart; wStart <= maxEnd - windowSec; wStart += stepSec) {
    const wEnd = wStart + windowSec;
    const hits: ParsedSrtCue[] = [];
    for (const cue of filteredCues) {
      if (cue.endSec < wStart) continue;
      if (cue.startSec > wEnd) break;
      if (Math.min(wEnd, cue.endSec) - Math.max(wStart, cue.startSec) > 0.15) {
        hits.push(cue);
      }
    }
    if (hits.length < 2) continue;

    let rapidExchanges = 0;
    let emotionalMarks = 0;
    let dramaticHits = 0;
    let punchyLines = 0;
    let flatExpositionHits = 0;
    let totalWords = 0;
    for (let i = 0; i < hits.length; i += 1) {
      const txt = hits[i].text.trim();
      const words = txt.split(/\s+/).filter(Boolean).length;
      totalWords += words;
      const exMatches = txt.match(/[!?¡¿]/g);
      if (exMatches) emotionalMarks += exMatches.length;
      const tensionMatch = txt.match(new RegExp(DRAMATIC_TENSION_RE.source, 'gi'));
      if (tensionMatch) dramaticHits += Math.min(2, tensionMatch.length);
      if (words >= 2 && words <= 9 && /[!?¡¿]/.test(txt)) {
        punchyLines += 1;
      }
      if (!tensionMatch && !exMatches && FLAT_EXPOSITION_RE.test(txt)) {
        flatExpositionHits += 1;
      }
      if (i > 0 && hits[i].startSec - hits[i - 1].endSec <= 1.2) {
        rapidExchanges += 1;
      }
    }

    // Weight dramatic tension, exclamations, and punchy dialogue above raw cue volume.
    const tensionScore = Math.min(24, dramaticHits * 4.2);
    const emotionScore = Math.min(18, emotionalMarks * 2.2 + punchyLines * 2.4);
    const paceScore = Math.min(10, rapidExchanges * 1.3);
    const densityScore = Math.min(8, hits.length * 0.75);
    const wordFactor = totalWords >= 18 && totalWords <= 115 ? 2.5 : 0;
    const expositionPenalty = Math.min(12, flatExpositionHits * 3.0);
    const score = Number(
      Math.max(0.1, tensionScore + emotionScore + paceScore + densityScore + wordFactor - expositionPenalty).toFixed(2)
    );

    const relPos = wStart / totalDur;
    const act: 0 | 1 | 2 = relPos < 0.34 ? 0 : relPos < 0.72 ? 1 : 2;
    const rankedLines = [...hits]
      .filter((h) => h.text.trim().length >= 6)
      .sort((a, b) => {
        const aScore = (/[!?]/.test(a.text) ? 2 : 0) + (DRAMATIC_TENSION_RE.test(a.text) ? 3 : 0);
        const bScore = (/[!?]/.test(b.text) ? 2 : 0) + (DRAMATIC_TENSION_RE.test(b.text) ? 3 : 0);
        return bScore - aScore;
      })
      .slice(0, 3)
      .map((h) => h.text.replace(/\s+/g, ' ').trim().slice(0, 90));

    candidates.push({
      startSec: Number(hits[0].startSec.toFixed(2)),
      endSec: Number(Math.min(wEnd, hits[hits.length - 1].endSec + 0.35).toFixed(2)),
      score,
      cueCount: hits.length,
      act,
      sampleLines: rankedLines,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  const picked: CandidatePeak[] = [];
  const tryPick = (cand: CandidatePeak): boolean => {
    const overlaps = picked.some((p) => Math.abs(p.startSec - cand.startSec) < 55);
    if (overlaps) return false;
    picked.push(cand);
    return true;
  };

  // Guarantee spread across Act I, II, and III before filling remaining highest-scoring slots.
  const perActTarget = maxPeaks >= 6 ? 2 : 1;
  for (const actIdx of [0, 1, 2] as const) {
    let added = 0;
    for (const cand of candidates) {
      if (cand.act !== actIdx) continue;
      if (tryPick(cand)) {
        added += 1;
        if (added >= perActTarget || picked.length >= maxPeaks) break;
      }
    }
  }
  for (const cand of candidates) {
    if (picked.length >= maxPeaks) break;
    tryPick(cand);
  }

  picked.sort((a, b) => a.startSec - b.startSec);
  return picked.map((p, idx) => ({
    peakIndex: idx + 1,
    start: formatSecToTimestamp(p.startSec),
    end: formatSecToTimestamp(p.endSec),
    startSec: p.startSec,
    endSec: p.endSec,
    score: p.score,
    cueCount: p.cueCount,
    sampleLines: p.sampleLines,
  }));
}

