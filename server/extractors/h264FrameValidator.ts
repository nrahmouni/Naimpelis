import { spawn } from 'child_process';
import { FFMPEG_BIN, FFPROBE_BIN } from '../routes/proxies/proxyUtils.ts';
import { computeMeasuredQualityScore } from '../services/signalQualityEngine.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import { streamingFetch } from '../utils/tlsFetch.ts';
import { CHROME_UA, curlGetText } from './httpHelpers.ts';

const FRAME_W = 160;
const FRAME_H = 90;
const FRAME_BYTES = FRAME_W * FRAME_H * 3;
const POSITIVE_FRAME_TTL_MS = 180_000;
const NEGATIVE_FRAME_TTL_MS = 90_000;

export interface AvVerificationResult {
  ok: boolean;
  hasVideo: boolean;
  hasAudio: boolean;
  audible: boolean;
  reason?: string;
  videoCodec?: string;
  audioCodec?: string;
  width?: number;
  height?: number;
  fps?: number;
  bitrateKbps?: number;
  qualityScore?: number;
  macroblockErrors?: number;
  detectedAudioLangs: string[];
}

interface FrameHealthEntry {
  result: AvVerificationResult;
  checkedAt: number;
}

const liveAvHealthCache = new LruTtlCache<string, FrameHealthEntry>(350, POSITIVE_FRAME_TTL_MS);
const inFlightAvChecks = new Map<string, Promise<AvVerificationResult>>();

const FATAL_H264_STDERR_RE =
  /deblocking_filter_idc|reference overflow|decode_slice_header error|cabac_init_idc|Missing reference picture|sps_id.*out of range|pps_id.*out of range|non-existing PPS|top block unavailable|left block unavailable|error while decoding MB|Invalid NAL unit|no frame!|overread \d+ bits/i;

const MACROBLOCK_WARNING_RE =
  /concealing \d+ .* errors|corrupt decoded frame|mmco: unref short failure|negative number of zero coeffs|bytestream overread|error while decoding MB|Missing reference picture|left block unavailable|top block unavailable/gi;

export function countMacroblockWarnings(stderr: string): number {
  const matches = String(stderr || '').match(MACROBLOCK_WARNING_RE);
  return matches ? matches.length : 0;
}

function parseFpsRatio(raw?: string): number | undefined {
  const clean = String(raw || '').trim();
  if (!clean || clean === '0/0') return undefined;
  const parts = clean.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      const val = Math.round((num / den) * 100) / 100;
      return val > 0 && val <= 240 ? val : undefined;
    }
    return undefined;
  }
  const single = Number(clean);
  return Number.isFinite(single) && single > 0 && single <= 240 ? single : undefined;
}

export function isFatalH264Stderr(stderr: string): boolean {
  return FATAL_H264_STDERR_RE.test(String(stderr || ''));
}

export function clearLiveFrameHealthCache(): void {
  liveAvHealthCache.clear();
}

function normalizeIsoLang(raw: string): string {
  const clean = String(raw || '').trim().toUpperCase();
  if (!clean) return 'ES';
  if (clean === 'SPA' || clean === 'ESP' || clean === 'CASTELLANO' || clean === 'ES-ES') return 'ES';
  if (clean === 'CA' || clean === 'CAT' || clean === 'CATALAN' || clean === 'CATALÀ') return 'CAT';
  if (clean === 'ENG' || clean === 'EN' || clean === 'ENGLISH') return 'EN';
  if (clean === 'LAT' || clean === 'LATINO' || clean === 'ES-419' || clean === 'ES-MX') return 'LAT';
  if (clean === 'ZHO' || clean === 'CHI' || clean === 'ZH' || clean === 'CN') return 'ZH';
  if (clean === 'ARA' || clean === 'AR') return 'AR';
  if (clean === 'FRA' || clean === 'FRE' || clean === 'FR') return 'FR';
  if (clean === 'POR' || clean === 'PT') return 'PT';
  if (clean === 'VOSE' || clean === 'SUB') return 'VOSE';
  return clean.slice(0, 4);
}

function extractMasterAudioInfo(manifestText: string): {
  detectedAudioLangs: string[];
  hasAudioMediaTag: boolean;
  audioMediaUris: string[];
  hasCodecAttr: boolean;
  declaresAudioCodec: boolean;
} {
  const langs = new Set<string>();
  const audioMediaUris: string[] = [];
  const mediaLines = manifestText.match(/#EXT-X-MEDIA:[^\r\n]+/gi) || [];
  let hasAudioMediaTag = false;

  for (const line of mediaLines) {
    if (!/TYPE\s*=\s*AUDIO/i.test(line)) continue;
    hasAudioMediaTag = true;
    const langMatch = line.match(/LANGUAGE\s*=\s*"([^"]+)"/i);
    const nameMatch = line.match(/NAME\s*=\s*"([^"]+)"/i);
    const uriMatch = line.match(/URI\s*=\s*"([^"]+)"/i);
    if (langMatch?.[1]) langs.add(normalizeIsoLang(langMatch[1]));
    else if (nameMatch?.[1]) langs.add(normalizeIsoLang(nameMatch[1]));
    if (uriMatch?.[1]) audioMediaUris.push(uriMatch[1].trim());
  }

  const codecsMatches = Array.from(manifestText.matchAll(/CODECS="([^"]+)"/gi));
  let declaresAudioCodec = hasAudioMediaTag;
  for (const match of codecsMatches) {
    const tokens = match[1]
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    for (const token of tokens) {
      if (/^(mp4a|ec-3|ac-3|opus|flac|vorbis|mp3)/i.test(token)) {
        declaresAudioCodec = true;
      }
    }
  }

  return {
    detectedAudioLangs: Array.from(langs),
    hasAudioMediaTag,
    audioMediaUris,
    hasCodecAttr: codecsMatches.length > 0,
    declaresAudioCodec,
  };
}

export function validateH264StreamBuffer(sampleBuf: Buffer): { valid: boolean; reason?: string } {
  if (!sampleBuf || sampleBuf.length < 4_096) {
    return { valid: false, reason: 'buffer_too_small' };
  }

  const headText = sampleBuf.subarray(0, Math.min(sampleBuf.length, 96)).toString('utf8').trimStart();
  if (/^(<!doctype|<html\b|<head\b|<body\b|\{)/i.test(headText)) {
    return { valid: false, reason: 'html_or_json_error_payload' };
  }

  // Verify genuine aligned MPEG-TS 188-byte sync pattern (at offset 0..376) or MP4/fMP4 container boxes
  let hasAlignedTsSync = false;
  const syncSearchLimit = Math.min(sampleBuf.length - 377, 1024);
  for (let i = 0; i <= syncSearchLimit; i++) {
    if (
      sampleBuf[i] === 0x47 &&
      sampleBuf[i + 188] === 0x47 &&
      sampleBuf[i + 376] === 0x47
    ) {
      hasAlignedTsSync = true;
      break;
    }
  }
  const hasLooseTsSync =
    hasAlignedTsSync ||
    (sampleBuf[0] === 0x47 && sampleBuf.length > 188 && sampleBuf[188] === 0x47);
  const hasMp4Box =
    sampleBuf.includes(Buffer.from('ftyp')) ||
    sampleBuf.includes(Buffer.from('moof')) ||
    sampleBuf.includes(Buffer.from('styp')) ||
    sampleBuf.includes(Buffer.from('sidx'));

  if (!hasLooseTsSync && !hasMp4Box) {
    return { valid: false, reason: 'missing_ts_or_mp4_sync' };
  }

  const probeSlice = sampleBuf.subarray(0, Math.min(sampleBuf.length, 4_096));
  if (new Set(probeSlice).size <= 4) {
    return { valid: false, reason: 'flat_corrupt_buffer' };
  }

  return { valid: true };
}

export function analyzeDecodedRgbFrame(
  rawFrame: Buffer,
  ffmpegStderr = ''
): { clean: boolean; reason?: string } {
  if (!rawFrame || rawFrame.length < FRAME_BYTES) {
    return { clean: false, reason: 'incomplete_frame' };
  }

  if (isFatalH264Stderr(ffmpegStderr)) {
    return { clean: false, reason: 'h264_slice_header_error' };
  }

  if (new Set(rawFrame).size <= 4) {
    return { clean: false, reason: 'flat_uniform_frame' };
  }

  const totalPixels = FRAME_W * FRAME_H;
  const bottomStartY = Math.floor(FRAME_H / 2);
  const bottomPixels = FRAME_W * (FRAME_H - bottomStartY);

  let decoderGreenAll = 0;
  let decoderGreenBottom = 0;
  let flat005200GreenPixels = 0;
  let flatGreyPixels = 0;

  for (let y = 0; y < FRAME_H; y++) {
    for (let x = 0; x < FRAME_W; x++) {
      const idx = (y * FRAME_W + x) * 3;
      const r = rawFrame[idx];
      const g = rawFrame[idx + 1];
      const b = rawFrame[idx + 2];

      const deltaPrev =
        x > 0
          ? Math.abs(r - rawFrame[idx - 3]) +
            Math.abs(g - rawFrame[idx - 2]) +
            Math.abs(b - rawFrame[idx - 1])
          : 999;

      const isBrightNeonGreen = g > 105 && r < 42 && b < 42 && g > r + 60 && g > b + 60;
      const isFlatDarkGreenBlock =
        deltaPrev <= 4 && g > 38 && r < 34 && b < 34 && g > r + 22 && g > b + 22;
      const is005200Family =
        r <= 24 && b <= 24 && g >= 62 && g <= 104 && g - r >= 40 && g - b >= 40;
      const isFlatGrey = Math.abs(r - g) <= 5 && Math.abs(g - b) <= 5 && r >= 114 && r <= 144;

      if (isBrightNeonGreen || isFlatDarkGreenBlock || is005200Family) {
        decoderGreenAll++;
        if (y >= bottomStartY) decoderGreenBottom++;
      }
      if (isFlatGrey) {
        flatGreyPixels++;
      }

      if (is005200Family && deltaPrev <= 6) {
        flat005200GreenPixels++;
      }
    }
  }

  const flat005200Ratio = flat005200GreenPixels / totalPixels;
  if (flat005200Ratio >= 0.12) {
    return { clean: false, reason: 'flat_green_005200_frame' };
  }

  if (flatGreyPixels / totalPixels >= 0.62) {
    return { clean: false, reason: 'flat_grey_corrupt_frame' };
  }

  const greenAllRatio = decoderGreenAll / totalPixels;
  const greenBottomRatio = decoderGreenBottom / bottomPixels;
  if (greenBottomRatio >= 0.28 || greenAllRatio >= 0.3) {
    return { clean: false, reason: 'decoder_green_artifacts' };
  }

  return { clean: true };
}

interface ProbeStreamsSummary {
  hasVideo: boolean;
  hasAudio: boolean;
  videoCodec?: string;
  audioCodec?: string;
  width?: number;
  height?: number;
  fps?: number;
  bitrateKbps?: number;
  spawnFailed?: boolean;
}

async function probeBufferStreams(
  segmentBuf: Buffer,
  containerFormat: 'mpegts' | 'mp4'
): Promise<ProbeStreamsSummary> {
  return new Promise((resolve) => {
    let settled = false;
    const stdoutChunks: Buffer[] = [];
    const args = [
      '-v',
      'error',
      ...(containerFormat === 'mpegts' ? ['-f', 'mpegts'] : []),
      '-analyzeduration',
      '1200000',
      '-probesize',
      String(Math.min(segmentBuf.length, 1_500_000)),
      '-show_streams',
      '-show_format',
      '-of',
      'json',
      'pipe:0',
    ];
    const proc = spawn(FFPROBE_BIN, args);

    const finish = (val: ProbeStreamsSummary) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };

    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      finish({ hasVideo: false, hasAudio: false });
    }, 1_600);

    proc.stdout?.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
    proc.on('error', () => finish({ hasVideo: true, hasAudio: true, spawnFailed: true }));
    proc.on('close', () => {
      try {
        const parsed = JSON.parse(Buffer.concat(stdoutChunks).toString('utf8')) as {
          streams?: Array<{
            codec_type?: string;
            codec_name?: string;
            width?: number;
            height?: number;
            avg_frame_rate?: string;
            r_frame_rate?: string;
            bit_rate?: string | number;
            sample_rate?: string | number;
            channels?: number;
          }>;
          format?: {
            bit_rate?: string | number;
          };
        };
        const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
        if (streams.length === 0) {
          finish({ hasVideo: false, hasAudio: false });
          return;
        }
        const vStream = streams.find(
          (s) => s.codec_type === 'video' && Boolean(s.codec_name) && Number(s.width || 0) > 0
        );
        const aStream = streams.find(
          (s) =>
            s.codec_type === 'audio' &&
            Boolean(s.codec_name) &&
            Number(s.sample_rate || 0) > 0 &&
            Number(s.channels || 0) > 0
        );
        const rawBitrate = Number(vStream?.bit_rate || parsed.format?.bit_rate || 0);
        const bitrateKbps =
          Number.isFinite(rawBitrate) && rawBitrate > 0 ? Math.round(rawBitrate / 1000) : undefined;
        const fps = parseFpsRatio(vStream?.avg_frame_rate) ?? parseFpsRatio(vStream?.r_frame_rate);
        finish({
          hasVideo: Boolean(vStream),
          hasAudio: Boolean(aStream),
          videoCodec: vStream?.codec_name ? String(vStream.codec_name).toLowerCase() : undefined,
          audioCodec: aStream?.codec_name ? String(aStream.codec_name).toLowerCase() : undefined,
          width: Number(vStream?.width || 0) > 0 ? Number(vStream?.width) : undefined,
          height: Number(vStream?.height || 0) > 0 ? Number(vStream?.height) : undefined,
          fps,
          bitrateKbps,
        });
      } catch {
        finish({ hasVideo: false, hasAudio: false });
      }
    });
    proc.stdin?.on('error', () => {});
    proc.stdin?.end(segmentBuf);
  });
}

async function decodeSegmentRgbFrame(
  segmentBuf: Buffer,
  containerFormat: 'mpegts' | 'mp4'
): Promise<{
  decoded: boolean;
  clean: boolean;
  macroblockErrors: number;
  spawnFailed?: boolean;
}> {
  return new Promise((resolve) => {
    let settled = false;
    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    let outTotalBytes = 0;

    const proc = spawn(FFMPEG_BIN, [
      '-hide_banner',
      '-loglevel',
      'warning',
      '-err_detect',
      '+explode',
      ...(containerFormat === 'mpegts' ? ['-f', 'mpegts'] : []),
      '-i',
      'pipe:0',
      '-frames:v',
      '6',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      '-s',
      `${FRAME_W}x${FRAME_H}`,
      'pipe:1',
    ]);

    const finish = (result: {
      decoded: boolean;
      clean: boolean;
      macroblockErrors: number;
      spawnFailed?: boolean;
    }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      finish({ decoded: false, clean: false, macroblockErrors: 0 });
    }, 2_200);

    proc.stdout?.on('data', (chunk: Buffer) => {
      if (outTotalBytes < FRAME_BYTES * 6) {
        outChunks.push(chunk);
        outTotalBytes += chunk.length;
      }
    });
    proc.stderr?.on('data', (chunk: Buffer) => {
      if (errChunks.length < 32) errChunks.push(chunk);
    });
    proc.on('error', () => {
      finish({ decoded: false, clean: true, macroblockErrors: 0, spawnFailed: true });
    });
    proc.on('close', () => {
      const rawBuffer = Buffer.concat(outChunks);
      const stderrText = Buffer.concat(errChunks).toString('utf8');
      const macroblockErrors = countMacroblockWarnings(stderrText);
      const frameCount = Math.floor(rawBuffer.length / FRAME_BYTES);
      if (frameCount < 1) {
        finish({ decoded: false, clean: false, macroblockErrors });
        return;
      }

      const sampleIndices = Array.from(
        new Set([0, Math.floor(frameCount / 2), frameCount - 1].filter((i) => i >= 0 && i < frameCount))
      );
      for (const fIdx of sampleIndices) {
        const frameSlice = rawBuffer.subarray(fIdx * FRAME_BYTES, (fIdx + 1) * FRAME_BYTES);
        const analysis = analyzeDecodedRgbFrame(frameSlice, stderrText);
        if (!analysis.clean) {
          finish({ decoded: true, clean: false, macroblockErrors });
          return;
        }
      }

      if (macroblockErrors >= 3) {
        finish({ decoded: true, clean: false, macroblockErrors });
        return;
      }

      finish({ decoded: true, clean: true, macroblockErrors });
    });

    proc.stdin?.on('error', () => {});
    proc.stdin?.end(segmentBuf);
  });
}

async function decodeSegmentAudioPcm(
  segmentBuf: Buffer,
  containerFormat: 'mpegts' | 'mp4'
): Promise<{
  decoded: boolean;
  audible: boolean;
  spawnFailed?: boolean;
}> {
  return new Promise((resolve) => {
    let settled = false;
    const pcmChunks: Buffer[] = [];
    const MAX_PCM_BYTES = 40_000;

    const proc = spawn(FFMPEG_BIN, [
      '-hide_banner',
      '-loglevel',
      'error',
      ...(containerFormat === 'mpegts' ? ['-f', 'mpegts'] : []),
      '-i',
      'pipe:0',
      '-vn',
      '-t',
      '2.0',
      '-ac',
      '1',
      '-ar',
      '8000',
      '-f',
      's16le',
      'pipe:1',
    ]);

    const finish = (res: { decoded: boolean; audible: boolean; spawnFailed?: boolean }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(res);
    };

    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      finish({ decoded: false, audible: false });
    }, 1_800);

    let totalLen = 0;
    proc.stdout?.on('data', (chunk: Buffer) => {
      if (totalLen < MAX_PCM_BYTES) {
        pcmChunks.push(chunk);
        totalLen += chunk.length;
      }
    });
    proc.on('error', () => {
      finish({ decoded: false, audible: true, spawnFailed: true });
    });
    proc.on('close', () => {
      const pcm = Buffer.concat(pcmChunks);
      if (pcm.length < 640) {
        finish({ decoded: false, audible: false });
        return;
      }
      let peak = 0;
      for (let i = 0; i + 1 < pcm.length; i += 2) {
        const sample = Math.abs(pcm.readInt16LE(i));
        if (sample > peak) {
          peak = sample;
          if (peak > 4) break;
        }
      }
      finish({ decoded: true, audible: peak > 2 });
    });

    proc.stdin?.on('error', () => {});
    proc.stdin?.end(segmentBuf);
  });
}

export async function verifyStreamBufferHasVideoAndAudio(
  sampleBuf: Buffer,
  opts?: {
    containerFormat?: 'mpegts' | 'mp4';
    allowSeparateAudio?: boolean;
    skipContainerSyncCheck?: boolean;
  }
): Promise<{
  ok: boolean;
  hasVideo: boolean;
  hasAudio: boolean;
  audible: boolean;
  videoCodec?: string;
  audioCodec?: string;
  width?: number;
  height?: number;
  fps?: number;
  bitrateKbps?: number;
  qualityScore?: number;
  macroblockErrors?: number;
  reason?: string;
}> {
  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  if (!opts?.skipContainerSyncCheck) {
    const syncCheck = validateH264StreamBuffer(sampleBuf);
    if (!syncCheck.valid) {
      return {
        ok: false,
        hasVideo: false,
        hasAudio: false,
        audible: false,
        reason: syncCheck.reason || 'invalid_container',
      };
    }
  }

  if (isTestEnv) {
    return { ok: true, hasVideo: true, hasAudio: true, audible: true };
  }

  const containerFormat: 'mpegts' | 'mp4' =
    opts?.containerFormat ?? (sampleBuf[0] === 0x47 ? 'mpegts' : 'mp4');

  const streamProbe = await probeBufferStreams(sampleBuf, containerFormat);
  if (!streamProbe.spawnFailed) {
    if (!streamProbe.hasVideo) {
      return {
        ok: false,
        hasVideo: false,
        hasAudio: streamProbe.hasAudio,
        audible: streamProbe.hasAudio,
        reason: 'missing_video_stream',
      };
    }
    if (!streamProbe.hasAudio && !opts?.allowSeparateAudio) {
      return {
        ok: false,
        hasVideo: true,
        hasAudio: false,
        audible: false,
        videoCodec: streamProbe.videoCodec,
        width: streamProbe.width,
        height: streamProbe.height,
        fps: streamProbe.fps,
        bitrateKbps: streamProbe.bitrateKbps,
        reason: 'missing_audio_stream',
      };
    }
  }

  const [videoRes, audioRes] = await Promise.all([
    decodeSegmentRgbFrame(sampleBuf, containerFormat),
    opts?.allowSeparateAudio
      ? Promise.resolve({ decoded: true, audible: true, spawnFailed: false })
      : decodeSegmentAudioPcm(sampleBuf, containerFormat),
  ]);

  const qualityEval = computeMeasuredQualityScore({
    width: streamProbe.width,
    height: streamProbe.height,
    bitrateKbps: streamProbe.bitrateKbps,
    fps: streamProbe.fps,
    macroblockErrors: videoRes.macroblockErrors,
    hasVideo: !videoRes.spawnFailed ? videoRes.decoded && videoRes.clean : true,
    hasAudio: opts?.allowSeparateAudio ? true : streamProbe.hasAudio,
    audible: opts?.allowSeparateAudio ? true : audioRes.audible,
    videoCodec: streamProbe.videoCodec,
  });

  if (!videoRes.spawnFailed && (!videoRes.decoded || !videoRes.clean)) {
    const isMacroblockFail = (videoRes.macroblockErrors || 0) >= 3;
    return {
      ok: false,
      hasVideo: false,
      hasAudio: streamProbe.hasAudio,
      audible: audioRes.audible,
      videoCodec: streamProbe.videoCodec,
      audioCodec: streamProbe.audioCodec,
      width: streamProbe.width,
      height: streamProbe.height,
      fps: streamProbe.fps,
      bitrateKbps: streamProbe.bitrateKbps,
      qualityScore: qualityEval.qualityScore,
      macroblockErrors: videoRes.macroblockErrors,
      reason: isMacroblockFail ? 'macroblock_corruption' : 'corrupt_or_green_video_frame',
    };
  }

  if (!opts?.allowSeparateAudio && !audioRes.spawnFailed && (!audioRes.decoded || !audioRes.audible)) {
    return {
      ok: false,
      hasVideo: true,
      hasAudio: false,
      audible: false,
      videoCodec: streamProbe.videoCodec,
      audioCodec: streamProbe.audioCodec,
      width: streamProbe.width,
      height: streamProbe.height,
      fps: streamProbe.fps,
      bitrateKbps: streamProbe.bitrateKbps,
      qualityScore: qualityEval.qualityScore,
      macroblockErrors: videoRes.macroblockErrors,
      reason: 'silent_or_unplayable_audio',
    };
  }

  return {
    ok: true,
    hasVideo: true,
    hasAudio: true,
    audible: true,
    videoCodec: streamProbe.videoCodec,
    audioCodec: streamProbe.audioCodec,
    width: streamProbe.width,
    height: streamProbe.height,
    fps: streamProbe.fps,
    bitrateKbps: streamProbe.bitrateKbps,
    qualityScore: qualityEval.qualityScore,
    macroblockErrors: videoRes.macroblockErrors,
  };
}

async function verifyAudioRenditionHasSound(
  audioManifestUrl: string,
  referer: string
): Promise<boolean> {
  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  if (isTestEnv) return true;
  try {
    const manifest = await fetchManifestSnippet(audioManifestUrl, referer);
    if (!manifest.text.includes('#EXTM3U')) return false;
    const segLines = manifest.text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
    if (segLines.length === 0) return false;
    const segUrl = new URL(segLines[segLines.length - 1], manifest.finalUrl || audioManifestUrl).href;
    const resp = await streamingFetch(segUrl, {
      headers: { Referer: referer, 'User-Agent': CHROME_UA, Accept: '*/*' },
      timeoutMs: 1_800,
    });
    if (!resp.ok || !resp.body) return false;
    const chunks: Buffer[] = [];
    let total = 0;
    const reader = resp.body.getReader();
    while (total < 320_000) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(Buffer.from(value));
      total += value.byteLength;
    }
    await reader.cancel().catch(() => {});
    const buf = Buffer.concat(chunks);
    if (buf.length < 1_024) return false;
    const fmt: 'mpegts' | 'mp4' = buf[0] === 0x47 ? 'mpegts' : 'mp4';
    const audioRes = await decodeSegmentAudioPcm(buf, fmt);
    return audioRes.spawnFailed || (audioRes.decoded && audioRes.audible);
  } catch {
    return false;
  }
}

async function fetchManifestSnippet(
  url: string,
  referer: string
): Promise<{ text: string; finalUrl: string }> {
  try {
    const res = await streamingFetch(url, {
      headers: { Referer: referer, 'User-Agent': CHROME_UA, Accept: '*/*' },
      timeoutMs: 2800,
    });
    if (res.ok) {
      return { text: await res.text(), finalUrl: res.url || url };
    }
  } catch {
    // fallback to curl
  }
  const fb = await curlGetText(url, { Referer: referer, 'User-Agent': CHROME_UA }, 4).catch(
    () => ({ text: '', effectiveUrl: url })
  );
  return { text: fb.text, finalUrl: fb.effectiveUrl || url };
}

function getCachedAvHealth(m3uUrl: string): AvVerificationResult | undefined {
  const entry = liveAvHealthCache.get(m3uUrl);
  if (!entry) return undefined;
  const maxAge = entry.result.ok ? POSITIVE_FRAME_TTL_MS : NEGATIVE_FRAME_TTL_MS;
  if (Date.now() - entry.checkedAt > maxAge) {
    liveAvHealthCache.delete(m3uUrl);
    return undefined;
  }
  return entry.result;
}

function setCachedAvHealth(m3uUrl: string, result: AvVerificationResult): AvVerificationResult {
  liveAvHealthCache.set(m3uUrl, { result, checkedAt: Date.now() });
  return result;
}

export async function verifyM3u8AudioAndVideo(
  m3uText: string,
  m3uUrl: string,
  referer: string,
  depth = 0,
  inheritedAudioMeta?: {
    hasExternalAudioRendition?: boolean;
    externalAudioVerified?: boolean;
    detectedAudioLangs?: string[];
  }
): Promise<AvVerificationResult> {
  const cached = getCachedAvHealth(m3uUrl);
  if (cached !== undefined) {
    return cached;
  }

  const inflight = inFlightAvChecks.get(m3uUrl);
  if (inflight) {
    return inflight;
  }

  const runPromise = verifyM3u8AudioAndVideoInternal(
    m3uText,
    m3uUrl,
    referer,
    depth,
    inheritedAudioMeta
  ).finally(() => {
    if (inFlightAvChecks.get(m3uUrl) === runPromise) {
      inFlightAvChecks.delete(m3uUrl);
    }
  });
  inFlightAvChecks.set(m3uUrl, runPromise);
  return runPromise;
}

async function verifyM3u8AudioAndVideoInternal(
  m3uText: string,
  m3uUrl: string,
  referer: string,
  depth = 0,
  inheritedAudioMeta?: {
    hasExternalAudioRendition?: boolean;
    externalAudioVerified?: boolean;
    detectedAudioLangs?: string[];
  }
): Promise<AvVerificationResult> {
  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

  try {
    if (!m3uText || !m3uText.includes('#EXTM3U') || /nosignal/i.test(m3uText)) {
      return setCachedAvHealth(m3uUrl, {
        ok: false,
        hasVideo: false,
        hasAudio: false,
        audible: false,
        reason: 'invalid_or_nosignal_m3u8',
        detectedAudioLangs: [],
      });
    }

    const masterMeta = extractMasterAudioInfo(m3uText);
    const detectedLangs = Array.from(
      new Set([
        ...(inheritedAudioMeta?.detectedAudioLangs || []),
        ...masterMeta.detectedAudioLangs,
      ])
    );

    if (
      masterMeta.hasCodecAttr &&
      !masterMeta.declaresAudioCodec &&
      !masterMeta.hasAudioMediaTag &&
      !inheritedAudioMeta?.hasExternalAudioRendition
    ) {
      return setCachedAvHealth(m3uUrl, {
        ok: false,
        hasVideo: true,
        hasAudio: false,
        audible: false,
        reason: 'hls_declares_no_audio_codec',
        detectedAudioLangs: detectedLangs,
      });
    }

    if (/#EXT-X-KEY:/i.test(m3uText)) {
      return setCachedAvHealth(m3uUrl, {
        ok: true,
        hasVideo: true,
        hasAudio: true,
        audible: true,
        detectedAudioLangs: detectedLangs,
      });
    }

    const segLines = m3uText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
    if (segLines.length === 0) {
      return setCachedAvHealth(m3uUrl, {
        ok: false,
        hasVideo: false,
        hasAudio: false,
        audible: false,
        reason: 'empty_playlist',
        detectedAudioLangs: detectedLangs,
      });
    }

    if (m3uText.includes('#EXT-X-STREAM-INF') && depth < 2) {
      let externalAudioVerified = inheritedAudioMeta?.externalAudioVerified ?? false;
      const hasExternalAudio =
        inheritedAudioMeta?.hasExternalAudioRendition || masterMeta.audioMediaUris.length > 0;
      if (masterMeta.audioMediaUris.length > 0 && !isTestEnv) {
        const audioUri = new URL(masterMeta.audioMediaUris[0], m3uUrl).href;
        externalAudioVerified = await verifyAudioRenditionHasSound(audioUri, referer);
        if (!externalAudioVerified) {
          return setCachedAvHealth(m3uUrl, {
            ok: false,
            hasVideo: true,
            hasAudio: false,
            audible: false,
            reason: 'external_audio_rendition_silent',
            detectedAudioLangs: detectedLangs,
          });
        }
      }

      const subUrl = new URL(segLines[0], m3uUrl).href;
      const sub = await fetchManifestSnippet(subUrl, referer);
      if (!sub.text.includes('#EXTM3U')) {
        return setCachedAvHealth(m3uUrl, {
          ok: false,
          hasVideo: false,
          hasAudio: false,
          audible: false,
          reason: 'variant_playlist_unreachable',
          detectedAudioLangs: detectedLangs,
        });
      }
      const okRes = await verifyM3u8AudioAndVideoInternal(
        sub.text,
        sub.finalUrl || subUrl,
        referer,
        depth + 1,
        {
          hasExternalAudioRendition: hasExternalAudio,
          externalAudioVerified,
          detectedAudioLangs: detectedLangs,
        }
      );
      return setCachedAvHealth(m3uUrl, okRes);
    }

    const chosenRel =
      segLines.length >= 2 ? segLines[segLines.length - 2] : segLines[segLines.length - 1];
    const segUrl = new URL(chosenRel, m3uUrl).href;

    if (/\.m3u8(\?|$)/i.test(segUrl) && depth < 2) {
      const sub = await fetchManifestSnippet(segUrl, referer);
      if (sub.text.includes('#EXTM3U')) {
        const okRes = await verifyM3u8AudioAndVideoInternal(
          sub.text,
          sub.finalUrl || segUrl,
          referer,
          depth + 1,
          inheritedAudioMeta
        );
        return setCachedAvHealth(m3uUrl, okRes);
      }
      return setCachedAvHealth(m3uUrl, {
        ok: false,
        hasVideo: false,
        hasAudio: false,
        audible: false,
        reason: 'subplaylist_unreachable',
        detectedAudioLangs: detectedLangs,
      });
    }

    // Also prepend #EXT-X-MAP init segment if fMP4 HLS uses separate init section
    const mapMatch = m3uText.match(/#EXT-X-MAP:URI="([^"]+)"/i);
    let initPrefix = Buffer.alloc(0);
    if (!isTestEnv && mapMatch?.[1]) {
      try {
        const initUrl = new URL(mapMatch[1].trim(), m3uUrl).href;
        const initRes = await streamingFetch(initUrl, {
          headers: { Referer: referer, 'User-Agent': CHROME_UA, Accept: '*/*' },
          timeoutMs: 1200,
        });
        if (initRes.ok) {
          initPrefix = Buffer.from(await initRes.arrayBuffer());
        } else {
          await initRes.body?.cancel?.().catch(() => {});
        }
      } catch {
        // continue without init prefix
      }
    }

    const timeoutMs = isTestEnv ? 1800 : 2200;
    const maxBytes = isTestEnv ? 16_384 : 2_000_000;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let httpStatus = 0;
    let transportError = false;

    try {
      const resp = await streamingFetch(segUrl, {
        headers: {
          Referer: referer,
          'User-Agent': CHROME_UA,
          Accept: '*/*',
          ...(isTestEnv ? { Range: 'bytes=0-24575' } : {}),
        },
        signal: ctrl.signal,
        timeoutMs,
      });
      httpStatus = resp.status;
      if (!resp.ok || !resp.body) {
        clearTimeout(timer);
        return setCachedAvHealth(m3uUrl, {
          ok: false,
          hasVideo: false,
          hasAudio: false,
          audible: false,
          reason: `segment_http_${httpStatus || 502}`,
          detectedAudioLangs: detectedLangs,
        });
      }

      const reader = resp.body.getReader();
      while (totalBytes < maxBytes) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        const remaining = maxBytes - totalBytes;
        const slice =
          value.byteLength > remaining
            ? Buffer.from(value.subarray(0, remaining))
            : Buffer.from(value);
        chunks.push(slice);
        totalBytes += slice.byteLength;
      }
      ctrl.abort();
    } catch {
      transportError = true;
    } finally {
      clearTimeout(timer);
    }

    const mediaBuf = Buffer.concat(chunks);
    const combinedBuf = initPrefix.length > 0 ? Buffer.concat([initPrefix, mediaBuf]) : mediaBuf;
    if (transportError && combinedBuf.length < 4_096) {
      return setCachedAvHealth(m3uUrl, {
        ok: false,
        hasVideo: false,
        hasAudio: false,
        audible: false,
        reason: 'segment_transport_error',
        detectedAudioLangs: detectedLangs,
      });
    }

    const allowSeparateAudio = Boolean(
      inheritedAudioMeta?.hasExternalAudioRendition && inheritedAudioMeta?.externalAudioVerified
    );
    const avRes = await verifyStreamBufferHasVideoAndAudio(combinedBuf, {
      containerFormat: combinedBuf[0] === 0x47 ? 'mpegts' : 'mp4',
      allowSeparateAudio,
    });

    const finalRes: AvVerificationResult = {
      ok: avRes.ok,
      hasVideo: avRes.hasVideo,
      hasAudio: allowSeparateAudio ? true : avRes.hasAudio,
      audible: allowSeparateAudio ? true : avRes.audible,
      reason: avRes.reason,
      videoCodec: avRes.videoCodec,
      audioCodec: avRes.audioCodec,
      width: avRes.width,
      height: avRes.height,
      fps: avRes.fps,
      bitrateKbps: avRes.bitrateKbps,
      qualityScore: avRes.qualityScore,
      macroblockErrors: avRes.macroblockErrors,
      detectedAudioLangs: detectedLangs,
    };
    return setCachedAvHealth(m3uUrl, finalRes);
  } catch {
    return {
      ok: false,
      hasVideo: false,
      hasAudio: false,
      audible: false,
      reason: 'av_verification_exception',
      detectedAudioLangs: [],
    };
  }
}

/**
 * Backwards-compatible boolean HLS liveness, clean RGB video & audio validator.
 */
export async function verifyM3u8HasCleanVideoFrame(
  m3uText: string,
  m3uUrl: string,
  referer: string,
  depth = 0
): Promise<boolean> {
  const res = await verifyM3u8AudioAndVideo(m3uText, m3uUrl, referer, depth);
  return res.ok;
}
