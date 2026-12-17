import os from 'os';
import { spawn } from 'child_process';
import { fetch as undiciFetch } from 'undici';
import { TDT_DVB_UA } from '../../extractors/httpHelpers.ts';
import { logger } from '../../utils/logger.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import {
  classifyStreamErrorReason,
  FFPROBE_BIN,
  HAS_FFPROBE_BIN,
  probeMediaViaFfmpeg,
  sanitizeUrlForDiagnosticLog,
  type FfmpegParsedProbeInfo,
} from './proxyUtils.ts';
import {
  getSpainFfmpegHttpProxyArgs,
  getSpainProxyDispatcherForTarget,
} from '../../services/spainVpnGatewayService.ts';
import { processBudgetGuard } from '../../services/processBudgetGuard.ts';

export interface ProbedStreamCodecInfo {
  videoCodec: string;
  videoProfile?: string;
  videoLevel?: number;
  hasBFrames?: number;
  hasZeroAvgFrameRate?: boolean;
  pixFmt: string;
  fieldOrder: string;
  width: number;
  height: number;
  fps: number;
  audioCodec: string;
  audioProfile: string;
  hasAudio: boolean;
  audioSampleRate?: number;
  audioChannels?: number;
  audioStreamIndex?: number;
}

const MAX_FFPROBE_STDOUT_BYTES = 512 * 1024;

export const probedStreamCache = new LruTtlCache<string, ProbedStreamCodecInfo>(
  160,
  15 * 60 * 1000
);

function parseFrameRateFraction(raw: string | undefined): number {
  const s = String(raw || '').trim();
  if (!s) return 0;
  const parts = s.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (num > 0 && den > 0) return num / den;
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function parsePositiveInt(raw: string | number | undefined): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

export function parseFfprobeStreamJson(rawJson: string): ProbedStreamCodecInfo | null {
  try {
    const parsed = JSON.parse(rawJson) as {
      streams?: Array<{
        codec_type?: string;
        codec_name?: string;
        profile?: string;
        pix_fmt?: string;
        field_order?: string;
        width?: number;
        height?: number;
        avg_frame_rate?: string;
        r_frame_rate?: string;
        sample_rate?: string | number;
        channels?: number;
        bit_rate?: string | number;
        disposition?: {
          default?: number;
          visual_impaired?: number;
          hearing_impaired?: number;
          comment?: number;
        };
        tags?: {
          language?: string;
          title?: string;
        };
      }>;
    };
    const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
    const vStream = streams.find((s) => s.codec_type === 'video') as
      | (NonNullable<(typeof parsed.streams)>[number] & {
          level?: number;
          has_b_frames?: number;
        })
      | undefined;
    if (!vStream || !vStream.codec_name) {
      return null;
    }
    const aStreams = streams.filter((s) => s.codec_type === 'audio');
    let selectedIdx = -1;
    const validIndices: number[] = [];
    for (let i = 0; i < aStreams.length; i++) {
      const s = aStreams[i];
      if (parsePositiveInt(s.sample_rate) > 0 && parsePositiveInt(s.channels) > 0) {
        validIndices.push(i);
      }
    }
    if (validIndices.length > 0) {
      let bestScore = -Infinity;
      for (const i of validIndices) {
        const s = aStreams[i];
        const codec = String(s.codec_name || '').toLowerCase();
        const lang = String(s.tags?.language || '').toLowerCase();
        const title = String(s.tags?.title || '').toLowerCase();
        const isAd =
          s.disposition?.visual_impaired === 1 ||
          s.disposition?.comment === 1 ||
          /\b(?:audiodescrip|audio\s*descrip|\bad\b|narraci|v\.?i\.?)\b/i.test(title);
        const isHi = s.disposition?.hearing_impaired === 1;
        let score = 0;
        if (isAd) score -= 500;
        if (isHi) score -= 80;
        if (/^(?:spa|es|esp|cas|cat|eus|glg)\b/.test(lang)) score += 120;
        else if (s.disposition?.default === 1 && !isAd) score += 45;
        if (codec === 'aac' || codec === 'mp3') score += 60;
        else if (codec === 'eac3' || codec === 'ac3') score += 25;
        else if (codec === 'mp2') score += 10;
        if (parsePositiveInt(s.channels) >= 2) score += 30;
        if (parsePositiveInt(s.sample_rate) >= 44100) score += 20;
        const br = parsePositiveInt(s.bit_rate);
        if (br > 0) score += Math.min(20, Math.round(br / 32000));
        // Slight tie-breaker for earlier stream order when equal
        score -= i * 0.01;
        if (score > bestScore) {
          bestScore = score;
          selectedIdx = i;
        }
      }
    }
    if (selectedIdx === -1) {
      selectedIdx = aStreams.findIndex((s) => parsePositiveInt(s.sample_rate) > 0);
    }
    if (selectedIdx === -1 && aStreams.length > 0) {
      selectedIdx = 0;
    }
    const aStream = selectedIdx >= 0 ? aStreams[selectedIdx] : undefined;
    const avgFpsVal = parseFrameRateFraction(vStream.avg_frame_rate);
    const rFpsVal = parseFrameRateFraction(vStream.r_frame_rate);
    return {
      videoCodec: String(vStream.codec_name || '').toLowerCase(),
      videoProfile: String(vStream.profile || '').trim(),
      videoLevel: Number(vStream.level || 0),
      hasBFrames: Number(vStream.has_b_frames || 0),
      hasZeroAvgFrameRate: avgFpsVal <= 0,
      pixFmt: String(vStream.pix_fmt || '').toLowerCase(),
      fieldOrder: String(vStream.field_order || 'progressive').toLowerCase(),
      width: Number(vStream.width || 0),
      height: Number(vStream.height || 0),
      fps: avgFpsVal || rFpsVal || 25,
      audioCodec: String(aStream?.codec_name || '').toLowerCase(),
      audioProfile: String(aStream?.profile || '').trim(),
      hasAudio: Boolean(aStream),
      ...(aStream
        ? {
            audioSampleRate: parsePositiveInt(aStream.sample_rate),
            audioChannels: parsePositiveInt(aStream.channels),
            audioStreamIndex: selectedIdx,
          }
        : {}),
    };
  } catch {
    return null;
  }
}

function mapFfmpegProbeToDvbInfo(parsed: FfmpegParsedProbeInfo): ProbedStreamCodecInfo | null {
  if (!parsed.probed || !parsed.video || !parsed.video.codec) return null;
  const aStream = parsed.audioStreams[0];
  return {
    videoCodec: parsed.video.codec,
    videoProfile: parsed.video.profile || '',
    videoLevel: parsed.video.level || 0,
    hasBFrames: parsed.video.hasBFrames || 0,
    hasZeroAvgFrameRate: false,
    pixFmt: parsed.video.pixFmt || 'yuv420p',
    fieldOrder: parsed.video.fieldOrder || 'progressive',
    width: parsed.video.width,
    height: parsed.video.height,
    fps: parsed.video.fps || 25,
    audioCodec: aStream?.codec || '',
    audioProfile: aStream?.profile || '',
    hasAudio: Boolean(aStream),
    ...(aStream
      ? {
          audioSampleRate: aStream.sampleRate || 0,
          audioChannels: aStream.channels || 0,
          audioStreamIndex: 0,
        }
      : {}),
  };
}

export async function probeDvbStreamFromBuffer(
  preamble: Buffer,
  cacheKeyUrl = ''
): Promise<ProbedStreamCodecInfo | null> {
  if (cacheKeyUrl) {
    const cached = probedStreamCache.get(cacheKeyUrl);
    if (cached) return cached;
  }
  if (!preamble || preamble.length < 188) return null;

  if (!HAS_FFPROBE_BIN) {
    const parsed = await probeMediaViaFfmpeg('pipe:0', {
      preInputArgs: ['-f', 'mpegts', '-analyzeduration', '1200000', '-probesize', String(preamble.length)],
      stdinBuffer: preamble,
      timeoutMs: 1600,
    });
    const info = mapFfmpegProbeToDvbInfo(parsed);
    const incompleteAudioProbe = Boolean(
      info?.hasAudio && ((info.audioSampleRate ?? 0) <= 0 || (info.audioChannels ?? 0) <= 0)
    );
    if (info && cacheKeyUrl && !incompleteAudioProbe) {
      probedStreamCache.set(cacheKeyUrl, info);
    }
    return info;
  }

  return await processBudgetGuard
    .runWithSlot(
      'ffprobe',
      { label: 'dvb-probe-buffer', priority: 'live', timeoutMs: 2500 },
      () =>
        new Promise<ProbedStreamCodecInfo | null>((resolve) => {
          let settled = false;
          const stdoutChunks: Buffer[] = [];
          let stdoutBytes = 0;
          const proc = spawn(
            FFPROBE_BIN,
            [
              '-v',
              'error',
              '-f',
              'mpegts',
              '-analyzeduration',
              '1200000',
              '-probesize',
              String(preamble.length),
              '-show_streams',
              '-of',
              'json',
              'pipe:0',
            ],
            { stdio: ['pipe', 'pipe', 'ignore'] }
          );
          try {
            if (proc.pid) os.setPriority(proc.pid, 15);
          } catch {
            // ignore
          }

          const finish = (val: ProbedStreamCodecInfo | null) => {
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
            finish(null);
          }, 1600);
          timer.unref?.();

          proc.stdout?.on('data', (chunk: Buffer) => {
            if (stdoutBytes >= MAX_FFPROBE_STDOUT_BYTES) return;
            stdoutBytes += chunk.length;
            stdoutChunks.push(chunk);
          });
          proc.on('error', () => finish(null));
          proc.on('close', () => {
            const info = parseFfprobeStreamJson(Buffer.concat(stdoutChunks).toString('utf8'));
            const incompleteAudioProbe = Boolean(
              info?.hasAudio && ((info.audioSampleRate ?? 0) <= 0 || (info.audioChannels ?? 0) <= 0)
            );
            if (info && cacheKeyUrl && !incompleteAudioProbe) {
              probedStreamCache.set(cacheKeyUrl, info);
            }
            finish(info);
          });
          proc.stdin?.on('error', () => {});
          proc.stdin?.end(preamble);
        })
    )
    .catch(() => null);
}

export async function probeDvbStreamCodec(
  cleanUpstream: string,
  referer = '',
  isXtreamLive = false,
  onUpstreamError?: (reason: string) => void
): Promise<ProbedStreamCodecInfo | null> {
  const cached = probedStreamCache.get(cleanUpstream);
  if (cached) return cached;

  const baseHeadersArgs = [
    ...(isXtreamLive ? [] : getSpainFfmpegHttpProxyArgs(cleanUpstream)),
    '-user_agent',
    isXtreamLive ? 'IPTVSmartersPlayer' : TDT_DVB_UA,
  ];
  if (referer && /^https?:\/\//i.test(referer)) {
    baseHeadersArgs.push('-headers', `Referer: ${referer}\r\n`);
  }
  baseHeadersArgs.push(
    '-rw_timeout',
    '1800000',
    '-analyzeduration',
    '550000',
    '-probesize',
    '350000'
  );

  if (!HAS_FFPROBE_BIN) {
    const parsed = await probeMediaViaFfmpeg(cleanUpstream, {
      headersArgs: baseHeadersArgs,
      timeoutMs: 1900,
    });
    const info = mapFfmpegProbeToDvbInfo(parsed);
    if (info) {
      probedStreamCache.set(cleanUpstream, info);
    }
    return info;
  }

  const probeArgs = [
    '-v',
    'error',
    ...baseHeadersArgs,
    '-show_streams',
    '-of',
    'json',
    cleanUpstream,
  ];

  return await processBudgetGuard
    .runWithSlot(
      'ffprobe',
      { label: 'dvb-probe-url', priority: 'live', timeoutMs: 3000 },
      () =>
        new Promise<ProbedStreamCodecInfo | null>((resolve) => {
          let settled = false;
          const stdoutChunks: Buffer[] = [];
          let stdoutBytes = 0;
          let stderrStr = '';
          const proc = spawn(FFPROBE_BIN, probeArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
          try {
            if (proc.pid) os.setPriority(proc.pid, 15);
          } catch {
            // ignore
          }

          const finish = (val: ProbedStreamCodecInfo | null) => {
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
            finish(null);
          }, 1900);
          timer.unref?.();

          proc.stdout?.on('data', (chunk: Buffer) => {
            if (stdoutBytes >= MAX_FFPROBE_STDOUT_BYTES) return;
            stdoutBytes += chunk.length;
            stdoutChunks.push(chunk);
          });
          proc.stderr?.on('data', (chunk: Buffer) => {
            stderrStr = (stderrStr + chunk.toString('utf8')).slice(-300);
          });
          proc.on('error', () => finish(null));
          proc.on('close', (code) => {
            if (code !== 0 && stdoutChunks.length === 0) {
              if (/404 not found|connection refused|502 bad gateway|timed out/i.test(stderrStr)) {
                onUpstreamError?.(stderrStr.slice(0, 120));
              }
              finish(null);
        return;
      }
      const info = parseFfprobeStreamJson(Buffer.concat(stdoutChunks).toString('utf8'));
      if (info) {
        probedStreamCache.set(cleanUpstream, info);
      }
      finish(info);
    });
  })
  ).catch(() => null);
}

export function buildDvbLiveFfmpegArgs(options: {
  cleanUpstream: string;
  inputUrl?: string;
  referer: string;
  profile: 'hd' | 'fast' | 'iptv';
  isXtreamLive: boolean;
  playlistPath: string;
  segmentPattern: string;
  probe: ProbedStreamCodecInfo | null;
  disableAudio?: boolean;
  disableAudioCopy?: boolean;
  startNumber?: number;
}): string[] {
  const {
    cleanUpstream,
    inputUrl,
    referer,
    profile,
    isXtreamLive,
    playlistPath,
    segmentPattern,
    probe,
    disableAudio = false,
    disableAudioCopy = false,
    startNumber = 0,
  } = options;

  const actualInput = inputUrl || cleanUpstream;
  const isPipeInput = actualInput === 'pipe:0';

  const isFastProfile = profile === 'fast';
  const isUhd4kStream =
    /\/stream\/6[4568]\//i.test(cleanUpstream) ||
    (probe ? probe.width >= 3000 || probe.height >= 1800 : false);
  const isInterlaced = Boolean(
    probe && /^(?:tt|bb|tb|bt|top|bottom|tff|bff)$/i.test(probe.fieldOrder)
  );
  const isHighFps = Boolean(probe && probe.fps > 60);

  const probeMissingAudioParams = Boolean(
    probe &&
      probe.hasAudio &&
      ((probe.audioSampleRate !== undefined && probe.audioSampleRate <= 0) ||
        (probe.audioChannels !== undefined && probe.audioChannels <= 0))
  );
  const shouldDropAudio = Boolean(
    disableAudio || (probe && !probe.hasAudio) || probeMissingAudioParams
  );

  // Samsung Tizen hardware H.264 decoder often outputs black video + audio on raw DVB-T
  // Atresmedia streams (Antena 3 / laSexta: High@L4.1, has_b_frames>=2, 50fps/avg_fps=0/0).
  // Keep fast -c:v copy for clean Main@L4.0 streams and Xtream progressive feeds, while normalizing
  // High@L4.1+ / zero-avg-fps over-the-air DVB feeds to Tizen-universal Main@L4.0 25fps (-bf 0).
  const isTizenSensitiveDvbVideo = Boolean(
    !isXtreamLive &&
      probe &&
      ((probe.videoLevel ?? 0) > 40 ||
        Boolean(probe.hasZeroAvgFrameRate) ||
        (/high/i.test(probe.videoProfile || '') && (probe.hasBFrames ?? 0) > 0))
  );
  const canCopyVideo = Boolean(
    probe &&
      probe.videoCodec === 'h264' &&
      (!probe.pixFmt || /^yuvj?420p$/i.test(probe.pixFmt)) &&
      !isInterlaced &&
      !isHighFps &&
      !isTizenSensitiveDvbVideo &&
      !isUhd4kStream &&
      !isFastProfile
  );
  // Require confirmed stereo 44.1/48kHz AAC-LC for zero-cost copy; transcode empty/LATM profiles, HE-AAC, 5.1, MP2, AC-3 & E-AC-3 for Tizen MSE compatibility
  const canCopyAudio = Boolean(
    !shouldDropAudio &&
      !disableAudioCopy &&
      canCopyVideo &&
      probe?.hasAudio &&
      probe.audioCodec === 'aac' &&
      Boolean(probe.audioProfile && /^(?:lc)$/i.test(probe.audioProfile)) &&
      (probe.audioSampleRate === undefined || probe.audioSampleRate >= 44100) &&
      (probe.audioChannels === undefined || probe.audioChannels === 2)
  );

  const ffArgs: string[] = ['-hide_banner', '-loglevel', 'error'];
  if (!isPipeInput) {
    if (!isXtreamLive) {
      ffArgs.push(...getSpainFfmpegHttpProxyArgs(cleanUpstream));
    }
    ffArgs.push('-user_agent', isXtreamLive ? 'IPTVSmartersPlayer' : TDT_DVB_UA);
    if (referer && /^https?:\/\//i.test(referer)) {
      ffArgs.push('-headers', `Referer: ${referer}\r\n`);
    }
  }

  const audioCodecArgs = shouldDropAudio
    ? ['-an']
    : canCopyAudio
      ? ['-c:a', 'copy']
      : ['-c:a', 'aac', '-ac', '2', '-ar', '48000', '-b:a', isFastProfile ? '128k' : '160k'];

  let codecArgs: string[];
  if (canCopyVideo) {
    codecArgs = ['-c:v', 'copy', '-bsf:v', 'dump_extra', ...audioCodecArgs];
  } else {
    const vfParts: string[] = [];
    if (isInterlaced) {
      vfParts.push('yadif=0:-1:1');
    }
    if (isUhd4kStream || isHighFps || isTizenSensitiveDvbVideo) {
      vfParts.push('fps=25');
    }
    if (isUhd4kStream) {
      vfParts.push('scale=1920:1080:flags=bilinear');
    } else if (isFastProfile || isXtreamLive) {
      vfParts.push("scale='min(1280,iw)':-2");
    } else {
      vfParts.push("scale='min(1920,iw)':-2");
    }
    vfParts.push('format=yuv420p');

    const lock25Fps = isUhd4kStream || isHighFps || isTizenSensitiveDvbVideo;
    const useUltraFastLive = isFastProfile || isXtreamLive;
    codecArgs = [
      '-vf',
      vfParts.join(','),
      '-c:v',
      'libx264',
      '-preset',
      useUltraFastLive ? 'ultrafast' : 'veryfast',
      ...(useUltraFastLive ? ['-tune', 'zerolatency'] : []),
      '-profile:v',
      'main',
      '-level:v',
      '4.0',
      '-pix_fmt',
      'yuv420p',
      '-bf',
      '0',
      '-crf',
      useUltraFastLive ? '21' : '18',
      '-maxrate',
      isFastProfile ? '3800k' : '5000k',
      '-bufsize',
      isFastProfile ? '7600k' : '10000k',
      ...(lock25Fps
        ? ['-r', '25', '-g', '50', '-keyint_min', '25']
        : ['-g', '50', '-keyint_min', '25']),
      '-sc_threshold',
      '0',
      '-force_key_frames',
      'expr:gte(t,n_forced*2)',
      '-threads',
      isFastProfile ? '1' : '2',
      ...audioCodecArgs,
    ];
  }

  const audioMapSpec =
    probe?.audioStreamIndex !== undefined && probe.audioStreamIndex >= 0
      ? `0:a:${probe.audioStreamIndex}?`
      : '0:a:0?';

  ffArgs.push(
    ...(isPipeInput
      ? ['-f', 'mpegts']
      : [
          ...(isXtreamLive
            ? []
            : [
                '-reconnect',
                '1',
                '-reconnect_at_eof',
                '1',
                '-reconnect_streamed',
                '1',
                '-reconnect_delay_max',
                '3',
              ]),
          '-rw_timeout',
          isXtreamLive ? '9000000' : '12000000',
          ...(/\.m3u8(\?|$)/i.test(cleanUpstream) ? ['-live_start_index', '-3'] : []),
        ]),
    '-analyzeduration',
    isPipeInput ? '500000' : '1200000',
    '-probesize',
    isPipeInput ? '524288' : '1500000',
    '-fflags',
    '+genpts+discardcorrupt',
    '-err_detect',
    'ignore_err',
    '-avoid_negative_ts',
    'make_zero',
    '-i',
    actualInput,
    '-map',
    '0:v:0',
    ...(shouldDropAudio ? [] : ['-map', audioMapSpec]),
    ...codecArgs,
    '-sn',
    '-dn',
    '-f',
    'hls',
    '-hls_init_time',
    '1',
    '-hls_time',
    '2',
    '-hls_list_size',
    '90',
    ...(Number.isFinite(startNumber) && startNumber > 0
      ? ['-start_number', String(Math.floor(startNumber))]
      : []),
    '-hls_flags',
    'delete_segments+independent_segments+omit_endlist+temp_file+split_by_time',
    '-hls_segment_filename',
    segmentPattern,
    playlistPath
  );

  return ffArgs;
}

export interface OpenedMpegTsPipe {
  reader: ReadableStreamDefaultReader<Uint8Array>;
  preamble: Buffer;
  abortController: AbortController;
  probe: ProbedStreamCodecInfo | null;
}

export async function openSingleSocketMpegTsStream(options: {
  cleanUpstream: string;
  referer: string;
  isXtreamLive: boolean;
  cachedProbe: ProbedStreamCodecInfo | null;
  connectTimeoutMs?: number;
  onError?: (reason: string) => void;
}): Promise<OpenedMpegTsPipe | null> {
  const { cleanUpstream, referer, isXtreamLive, cachedProbe, onError } = options;
  const ac = new AbortController();
  const headers: Record<string, string> = {
    'User-Agent': isXtreamLive ? 'IPTVSmartersPlayer' : TDT_DVB_UA,
    Accept: '*/*',
  };
  if (referer && /^https?:\/\//i.test(referer)) {
    headers['Referer'] = referer;
  }
  const startedAt = Date.now();
  const boundedConnectMs = Math.max(
    1_800,
    Math.min(5_500, options.connectTimeoutMs ?? (isXtreamLive ? 4_000 : 5_500))
  );
  const connectTimer = setTimeout(() => {
    try {
      ac.abort();
    } catch {
      // ignore
    }
  }, boundedConnectMs);
  connectTimer.unref?.();

  try {
    const dispatcher = isXtreamLive ? undefined : getSpainProxyDispatcherForTarget(cleanUpstream);
    let resp: { ok: boolean; status: number; body: ReadableStream<Uint8Array> | null } | null = null;
    if (dispatcher) {
      const proxied = await undiciFetch(cleanUpstream, {
        method: 'GET',
        headers,
        dispatcher,
        signal: ac.signal,
      });
      resp = {
        ok: proxied.ok,
        status: proxied.status,
        body: proxied.body as ReadableStream<Uint8Array> | null,
      };
    } else {
      let primary = await streamingFetch(cleanUpstream, {
        method: 'GET',
        headers,
        signal: ac.signal,
        timeoutMs: boundedConnectMs,
      });
      if ((primary.status === 403 || primary.status === 401) && !ac.signal.aborted) {
        void primary.body?.cancel().catch(() => {});
        primary = await streamingFetch(cleanUpstream, {
          method: 'GET',
          headers: { 'User-Agent': 'Lavf/60.16.100', Accept: '*/*' },
          signal: ac.signal,
          timeoutMs: Math.max(1_500, boundedConnectMs - (Date.now() - startedAt)),
        });
      }
      resp = {
        ok: primary.ok,
        status: primary.status,
        body: primary.body as ReadableStream<Uint8Array> | null,
      };
    }
    if (!resp || !resp.ok || !resp.body) {
      clearTimeout(connectTimer);
      const httpStatus = resp?.status ?? 0;
      const target = sanitizeUrlForDiagnosticLog(cleanUpstream);
      logger.warn(
        {
          host: target.host,
          path: target.path,
          httpStatus,
          reason: classifyStreamErrorReason(null, httpStatus),
          elapsedMs: Date.now() - startedAt,
          isXtreamLive,
        },
        'dvb_mpegts_open_failed'
      );
      if (httpStatus === 401 || httpStatus === 403 || httpStatus === 404 || httpStatus === 429 || httpStatus >= 500) {
        onError?.(`HTTP ${httpStatus}`);
      }
      try {
        await resp?.body?.cancel?.();
      } catch {
        // ignore
      }
      return null;
    }

    clearTimeout(connectTimer);

    const reader = resp.body.getReader();
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    const targetPreamble = cachedProbe ? 48_000 : 524_288;
    const preambleDeadline = Date.now() + (cachedProbe ? 1_800 : 2_800);
    const readUntil = async (byteGoal: number) => {
      while (totalBytes < byteGoal && Date.now() < preambleDeadline) {
        let readTimer: ReturnType<typeof setTimeout> | null = null;
        let readTimedOut = false;
        const remainingMs = Math.max(250, preambleDeadline - Date.now());
        const readTimeout = new Promise<{ done: true; value: undefined }>((resolve) => {
          readTimer = setTimeout(() => {
            readTimedOut = true;
            resolve({ done: true, value: undefined });
          }, Math.min(2_500, remainingMs));
          readTimer.unref?.();
        });
        const { done, value } = await Promise.race([reader.read(), readTimeout]).finally(() => {
          if (readTimer) clearTimeout(readTimer);
        });
        if (readTimedOut) {
          await reader.cancel().catch(() => {});
          break;
        }
        if (done) break;
        if (value && value.byteLength > 0) {
          chunks.push(Buffer.from(value));
          totalBytes += value.byteLength;
        }
      }
    };

    await readUntil(targetPreamble);

    if (totalBytes < 188) {
      await reader.cancel().catch(() => {});
      ac.abort();
      onError?.('Empty DVB stream');
      return null;
    }

    let preamble = Buffer.concat(chunks);
    let probe = cachedProbe || (await probeDvbStreamFromBuffer(preamble, cleanUpstream));
    if (
      !cachedProbe &&
      probe &&
      probe.hasAudio &&
      (!probe.audioSampleRate || probe.audioSampleRate <= 0) &&
      Date.now() < preambleDeadline + 400
    ) {
      await readUntil(totalBytes + 384_000);
      preamble = Buffer.concat(chunks);
      const retryProbe = await probeDvbStreamFromBuffer(preamble, '');
      if (retryProbe && retryProbe.audioSampleRate && retryProbe.audioSampleRate > 0) {
        probe = retryProbe;
        probedStreamCache.set(cleanUpstream, retryProbe);
      }
    }
    return { reader, preamble, abortController: ac, probe };
  } catch (err) {
    clearTimeout(connectTimer);
    try {
      ac.abort();
    } catch {
      // ignore
    }
    const target = sanitizeUrlForDiagnosticLog(cleanUpstream);
    logger.warn(
      {
        host: target.host,
        path: target.path,
        reason: classifyStreamErrorReason(err),
        elapsedMs: Date.now() - startedAt,
        isXtreamLive,
      },
      'dvb_mpegts_open_failed'
    );
    onError?.(err instanceof Error ? err.message : String(err));
    return null;
  }
}

export function pumpMpegTsPipeToFfmpeg(options: {
  pipe: OpenedMpegTsPipe;
  stdin: NodeJS.WritableStream;
  isDead: () => boolean;
  onStall?: () => void;
  onInterruption?: (info: {
    reason: string;
    healthyDurationMs: number;
    bytesDelivered: number;
  }) => void;
  reconnectFactory?: () => Promise<OpenedMpegTsPipe | null>;
  readIdleTimeoutMs?: number;
  minBytesPerWindow?: number;
  stallWindowMs?: number;
}): void {
  const {
    pipe,
    stdin,
    isDead,
    onStall,
    onInterruption,
    reconnectFactory,
    readIdleTimeoutMs = 6_500,
    minBytesPerWindow = 16_384,
    stallWindowMs = 6_000,
  } = options;
  stdin.on('error', () => {});
  const waitStdinReady = () =>
    new Promise<boolean>((resDrain) => {
      const writableState = stdin as NodeJS.WritableStream & {
        destroyed?: boolean;
        writableEnded?: boolean;
      };
      if (isDead() || !stdin.writable || writableState.destroyed || writableState.writableEnded) {
        resDrain(false);
        return;
      }
      let settled = false;
      let drainTimer: ReturnType<typeof setTimeout> | null = null;
      const cleanupAndResolve = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (drainTimer) clearTimeout(drainTimer);
        stdin.off('drain', onDrain);
        stdin.off('close', onAbort);
        stdin.off('error', onAbort);
        stdin.off('finish', onAbort);
        resDrain(ok);
      };
      const onDrain = () => cleanupAndResolve(!isDead());
      const onAbort = () => cleanupAndResolve(false);
      drainTimer = setTimeout(() => cleanupAndResolve(false), Math.max(4_000, readIdleTimeoutMs));
      drainTimer.unref?.();
      stdin.once('drain', onDrain);
      stdin.once('close', onAbort);
      stdin.once('error', onAbort);
      stdin.once('finish', onAbort);
    });

  const readChunkWithTimeout = async (activePipe: OpenedMpegTsPipe) => {
    let stallTimer: ReturnType<typeof setTimeout> | null = null;
    try {
      return await Promise.race([
        activePipe.reader.read(),
        new Promise<never>((_resolve, reject) => {
          stallTimer = setTimeout(() => {
            try {
              activePipe.abortController.abort();
            } catch {
              // ignore
            }
            reject(new Error('MPEG-TS upstream read stall timeout'));
          }, readIdleTimeoutMs);
          stallTimer.unref?.();
        }),
      ]);
    } finally {
      if (stallTimer) clearTimeout(stallTimer);
    }
  };

  void (async () => {
    let activePipe = pipe;
    let consecutiveFailedReconnects = 0;
    let bytesSinceConnect = pipe.preamble.length;
    let totalBytesDelivered = pipe.preamble.length;
    let healthyStartedAt = bytesSinceConnect >= 65_536 ? Date.now() : 0;
    let lastReconnectAt = Date.now();
    let windowStartAt = Date.now();
    let windowBytes = 0;
    let interruptionNotified = false;
    const notifyInterruptionOnce = (reason: string) => {
      if (interruptionNotified || isDead()) return;
      interruptionNotified = true;
      onInterruption?.({
        reason,
        healthyDurationMs: healthyStartedAt > 0 ? Math.max(0, Date.now() - healthyStartedAt) : 0,
        bytesDelivered: totalBytesDelivered,
      });
    };

    try {
      if (!stdin.write(activePipe.preamble)) {
        if (!(await waitStdinReady())) return;
      }
      while (!isDead()) {
        let readResult: { done: boolean; value?: Uint8Array } | null = null;
        let readTimedOut = false;
        try {
          readResult = await readChunkWithTimeout(activePipe);
        } catch {
          readTimedOut = true;
          readResult = { done: true };
        }

        if (isDead()) break;

        if (!readResult || readResult.done) {
          if (bytesSinceConnect >= 65_536) {
            consecutiveFailedReconnects = 0;
          }
          if (consecutiveFailedReconnects < 4 && reconnectFactory && !isDead()) {
            consecutiveFailedReconnects += 1;
            try {
              activePipe.abortController.abort();
            } catch {
              // ignore
            }
            const sinceLastMs = Date.now() - lastReconnectAt;
            const backoffMs =
              bytesSinceConnect >= 256 * 1024 && sinceLastMs >= 800
                ? 120
                : 350 * consecutiveFailedReconnects;
            await new Promise<void>((r) => {
              const t = setTimeout(r, backoffMs);
              t.unref?.();
            });
            if (isDead()) break;
            lastReconnectAt = Date.now();
            const nextPipe = await reconnectFactory().catch(() => null);
            if (nextPipe) {
              if (isDead()) {
                try {
                  nextPipe.abortController.abort();
                } catch {
                  // ignore
                }
                break;
              }
              activePipe = nextPipe;
              bytesSinceConnect = nextPipe.preamble.length;
              totalBytesDelivered += nextPipe.preamble.length;
              if (!healthyStartedAt && totalBytesDelivered >= 65_536) {
                healthyStartedAt = Date.now();
              }
              if (!stdin.write(activePipe.preamble)) {
                if (!(await waitStdinReady())) break;
              }
              continue;
            }
            continue;
          }
          if (!isDead()) {
            notifyInterruptionOnce(
              readTimedOut ? 'dvb_pipe_read_timeout' : 'dvb_pipe_upstream_ended'
            );
            onStall?.();
          }
          break;
        }

        if (readResult.value && readResult.value.byteLength > 0) {
          bytesSinceConnect += readResult.value.byteLength;
          totalBytesDelivered += readResult.value.byteLength;
          windowBytes += readResult.value.byteLength;
          const nowWindow = Date.now();
          if (nowWindow - windowStartAt >= stallWindowMs) {
            const trickled = bytesSinceConnect >= 65_536 && windowBytes < minBytesPerWindow;
            windowStartAt = nowWindow;
            windowBytes = 0;
            if (trickled) {
              readTimedOut = true;
              if (consecutiveFailedReconnects < 4 && reconnectFactory && !isDead()) {
                consecutiveFailedReconnects += 1;
                try {
                  activePipe.abortController.abort();
                } catch {
                  // ignore
                }
                const nextPipe = await reconnectFactory().catch(() => null);
                if (nextPipe) {
                  if (isDead()) {
                    try {
                      nextPipe.abortController.abort();
                    } catch {
                      // ignore
                    }
                    break;
                  }
                  activePipe = nextPipe;
                  bytesSinceConnect = nextPipe.preamble.length;
                  totalBytesDelivered += nextPipe.preamble.length;
                  windowStartAt = Date.now();
                  windowBytes = 0;
                  if (!stdin.write(activePipe.preamble)) {
                    if (!(await waitStdinReady())) break;
                  }
                  continue;
                }
              }
              notifyInterruptionOnce('dvb_pipe_trickle_stall');
              onStall?.();
              break;
            }
          }
          if (!healthyStartedAt && totalBytesDelivered >= 65_536) {
            healthyStartedAt = Date.now();
          }
          if (bytesSinceConnect >= 65_536) {
            consecutiveFailedReconnects = 0;
          }
          if (!stdin.write(Buffer.from(readResult.value))) {
            if (!(await waitStdinReady())) break;
          }
        }
      }
    } catch (err) {
      if (!isDead()) {
        notifyInterruptionOnce(
          err instanceof Error && err.message ? err.message.slice(0, 80) : 'dvb_pipe_unexpected_error'
        );
      }
    } finally {
      try {
        activePipe.abortController.abort();
      } catch {
        // ignore
      }
      try {
        stdin.end();
      } catch {
        // ignore
      }
    }
  })();
}


