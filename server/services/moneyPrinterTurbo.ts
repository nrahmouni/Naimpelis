/**
 * MoneyPrinter Turbo — 100% free short-video pipeline for RiffanTV.
 * Topic → script/keywords (free AI cascade) → Edge/free TTS → stock clips + FFmpeg assembly.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { ROOT_DIR } from '../config/env.ts';
import { logger } from '../utils/logger.ts';
import { cineStudioFreeCascadeChat, hasAnyFreeCascadeProvider } from './cineStudioFallbackAi.ts';
import { synthesizeFreeFallbackTts } from './cineStudioFreeTts.ts';
import { transcribeWithFreeCloudStt } from './cineStudioFreeStt.ts';
import { downloadFreesoundEffect, searchPixabayMedia } from './cineStudioFreeMedia.ts';
import { escapeFfmpegFilterGraphValue } from './cineStudioWhisperService.ts';
import {
  buildProportionalCaptionCues,
  groupWordsIntoTikTokCues,
  normalizeReelLanguage,
  type ReelAiCaptionCue,
  type ReelAiCaptionWord,
  type ReelAiLanguage,
} from '../../shared/reelsStudioAi.ts';
import {
  MONEY_PRINTER_FPS,
  buildAspectScaleCropFilter,
  buildFallbackMoneyPrinterScript,
  buildMoneyPrinterAssSubtitles,
  buildMoneyPrinterScriptSystemPrompt,
  clampClipPace,
  clampMoneyPrinterDuration,
  frameSizeForAspect,
  normalizeMoneyPrinterAspect,
  parseMoneyPrinterScriptJson,
  planClipSegments,
  type MoneyPrinterAspect,
  type MoneyPrinterClipPaceSec,
  type MoneyPrinterDurationSec,
  type MoneyPrinterScript,
  type MoneyPrinterSubtitlePosition,
  type MoneyPrinterSubtitleStyle,
} from '../../shared/moneyPrinterTurbo.ts';
import {
  EDGE_TTS_VOICES,
  type ReelsRenderStatus,
} from './reelsStudioService.ts';
import {
  probeAiReelMedia,
  resolveAiReelFfmpegBin,
  runFfmpeg,
} from './reelsStudioAiCreate.ts';

const USER_AGENT = 'RiffanTV-MoneyPrinterTurbo/1.0 (+https://riffantv.duckdns.org)';
const MAX_JOBS = 30;

export type MoneyPrinterJobStep =
  | 'script'
  | 'voice'
  | 'clips'
  | 'render'
  | 'ready';

export interface MoneyPrinterJob {
  id: string;
  status: ReelsRenderStatus;
  progress: number;
  step: MoneyPrinterJobStep;
  stage: string;
  logs: string[];
  topic?: string;
  title?: string;
  scriptText?: string;
  searchTerms?: string[];
  hashtags?: string[];
  outputFileName?: string;
  outputUrl?: string;
  durationSec?: number;
  subtitleCount?: number;
  error?: string;
  createdAt: string;
  updatedAt: string;
  providers?: Record<string, string>;
  cancelled?: boolean;
}

export interface GenerateScriptInput {
  topic: string;
  language?: string;
  targetDurationSec?: number;
  amdModel?: string;
}

export interface StartRenderInput {
  topic?: string;
  script: string;
  searchTerms: string[];
  title?: string;
  hashtags?: string[];
  language?: string;
  aspect?: MoneyPrinterAspect;
  durationSec?: MoneyPrinterDurationSec;
  voice?: string;
  clipPaceSec?: MoneyPrinterClipPaceSec;
  subtitlePosition?: MoneyPrinterSubtitlePosition;
  subtitleFontSize?: number;
  subtitleColor?: string;
  subtitleOutlineColor?: string;
  subtitleBox?: boolean;
  bgmEnabled?: boolean;
  bgmVolume?: number;
  amdModel?: string;
}

const jobs = new Map<string, MoneyPrinterJob>();
const activeWorkDirs = new Map<string, string>();

function env(name: string): string {
  return process.env[name]?.trim() || '';
}

export function getMoneyPrinterDataDir(): string {
  const custom = env('MONEY_PRINTER_DIR');
  if (custom) return path.resolve(custom);
  return path.resolve(ROOT_DIR, 'data', 'moneyprinter');
}

export function getMoneyPrinterExportsDir(): string {
  return path.join(getMoneyPrinterDataDir(), 'exports');
}

function ensureDirs(): void {
  fs.mkdirSync(getMoneyPrinterExportsDir(), { recursive: true });
}

function sanitizeExportName(name: string): string {
  const base = String(name || 'video.mp4').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120);
  return base.endsWith('.mp4') ? base : `${base}.mp4`;
}

export function resolveMoneyPrinterExportPath(fileName: string): string {
  ensureDirs();
  const raw = String(fileName || '');
  if (raw.includes('..') || raw.includes('/') || raw.includes('\\')) {
    throw new Error('Ruta de exportación no permitida.');
  }
  const safe = sanitizeExportName(path.basename(fileName));
  const full = path.resolve(getMoneyPrinterExportsDir(), safe);
  const root = path.resolve(getMoneyPrinterExportsDir());
  if (!full.startsWith(root + path.sep) && full !== root) {
    throw new Error('Ruta de exportación no permitida.');
  }
  return full;
}

function pruneJobs(): void {
  if (jobs.size <= MAX_JOBS) return;
  const sorted = [...jobs.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const old of sorted.slice(0, jobs.size - MAX_JOBS)) {
    jobs.delete(old.id);
  }
}

export function createMoneyPrinterJob(init: Partial<MoneyPrinterJob> = {}): MoneyPrinterJob {
  ensureDirs();
  const now = new Date().toISOString();
  const job: MoneyPrinterJob = {
    id: init.id || `mpt_${crypto.randomBytes(6).toString('hex')}`,
    status: init.status || 'queued',
    progress: init.progress ?? 0,
    step: init.step || 'script',
    stage: init.stage || 'En cola',
    logs: init.logs ? [...init.logs] : ['Trabajo MoneyPrinter creado.'],
    createdAt: init.createdAt || now,
    updatedAt: now,
    topic: init.topic,
    title: init.title,
    scriptText: init.scriptText,
    searchTerms: init.searchTerms,
    hashtags: init.hashtags,
    providers: init.providers,
  };
  jobs.set(job.id, job);
  pruneJobs();
  return job;
}

export function patchMoneyPrinterJob(
  jobId: string,
  patch: Partial<MoneyPrinterJob>,
  logLine?: string
): MoneyPrinterJob | null {
  const job = jobs.get(jobId);
  if (!job) return null;
  Object.assign(job, patch, { updatedAt: new Date().toISOString() });
  if (logLine) job.logs.push(logLine);
  return job;
}

export function listMoneyPrinterJobs(): MoneyPrinterJob[] {
  return [...jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getMoneyPrinterJob(jobId: string): MoneyPrinterJob | null {
  return jobs.get(jobId) || null;
}

async function allocateExportFilename(): Promise<string> {
  ensureDirs();
  const entries = await fsp.readdir(getMoneyPrinterExportsDir()).catch(() => [] as string[]);
  let max = 0;
  for (const name of entries) {
    const m = /^mpt_(\d+)\.mp4$/i.exec(name);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `mpt_${String(max + 1).padStart(3, '0')}.mp4`;
}

export async function generateMoneyPrinterScript(input: GenerateScriptInput): Promise<{
  script: MoneyPrinterScript;
  provider: string;
}> {
  const topic = String(input.topic || '').trim();
  if (topic.length < 3) throw new Error('Escribe un tema de al menos 3 caracteres.');
  const language = normalizeReelLanguage(input.language) as ReelAiLanguage;
  const targetDuration = clampMoneyPrinterDuration(input.targetDurationSec);

  if (!hasAnyFreeCascadeProvider()) {
    const script = buildFallbackMoneyPrinterScript({ topic, language });
    return { script, provider: 'fallback_script' };
  }

  try {
    const result = await cineStudioFreeCascadeChat({
      messages: [
        { role: 'system', content: buildMoneyPrinterScriptSystemPrompt(language) },
        {
          role: 'user',
          content: `Topic: ${topic}\nLanguage for narration: ${language}\nTarget video length: ~${targetDuration} seconds.\nReturn JSON now.`,
        },
      ],
      maxTokens: 1600,
      timeoutMs: 42_000,
      amdModel: input.amdModel,
      validate: (text) => {
        parseMoneyPrinterScriptJson(text, { language, topicHint: topic });
      },
    });
    const script = parseMoneyPrinterScriptJson(result.text, { language, topicHint: topic });
    return { script, provider: result.provider };
  } catch {
    const script = buildFallbackMoneyPrinterScript({ topic, language });
    return { script, provider: 'fallback_script' };
  }
}

async function fetchBuffer(url: string, timeoutMs = 45_000): Promise<Buffer | null> {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: '*/*' },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return null;
    const buf = Buffer.from(await response.arrayBuffer());
    return buf.length > 2048 ? buf : null;
  } catch {
    return null;
  }
}

export async function searchPexelsVideoUrl(query: string): Promise<string | null> {
  const key = env('PEXELS_API_KEY');
  if (!key || !query.trim()) return null;
  try {
    const qs = new URLSearchParams({ query: query.trim(), per_page: '8', orientation: 'portrait' });
    const response = await fetch(`https://api.pexels.com/videos/search?${qs}`, {
      headers: { Authorization: key, 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    const json = (await response.json()) as {
      videos?: Array<{ video_files?: Array<{ link?: string; quality?: string; width?: number }> }>;
    };
    for (const video of json.videos || []) {
      const files = [...(video.video_files || [])].sort((a, b) => (b.width || 0) - (a.width || 0));
      const pick = files.find((f) => f.link && (f.width || 0) >= 720) || files.find((f) => f.link);
      if (pick?.link) return pick.link;
    }
  } catch {
    return null;
  }
  return null;
}

async function searchArchiveVideoUrl(query: string): Promise<string | null> {
  try {
    const qs = new URLSearchParams({
      q: `mediatype:movies AND ${query}`,
      fl: 'identifier,title',
      rows: '5',
      output: 'json',
    });
    const response = await fetch(`https://archive.org/advancedsearch.php?${qs}`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) return null;
    const json = (await response.json()) as { response?: { docs?: Array<{ identifier?: string }> } };
    const id = json.response?.docs?.[0]?.identifier;
    if (!id) return null;
    const metaRes = await fetch(`https://archive.org/metadata/${id}`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(12_000),
    });
    if (!metaRes.ok) return null;
    const meta = (await metaRes.json()) as { files?: Array<{ name?: string; format?: string }> };
    const file = (meta.files || []).find(
      (f) =>
        f.name &&
        /\.(mp4|webm)$/i.test(f.name) &&
        !/\.(gif|thumb)/i.test(f.name) &&
        (f.format?.includes('h.264') || f.format?.includes('MPEG4') || /\.mp4$/i.test(f.name))
    );
    if (!file?.name) return null;
    return `https://archive.org/download/${id}/${encodeURIComponent(file.name)}`;
  } catch {
    return null;
  }
}

export async function resolveStockVideoUrl(query: string): Promise<{ url: string; source: string } | null> {
  if (process.env.VITEST) return null;
  const pixabay = await searchPixabayMedia({ query, kind: 'video' }).catch(() => []);
  if (pixabay[0]?.url) return { url: pixabay[0].url, source: 'pixabay' };
  const pexels = await searchPexelsVideoUrl(query);
  if (pexels) return { url: pexels, source: 'pexels' };
  const archive = await searchArchiveVideoUrl(query);
  if (archive) return { url: archive, source: 'internet_archive' };
  return null;
}

const PROCEDURAL_PALETTES = [
  ['0x140c24', '0xff4d6d'],
  ['0x071824', '0x3dd6c6'],
  ['0x1a1020', '0xffb703'],
  ['0x10141f', '0x7c5cff'],
];

export async function renderProceduralClip(opts: {
  ffmpegBin: string;
  outPath: string;
  durationSec: number;
  frame: ReturnType<typeof frameSizeForAspect>;
  variant: number;
}): Promise<void> {
  const [c0, c1] = PROCEDURAL_PALETTES[opts.variant % PROCEDURAL_PALETTES.length];
  const { width, height } = opts.frame;
  const dur = Math.max(2, opts.durationSec).toFixed(2);
  const frames = Math.max(MONEY_PRINTER_FPS, Math.round(opts.durationSec * MONEY_PRINTER_FPS));
  await runFfmpeg(opts.ffmpegBin, [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `gradients=s=${width}x${height}:c0=${c0}:c1=${c1}:duration=${dur}:rate=${MONEY_PRINTER_FPS}`,
    '-vf',
    `zoompan=z='min(1.0+0.0009*on,1.08)':d=${frames}:s=${width}x${height},format=yuv420p`,
    '-frames:v',
    String(frames),
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '22',
    '-an',
    opts.outPath,
  ]);
}

async function normalizeStockClip(opts: {
  ffmpegBin: string;
  inputPath: string;
  outPath: string;
  durationSec: number;
  frame: ReturnType<typeof frameSizeForAspect>;
}): Promise<void> {
  const crop = buildAspectScaleCropFilter(opts.frame);
  const dur = Math.max(1.5, opts.durationSec).toFixed(2);
  await runFfmpeg(opts.ffmpegBin, [
    '-y',
    '-i',
    opts.inputPath,
    '-t',
    dur,
    '-vf',
    `${crop},fps=${MONEY_PRINTER_FPS},format=yuv420p`,
    '-an',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '21',
    opts.outPath,
  ]);
}

export async function materializeStockClip(opts: {
  ffmpegBin: string;
  query: string;
  outPath: string;
  durationSec: number;
  frame: ReturnType<typeof frameSizeForAspect>;
  variant: number;
  workDir: string;
}): Promise<string> {
  const rawPath = path.join(opts.workDir, `stock_raw_${opts.variant}`);
  const hit = await resolveStockVideoUrl(opts.query);
  if (hit) {
    const ext = hit.url.includes('.webm') ? '.webm' : '.mp4';
    const buf = await fetchBuffer(hit.url);
    if (buf) {
      const downloaded = `${rawPath}${ext}`;
      await fsp.writeFile(downloaded, buf);
      try {
        await normalizeStockClip({
          ffmpegBin: opts.ffmpegBin,
          inputPath: downloaded,
          outPath: opts.outPath,
          durationSec: opts.durationSec,
          frame: opts.frame,
        });
        return hit.source;
      } catch {
        // fall through to procedural
      }
    }
  }
  await renderProceduralClip({
    ffmpegBin: opts.ffmpegBin,
    outPath: opts.outPath,
    durationSec: opts.durationSec,
    frame: opts.frame,
    variant: opts.variant,
  });
  return 'procedural';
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

async function synthesizeVoice(opts: {
  text: string;
  voice: string;
  outPath: string;
}): Promise<{ provider: string; words: ReelAiCaptionWord[] }> {
  try {
    const free = await synthesizeFreeFallbackTts({ text: opts.text, voiceId: opts.voice });
    if (free?.audioBuffer?.length) {
      await fsp.writeFile(opts.outPath, free.audioBuffer);
      return { provider: free.provider, words: [] };
    }
  } catch {
  }
  try {
    const words = await synthesizeEdgeTts(opts.text, opts.voice, opts.outPath);
    return { provider: 'edge_tts', words };
  } catch {
  }
  throw new Error('No se pudo sintetizar la voz (TTS gratuito).');
}

async function buildCaptions(opts: {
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
  }
  if (opts.fallbackWords.length > 0) {
    return { cues: groupWordsIntoTikTokCues(opts.fallbackWords, 3), source: 'tts_word_boundary' };
  }
  return { cues: buildProportionalCaptionCues(opts.scriptText, opts.durationSec), source: 'script_proportional' };
}

export async function composeMoneyPrinterMp4(opts: {
  clipPaths: string[];
  voicePath: string;
  assPath: string;
  outputPath: string;
  workDir: string;
  frame: ReturnType<typeof frameSizeForAspect>;
  bgmPath?: string;
  bgmVolume?: number;
}): Promise<void> {
  const ffmpegBin = await resolveAiReelFfmpegBin();
  if (!ffmpegBin) throw new Error('FFmpeg no está instalado.');
  const concatList = path.join(opts.workDir, 'clips_concat.txt');
  await fsp.writeFile(
    concatList,
    opts.clipPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n') + '\n',
    'utf8'
  );
  const silentVideo = path.join(opts.workDir, 'video_silent.mp4');
  await runFfmpeg(ffmpegBin, ['-y', '-f', 'concat', '-safe', '0', '-i', concatList, '-c', 'copy', silentVideo]);

  const voiceMeta = await probeAiReelMedia(opts.voicePath);
  const durationSec = Math.max(4, voiceMeta?.durationSec || 15);
  const videoMeta = await probeAiReelMedia(silentVideo);
  const paddedVideo = path.join(opts.workDir, 'video_padded.mp4');
  if (!videoMeta || Math.abs((videoMeta.durationSec || 0) - durationSec) > 0.2) {
    await runFfmpeg(ffmpegBin, [
      '-y',
      '-i',
      silentVideo,
      '-vf',
      `tpad=stop_mode=clone:stop_duration=2,trim=duration=${durationSec.toFixed(2)},setpts=PTS-STARTPTS,fps=${MONEY_PRINTER_FPS}`,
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

  const mixedAudio = path.join(opts.workDir, 'mix.m4a');
  const fadeOutStart = Math.max(0.2, durationSec - 0.2);
  const bgmVol = Math.max(0, Math.min(0.35, Number(opts.bgmVolume ?? 0.12)));

  if (opts.bgmPath && fs.existsSync(opts.bgmPath) && bgmVol > 0.01) {
    await runFfmpeg(ffmpegBin, [
      '-y',
      '-i',
      opts.voicePath,
      '-stream_loop',
      '-1',
      '-i',
      opts.bgmPath,
      '-filter_complex',
      `[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[voice];[1:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=${bgmVol.toFixed(3)},afade=t=in:st=0:d=0.4,afade=t=out:st=${fadeOutStart.toFixed(2)}:d=0.35[bgm];[voice][bgm]amix=inputs=2:duration=first:dropout_transition=0,alimiter=limit=0.95[a]`,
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
      opts.voicePath,
      '-af',
      `aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,afade=t=in:st=0:d=0.06,afade=t=out:st=${fadeOutStart.toFixed(2)}:d=0.18,alimiter=limit=0.95`,
      '-t',
      durationSec.toFixed(2),
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      mixedAudio,
    ]);
  }

  const escapedAss = escapeFfmpegFilterGraphValue(opts.assPath);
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
    String(MONEY_PRINTER_FPS),
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    '-movflags',
    '+faststart',
    '-t',
    durationSec.toFixed(2),
    opts.outputPath,
  ]);
}

async function maybeDownloadBgm(workDir: string): Promise<string | undefined> {
  if (process.env.VITEST) return undefined;
  const outPath = path.join(workDir, 'bgm.mp3');
  const ok = await downloadFreesoundEffect({ query: 'soft cinematic background pad', outputPath: outPath }).catch(
    () => false
  );
  return ok && fs.existsSync(outPath) ? outPath : undefined;
}

export function listMoneyPrinterVoices(): typeof EDGE_TTS_VOICES {
  return EDGE_TTS_VOICES;
}

export async function startMoneyPrinterRenderJob(input: StartRenderInput): Promise<MoneyPrinterJob> {
  const scriptText = String(input.script || '').trim();
  if (scriptText.length < 20) throw new Error('El guion es demasiado corto.');
  const searchTerms = (input.searchTerms || []).map((t) => String(t).trim()).filter((t) => t.length >= 2);
  if (searchTerms.length < 2) throw new Error('Añade al menos dos palabras clave de stock.');

  const language = normalizeReelLanguage(input.language) as ReelAiLanguage;
  const aspect = normalizeMoneyPrinterAspect(input.aspect);
  const frame = frameSizeForAspect(aspect);
  const durationTarget = clampMoneyPrinterDuration(input.durationSec);
  const clipPace = clampClipPace(input.clipPaceSec);
  const voice =
    String(input.voice || '').trim() ||
    (language === 'en' ? 'en-US-AndrewNeural' : language === 'ca' ? 'ca-ES-JoanaNeural' : 'es-ES-AlvaroNeural');

  const subtitleStyle: MoneyPrinterSubtitleStyle = {
    position: input.subtitlePosition || 'bottom',
    fontSize: Number(input.subtitleFontSize) || 68,
    primaryColor: input.subtitleColor || '#FFFFFF',
    outlineColor: input.subtitleOutlineColor || '#000000',
    box: Boolean(input.subtitleBox),
  };

  const job = createMoneyPrinterJob({
    status: 'queued',
    step: 'script',
    stage: 'Preparando render…',
    topic: input.topic,
    title: input.title,
    scriptText,
    searchTerms,
    hashtags: input.hashtags,
  });

  const log = (line: string, patch?: Partial<MoneyPrinterJob>) => {
    if (jobs.get(job.id)?.cancelled) return;
    patchMoneyPrinterJob(job.id, patch || {}, line);
  };

  void (async () => {
    const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'moneyprinter-'));
    activeWorkDirs.set(job.id, workDir);
    try {
      const ffmpegBin = await resolveAiReelFfmpegBin();
      if (!ffmpegBin) throw new Error('FFmpeg no está instalado en el servidor.');

      log('Paso 1/4 · Voz en off gratuita', {
        status: 'running',
        progress: 18,
        step: 'voice',
        stage: 'Voz neural',
      });
      const voicePath = path.join(workDir, 'voice.mp3');
      const tts = await synthesizeVoice({ text: scriptText, voice, outPath: voicePath });
      const voiceMeta = await probeAiReelMedia(voicePath);
      const audioDuration = Math.max(6, Math.min(75, voiceMeta?.durationSec || durationTarget));

      log('Paso 2/4 · Subtítulos sincronizados', { progress: 38, step: 'voice', stage: 'Subtítulos' });
      const captions = await buildCaptions({
        ffmpegBin,
        audioPath: voicePath,
        workDir,
        language,
        fallbackWords: tts.words,
        scriptText,
        durationSec: audioDuration,
      });
      const assPath = path.join(workDir, 'captions.ass');
      await fsp.writeFile(
        assPath,
        buildMoneyPrinterAssSubtitles({ cues: captions.cues, frame, style: subtitleStyle }),
        'utf8'
      );

      log('Paso 3/4 · Clips de stock gratuitos', { progress: 52, step: 'clips', stage: 'Clips' });
      const { clipCount, clipDurationSec } = planClipSegments({
        totalDurationSec: audioDuration,
        clipPaceSec: clipPace,
      });
      const clipPaths: string[] = [];
      const clipSources: string[] = [];
      for (let i = 0; i < clipCount; i++) {
        const term = searchTerms[i % searchTerms.length];
        const clipPath = path.join(workDir, `clip_${String(i + 1).padStart(2, '0')}.mp4`);
        const source = await materializeStockClip({
          ffmpegBin,
          query: term,
          outPath: clipPath,
          durationSec: clipDurationSec,
          frame,
          variant: i,
          workDir,
        });
        clipPaths.push(clipPath);
        clipSources.push(source);
        log(`Clip ${i + 1}/${clipCount}: "${term}" (${source}).`);
      }

      log('Paso 4/4 · Montaje FFmpeg final', { progress: 72, step: 'render', stage: 'Render' });
      let bgmPath: string | undefined;
      if (input.bgmEnabled !== false) {
        bgmPath = await maybeDownloadBgm(workDir);
      }

      const outputFileName = await allocateExportFilename();
      const outputFullPath = resolveMoneyPrinterExportPath(outputFileName);
      await composeMoneyPrinterMp4({
        clipPaths,
        voicePath,
        assPath,
        outputPath: outputFullPath,
        workDir,
        frame,
        bgmPath,
        bgmVolume: input.bgmVolume,
      });

      const finalMeta = await probeAiReelMedia(outputFullPath);
      if (!finalMeta?.hasVideo || !finalMeta.hasAudio) {
        throw new Error('El MP4 final no contiene vídeo y audio válidos.');
      }

      patchMoneyPrinterJob(
        job.id,
        {
          status: 'completed',
          progress: 100,
          step: 'ready',
          stage: `Listo · ${outputFileName}`,
          outputFileName,
          outputUrl: `/api/moneyprinter/jobs/${job.id}/video`,
          durationSec: Math.round((finalMeta.durationSec || audioDuration) * 10) / 10,
          subtitleCount: captions.cues.length,
          providers: {
            tts: tts.provider,
            stt: captions.source,
            clips: [...new Set(clipSources)].join(','),
            bgm: bgmPath ? 'freesound' : 'none',
          },
        },
        `Exportado ${outputFileName} (${frame.width}x${frame.height}).`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error({ err, jobId: job.id }, 'money_printer_render_failed');
      patchMoneyPrinterJob(
        job.id,
        { status: 'failed', step: 'render', stage: 'Error en el render', error: message },
        `Error: ${message}`
      );
    } finally {
      activeWorkDirs.delete(job.id);
      await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  })();

  return job;
}

export async function deleteMoneyPrinterJob(jobId: string): Promise<boolean> {
  const job = jobs.get(jobId);
  if (!job) return false;
  job.cancelled = true;
  if (job.outputFileName) {
    await fsp.rm(resolveMoneyPrinterExportPath(job.outputFileName), { force: true }).catch(() => {});
  }
  const workDir = activeWorkDirs.get(jobId);
  if (workDir) {
    await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
    activeWorkDirs.delete(jobId);
  }
  jobs.delete(jobId);
  return true;
}

export function parseScriptJsonForTest(raw: string, language: ReelAiLanguage): MoneyPrinterScript {
  return parseMoneyPrinterScriptJson(raw, { language });
}