/**
 * @module server/services/reelsStudioAiCreate
 * @description 100% free "Create Reel from Scratch with AI" pipeline for ReelsStudio.
 * Reuses the CineStudio free cascade (LLM / TTS / STT / stock media) and always
 * falls back to local procedural assets so a render can finish without paid APIs.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { logger } from '../utils/logger.ts';
import { escapeFfmpegFilterGraphValue } from './cineStudioWhisperService.ts';
import { cineStudioFreeCascadeChat, hasAnyFreeCascadeProvider } from './cineStudioFallbackAi.ts';
import { synthesizeFreeFallbackTts } from './cineStudioFreeTts.ts';
import { transcribeWithFreeCloudStt } from './cineStudioFreeStt.ts';
import { downloadFreesoundEffect, searchPixabayMedia } from './cineStudioFreeMedia.ts';
import {
  allocateNextReelExportFilename,
  createReelsStudioJob,
  ensureReelsWorkspace,
  patchReelsStudioJob,
  resolveSafeFileInFolder,
  type ReelsRenderJob,
} from './reelsStudioService.ts';
import {
  buildAutoTopicSystemPrompt,
  buildFallbackReelScript,
  buildProportionalCaptionCues,
  buildReelScriptSystemPrompt,
  buildTikTokAssSubtitles,
  clampReelDurationSec,
  extractJsonObject,
  groupWordsIntoTikTokCues,
  normalizeReelLanguage,
  normalizeReelStyle,
  parseAutoTopicPayload,
  parseReelScriptJson,
  pickAutoTopic,
  rebalanceSceneDurations,
  stockFootageSearchQuery,
  type ReelAiCaptionCue,
  type ReelAiCaptionWord,
  type ReelAiLanguage,
  type ReelAiMode,
  type ReelAiScene,
  type ReelAiScript,
  type ReelAiStyle,
} from '../../shared/reelsStudioAi.ts';

const execFileAsync = promisify(execFile);

const FPS = 30;
const WIDTH = 1080;
const HEIGHT = 1920;
const USER_AGENT = 'RiffanTV-ReelsStudio/1.0 (free educational media; +https://riffantv.duckdns.org)';

export interface StartAiReelInput {
  mode?: ReelAiMode;
  prompt?: string;
  language?: string;
  style?: string;
  durationSec?: number;
  voice?: string;
}

export interface AiReelCapabilities {
  freeOnly: true;
  llmCascade: boolean;
  cloudflareImages: boolean;
  speechifyTts: boolean;
  groqWhisper: boolean;
  freesound: boolean;
  pixabay: boolean;
  edgeTts: true;
  proceduralFallback: true;
}

export interface ComposeAiReelInput {
  sceneImagePaths: string[];
  sceneVideoPaths?: Array<string | undefined>;
  sceneDurationsSec: number[];
  voicePath: string;
  sfxPath?: string;
  assPath: string;
  outputPath: string;
  workDir: string;
  fps?: number;
}

function env(name: string): string {
  return process.env[name]?.trim() || '';
}

export function getAiReelCapabilities(): AiReelCapabilities {
  return {
    freeOnly: true,
    llmCascade: hasAnyFreeCascadeProvider(),
    cloudflareImages: Boolean(env('CLOUDFLARE_ACCOUNT_ID') && env('CLOUDFLARE_API_TOKEN')),
    speechifyTts: Boolean(env('SPEECHIFY_API_KEY')),
    groqWhisper: Boolean(env('GROQ_API_KEY')),
    freesound: Boolean(env('FREESOUND_API_KEY')),
    pixabay: Boolean(env('PIXABAY_API_KEY')),
    edgeTts: true,
    proceduralFallback: true,
  };
}

async function resolveBin(candidates: Array<string | undefined>, versionFlag = '-version'): Promise<string | null> {
  for (const bin of candidates.filter(Boolean) as string[]) {
    try {
      await execFileAsync(bin, [versionFlag], { timeout: 3_000 });
      return bin;
    } catch {
      // try next
    }
  }
  return null;
}

export async function resolveAiReelFfmpegBin(): Promise<string | null> {
  return resolveBin([process.env.FFMPEG_PATH, '/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', 'ffmpeg']);
}

export async function resolveAiReelFfprobeBin(): Promise<string | null> {
  return resolveBin([process.env.FFPROBE_PATH, '/usr/bin/ffprobe', '/usr/local/bin/ffprobe', 'ffprobe']);
}

export function runFfmpeg(ffmpegBin: string, args: string[], timeoutMs = 180_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegBin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderrTail = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('FFmpeg superó el tiempo máximo de render.'));
    }, timeoutMs);
    child.stderr?.on('data', (chunk: Buffer) => {
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-6000);
    });
    child.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else {
        const useful = stderrTail
          .split('\n')
          .filter((line) => /error|invalid|failed|unable|no such|not found|Conversion failed/i.test(line))
          .slice(-6)
          .join(' | ');
        reject(new Error(`FFmpeg salió con código ${code}: ${useful || stderrTail.slice(-400)}`));
      }
    });
  });
}

export async function probeAiReelMedia(filePath: string): Promise<{
  durationSec: number;
  width: number;
  height: number;
  videoCodec: string;
  audioCodec: string;
  hasVideo: boolean;
  hasAudio: boolean;
} | null> {
  const ffprobe = await resolveAiReelFfprobeBin();
  if (!ffprobe) return null;
  try {
    const { stdout } = await execFileAsync(
      ffprobe,
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { timeout: 8_000 }
    );
    const parsed = JSON.parse(stdout || '{}');
    const streams: Array<Record<string, unknown>> = Array.isArray(parsed.streams) ? parsed.streams : [];
    const video = streams.find((s) => s.codec_type === 'video');
    const audio = streams.find((s) => s.codec_type === 'audio');
    const durationSec = Number(parsed.format?.duration || video?.duration || audio?.duration || 0);
    return {
      durationSec: Number.isFinite(durationSec) ? durationSec : 0,
      width: Number(video?.width || 0),
      height: Number(video?.height || 0),
      videoCodec: String(video?.codec_name || ''),
      audioCodec: String(audio?.codec_name || ''),
      hasVideo: Boolean(video),
      hasAudio: Boolean(audio),
    };
  } catch {
    return null;
  }
}

async function fetchBuffer(url: string, timeoutMs = 12_000): Promise<Buffer | null> {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'image/*,*/*' },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return null;
    }
    const buf = Buffer.from(await response.arrayBuffer());
    return buf.length > 1024 ? buf : null;
  } catch {
    return null;
  }
}

export function decodeCloudflareImagePayload(contentType: string, body: Buffer): Buffer | null {
  const type = contentType.toLowerCase();
  if (type.startsWith('image/') && body.length > 256) return body;
  const asText = body.toString('utf8').trim();
  if (!asText.startsWith('{') && !asText.startsWith('[')) {
    if (body.length > 256 && body[0] === 0x89 && body[1] === 0x50) return body;
    if (body.length > 256 && body[0] === 0xff && body[1] === 0xd8) return body;
    return null;
  }
  try {
    const json = JSON.parse(asText) as {
      result?: { image?: string } | string;
      image?: string;
    };
    const raw =
      (typeof json.result === 'string' ? json.result : json.result?.image) || json.image || '';
    const b64 = String(raw).replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    if (!b64) return null;
    const decoded = Buffer.from(b64, 'base64');
    return decoded.length > 256 ? decoded : null;
  } catch {
    return null;
  }
}

async function generateCloudflareSceneImage(prompt: string, outPath: string): Promise<boolean> {
  const account = env('CLOUDFLARE_ACCOUNT_ID');
  const token = env('CLOUDFLARE_API_TOKEN');
  if (!account || !token) return false;
  const models = ['@cf/black-forest-labs/flux-1-schnell', '@cf/bytedance/stable-diffusion-xl-lightning'];
  for (const model of models) {
    try {
      const response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/run/${model}`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt, steps: 4 }),
          signal: AbortSignal.timeout(45_000),
        }
      );
      const buf = Buffer.from(await response.arrayBuffer());
      if (!response.ok) {
        logger.info({ status: response.status, model }, 'reels_ai_cloudflare_image_failed');
        continue;
      }
      const image = decodeCloudflareImagePayload(response.headers.get('content-type') || '', buf);
      if (!image) continue;
      await fsp.writeFile(outPath, image);
      return true;
    } catch (err) {
      logger.info(
        { model, reason: err instanceof Error ? err.message.slice(0, 120) : 'cf_image_error' },
        'reels_ai_cloudflare_image_failed'
      );
    }
  }
  return false;
}

const UNSAFE_STOCK_RE =
  /(ejaculat|porn|xxx|nude|naked|erotic|sexual|\bsex\b|penis|vagina|rape|gore|corpse|suicide|nsfw)/i;

export function isSafeStockHit(title: string, url: string): boolean {
  return !UNSAFE_STOCK_RE.test(`${title} ${url}`);
}

async function searchWikimediaVideosOnce(query: string): Promise<Array<{ url: string; mime: string; size: number }>> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const qs = new URLSearchParams({
        action: 'query',
        generator: 'search',
        gsrsearch: `filetype:video ${query}`.trim(),
        gsrnamespace: '6',
        gsrlimit: '10',
        prop: 'imageinfo',
        iiprop: 'url|mime|size',
        format: 'json',
        origin: '*',
      });
      const response = await fetch(`https://commons.wikimedia.org/w/api.php?${qs.toString()}`, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) continue;
      const json = (await response.json()) as {
        query?: {
          pages?: Record<string, { title?: string; imageinfo?: Array<{ url?: string; mime?: string; size?: number }> }>;
        };
      };
      const queryWords = query
        .toLowerCase()
        .split(/\s+/)
        .filter((word) => word.length > 3);
      const hits = Object.values(json.query?.pages || [])
        .flatMap((page) => {
          const info = page.imageinfo?.[0];
          const mime = String(info?.mime || '');
          const url = String(info?.url || '').split('?')[0];
          const size = Number(info?.size || 0);
          const title = String(page.title || '');
          if (!url || !mime.startsWith('video/')) return [];
          if (size > 28_000_000) return [];
          if (!isSafeStockHit(title, url)) return [];
          const haystack = `${title} ${url}`.toLowerCase();
          const score = queryWords.filter((word) => haystack.includes(word)).length;
          if (queryWords.length > 0 && score === 0) return [];
          return [{ url, mime, size, score }];
        })
        .sort((a, b) => b.score - a.score)
        .map(({ url, mime, size }) => ({ url, mime, size }));
      if (hits.length > 0) return hits;
    } catch {
      // retry once
    }
  }
  return [];
}

export async function searchWikimediaVideos(query: string): Promise<Array<{ url: string; mime: string; size: number }>> {
  const words = query.split(/\s+/).filter(Boolean);
  const attempts = [query, words.slice(0, 2).join(' '), words[0] || ''].filter(
    (value, index, all) => value && all.indexOf(value) === index
  );
  for (const attempt of attempts) {
    const hits = await searchWikimediaVideosOnce(attempt);
    if (hits.length > 0) return hits;
  }
  return [];
}

async function searchPexelsVideos(query: string): Promise<string[]> {
  const key = env('PEXELS_API_KEY');
  if (!key) return [];
  try {
    const qs = new URLSearchParams({ query, orientation: 'portrait', per_page: '5' });
    const response = await fetch(`https://api.pexels.com/videos/search?${qs.toString()}`, {
      headers: { Authorization: key, 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return [];
    const json = (await response.json()) as {
      videos?: Array<{ video_files?: Array<{ link?: string; width?: number; height?: number }> }>;
    };
    return (json.videos || []).flatMap((video) => {
      const files = [...(video.video_files || [])].sort(
        (a, b) => Number(b.height || 0) - Number(a.height || 0)
      );
      const best = files.find((file) => file.link && Number(file.height || 0) >= 720) || files[0];
      return best?.link ? [best.link] : [];
    });
  } catch {
    return [];
  }
}

async function downloadStockSceneVideo(query: string, outPath: string): Promise<boolean> {
  if (process.env.VITEST) return false;
  const pexels = await searchPexelsVideos(query);
  const pixabay = await searchPixabayMedia({ query, kind: 'video' }).catch(() => []);
  const commons = await searchWikimediaVideos(query);
  const candidates = [...pexels, ...pixabay.map((hit) => hit.url), ...commons.map((hit) => hit.url)].filter((url) =>
    isSafeStockHit('', url)
  );
  for (const url of candidates) {
    try {
      let response: Response | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        response = await fetch(url, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'video/*,*/*' },
          redirect: 'follow',
          signal: AbortSignal.timeout(20_000),
        });
        if (response.status !== 429) break;
        await response.body?.cancel().catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
      }
      if (!response?.ok) {
        await response?.body?.cancel().catch(() => {});
        continue;
      }
      const length = Number(response.headers.get('content-length') || 0);
      if (length > 28_000_000) {
        await response.body?.cancel().catch(() => {});
        continue;
      }
      const buf = Buffer.from(await response.arrayBuffer());
      if (buf.length < 400_000 || buf.length > 28_000_000) continue;
      await fsp.writeFile(outPath, buf);
      const meta = await probeAiReelMedia(outPath);
      if (!meta?.hasVideo || meta.durationSec < 1.4 || meta.width < 480 || meta.height < 480) {
        await fsp.rm(outPath, { force: true }).catch(() => {});
        continue;
      }
      return true;
    } catch {
      // try next candidate
    }
  }
  return false;
}

async function searchWikimediaImage(query: string): Promise<string | null> {
  try {
    const qs = new URLSearchParams({
      action: 'query',
      generator: 'search',
      gsrsearch: query,
      gsrnamespace: '6',
      gsrlimit: '6',
      prop: 'imageinfo',
      iiprop: 'url|mime',
      iiurlwidth: '1280',
      format: 'json',
      origin: '*',
    });
    const response = await fetch(`https://commons.wikimedia.org/w/api.php?${qs.toString()}`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    const json = (await response.json()) as {
      query?: { pages?: Record<string, { imageinfo?: Array<{ thumburl?: string; url?: string; mime?: string }> }> };
    };
    const pages = Object.values(json.query?.pages || {});
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      const mime = String(info?.mime || '');
      if (!mime.startsWith('image/') || mime.includes('svg')) continue;
      const url = info?.thumburl || info?.url;
      if (url) return url;
    }
  } catch {
    return null;
  }
  return null;
}

async function searchOpenverseImage(query: string): Promise<string | null> {
  try {
    const qs = new URLSearchParams({ q: query, page_size: '6', license_type: 'commercial' });
    const response = await fetch(`https://api.openverse.org/v1/images/?${qs.toString()}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    const json = (await response.json()) as { results?: Array<{ url?: string; thumbnail?: string }> };
    for (const hit of json.results || []) {
      const url = hit.url || hit.thumbnail;
      if (url) return url;
    }
  } catch {
    return null;
  }
  return null;
}

async function downloadStockSceneImage(query: string, outPath: string): Promise<boolean> {
  if (process.env.VITEST) return false;
  const pixabay = await searchPixabayMedia({ query, kind: 'image' }).catch(() => []);
  const candidates = [
    pixabay[0]?.url,
    await searchWikimediaImage(query),
    await searchOpenverseImage(query),
  ].filter(Boolean) as string[];
  for (const url of candidates) {
    const buf = await fetchBuffer(url);
    if (!buf) continue;
    await fsp.writeFile(outPath, buf);
    return true;
  }
  return false;
}

const SCENE_PALETTES = [
  ['0x140c24', '0xff4d6d'],
  ['0x071824', '0x3dd6c6'],
  ['0x1a1020', '0xffb703'],
  ['0x10141f', '0x7c5cff'],
  ['0x1b0f14', '0xff7a59'],
  ['0x0c1a14', '0x80ed99'],
  ['0x16120a', '0xf4a261'],
  ['0x0d1321', '0x4cc9f0'],
];

export async function renderProceduralSceneImage(opts: {
  ffmpegBin: string;
  outPath: string;
  title: string;
  sceneIndex: number;
}): Promise<void> {
  const [c0, c1] = SCENE_PALETTES[opts.sceneIndex % SCENE_PALETTES.length];
  const safeTitle = opts.title.replace(/[:\\']/g, ' ').slice(0, 28);
  const font = fs.existsSync('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf')
    ? '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
    : '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf';
  await runFfmpeg(opts.ffmpegBin, [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `gradients=s=${WIDTH}x${HEIGHT}:c0=${c0}:c1=${c1}:x0=0:y0=0:x1=${WIDTH}:y1=${HEIGHT}:nb_colors=2`,
    '-vf',
    `drawbox=x=0:y=0:w=${WIDTH}:h=${HEIGHT}:color=black@0.18:t=fill,drawtext=fontfile=${font}:text='${safeTitle}':fontcolor=white:fontsize=64:borderw=4:bordercolor=black@0.7:x=(w-text_w)/2:y=(h-text_h)/2-80`,
    '-frames:v',
    '1',
    opts.outPath,
  ]);
}

async function normalizeSceneImage(ffmpegBin: string, inputPath: string, outputPath: string): Promise<void> {
  await runFfmpeg(ffmpegBin, [
    '-y',
    '-i',
    inputPath,
    '-vf',
    `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT},setsar=1`,
    '-frames:v',
    '1',
    outputPath,
  ]);
}

function kenBurnsFilter(durationSec: number, variant: number): string {
  const dur = Math.max(1.2, durationSec).toFixed(2);
  const xExpr =
    variant % 4 === 0
      ? `(in_w-out_w)/2`
      : variant % 4 === 1
        ? `(in_w-out_w)*t/${dur}`
        : variant % 4 === 2
          ? `(in_w-out_w)/2`
          : `(in_w-out_w)*(1-t/${dur})`;
  const yExpr = variant % 2 === 0 ? `(in_h-out_h)*t/${dur}` : `(in_h-out_h)*(1-t/${dur})`;
  return [
    `scale=1350:2400:force_original_aspect_ratio=increase`,
    `crop=1350:2400`,
    `crop=${WIDTH}:${HEIGHT}:x='${xExpr}':y='${yExpr}'`,
    `fps=${FPS}`,
    'setsar=1',
    'eq=contrast=1.06:saturation=1.08',
    'format=yuv420p',
  ].join(',');
}

async function renderStockVideoClip(opts: {
  ffmpegBin: string;
  videoPath: string;
  outPath: string;
  durationSec: number;
}): Promise<void> {
  const fadeOutStart = Math.max(0.05, opts.durationSec - 0.12);
  await runFfmpeg(opts.ffmpegBin, [
    '-y',
    '-stream_loop',
    '-1',
    '-i',
    opts.videoPath,
    '-t',
    opts.durationSec.toFixed(2),
    '-vf',
    `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT},fps=${FPS},setsar=1,eq=contrast=1.05:saturation=1.08,fade=t=in:st=0:d=0.08,fade=t=out:st=${fadeOutStart.toFixed(2)}:d=0.10,format=yuv420p`,
    '-an',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    opts.outPath,
  ]);
}

async function renderKenBurnsClip(opts: {
  ffmpegBin: string;
  imagePath: string;
  outPath: string;
  durationSec: number;
  variant: number;
}): Promise<void> {
  const frames = Math.max(FPS, Math.round(opts.durationSec * FPS));
  const fadeOutStart = Math.max(0.05, opts.durationSec - 0.12);
  await runFfmpeg(opts.ffmpegBin, [
    '-y',
    '-loop',
    '1',
    '-i',
    opts.imagePath,
    '-vf',
    `${kenBurnsFilter(opts.durationSec, opts.variant)},fade=t=in:st=0:d=0.10,fade=t=out:st=${fadeOutStart.toFixed(2)}:d=0.12`,
    '-frames:v',
    String(frames),
    '-r',
    String(FPS),
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    '-an',
    opts.outPath,
  ]);
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} superó ${timeoutMs} ms`)), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function synthesizeEdgeTts(text: string, voice: string, outPath: string): Promise<ReelAiCaptionWord[]> {
  const { Communicate } = await import('edge-tts-universal');
  const comm = new Communicate(text, { voice: voice || 'es-ES-AlvaroNeural', connectionTimeout: 8_000 });
  const audioBufs: Buffer[] = [];
  const words: ReelAiCaptionWord[] = [];
  for await (const chunk of comm.stream()) {
    if (chunk.type === 'audio' && chunk.data) audioBufs.push(Buffer.from(chunk.data));
    else if (chunk.type === 'WordBoundary' && chunk.text) {
      const startSec = Number(chunk.offset || 0) / 10_000_000;
      const durSec = Math.max(0.12, Number(chunk.duration || 0) / 10_000_000);
      words.push({ word: String(chunk.text).trim(), startSec, endSec: startSec + durSec });
    }
  }
  if (audioBufs.length === 0) throw new Error('Edge TTS no devolvió audio.');
  await fsp.writeFile(outPath, Buffer.concat(audioBufs));
  return words;
}

async function synthesizeFliteTts(text: string, outPath: string, workDir: string): Promise<void> {
  const ffmpegBin = await resolveAiReelFfmpegBin();
  if (!ffmpegBin) throw new Error('FFmpeg no está instalado para el TTS local de respaldo.');
  const textPath = path.join(workDir, 'flite_script.txt');
  const clean = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s.,!?;:'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  await fsp.writeFile(textPath, clean || 'Reel generado con inteligencia artificial gratuita.', 'utf8');
  await runFfmpeg(ffmpegBin, ['-y', '-f', 'lavfi', '-i', `flite=textfile=${textPath}:voice=slt`, outPath], 30_000);
}

async function synthesizeVoiceover(opts: {
  text: string;
  voice: string;
  outPath: string;
  workDir: string;
}): Promise<{ provider: string; words: ReelAiCaptionWord[] }> {
  try {
    const free = await withTimeout(
      synthesizeFreeFallbackTts({ text: opts.text, voiceId: opts.voice }),
      22_000,
      'TTS gratuito'
    );
    if (free?.audioBuffer?.length) {
      await fsp.writeFile(opts.outPath, free.audioBuffer);
      return { provider: free.provider, words: [] };
    }
  } catch (err) {
    logger.info({ reason: err instanceof Error ? err.message.slice(0, 120) : 'tts_free_failed' }, 'reels_ai_tts_failover');
  }
  try {
    const words = await withTimeout(synthesizeEdgeTts(opts.text, opts.voice, opts.outPath), 18_000, 'Edge TTS');
    return { provider: 'edge_tts', words };
  } catch (err) {
    logger.info({ reason: err instanceof Error ? err.message.slice(0, 120) : 'edge_tts_failed' }, 'reels_ai_tts_failover');
  }
  await synthesizeFliteTts(opts.text, opts.outPath, opts.workDir);
  return { provider: 'flite_local', words: [] };
}

async function transcribeVoiceover(opts: {
  ffmpegBin: string;
  audioPath: string;
  workDir: string;
  language: ReelAiLanguage;
  fallbackWords: ReelAiCaptionWord[];
  scriptText: string;
  durationSec: number;
}): Promise<{ cues: ReelAiCaptionCue[]; source: string }> {
  const wavPath = path.join(opts.workDir, 'voice_16k.wav');
  try {
    await runFfmpeg(opts.ffmpegBin, ['-y', '-i', opts.audioPath, '-ac', '1', '-ar', '16000', wavPath], 30_000);
    const cloud = await transcribeWithFreeCloudStt({ wavPath, language: opts.language }).catch(() => null);
    if (cloud?.ok && cloud.words.length > 0) {
      return {
        cues: groupWordsIntoTikTokCues(
          cloud.words.map((w) => ({ word: w.text, startSec: w.startSec, endSec: w.endSec })),
          3
        ),
        source: cloud.provider,
      };
    }
  } catch {
    // fall through
  }
  if (opts.fallbackWords.length > 0) {
    return { cues: groupWordsIntoTikTokCues(opts.fallbackWords, 3), source: 'tts_word_boundary' };
  }
  return { cues: buildProportionalCaptionCues(opts.scriptText, opts.durationSec), source: 'script_proportional' };
}

async function generateAmbientBed(ffmpegBin: string, workDir: string, durationSec: number): Promise<string> {
  const outPath = path.join(workDir, 'ambient_bed.wav');
  await runFfmpeg(ffmpegBin, [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `aevalsrc=0.035*sin(2*PI*110*t)+0.025*sin(2*PI*164.81*t)+0.018*sin(2*PI*220*t):s=48000:d=${Math.max(4, durationSec).toFixed(2)}`,
    outPath,
  ]);
  return outPath;
}

async function maybeDownloadAmbience(workDir: string): Promise<string | undefined> {
  if (process.env.VITEST) return undefined;
  const outPath = path.join(workDir, 'ambience.mp3');
  const queries = ['soft cinematic ambience', 'subtle whoosh', 'calm background pad'];
  for (const query of queries) {
    const ok = await downloadFreesoundEffect({ query, outputPath: outPath }).catch(() => false);
    if (ok && fs.existsSync(outPath)) return outPath;
  }
  return undefined;
}

export async function composeAiReelMp4(input: ComposeAiReelInput): Promise<void> {
  const ffmpegBin = await resolveAiReelFfmpegBin();
  if (!ffmpegBin) throw new Error('FFmpeg no está instalado en el servidor.');
  const fps = input.fps || FPS;
  const clipPaths: string[] = [];
  for (let i = 0; i < input.sceneImagePaths.length; i++) {
    const clipPath = path.join(input.workDir, `scene_${String(i + 1).padStart(2, '0')}.mp4`);
    const videoPath = input.sceneVideoPaths?.[i];
    if (videoPath && fs.existsSync(videoPath)) {
      try {
        await renderStockVideoClip({
          ffmpegBin,
          videoPath,
          outPath: clipPath,
          durationSec: Math.max(1.2, input.sceneDurationsSec[i] || 3),
        });
        clipPaths.push(clipPath);
        continue;
      } catch {
        // Fall back to the still image if the stock clip cannot be decoded.
      }
    }
    await renderKenBurnsClip({
      ffmpegBin,
      imagePath: input.sceneImagePaths[i],
      outPath: clipPath,
      durationSec: Math.max(1.2, input.sceneDurationsSec[i] || 3),
      variant: i,
    });
    clipPaths.push(clipPath);
  }
  const concatList = path.join(input.workDir, 'concat.txt');
  await fsp.writeFile(
    concatList,
    clipPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n') + '\n',
    'utf8'
  );
  const silentVideo = path.join(input.workDir, 'video_silent.mp4');
  await runFfmpeg(ffmpegBin, ['-y', '-f', 'concat', '-safe', '0', '-i', concatList, '-c', 'copy', silentVideo]);

  const voiceMeta = await probeAiReelMedia(input.voicePath);
  const durationSec = Math.max(2, voiceMeta?.durationSec || input.sceneDurationsSec.reduce((a, b) => a + b, 0));
  const videoMeta = await probeAiReelMedia(silentVideo);
  const paddedVideo = path.join(input.workDir, 'video_padded.mp4');
  if (!videoMeta || Math.abs((videoMeta.durationSec || 0) - durationSec) > 0.18) {
    await runFfmpeg(ffmpegBin, [
      '-y',
      '-i',
      silentVideo,
      '-vf',
      `tpad=stop_mode=clone:stop_duration=2,trim=duration=${durationSec.toFixed(2)},setpts=PTS-STARTPTS,fps=${fps}`,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '20',
      '-pix_fmt',
      'yuv420p',
      '-an',
      paddedVideo,
    ]);
  } else {
    await fsp.copyFile(silentVideo, paddedVideo);
  }
  const mixedAudio = path.join(input.workDir, 'mix.m4a');
  const fadeOutStart = Math.max(0.2, durationSec - 0.18);

  if (input.sfxPath && fs.existsSync(input.sfxPath)) {
    await runFfmpeg(ffmpegBin, [
      '-y',
      '-i',
      input.voicePath,
      '-stream_loop',
      '-1',
      '-i',
      input.sfxPath,
      '-filter_complex',
      `[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,afade=t=in:st=0:d=0.08,afade=t=out:st=${fadeOutStart.toFixed(2)}:d=0.16[voice];[1:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=0.13,afade=t=in:st=0:d=0.35,afade=t=out:st=${fadeOutStart.toFixed(2)}:d=0.28[sfx];[voice][sfx]amix=inputs=2:duration=first:dropout_transition=0,alimiter=limit=0.95,aresample=48000[a]`,
      '-map',
      '[a]',
      '-t',
      durationSec.toFixed(2),
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      mixedAudio,
    ]);
  } else {
    await runFfmpeg(ffmpegBin, [
      '-y',
      '-i',
      input.voicePath,
      '-af',
      `aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,afade=t=in:st=0:d=0.08,afade=t=out:st=${fadeOutStart.toFixed(2)}:d=0.16,alimiter=limit=0.95`,
      '-t',
      durationSec.toFixed(2),
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      mixedAudio,
    ]);
  }

  const escapedAss = escapeFfmpegFilterGraphValue(input.assPath);
  const fontsDir = fs.existsSync('/usr/share/fonts/truetype/dejavu')
    ? '/usr/share/fonts/truetype/dejavu'
    : '/usr/share/fonts/truetype/liberation';
  await runFfmpeg(ffmpegBin, [
    '-y',
    '-i',
    paddedVideo,
    '-i',
    mixedAudio,
    '-vf',
    `ass='${escapedAss}':fontsdir=${escapeFfmpegFilterGraphValue(fontsDir)}`,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    '-r',
    String(fps),
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    '-movflags',
    '+faststart',
    '-t',
    durationSec.toFixed(2),
    input.outputPath,
  ]);
}

async function resolveTopicAndScript(opts: {
  mode: ReelAiMode;
  prompt: string;
  language: ReelAiLanguage;
  style: ReelAiStyle;
  durationSec: number;
  log: (line: string) => void;
}): Promise<{ script: ReelAiScript; topicSource: string; scriptSource: string }> {
  let topic = opts.prompt.trim();
  let topicSource = 'user_prompt';
  if (opts.mode === 'auto' || !topic) {
    try {
      if (!hasAnyFreeCascadeProvider()) throw new Error('no_llm');
      const result = await cineStudioFreeCascadeChat({
        messages: [
          { role: 'system', content: buildAutoTopicSystemPrompt(opts.language) },
          {
            role: 'user',
            content: `Language=${opts.language}. Style=${opts.style}. Duration=${opts.durationSec}s. Invent one viral topic.`,
          },
        ],
        maxTokens: 400,
        timeoutMs: 28_000,
        validate: (text) => {
          parseAutoTopicPayload(extractJsonObject(text), opts.language);
        },
      });
      const parsed = parseAutoTopicPayload(extractJsonObject(result.text), opts.language);
      topic = parsed.topic;
      topicSource = result.provider;
      opts.log(`Auto-tema (${result.provider}): ${topic}`);
    } catch {
      topic = pickAutoTopic(opts.language, Date.now());
      topicSource = 'fallback_topic';
      opts.log(`Auto-tema local de respaldo: ${topic}`);
    }
  }

  try {
    if (!hasAnyFreeCascadeProvider()) throw new Error('no_llm');
    const result = await cineStudioFreeCascadeChat({
      messages: [
        { role: 'system', content: buildReelScriptSystemPrompt(opts.language) },
        {
          role: 'user',
          content: `Topic: ${topic}\nLanguage: ${opts.language}\nStyle: ${opts.style}\nTarget duration: ${opts.durationSec} seconds.\nWrite the JSON script now.`,
        },
      ],
      maxTokens: 1800,
      timeoutMs: 40_000,
      validate: (text) => {
        parseReelScriptJson(text, {
          language: opts.language,
          style: opts.style,
          durationSec: opts.durationSec,
          topicHint: topic,
        });
      },
    });
    const script = parseReelScriptJson(result.text, {
      language: opts.language,
      style: opts.style,
      durationSec: opts.durationSec,
      topicHint: topic,
    });
    opts.log(`Guion generado con ${result.provider} (${script.scenes.length} escenas).`);
    return { script, topicSource, scriptSource: result.provider };
  } catch {
    const script = buildFallbackReelScript({
      topic,
      language: opts.language,
      style: opts.style,
      durationSec: opts.durationSec,
    });
    opts.log('Guion de respaldo local aplicado (sin proveedor LLM disponible).');
    return { script, topicSource, scriptSource: 'fallback_script' };
  }
}

async function materializeSceneImages(opts: {
  ffmpegBin: string;
  script: ReelAiScript;
  workDir: string;
  log: (line: string) => void;
}): Promise<{ paths: string[]; videoPaths: Array<string | undefined>; sources: string[] }> {
  const paths: string[] = [];
  const videoPaths: Array<string | undefined> = [];
  const sources: string[] = [];
  for (const scene of opts.script.scenes) {
    const rawPath = path.join(opts.workDir, `scene_${scene.id}_raw`);
    const normPath = path.join(opts.workDir, `scene_${scene.id}.png`);
    const videoPath = path.join(opts.workDir, `scene_${scene.id}_stock.mp4`);
    const footageQuery = stockFootageSearchQuery(scene.visualPrompt, opts.script.topic);
    let source = 'procedural';
    let wrote = false;
    let stockVideo: string | undefined;
    if (await downloadStockSceneVideo(footageQuery, videoPath)) {
      stockVideo = videoPath;
      source = 'stock_video';
    }
    const cfPath = `${rawPath}.png`;
    if (!stockVideo && (await generateCloudflareSceneImage(scene.visualPrompt, cfPath))) {
      wrote = true;
      source = 'cloudflare_flux';
    } else if (!stockVideo && (await downloadStockSceneImage(scene.visualPrompt || opts.script.topic, `${rawPath}.jpg`))) {
      wrote = true;
      source = 'free_stock';
    }
    try {
      if (wrote) {
        const input = fs.existsSync(cfPath) ? cfPath : `${rawPath}.jpg`;
        await normalizeSceneImage(opts.ffmpegBin, input, normPath);
      } else {
        await renderProceduralSceneImage({
          ffmpegBin: opts.ffmpegBin,
          outPath: normPath,
          title: scene.onScreenText || opts.script.title,
          sceneIndex: scene.id,
        });
      }
    } catch {
      await renderProceduralSceneImage({
        ffmpegBin: opts.ffmpegBin,
        outPath: normPath,
        title: scene.onScreenText || opts.script.title,
        sceneIndex: scene.id,
      });
      if (!stockVideo) source = 'procedural';
    }
    paths.push(normPath);
    videoPaths.push(stockVideo);
    sources.push(source);
    opts.log(`Escena ${scene.id}: visual ${source}${stockVideo ? ` (${footageQuery})` : ''}.`);
  }
  return { paths, videoPaths, sources };
}

function scaleScenesToAudio(scenes: ReelAiScene[], audioDurationSec: number): ReelAiScene[] {
  return rebalanceSceneDurations(scenes, Math.max(3, audioDurationSec));
}

export async function startAiReelCreateJob(input: StartAiReelInput): Promise<ReelsRenderJob> {
  await ensureReelsWorkspace();
  const mode: ReelAiMode = input.mode === 'auto' ? 'auto' : 'prompt';
  const prompt = String(input.prompt || '').trim();
  if (mode === 'prompt' && prompt.length < 3) {
    throw new Error('Escribe un tema o prompt, o activa el modo Auto / IA elige tema.');
  }
  const language = normalizeReelLanguage(input.language);
  const style = normalizeReelStyle(input.style);
  const durationSec = clampReelDurationSec(input.durationSec);
  const voice =
    String(input.voice || '').trim() ||
    (language === 'en' ? 'en-US-AndrewNeural' : language === 'ca' ? 'ca-ES-JoanaNeural' : 'es-ES-AlvaroNeural');

  const job = createReelsStudioJob({
    kind: 'ai',
    stage: 'Preparando creación con IA…',
    logs: ['Trabajo IA creado en cola.'],
  });

  const log = (line: string, patch?: Partial<ReelsRenderJob>) => {
    patchReelsStudioJob(job.id, patch || {}, line);
  };

  void (async () => {
    const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'reels-ai-'));
    try {
      const ffmpegBin = await resolveAiReelFfmpegBin();
      if (!ffmpegBin) throw new Error('FFmpeg no está instalado en el servidor.');

      log('1/7 · Eligiendo tema y escribiendo el guion…', {
        status: 'running',
        progress: 8,
        stage: '1/7 · Guion IA',
      });
      const { script, topicSource, scriptSource } = await resolveTopicAndScript({
        mode,
        prompt,
        language,
        style,
        durationSec,
        log: (line) => log(line),
      });
      log(`Tema: ${script.topic}`, {
        progress: 18,
        topic: script.topic,
        title: script.title,
        scriptText: script.narration,
      });

      log('2/7 · Buscando clips de stock y preparando escenas…', { progress: 24, stage: '2/7 · Footage de stock' });
      const visuals = await materializeSceneImages({
        ffmpegBin,
        script,
        workDir,
        log: (line) => log(line),
      });

      log('3/7 · Sintetizando la voz en off…', { progress: 46, stage: '3/7 · Voz en off' });
      const voicePath = path.join(workDir, 'voice.mp3');
      const tts = await synthesizeVoiceover({ text: script.narration, voice, outPath: voicePath, workDir });
      log(`Voz lista (${tts.provider}).`);
      const voiceMeta = await probeAiReelMedia(voicePath);
      const audioDurationSec = Math.max(6, Math.min(45, voiceMeta?.durationSec || script.durationSec));
      const timedScenes = scaleScenesToAudio(script.scenes, audioDurationSec);

      log('4/7 · Sincronizando subtítulos estilo TikTok…', { progress: 60, stage: '4/7 · Subtítulos' });
      const captions = await transcribeVoiceover({
        ffmpegBin,
        audioPath: voicePath,
        workDir,
        language,
        fallbackWords: tts.words,
        scriptText: script.narration,
        durationSec: audioDurationSec,
      });
      const assPath = path.join(workDir, 'captions.ass');
      await fsp.writeFile(assPath, buildTikTokAssSubtitles(captions.cues), 'utf8');
      log(`Subtítulos: ${captions.cues.length} bloques (${captions.source}).`);

      log('5/7 · Buscando ambiente / SFX gratuitos…', { progress: 70, stage: '5/7 · Audio de ambiente' });
      const remoteSfx = await maybeDownloadAmbience(workDir);
      const sfxPath = remoteSfx || (await generateAmbientBed(ffmpegBin, workDir, audioDurationSec));
      log(remoteSfx ? 'Ambiente Freesound mezclado bajo la voz.' : 'Cama musical local mezclada bajo la voz.');

      log('6/7 · Montando footage, mezcla y subtítulos…', { progress: 78, stage: '6/7 · Render FFmpeg 9:16' });
      const outputFileName = await allocateNextReelExportFilename();
      const outputFullPath = resolveSafeFileInFolder('Exportar', outputFileName);
      await composeAiReelMp4({
        sceneImagePaths: visuals.paths,
        sceneVideoPaths: visuals.videoPaths,
        sceneDurationsSec: timedScenes.map((scene) => scene.durationSec),
        voicePath,
        sfxPath,
        assPath,
        outputPath: outputFullPath,
        workDir,
      });

      const finalMeta = await probeAiReelMedia(outputFullPath);
      if (!finalMeta?.hasVideo || !finalMeta.hasAudio || finalMeta.width !== WIDTH || finalMeta.height !== HEIGHT) {
        throw new Error('El MP4 final no cumple 1080x1920 con audio y vídeo.');
      }

      patchReelsStudioJob(
        job.id,
        {
          status: 'completed',
          progress: 100,
          stage: `Completado · ${outputFileName}`,
          outputFileName,
          outputUrl: `/api/reelsstudio/files/Exportar/${encodeURIComponent(outputFileName)}`,
          subtitleCount: captions.cues.length,
          durationSec: Math.round((finalMeta.durationSec || audioDurationSec) * 10) / 10,
          topic: script.topic,
          title: script.title,
          scriptText: script.narration,
          providers: {
            topic: topicSource,
            script: scriptSource,
            visuals: [...new Set(visuals.sources)].join(','),
            tts: tts.provider,
            stt: captions.source,
            sfx: sfxPath ? 'freesound' : 'none',
          },
        },
        `Exportado ${outputFileName} (${WIDTH}x${HEIGHT}).`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error({ err, jobId: job.id }, 'reels_studio_ai_create_failed');
      patchReelsStudioJob(
        job.id,
        { status: 'failed', stage: 'Error creando el reel con IA', error: message },
        `Error: ${message}`
      );
    } finally {
      await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  })();

  return job;
}

export async function renderOfflineAiReelSmoke(opts: {
  workDir: string;
  outputPath: string;
  durationSec?: number;
}): Promise<{ outputPath: string; probe: NonNullable<Awaited<ReturnType<typeof probeAiReelMedia>>> }> {
  const ffmpegBin = await resolveAiReelFfmpegBin();
  if (!ffmpegBin) throw new Error('FFmpeg no está instalado.');
  const durationSec = Math.max(4, opts.durationSec || 6);
  const script = buildFallbackReelScript({
    topic: 'Hábitos de enfoque',
    language: 'es',
    durationSec: 20,
  });
  const sceneCount = 3;
  const sceneDur = durationSec / sceneCount;
  const images: string[] = [];
  for (let i = 0; i < sceneCount; i++) {
    const img = path.join(opts.workDir, `smoke_scene_${i + 1}.png`);
    await renderProceduralSceneImage({
      ffmpegBin,
      outPath: img,
      title: script.scenes[i]?.onScreenText || 'REEL IA',
      sceneIndex: i + 1,
    });
    images.push(img);
  }
  const voicePath = path.join(opts.workDir, 'smoke_voice.wav');
  await runFfmpeg(ffmpegBin, [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `sine=frequency=196:sample_rate=44100:duration=${durationSec.toFixed(2)}`,
    '-f',
    'lavfi',
    '-i',
    `sine=frequency=98:sample_rate=44100:duration=${durationSec.toFixed(2)}`,
    '-filter_complex',
    '[0:a]volume=0.35[a0];[1:a]volume=0.18[a1];[a0][a1]amix=inputs=2:duration=first,afade=t=in:st=0:d=0.08,afade=t=out:st=' +
      Math.max(0.2, durationSec - 0.16).toFixed(2) +
      ':d=0.14[a]',
    '-map',
    '[a]',
    voicePath,
  ]);
  const sfxPath = path.join(opts.workDir, 'smoke_sfx.wav');
  await runFfmpeg(ffmpegBin, [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `anoisesrc=color=pink:amplitude=0.04:sample_rate=44100:duration=${durationSec.toFixed(2)}`,
    sfxPath,
  ]);
  const cues = buildProportionalCaptionCues(script.narration, durationSec);
  const assPath = path.join(opts.workDir, 'smoke.ass');
  await fsp.writeFile(assPath, buildTikTokAssSubtitles(cues), 'utf8');
  await composeAiReelMp4({
    sceneImagePaths: images,
    sceneDurationsSec: Array.from({ length: sceneCount }, () => sceneDur),
    voicePath,
    sfxPath,
    assPath,
    outputPath: opts.outputPath,
    workDir: opts.workDir,
  });
  const probe = await probeAiReelMedia(opts.outputPath);
  if (!probe) throw new Error('ffprobe no pudo leer el MP4 de prueba.');
  return { outputPath: opts.outputPath, probe };
}
