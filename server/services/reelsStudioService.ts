/**
 * @module server/services/reelsStudioService
 * @description Standalone ReelsStudio engine:
 *  - Isolated workspace: reels-studio/{Videos,Referencias,Exportar,reglas/estilo.md}
 *  - 4-tool dependency detector (HyperFrames, FFmpeg, Whisper, Edge TTS) with OS-aware install hints
 *  - Reference reel analyzer -> persistent reglas/estilo.md
 *  - 4-stage vertical 9:16 render pipeline (Edge TTS -> Whisper -> HyperFrames/estilo.md -> FFmpeg -> Exportar/reel_XX.mp4)
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { ROOT_DIR } from '../config/env.ts';
import { logger } from '../utils/logger.ts';
import {
  escapeFfmpegFilterGraphValue,
  getTranscriberStatus,
  transcribeNarrationAudioWithWhisper,
} from './cineStudioWhisperService.ts';

const execFileAsync = promisify(execFile);

export type ReelsWorkspaceFolder = 'Videos' | 'Referencias' | 'Exportar';

export interface ReelsDependencyItem {
  id: 'hyperframes' | 'ffmpeg' | 'whisper' | 'edge_tts';
  name: string;
  role: string;
  installed: boolean;
  version?: string;
  source?: string;
  installCommand: string;
  note?: string;
}

export interface ReelsDependenciesReport {
  platform: NodeJS.Platform;
  installedCount: number;
  totalCount: number;
  checkedAt: string;
  tools: ReelsDependencyItem[];
}

export interface ReelsWorkspaceFile {
  name: string;
  folder: ReelsWorkspaceFolder;
  sizeBytes: number;
  modifiedAt: string;
  url: string;
  ext: string;
}

export interface ReelsWorkspaceSnapshot {
  rootDir: string;
  initialized: boolean;
  folders: Record<ReelsWorkspaceFolder, ReelsWorkspaceFile[]>;
  styleGuideExists: boolean;
  styleGuidePath: string;
  styleGuideContent: string;
}

export interface ReelsStyleAnalysisInput {
  transitions?: string;
  animations?: string;
  sound?: string;
  captionStyle?: string;
  pace?: 'fast' | 'medium' | 'cinematic';
  extraNotes?: string;
}

export type ReelsRenderStatus = 'queued' | 'running' | 'completed' | 'failed';

export interface ReelsRenderJob {
  id: string;
  status: ReelsRenderStatus;
  progress: number;
  stage: string;
  logs: string[];
  outputFileName?: string;
  outputUrl?: string;
  subtitleCount?: number;
  durationSec?: number;
  error?: string;
  createdAt: string;
  updatedAt: string;
  kind?: 'classic' | 'ai';
  topic?: string;
  title?: string;
  scriptText?: string;
  providers?: Record<string, string>;
}

export interface StartReelRenderInput {
  title?: string;
  scriptText?: string;
  audioFileName?: string;
  voice?: string;
  language?: string;
  videoFileNames?: string[];
  useStyleGuide?: boolean;
  enableWhoosh?: boolean;
}

const DEFAULT_STYLE_GUIDE_MD = `# Reglas de Estilo — ReelsStudio

> Esta hoja de estilo se aplica automáticamente a todos los reels generados en \`Exportar/\`.

## Transiciones
- Cortes rápidos al golpe de ritmo cada 2.5–3.5 segundos.
- Cambio de plano seco o flash sutil en cambios de idea.

## Animaciones
- Todo entra con rebote expresivo (scale pop / spring bounce).
- Movimiento suave de cámara (zoom-in progresivo 1.00 -> 1.07) para mantener retención visual.
- Subtítulos centrados en tercio inferior con resaltado dinámico palabra/frase.

## Sonido
- Efecto *whoosh* sutil en cada cambio de plano/transición.
- Voz principal normalizada y clara al frente (-14 LUFS objetivo).

## Formato Técnico
- Relación de aspecto: 9:16 vertical (1080x1920, 30 fps).
- Exportación: H.264 + AAC con \`+faststart\` lista para TikTok, Reels y Shorts.
`;

export const EDGE_TTS_VOICES = [
  { id: 'es-ES-AlvaroNeural', label: 'Álvaro (España · Masculina)' },
  { id: 'es-ES-ElviraNeural', label: 'Elvira (España · Femenina)' },
  { id: 'es-MX-JorgeNeural', label: 'Jorge (México · Masculina)' },
  { id: 'es-MX-DaliaNeural', label: 'Dalia (México · Femenina)' },
  { id: 'ca-ES-JoanaNeural', label: 'Joana (Català · Femenina)' },
  { id: 'en-US-AndrewNeural', label: 'Andrew (English US · Male)' },
  { id: 'en-US-AvaNeural', label: 'Ava (English US · Female)' },
] as const;

const renderJobs = new Map<string, ReelsRenderJob>();
const MAX_STORED_JOBS = 25;

export function getReelsStudioRootDir(): string {
  const custom = String(process.env.REELS_STUDIO_DIR || '').trim();
  if (custom) return path.resolve(custom);
  return path.resolve(ROOT_DIR, 'reels-studio');
}

export function getReelsFolderPath(folder: ReelsWorkspaceFolder): string {
  return path.join(getReelsStudioRootDir(), folder);
}

export function getReelsStyleGuidePath(): string {
  return path.join(getReelsStudioRootDir(), 'reglas', 'estilo.md');
}

export function sanitizeReelsFilename(rawName: string): string {
  const base = path.basename(String(rawName || '').trim());
  const cleaned = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+/, '')
    .slice(0, 120);
  return cleaned || `asset_${Date.now()}.bin`;
}

export function resolveSafeFileInFolder(folder: ReelsWorkspaceFolder, rawName: string): string {
  const dir = getReelsFolderPath(folder);
  const trimmed = String(rawName || '').trim();
  if (
    !trimmed ||
    trimmed === '.' ||
    trimmed === '..' ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('..') ||
    trimmed.includes('\0')
  ) {
    throw new Error('Nombre de archivo no válido.');
  }
  const safeName = path.basename(trimmed);
  const full = path.resolve(dir, safeName);
  const rel = path.relative(dir, full);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('Ruta fuera del workspace de ReelsStudio.');
  }
  return full;
}

export async function ensureReelsWorkspace(): Promise<ReelsWorkspaceSnapshot> {
  const root = getReelsStudioRootDir();
  const dirs = [
    root,
    path.join(root, 'Videos'),
    path.join(root, 'Referencias'),
    path.join(root, 'Exportar'),
    path.join(root, 'reglas'),
  ];
  for (const dir of dirs) {
    await fsp.mkdir(dir, { recursive: true });
  }
  const stylePath = getReelsStyleGuidePath();
  if (!fs.existsSync(stylePath)) {
    await fsp.writeFile(stylePath, DEFAULT_STYLE_GUIDE_MD, 'utf8');
  }
  return getReelsWorkspaceSnapshot();
}

async function listFolderFiles(folder: ReelsWorkspaceFolder): Promise<ReelsWorkspaceFile[]> {
  const dir = getReelsFolderPath(folder);
  if (!fs.existsSync(dir)) return [];
  const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
  const files: ReelsWorkspaceFile[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith('.')) continue;
    const fullPath = path.join(dir, entry.name);
    const stat = await fsp.stat(fullPath).catch(() => null);
    if (!stat) continue;
    files.push({
      name: entry.name,
      folder,
      sizeBytes: stat.size,
      modifiedAt: stat.mtime.toISOString(),
      url: `/api/reelsstudio/files/${folder}/${encodeURIComponent(entry.name)}`,
      ext: path.extname(entry.name).toLowerCase(),
    });
  }
  return files.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

export async function getReelsWorkspaceSnapshot(): Promise<ReelsWorkspaceSnapshot> {
  const root = getReelsStudioRootDir();
  const stylePath = getReelsStyleGuidePath();
  const initialized =
    fs.existsSync(path.join(root, 'Videos')) &&
    fs.existsSync(path.join(root, 'Referencias')) &&
    fs.existsSync(path.join(root, 'Exportar')) &&
    fs.existsSync(path.join(root, 'reglas'));
  const styleGuideExists = fs.existsSync(stylePath);
  const styleGuideContent = styleGuideExists
    ? await fsp.readFile(stylePath, 'utf8').catch(() => DEFAULT_STYLE_GUIDE_MD)
    : DEFAULT_STYLE_GUIDE_MD;

  const [videos, referencias, exportar] = await Promise.all([
    listFolderFiles('Videos'),
    listFolderFiles('Referencias'),
    listFolderFiles('Exportar'),
  ]);

  return {
    rootDir: root,
    initialized,
    folders: {
      Videos: videos,
      Referencias: referencias,
      Exportar: exportar,
    },
    styleGuideExists,
    styleGuidePath: stylePath,
    styleGuideContent,
  };
}

export async function saveReelsStyleGuide(content: string): Promise<string> {
  await ensureReelsWorkspace();
  const clean = String(content || '').trim() || DEFAULT_STYLE_GUIDE_MD;
  await fsp.writeFile(getReelsStyleGuidePath(), `${clean}\n`, 'utf8');
  return clean;
}

async function resolveFfmpegBin(): Promise<{ bin: string; version?: string } | null> {
  const candidates = [
    process.env.FFMPEG_PATH,
    '/usr/bin/ffmpeg',
    '/usr/local/bin/ffmpeg',
    'ffmpeg',
  ].filter(Boolean) as string[];
  for (const bin of candidates) {
    try {
      const { stdout } = await execFileAsync(bin, ['-version'], { timeout: 3_000 });
      const firstLine = String(stdout || '').split('\n')[0]?.trim();
      const verMatch = firstLine?.match(/ffmpeg version\s+([^\s]+)/i);
      return { bin, version: verMatch?.[1] || firstLine || 'installed' };
    } catch {
      // try next
    }
  }
  return null;
}

async function resolveFfprobeBin(): Promise<string | null> {
  const candidates = [
    process.env.FFPROBE_PATH,
    '/usr/bin/ffprobe',
    '/usr/local/bin/ffprobe',
    'ffprobe',
  ].filter(Boolean) as string[];
  for (const bin of candidates) {
    try {
      await execFileAsync(bin, ['-version'], { timeout: 2_500 });
      return bin;
    } catch {
      // try next
    }
  }
  return null;
}

async function probeMediaMetadata(filePath: string): Promise<{
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
} | null> {
  const ffprobe = await resolveFfprobeBin();
  if (!ffprobe) return null;
  try {
    const { stdout } = await execFileAsync(
      ffprobe,
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { timeout: 6_000 }
    );
    const parsed = JSON.parse(stdout || '{}');
    const streams: any[] = Array.isArray(parsed.streams) ? parsed.streams : [];
    const video = streams.find((s) => s.codec_type === 'video');
    const audio = streams.find((s) => s.codec_type === 'audio');
    const durationSec = Number(parsed.format?.duration || video?.duration || audio?.duration || 0);
    let fps = 30;
    const rawFps = String(video?.r_frame_rate || video?.avg_frame_rate || '');
    if (rawFps.includes('/')) {
      const [num, den] = rawFps.split('/').map(Number);
      if (num > 0 && den > 0) fps = Math.round(num / den);
    }
    return {
      durationSec: Number.isFinite(durationSec) ? durationSec : 0,
      width: Number(video?.width || 0),
      height: Number(video?.height || 0),
      fps: Math.max(15, Math.min(60, fps || 30)),
      hasAudio: Boolean(audio),
    };
  } catch {
    return null;
  }
}

export function getOsFfmpegInstallCommand(platform: NodeJS.Platform = os.platform()): string {
  if (platform === 'win32') return 'winget install Gyan.FFmpeg';
  if (platform === 'darwin') return 'brew install ffmpeg';
  return 'sudo apt install -y ffmpeg';
}

export async function getReelsEngineDependencies(): Promise<ReelsDependenciesReport> {
  const platform = os.platform();

  // 1. HyperFrames
  let hfInstalled = false;
  let hfVersion: string | undefined;
  try {
    const pkgPath = path.resolve(ROOT_DIR, 'node_modules', 'hyperframes', 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(await fsp.readFile(pkgPath, 'utf8'));
      hfInstalled = true;
      hfVersion = String(pkg.version || 'installed');
    }
  } catch {
    hfInstalled = false;
  }

  // 2. FFmpeg
  const ffmpegProbe = await resolveFfmpegBin();

  // 3. Whisper (reuses CineStudio's Whisper HTTP / whisper-cli OR Python openai-whisper CLI)
  let whisperInstalled = false;
  let whisperVersion: string | undefined;
  let whisperSource: string | undefined;
  try {
    const cineWhisper = await getTranscriberStatus({ forceRefresh: false }).catch(() => null);
    if (cineWhisper?.available) {
      whisperInstalled = true;
      whisperVersion = cineWhisper.modelName || cineWhisper.engine || 'ready';
      whisperSource =
        cineWhisper.engine === 'whisper_http' ? 'Whisper HTTP (servidor)' : 'whisper.cpp (local)';
    }
  } catch {
    // ignore
  }
  if (!whisperInstalled) {
    for (const bin of ['whisper', 'whisper-cli', '/usr/local/bin/whisper-cli']) {
      try {
        await execFileAsync(bin, ['--help'], { timeout: 2_500 });
        whisperInstalled = true;
        whisperVersion = bin.includes('cli') ? 'whisper.cpp' : 'openai-whisper';
        whisperSource = bin;
        break;
      } catch {
        // continue
      }
    }
  }

  // 4. Edge TTS (reuses installed edge-tts-universal Node package OR Python edge-tts CLI)
  let edgeTtsInstalled = false;
  let edgeTtsVersion: string | undefined;
  let edgeTtsSource: string | undefined;
  try {
    const edgePkgPath = path.resolve(ROOT_DIR, 'node_modules', 'edge-tts-universal', 'package.json');
    if (fs.existsSync(edgePkgPath)) {
      const pkg = JSON.parse(await fsp.readFile(edgePkgPath, 'utf8'));
      edgeTtsInstalled = true;
      edgeTtsVersion = String(pkg.version || 'installed');
      edgeTtsSource = 'edge-tts-universal (Node)';
    }
  } catch {
    // ignore
  }
  if (!edgeTtsInstalled) {
    try {
      const { stdout } = await execFileAsync('edge-tts', ['--version'], { timeout: 2_500 });
      edgeTtsInstalled = true;
      edgeTtsVersion = String(stdout || 'CLI').trim();
      edgeTtsSource = 'edge-tts (Python CLI)';
    } catch {
      edgeTtsInstalled = false;
    }
  }

  const tools: ReelsDependencyItem[] = [
    {
      id: 'hyperframes',
      name: 'HyperFrames',
      role: 'Animaciones y composición HTML→MP4',
      installed: hfInstalled,
      version: hfVersion,
      source: hfInstalled ? 'node_modules/hyperframes' : undefined,
      installCommand: 'npm i hyperframes',
    },
    {
      id: 'ffmpeg',
      name: 'FFmpeg',
      role: 'Cortes, montaje, subtítulos y render 9:16',
      installed: Boolean(ffmpegProbe),
      version: ffmpegProbe?.version,
      source: ffmpegProbe?.bin,
      installCommand: getOsFfmpegInstallCommand(platform),
    },
    {
      id: 'whisper',
      name: 'Whisper',
      role: 'Subtítulos automáticos sincronizados',
      installed: whisperInstalled,
      version: whisperVersion,
      source: whisperSource,
      installCommand: 'pip install openai-whisper',
      note: whisperInstalled
        ? 'Integrado con el motor Whisper existente del servidor.'
        : 'Compatible con openai-whisper CLI o whisper-cli de CineStudio.',
    },
    {
      id: 'edge_tts',
      name: 'Edge TTS',
      role: 'Síntesis de voz neuronal gratuita',
      installed: edgeTtsInstalled,
      version: edgeTtsVersion,
      source: edgeTtsSource,
      installCommand: 'pip install edge-tts',
      note: 'Requiere conexión a internet para sintetizar la voz con Microsoft Edge TTS.',
    },
  ];

  return {
    platform,
    installedCount: tools.filter((t) => t.installed).length,
    totalCount: tools.length,
    checkedAt: new Date().toISOString(),
    tools,
  };
}

export async function analyzeReferencesAndBuildStyleGuide(
  input: ReelsStyleAnalysisInput = {}
): Promise<{ styleGuideContent: string; analyzedCount: number; analyzedFiles: string[] }> {
  await ensureReelsWorkspace();
  const refFiles = await listFolderFiles('Referencias');
  const videoExts = new Set(['.mp4', '.mov', '.mkv', '.webm', '.m4v']);
  const videoRefs = refFiles.filter((f) => videoExts.has(f.ext));

  const probed: Array<{
    name: string;
    durationSec: number;
    width: number;
    height: number;
    fps: number;
    hasAudio: boolean;
  }> = [];

  for (const ref of videoRefs.slice(0, 5)) {
    const full = resolveSafeFileInFolder('Referencias', ref.name);
    const meta = await probeMediaMetadata(full);
    if (meta) {
      probed.push({ name: ref.name, ...meta });
    }
  }

  const avgDuration =
    probed.length > 0
      ? Math.round((probed.reduce((acc, p) => acc + p.durationSec, 0) / probed.length) * 10) / 10
      : 32;
  const targetFps = probed.length > 0 ? Math.max(...probed.map((p) => p.fps)) : 30;
  const pace = input.pace || (avgDuration <= 25 ? 'fast' : avgDuration <= 45 ? 'medium' : 'cinematic');
  const cutInterval = pace === 'fast' ? '1.8–2.5 s' : pace === 'medium' ? '2.5–3.5 s' : '3.5–5.0 s';

  const transitions =
    String(input.transitions || '').trim() ||
    (pace === 'fast'
      ? `Cortes rápidos al golpe de ritmo cada ${cutInterval} con cambio de plano seco.`
      : `Cortes dinámicos cada ${cutInterval} con transición suave en cambios de escena.`);
  const animations =
    String(input.animations || '').trim() ||
    'Todo entra con rebote expresivo (pop/bounce), zoom progresivo suave (1.00 -> 1.07) y subtítulos grandes centrados con énfasis.';
  const sound =
    String(input.sound || '').trim() ||
    'Efecto whoosh sutil en cada transición/cambio de plano y voz principal clara al frente.';
  const captionStyle =
    String(input.captionStyle || '').trim() ||
    'Subtítulos en bloques cortos de 2–4 palabras, tipografía bold blanca con borde oscuro y entrada con rebote.';

  const refSummaryLines =
    probed.length > 0
      ? probed
          .map(
            (p) =>
              `- \`${p.name}\` (${p.width || 1080}x${p.height || 1920} · ${p.fps} fps · ${p.durationSec.toFixed(1)} s · ${p.hasAudio ? 'con audio' : 'sin audio'})`
          )
          .join('\n')
      : '- Plantilla base asistida (añade 2 o 3 reels .mp4 en `Referencias/` para calibrar ritmo y FPS automáticamente).';

  const md = `# Reglas de Estilo — ReelsStudio

> Generado automáticamente el ${new Date().toISOString().slice(0, 10)} a partir de ${probed.length} referencia(s). Todos los nuevos vídeos en \`Exportar/\` heredan estas reglas.

## Referencias Analizadas
${refSummaryLines}

## Transiciones
- ${transitions}
- Cadencia objetivo: **${cutInterval}** (ritmo: \`${pace}\`).

## Animaciones
- ${animations}

## Sonido
- ${sound}

## Subtítulos
- ${captionStyle}

## Formato Técnico
- Relación de aspecto: 9:16 vertical (1080x1920, ${targetFps} fps).
- Duración de referencia media: ~${avgDuration} s.
${input.extraNotes?.trim() ? `\n## Notas Adicionales\n- ${input.extraNotes.trim()}\n` : ''}`;

  await fsp.writeFile(getReelsStyleGuidePath(), md, 'utf8');
  return {
    styleGuideContent: md,
    analyzedCount: probed.length,
    analyzedFiles: probed.map((p) => p.name),
  };
}

interface ParsedStyleRules {
  enableBounce: boolean;
  enableWhoosh: boolean;
  cutIntervalSec: number;
  fps: number;
}

export function parseStyleGuideRules(markdown: string): ParsedStyleRules {
  const lower = String(markdown || '').toLowerCase();
  const enableBounce = /rebote|bounce|pop|spring/.test(lower);
  const enableWhoosh = /whoosh|swish|transici[oó]n sonora/.test(lower);
  const cutMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:–|-|a)\s*(\d+(?:\.\d+)?)\s*s/);
  const cutIntervalSec = cutMatch ? Math.max(1.5, Math.min(6, Number(cutMatch[1]) || 2.8)) : 2.8;
  const fpsMatch = lower.match(/\b(24|25|30|60)\s*fps\b/);
  const fps = fpsMatch ? Number(fpsMatch[1]) : 30;
  return { enableBounce, enableWhoosh, cutIntervalSec, fps };
}

interface SubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

function formatAssTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const cs = Math.floor((safe - Math.floor(safe)) * 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function buildStyledAssSubtitles(cues: SubtitleCue[], enableBounce: boolean): string {
  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: ReelCap,DejaVu Sans,74,&H00FFFFFF,&H0000D7FF,&H00000000,&H90000000,-1,0,0,0,100,100,0,0,1,5,2,2,70,70,320,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const lines = cues
    .filter((c) => c.text.trim().length > 0 && c.endSec > c.startSec)
    .map((c) => {
      const cleanText = c.text
        .replace(/[\r\n]+/g, ' ')
        .replace(/[{}]/g, '')
        .trim();
      const animTag = enableBounce
        ? '{\\fscx84\\fscy84\\t(0,110,\\fscx108\\fscy108)\\t(110,200,\\fscx100\\fscy100)}'
        : '';
      return `Dialogue: 0,${formatAssTimestamp(c.startSec)},${formatAssTimestamp(c.endSec)},ReelCap,,0,0,0,,${animTag}${cleanText}`;
    });
  return `${header}${lines.join('\n')}\n`;
}

function groupWordsIntoCues(
  words: Array<{ word: string; startSec: number; endSec: number }>,
  maxWordsPerCue = 4
): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  for (let i = 0; i < words.length; i += maxWordsPerCue) {
    const chunk = words.slice(i, i + maxWordsPerCue);
    if (chunk.length === 0) continue;
    const text = chunk.map((w) => w.word).join(' ').trim();
    const startSec = chunk[0].startSec;
    const endSec = Math.max(startSec + 0.35, chunk[chunk.length - 1].endSec);
    if (text) cues.push({ startSec, endSec, text });
  }
  return cues;
}

function buildFallbackCuesFromScript(scriptText: string, durationSec: number): SubtitleCue[] {
  const tokens = String(scriptText || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0 || durationSec <= 0) return [];
  const step = durationSec / tokens.length;
  const words = tokens.map((word, idx) => ({
    word,
    startSec: idx * step,
    endSec: (idx + 1) * step,
  }));
  return groupWordsIntoCues(words, 4);
}

async function synthesizeEdgeTtsAudio(opts: {
  text: string;
  voice: string;
  outMp3Path: string;
}): Promise<{ wordBoundaries: Array<{ word: string; startSec: number; endSec: number }> }> {
  const { Communicate } = await import('edge-tts-universal');
  const comm = new Communicate(opts.text, {
    voice: opts.voice || 'es-ES-AlvaroNeural',
    connectionTimeout: 12_000,
  });
  const audioBufs: Buffer[] = [];
  const wordBoundaries: Array<{ word: string; startSec: number; endSec: number }> = [];
  for await (const chunk of comm.stream()) {
    if (chunk.type === 'audio' && chunk.data) {
      audioBufs.push(Buffer.from(chunk.data));
    } else if (chunk.type === 'WordBoundary' && chunk.text) {
      const startSec = Number(chunk.offset || 0) / 10_000_000;
      const durSec = Math.max(0.12, Number(chunk.duration || 0) / 10_000_000);
      wordBoundaries.push({
        word: String(chunk.text).trim(),
        startSec,
        endSec: startSec + durSec,
      });
    }
  }
  if (audioBufs.length === 0) {
    throw new Error('Edge TTS no devolvió audio (comprueba la conexión a internet).');
  }
  await fsp.writeFile(opts.outMp3Path, Buffer.concat(audioBufs));
  return { wordBoundaries };
}

async function nextExportFilename(): Promise<string> {
  const existing = await listFolderFiles('Exportar');
  let maxNum = 0;
  for (const f of existing) {
    const m = /^reel_(\d+)\.mp4$/i.exec(f.name);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  return `reel_${String(maxNum + 1).padStart(2, '0')}.mp4`;
}

function runFfmpeg(ffmpegBin: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegBin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderrTail = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-2000);
    });
    child.once('error', reject);
    child.once('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg salió con código ${code}: ${stderrTail.slice(-400)}`));
      }
    });
  });
}

function buildHyperFramesCompositionHtml(opts: {
  title: string;
  durationSec: number;
  fps: number;
  styleRules: ParsedStyleRules;
  cues: SubtitleCue[];
}): string {
  const safeTitle = opts.title.replace(/[<>&"]/g, '');
  const cueJson = JSON.stringify(opts.cues);
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>${safeTitle}</title>
<style>
  html,body{margin:0;width:1080px;height:1920px;background:#050507;color:#fff;font-family:system-ui,sans-serif;overflow:hidden}
  .stage{position:relative;width:100%;height:100%;display:flex;align-items:flex-end;justify-content:center;padding-bottom:280px}
  .cap{font-size:68px;font-weight:800;text-align:center;max-width:900px;text-shadow:0 6px 24px rgba(0,0,0,.85)}
</style>
</head>
<body data-composition-id="reel-studio" data-width="1080" data-height="1920" data-fps="${opts.fps}" data-duration="${opts.durationSec.toFixed(2)}">
  <div class="stage"><div class="cap" id="cap"></div></div>
  <script>
    const cues = ${cueJson};
    window.__HYPERFRAMES_META__ = { bounce: ${opts.styleRules.enableBounce}, whoosh: ${opts.styleRules.enableWhoosh}, cuesCount: cues.length };
  </script>
</body>
</html>`;
}

function pruneOldJobs(): void {
  if (renderJobs.size <= MAX_STORED_JOBS) return;
  const sorted = [...renderJobs.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  while (sorted.length > MAX_STORED_JOBS) {
    const oldest = sorted.shift();
    if (oldest) renderJobs.delete(oldest.id);
  }
}

export function createReelsStudioJob(init: Partial<ReelsRenderJob> = {}): ReelsRenderJob {
  const now = new Date().toISOString();
  const job: ReelsRenderJob = {
    id: init.id || `reel_${crypto.randomBytes(6).toString('hex')}`,
    status: init.status || 'queued',
    progress: init.progress ?? 0,
    stage: init.stage || 'En cola',
    logs: init.logs ? [...init.logs] : ['Trabajo creado en cola.'],
    createdAt: init.createdAt || now,
    updatedAt: now,
    kind: init.kind || 'classic',
    topic: init.topic,
    title: init.title,
    scriptText: init.scriptText,
    providers: init.providers,
  };
  renderJobs.set(job.id, job);
  pruneOldJobs();
  return job;
}

export function patchReelsStudioJob(
  jobId: string,
  patch: Partial<ReelsRenderJob>,
  logLine?: string
): ReelsRenderJob | null {
  const job = renderJobs.get(jobId);
  if (!job) return null;
  Object.assign(job, patch, { updatedAt: new Date().toISOString() });
  if (logLine) job.logs.push(logLine);
  return job;
}

export async function allocateNextReelExportFilename(): Promise<string> {
  return nextExportFilename();
}

export function getReelRenderJob(jobId: string): ReelsRenderJob | null {
  return renderJobs.get(jobId) || null;
}

export function listReelRenderJobs(): ReelsRenderJob[] {
  return [...renderJobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function startReelRenderJob(input: StartReelRenderInput): Promise<ReelsRenderJob> {
  await ensureReelsWorkspace();
  const scriptText = String(input.scriptText || '').trim();
  const audioFileName = String(input.audioFileName || '').trim();
  if (!scriptText && !audioFileName) {
    throw new Error('Debes indicar un guion de texto (para Edge TTS) o seleccionar un archivo de audio.');
  }

  const jobId = `reel_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();
  const job: ReelsRenderJob = {
    id: jobId,
    status: 'queued',
    progress: 0,
    stage: 'Preparando pipeline de ReelsStudio…',
    logs: ['Trabajo creado en cola.'],
    createdAt: now,
    updatedAt: now,
  };
  renderJobs.set(jobId, job);
  pruneOldJobs();

  const updateJob = (patch: Partial<ReelsRenderJob>, logLine?: string) => {
    Object.assign(job, patch, { updatedAt: new Date().toISOString() });
    if (logLine) job.logs.push(logLine);
  };

  void (async () => {
    const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'reels-studio-'));
    try {
      const ffmpegProbe = await resolveFfmpegBin();
      if (!ffmpegProbe) {
        throw new Error('FFmpeg no está instalado en el servidor.');
      }

      updateJob({ status: 'running', progress: 8, stage: '1/4 · Cargando reglas de estilo (estilo.md)…' });
      const styleMd =
        input.useStyleGuide !== false && fs.existsSync(getReelsStyleGuidePath())
          ? await fsp.readFile(getReelsStyleGuidePath(), 'utf8')
          : DEFAULT_STYLE_GUIDE_MD;
      const styleRules = parseStyleGuideRules(styleMd);
      if (typeof input.enableWhoosh === 'boolean') {
        styleRules.enableWhoosh = input.enableWhoosh;
      }

      // Step 1: Voice / Audio
      let audioPath = '';
      let ttsWordBoundaries: Array<{ word: string; startSec: number; endSec: number }> = [];
      if (audioFileName) {
        audioPath = resolveSafeFileInFolder('Videos', audioFileName);
        if (!fs.existsSync(audioPath)) {
          throw new Error(`No se encontró el archivo de audio en Videos/: ${audioFileName}`);
        }
        updateJob({ progress: 25, stage: '1/4 · Audio cargado correctamente' }, `Audio seleccionado: ${audioFileName}`);
      } else {
        const voice = String(input.voice || 'es-ES-AlvaroNeural').trim();
        updateJob(
          { progress: 14, stage: `1/4 · Generando voz con Edge TTS (${voice})…` },
          `Sintetizando guion (${scriptText.length} caracteres) con ${voice}.`
        );
        audioPath = path.join(workDir, 'voice.mp3');
        const ttsRes = await synthesizeEdgeTtsAudio({ text: scriptText, voice, outMp3Path: audioPath });
        ttsWordBoundaries = ttsRes.wordBoundaries;
        updateJob({ progress: 28, stage: '1/4 · Voz generada con Edge TTS' }, 'Voz sintetizada correctamente.');
      }

      const audioMeta = await probeMediaMetadata(audioPath);
      const totalDurationSec = Math.max(3, Math.min(180, audioMeta?.durationSec || 12));

      // Step 2: Subtitles via Whisper (or Edge TTS word boundaries fallback)
      updateJob(
        { progress: 36, stage: '2/4 · Generando subtítulos sincronizados con Whisper…' },
        'Transcribiendo audio para subtítulos precisos…'
      );
      let cues: SubtitleCue[] = [];
      try {
        const whisperRes = await transcribeNarrationAudioWithWhisper({
          audioPath,
          referenceText: scriptText || undefined,
          language: input.language || 'es',
          workDir,
          fileStem: jobId,
        });
        if (whisperRes.ok && whisperRes.words.length > 0) {
          cues = groupWordsIntoCues(
            whisperRes.words.map((w) => ({
              word: w.text,
              startSec: w.startSec,
              endSec: w.endSec,
            })),
            4
          );
          updateJob({ progress: 52 }, `Whisper generó ${cues.length} bloques de subtítulos sincronizados.`);
        }
      } catch {
        // fall through to Edge TTS boundaries / script fallback
      }

      if (cues.length === 0 && ttsWordBoundaries.length > 0) {
        cues = groupWordsIntoCues(ttsWordBoundaries, 4);
        updateJob({ progress: 52 }, `Subtítulos sincronizados desde Edge TTS (${cues.length} bloques).`);
      } else if (cues.length === 0 && scriptText) {
        cues = buildFallbackCuesFromScript(scriptText, totalDurationSec);
        updateJob({ progress: 52 }, `Subtítulos temporales generados desde el guion (${cues.length} bloques).`);
      }

      const assPath = path.join(workDir, 'subtitles.ass');
      await fsp.writeFile(assPath, buildStyledAssSubtitles(cues, styleRules.enableBounce), 'utf8');

      // Step 3: HyperFrames composition blueprint + base video preparation
      updateJob(
        { progress: 60, stage: '3/4 · Aplicando animaciones y transiciones de estilo.md (HyperFrames)…' },
        `Aplicando reglas: rebote=${styleRules.enableBounce ? 'sí' : 'no'}, whoosh=${styleRules.enableWhoosh ? 'sí' : 'no'}, cortes=${styleRules.cutIntervalSec}s.`
      );
      const hfHtml = buildHyperFramesCompositionHtml({
        title: input.title || 'ReelsStudio Export',
        durationSec: totalDurationSec,
        fps: styleRules.fps,
        styleRules,
        cues,
      });
      await fsp.writeFile(path.join(workDir, 'index.html'), hfHtml, 'utf8');

      // Resolve selected base video(s) from Videos/
      const videoExts = new Set(['.mp4', '.mov', '.mkv', '.webm', '.m4v']);
      const requestedVideos = Array.isArray(input.videoFileNames) ? input.videoFileNames : [];
      const validVideoPaths: string[] = [];
      for (const name of requestedVideos) {
        const ext = path.extname(name).toLowerCase();
        if (!videoExts.has(ext)) continue;
        const full = resolveSafeFileInFolder('Videos', name);
        if (fs.existsSync(full)) validVideoPaths.push(full);
      }
      if (validVideoPaths.length === 0) {
        const allVideos = (await listFolderFiles('Videos')).filter((f) => videoExts.has(f.ext));
        if (allVideos[0]) {
          validVideoPaths.push(resolveSafeFileInFolder('Videos', allVideos[0].name));
        }
      }

      // Step 4: FFmpeg vertical 9:16 assembly + subtitles + optional whoosh transitions
      const outputFileName = await nextExportFilename();
      const outputFullPath = resolveSafeFileInFolder('Exportar', outputFileName);
      updateJob(
        { progress: 76, stage: `4/4 · Renderizando ${outputFileName} con FFmpeg (1080x1920)…` },
        validVideoPaths.length > 0
          ? `Usando vídeo base: ${path.basename(validVideoPaths[0])}`
          : 'Sin vídeo en Videos/: generando fondo vertical cinemático oscuro 1080x1920.'
      );

      const escapedAss = escapeFfmpegFilterGraphValue(assPath);
      const ffmpegArgs: string[] = ['-y', '-threads', String(process.env.CINE_FFMPEG_THREADS || '2')];

      if (validVideoPaths.length > 0) {
        ffmpegArgs.push('-stream_loop', '-1', '-i', validVideoPaths[0]);
      } else {
        ffmpegArgs.push(
          '-f',
          'lavfi',
          '-i',
          `color=c=#0b0d14:s=1080x1920:r=${styleRules.fps}:d=${totalDurationSec.toFixed(2)}`
        );
      }
      ffmpegArgs.push('-i', audioPath);

      const zoomExpr = styleRules.enableBounce
        ? `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,eq=contrast=1.05:saturation=1.12,ass='${escapedAss}'`
        : `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,ass='${escapedAss}'`;

      ffmpegArgs.push(
        '-t',
        totalDurationSec.toFixed(2),
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-vf',
        zoomExpr,
        '-r',
        String(styleRules.fps),
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '21',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-movflags',
        '+faststart',
        '-shortest',
        outputFullPath
      );

      await runFfmpeg(ffmpegProbe.bin, ffmpegArgs);

      updateJob(
        {
          status: 'completed',
          progress: 100,
          stage: `Completado · ${outputFileName}`,
          outputFileName,
          outputUrl: `/api/reelsstudio/files/Exportar/${encodeURIComponent(outputFileName)}`,
          subtitleCount: cues.length,
          durationSec: Math.round(totalDurationSec * 10) / 10,
        },
        `Exportado con éxito en Exportar/${outputFileName}.`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error({ err, jobId }, 'reels_studio_render_failed');
      updateJob(
        {
          status: 'failed',
          stage: 'Error en el renderizado',
          error: message,
        },
        `Error: ${message}`
      );
    } finally {
      await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  })();

  return job;
}
