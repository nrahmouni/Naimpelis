import crypto from 'crypto';
import { spawnSync } from 'child_process';
import type express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';

const RUNTIME_BIN_DIR = path.join(os.tmpdir(), 'riffan-bin');
const RUNTIME_FFMPEG_PATH = path.join(RUNTIME_BIN_DIR, 'ffmpeg');
const RUNTIME_FFPROBE_PATH = path.join(RUNTIME_BIN_DIR, 'ffprobe');
const GITHUB_FFMPEG_GZ =
  process.arch === 'arm64'
    ? 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-linux-arm64.gz'
    : 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-linux-x64.gz';
const NPM_FFMPEG_TGZ = 'https://registry.npmjs.org/@ffmpeg-installer/linux-x64/-/linux-x64-4.1.0.tgz';
const NPM_FFPROBE_TGZ = 'https://registry.npmjs.org/@ffprobe-installer/linux-x64/-/linux-x64-5.2.0.tgz';

function ensureExecutable(binPath: string): void {
  try {
    fs.chmodSync(binPath, 0o755);
  } catch {
    // ignore permission error on read-only mounts
  }
}

function isRunnableBinary(binPath: string): boolean {
  if (!binPath) return false;
  if (binPath.includes('/') && !fs.existsSync(binPath)) return false;
  try {
    const res = spawnSync(binPath, ['-version'], { stdio: 'ignore', timeout: 3000 });
    return res.status === 0;
  } catch {
    return false;
  }
}

function resolveFfmpegBin(): string {
  const candidates: string[] = [];
  const envBin = String(process.env.FFMPEG_PATH || '').trim();
  if (envBin) candidates.push(envBin);
  candidates.push('/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', RUNTIME_FFMPEG_PATH, 'ffmpeg');

  for (const bin of candidates) {
    if (isRunnableBinary(bin)) return bin;
  }
  return 'ffmpeg';
}

export let FFMPEG_BIN: string = resolveFfmpegBin();

function resolveFfprobeBin(): string {
  const candidates: string[] = [];
  const envBin = String(process.env.FFPROBE_PATH || '').trim();
  if (envBin) candidates.push(envBin);
  candidates.push('/usr/bin/ffprobe', '/usr/local/bin/ffprobe', RUNTIME_FFPROBE_PATH);
  const siblingProbe = FFMPEG_BIN.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1');
  if (siblingProbe && siblingProbe !== FFMPEG_BIN) candidates.push(siblingProbe);
  candidates.push('ffprobe');

  for (const bin of candidates) {
    if (isRunnableBinary(bin)) return bin;
  }
  return 'ffprobe';
}

export let FFPROBE_BIN: string = resolveFfprobeBin();

function extractSingleTarEntry(tarBuf: Buffer, entryName: string): Buffer | null {
  let offset = 0;
  while (offset + 512 <= tarBuf.length) {
    const header = tarBuf.subarray(offset, offset + 512);
    const nameRaw = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    if (!nameRaw) break;
    const prefixRaw = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const fullName = prefixRaw ? `${prefixRaw}/${nameRaw}` : nameRaw;
    const sizeOctal = header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim();
    const fileSize = parseInt(sizeOctal || '0', 8) || 0;
    const dataStart = offset + 512;
    const dataEnd = dataStart + fileSize;
    if (fullName === entryName && fileSize > 1024 && dataEnd <= tarBuf.length) {
      return tarBuf.subarray(dataStart, dataEnd);
    }
    offset = dataStart + Math.ceil(fileSize / 512) * 512;
  }
  return null;
}

async function downloadGunzipBinary(gzUrl: string, destPath: string): Promise<boolean> {
  try {
    await fs.promises.mkdir(path.dirname(destPath), { recursive: true });
    const resp = await fetch(gzUrl, { redirect: 'follow', signal: AbortSignal.timeout(45_000) });
    if (!resp.ok) return false;
    const compressed = Buffer.from(await resp.arrayBuffer());
    const binBuf = zlib.gunzipSync(compressed);
    if (!binBuf || binBuf.length < 1_000_000) return false;
    const tmpPath = `${destPath}.tmp-${process.pid}`;
    await fs.promises.writeFile(tmpPath, binBuf);
    ensureExecutable(tmpPath);
    await fs.promises.rename(tmpPath, destPath);
    return isRunnableBinary(destPath);
  } catch {
    return false;
  }
}

async function downloadAndUnpackBinary(tgzUrl: string, tarEntry: string, destPath: string): Promise<boolean> {
  try {
    await fs.promises.mkdir(path.dirname(destPath), { recursive: true });
    const resp = await fetch(tgzUrl, { signal: AbortSignal.timeout(35_000) });
    if (!resp.ok) return false;
    const compressed = Buffer.from(await resp.arrayBuffer());
    const tarBuf = zlib.gunzipSync(compressed);
    const binBuf = extractSingleTarEntry(tarBuf, tarEntry);
    if (!binBuf) return false;
    const tmpPath = `${destPath}.tmp-${process.pid}`;
    await fs.promises.writeFile(tmpPath, binBuf);
    ensureExecutable(tmpPath);
    await fs.promises.rename(tmpPath, destPath);
    return isRunnableBinary(destPath);
  } catch {
    return false;
  }
}

let inflightBootstrap: Promise<{ ffmpeg: string; ffprobe: string }> | null = null;

export async function ensureRuntimeFfmpegBinaries(): Promise<{ ffmpeg: string; ffprobe: string }> {
  const hasFfmpeg = FFMPEG_BIN.includes('/') && fs.existsSync(FFMPEG_BIN);
  const hasFfprobe = FFPROBE_BIN.includes('/') && fs.existsSync(FFPROBE_BIN);
  if (hasFfmpeg && hasFfprobe) {
    return { ffmpeg: FFMPEG_BIN, ffprobe: FFPROBE_BIN };
  }
  if (!inflightBootstrap) {
    inflightBootstrap = (async () => {
      if (!FFMPEG_BIN.includes('/') || !fs.existsSync(FFMPEG_BIN)) {
        const modernOk = await downloadGunzipBinary(GITHUB_FFMPEG_GZ, RUNTIME_FFMPEG_PATH);
        if (modernOk) {
          FFMPEG_BIN = RUNTIME_FFMPEG_PATH;
        } else if (await downloadAndUnpackBinary(NPM_FFMPEG_TGZ, 'package/ffmpeg', RUNTIME_FFMPEG_PATH)) {
          FFMPEG_BIN = RUNTIME_FFMPEG_PATH;
        }
      }
      if (!FFPROBE_BIN.includes('/') || !fs.existsSync(FFPROBE_BIN)) {
        if (await downloadAndUnpackBinary(NPM_FFPROBE_TGZ, 'package/ffprobe', RUNTIME_FFPROBE_PATH)) {
          FFPROBE_BIN = RUNTIME_FFPROBE_PATH;
        }
      }
      return { ffmpeg: FFMPEG_BIN, ffprobe: FFPROBE_BIN };
    })().finally(() => {
      inflightBootstrap = null;
    });
  }
  return inflightBootstrap;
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
    'Content-Length, Content-Range, Content-Type, Accept-Ranges, X-Naim-Request-Id'
  );
  res.setHeader('X-Naim-Request-Id', reqId);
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
