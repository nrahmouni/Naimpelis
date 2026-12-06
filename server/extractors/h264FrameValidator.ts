import { LruTtlCache } from '../utils/lruCache.ts';
import { streamingFetch } from '../utils/tlsFetch.ts';
import { CHROME_UA, curlGetText } from './httpHelpers.ts';
import { probeDvbStreamFromBuffer } from '../routes/proxies/dvbCodecProbe.ts';
import { getCachedVisualStatus, probeVisualStreamHealth } from '../services/visualStreamVerifier.ts';
import { codecFingerprintStore, inspectMpegTsBuffer } from '../services/mpegtsNalParser.ts';

const FRAME_W = 160;
const FRAME_H = 90;
const FRAME_BYTES = FRAME_W * FRAME_H * 3;
const liveFrameHealthCache = new LruTtlCache<string, boolean>(350, 90_000);

const FATAL_H264_STDERR_RE =
  /deblocking_filter_idc|reference overflow|decode_slice_header error|cabac_init_idc|Missing reference picture|sps_id.*out of range|pps_id.*out of range|non-existing PPS|top block unavailable|left block unavailable|error while decoding MB|Invalid NAL unit|no frame!|overread \d+ bits/i;

export function isFatalH264Stderr(stderr: string): boolean {
  return FATAL_H264_STDERR_RE.test(String(stderr || ''));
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

  if (hasLooseTsSync && sampleBuf.length >= 376) {
    const tsInfo = inspectMpegTsBuffer(sampleBuf);
    if (!tsInfo.validTs) {
      return { valid: false, reason: 'invalid_ts_packets' };
    }
    if (tsInfo.hasPat && tsInfo.hasPmt && !tsInfo.hasVideo && !tsInfo.hasAudio) {
      return { valid: false, reason: 'ts_pmt_without_media_pids' };
    }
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

/**
 * Fast, lightweight HLS stream liveness & container validator (<1.6s, 4KB-24KB read).
 * Avoids downloading 580KB truncated segments + spawning ffmpeg (which caused 2s-19s
 * startup stalls and false H.264 macroblock truncation rejections on healthy live channels).
 */
export async function verifyM3u8HasCleanVideoFrame(
  m3uText: string,
  m3uUrl: string,
  referer: string,
  depth = 0
): Promise<boolean> {
  const cached = liveFrameHealthCache.get(m3uUrl);
  if (cached !== undefined) {
    return cached;
  }

  try {
    if (!m3uText || !m3uText.includes('#EXTM3U') || /nosignal/i.test(m3uText)) {
      liveFrameHealthCache.set(m3uUrl, false);
      return false;
    }

    if (/#EXT-X-KEY:/i.test(m3uText)) {
      liveFrameHealthCache.set(m3uUrl, true);
      return true;
    }

    const segLines = m3uText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
    if (segLines.length === 0) {
      liveFrameHealthCache.set(m3uUrl, false);
      return false;
    }

    // Master playlist -> follow first variant quickly (capped at depth 2)
    if (m3uText.includes('#EXT-X-STREAM-INF') && depth < 2) {
      const subUrl = new URL(segLines[0], m3uUrl).href;
      const sub = await fetchManifestSnippet(subUrl, referer);
      if (!sub.text.includes('#EXTM3U')) {
        liveFrameHealthCache.set(m3uUrl, false);
        return false;
      }
      const ok = await verifyM3u8HasCleanVideoFrame(sub.text, sub.finalUrl || subUrl, referer, depth + 1);
      liveFrameHealthCache.set(m3uUrl, ok);
      return ok;
    }

    const chosenRel =
      segLines.length >= 2 ? segLines[segLines.length - 2] : segLines[segLines.length - 1];
    const segUrl = new URL(chosenRel, m3uUrl).href;

    if (/\.m3u8(\?|$)/i.test(segUrl) && depth < 2) {
      const sub = await fetchManifestSnippet(segUrl, referer);
      if (sub.text.includes('#EXTM3U')) {
        const ok = await verifyM3u8HasCleanVideoFrame(sub.text, sub.finalUrl || segUrl, referer, depth + 1);
        liveFrameHealthCache.set(m3uUrl, ok);
        return ok;
      }
      liveFrameHealthCache.set(m3uUrl, false);
      return false;
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1800);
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
          Range: 'bytes=0-24575',
        },
        signal: ctrl.signal,
        timeoutMs: 1800,
      });
      httpStatus = resp.status;
      if (!resp.ok || !resp.body) {
        clearTimeout(timer);
        if (httpStatus >= 400 && httpStatus !== 416) {
          liveFrameHealthCache.set(m3uUrl, false);
          return false;
        }
        liveFrameHealthCache.set(m3uUrl, true);
        return true;
      }

      const reader = resp.body.getReader();
      while (totalBytes < 16_384) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(Buffer.from(value));
        totalBytes += value.byteLength;
      }
      ctrl.abort();
    } catch {
      transportError = true;
    } finally {
      clearTimeout(timer);
    }

    const sampleBuf = Buffer.concat(chunks);
    if (transportError && sampleBuf.length < 4_096) {
      // Do not reject a working playlist solely because a range probe timed out
      return true;
    }

    const bufCheck = validateH264StreamBuffer(sampleBuf);
    if (!bufCheck.valid) {
      liveFrameHealthCache.set(m3uUrl, false);
      return false;
    }

    if (!process.env.VITEST && process.env.NODE_ENV !== 'test') {
      const cachedVis = getCachedVisualStatus(m3uUrl);
      if (cachedVis?.status === 'slate_waiting') {
        liveFrameHealthCache.set(m3uUrl, false);
        return false;
      }
      // Strictly asynchronous visual/slate inspection — NEVER block live startup (<300ms target)
      setImmediate(() => {
        void probeVisualStreamHealth({
          sourceUrl: m3uUrl,
        }).catch(() => null);
      });
    }

    liveFrameHealthCache.set(m3uUrl, true);
    return true;
  } catch {
    return true;
  }
}

export interface M3u8AudioAndVideoCheckResult {
  ok: boolean;
  reason?: string;
  hasVideo?: boolean;
  hasAudio?: boolean;
  detectedAudioLangs: string[];
  width?: number;
  height?: number;
  fps?: number;
  bitrateKbps?: number;
  qualityScore?: number;
  macroblockErrors: number;
}

export function parseM3u8MetricsFromText(m3uText: string): {
  detectedAudioLangs: string[];
  width?: number;
  height?: number;
  fps?: number;
  bitrateKbps?: number;
  qualityScore?: number;
} {
  const langs = new Set<string>();
  let maxWidth: number | undefined;
  let maxHeight: number | undefined;
  let maxFps: number | undefined;
  let maxBitrateKbps: number | undefined;

  const lines = String(m3uText || '').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith('#')) continue;

    if (line.startsWith('#EXT-X-MEDIA:') && /TYPE=AUDIO/i.test(line)) {
      const langMatch = line.match(/LANGUAGE="([^"]+)"/i);
      const nameMatch = line.match(/NAME="([^"]+)"/i);
      const rawLang = (langMatch?.[1] || nameMatch?.[1] || '').trim().toUpperCase();
      if (rawLang) {
        if (/^(ES|SPA|ESP|CAST|ESPAÑOL|CASTELLANO)/.test(rawLang)) langs.add('ES');
        else if (/^(CA|CAT|VAL|CATAL)/.test(rawLang)) langs.add('CA');
        else if (/^(EN|ENG|ENGLISH)/.test(rawLang)) langs.add('EN');
        else langs.add(rawLang.slice(0, 6));
      }
    }

    if (line.startsWith('#EXT-X-STREAM-INF:')) {
      const resMatch = line.match(/RESOLUTION=(\d{2,5})x(\d{2,5})/i);
      if (resMatch) {
        const w = Number(resMatch[1]);
        const h = Number(resMatch[2]);
        if (Number.isFinite(w) && Number.isFinite(h)) {
          if (!maxHeight || h > maxHeight) {
            maxWidth = w;
            maxHeight = h;
          }
        }
      }
      const fpsMatch = line.match(/FRAME-RATE=([0-9]+(?:\.[0-9]+)?)/i);
      if (fpsMatch) {
        const fpsVal = Number(fpsMatch[1]);
        if (Number.isFinite(fpsVal) && (!maxFps || fpsVal > maxFps)) {
          maxFps = Math.round(fpsVal);
        }
      }
      const bwMatch = line.match(/(?:AVERAGE-)?BANDWIDTH=(\d+)/i);
      if (bwMatch) {
        const kbps = Math.round(Number(bwMatch[1]) / 1000);
        if (Number.isFinite(kbps) && kbps > 0 && (!maxBitrateKbps || kbps > maxBitrateKbps)) {
          maxBitrateKbps = kbps;
        }
      }
    }
  }

  const heightScore = maxHeight || 720;
  const fpsBonus = maxFps && maxFps >= 48 ? 220 : 0;
  const qualityScore = heightScore + fpsBonus;

  return {
    detectedAudioLangs: Array.from(langs),
    width: maxWidth,
    height: maxHeight,
    fps: maxFps,
    bitrateKbps: maxBitrateKbps,
    qualityScore,
  };
}

async function probeFirstHlsSegmentAudio(
  m3uText: string,
  m3uUrl: string,
  referer: string,
  depth = 0
): Promise<boolean | null> {
  try {
    if (!m3uText || /#EXT-X-KEY:/i.test(m3uText)) return null;
    const lines = m3uText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
    if (lines.length === 0) return null;

    if (m3uText.includes('#EXT-X-STREAM-INF') && depth < 1) {
      const subUrl = new URL(lines[0], m3uUrl).href;
      const sub = await fetchManifestSnippet(subUrl, referer);
      if (!sub.text.includes('#EXTM3U')) return null;
      return probeFirstHlsSegmentAudio(sub.text, sub.finalUrl || subUrl, referer, depth + 1);
    }

    const chosenRel = lines.length >= 2 ? lines[lines.length - 2] : lines[lines.length - 1];
    const segUrl = new URL(chosenRel, m3uUrl).href;
    if (/\.m3u8(\?|$)/i.test(segUrl)) return null;

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1100);
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    try {
      const resp = await streamingFetch(segUrl, {
        headers: {
          Referer: referer,
          'User-Agent': CHROME_UA,
          Accept: '*/*',
          Range: 'bytes=0-65535',
        },
        signal: ctrl.signal,
        timeoutMs: 1100,
      });
      if (!resp.ok || !resp.body) return null;
      const reader = resp.body.getReader();
      while (totalBytes < 65_536) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(Buffer.from(value));
        totalBytes += value.byteLength;
      }
      ctrl.abort();
    } catch {
      // use partial bytes if read
    } finally {
      clearTimeout(timer);
    }

    const buf = Buffer.concat(chunks);
    if (buf.length < 4_096 || buf[0] !== 0x47) return null;

    // Fast <2ms pure TS binary inspection + 12h Codec Fingerprint cache (zero ffprobe spawn on hot path)
    const fpHit = codecFingerprintStore.get(m3uUrl) || codecFingerprintStore.get(segUrl);
    if (fpHit) {
      return fpHit.audioCodec !== 'unknown' && fpHit.audioCodec !== '';
    }

    const tsInfo = inspectMpegTsBuffer(buf);
    if (tsInfo.validTs && tsInfo.hasPmt) {
      if (tsInfo.hasVideo) {
        codecFingerprintStore.set(m3uUrl, {
          videoCodec: tsInfo.videoCodec,
          audioCodec: tsInfo.audioCodec,
          needsAacRemux: tsInfo.needsAacRemux,
          needsVideoNormalize: tsInfo.videoCodec === 'mpeg2video',
          mseCompatible: tsInfo.mseCompatible,
        });
      }
      return tsInfo.hasAudio;
    }

    // Fallback to ffprobe ONLY when binary PMT had no audio table info
    const probed = await probeDvbStreamFromBuffer(buf, segUrl);
    if (!probed) return null;
    if (
      !probed.hasAudio ||
      (probed.audioSampleRate !== undefined && probed.audioSampleRate <= 0) ||
      (probed.audioChannels !== undefined && probed.audioChannels <= 0)
    ) {
      return false;
    }
    return true;
  } catch {
    return null;
  }
}

export async function verifyM3u8AudioAndVideo(
  m3uText: string,
  m3uUrl: string,
  referer: string
): Promise<M3u8AudioAndVideoCheckResult> {
  const metrics = parseM3u8MetricsFromText(m3uText);
  const hasExplicitAudioTrack = /#EXT-X-MEDIA:[^\r\n]*TYPE\s*=\s*AUDIO/i.test(m3uText);
  const codecsMatches = m3uText.match(/CODECS\s*=\s*"([^"]+)"/gi) || [];
  const hasExplicitAudioCodec = codecsMatches.some((c) =>
    /mp4a|ac-3|ec-3|opus|flac|mp3|vorbis/i.test(c)
  );
  const hasVideoOnlyCodecOnly =
    codecsMatches.length > 0 &&
    !hasExplicitAudioTrack &&
    !hasExplicitAudioCodec &&
    codecsMatches.every((c) => /avc1|hev1|hvc1|vp09|av01/i.test(c));

  if (hasVideoOnlyCodecOnly) {
    return {
      ok: false,
      hasVideo: true,
      hasAudio: false,
      reason: 'silent_no_audio_track',
      detectedAudioLangs: metrics.detectedAudioLangs,
      width: metrics.width,
      height: metrics.height,
      fps: metrics.fps,
      bitrateKbps: metrics.bitrateKbps,
      qualityScore: metrics.qualityScore,
      macroblockErrors: 0,
    };
  }

  const cleanVideo = await verifyM3u8HasCleanVideoFrame(m3uText, m3uUrl, referer).catch(() => true);
  if (!cleanVideo) {
    return {
      ok: false,
      hasVideo: false,
      hasAudio: false,
      reason: 'h264_macroblock_or_empty_frame',
      detectedAudioLangs: metrics.detectedAudioLangs,
      width: metrics.width,
      height: metrics.height,
      fps: metrics.fps,
      bitrateKbps: metrics.bitrateKbps,
      qualityScore: metrics.qualityScore,
      macroblockErrors: 1,
    };
  }

  let hasAudio: boolean | undefined = hasExplicitAudioTrack || hasExplicitAudioCodec ? true : undefined;
  if (!process.env.VITEST && hasAudio === undefined) {
    const probedAudio = await probeFirstHlsSegmentAudio(m3uText, m3uUrl, referer);
    if (probedAudio === false) {
      return {
        ok: false,
        hasVideo: true,
        hasAudio: false,
        reason: 'silent_no_audio_track',
        detectedAudioLangs: metrics.detectedAudioLangs,
        width: metrics.width,
        height: metrics.height,
        fps: metrics.fps,
        bitrateKbps: metrics.bitrateKbps,
        qualityScore: metrics.qualityScore,
        macroblockErrors: 0,
      };
    }
    if (probedAudio === true) hasAudio = true;
  }

  return {
    ok: true,
    hasVideo: true,
    hasAudio: hasAudio ?? true,
    detectedAudioLangs: metrics.detectedAudioLangs,
    width: metrics.width,
    height: metrics.height,
    fps: metrics.fps,
    bitrateKbps: metrics.bitrateKbps,
    qualityScore: metrics.qualityScore,
    macroblockErrors: 0,
  };
}
