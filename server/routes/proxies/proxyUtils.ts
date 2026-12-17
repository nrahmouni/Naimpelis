import { spawn } from 'child_process';
import crypto from 'crypto';
import type express from 'express';
import fs from 'fs';
import { createRequire } from 'module';
import { processBudgetGuard } from '../../services/processBudgetGuard.ts';

const require = createRequire(import.meta.url);

function ensureExecutableFile(candidate: string | null | undefined): string | null {
  const clean = String(candidate || '').trim();
  if (!clean) return null;
  try {
    if (!fs.existsSync(clean)) return null;
    try {
      fs.accessSync(clean, fs.constants.X_OK);
    } catch {
      fs.chmodSync(clean, 0o755);
    }
    return clean;
  } catch {
    return null;
  }
}

function resolveFfmpegStaticPath(): string | null {
  try {
    const installerMod = require('@ffmpeg-installer/ffmpeg') as { path?: string } | null;
    const installerPath = ensureExecutableFile(installerMod?.path);
    if (installerPath) return installerPath;
  } catch {
    // fallback check below
  }
  try {
    const mod = require('ffmpeg-static') as string | { path?: string } | null;
    const p = typeof mod === 'string' ? mod : mod?.path;
    return ensureExecutableFile(p);
  } catch {
    return null;
  }
}

function resolveFfmpegBin(): string {
  const candidates = [
    process.env.FFMPEG_PATH,
    '/usr/bin/ffmpeg',
    '/usr/local/bin/ffmpeg',
    resolveFfmpegStaticPath(),
  ];
  for (const c of candidates) {
    const ok = ensureExecutableFile(c);
    if (ok) return ok;
  }
  return 'ffmpeg';
}

export const FFMPEG_BIN: string = resolveFfmpegBin();

function resolveFfprobeBinPath(): string | null {
  const siblingProbe = FFMPEG_BIN.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1');
  const candidates = [
    process.env.FFPROBE_PATH,
    '/usr/bin/ffprobe',
    '/usr/local/bin/ffprobe',
    siblingProbe !== FFMPEG_BIN ? siblingProbe : null,
  ];
  for (const c of candidates) {
    const ok = ensureExecutableFile(c);
    if (ok) return ok;
  }
  return null;
}

const RESOLVED_FFPROBE_PATH = resolveFfprobeBinPath();
export const HAS_FFPROBE_BIN: boolean = Boolean(RESOLVED_FFPROBE_PATH);
export const FFPROBE_BIN: string = RESOLVED_FFPROBE_PATH || 'ffprobe';

export interface FfmpegParsedProbeInfo {
  probed: boolean;
  durationSec: number;
  video?: {
    index: number;
    codec: string;
    width: number;
    height: number;
    profile?: string;
    level?: number;
    pixFmt?: string;
    fieldOrder?: string;
    fps?: number;
    hasBFrames?: number;
  };
  audioStreams: Array<{
    index: number;
    lang: string;
    codec: string;
    profile?: string;
    sampleRate?: number;
    channels?: number;
  }>;
  subtitleStreams: Array<{
    index: number;
    lang: string;
    codec: string;
  }>;
}

export function parseFfmpegProbeStderr(stderr: string): FfmpegParsedProbeInfo {
  const text = String(stderr || '');
  let durationSec = 0;
  const durMatch = text.match(/Duration:\s*(\d{1,3}):(\d{2}):(\d{2}(?:\.\d+)?)/i);
  if (durMatch) {
    durationSec =
      Number.parseInt(durMatch[1], 10) * 3600 +
      Number.parseInt(durMatch[2], 10) * 60 +
      Number.parseFloat(durMatch[3]);
    if (!Number.isFinite(durationSec) || durationSec < 0) durationSec = 0;
  }

  let video: FfmpegParsedProbeInfo['video'];
  const audioStreams: FfmpegParsedProbeInfo['audioStreams'] = [];
  const subtitleStreams: FfmpegParsedProbeInfo['subtitleStreams'] = [];

  const streamRe =
    /Stream\s+#0:(\d+)(?:\[[^\]]+\])?(?:\(([^)]+)\))?(?:\[[^\]]+\])?:\s*(Video|Audio|Subtitle):\s*([^\r\n]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = streamRe.exec(text)) !== null) {
    const index = Number.parseInt(m[1], 10) || 0;
    const lang = String(m[2] || 'und').toLowerCase();
    const kind = m[3].toLowerCase();
    const desc = m[4];
    const codecMatch = desc.match(/^([a-z0-9_+-]+)/i);
    const codec = String(codecMatch ? codecMatch[1] : '').toLowerCase();

    if (kind === 'video' && !video && codec) {
      const dimMatch = desc.match(/,\s*(\d{2,5})x(\d{2,5})\b/);
      const profMatch = desc.match(/^[a-z0-9_+-]+\s*\(([^)]+)\)/i);
      const levelMatch = desc.match(/\blevel\s*(\d+(?:\.\d+)?)\b/i);
      const pixMatch = desc.match(/,\s*([a-z0-9_]+)(?:\([^)]*\))?,\s*\d{2,5}x\d{2,5}/i);
      const fpsMatch = desc.match(/,\s*(\d+(?:\.\d+)?)\s*fps\b/i);
      const isInterlaced = /\b(top\s*first|bottom\s*first|interlaced)\b/i.test(desc);
      const rawProfile = profMatch ? profMatch[1].trim() : '';
      const hasB = /\b(high|main)\b/i.test(rawProfile) ? 1 : 0;
      video = {
        index,
        codec,
        width: dimMatch ? Number.parseInt(dimMatch[1], 10) : 0,
        height: dimMatch ? Number.parseInt(dimMatch[2], 10) : 0,
        profile: rawProfile,
        level: levelMatch ? Math.round(Number.parseFloat(levelMatch[1]) * 10) : undefined,
        pixFmt: pixMatch ? pixMatch[1].toLowerCase() : undefined,
        fieldOrder: isInterlaced ? 'tt' : 'progressive',
        fps: fpsMatch ? Number.parseFloat(fpsMatch[1]) : 25,
        hasBFrames: hasB,
      };
    } else if (kind === 'audio' && codec) {
      const srMatch = desc.match(/(\d{4,6})\s*Hz/i);
      const explicitChMatch = desc.match(/\b(\d+)\s*channels?\b/i);
      const aProfMatch = desc.match(/^[a-z0-9_+-]+\s*\(([^)]+)\)/i);
      const channels = /\bmono\b/i.test(desc)
        ? 1
        : /\bstereo\b/i.test(desc)
          ? 2
          : /\bquad\b/i.test(desc)
            ? 4
            : /\b5\.1\b/.test(desc)
              ? 6
              : /\b7\.1\b/.test(desc)
                ? 8
                : explicitChMatch
                  ? Number.parseInt(explicitChMatch[1], 10)
                  : undefined;
      audioStreams.push({
        index,
        lang,
        codec,
        profile: aProfMatch ? aProfMatch[1].trim() : undefined,
        sampleRate: srMatch ? Number.parseInt(srMatch[1], 10) : undefined,
        channels,
      });
    } else if (kind === 'subtitle' && codec) {
      subtitleStreams.push({ index, lang, codec });
    }
  }

  return {
    probed: Boolean(video || audioStreams.length > 0 || subtitleStreams.length > 0 || durationSec > 0),
    durationSec,
    video,
    audioStreams,
    subtitleStreams,
  };
}

export function probeMediaViaFfmpeg(
  inputPathOrUrl: string,
  opts?: {
    headersArgs?: string[];
    preInputArgs?: string[];
    stdinBuffer?: Buffer;
    timeoutMs?: number;
  }
): Promise<FfmpegParsedProbeInfo> {
  return processBudgetGuard
    .runWithSlot(
      'ffmpeg',
      { label: 'probe-media', priority: 'live', timeoutMs: 12_000 },
      () =>
        new Promise<FfmpegParsedProbeInfo>((resolve) => {
          const args: string[] = [
            '-hide_banner',
            ...(opts?.preInputArgs || []),
            ...(opts?.headersArgs || []),
            '-i',
            inputPathOrUrl,
          ];
          let settled = false;
          let stderr = '';
          const proc = spawn(FFMPEG_BIN, args, {
            stdio: [opts?.stdinBuffer ? 'pipe' : 'ignore', 'ignore', 'pipe'],
          });
          const finish = (info: FfmpegParsedProbeInfo) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(info);
          };
          const timer = setTimeout(() => {
            try {
              proc.kill('SIGKILL');
            } catch {}
            finish(parseFfmpegProbeStderr(stderr));
          }, opts?.timeoutMs || 10_000);

          proc.stderr?.on('data', (chunk: Buffer) => {
            stderr += chunk.toString('utf8');
            if (stderr.length > 24_000) stderr = stderr.slice(-24_000);
          });
          proc.on('error', () => finish({ probed: false, durationSec: 0, audioStreams: [], subtitleStreams: [] }));
          proc.on('close', () => finish(parseFfmpegProbeStderr(stderr)));
          if (opts?.stdinBuffer) {
            proc.stdin?.on('error', () => {});
            proc.stdin?.end(opts.stdinBuffer);
          }
        })
    )
    .catch(() => ({ probed: false, durationSec: 0, audioStreams: [], subtitleStreams: [] }));
}

export function getOrCreateRequestId(req: express.Request): string {
  const existing = String(req.headers['x-naim-request-id'] || '').trim();
  if (existing && existing.length <= 64) return existing;
  return crypto.randomUUID();
}

export function applyProxyCorsHeaders(res: express.Response, reqId: string): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Content-Length, Content-Range, Content-Type, Accept-Ranges, X-Naim-Request-Id, X-Riffan-Failure-Reason'
  );
  res.setHeader('X-Naim-Request-Id', reqId);
}

export interface SanitizedDiagnosticTarget {
  host: string;
  path: string;
  protocol: string;
}

export function sanitizeUrlForDiagnosticLog(rawUrl: string): SanitizedDiagnosticTarget {
  const input = String(rawUrl || '').trim();
  if (!input) {
    return { host: 'unknown', path: '', protocol: '' };
  }
  try {
    const parsed = new URL(input);
    const maskedPath = parsed.pathname.replace(
      /\/(live|movie|series)\/[^/]+\/[^/]+\//i,
      '/$1/***/***/'
    );
    return {
      host: parsed.host.toLowerCase(),
      path: maskedPath.slice(0, 140),
      protocol: parsed.protocol.replace(/:$/, ''),
    };
  } catch {
    return {
      host: 'invalid-url',
      path: input.replace(/\/(live|movie|series)\/[^/]+\/[^/]+\//gi, '/$1/***/***/').slice(0, 120),
      protocol: '',
    };
  }
}

export function classifyStreamErrorReason(err: unknown, httpStatus?: number): string {
  if (typeof httpStatus === 'number' && httpStatus > 0) {
    if (httpStatus === 401) return 'http_401_unauthorized';
    if (httpStatus === 403) return 'http_403_blocked';
    if (httpStatus === 404) return 'http_404_offline';
    if (httpStatus === 407) return 'http_407_proxy_auth';
    if (httpStatus === 410) return 'http_410_gone';
    if (httpStatus === 429) return 'http_429_rate_limited';
    if (httpStatus === 509) return 'http_509_bandwidth_limit';
    if (httpStatus >= 500) return `http_${httpStatus}_upstream`;
    if (httpStatus >= 400) return `http_${httpStatus}`;
  }
  const message =
    err instanceof Error
      ? `${err.name}: ${err.message} ${err.cause instanceof Error ? err.cause.message : String(err.cause || '')}`
      : String(err || '');
  const lower = message.toLowerCase();
  if (/abort|timeout|timed out|etimedout|headers_timeout|und_err_headers_timeout|und_err_connect_timeout/.test(lower)) {
    return 'timeout';
  }
  if (/enotfound|eai_again|could not resolve|failed to resolve/.test(lower)) {
    return 'dns_error';
  }
  if (/econnrefused|connection refused/.test(lower)) {
    return 'connection_refused';
  }
  if (/econnreset|socket hang up|und_err_socket|closed/.test(lower)) {
    return 'connection_reset';
  }
  if (/cert|ssl|tls|handshake|self_signed|unable_to_verify/.test(lower)) {
    return 'tls_error';
  }
  if (/nosignal|offline placeholder/.test(lower)) {
    return 'nosignal_placeholder';
  }
  if (/not m3u8|invalid_manifest|html/.test(lower)) {
    return 'invalid_manifest_html';
  }
  return 'network_error';
}

export function findDisguisedTsOffset(buf: Buffer): number {
  if (!buf || buf.length < 380) return 0;
  // Already starts with MPEG-TS sync byte pattern
  if (buf[0] === 0x47 && buf[188] === 0x47) return 0;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isGif = buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38;
  const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isBmp = buf[0] === 0x42 && buf[1] === 0x4d;
  if (!isPng && !isGif && !isJpg && !isBmp) return 0;

  const limit = Math.min(buf.length - 376, 4096);
  for (let i = 4; i < limit; i++) {
    if (buf[i] === 0x47 && buf[i + 188] === 0x47 && buf[i + 376] === 0x47) {
      return i;
    }
  }
  return 0;
}

export type LiveSegmentSanitizeResult =
  | { ok: true; offset: number; kind: 'ts' | 'fmp4' | 'id3' | 'raw' }
  | { ok: false; reason: string };

/**
 * Validates that a live HLS segment buffer is genuinely parseable MPEG-TS, fMP4, or ID3 audio
 * rather than an HTTP 200 error page (HTML/JSON/XML/M3U8/plain-text) or unaligned garbage that
 * triggers fatal HLS.js `fragParsingError`.
 */
export function sanitizeLiveSegmentPayload(
  buf: Buffer,
  options?: { isRangeRequest?: boolean }
): LiveSegmentSanitizeResult {
  if (!buf || buf.length === 0) {
    return { ok: false, reason: 'empty_segment_body' };
  }

  // Range sub-requests can start mid-segment; only check obvious text/HTML error wrappers.
  const probeLen = Math.min(buf.length, 96);
  const headText = buf.subarray(0, probeLen).toString('utf8').trimStart();
  if (/^(<!doctype|<html\b|<head\b|<body\b|nosignal\b)/i.test(headText)) {
    return { ok: false, reason: 'invalid_segment_html' };
  }
  if (/^(#EXTM3U\b|<\?xml\b|\{\s*"(?:error|status|message|code)"\s*:)/i.test(headText)) {
    return { ok: false, reason: 'invalid_segment_text_payload' };
  }

  if (options?.isRangeRequest) {
    return { ok: true, offset: 0, kind: 'raw' };
  }

  // Valid fMP4 / CMAF box header (ftyp, styp, moof, sidx, emsg, prft)
  if (buf.length >= 8) {
    const boxType = buf.subarray(4, 8).toString('ascii');
    if (
      boxType === 'ftyp' ||
      boxType === 'styp' ||
      boxType === 'moof' ||
      boxType === 'sidx' ||
      boxType === 'emsg' ||
      boxType === 'prft'
    ) {
      return { ok: true, offset: 0, kind: 'fmp4' };
    }
  }

  // Valid ID3 / AAC ADTS packed audio segment
  if (
    (buf.length >= 3 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) ||
    (buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xf6) === 0xf0)
  ) {
    return { ok: true, offset: 0, kind: 'id3' };
  }

  // Standard MPEG-TS aligned at byte 0
  if (buf[0] === 0x47 && (buf.length < 189 || buf[188] === 0x47)) {
    return { ok: true, offset: 0, kind: 'ts' };
  }

  // Disguised image wrapper (PNG/GIF/JPG/BMP + MPEG-TS)
  const disguisedOff = findDisguisedTsOffset(buf);
  if (disguisedOff > 0) {
    return { ok: true, offset: disguisedOff, kind: 'ts' };
  }

  // Generic misaligned MPEG-TS recovery: scan first 4 KB for 3 consecutive 0x47 sync bytes spaced 188B apart
  if (buf.length >= 564) {
    const limit = Math.min(buf.length - 376, 4096);
    for (let i = 1; i < limit; i++) {
      if (buf[i] === 0x47 && buf[i + 188] === 0x47 && buf[i + 376] === 0x47) {
        return { ok: true, offset: i, kind: 'ts' };
      }
    }
    return { ok: false, reason: 'invalid_segment_no_ts_sync' };
  }

  // Small non-aligned payload (<564 bytes) with no TS sync byte at 0 is not a playable live segment
  if (buf.length < 188 || buf[0] !== 0x47) {
    return { ok: false, reason: 'invalid_segment_truncated' };
  }

  return { ok: true, offset: 0, kind: 'ts' };
}
