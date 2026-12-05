import crypto from 'crypto';
import { EventEmitter } from 'events';
import { execFile } from 'child_process';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { ENV } from '../config/env.ts';
import { CHROME_UA, getPreferredUpstreamUa, resolveKnownUpstreamReferer } from '../extractors/httpHelpers.ts';
import {
  generateContentWithResilience,
  getGenAiClient,
  isPaidAiFeaturesEnabled,
  parseGeminiJson,
} from '../routes/aiStudio/shared.ts';
import { logger } from '../utils/logger.ts';
import { validateSafeOutboundUrl } from '../utils/ssrfGuard.ts';
import { streamingFetch } from '../utils/tlsFetch.ts';
import { ensureRuntimeFfmpegBinaries } from '../routes/proxies/proxyUtils.ts';
import {
  buildDrawtextFilter,
  compileHighlightsConcatTurbo,
  type FfmpegRenderProgress,
  FFPROBE_BIN,
  isBrowserSafeMp4Spec,
  LOGO_MARK_PATH,
  probeClipDurationSec,
  probeClipVideoSpec,
  runFfmpegClipRender,
  runFfmpegClipRenderWithTextFallback,
  sanitizeClipText,
} from './clipFfmpegRenderer.ts';
import { enqueueServerDriveUpload } from './serverGoogleDriveSync.ts';

let cachedTtsClient: { apiKey: string; client: GoogleGenAI } | null = null;

function getTtsGenAiClient(): GoogleGenAI {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY no está configurada en el servidor.');
  }
  if (!cachedTtsClient || cachedTtsClient.apiKey !== apiKey) {
    cachedTtsClient = {
      apiKey,
      client: new GoogleGenAI({
        apiKey,
        apiVersion: 'v1beta',
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      }),
    };
  }
  return cachedTtsClient.client;
}

export function ensureWavHeaderBuffer(rawBytes: Buffer, mimeType?: string): Buffer {
  if (rawBytes.length >= 12 && rawBytes.subarray(0, 4).toString('ascii') === 'RIFF') {
    return rawBytes;
  }
  const rateMatch = String(mimeType || '').match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Math.max(8000, Math.min(96000, Number(rateMatch[1]))) : 24000;
  const channels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const dataSize = rawBytes.length;

  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, rawBytes]);
}

export async function synthesizeSpanishVoiceoverWav(params: {
  text: string;
  voiceName?: string;
  style?: string;
  signal?: AbortSignal;
}): Promise<Buffer | null> {
  if (!isPaidAiFeaturesEnabled()) return null;
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  const cleanText = String(params.text || '').trim();
  if (!apiKey || !cleanText || params.signal?.aborted) return null;

  const ttsAi = getTtsGenAiClient();
  const voiceName = String(params.voiceName || 'Charon').trim() || 'Charon';
  const style =
    String(params.style || 'Warm cinematic narrator in neutral Spanish').trim() ||
    'Warm cinematic narrator in neutral Spanish';

  for (const model of ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'] as const) {
    if (params.signal?.aborted) return null;
    const timeoutSig = AbortSignal.timeout(11_000);
    const attemptSig = params.signal ? AbortSignal.any([params.signal, timeoutSig]) : timeoutSig;
    let timer: NodeJS.Timeout | undefined;
    try {
      const ttsRes = await Promise.race([
        ttsAi.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: cleanText,
                  speechMetadata: { style },
                } as Record<string, unknown>,
              ],
            },
          ],
          config: {
            abortSignal: attemptSig,
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`Gemini TTS timeout (${model})`)), 11_500);
        }),
      ]);
      const inline = ttsRes.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      if (!inline?.data) continue;
      const raw = Buffer.from(inline.data, 'base64');
      if (raw.length < 64) continue;
      return ensureWavHeaderBuffer(raw, inline.mimeType);
    } catch (err) {
      logger.warn({ model, err: (err as Error)?.message }, 'gemini_tts_attempt_failed');
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  return null;
}

export function isHlsCandidateUrl(streamUrl: string): boolean {
  const clean = String(streamUrl || '').trim();
  return /\.m3u8(?:[?#]|$)/i.test(clean) || /\/api\/(?:hls-proxy|vod-manifest)\b/i.test(clean);
}

const STORAGE_ROOT = process.env.MOVIE_RECAP_STORAGE_DIR
  ? path.resolve(process.env.MOVIE_RECAP_STORAGE_DIR)
  : path.join(os.tmpdir(), 'riffantv-movie-recaps');
const INDEX_FILE = path.resolve(STORAGE_ROOT, 'index.json');

const JOB_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;
const PART_KEY_RE = /^(?:part-[1-5]|master)(?:\.mp4)?$/i;
const MAX_STORED_JOBS = 12;
const MAX_JOB_AGE_MS = 48 * 60 * 60 * 1000;

export type MovieRecapPartLayout = '2_parts' | '3_parts' | '4_parts' | '5_parts';
export type MovieRecapSpeedMode = 'turbo' | 'hd';
export type MovieRecapDurationMin = 3 | 4 | 5 | 6 | 10;
export type MovieRecapAspectRatio = '16:9' | '9:16';
export type MovieRecapStageKey =
  | 'narrative_analysis'
  | 'key_moments'
  | 'subtitles'
  | 'rendering_mp4'
  | 'completed';

export interface MovieRecapChapterMarker {
  partKey: string;
  actTitle: string;
  startSec: number;
  durationSec: number;
  summary?: string;
}

export interface MovieRecapPartStatus {
  partKey: 'part-1' | 'part-2' | 'part-3' | 'part-4' | 'part-5';
  partNumber: number;
  actTitle: string;
  targetDurationSec: number;
  actualDurationSec: number;
  status: 'pending' | 'rendering' | 'ready' | 'error';
  fileName: string;
  sizeBytes?: number;
  videoUrl?: string;
  error?: string;
}

export type MovieRecapFailedStage =
  | 'resolving'
  | 'probe'
  | 'keyframe_snap'
  | 'hls_prefetch'
  | 'scene_copy'
  | 'scene_transcode'
  | 'concat_part'
  | 'concat_master'
  | 'unknown';

export interface MovieRecapJobRecord {
  id: string;
  tmdbId?: number;
  title: string;
  origTitle?: string;
  year?: string;
  poster?: string;
  preferLang: string;
  layout: MovieRecapPartLayout;
  speedMode?: MovieRecapSpeedMode;
  targetDurationMin?: MovieRecapDurationMin;
  aspectRatio?: MovieRecapAspectRatio;
  spoilerFree?: boolean;
  narrationEnabled?: boolean;
  movidyUrl?: string;
  gnulaUrl?: string;
  vestUrl?: string;
  directUrl?: string;
  status: 'queued' | 'resolving' | 'rendering' | 'stitching' | 'completed' | 'failed' | 'cancelled';
  stageKey?: MovieRecapStageKey;
  progressPct: number;
  statusMessage: string;
  error?: string;
  failedStage?: MovieRecapFailedStage;
  failureHttpStatus?: number;
  failureFfmpegCode?: number;
  failureCandidateLabel?: string;
  failureDetail?: string;
  sourceDurationSec: number;
  totalTargetSec: number;
  createdAt: number;
  updatedAt: number;
  hasPoster: boolean;
  posterUrl?: string;
  parts: MovieRecapPartStatus[];
  chapters?: MovieRecapChapterMarker[];
  masterStatus: 'pending' | 'rendering' | 'ready' | 'error';
  masterDurationSec: number;
  masterFileName: string;
  masterSizeBytes?: number;
  masterUrl?: string;
}

export interface StartMovieRecapParams {
  tmdbId?: number;
  title: string;
  origTitle?: string;
  year?: string;
  poster?: string;
  runtimeMin?: number;
  preferLang?: string;
  layout?: MovieRecapPartLayout;
  speedMode?: MovieRecapSpeedMode;
  targetDurationMin?: MovieRecapDurationMin;
  aspectRatio?: MovieRecapAspectRatio;
  spoilerFree?: boolean;
  narrationEnabled?: boolean;
  force?: boolean;
  movidyUrl?: string;
  gnulaUrl?: string;
  vestUrl?: string;
  directUrl?: string;
}

const ACT_LABELS_2 = ['Inicio y Conflicto', 'Clímax y Desenlace'];

const ACT_LABELS_3 = [
  'Planteamiento e Inicio',
  'Nudo y Punto de Giro',
  'Clímax y Desenlace',
];

const ACT_LABELS_4 = [
  'Planteamiento',
  'Detonante y Nudo',
  'Giro Argumental',
  'Clímax',
];

const ACT_LABELS_5 = [
  'Planteamiento',
  'Nudo Inicial',
  'Punto de Giro',
  'Tensión Máxima',
  'Clímax y Final',
];

const ACT_LABELS_2_SPOILER_FREE = ['Planteamiento e Inicio', 'Conflicto Central (Sin Spoilers)'];

const ACT_LABELS_3_SPOILER_FREE = [
  'Planteamiento e Inicio',
  'Presentación de Personajes',
  'Nudo Principal (Sin Spoilers)',
];

const ACT_LABELS_4_SPOILER_FREE = [
  'Planteamiento e Inicio',
  'Presentación de Personajes',
  'Conflicto Central',
  'Nudo Principal (Sin Spoilers)',
];

const ACT_LABELS_5_SPOILER_FREE = [
  'Planteamiento',
  'Contexto y Mundo',
  'Nudo Inicial',
  'Punto de Giro',
  'Clímax Intermedio (Sin Spoilers)',
];

let jobsCache: MovieRecapJobRecord[] = [];
let storageInitialized = false;
const activeControllers = new Map<string, { cancelled: boolean; abortController: AbortController }>();

const jobEmitter = new EventEmitter();
jobEmitter.setMaxListeners(120);

function emitJobUpdate(job: MovieRecapJobRecord): void {
  jobEmitter.emit(`job:${job.id}`, { ...job, parts: job.parts.map((p) => ({ ...p })) });
}

export function subscribeMovieRecapUpdates(
  jobId: string,
  listener: (job: MovieRecapJobRecord) => void
): () => void {
  const event = `job:${jobId}`;
  jobEmitter.on(event, listener);
  return () => {
    jobEmitter.off(event, listener);
  };
}

let recapWorkerRunning = false;
const recapQueue: Array<() => Promise<void>> = [];

function enqueueRecapTask(task: () => Promise<void>): void {
  recapQueue.push(task);
  if (!recapWorkerRunning) {
    void drainRecapQueue();
  }
}

async function drainRecapQueue(): Promise<void> {
  if (recapWorkerRunning) return;
  recapWorkerRunning = true;
  try {
    while (recapQueue.length > 0) {
      const next = recapQueue.shift();
      if (next) {
        await next().catch(() => {});
      }
    }
  } finally {
    recapWorkerRunning = false;
  }
}

export function isValidMovieRecapJobId(id: string): boolean {
  return JOB_ID_RE.test(String(id || ''));
}

export function isValidMovieRecapPartKey(partKey: string): boolean {
  return PART_KEY_RE.test(String(partKey || ''));
}

export function normalizeDurationMin(raw: unknown): MovieRecapDurationMin {
  if (raw === undefined || raw === null || raw === '') return 5;
  const n = Number(raw);
  if (n === 3) return 3;
  if (n === 4) return 4;
  if (n === 5) return 5;
  if (n === 6) return 6;
  return 10;
}

export function resolveDefaultPartLayoutForDuration(
  durationMin: MovieRecapDurationMin
): MovieRecapPartLayout {
  if (durationMin === 3) return '2_parts';
  if (durationMin === 5) return '3_parts';
  return '4_parts';
}

export function normalizePartLayout(
  raw: unknown,
  durationMin: MovieRecapDurationMin
): MovieRecapPartLayout {
  if (raw === '2_parts' || raw === '3_parts' || raw === '4_parts' || raw === '5_parts') {
    return raw;
  }
  return resolveDefaultPartLayoutForDuration(durationMin);
}

export function scrubTechnicalDetail(raw: unknown): string {
  const text = raw instanceof Error ? raw.message : String(raw || '');
  return text
    .replace(/https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/[^\s"']*)?/gi, '[proxy-local]')
    .replace(/https?:\/\/([^/\s"']+)(?:\/[^\s"']*)?/gi, '[origen:$1]')
    .replace(/(?:token|key|sig|signature|auth|url)=[^&\s"']+/gi, '[redacted]')
    .replace(/\b127\.0\.0\.1(?::\d+)?\b/g, '[local]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

export class RecapStageError extends Error {
  stage: MovieRecapFailedStage;
  httpStatus?: number;
  ffmpegCode?: number;
  candidateLabel?: string;
  detail?: string;

  constructor(
    stage: MovieRecapFailedStage,
    message: string,
    opts?: {
      httpStatus?: number;
      ffmpegCode?: number;
      candidateLabel?: string;
      detail?: string;
    }
  ) {
    super(message);
    this.name = 'RecapStageError';
    this.stage = stage;
    this.httpStatus = opts?.httpStatus;
    this.ffmpegCode = opts?.ffmpegCode;
    this.candidateLabel = opts?.candidateLabel;
    this.detail = opts?.detail ? scrubTechnicalDetail(opts.detail) : scrubTechnicalDetail(message);
  }
}

export function extractFfmpegFailureMeta(raw: unknown): {
  httpStatus?: number;
  ffmpegCode?: number;
  detail: string;
} {
  const text = raw instanceof Error ? raw.message : String(raw || '');
  const httpMatch = text.match(
    /(?:http(?: error)?\s*[:=]?\s*|status(?: code)?\s*[:=]?\s*|returned\s+)(401|403|404|410|416|429|500|502|503|504)\b/i
  );
  const codeMatch = text.match(/exited(?:\s+with\s+code)?\s+(-?\d+)/i);
  return {
    httpStatus: httpMatch ? Number(httpMatch[1]) : undefined,
    ffmpegCode: codeMatch ? Number(codeMatch[1]) : undefined,
    detail: scrubTechnicalDetail(text),
  };
}

export function extractRecapFailureDiagnostics(
  err: unknown,
  fallbackStage: MovieRecapFailedStage = 'unknown',
  fallbackCandidateLabel?: string
): {
  failedStage: MovieRecapFailedStage;
  failureHttpStatus?: number;
  failureFfmpegCode?: number;
  failureCandidateLabel?: string;
  failureDetail: string;
} {
  if (err instanceof RecapStageError) {
    const parsed = extractFfmpegFailureMeta(err.detail || err.message);
    return {
      failedStage: err.stage || fallbackStage,
      failureHttpStatus: err.httpStatus ?? parsed.httpStatus,
      failureFfmpegCode: err.ffmpegCode ?? parsed.ffmpegCode,
      failureCandidateLabel: err.candidateLabel || fallbackCandidateLabel,
      failureDetail: scrubTechnicalDetail(err.detail || err.message),
    };
  }
  const parsed = extractFfmpegFailureMeta(err);
  return {
    failedStage: fallbackStage,
    failureHttpStatus: parsed.httpStatus,
    failureFfmpegCode: parsed.ffmpegCode,
    failureCandidateLabel: fallbackCandidateLabel,
    failureDetail: parsed.detail,
  };
}

export function sanitizeUserFacingMovieRecapError(raw: unknown): string {
  const text = raw instanceof Error ? raw.message : String(raw || '');
  const low = text.toLowerCase();
  if (!text.trim()) {
    return 'No se pudo completar el resumen de película. Inténtalo de nuevo.';
  }
  if (/cancelled|cancelada|abort/i.test(low)) {
    return 'Generación cancelada por el usuario.';
  }
  if (/http(?: error)?\s*403|forbidden|access denied/i.test(low)) {
    return 'El servidor de origen bloqueó el acceso temporal (403). Selecciona otra fuente o vuelve a cargarla en el Monitor.';
  }
  if (/timeout|timed out|etimedout/i.test(low)) {
    return 'El servidor de vídeo tardó demasiado en responder durante el corte. Prueba otro espejo o usa el modo Turbo.';
  }
  if (
    /ffmpeg|ffprobe|libav|127\.0\.0\.1|502 bad gateway|503 service|econnrefused|etimedout|hls-proxy|http error \d{3}/i.test(
      low
    )
  ) {
    return 'La señal de vídeo temporal de esta película no respondió correctamente. Cambia de servidor o vuelve a intentarlo.';
  }
  return text.replace(/https?:\/\/\S+/gi, '').replace(/\s+/g, ' ').trim().slice(0, 180);
}

function getLayoutPartCount(layout: MovieRecapPartLayout): 2 | 3 | 4 | 5 {
  if (layout === '2_parts') return 2;
  if (layout === '3_parts') return 3;
  if (layout === '5_parts') return 5;
  return 4;
}

function getActLabelsForLayout(layout: MovieRecapPartLayout, spoilerFree: boolean): string[] {
  if (spoilerFree) {
    if (layout === '2_parts') return ACT_LABELS_2_SPOILER_FREE;
    if (layout === '3_parts') return ACT_LABELS_3_SPOILER_FREE;
    if (layout === '5_parts') return ACT_LABELS_5_SPOILER_FREE;
    return ACT_LABELS_4_SPOILER_FREE;
  }
  if (layout === '2_parts') return ACT_LABELS_2;
  if (layout === '3_parts') return ACT_LABELS_3;
  if (layout === '5_parts') return ACT_LABELS_5;
  return ACT_LABELS_4;
}

function normalizeAspectRatio(raw: unknown): MovieRecapAspectRatio {
  return raw === '9:16' ? '9:16' : '16:9';
}

function getJobDir(jobId: string): string | null {
  if (!isValidMovieRecapJobId(jobId)) return null;
  const resolved = path.resolve(STORAGE_ROOT, jobId);
  if (!resolved.startsWith(STORAGE_ROOT + path.sep)) return null;
  return resolved;
}

async function ensureStorageReady(): Promise<void> {
  if (storageInitialized) return;
  storageInitialized = true;
  try {
    await fs.promises.mkdir(STORAGE_ROOT, { recursive: true });
    if (fs.existsSync(INDEX_FILE)) {
      const raw = await fs.promises.readFile(INDEX_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const now = Date.now();
        jobsCache = parsed
          .filter(
            (j): j is MovieRecapJobRecord =>
              Boolean(j && isValidMovieRecapJobId(j.id) && now - Number(j.createdAt || 0) <= MAX_JOB_AGE_MS)
          )
          .map((j) => {
            if (j.status === 'queued' || j.status === 'resolving' || j.status === 'rendering' || j.status === 'stitching') {
              const allReady = j.parts.every((p) => p.status === 'ready');
              const nextStatus: MovieRecapJobRecord['status'] =
                allReady && j.masterStatus === 'ready' ? 'completed' : 'failed';
              return {
                ...j,
                status: nextStatus,
                statusMessage: allReady ? 'Completado' : 'Interrumpido por reinicio del servidor',
              };
            }
            return j;
          })
          .slice(0, MAX_STORED_JOBS);
      }
    }
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, 'movie_recap_storage_init_failed');
  }
}

async function persistJobsAndPrune(): Promise<void> {
  await fs.promises.mkdir(STORAGE_ROOT, { recursive: true });
  const now = Date.now();
  const sorted = [...jobsCache].sort((a, b) => b.createdAt - a.createdAt);
  const kept: MovieRecapJobRecord[] = [];
  const evicted: MovieRecapJobRecord[] = [];

  for (const job of sorted) {
    if (now - job.createdAt <= MAX_JOB_AGE_MS && kept.length < MAX_STORED_JOBS) {
      kept.push(job);
    } else {
      evicted.push(job);
    }
  }

  jobsCache = kept;
  for (const old of evicted) {
    const dir = getJobDir(old.id);
    if (dir) {
      await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  const tmpFile = `${INDEX_FILE}.tmp`;
  await fs.promises.writeFile(tmpFile, JSON.stringify(kept, null, 2), 'utf8');
  await fs.promises.rename(tmpFile, INDEX_FILE);
}

function getLocalOrigin(): string {
  return `http://127.0.0.1:${Number(ENV.port) || 3000}`;
}

function normalizePlayableUrl(rawUrl: string): string {
  const clean = String(rawUrl || '').trim();
  if (!clean) return '';
  let url = clean;
  if (url.startsWith('/api/')) {
    url = `${getLocalOrigin()}${url}`;
  }
  if (
    (url.includes('/api/providers/vod/') || url.includes('/api/providers/series-stream/')) &&
    !url.includes('raw=1')
  ) {
    url += url.includes('?') ? '&raw=1' : '?raw=1';
  }
  return url;
}

function isLocalLoopbackApiUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return (
      u.protocol === 'http:' &&
      u.hostname === '127.0.0.1' &&
      Number(u.port || 80) === (Number(ENV.port) || 3000) &&
      u.pathname.startsWith('/api/')
    );
  } catch {
    return false;
  }
}

function isAllowedLoopbackRecapUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') return false;
    if (isLocalLoopbackApiUrl(rawUrl)) return true;
    return Boolean(process.env.VITEST || process.env.NODE_ENV === 'test');
  } catch {
    return false;
  }
}

export interface ResolvedRecapStreamCandidate {
  streamUrl: string;
  headers: Record<string, string>;
  headersArgs: string[];
  resolvedLang: string;
  candidateLabel: string;
}

function formatSafeCandidateLabel(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    if (u.pathname.startsWith('/api/')) {
      return `proxy${u.pathname.replace(/[^a-z0-9/_-]/gi, '').slice(0, 28)}`;
    }
    const stem = u.pathname.split('/').filter(Boolean).pop() || '';
    const safeStem = stem.replace(/[^a-z0-9._-]/gi, '').slice(0, 20);
    return safeStem ? `${u.hostname}/${safeStem}` : u.hostname;
  } catch {
    return 'origen-video';
  }
}

export function buildStreamCandidateFromUrl(
  rawUrl: string,
  preferLang: string,
  explicitHeaders?: Record<string, string>
): ResolvedRecapStreamCandidate | null {
  const finalUrl = normalizePlayableUrl(rawUrl);
  if (!finalUrl) return null;
  if (isLocalLoopbackApiUrl(finalUrl)) {
    const ua =
      explicitHeaders?.['User-Agent'] || explicitHeaders?.['user-agent'] || CHROME_UA;
    const ref = explicitHeaders?.Referer || explicitHeaders?.referer || '';
    const headers: Record<string, string> = { 'User-Agent': ua };
    const headersArgs = ['-user_agent', ua];
    if (ref) {
      headers.Referer = ref;
      headersArgs.push('-headers', `Referer: ${ref}\r\n`);
    }
    return {
      streamUrl: finalUrl,
      headers,
      headersArgs,
      resolvedLang: preferLang,
      candidateLabel: formatSafeCandidateLabel(finalUrl),
    };
  }
  try {
    const parsedFinal = new URL(finalUrl);
    if (parsedFinal.protocol !== 'http:' && parsedFinal.protocol !== 'https:') return null;
    const ref =
      explicitHeaders?.Referer ||
      explicitHeaders?.referer ||
      resolveKnownUpstreamReferer(finalUrl) ||
      `${parsedFinal.origin}/`;
    const ua =
      explicitHeaders?.['User-Agent'] ||
      explicitHeaders?.['user-agent'] ||
      getPreferredUpstreamUa(finalUrl);
    const headers: Record<string, string> = {
      'User-Agent': ua,
      ...(ref ? { Referer: ref } : {}),
    };
    const headersArgs = ['-user_agent', ua];
    if (ref) {
      headersArgs.push('-headers', `Referer: ${ref}\r\n`);
    }
    return {
      streamUrl: parsedFinal.href,
      headers,
      headersArgs,
      resolvedLang: preferLang,
      candidateLabel: formatSafeCandidateLabel(parsedFinal.href),
    };
  } catch {
    return null;
  }
}

function isLikelyHtmlBuffer(buf: Buffer): boolean {
  if (!buf || buf.length === 0) return false;
  const head = buf.subarray(0, 280).toString('utf8');
  return /<!doctype|<html|<head|<title|502 bad gateway|404 not found|403 forbidden|access denied/i.test(
    head
  );
}

export async function probeRecapStreamCandidateHealth(
  cand: ResolvedRecapStreamCandidate,
  signal?: AbortSignal
): Promise<{
  healthy: boolean;
  hlsTimeline: HlsMovieTimeline | null;
  durationSec: number | null;
  httpStatus?: number;
  reason?: string;
}> {
  if (signal?.aborted) {
    return { healthy: false, hlsTimeline: null, durationSec: null, reason: 'aborted' };
  }

  if (isHlsCandidateUrl(cand.streamUrl)) {
    const parsedHls = await parseHlsMovieTimelineWithStatus(cand.streamUrl, cand.headers);
    if (!parsedHls.timeline) {
      return {
        healthy: false,
        hlsTimeline: null,
        durationSec: null,
        httpStatus: parsedHls.httpStatus,
        reason: parsedHls.reason || 'hls_playlist_unavailable',
      };
    }
    const timeline = parsedHls.timeline;
    const len = timeline.segments.length;
    const probeIndices = Array.from(
      new Set([0, Math.floor(len * 0.45), Math.floor(len * 0.78)])
    );
    for (let i = 0; i < probeIndices.length; i += 1) {
      if (signal?.aborted) {
        return { healthy: false, hlsTimeline: null, durationSec: null, reason: 'aborted' };
      }
      const segIdx = probeIndices[i];
      let res = await fetchBinaryWithStatus(
        timeline.segments[segIdx].url,
        timeline.headers,
        timeline.segments[segIdx].url.startsWith(getLocalOrigin()),
        9500,
        undefined,
        3
      );
      if (
        (!res.ok || !res.data || res.data.length < 512 || res.contentType.includes('text/html') || isLikelyHtmlBuffer(res.data)) &&
        segIdx + 1 < len
      ) {
        res = await fetchBinaryWithStatus(
          timeline.segments[segIdx + 1].url,
          timeline.headers,
          timeline.segments[segIdx + 1].url.startsWith(getLocalOrigin()),
          9500,
          undefined,
          2
        );
      }
      if (!res.ok || !res.data || res.data.length < 512 || res.contentType.includes('text/html') || isLikelyHtmlBuffer(res.data)) {
        return {
          healthy: false,
          hlsTimeline: null,
          durationSec: null,
          httpStatus: res.status || undefined,
          reason: `hls_segment_${segIdx}_unhealthy_${res.status || 'invalid'}`,
        };
      }
    }
    return {
      healthy: true,
      hlsTimeline: timeline,
      durationSec: timeline.totalDurationSec,
    };
  }

  // Initial byte-range probe with adequate 6.5s timeout for video CDNs/proxies
  const headRange = await fetchBinaryWithStatus(
    cand.streamUrl,
    cand.headers,
    cand.streamUrl.startsWith(getLocalOrigin()),
    6500,
    'bytes=0-2047',
    2
  );
  if (!headRange.ok || !headRange.data || headRange.contentType.includes('text/html') || isLikelyHtmlBuffer(headRange.data)) {
    return {
      healthy: false,
      hlsTimeline: null,
      durationSec: null,
      httpStatus: headRange.status || undefined,
      reason: `head_range_failed_${headRange.status || 'network'}`,
    };
  }

  const probeDurRes = await probeRemoteStreamDurationDetailed(cand.streamUrl, cand.headersArgs);
  const dur = probeDurRes.durationSec;
  if (dur !== null && dur < 60) {
    return {
      healthy: false,
      hlsTimeline: null,
      durationSec: null,
      reason: `duration_too_short_${Math.round(dur)}s`,
    };
  }

  const totalMatch = headRange.contentRange.match(/\/(\d+)$/);
  const totalBytes = totalMatch ? Number(totalMatch[1]) : headRange.contentLength;

  if (totalBytes > 8192) {
    const isLocalStream = cand.streamUrl.startsWith(getLocalOrigin());
    // 1) Sustained chunk check near 15% of file to catch broken/throttled byte-range mirrors early
    const qOffset = Math.max(2048, Math.floor(totalBytes * 0.15));
    const qExpectedLen = Math.min(65536, Math.max(1024, totalBytes - qOffset));
    const qEnd = Math.min(totalBytes - 1, qOffset + qExpectedLen - 1);
    const sustainedRange = await fetchBinaryWithStatus(
      cand.streamUrl,
      cand.headers,
      isLocalStream,
      8500,
      `bytes=${qOffset}-${qEnd}`,
      2
    );
    if (
      (sustainedRange.status !== 206 && sustainedRange.status !== 200) ||
      !sustainedRange.data ||
      sustainedRange.data.length === 0 ||
      sustainedRange.contentType.includes('text/html') ||
      isLikelyHtmlBuffer(sustainedRange.data)
    ) {
      return {
        healthy: false,
        hlsTimeline: null,
        durationSec: null,
        httpStatus: sustainedRange.status || undefined,
        reason: `sustained_range_seek_failed_${sustainedRange.status || 'no_data'}`,
      };
    }

    // 2) Mid-file 55% byte-range parity check
    const midOffset = Math.max(2048, Math.floor(totalBytes * 0.55));
    const midEnd = Math.min(totalBytes - 1, midOffset + 2047);
    const midRange = await fetchBinaryWithStatus(
      cand.streamUrl,
      cand.headers,
      isLocalStream,
      7500,
      `bytes=${midOffset}-${midEnd}`,
      2
    );
    if (
      (midRange.status !== 206 && midRange.status !== 200) ||
      !midRange.data ||
      midRange.data.length === 0 ||
      midRange.contentType.includes('text/html') ||
      isLikelyHtmlBuffer(midRange.data)
    ) {
      return {
        healthy: false,
        hlsTimeline: null,
        durationSec: null,
        httpStatus: midRange.status || undefined,
        reason: `mid_range_seek_failed_${midRange.status || 'no_data'}`,
      };
    }
  }

  if (dur && dur >= 60) {
    return { healthy: true, hlsTimeline: null, durationSec: dur };
  }
  if (totalBytes > 20 * 1024 * 1024) {
    return { healthy: true, hlsTimeline: null, durationSec: dur };
  }

  return {
    healthy: false,
    hlsTimeline: null,
    durationSec: null,
    httpStatus: probeDurRes.httpStatus,
    reason: dur === null ? 'ffprobe_duration_missing_and_small_file' : 'unhealthy_stream',
  };
}

export interface ExtractedTrackInput {
  id?: string;
  label?: string;
  lang?: string;
  sourceUrl?: string;
  resolvedStreamUrl?: string;
  streamUrl?: string;
  url?: string;
  resolverType?: string;
  headers?: Record<string, string>;
}

export function buildOrderedRecapCandidatesFromExtraction(opts: {
  directUrl?: string;
  preferLang?: string;
  title: string;
  extracted?: {
    streamUrl?: string;
    resolvedLang?: string;
    headers?: Record<string, string>;
    tracks?: ExtractedTrackInput[];
  } | null;
  preplay?: {
    success?: boolean;
    resolvedStreamUrl?: string;
    backupStreamUrl?: string | null;
    healthyBackupUrls?: string[];
  } | null;
}): ResolvedRecapStreamCandidate[] {
  const preferLang = String(opts.preferLang || 'ES').toUpperCase();
  const candidates: ResolvedRecapStreamCandidate[] = [];
  const seenUrls = new Set<string>();
  const pushCandidate = (c: ResolvedRecapStreamCandidate | null) => {
    if (!c || seenUrls.has(c.streamUrl)) return;
    seenUrls.add(c.streamUrl);
    candidates.push(c);
  };

  const rawDirect = String(opts.directUrl || '').trim();
  if (rawDirect) {
    pushCandidate(buildStreamCandidateFromUrl(rawDirect, preferLang));
  }

  const tracks = Array.isArray(opts.extracted?.tracks) ? opts.extracted.tracks : [];
  const resolveHeadersForUrl = (targetUrl: string): Record<string, string> | undefined => {
    const matched = tracks.find((t) => {
      const candidatesForTrack = [t.resolvedStreamUrl, t.sourceUrl, t.streamUrl, t.url].filter(
        Boolean
      ) as string[];
      return candidatesForTrack.some(
        (trUrl) => trUrl === targetUrl || targetUrl.includes(encodeURIComponent(trUrl))
      );
    });
    return matched?.headers || opts.extracted?.headers;
  };

  const trackUrlOf = (t: ExtractedTrackInput): string =>
    String(t.resolvedStreamUrl || t.sourceUrl || t.streamUrl || t.url || '').trim();

  // 1) If primary extracted stream matches preferred language (or HLS), prioritize it ahead of fallback foreign MKVs
  const primaryStream = String(opts.extracted?.streamUrl || '').trim();
  const primaryLang = String(opts.extracted?.resolvedLang || preferLang).toUpperCase();
  if (primaryStream && (primaryLang === preferLang || isHlsCandidateUrl(primaryStream))) {
    pushCandidate(
      buildStreamCandidateFromUrl(primaryStream, primaryLang, opts.extracted?.headers)
    );
  }

  // 2) Add tracks matching requested language first (e.g. ES Movidy HLS ahead of AR/FR MKVs)
  for (const tr of tracks) {
    const trUrl = trackUrlOf(tr);
    const trLang = String(tr.lang || opts.extracted?.resolvedLang || preferLang).toUpperCase();
    if (trUrl && trLang === preferLang) {
      pushCandidate(
        buildStreamCandidateFromUrl(trUrl, trLang, tr.headers || opts.extracted?.headers)
      );
    }
  }

  // 3) Verified preplay primary & healthy backups
  if (opts.preplay?.success) {
    if (opts.preplay.resolvedStreamUrl) {
      pushCandidate(
        buildStreamCandidateFromUrl(
          opts.preplay.resolvedStreamUrl,
          preferLang,
          resolveHeadersForUrl(opts.preplay.resolvedStreamUrl)
        )
      );
    }
    if (opts.preplay.backupStreamUrl) {
      pushCandidate(
        buildStreamCandidateFromUrl(
          opts.preplay.backupStreamUrl,
          preferLang,
          resolveHeadersForUrl(opts.preplay.backupStreamUrl)
        )
      );
    }
    if (Array.isArray(opts.preplay.healthyBackupUrls)) {
      for (const u of opts.preplay.healthyBackupUrls) {
        pushCandidate(buildStreamCandidateFromUrl(u, preferLang, resolveHeadersForUrl(u)));
      }
    }
  }

  // 4) Remaining primary stream & fallback language/mirror tracks
  if (primaryStream) {
    pushCandidate(
      buildStreamCandidateFromUrl(primaryStream, primaryLang, opts.extracted?.headers)
    );
  }
  for (const tr of tracks) {
    const trUrl = trackUrlOf(tr);
    if (trUrl) {
      pushCandidate(
        buildStreamCandidateFromUrl(
          trUrl,
          tr.lang || opts.extracted?.resolvedLang || preferLang,
          tr.headers || opts.extracted?.headers
        )
      );
    }
  }

  return candidates;
}

export async function resolveMovieStreamCandidatesForRecap(
  params: StartMovieRecapParams,
  signal?: AbortSignal
): Promise<ResolvedRecapStreamCandidate[]> {
  if (signal?.aborted) return [];
  const preferLang = String(params.preferLang || 'ES').toUpperCase();

  const qs = new URLSearchParams({
    mediaType: 'movie',
    title: params.title,
    preferLang,
    directOnly: '1',
    prefetch: '1',
  });
  if (params.tmdbId && params.tmdbId > 0) qs.set('tmdbId', String(params.tmdbId));
  if (params.origTitle) qs.set('origTitle', params.origTitle);
  if (params.year) qs.set('year', params.year);
  if (params.movidyUrl) qs.set('movidyUrl', params.movidyUrl);
  if (params.gnulaUrl) qs.set('gnulaUrl', params.gnulaUrl);
  if (params.vestUrl) qs.set('vestUrl', params.vestUrl);
  if (params.directUrl) qs.set('directUrl', params.directUrl);

  const tryExtract = async (query: URLSearchParams) => {
    const timeoutSig = AbortSignal.timeout(15_000);
    const mergedSig = signal ? AbortSignal.any([signal, timeoutSig]) : timeoutSig;
    const res = await fetch(`${getLocalOrigin()}/api/extract/stream?${query.toString()}`, {
      headers: { 'User-Agent': CHROME_UA, Accept: 'application/json' },
      signal: mergedSig,
    });
    if (!res.ok) return null;
    return (await res.json().catch(() => null)) as {
      success?: boolean;
      streamUrl?: string;
      resolvedLang?: string;
      headers?: Record<string, string>;
      tracks?: ExtractedTrackInput[];
    } | null;
  };

  let extracted = await tryExtract(qs).catch(() => null);
  if ((!extracted || !extracted.streamUrl) && !signal?.aborted) {
    qs.delete('directOnly');
    qs.delete('movidyUrl');
    extracted = await tryExtract(qs).catch(() => null);
  }
  if (
    (!extracted || !extracted.streamUrl) &&
    params.origTitle &&
    params.origTitle.trim().toLowerCase() !== params.title.trim().toLowerCase() &&
    !signal?.aborted
  ) {
    const origQs = new URLSearchParams(qs);
    origQs.set('title', params.origTitle.trim());
    const origExtracted = await tryExtract(origQs).catch(() => null);
    if (origExtracted && (origExtracted.streamUrl || (origExtracted.tracks && origExtracted.tracks.length > 0))) {
      extracted = origExtracted;
    }
  }

  let preData: {
    success?: boolean;
    resolvedStreamUrl?: string;
    backupStreamUrl?: string | null;
    healthyBackupUrls?: string[];
  } | null = null;

  const hasExtractedHls = Boolean(
    (extracted?.streamUrl && isHlsCandidateUrl(extracted.streamUrl)) ||
      (Array.isArray(extracted?.tracks) &&
        extracted.tracks.some((t) => Boolean(t.resolvedStreamUrl && isHlsCandidateUrl(t.resolvedStreamUrl))))
  );

  if (Array.isArray(extracted?.tracks) && extracted.tracks.length > 0) {
    try {
      const preplayRes = await fetch(`${getLocalOrigin()}/api/verify/preplay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelName: params.title,
          preferLang,
          tracks: extracted.tracks.map((t, idx) => {
            const bestUrl = String(t.resolvedStreamUrl || t.sourceUrl || t.streamUrl || t.url || '').trim();
            return {
              id: t.id || `track_${idx}`,
              label: t.label || params.title,
              lang: t.lang || preferLang,
              sourceUrl: bestUrl,
              resolverType:
                t.resolvedStreamUrl && isHlsCandidateUrl(t.resolvedStreamUrl)
                  ? 'direct_hls'
                  : t.resolverType || 'direct_mp4',
            };
          }),
        }),
        signal: AbortSignal.timeout(hasExtractedHls ? 5_000 : 9_000),
      });
      if (preplayRes.ok) {
        preData = (await preplayRes.json().catch(() => null)) as typeof preData;
      }
    } catch {
      // ignore preplay error, fall through to extracted URLs
    }
  }

  return buildOrderedRecapCandidatesFromExtraction({
    directUrl: params.directUrl,
    preferLang,
    title: params.title,
    extracted,
    preplay: preData,
  });
}

async function resolveMovieStreamForRecap(
  params: StartMovieRecapParams,
  signal?: AbortSignal
): Promise<ResolvedRecapStreamCandidate | null> {
  const candidates = await resolveMovieStreamCandidatesForRecap(params, signal);
  return candidates[0] || null;
}

function probeRemoteStreamDurationDetailed(
  streamUrl: string,
  headersArgs: string[]
): Promise<{ durationSec: number | null; httpStatus?: number }> {
  return new Promise((resolve) => {
    const isHttp = /^https?:\/\//i.test(streamUrl);
    const args = [
      '-v',
      'error',
      ...headersArgs,
      ...(isHttp
        ? [
            '-reconnect',
            '1',
            '-reconnect_streamed',
            '1',
            '-reconnect_delay_max',
            '4',
            '-rw_timeout',
            '10000000',
          ]
        : []),
      '-show_entries',
      'format=duration',
      '-of',
      'default=nw=1:nk=1',
      streamUrl,
    ];
    if (!FFPROBE_BIN.includes('/')) {
      void ensureRuntimeFfmpegBinaries().then(() => {
        execFile(FFPROBE_BIN, args, { timeout: 15_000 }, (err, stdout, stderr) => {
          if (err) {
            const meta = extractFfmpegFailureMeta(`${err.message} ${String(stderr || '')}`);
            resolve({ durationSec: null, httpStatus: meta.httpStatus });
            return;
          }
          const val = Number.parseFloat(String(stdout || '').trim());
          resolve({ durationSec: Number.isFinite(val) && val > 30 ? val : null });
        });
      });
      return;
    }
    execFile(FFPROBE_BIN, args, { timeout: 15_000 }, (err, stdout, stderr) => {
      if (err) {
        const meta = extractFfmpegFailureMeta(`${err.message} ${String(stderr || '')}`);
        resolve({ durationSec: null, httpStatus: meta.httpStatus });
        return;
      }
      const val = Number.parseFloat(String(stdout || '').trim());
      resolve({ durationSec: Number.isFinite(val) && val > 30 ? val : null });
    });
  });
}

interface HlsMovieSegment {
  url: string;
  startSec: number;
  durationSec: number;
  mediaSequence?: number;
  keyUri?: string;
  keyIvHex?: string;
}

interface HlsAudioTrackTimeline {
  initUrl: string | null;
  segments: HlsMovieSegment[];
  isLocal: boolean;
  language?: string;
}

interface HlsMovieTimeline {
  initUrl: string | null;
  segments: HlsMovieSegment[];
  totalDurationSec: number;
  headers: Record<string, string>;
  isLocal: boolean;
  audioTimeline?: HlsAudioTrackTimeline | null;
}

function buildHlsAes128IvBuffer(ivHex: string | undefined, mediaSequence: number): Buffer {
  if (ivHex) {
    const clean = ivHex.replace(/^0x/i, '').trim();
    if (/^[0-9a-f]+$/i.test(clean)) {
      const padded = clean.padStart(32, '0').slice(-32);
      return Buffer.from(padded, 'hex');
    }
  }
  const iv = Buffer.alloc(16, 0);
  const seqBig = BigInt(Math.max(0, Math.floor(mediaSequence)));
  iv.writeBigUInt64BE(seqBig, 8);
  return iv;
}

function decryptAes128HlsSegment(encrypted: Buffer, keyBuf: Buffer, ivBuf: Buffer): Buffer {
  const decipher = crypto.createDecipheriv('aes-128-cbc', keyBuf, ivBuf);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

interface FetchBinaryResult {
  ok: boolean;
  status: number;
  data: Buffer | null;
  contentType: string;
  contentRange: string;
  contentLength: number;
}

async function fetchWithOutboundPolicy(
  url: string,
  headers: Record<string, string>,
  isLocal: boolean,
  timeoutMs: number
): Promise<Response | null> {
  if (isLocal || isAllowedLoopbackRecapUrl(url)) {
    return fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
  }
  const check = await validateSafeOutboundUrl(url).catch(() => ({ safe: false as const }));
  if (!check.safe) {
    return null;
  }
  return streamingFetch(check.url.href, { headers, timeoutMs });
}

async function fetchTextSafeWithStatus(
  url: string,
  headers: Record<string, string>,
  isLocal: boolean,
  timeoutMs = 7000,
  maxAttempts = 3
): Promise<{ ok: boolean; status: number; text: string; finalUrl: string }> {
  let lastStatus = 0;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const r = await fetchWithOutboundPolicy(url, headers, isLocal, timeoutMs);
      if (!r) return { ok: false, status: 403, text: '', finalUrl: url };
      const text = await r.text();
      if (r.ok) {
        return { ok: true, status: r.status, text, finalUrl: r.url || url };
      }
      lastStatus = r.status;
      if ((r.status === 429 || r.status === 502 || r.status === 503 || r.status === 504) && attempt + 1 < maxAttempts) {
        await new Promise((res) => setTimeout(res, 250 * (attempt + 1)));
        continue;
      }
      return { ok: false, status: r.status, text, finalUrl: r.url || url };
    } catch {
      if (attempt + 1 < maxAttempts) {
        await new Promise((res) => setTimeout(res, 250 * (attempt + 1)));
        continue;
      }
    }
  }
  return { ok: false, status: lastStatus, text: '', finalUrl: url };
}

async function fetchBinaryWithStatus(
  url: string,
  headers: Record<string, string>,
  isLocal: boolean,
  timeoutMs = 10_500,
  rangeHeader?: string,
  maxAttempts = 3
): Promise<FetchBinaryResult> {
  const reqHeaders = rangeHeader ? { ...headers, Range: rangeHeader } : headers;
  let lastStatus = 0;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const r = await fetchWithOutboundPolicy(url, reqHeaders, isLocal, timeoutMs);
      if (!r) {
        return { ok: false, status: 403, data: null, contentType: '', contentRange: '', contentLength: 0 };
      }
      const contentType = (r.headers.get('content-type') || '').toLowerCase();
      const contentRange = r.headers.get('content-range') || '';
      const contentLength = Number(r.headers.get('content-length') || 0);
      if (!r.ok && r.status !== 206) {
        lastStatus = r.status;
        if ((r.status === 429 || r.status === 502 || r.status === 503 || r.status === 504) && attempt + 1 < maxAttempts) {
          await new Promise((res) => setTimeout(res, 280 * (attempt + 1)));
          continue;
        }
        return {
          ok: false,
          status: r.status,
          data: null,
          contentType,
          contentRange,
          contentLength,
        };
      }
      const ab = await r.arrayBuffer();
      if (ab.byteLength === 0 || ab.byteLength > 32 * 1024 * 1024) {
        if (attempt + 1 < maxAttempts) {
          await new Promise((res) => setTimeout(res, 280 * (attempt + 1)));
          continue;
        }
        return {
          ok: false,
          status: r.status,
          data: null,
          contentType,
          contentRange,
          contentLength,
        };
      }
      return {
        ok: true,
        status: r.status,
        data: Buffer.from(ab),
        contentType,
        contentRange,
        contentLength,
      };
    } catch {
      if (attempt + 1 < maxAttempts) {
        await new Promise((res) => setTimeout(res, 280 * (attempt + 1)));
        continue;
      }
    }
  }
  return { ok: false, status: lastStatus, data: null, contentType: '', contentRange: '', contentLength: 0 };
}

async function parseHlsMovieTimelineWithStatus(
  streamUrl: string,
  candidateHeaders?: Record<string, string>
): Promise<{ timeline: HlsMovieTimeline | null; httpStatus?: number; reason?: string }> {
  if (!isHlsCandidateUrl(streamUrl)) {
    return { timeline: null, reason: 'not_hls' };
  }
  const isLocal = streamUrl.startsWith(getLocalOrigin());
  const headers: Record<string, string> = {
    'User-Agent':
      candidateHeaders?.['User-Agent'] ||
      candidateHeaders?.['user-agent'] ||
      getPreferredUpstreamUa(streamUrl),
    Accept: '*/*',
  };
  const resolvedRef =
    candidateHeaders?.Referer ||
    candidateHeaders?.referer ||
    (!isLocal ? resolveKnownUpstreamReferer(streamUrl) || `${new URL(streamUrl).origin}/` : '');
  if (resolvedRef) {
    headers.Referer = resolvedRef;
    try {
      headers.Origin = new URL(resolvedRef).origin;
    } catch {
      // ignore invalid referer
    }
  }

  try {
    let cur = await fetchTextSafeWithStatus(streamUrl, headers, isLocal);
    if (!cur.ok || !cur.text.includes('#EXTM3U')) {
      return {
        timeline: null,
        httpStatus: cur.status || undefined,
        reason: cur.ok ? 'invalid_m3u8_header' : `hls_manifest_http_${cur.status || 'err'}`,
      };
    }

    let audioTrackUri: string | null = null;
    let audioTrackLang: string | undefined;

    if (cur.text.includes('#EXT-X-STREAM-INF')) {
      const lines = cur.text.split(/\r?\n/).map((l) => l.trim());
      // Parse any demuxed audio renditions (#EXT-X-MEDIA:TYPE=AUDIO,...)
      const audioRenditions: Array<{
        groupId: string;
        uri: string;
        lang: string;
        name: string;
        isDefault: boolean;
        autoSelect: boolean;
      }> = [];
      for (const l of lines) {
        if (!l.startsWith('#EXT-X-MEDIA:')) continue;
        if (!/TYPE=AUDIO/i.test(l)) continue;
        const uriM = l.match(/URI="([^"]+)"/i);
        if (!uriM?.[1]) continue;
        const grpM = l.match(/GROUP-ID="([^"]+)"/i);
        const langM = l.match(/LANGUAGE="([^"]+)"/i);
        const nameM = l.match(/NAME="([^"]+)"/i);
        audioRenditions.push({
          groupId: grpM?.[1] || '',
          uri: new URL(uriM[1], cur.finalUrl).href,
          lang: (langM?.[1] || '').toLowerCase(),
          name: (nameM?.[1] || '').toLowerCase(),
          isDefault: /DEFAULT=YES/i.test(l),
          autoSelect: /AUTOSELECT=YES/i.test(l),
        });
      }

      let bestUrl: string | null = null;
      let bestBw = -1;
      let bestAudioGroup = '';
      for (let i = 0; i < lines.length; i += 1) {
        if (lines[i].startsWith('#EXT-X-STREAM-INF:')) {
          const bwMatch = lines[i].match(/BANDWIDTH=(\d+)/i);
          const bw = bwMatch ? Number(bwMatch[1]) : 1_200_000;
          const audioGrpMatch = lines[i].match(/AUDIO="([^"]+)"/i);
          const next = lines[i + 1];
          if (next && !next.startsWith('#')) {
            const cand = new URL(next, cur.finalUrl).href;
            if ((bw > bestBw && bw <= 6_500_000) || !bestUrl) {
              bestBw = bw;
              bestUrl = cand;
              bestAudioGroup = audioGrpMatch?.[1] || '';
            }
          }
        }
      }
      if (!bestUrl) return { timeline: null, reason: 'hls_variant_missing' };

      if (audioRenditions.length > 0) {
        const groupMatches = bestAudioGroup
          ? audioRenditions.filter((r) => r.groupId === bestAudioGroup)
          : audioRenditions;
        const pool = groupMatches.length > 0 ? groupMatches : audioRenditions;
        const scoreRendition = (r: (typeof audioRenditions)[number]): number => {
          let sc = 0;
          if (/^es\b|spa|castellano|español|espanol/.test(`${r.lang} ${r.name}`)) sc += 100;
          if (/lat/.test(`${r.lang} ${r.name}`)) sc += 60;
          if (r.isDefault) sc += 30;
          if (r.autoSelect) sc += 15;
          return sc;
        };
        pool.sort((a, b) => scoreRendition(b) - scoreRendition(a));
        audioTrackUri = pool[0]?.uri || null;
        audioTrackLang = pool[0]?.lang || undefined;
      }

      cur = await fetchTextSafeWithStatus(bestUrl, headers, bestUrl.startsWith(getLocalOrigin()));
      if (!cur.ok || !cur.text.includes('#EXTM3U')) {
        return {
          timeline: null,
          httpStatus: cur.status || undefined,
          reason: cur.ok ? 'invalid_variant_m3u8' : `hls_variant_http_${cur.status || 'err'}`,
        };
      }
    }

    const parseMediaPlaylist = (playlistText: string, baseUrl: string) => {
      const lines = playlistText.split(/\r?\n/).map((l) => l.trim());
      let initUrl: string | null = null;
      const segments: HlsMovieSegment[] = [];
      let accSec = 0;
      let pendingDur = 4;
      let mediaSequence = 0;
      let activeKeyUri: string | undefined;
      let activeKeyIvHex: string | undefined;

      for (const line of lines) {
        if (!line) continue;
        if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
          const seq = Number(line.slice('#EXT-X-MEDIA-SEQUENCE:'.length).trim());
          if (Number.isFinite(seq) && seq >= 0) mediaSequence = Math.floor(seq);
        } else if (line.startsWith('#EXT-X-KEY:')) {
          const methodMatch = line.match(/METHOD=([^,\s]+)/i);
          const method = (methodMatch?.[1] || '').toUpperCase();
          if (method === 'NONE' || !method) {
            activeKeyUri = undefined;
            activeKeyIvHex = undefined;
          } else if (method === 'AES-128') {
            const uriMatch = line.match(/URI="([^"]+)"/i);
            if (!uriMatch?.[1]) {
              return { error: 'encrypted_hls_key_uri_missing' as const };
            }
            activeKeyUri = new URL(uriMatch[1], baseUrl).href;
            const ivMatch = line.match(/IV=(0x[0-9a-fA-F]+)/i);
            activeKeyIvHex = ivMatch?.[1];
          } else {
            return { error: 'encrypted_hls_unsupported' as const };
          }
        } else if (line.startsWith('#EXT-X-MAP:')) {
          const m = line.match(/URI="([^"]+)"/i);
          if (m?.[1]) initUrl = new URL(m[1], baseUrl).href;
        } else if (line.startsWith('#EXTINF:')) {
          const m = line.match(/#EXTINF:([0-9.]+)/i);
          pendingDur = m ? Math.max(0.5, Number(m[1])) : 4;
        } else if (!line.startsWith('#')) {
          const segSeq = mediaSequence + segments.length;
          segments.push({
            url: new URL(line, baseUrl).href,
            startSec: accSec,
            durationSec: pendingDur,
            mediaSequence: segSeq,
            ...(activeKeyUri ? { keyUri: activeKeyUri, keyIvHex: activeKeyIvHex } : {}),
          });
          accSec += pendingDur;
          pendingDur = 4;
        }
      }
      return { initUrl, segments, accSec };
    };

    const parsedVideo = parseMediaPlaylist(cur.text, cur.finalUrl);
    if ('error' in parsedVideo && parsedVideo.error) {
      return { timeline: null, reason: parsedVideo.error };
    }
    const { initUrl, segments, accSec } = parsedVideo as {
      initUrl: string | null;
      segments: HlsMovieSegment[];
      accSec: number;
    };

    if (segments.length < 4 || accSec < 120) {
      return { timeline: null, reason: 'hls_too_short' };
    }

    let audioTimeline: HlsAudioTrackTimeline | null = null;
    if (audioTrackUri) {
      const audioRes = await fetchTextSafeWithStatus(
        audioTrackUri,
        headers,
        audioTrackUri.startsWith(getLocalOrigin())
      ).catch(() => null);
      if (audioRes?.ok && audioRes.text.includes('#EXTM3U')) {
        const parsedAudio = parseMediaPlaylist(audioRes.text, audioRes.finalUrl);
        if (!('error' in parsedAudio) && parsedAudio.segments.length >= 2) {
          audioTimeline = {
            initUrl: parsedAudio.initUrl,
            segments: parsedAudio.segments,
            isLocal: audioRes.finalUrl.startsWith(getLocalOrigin()),
            language: audioTrackLang,
          };
        }
      }
    }

    return {
      timeline: {
        initUrl,
        segments,
        totalDurationSec: accSec,
        headers,
        isLocal: cur.finalUrl.startsWith(getLocalOrigin()),
        audioTimeline,
      },
    };
  } catch {
    return { timeline: null, reason: 'hls_parse_exception' };
  }
}

async function parseHlsMovieTimeline(
  streamUrl: string,
  candidateHeaders?: Record<string, string>
): Promise<HlsMovieTimeline | null> {
  const res = await parseHlsMovieTimelineWithStatus(streamUrl, candidateHeaders);
  return res.timeline;
}

const ACT_WINDOWS_2: Array<[number, number]> = [
  [0.05, 0.44],
  [0.52, 0.92],
];

const ACT_WINDOWS_3: Array<[number, number]> = [
  [0.04, 0.28],
  [0.34, 0.64],
  [0.68, 0.92],
];

const ACT_WINDOWS_4: Array<[number, number]> = [
  [0.04, 0.17],
  [0.24, 0.44],
  [0.52, 0.72],
  [0.77, 0.92],
];

const ACT_WINDOWS_5: Array<[number, number]> = [
  [0.04, 0.15],
  [0.21, 0.36],
  [0.42, 0.58],
  [0.63, 0.76],
  [0.80, 0.92],
];

const ACT_WINDOWS_2_SPOILER_FREE: Array<[number, number]> = [
  [0.05, 0.34],
  [0.36, 0.66],
];

const ACT_WINDOWS_3_SPOILER_FREE: Array<[number, number]> = [
  [0.05, 0.24],
  [0.26, 0.46],
  [0.48, 0.68],
];

const ACT_WINDOWS_4_SPOILER_FREE: Array<[number, number]> = [
  [0.05, 0.19],
  [0.21, 0.36],
  [0.38, 0.52],
  [0.54, 0.68],
];

const ACT_WINDOWS_5_SPOILER_FREE: Array<[number, number]> = [
  [0.05, 0.16],
  [0.18, 0.30],
  [0.32, 0.44],
  [0.46, 0.57],
  [0.58, 0.68],
];

function getActWindowsForLayout(
  layout: MovieRecapPartLayout,
  spoilerFree: boolean
): Array<[number, number]> {
  if (spoilerFree) {
    if (layout === '2_parts') return ACT_WINDOWS_2_SPOILER_FREE;
    if (layout === '3_parts') return ACT_WINDOWS_3_SPOILER_FREE;
    if (layout === '5_parts') return ACT_WINDOWS_5_SPOILER_FREE;
    return ACT_WINDOWS_4_SPOILER_FREE;
  }
  if (layout === '2_parts') return ACT_WINDOWS_2;
  if (layout === '3_parts') return ACT_WINDOWS_3;
  if (layout === '5_parts') return ACT_WINDOWS_5;
  return ACT_WINDOWS_4;
}

export function computePartScenePlan(
  sourceDurationSec: number,
  layout: MovieRecapPartLayout,
  opts?: {
    targetDurationMin?: MovieRecapDurationMin;
    spoilerFree?: boolean;
    aiChapterWindows?: Array<{ partKey: string; actTitle?: string; startPct: number; endPct: number }>;
  }
): Array<{
  partNumber: number;
  partKey: 'part-1' | 'part-2' | 'part-3' | 'part-4' | 'part-5';
  actTitle: string;
  scenes: Array<{ startSec: number; durationSec: number }>;
}> {
  const partCount = getLayoutPartCount(layout);
  const scenesPerPart = 3;
  const targetDurationMin = normalizeDurationMin(opts?.targetDurationMin);
  const totalTargetSec = targetDurationMin * 60;
  const partTargetSec = Math.round(totalTargetSec / partCount);
  const sceneDur = Math.max(10, Math.round(partTargetSec / scenesPerPart));
  const spoilerFree = Boolean(opts?.spoilerFree);

  const labels = getActLabelsForLayout(layout, spoilerFree);
  const actWindows = getActWindowsForLayout(layout, spoilerFree);

  const maxAllowedStartRatio = spoilerFree ? 0.68 : 0.94;
  const minAllowedStartRatio = 0.04;

  const plan: Array<{
    partNumber: number;
    partKey: 'part-1' | 'part-2' | 'part-3' | 'part-4' | 'part-5';
    actTitle: string;
    scenes: Array<{ startSec: number; durationSec: number }>;
  }> = [];

  for (let p = 0; p < partCount; p += 1) {
    const partNum = p + 1;
    const partKey = `part-${partNum}` as 'part-1' | 'part-2' | 'part-3' | 'part-4' | 'part-5';
    const aiWin = opts?.aiChapterWindows?.find((w) => w.partKey === partKey);
    const defaultWin = actWindows[p] || [0.05, 0.68];
    const winStartFrac =
      aiWin && Number.isFinite(aiWin.startPct) && aiWin.startPct >= 0.02 && aiWin.startPct < maxAllowedStartRatio
        ? aiWin.startPct
        : defaultWin[0];
    const winEndFrac =
      aiWin && Number.isFinite(aiWin.endPct) && aiWin.endPct > winStartFrac + 0.05
        ? Math.min(maxAllowedStartRatio, aiWin.endPct)
        : defaultWin[1];

    const minSec = Math.max(18, Math.round(sourceDurationSec * minAllowedStartRatio));
    const maxWindowEnd = Math.max(
      minSec + sceneDur,
      Math.round(sourceDurationSec * Math.min(maxAllowedStartRatio, winEndFrac)) - sceneDur
    );
    const winStart = Math.max(minSec, Math.round(sourceDurationSec * winStartFrac));
    const winEnd = Math.max(winStart, maxWindowEnd);
    const span = Math.max(0, winEnd - winStart);

    const scenes: Array<{ startSec: number; durationSec: number }> = [];
    for (let s = 0; s < scenesPerPart; s += 1) {
      const localFrac = scenesPerPart > 1 ? s / (scenesPerPart - 1) : 0.5;
      const rawStart = winStart + span * localFrac;
      const hardCap = Math.min(
        Math.max(18, sourceDurationSec - sceneDur - 8),
        Math.round(sourceDurationSec * maxAllowedStartRatio)
      );
      const clampedStart = Math.max(minSec, Math.min(Math.max(minSec, hardCap), rawStart));
      scenes.push({
        startSec: Math.round(clampedStart),
        durationSec: sceneDur,
      });
    }
    plan.push({
      partNumber: partNum,
      partKey,
      actTitle: sanitizeClipText(aiWin?.actTitle || labels[p] || `Parte ${partNum}`, 42) || `Parte ${partNum}`,
      scenes,
    });
  }

  return plan;
}

export interface SubtitleCuePlan {
  text: string;
}

export interface SceneSubtitleCue {
  text: string;
  startOffsetSec: number;
  endOffsetSec: number;
}

interface IntelligentNarrativePlanResult {
  narrations: Record<string, string>;
  subtitles: Record<string, SubtitleCuePlan[]>;
  summaries: Record<string, string>;
  chapterWindows: Array<{ partKey: string; actTitle: string; startPct: number; endPct: number }>;
}

export function wrapSubtitleLines(rawText: string, maxCharsPerLine = 44): string[] {
  const clean = sanitizeClipText(rawText, maxCharsPerLine * 2 + 12);
  if (!clean) return [];
  if (clean.length <= maxCharsPerLine) return [clean];
  const words = clean.split(/\s+/);
  let line1 = '';
  let line2 = '';
  for (const w of words) {
    if (!line2 && (line1 ? `${line1} ${w}` : w).length <= maxCharsPerLine) {
      line1 = line1 ? `${line1} ${w}` : w;
    } else {
      const candidate = line2 ? `${line2} ${w}` : w;
      if (candidate.length <= maxCharsPerLine + 6) {
        line2 = candidate;
      } else {
        break;
      }
    }
  }
  return line2 ? [line1, line2] : [line1];
}

function buildFallbackNarrativePlan(opts: {
  title: string;
  parts: Array<{ partKey: string; partNumber: number; actTitle: string }>;
  spoilerFree: boolean;
}): IntelligentNarrativePlanResult {
  const subtitles: Record<string, SubtitleCuePlan[]> = {};
  const summaries: Record<string, string> = {};
  const defaultGuides = opts.spoilerFree
    ? [
        [
          `${opts.title}: conocemos el mundo inicial y la motivación del protagonista.`,
          'Se presenta la calma previa antes de que cambie el equilibrio de la historia.',
        ],
        [
          'Surge el detonante principal que obliga a tomar una decisión difícil.',
          'Los primeros obstáculos revelan las alianzas y tensiones entre personajes.',
        ],
        [
          'El conflicto escala mientras se descubren pistas clave sin adelantar el final.',
          'La tensión crece en el nudo central y prepara el desenlace de la película.',
        ],
        [
          'Los protagonistas asumen el reto mayor de la trama (resumen sin spoilers).',
          'Todo queda preparado para el desenlace final que descubrirás viendo la obra.',
        ],
      ]
    : [
        [
          `${opts.title}: conocemos el escenario inicial y la meta del protagonista.`,
          'Una situación inesperada rompe la rutina y da comienzo al viaje narrativo.',
        ],
        [
          'El detonante impulsa la acción: nuevas alianzas, conflictos y decisiones clave.',
          'El nudo complica la misión y eleva lo que está en juego para cada personaje.',
        ],
        [
          'Giro argumental: una revelación inesperada cambia por completo el rumbo.',
          'Las consecuencias del giro llevan a los protagonistas al límite emocional.',
        ],
        [
          'Clímax decisivo: todo lo construido converge en el enfrentamiento final.',
          'Resolución de los arcos principales y cierre de la historia.',
        ],
      ];

  opts.parts.forEach((p, idx) => {
    const cues = defaultGuides[Math.min(idx, defaultGuides.length - 1)] || defaultGuides[0];
    summaries[p.partKey] = `${p.actTitle}: ${cues[0]}`;
    subtitles[p.partKey] = cues.map((text) => ({ text }));
  });

  return {
    narrations: {},
    subtitles,
    summaries,
    chapterWindows: [],
  };
}

async function planIntelligentMovieNarrativeWithGemini(opts: {
  title: string;
  origTitle?: string;
  year?: string;
  parts: Array<{ partKey: string; partNumber: number; actTitle: string }>;
  spoilerFree: boolean;
  narrationEnabled: boolean;
  targetDurationMin: MovieRecapDurationMin;
  signal?: AbortSignal;
}): Promise<IntelligentNarrativePlanResult> {
  const fallback = buildFallbackNarrativePlan({
    title: opts.title,
    parts: opts.parts,
    spoilerFree: opts.spoilerFree,
  });
  const apiKey = process.env.GEMINI_API_KEY || '';
  if (!isPaidAiFeaturesEnabled() || !apiKey || opts.signal?.aborted) {
    return fallback;
  }

  try {
    const ai = getGenAiClient();

    const partsPrompt = opts.parts
      .map((p) => `${p.partKey} (${p.actTitle})`)
      .join(', ');

    const spoilerInstruction = opts.spoilerFree
      ? 'REGLA ESTRICTA: MODO SIN SPOILERS. No excedas startPct/endPct de 0.68 ni reveles el final.'
      : 'Cubre los 4 actos dramáticos reales: Planteamiento, Detonante y Nudo, Giro Argumental y Clímax en orden cronológico real.';

    const timeoutSig = AbortSignal.timeout(14_000);
    const aiSig = opts.signal ? AbortSignal.any([opts.signal, timeoutSig]) : timeoutSig;
    let aiTimer: NodeJS.Timeout | undefined;
    const response = await Promise.race([
      generateContentWithResilience(ai, {
        model: 'gemini-4-hydrogen',
        contents:
          `Película: "${opts.title}"${opts.origTitle ? ` (${opts.origTitle})` : ''}${opts.year ? ` [${opts.year}]` : ''}. ` +
          `Duración del resumen: ${opts.targetDurationMin} minutos en ${opts.parts.length} actos (${partsPrompt}). ` +
          `Diseña capítulos narrativos coherentes (rangos porcentuales cronológicos startPct..endPct entre 0.04 y ${opts.spoilerFree ? '0.68' : '0.94'}), ` +
          `un resumen breve (summary), y 3 subtítulos explicativos en español por acto (subtitles: máximo 82 caracteres por frase) que cuenten qué ocurre en pantalla, motivaciones y giros clave.` +
          `${opts.narrationEnabled ? ' Incluye también una narración hablada breve (máximo 24 palabras).' : ''}`,
        config: {
          abortSignal: aiSig,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            `Eres un guionista y editor profesional de resúmenes cinematográficos guiados en español neutro. ${spoilerInstruction}`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              chapters: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    partKey: { type: Type.STRING },
                    actTitle: { type: Type.STRING },
                    startPct: { type: Type.NUMBER },
                    endPct: { type: Type.NUMBER },
                    summary: { type: Type.STRING },
                    subtitles: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          text: { type: Type.STRING },
                        },
                      },
                    },
                    narration: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      }),
      new Promise<never>((_, reject) => {
        aiTimer = setTimeout(() => reject(new Error('Gemini narrative plan timeout')), 14_500);
      }),
    ]).finally(() => {
      if (aiTimer) clearTimeout(aiTimer);
    });

    const parsed = parseGeminiJson<{
      chapters?: Array<{
        partKey?: string;
        actTitle?: string;
        startPct?: number;
        endPct?: number;
        summary?: string;
        subtitles?: Array<{ text?: string }>;
        narration?: string;
      }>;
    }>(response.text ?? '{}', {});
    const narrations: Record<string, string> = {};
    const subtitles: Record<string, SubtitleCuePlan[]> = { ...fallback.subtitles };
    const summaries: Record<string, string> = { ...fallback.summaries };
    const chapterWindows: IntelligentNarrativePlanResult['chapterWindows'] = [];
    for (const item of parsed.chapters || []) {
      if (!item.partKey) continue;
      if (opts.narrationEnabled && item.narration) {
        narrations[item.partKey] = item.narration.trim();
      }
      if (item.summary && item.summary.trim()) {
        summaries[item.partKey] = item.summary.trim();
      }
      if (Array.isArray(item.subtitles)) {
        const cleanCues = item.subtitles
          .map((s) => ({ text: sanitizeClipText(s?.text || '', 88) }))
          .filter((s) => s.text.length >= 10)
          .slice(0, 3);
        if (cleanCues.length > 0) {
          subtitles[item.partKey] = cleanCues;
        }
      }
      if (typeof item.startPct === 'number' && typeof item.endPct === 'number') {
        chapterWindows.push({
          partKey: item.partKey,
          actTitle: item.actTitle || '',
          startPct: item.startPct,
          endPct: item.endPct,
        });
      }
    }
    return { narrations, subtitles, summaries, chapterWindows };
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, 'movie_recap_ai_script_skipped');
    return fallback;
  }
}

function buildSceneSubtitleCues(
  partCues: SubtitleCuePlan[],
  sceneIndex: number,
  totalScenes: number,
  sceneDurationSec: number
): SceneSubtitleCue[] {
  if (!partCues.length || sceneDurationSec < 5) return [];
  const cue = partCues[sceneIndex % partCues.length];
  const nextCue = partCues[(sceneIndex + 1) % partCues.length];
  if (sceneDurationSec >= 16 && partCues.length >= 2 && nextCue && nextCue.text !== cue.text && totalScenes <= 3) {
    const mid = Math.round(sceneDurationSec * 0.5);
    return [
      { text: cue.text, startOffsetSec: 0.8, endOffsetSec: Math.max(4, mid - 0.5) },
      { text: nextCue.text, startOffsetSec: mid + 0.3, endOffsetSec: Math.max(mid + 3, sceneDurationSec - 0.8) },
    ];
  }
  return [
    {
      text: cue.text,
      startOffsetSec: 0.8,
      endOffsetSec: Math.max(4, sceneDurationSec - 0.8),
    },
  ];
}

function probeRemoteKeyframesNear(
  streamUrl: string,
  headersArgs: string[],
  targetStartSec: number
): Promise<number[]> {
  return new Promise((resolve) => {
    const winStart = Math.max(0, Math.floor(targetStartSec - 4));
    const args = [
      '-v',
      'error',
      ...headersArgs,
      '-read_intervals',
      `${winStart}%+10`,
      '-skip_frame',
      'nokey',
      '-select_streams',
      'v:0',
      '-show_entries',
      'packet=pts_time',
      '-of',
      'csv=p=0',
      streamUrl,
    ];
    execFile(FFPROBE_BIN, args, { timeout: 4500 }, (err, stdout) => {
      if (err) {
        resolve([]);
        return;
      }
      const pts = String(stdout || '')
        .split(/\r?\n/)
        .map((l) => Number.parseFloat(l.trim()))
        .filter((n) => Number.isFinite(n) && n >= 0);
      resolve(pts);
    });
  });
}

async function snapStartToKeyframeAndSceneCut(opts: {
  targetStartSec: number;
  hlsTimeline: HlsMovieTimeline | null;
  streamUrl: string;
  headersArgs: string[];
  minSec: number;
  maxSec: number;
}): Promise<number> {
  const clampTarget = (val: number) =>
    Math.round(Math.max(opts.minSec, Math.min(opts.maxSec, val)));

  if (opts.hlsTimeline && opts.hlsTimeline.segments.length > 0) {
    let bestStart = opts.targetStartSec;
    let bestDist = Infinity;
    for (const seg of opts.hlsTimeline.segments) {
      const dist = Math.abs(seg.startSec - opts.targetStartSec);
      if (dist < bestDist) {
        bestDist = dist;
        bestStart = seg.startSec;
      }
    }
    if (bestDist <= 12) {
      return clampTarget(bestStart);
    }
  }

  const keyframes = await probeRemoteKeyframesNear(
    opts.streamUrl,
    opts.headersArgs,
    opts.targetStartSec
  ).catch(() => []);
  if (keyframes.length > 0) {
    let bestKf = opts.targetStartSec;
    let bestDist = Infinity;
    for (const kf of keyframes) {
      const dist = Math.abs(kf - opts.targetStartSec);
      if (dist < bestDist) {
        bestDist = dist;
        bestKf = kf;
      }
    }
    if (bestDist <= 6) {
      return clampTarget(bestKf);
    }
  }

  return clampTarget(opts.targetStartSec);
}

async function synthesizeAndMixPartNarration(opts: {
  partPath: string;
  narrationText: string;
  workDir: string;
  partKey: string;
  signal?: AbortSignal;
}): Promise<void> {
  const apiKey = process.env.GEMINI_API_KEY || '';
  if (!apiKey || !opts.narrationText || opts.signal?.aborted) return;

  const wavPath = path.join(opts.workDir, `nar_${opts.partKey}.wav`);
  const mixedPath = path.join(opts.workDir, `mixed_${opts.partKey}.mp4`);

  try {
    const wavBuffer = await synthesizeSpanishVoiceoverWav({
      text: opts.narrationText,
      voiceName: 'Charon',
      style: 'Warm cinematic movie recap narrator in Spanish',
      signal: opts.signal,
    });
    if (!wavBuffer || opts.signal?.aborted) return;
    await fs.promises.writeFile(wavPath, wavBuffer);

    const spec = await probeClipVideoSpec(opts.partPath);
    const args: string[] = ['-y', '-threads', '2', '-i', opts.partPath, '-i', wavPath];

    if (spec?.hasAudio) {
      args.push(
        '-filter_complex',
        '[0:a]aresample=async=1:first_pts=0,aformat=sample_rates=44100:channel_layouts=stereo,volume=0.30[bg];[1:a]aresample=44100,aformat=sample_rates=44100:channel_layouts=stereo,volume=1.25[nar];[bg][nar]amix=inputs=2:duration=first:dropout_transition=2,volume=1.8,alimiter=limit=0.95[aout]',
        '-map',
        '0:v:0',
        '-map',
        '[aout]',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-ar',
        '44100',
        '-ac',
        '2',
        '-movflags',
        '+faststart',
        mixedPath
      );
    } else {
      args.push(
        '-filter_complex',
        '[1:a]aresample=44100,aformat=sample_rates=44100:channel_layouts=stereo[nar]',
        '-map',
        '0:v:0',
        '-map',
        '[nar]',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-ar',
        '44100',
        '-ac',
        '2',
        '-shortest',
        '-movflags',
        '+faststart',
        mixedPath
      );
    }

    await runFfmpegClipRender(args, 45_000, { signal: opts.signal });
    if (fs.existsSync(mixedPath) && fs.statSync(mixedPath).size > 16_384) {
      await fs.promises.rename(mixedPath, opts.partPath);
    }
  } catch (err) {
    logger.warn({ partKey: opts.partKey, err: (err as Error)?.message }, 'movie_recap_tts_mix_skipped');
  } finally {
    await fs.promises.rm(wavPath, { force: true }).catch(() => {});
    await fs.promises.rm(mixedPath, { force: true }).catch(() => {});
  }
}

async function runSceneTranscodeFfmpeg(opts: {
  inputPath: string;
  audioInputPath?: string | null;
  audioStartSec?: number;
  isLocalInput: boolean;
  headersArgs: string[];
  startSec: number;
  durationSec: number;
  aspectRatio: MovieRecapAspectRatio;
  badgeText: string;
  subtitleCues?: SceneSubtitleCue[];
  outputPath: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  onProgress?: (progress: FfmpegRenderProgress) => void;
}): Promise<void> {
  const {
    inputPath,
    audioInputPath,
    audioStartSec,
    isLocalInput,
    headersArgs,
    startSec,
    durationSec,
    aspectRatio,
    badgeText,
    subtitleCues,
    outputPath,
    signal,
    onProgress,
  } = opts;

  const safeBadge = sanitizeClipText(badgeText, 46);
  const hasLogo = fs.existsSync(LOGO_MARK_PATH);
  const isVertical = aspectRatio === '9:16';
  const hasSeparateAudio = Boolean(audioInputPath);
  const logoInputIdx = hasSeparateAudio ? 2 : 1;
  const audioMapTarget = hasSeparateAudio ? '1:a:0?' : '0:a:0?';

  let vf = isVertical
    ? '[0:v]split=2[bg][fg];' +
      '[bg]scale=144:256:force_original_aspect_ratio=increase,crop=144:256,boxblur=6:1,eq=brightness=-0.24,scale=576:1024:flags=fast_bilinear,fps=30,settb=1/30,format=yuv420p,setsar=1[bgblur];' +
      '[fg]scale=576:-2:force_original_aspect_ratio=decrease,fps=30,settb=1/30,format=yuv420p,setsar=1[fgscaled];' +
      '[bgblur][fgscaled]overlay=(W-w)/2:(H-h)/2,fps=30,settb=1/30,format=yuv420p,setsar=1[base]'
    : '[0:v]scale=1280:720:flags=fast_bilinear:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=#05060A,fps=30,settb=1/30,format=yuv420p,setsar=1[base]';

  if (hasLogo) {
    const wmText = buildDrawtextFilter({
      text: 'RIFFAN TV',
      x: 56,
      y: 28,
      fontsize: 15,
      fontcolor: 'white@0.95',
      bold: true,
    });
    vf +=
      `;[base]drawbox=x=16:y=16:w=166:h=40:color=black@0.70:t=fill[bx];` +
      `[${logoInputIdx}:v]scale=26:26,format=rgba[lg];` +
      `[bx][lg]overlay=23:23[wlg];` +
      `[wlg]${wmText}`;
  } else {
    const wmText = buildDrawtextFilter({
      text: 'RIFFAN TV',
      x: 26,
      y: 26,
      fontsize: 16,
      fontcolor: 'white@0.95',
      bold: true,
    });
    vf += `;[base]drawbox=x=16:y=16:w=126:h=36:color=black@0.70:t=fill,${wmText}`;
  }

  if (safeBadge) {
    const badgeDraw = buildDrawtextFilter({
      text: safeBadge,
      x: 18,
      y: isVertical ? 'h-54' : 'h-38',
      fontsize: 15,
      fontcolor: 'white@0.92',
      bold: true,
      box: true,
      boxcolor: 'black@0.72',
      boxborderw: 6,
    });
    vf += `,${badgeDraw}`;
  }

  if (subtitleCues && subtitleCues.length > 0) {
    for (const cue of subtitleCues) {
      const lines = wrapSubtitleLines(cue.text, isVertical ? 32 : 46);
      if (lines.length === 0) continue;
      const enableExpr = `between(t,${cue.startOffsetSec.toFixed(1)},${cue.endOffsetSec.toFixed(1)})`;
      if (lines.length === 1) {
        vf += `,${buildDrawtextFilter({
          text: lines[0],
          x: '(w-text_w)/2',
          y: isVertical ? 'h-126' : 'h-92',
          fontsize: isVertical ? 20 : 23,
          fontcolor: 'white@0.98',
          bold: true,
          box: true,
          boxcolor: 'black@0.80',
          boxborderw: 8,
          shadowcolor: 'black@0.9',
          shadowx: 1,
          shadowy: 1,
          enableExpr,
        })}`;
      } else {
        vf += `,${buildDrawtextFilter({
          text: lines[0],
          x: '(w-text_w)/2',
          y: isVertical ? 'h-158' : 'h-124',
          fontsize: isVertical ? 19 : 22,
          fontcolor: 'white@0.98',
          bold: true,
          box: true,
          boxcolor: 'black@0.80',
          boxborderw: 8,
          shadowcolor: 'black@0.9',
          shadowx: 1,
          shadowy: 1,
          enableExpr,
        })},${buildDrawtextFilter({
          text: lines[1],
          x: '(w-text_w)/2',
          y: isVertical ? 'h-124' : 'h-90',
          fontsize: isVertical ? 19 : 22,
          fontcolor: 'white@0.98',
          bold: true,
          box: true,
          boxcolor: 'black@0.80',
          boxborderw: 8,
          shadowcolor: 'black@0.9',
          shadowx: 1,
          shadowy: 1,
          enableExpr,
        })}`;
      }
    }
  }

  vf += ',format=yuv420p[vout]';

  const buildArgs = (audioFilter: string): string[] => {
    const cmd: string[] = [
      '-y',
      '-threads',
      '1',
      ...(isLocalInput
        ? []
        : [
            ...headersArgs,
            '-reconnect',
            '1',
            '-reconnect_streamed',
            '1',
            '-reconnect_delay_max',
            '3',
          ]),
      '-ss',
      String(startSec),
      '-i',
      inputPath,
    ];
    if (hasSeparateAudio && audioInputPath) {
      cmd.push('-ss', String(typeof audioStartSec === 'number' ? audioStartSec : startSec), '-i', audioInputPath);
    }
    if (hasLogo) {
      cmd.push('-i', LOGO_MARK_PATH);
    }
    cmd.push(
      '-t',
      String(durationSec),
      '-filter_complex',
      vf,
      '-map',
      '[vout]',
      '-map',
      audioMapTarget,
      '-af',
      audioFilter,
      '-c:v',
      'libx264',
      '-profile:v',
      'high',
      '-level:v',
      '4.1',
      '-preset',
      'ultrafast',
      '-tune',
      'zerolatency',
      '-crf',
      '23',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-ar',
      '44100',
      '-ac',
      '2',
      '-movflags',
      '+faststart',
      '-shortest',
      outputPath
    );
    return cmd;
  };

  const renderTimeoutMs = opts.timeoutMs ?? (isLocalInput ? 45_000 : 120_000);
  try {
    await runFfmpegClipRenderWithTextFallback(
      buildArgs('aresample=async=1:first_pts=0,aformat=sample_rates=44100:channel_layouts=stereo,volume=0.82,loudnorm=I=-16:TP=-1.5:LRA=11'),
      renderTimeoutMs,
      { signal, expectedDurationSec: durationSec, onProgress }
    );
  } catch (err) {
    if (signal?.aborted) throw err;
    await runFfmpegClipRenderWithTextFallback(
      buildArgs('aresample=async=1:first_pts=0,aformat=sample_rates=44100:channel_layouts=stereo,volume=0.92'),
      renderTimeoutMs,
      { signal, expectedDurationSec: durationSec, onProgress }
    );
  }
}

interface LocalRangeProxyTracker {
  lastFailureStatus?: number;
  lastFailureReason?: string;
}

async function withLocalSceneRangeProxy<T>(
  upstreamUrl: string,
  upstreamHeaders: Record<string, string>,
  candidateLabel: string,
  signal: AbortSignal | undefined,
  fn: (proxyUrl: string, tracker: LocalRangeProxyTracker) => Promise<T>
): Promise<T> {
  const tracker: LocalRangeProxyTracker = {};
  const headCache = new Map<string, { status: number; headers: Record<string, string>; body: Buffer }>();
  const isLocal = upstreamUrl.startsWith(getLocalOrigin());

  const fetchUpstreamOnce = async (
    method: string,
    rangeHeader: string | undefined,
    reqAbort: AbortController
  ): Promise<Response | null> => {
    const hdrs: Record<string, string> = { ...upstreamHeaders };
    if (rangeHeader) hdrs.Range = rangeHeader;
    const timeoutSig = AbortSignal.timeout(45_000);
    const merged = signal
      ? AbortSignal.any([signal, reqAbort.signal, timeoutSig])
      : AbortSignal.any([reqAbort.signal, timeoutSig]);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        let res: Response | null = null;
        if (isLocal || isAllowedLoopbackRecapUrl(upstreamUrl)) {
          res = await fetch(upstreamUrl, { method, headers: hdrs, signal: merged });
        } else {
          const check = await validateSafeOutboundUrl(upstreamUrl).catch(() => ({ safe: false as const }));
          if (!check.safe) {
            tracker.lastFailureStatus = 403;
            tracker.lastFailureReason = 'blocked_outbound_url';
            return null;
          }
          res = await streamingFetch(check.url.href, {
            method,
            headers: hdrs,
            signal: merged,
            timeoutMs: 45_000,
          });
        }
        if (method === 'HEAD' && res && (res.status === 405 || res.status === 501 || res.status === 502)) {
          const getHdrs = { ...hdrs, Range: 'bytes=0-1023' };
          const getRes = (isLocal || isAllowedLoopbackRecapUrl(upstreamUrl))
            ? await fetch(upstreamUrl, { method: 'GET', headers: getHdrs, signal: merged })
            : await streamingFetch(upstreamUrl, { method: 'GET', headers: getHdrs, signal: merged, timeoutMs: 45_000 });
          if (getRes && (getRes.ok || getRes.status === 206)) {
            return getRes;
          }
        }
        if ((res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504) && attempt < 2) {
          tracker.lastFailureStatus = res.status;
          await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
          continue;
        }
        return res;
      } catch {
        if (signal?.aborted || reqAbort.signal.aborted) return null;
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
          continue;
        }
      }
    }
    return null;
  };

  const server = http.createServer(async (req, res) => {
    const reqAbort = new AbortController();
    req.on('close', () => {
      reqAbort.abort();
    });

    try {
      const method = req.method === 'HEAD' ? 'HEAD' : 'GET';
      const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;
      const cacheKey = method === 'GET' && rangeHeader ? rangeHeader : '';
      if (cacheKey && headCache.has(cacheKey)) {
        const cached = headCache.get(cacheKey)!;
        res.writeHead(cached.status, cached.headers);
        res.end(cached.body);
        return;
      }

      const upRes = await fetchUpstreamOnce(method, rangeHeader, reqAbort);
      if (!upRes) {
        const st = tracker.lastFailureStatus || 502;
        res.writeHead(st, { 'Content-Type': 'text/plain' });
        res.end(`Upstream unavailable (${st})`);
        return;
      }

      const ct = (upRes.headers.get('content-type') || '').toLowerCase();
      if (!upRes.ok && upRes.status !== 206) {
        tracker.lastFailureStatus = upRes.status;
        tracker.lastFailureReason = `${candidateLabel} HTTP ${upRes.status}`;
        res.writeHead(upRes.status, { 'Content-Type': 'text/plain' });
        res.end(`Upstream HTTP ${upRes.status}`);
        return;
      }
      if (ct.includes('text/html')) {
        tracker.lastFailureStatus = 502;
        tracker.lastFailureReason = `${candidateLabel} returned HTML instead of media`;
        res.writeHead(502, { 'Content-Type': 'text/plain' });
        res.end('Upstream HTML response');
        return;
      }

      // Upstream succeeded (possibly after a transient 502/503/504 retry); clear stale failure status
      tracker.lastFailureStatus = undefined;
      tracker.lastFailureReason = undefined;

      const fwdHeaders: Record<string, string> = {};
      for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
        const v = upRes.headers.get(h);
        if (v) fwdHeaders[h] = v;
      }

      if (method === 'HEAD') {
        res.writeHead(upRes.status, fwdHeaders);
        res.end();
        return;
      }

      // Cache tiny header byte-range reads (e.g., moov probe) in memory
      const rangeMatch = rangeHeader?.match(/^bytes=(\d+)-(\d+)$/i);
      const rLen = rangeMatch ? Number(rangeMatch[2]) - Number(rangeMatch[1]) + 1 : 0;
      if (rangeMatch && Number(rangeMatch[1]) <= 262_144 && rLen > 0 && rLen <= 524_288) {
        const buf = Buffer.from(await upRes.arrayBuffer());
        if (isLikelyHtmlBuffer(buf)) {
          tracker.lastFailureStatus = 502;
          tracker.lastFailureReason = `${candidateLabel} returned HTML payload`;
          res.writeHead(502, { 'Content-Type': 'text/plain' });
          res.end('HTML payload rejected');
          return;
        }
        headCache.set(cacheKey, { status: upRes.status, headers: fwdHeaders, body: buf });
        res.writeHead(upRes.status, fwdHeaders);
        res.end(buf);
        return;
      }

      res.writeHead(upRes.status, fwdHeaders);
      if (upRes.body) {
        const nodeStream = Readable.fromWeb(upRes.body as unknown as import('stream/web').ReadableStream);
        nodeStream.on('error', () => {
          if (!res.headersSent) res.writeHead(502);
          res.end();
        });
        req.on('close', () => {
          nodeStream.destroy();
        });
        nodeStream.pipe(res);
      } else {
        const buf = Buffer.from(await upRes.arrayBuffer());
        res.end(buf);
      }
    } catch {
      if (!tracker.lastFailureStatus) {
        tracker.lastFailureStatus = 502;
        tracker.lastFailureReason = `${candidateLabel} range relay error`;
      }
      if (!res.headersSent) {
        res.writeHead(tracker.lastFailureStatus || 502, { 'Content-Type': 'text/plain' });
      }
      res.end();
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const proxyUrl = `http://127.0.0.1:${port}/scene.mp4`;
  try {
    return await fn(proxyUrl, tracker);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

export async function renderSceneSegmentFast(opts: {
  streamUrl: string;
  headers?: Record<string, string>;
  headersArgs: string[];
  candidateLabel?: string;
  hlsTimeline: HlsMovieTimeline | null;
  speedMode: MovieRecapSpeedMode;
  aspectRatio: MovieRecapAspectRatio;
  startSec: number;
  durationSec: number;
  outputPath: string;
  workDir: string;
  badgeText: string;
  subtitleCues?: SceneSubtitleCue[];
  signal?: AbortSignal;
  onProgress?: (progress: FfmpegRenderProgress) => void;
}): Promise<void> {
  const {
    streamUrl,
    headers,
    headersArgs,
    candidateLabel = formatSafeCandidateLabel(streamUrl),
    hlsTimeline,
    speedMode,
    aspectRatio,
    startSec,
    durationSec,
    outputPath,
    workDir,
    badgeText,
    subtitleCues,
    signal,
    onProgress,
  } = opts;

  if (signal?.aborted) {
    throw new Error('FFmpeg render cancelled');
  }

  // Turbo Rápido in 16:9 uses fast local/stream-copy muxing cleanly without slow -threads 1 drawtext burn-in
  const allowStreamCopy = speedMode === 'turbo' && aspectRatio === '16:9';

  // 1) ULTRA-FAST HLS SEGMENT SLICER: download matching chunks locally in Node with HTTP diagnostics
  if (hlsTimeline) {
    const endSec = startSec + durationSec;
    const chosen = hlsTimeline.segments.filter(
      (seg) => seg.startSec + seg.durationSec > startSec && seg.startSec < endSec + 2
    );
    if (chosen.length === 0) {
      throw new RecapStageError('hls_prefetch', `No se encontraron segmentos HLS para esta escena`, {
        candidateLabel,
      });
    }

    const initRes = hlsTimeline.initUrl
      ? await fetchBinaryWithStatus(
          hlsTimeline.initUrl,
          hlsTimeline.headers,
          hlsTimeline.initUrl.startsWith(getLocalOrigin()),
          11_500,
          undefined,
          3
        )
      : {
          ok: true,
          status: 200,
          data: null,
          contentType: '',
          contentRange: '',
          contentLength: 0,
        };

    if (hlsTimeline.initUrl && (!initRes.ok || !initRes.data || isLikelyHtmlBuffer(initRes.data))) {
      throw new RecapStageError('hls_prefetch', `Fallo descargando segmento init HLS (HTTP ${initRes.status || 502})`, {
        httpStatus: initRes.status || 502,
        candidateLabel,
      });
    }

    // Bounded concurrency (2 workers) with 4 retries avoids saturating CDN/curl proxy with parallel bursts
    const segResults: FetchBinaryResult[] = new Array(chosen.length);
    let nextSegIdx = 0;
    const workerCount = Math.min(2, chosen.length);
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (true) {
          const curIdx = nextSegIdx;
          nextSegIdx += 1;
          if (curIdx >= chosen.length || signal?.aborted) break;
          const seg = chosen[curIdx];
          segResults[curIdx] = await fetchBinaryWithStatus(
            seg.url,
            hlsTimeline.headers,
            seg.url.startsWith(getLocalOrigin()),
            12_000,
            undefined,
            4
          );
        }
      })
    );
    if (signal?.aborted) {
      throw new Error('FFmpeg render cancelled');
    }

    // Fetch and cache any AES-128 decryption keys referenced by the selected segments
    const aesKeyCache = new Map<string, Buffer>();
    for (const seg of chosen) {
      if (!seg.keyUri || aesKeyCache.has(seg.keyUri)) continue;
      const keyRes = await fetchBinaryWithStatus(
        seg.keyUri,
        hlsTimeline.headers,
        seg.keyUri.startsWith(getLocalOrigin()),
        8_000,
        undefined,
        2
      );
      if (!keyRes.ok || !keyRes.data || keyRes.data.length !== 16) {
        throw new RecapStageError(
          'hls_prefetch',
          `Fallo descargando clave AES-128 HLS (HTTP ${keyRes.status || 502})`,
          {
            httpStatus: keyRes.status || 502,
            candidateLabel,
          }
        );
      }
      aesKeyCache.set(seg.keyUri, keyRes.data);
    }

    const bufs: Buffer[] = [];
    if (initRes.data && initRes.data.length > 0) bufs.push(initRes.data);
    for (let i = 0; i < segResults.length; i += 1) {
      const sr = segResults[i];
      if (!sr || !sr.ok || !sr.data || sr.data.length < 512 || sr.contentType.includes('text/html') || isLikelyHtmlBuffer(sr.data)) {
        throw new RecapStageError(
          'hls_prefetch',
          `Segmento HLS ${i + 1} devolvió HTTP ${sr?.status || 502}`,
          {
            httpStatus: sr?.status || 502,
            candidateLabel,
            detail: `HLS segment prefetch failed with status ${sr?.status || 502}`,
          }
        );
      }
      const segMeta = chosen[i];
      if (segMeta.keyUri) {
        const keyBuf = aesKeyCache.get(segMeta.keyUri);
        if (!keyBuf) {
          throw new RecapStageError('hls_prefetch', 'Clave AES-128 HLS no disponible', {
            candidateLabel,
          });
        }
        try {
          const ivBuf = buildHlsAes128IvBuffer(segMeta.keyIvHex, segMeta.mediaSequence ?? i);
          bufs.push(decryptAes128HlsSegment(sr.data, keyBuf, ivBuf));
        } catch (decErr) {
          throw new RecapStageError(
            'hls_prefetch',
            `Error descifrando segmento HLS AES-128: ${(decErr as Error)?.message || 'decrypt_failed'}`,
            { candidateLabel }
          );
        }
      } else {
        bufs.push(sr.data);
      }
    }

    const joined = Buffer.concat(bufs);
    const isTsRaw = !initRes.data && joined.length > 4 && joined[0] === 0x47;
    const rawPath = path.join(
      workDir,
      `hls_raw_${crypto.randomUUID().slice(0, 6)}.${isTsRaw ? 'ts' : 'mp4'}`
    );
    await fs.promises.writeFile(rawPath, joined);
    const localStart = Math.max(0, Number((startSec - chosen[0].startSec).toFixed(2)));

    // If HLS master declared a demuxed #EXT-X-MEDIA:TYPE=AUDIO playlist, download matching audio segments too!
    let rawAudioPath: string | null = null;
    let localAudioStart = localStart;
    if (hlsTimeline.audioTimeline && hlsTimeline.audioTimeline.segments.length > 0) {
      try {
        const audioChosen = hlsTimeline.audioTimeline.segments.filter(
          (seg) => seg.startSec + seg.durationSec > startSec && seg.startSec < endSec + 2
        );
        if (audioChosen.length > 0) {
          const audioInitRes = hlsTimeline.audioTimeline.initUrl
            ? await fetchBinaryWithStatus(
                hlsTimeline.audioTimeline.initUrl,
                hlsTimeline.headers,
                hlsTimeline.audioTimeline.initUrl.startsWith(getLocalOrigin()),
                10_000,
                undefined,
                2
              )
            : { ok: true, status: 200, data: null as Buffer | null };
          const audioSegResults = await Promise.all(
            audioChosen.map((seg) =>
              fetchBinaryWithStatus(
                seg.url,
                hlsTimeline.headers,
                seg.url.startsWith(getLocalOrigin()),
                10_000,
                undefined,
                3
              )
            )
          );
          const audioBufs: Buffer[] = [];
          if (audioInitRes.data && audioInitRes.data.length > 0) audioBufs.push(audioInitRes.data);
          let allAudioOk = true;
          for (let i = 0; i < audioSegResults.length; i += 1) {
            const ar = audioSegResults[i];
            if (!ar?.ok || !ar.data || ar.data.length < 128 || isLikelyHtmlBuffer(ar.data)) {
              allAudioOk = false;
              break;
            }
            const segMeta = audioChosen[i];
            if (segMeta.keyUri) {
              let kBuf = aesKeyCache.get(segMeta.keyUri);
              if (!kBuf) {
                const kr = await fetchBinaryWithStatus(
                  segMeta.keyUri,
                  hlsTimeline.headers,
                  segMeta.keyUri.startsWith(getLocalOrigin()),
                  8_000,
                  undefined,
                  2
                );
                if (kr.ok && kr.data && kr.data.length === 16) {
                  kBuf = kr.data;
                  aesKeyCache.set(segMeta.keyUri, kBuf);
                }
              }
              if (kBuf) {
                const ivBuf = buildHlsAes128IvBuffer(segMeta.keyIvHex, segMeta.mediaSequence ?? i);
                audioBufs.push(decryptAes128HlsSegment(ar.data, kBuf, ivBuf));
              } else {
                allAudioOk = false;
                break;
              }
            } else {
              audioBufs.push(ar.data);
            }
          }
          if (allAudioOk && audioBufs.length > 0) {
            const joinedAudio = Buffer.concat(audioBufs);
            const isAudioTs = !audioInitRes.data && joinedAudio.length > 4 && joinedAudio[0] === 0x47;
            const isAudioAac = !audioInitRes.data && joinedAudio.length > 2 && joinedAudio[0] === 0xff && (joinedAudio[1] & 0xf0) === 0xf0;
            rawAudioPath = path.join(
              workDir,
              `hls_aud_${crypto.randomUUID().slice(0, 6)}.${isAudioTs ? 'ts' : isAudioAac ? 'aac' : 'm4a'}`
            );
            await fs.promises.writeFile(rawAudioPath, joinedAudio);
            localAudioStart = Math.max(0, Number((startSec - audioChosen[0].startSec).toFixed(2)));
          }
        }
      } catch {
        rawAudioPath = null;
      }
    }

    try {
      if (allowStreamCopy) {
        try {
          const muxArgs: string[] = [
            '-y',
            '-threads',
            '1',
            '-ss',
            String(localStart),
            '-i',
            rawPath,
          ];
          if (rawAudioPath) {
            muxArgs.push('-ss', String(localAudioStart), '-i', rawAudioPath);
          }
          muxArgs.push(
            '-t',
            String(durationSec),
            '-map',
            '0:v:0',
            '-map',
            rawAudioPath ? '1:a:0?' : '0:a:0?',
            '-c:v',
            'copy',
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-ar',
            '44100',
            '-ac',
            '2',
            '-avoid_negative_ts',
            'make_zero',
            '-shortest',
            '-movflags',
            '+faststart',
            outputPath
          );
          await runFfmpegClipRender(muxArgs, 30_000, { signal, expectedDurationSec: durationSec, onProgress });
          const [spec, dur] = await Promise.all([
            probeClipVideoSpec(outputPath),
            probeClipDurationSec(outputPath),
          ]);
          if (
            fs.existsSync(outputPath) &&
            fs.statSync(outputPath).size > 8192 &&
            isBrowserSafeMp4Spec(spec, { requireSquareSar: true }) &&
            dur !== null &&
            dur >= Math.max(2, durationSec * 0.45)
          ) {
            return;
          }
          await fs.promises.rm(outputPath, { force: true }).catch(() => {});
        } catch (copyErr) {
          await fs.promises.rm(outputPath, { force: true }).catch(() => {});
          if (signal?.aborted) throw copyErr;
          // Fall through to local transcode on already-prefetched rawPath below
        }
      }

      try {
        await runSceneTranscodeFfmpeg({
          inputPath: rawPath,
          audioInputPath: rawAudioPath,
          audioStartSec: localAudioStart,
          isLocalInput: true,
          headersArgs: [],
          startSec: localStart,
          durationSec,
          aspectRatio,
          badgeText,
          subtitleCues: speedMode === 'turbo' ? undefined : subtitleCues,
          outputPath,
          signal,
          onProgress,
        });
        if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 4096) {
          return;
        }
        if (localStart > 0) {
          await runSceneTranscodeFfmpeg({
            inputPath: rawPath,
            audioInputPath: rawAudioPath,
            audioStartSec: 0,
            isLocalInput: true,
            headersArgs: [],
            startSec: 0,
            durationSec,
            aspectRatio,
            badgeText,
            subtitleCues: speedMode === 'turbo' ? undefined : subtitleCues,
            outputPath,
            signal,
            onProgress,
          });
          if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 4096) {
            return;
          }
        }
        throw new RecapStageError('scene_transcode', 'Escena HLS generada vacía tras transcodificación', {
          candidateLabel,
        });
      } catch (txErr) {
        if (signal?.aborted || txErr instanceof RecapStageError) throw txErr;
        const meta = extractFfmpegFailureMeta(txErr);
        throw new RecapStageError('scene_transcode', (txErr as Error)?.message || 'Fallo transcodificando HLS local', {
          httpStatus: meta.httpStatus,
          ffmpegCode: meta.ffmpegCode,
          candidateLabel,
          detail: meta.detail,
        });
      }
    } finally {
      await fs.promises.rm(rawPath, { force: true }).catch(() => {});
      if (rawAudioPath) {
        await fs.promises.rm(rawAudioPath, { force: true }).catch(() => {});
      }
    }
  }

  // 2) DIRECT MP4/MKV THROUGH LOCAL NODE BYTE-RANGE PREFETCH RELAY (retried HTTP + exact status telemetry)
  const resolvedHeaders: Record<string, string> = headers || { 'User-Agent': CHROME_UA };
  await withLocalSceneRangeProxy(
    streamUrl,
    resolvedHeaders,
    candidateLabel,
    signal,
    async (localProxyUrl, proxyTracker) => {
      if (allowStreamCopy) {
        try {
          await runFfmpegClipRender(
            [
              '-y',
              '-threads',
              '1',
              '-ss',
              String(startSec),
              '-i',
              localProxyUrl,
              '-t',
              String(durationSec),
              '-map',
              '0:v:0',
              '-map',
              '0:a:0?',
              '-c:v',
              'copy',
              '-c:a',
              'aac',
              '-b:a',
              '128k',
              '-ar',
              '44100',
              '-ac',
              '2',
              '-avoid_negative_ts',
              'make_zero',
              '-shortest',
              '-movflags',
              '+faststart',
              outputPath,
            ],
            75_000,
            { signal, expectedDurationSec: durationSec, onProgress }
          );
          const [spec, dur] = await Promise.all([
            probeClipVideoSpec(outputPath),
            probeClipDurationSec(outputPath),
          ]);
          if (
            fs.existsSync(outputPath) &&
            fs.statSync(outputPath).size > 8192 &&
            isBrowserSafeMp4Spec(spec, { requireSquareSar: true }) &&
            dur !== null &&
            dur >= Math.max(2, durationSec * 0.45)
          ) {
            return;
          }
          await fs.promises.rm(outputPath, { force: true }).catch(() => {});
          if (proxyTracker.lastFailureStatus && proxyTracker.lastFailureStatus >= 400) {
            throw new RecapStageError(
              'scene_copy',
              `Error HTTP ${proxyTracker.lastFailureStatus} al leer la escena desde ${candidateLabel}`,
              {
                httpStatus: proxyTracker.lastFailureStatus,
                candidateLabel,
                detail: proxyTracker.lastFailureReason || `HTTP ${proxyTracker.lastFailureStatus}`,
              }
            );
          }
        } catch (copyErr) {
          await fs.promises.rm(outputPath, { force: true }).catch(() => {});
          if (signal?.aborted) throw copyErr;
          const meta = extractFfmpegFailureMeta(copyErr);
          const httpStatus = proxyTracker.lastFailureStatus ?? meta.httpStatus;
          // Abort immediately if the upstream returned HTTP 4xx/5xx so failover picks another server instead of stalling
          if (httpStatus && httpStatus >= 400) {
            throw new RecapStageError(
              'scene_copy',
              `Error HTTP ${httpStatus} al leer la escena desde ${candidateLabel}`,
              {
                httpStatus,
                ffmpegCode: meta.ffmpegCode,
                candidateLabel,
                detail: proxyTracker.lastFailureReason || meta.detail,
              }
            );
          }
          // Non-HTTP container/copy incompatibility: fall through to local-relay transcode
        }
      }

      // 3) CLEAN GUIDED CINEMA TRANSCODE (against local range relay with full 120s remote budget)
      try {
        await runSceneTranscodeFfmpeg({
          inputPath: localProxyUrl,
          isLocalInput: true,
          headersArgs,
          startSec,
          durationSec,
          aspectRatio,
          badgeText,
          subtitleCues,
          outputPath,
          timeoutMs: 120_000,
          signal,
          onProgress,
        });
        if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size <= 4096) {
          throw new RecapStageError('scene_transcode', 'Escena generada vacía', {
            httpStatus: proxyTracker.lastFailureStatus,
            candidateLabel,
            detail: proxyTracker.lastFailureReason,
          });
        }
      } catch (txErr) {
        if (signal?.aborted || txErr instanceof RecapStageError) throw txErr;
        const meta = extractFfmpegFailureMeta(txErr);
        const httpStatus = proxyTracker.lastFailureStatus ?? meta.httpStatus;
        throw new RecapStageError(
          'scene_transcode',
          (txErr as Error)?.message || 'Error transcodificando escena de vídeo',
          {
            httpStatus,
            ffmpegCode: meta.ffmpegCode,
            candidateLabel,
            detail: proxyTracker.lastFailureReason || meta.detail,
          }
        );
      }
    }
  );
}

export async function renderSceneWithSourceFailover(opts: {
  candidates: Array<{
    cand: ResolvedRecapStreamCandidate;
    hlsTimeline: HlsMovieTimeline | null;
  }>;
  speedMode: MovieRecapSpeedMode;
  aspectRatio: MovieRecapAspectRatio;
  startSec: number;
  durationSec: number;
  outputPath: string;
  workDir: string;
  badgeText: string;
  subtitleCues?: SceneSubtitleCue[];
  signal?: AbortSignal;
  onProgress?: (progress: FfmpegRenderProgress) => void;
}): Promise<void> {
  let lastErr: unknown = null;
  for (const entry of opts.candidates) {
    if (opts.signal?.aborted) throw new Error('Generación cancelada por el usuario');
    try {
      await renderSceneSegmentFast({
        streamUrl: entry.cand.streamUrl,
        headers: entry.cand.headers,
        headersArgs: entry.cand.headersArgs,
        candidateLabel: entry.cand.candidateLabel,
        hlsTimeline: entry.hlsTimeline,
        speedMode: opts.speedMode,
        aspectRatio: opts.aspectRatio,
        startSec: opts.startSec,
        durationSec: opts.durationSec,
        outputPath: opts.outputPath,
        workDir: opts.workDir,
        badgeText: opts.badgeText,
        subtitleCues: opts.subtitleCues,
        signal: opts.signal,
        onProgress: opts.onProgress,
      });
      return;
    } catch (err) {
      lastErr = err;
      if (opts.signal?.aborted) throw err;
    }
  }
  if (lastErr instanceof RecapStageError) throw lastErr;
  const fallbackLabel = opts.candidates[opts.candidates.length - 1]?.cand.candidateLabel;
  const diag = extractRecapFailureDiagnostics(lastErr, 'scene_transcode', fallbackLabel);
  throw new RecapStageError(
    diag.failedStage,
    lastErr instanceof Error ? lastErr.message : 'No se pudo procesar esta escena',
    {
      httpStatus: diag.failureHttpStatus,
      ffmpegCode: diag.failureFfmpegCode,
      candidateLabel: diag.failureCandidateLabel,
      detail: diag.failureDetail,
    }
  );
}

async function concatMp4FilesSafe(
  inputFiles: string[],
  outputPath: string,
  workDir: string,
  fallbackTitle: string,
  opts?: {
    aspectRatio?: MovieRecapAspectRatio;
    resolution?: '576p' | '720p' | '1080p';
    chapterLabels?: string[];
    insertTitleCards?: boolean;
    titleCardDurationSec?: number;
    loudnorm?: boolean;
    transitionSec?: number;
    fastCopy?: boolean;
    signal?: AbortSignal;
  }
): Promise<void> {
  if (inputFiles.length === 1) {
    const singleSpec = await probeClipVideoSpec(inputFiles[0]);
    if (isBrowserSafeMp4Spec(singleSpec)) {
      await runFfmpegClipRender(
        ['-y', '-i', inputFiles[0], '-map', '0:v:0', '-map', '0:a:0?', '-c', 'copy', '-movflags', '+faststart', outputPath],
        30_000,
        { signal: opts?.signal }
      ).catch(async () => {
        await fs.promises.copyFile(inputFiles[0], outputPath);
      });
      return;
    }
  }
  const fastCopy = Boolean(opts?.fastCopy);
  await compileHighlightsConcatTurbo(inputFiles, outputPath, fallbackTitle, workDir, {
    aspectRatio: opts?.aspectRatio || '16:9',
    resolution: opts?.resolution,
    chapterLabels: fastCopy ? undefined : opts?.chapterLabels,
    insertTitleCards: fastCopy ? false : Boolean(opts?.insertTitleCards),
    titleCardDurationSec: opts?.titleCardDurationSec ?? 1.5,
    loudnorm: fastCopy ? false : (opts?.loudnorm ?? false),
    transitionSec: fastCopy ? 0 : (opts?.transitionSec ?? 0.35),
    threads: 1,
    signal: opts?.signal,
  });
}

async function processMovieRecapJob(
  jobId: string,
  params: StartMovieRecapParams
): Promise<void> {
  const ctrl = activeControllers.get(jobId);
  const jobDir = getJobDir(jobId);
  if (!ctrl || !jobDir) return;

  const updateJob = async (mutator: (job: MovieRecapJobRecord) => void) => {
    const target = jobsCache.find((j) => j.id === jobId);
    if (!target) return;
    mutator(target);
    target.updatedAt = Date.now();
    emitJobUpdate(target);
    await persistJobsAndPrune().catch(() => {});
  };

  const emitTransientProgress = (pct: number, statusMessage: string) => {
    const target = jobsCache.find((j) => j.id === jobId);
    if (!target) return;
    target.progressPct = Math.max(target.progressPct || 0, Math.min(91, Math.round(pct)));
    target.statusMessage = statusMessage;
    target.updatedAt = Date.now();
    emitJobUpdate(target);
  };

  const workDir = path.join(os.tmpdir(), `riffan-recap-${jobId}`);
  const targetDurationMin = normalizeDurationMin(params.targetDurationMin);
  const aspectRatio = normalizeAspectRatio(params.aspectRatio);
  const spoilerFree = Boolean(params.spoilerFree);
  const narrationEnabled = Boolean(params.narrationEnabled);

  let currentStage: MovieRecapFailedStage = 'resolving';
  let currentCandidateLabel: string | undefined;

  try {
    await fs.promises.mkdir(jobDir, { recursive: true });
    await fs.promises.mkdir(workDir, { recursive: true });

    await updateJob((j) => {
      j.status = 'resolving';
      j.stageKey = 'narrative_analysis';
      j.progressPct = 4;
      j.error = undefined;
      j.failedStage = undefined;
      j.failureHttpStatus = undefined;
      j.failureFfmpegCode = undefined;
      j.failureCandidateLabel = undefined;
      j.failureDetail = undefined;
      j.statusMessage = `Buscando señal HD de "${params.title}" (${params.preferLang || 'ES'})...`;
    });

    if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;

    const allCandidates = await resolveMovieStreamCandidatesForRecap(params, ctrl.abortController.signal);
    if (allCandidates.length === 0) {
      throw new RecapStageError(
        'resolving',
        'No se encontró un enlace de reproducción compatible para generar el resumen.'
      );
    }

    currentStage = 'probe';
    const healthyEntries: Array<{
      cand: ResolvedRecapStreamCandidate;
      hlsTimeline: HlsMovieTimeline | null;
      durationSec: number | null;
    }> = [];
    let lastProbeFailure: { status?: number; reason?: string; label?: string } | null = null;
    const probePool = allCandidates.slice(0, 6);
    const PROBE_WAVE_SIZE = 3;
    for (let waveStart = 0; waveStart < probePool.length; waveStart += PROBE_WAVE_SIZE) {
      if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;
      const wave = probePool.slice(waveStart, waveStart + PROBE_WAVE_SIZE);
      currentCandidateLabel = wave[0]?.candidateLabel || currentCandidateLabel;
      const waveResults = await Promise.all(
        wave.map(async (cand) => ({
          cand,
          health: await probeRecapStreamCandidateHealth(cand, ctrl.abortController.signal).catch(
            () => ({
              healthy: false,
              hlsTimeline: null,
              durationSec: null,
              reason: 'probe_exception',
              httpStatus: undefined,
            })
          ),
        }))
      );
      for (const { cand, health } of waveResults) {
        if (health.healthy) {
          healthyEntries.push({
            cand,
            hlsTimeline: health.hlsTimeline,
            durationSec: health.durationSec,
          });
        } else {
          lastProbeFailure = {
            status: health.httpStatus,
            reason: health.reason,
            label: cand.candidateLabel,
          };
        }
      }
      // Prefer HLS timelines first if one succeeded in the wave, and stop probing extra waves once ready
      healthyEntries.sort((a, b) => Number(Boolean(b.hlsTimeline)) - Number(Boolean(a.hlsTimeline)));
      if (healthyEntries.some((e) => Boolean(e.hlsTimeline)) || healthyEntries.length >= 2) {
        break;
      }
    }
    if (healthyEntries.length === 0) {
      throw new RecapStageError(
        'probe',
        `No se encontró una señal de vídeo reproducible y completa para "${params.title}". Prueba a seleccionarla desde la pestaña Cine/Series o ingresa un enlace directo.`,
        {
          httpStatus: lastProbeFailure?.status,
          candidateLabel: lastProbeFailure?.label,
          detail: lastProbeFailure?.reason || 'all_candidates_failed_probe',
        }
      );
    }
    const activeEntries = healthyEntries;
    const resolved = activeEntries[0].cand;
    currentCandidateLabel = resolved.candidateLabel;

    if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;

    await updateJob((j) => {
      j.preferLang = resolved.resolvedLang;
      j.stageKey = 'narrative_analysis';
      j.progressPct = 8;
      j.statusMessage = '1. Análisis narrativo con Gemini IA...';
    });

    const speedMode: MovieRecapSpeedMode = params.speedMode === 'hd' ? 'hd' : 'turbo';
    const probedDuration = activeEntries[0].durationSec;
    const fallbackDuration =
      params.runtimeMin && params.runtimeMin > 20 ? params.runtimeMin * 60 : 5700;
    const sourceDurationSec = Math.max(720, Math.round(probedDuration || fallbackDuration));

    const layout = normalizePartLayout(params.layout, targetDurationMin);
    const baseLabels = getActLabelsForLayout(layout, spoilerFree);
    const aiPlan = await planIntelligentMovieNarrativeWithGemini({
      title: params.title,
      origTitle: params.origTitle,
      year: params.year,
      parts: baseLabels.map((actTitle, idx) => ({
        partKey: `part-${idx + 1}`,
        partNumber: idx + 1,
        actTitle,
      })),
      spoilerFree,
      narrationEnabled,
      targetDurationMin,
      signal: ctrl.abortController.signal,
    });

    await updateJob((j) => {
      j.stageKey = 'key_moments';
      j.progressPct = 13;
      j.statusMessage = '2. Localizando momentos cumbre y cortes de plano (keyframes)...';
    });

    const plan = computePartScenePlan(sourceDurationSec, layout, {
      targetDurationMin,
      spoilerFree,
      aiChapterWindows: aiPlan.chapterWindows,
    });

    // Snap each planned cut to the closest IDR keyframe / HLS segment boundary in parallel (bounded concurrency 3, 10s budget)
    currentStage = 'keyframe_snap';
    const primaryEntry = activeEntries[0];
    const minBound = Math.max(12, Math.round(sourceDurationSec * 0.04));
    const maxBound = Math.round(sourceDurationSec * (spoilerFree ? 0.68 : 0.94));
    const allPlannedScenes = plan.flatMap((partPlan) => partPlan.scenes);
    const snapDeadline = Date.now() + 10_000;
    let nextSnapIdx = 0;
    const snapConcurrency = primaryEntry.hlsTimeline ? 1 : Math.min(3, allPlannedScenes.length);
    await Promise.all(
      Array.from({ length: Math.max(1, snapConcurrency) }, async () => {
        while (true) {
          const idx = nextSnapIdx;
          nextSnapIdx += 1;
          if (idx >= allPlannedScenes.length) break;
          if (ctrl.cancelled || ctrl.abortController.signal.aborted) break;
          if (!primaryEntry.hlsTimeline && Date.now() >= snapDeadline) break;
          const sc = allPlannedScenes[idx];
          sc.startSec = await snapStartToKeyframeAndSceneCut({
            targetStartSec: sc.startSec,
            hlsTimeline: primaryEntry.hlsTimeline,
            streamUrl: primaryEntry.cand.streamUrl,
            headersArgs: primaryEntry.cand.headersArgs,
            minSec: minBound,
            maxSec: Math.max(minBound + 5, maxBound - sc.durationSec),
          }).catch(() => sc.startSec);
        }
      })
    );
    if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;

    await updateJob((j) => {
      j.stageKey = 'subtitles';
      j.progressPct = 17;
      j.statusMessage = '3. Preparando subtítulos explicativos sincronizados por acto...';
    });

    const totalScenes = plan.reduce((acc, p) => acc + p.scenes.length, 0);
    let completedScenes = 0;

    await updateJob((j) => {
      j.sourceDurationSec = sourceDurationSec;
      j.speedMode = speedMode;
      j.layout = layout;
      j.parts = j.parts.map((p) => {
        const planned = plan.find((pl) => pl.partKey === p.partKey);
        return planned ? { ...p, actTitle: planned.actTitle } : p;
      });
      j.status = 'rendering';
      j.stageKey = 'rendering_mp4';
      j.progressPct = 20;
      j.statusMessage = `4. Renderizando MP4 guiado · ${plan.length} actos (${targetDurationMin} min · ${aspectRatio})`;
    });

    const narrationScripts = aiPlan.narrations;
    const readyPartFiles: string[] = [];
    const partActualDurations: Record<string, number> = {};

    for (const partPlan of plan) {
      if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;

      await updateJob((j) => {
        const partRec = j.parts.find((p) => p.partNumber === partPlan.partNumber);
        if (partRec) partRec.status = 'rendering';
        j.stageKey = 'rendering_mp4';
        j.statusMessage = `Renderizando Acto ${partPlan.partNumber}/${plan.length}: ${partPlan.actTitle}...`;
      });

      const badge = `Acto ${partPlan.partNumber}/${plan.length} · ${partPlan.actTitle}`;
      const partSubtitlePool = aiPlan.subtitles[partPlan.partKey] || [];
      const sceneFiles: string[] = [];
      let lastSceneError: unknown = null;
      for (let sIdx = 0; sIdx < partPlan.scenes.length; sIdx += 1) {
        if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;
        const sc = partPlan.scenes[sIdx];
        const sceneOut = path.join(workDir, `p${partPlan.partNumber}_s${sIdx + 1}.mp4`);
        const cues = buildSceneSubtitleCues(
          partSubtitlePool,
          sIdx,
          partPlan.scenes.length,
          sc.durationSec
        );
        const sceneBasePct = 20 + (completedScenes / Math.max(1, totalScenes)) * 69;
        const sceneNextPct = 20 + ((completedScenes + 1) / Math.max(1, totalScenes)) * 69;
        emitTransientProgress(
          sceneBasePct,
          `Acto ${partPlan.partNumber}/${plan.length} · Escena ${sIdx + 1}/${partPlan.scenes.length}...`
        );
        const handleSceneProgress = (p: FfmpegRenderProgress) => {
          const frac = p.pct !== null ? Math.min(0.95, p.pct / 100) : 0.25;
          const livePct = sceneBasePct + (sceneNextPct - sceneBasePct) * frac;
          const speedTag = p.speed ? ` · ${p.speed}` : '';
          emitTransientProgress(
            livePct,
            `Acto ${partPlan.partNumber}/${plan.length} · Escena ${sIdx + 1}/${partPlan.scenes.length}${speedTag}`
          );
        };
        currentStage = speedMode === 'turbo' && aspectRatio === '16:9' ? 'scene_copy' : 'scene_transcode';
        let sceneRendered = false;
        try {
          await renderSceneWithSourceFailover({
            candidates: activeEntries,
            speedMode,
            aspectRatio,
            startSec: sc.startSec,
            durationSec: sc.durationSec,
            outputPath: sceneOut,
            workDir,
            badgeText: badge,
            subtitleCues: cues,
            signal: ctrl.abortController.signal,
            onProgress: handleSceneProgress,
          });
          sceneRendered = true;
        } catch (primaryErr) {
          if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;
          // Retry once with a shifted timestamp (+25s or -25s) to route around corrupt ranges/missing HLS segments
          const shiftedStart =
            sc.startSec + 25 + sc.durationSec < maxBound
              ? sc.startSec + 25
              : Math.max(minBound, sc.startSec - 25);
          await fs.promises.rm(sceneOut, { force: true }).catch(() => {});
          try {
            emitTransientProgress(
              sceneBasePct,
              `Acto ${partPlan.partNumber}/${plan.length} · Reajustando escena ${sIdx + 1}/${partPlan.scenes.length}...`
            );
            logger.warn(
              {
                jobId,
                partKey: partPlan.partKey,
                sceneIdx: sIdx + 1,
                fromSec: sc.startSec,
                shiftedStart,
                err: (primaryErr as Error)?.message,
              },
              'movie_recap_scene_shifted_retry'
            );
            await renderSceneWithSourceFailover({
              candidates: activeEntries,
              speedMode,
              aspectRatio,
              startSec: shiftedStart,
              durationSec: sc.durationSec,
              outputPath: sceneOut,
              workDir,
              badgeText: badge,
              subtitleCues: cues,
              signal: ctrl.abortController.signal,
              onProgress: handleSceneProgress,
            });
            sceneRendered = true;
          } catch (retryErr) {
            lastSceneError = retryErr;
            await fs.promises.rm(sceneOut, { force: true }).catch(() => {});
            logger.warn(
              {
                jobId,
                partKey: partPlan.partKey,
                sceneIdx: sIdx + 1,
                err: (retryErr as Error)?.message,
              },
              'movie_recap_scene_skipped_after_retry'
            );
          }
        }
        if (sceneRendered) {
          sceneFiles.push(sceneOut);
        }
        completedScenes += 1;
        const pct = Math.min(89, 20 + Math.round((completedScenes / Math.max(1, totalScenes)) * 69));
        await updateJob((j) => {
          j.progressPct = pct;
          j.statusMessage = `Acto ${partPlan.partNumber}/${plan.length} (${completedScenes}/${totalScenes} escenas)`;
        });
      }

      if (sceneFiles.length === 0) {
        throw (
          lastSceneError ||
          new RecapStageError(
            'scene_transcode',
            `No se pudo renderizar ninguna escena válida para el Acto ${partPlan.partNumber}.`
          )
        );
      }

      if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;

      currentStage = 'concat_part';
      const partOutPath = path.resolve(jobDir, `${partPlan.partKey}.mp4`);
      if (!partOutPath.startsWith(jobDir + path.sep)) {
        throw new Error('Ruta de archivo inválida');
      }

      await concatMp4FilesSafe(sceneFiles, partOutPath, workDir, badge, {
        aspectRatio,
        resolution: aspectRatio === '9:16' ? '576p' : '720p',
        loudnorm: false,
        transitionSec: speedMode === 'turbo' ? 0 : 0.35,
        fastCopy: speedMode === 'turbo' && aspectRatio === '16:9',
        signal: ctrl.abortController.signal,
      });
      for (const sf of sceneFiles) {
        await fs.promises.rm(sf, { force: true }).catch(() => {});
      }

      if (narrationEnabled && narrationScripts[partPlan.partKey]) {
        await synthesizeAndMixPartNarration({
          partPath: partOutPath,
          narrationText: narrationScripts[partPlan.partKey],
          workDir,
          partKey: partPlan.partKey,
          signal: ctrl.abortController.signal,
        });
      }

      const [partStat, partDur] = await Promise.all([
        fs.promises.stat(partOutPath),
        probeClipDurationSec(partOutPath),
      ]);
      const plannedDur = partPlan.scenes.reduce((sum, sc) => sum + sc.durationSec, 0);
      partActualDurations[partPlan.partKey] = Math.round(partDur || plannedDur);

      let posterSaved = false;
      if (partPlan.partNumber === 1) {
        const posterPath = path.resolve(jobDir, 'poster.jpg');
        if (posterPath.startsWith(jobDir + path.sep)) {
          await runFfmpegClipRender(
            [
              '-y',
              '-ss',
              '6',
              '-i',
              partOutPath,
              '-vframes',
              '1',
              '-vf',
              'scale=480:-2:flags=fast_bilinear',
              '-q:v',
              '6',
              posterPath,
            ],
            10_000,
            { signal: ctrl.abortController.signal }
          ).catch(() => {});
          posterSaved = fs.existsSync(posterPath);
        }
      }

      readyPartFiles.push(partOutPath);
      await updateJob((j) => {
        if (posterSaved) {
          j.hasPoster = true;
          j.posterUrl = `/api/clips/movie-recap/${encodeURIComponent(jobId)}/poster.jpg`;
        }
        const partRec = j.parts.find((p) => p.partNumber === partPlan.partNumber);
        if (partRec) {
          partRec.status = 'ready';
          partRec.error = undefined;
          partRec.actualDurationSec = Math.round(partDur || partRec.targetDurationSec);
          partRec.sizeBytes = partStat.size;
          partRec.videoUrl = `/api/clips/movie-recap/${encodeURIComponent(jobId)}/video/${partPlan.partKey}.mp4`;
        }
      });
      const safeMovieName = params.title.replace(/[^\w\s-]/g, '').trim() || 'Pelicula';
      void enqueueServerDriveUpload({
        riffanRefId: `${jobId}:${partPlan.partKey}`,
        filePath: partOutPath,
        fileName: `${safeMovieName} - Parte ${partPlan.partNumber} - ${partPlan.actTitle}.mp4`,
        title: `${params.title} · Parte ${partPlan.partNumber}`,
        folderKind: 'movie_recaps',
        subfolderName: params.title,
        mimeType: 'video/mp4',
      });
    }

    if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;

    await updateJob((j) => {
      j.status = 'stitching';
      j.stageKey = 'rendering_mp4';
      j.masterStatus = 'rendering';
      j.progressPct = 92;
      j.statusMessage = `4. Uniendo actos en Resumen Completo Guiado (${targetDurationMin} min)...`;
    });

    currentStage = 'concat_master';
    const masterOutPath = path.resolve(jobDir, 'master.mp4');
    if (masterOutPath.startsWith(jobDir + path.sep) && readyPartFiles.length > 0) {
      const cardDur = 1.5;
      const xfadeDur = 0.4;
      await concatMp4FilesSafe(readyPartFiles, masterOutPath, workDir, `Resumen ${params.title}`, {
        aspectRatio,
        resolution: aspectRatio === '9:16' ? '576p' : '720p',
        fastCopy: speedMode === 'turbo' && aspectRatio === '16:9',
        insertTitleCards: !(speedMode === 'turbo' && aspectRatio === '16:9'),
        titleCardDurationSec: cardDur,
        loudnorm: false,
        transitionSec: speedMode === 'turbo' && aspectRatio === '16:9' ? 0 : xfadeDur,
        chapterLabels:
          speedMode === 'turbo' && aspectRatio === '16:9'
            ? undefined
            : plan.map((p) => sanitizeClipText(`Acto ${p.partNumber} · ${p.actTitle}`, 40)),
        signal: ctrl.abortController.signal,
      });
      const [masterSpec, initialDur] = await Promise.all([
        probeClipVideoSpec(masterOutPath),
        probeClipDurationSec(masterOutPath),
      ]);
      if (!isBrowserSafeMp4Spec(masterSpec) || !initialDur || initialDur < 2) {
        await fs.promises.rm(masterOutPath, { force: true }).catch(() => {});
        await concatMp4FilesSafe(readyPartFiles, masterOutPath, workDir, `Resumen ${params.title}`, {
          aspectRatio,
          resolution: aspectRatio === '9:16' ? '576p' : '720p',
          fastCopy: false,
          signal: ctrl.abortController.signal,
        });
      }
      const [masterStat, masterDur] = await Promise.all([
        fs.promises.stat(masterOutPath),
        probeClipDurationSec(masterOutPath),
      ]);

      // Build interactive chapter jump timestamps matching compiled master.mp4 timeline
      const chapters: MovieRecapChapterMarker[] = [];
      let cursorSec = 0;
      const usedTitleCards = !(speedMode === 'turbo' && aspectRatio === '16:9');
      for (let i = 0; i < plan.length; i += 1) {
        const p = plan[i];
        const plannedDur = p.scenes.reduce((sum, sc) => sum + sc.durationSec, 0);
        const partDur = Math.max(4, partActualDurations[p.partKey] || plannedDur);
        const chapterStart = i === 0 ? 0 : Math.max(0, Math.round(cursorSec));
        chapters.push({
          partKey: p.partKey,
          actTitle: p.actTitle,
          startSec: chapterStart,
          durationSec: partDur,
          summary: aiPlan.summaries[p.partKey],
        });
        cursorSec = usedTitleCards
          ? chapterStart + cardDur - xfadeDur + partDur - xfadeDur
          : chapterStart + partDur;
      }

      await updateJob((j) => {
        j.status = 'completed';
        j.stageKey = 'completed';
        j.masterStatus = 'ready';
        j.chapters = chapters;
        j.masterDurationSec = Math.round(masterDur || j.totalTargetSec);
        j.masterSizeBytes = masterStat.size;
        j.masterUrl = `/api/clips/movie-recap/${encodeURIComponent(jobId)}/video/master.mp4`;
        j.progressPct = 100;
        j.statusMessage = `Resumen guiado de ${targetDurationMin} min listo (${j.parts.length} actos + completo)`;
      });
      void enqueueServerDriveUpload({
        riffanRefId: `${jobId}:master`,
        filePath: masterOutPath,
        fileName: `${params.title.replace(/[^\w\s-]/g, '').trim() || 'Pelicula'} - Resumen Completo ${targetDurationMin}min.mp4`,
        title: `${params.title} · Resumen Completo ${targetDurationMin}min`,
        folderKind: 'movie_recaps',
        subfolderName: params.title,
        mimeType: 'video/mp4',
      });
    }
  } catch (err) {
    if (ctrl.cancelled || ctrl.abortController.signal.aborted) {
      await updateJob((j) => {
        j.status = 'cancelled';
        j.statusMessage = 'Generación cancelada por el usuario';
      });
      return;
    }
    const rawMsg = (err as Error)?.message || 'Error generando el resumen de película';
    const msg = sanitizeUserFacingMovieRecapError(rawMsg);
    const diag = extractRecapFailureDiagnostics(err, currentStage, currentCandidateLabel);
    logger.warn(
      {
        jobId,
        failedStage: diag.failedStage,
        failureHttpStatus: diag.failureHttpStatus,
        failureFfmpegCode: diag.failureFfmpegCode,
        failureCandidateLabel: diag.failureCandidateLabel,
        err: rawMsg,
      },
      'movie_recap_job_failed'
    );
    await updateJob((j) => {
      j.status = 'failed';
      j.error = msg;
      j.statusMessage = msg;
      j.failedStage = diag.failedStage;
      j.failureHttpStatus = diag.failureHttpStatus;
      j.failureFfmpegCode = diag.failureFfmpegCode;
      j.failureCandidateLabel = diag.failureCandidateLabel;
      j.failureDetail = diag.failureDetail;
      for (const p of j.parts) {
        if (p.status === 'rendering') {
          p.status = 'error';
          p.error = msg;
        }
      }
      if (j.masterStatus === 'rendering') j.masterStatus = 'error';
    });
  } finally {
    activeControllers.delete(jobId);
    await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function startMovieRecapJob(params: StartMovieRecapParams): Promise<MovieRecapJobRecord> {
  await ensureStorageReady();

  const cleanTitle = sanitizeClipText(params.title || 'Película', 64) || 'Película';
  const targetDurationMin = normalizeDurationMin(params.targetDurationMin);
  const layout = normalizePartLayout(params.layout, targetDurationMin);
  const speedMode: MovieRecapSpeedMode = params.speedMode === 'hd' ? 'hd' : 'turbo';
  const aspectRatio = normalizeAspectRatio(params.aspectRatio);
  const spoilerFree = Boolean(params.spoilerFree);
  const narrationEnabled = Boolean(params.narrationEnabled);
  const preferLang = String(params.preferLang || 'ES').toUpperCase();

  // Deduplication: return matching active or already-completed recap job unless forced
  if (!params.force) {
    const existing = jobsCache.find((j) => {
      const sameMovie =
        params.tmdbId && params.tmdbId > 0
          ? j.tmdbId === params.tmdbId
          : j.title.toLowerCase() === cleanTitle.toLowerCase();
      if (!sameMovie) return false;
      const sameOpts =
        j.layout === layout &&
        (j.speedMode || 'turbo') === speedMode &&
        normalizeDurationMin(j.targetDurationMin) === targetDurationMin &&
        normalizeAspectRatio(j.aspectRatio) === aspectRatio &&
        Boolean(j.spoilerFree) === spoilerFree &&
        Boolean(j.narrationEnabled) === narrationEnabled &&
        j.preferLang === preferLang;
      if (!sameOpts) return false;
      if (j.status === 'queued' || j.status === 'resolving' || j.status === 'rendering' || j.status === 'stitching') {
        return true;
      }
      if (j.status === 'completed' && j.masterUrl) {
        const dir = getJobDir(j.id);
        return Boolean(dir && fs.existsSync(path.join(dir, 'master.mp4')));
      }
      return false;
    });
    if (existing) {
      return existing;
    }
  }

  const labels = getActLabelsForLayout(layout, spoilerFree);
  const totalTargetSec = targetDurationMin * 60;
  const partTargetSec = Math.round(totalTargetSec / labels.length);
  const safeBaseName = cleanTitle.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'pelicula';
  const jobId = `mrecap_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;

  const parts: MovieRecapPartStatus[] = labels.map((actTitle, idx) => {
    const partNum = idx + 1;
    const partKey = `part-${partNum}` as MovieRecapPartStatus['partKey'];
    return {
      partKey,
      partNumber: partNum,
      actTitle,
      targetDurationSec: partTargetSec,
      actualDurationSec: 0,
      status: 'pending',
      fileName: `RiffanTV_Resumen_${safeBaseName}_${targetDurationMin}min_Parte_${partNum}_de_${labels.length}.mp4`,
    };
  });

  const job: MovieRecapJobRecord = {
    id: jobId,
    tmdbId: params.tmdbId,
    title: cleanTitle,
    origTitle: params.origTitle,
    year: params.year,
    poster: params.poster,
    preferLang,
    layout,
    speedMode,
    targetDurationMin,
    aspectRatio,
    spoilerFree,
    narrationEnabled,
    movidyUrl: params.movidyUrl,
    gnulaUrl: params.gnulaUrl,
    vestUrl: params.vestUrl,
    directUrl: params.directUrl,
    status: 'queued',
    stageKey: 'narrative_analysis',
    progressPct: 1,
    statusMessage: `En cola para procesar resumen guiado de ${targetDurationMin} min (${labels.length} actos)...`,
    sourceDurationSec: (params.runtimeMin || 95) * 60,
    totalTargetSec,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    hasPoster: false,
    parts,
    masterStatus: 'pending',
    masterDurationSec: 0,
    masterFileName: `RiffanTV_Resumen_Completo_${targetDurationMin}min_${safeBaseName}.mp4`,
  };

  jobsCache.unshift(job);
  await persistJobsAndPrune();

  activeControllers.set(jobId, {
    cancelled: false,
    abortController: new AbortController(),
  });
  enqueueRecapTask(() => processMovieRecapJob(jobId, params));

  return job;
}

export async function cancelMovieRecapJob(jobId: string): Promise<MovieRecapJobRecord | null> {
  if (!isValidMovieRecapJobId(jobId)) return null;
  await ensureStorageReady();

  const ctrl = activeControllers.get(jobId);
  if (ctrl) {
    ctrl.cancelled = true;
    ctrl.abortController.abort();
  }

  const target = jobsCache.find((j) => j.id === jobId);
  if (!target) return null;

  if (
    target.status === 'queued' ||
    target.status === 'resolving' ||
    target.status === 'rendering' ||
    target.status === 'stitching'
  ) {
    target.status = 'cancelled';
    target.statusMessage = 'Generación cancelada por el usuario';
    target.updatedAt = Date.now();
    emitJobUpdate(target);
    await persistJobsAndPrune().catch(() => {});
  }

  return target;
}

export async function retryMovieRecapPart(
  jobId: string,
  partKey: string
): Promise<MovieRecapJobRecord | null> {
  if (!isValidMovieRecapJobId(jobId) || !isValidMovieRecapPartKey(partKey) || partKey === 'master') {
    return null;
  }
  await ensureStorageReady();
  const target = jobsCache.find((j) => j.id === jobId);
  const jobDir = getJobDir(jobId);
  if (!target || !jobDir) return null;

  const partRec = target.parts.find((p) => p.partKey === partKey);
  if (!partRec) return null;

  const abortController = new AbortController();
  activeControllers.set(jobId, { cancelled: false, abortController });

  const updateJob = async (mutator: (j: MovieRecapJobRecord) => void) => {
    const j = jobsCache.find((x) => x.id === jobId);
    if (!j) return;
    mutator(j);
    j.updatedAt = Date.now();
    emitJobUpdate(j);
    await persistJobsAndPrune().catch(() => {});
  };

  const emitTransientRetryProgress = (pct: number, statusMessage: string) => {
    const j = jobsCache.find((x) => x.id === jobId);
    if (!j) return;
    j.progressPct = Math.max(5, Math.min(91, Math.round(pct)));
    j.statusMessage = statusMessage;
    j.updatedAt = Date.now();
    emitJobUpdate(j);
  };

  await updateJob((j) => {
    j.status = 'rendering';
    j.stageKey = 'rendering_mp4';
    j.error = undefined;
    j.failedStage = undefined;
    j.failureHttpStatus = undefined;
    j.failureFfmpegCode = undefined;
    j.failureCandidateLabel = undefined;
    j.failureDetail = undefined;
    j.progressPct = 10;
    const p = j.parts.find((x) => x.partKey === partKey);
    if (p) {
      p.status = 'rendering';
      p.error = undefined;
    }
    j.statusMessage = `Reintentando Parte ${partRec.partNumber} · Verificando fuentes...`;
  });

  enqueueRecapTask(async () => {
    const workDir = path.join(os.tmpdir(), `riffan-recap-retry-${jobId}-${partKey}`);
    const ctrl = activeControllers.get(jobId);
    const sig = ctrl?.abortController.signal;
    let retryStage: MovieRecapFailedStage = 'resolving';
    let retryCandidateLabel: string | undefined;
    try {
      await fs.promises.mkdir(jobDir, { recursive: true });
      await fs.promises.mkdir(workDir, { recursive: true });

      const retryParams: StartMovieRecapParams = {
        tmdbId: target.tmdbId,
        title: target.title,
        origTitle: target.origTitle,
        year: target.year,
        preferLang: target.preferLang,
        movidyUrl: target.movidyUrl,
        gnulaUrl: target.gnulaUrl,
        vestUrl: target.vestUrl,
        directUrl: target.directUrl,
      };
      const allCandidates = await resolveMovieStreamCandidatesForRecap(retryParams, sig);
      if (allCandidates.length === 0) {
        throw new RecapStageError('resolving', 'No se encontró fuente compatible para reintentar esta parte.');
      }

      retryStage = 'probe';
      const healthyEntries: Array<{
        cand: ResolvedRecapStreamCandidate;
        hlsTimeline: HlsMovieTimeline | null;
        durationSec: number | null;
      }> = [];
      let lastProbeFailure: { status?: number; reason?: string; label?: string } | null = null;
      const probePool = allCandidates.slice(0, 6);
      for (let waveStart = 0; waveStart < probePool.length; waveStart += 3) {
        if (sig?.aborted) throw new Error('Operación cancelada');
        const wave = probePool.slice(waveStart, waveStart + 3);
        retryCandidateLabel = wave[0]?.candidateLabel || retryCandidateLabel;
        const waveResults = await Promise.all(
          wave.map(async (cand) => ({
            cand,
            health: await probeRecapStreamCandidateHealth(cand, sig).catch(() => ({
              healthy: false,
              hlsTimeline: null,
              durationSec: null,
              reason: 'probe_exception',
              httpStatus: undefined,
            })),
          }))
        );
        for (const { cand, health } of waveResults) {
          if (health.healthy) {
            healthyEntries.push({
              cand,
              hlsTimeline: health.hlsTimeline,
              durationSec: health.durationSec,
            });
          } else {
            lastProbeFailure = {
              status: health.httpStatus,
              reason: health.reason,
              label: cand.candidateLabel,
            };
          }
        }
        healthyEntries.sort((a, b) => Number(Boolean(b.hlsTimeline)) - Number(Boolean(a.hlsTimeline)));
        if (healthyEntries.some((e) => Boolean(e.hlsTimeline)) || healthyEntries.length >= 2) {
          break;
        }
      }

      if (healthyEntries.length === 0) {
        throw new RecapStageError(
          'probe',
          `No hay fuente disponible para reintentar Parte ${partRec.partNumber}. Prueba "Cambiar fuente".`,
          {
            httpStatus: lastProbeFailure?.status,
            candidateLabel: lastProbeFailure?.label,
            detail: lastProbeFailure?.reason || 'retry_probe_failed',
          }
        );
      }

      retryCandidateLabel = healthyEntries[0].cand.candidateLabel;
      const effectiveSourceDuration = Math.max(
        720,
        Math.round(healthyEntries[0].durationSec || target.sourceDurationSec || 5700)
      );
      const targetDurationMin = normalizeDurationMin(target.targetDurationMin);
      const aspectRatio = normalizeAspectRatio(target.aspectRatio);
      const spoilerFree = Boolean(target.spoilerFree);
      const speedMode: MovieRecapSpeedMode = target.speedMode === 'hd' ? 'hd' : 'turbo';

      const plan = computePartScenePlan(effectiveSourceDuration, target.layout, {
        targetDurationMin,
        spoilerFree,
      });
      const partPlan = plan.find((p) => p.partKey === partKey);
      if (!partPlan) throw new Error('Capítulo no encontrado');

      const minBound = Math.max(12, Math.round(effectiveSourceDuration * 0.04));
      const maxBound = Math.round(effectiveSourceDuration * (spoilerFree ? 0.68 : 0.94));
      const primaryEntry = healthyEntries[0];

      const badge = `Acto ${partPlan.partNumber}/${plan.length} · ${partPlan.actTitle}`;
      const fallbackPlan = buildFallbackNarrativePlan({
        title: target.title,
        parts: [{ partKey: partPlan.partKey, partNumber: partPlan.partNumber, actTitle: partPlan.actTitle }],
        spoilerFree,
      });
      const partSubtitlePool = fallbackPlan.subtitles[partPlan.partKey] || [];
      const sceneFiles: string[] = [];
      let lastSceneErr: unknown = null;

      await updateJob((j) => {
        j.progressPct = 18;
        j.statusMessage = `Reintentando Parte ${partPlan.partNumber}: ${partPlan.scenes.length} escenas...`;
      });

      for (let sIdx = 0; sIdx < partPlan.scenes.length; sIdx += 1) {
        if (sig?.aborted) throw new Error('Operación cancelada');
        const sc = partPlan.scenes[sIdx];
        const sceneOut = path.join(workDir, `p${partPlan.partNumber}_s${sIdx + 1}.mp4`);
        const sceneBasePct = 18 + (sIdx / Math.max(1, partPlan.scenes.length)) * 68;
        const sceneNextPct = 18 + ((sIdx + 1) / Math.max(1, partPlan.scenes.length)) * 68;

        emitTransientRetryProgress(
          sceneBasePct,
          `Reintentando Parte ${partPlan.partNumber} · Escena ${sIdx + 1}/${partPlan.scenes.length}...`
        );

        const snappedStart = await snapStartToKeyframeAndSceneCut({
          targetStartSec: sc.startSec,
          hlsTimeline: primaryEntry.hlsTimeline,
          streamUrl: primaryEntry.cand.streamUrl,
          headersArgs: primaryEntry.cand.headersArgs,
          minSec: minBound,
          maxSec: Math.max(minBound + 5, maxBound - sc.durationSec),
        }).catch(() => sc.startSec);

        const handleRetryProgress = (p: FfmpegRenderProgress) => {
          const frac = p.pct !== null ? Math.min(0.95, p.pct / 100) : 0.25;
          const livePct = sceneBasePct + (sceneNextPct - sceneBasePct) * frac;
          const speedTag = p.speed ? ` · ${p.speed}` : '';
          emitTransientRetryProgress(
            livePct,
            `Reintentando Parte ${partPlan.partNumber} · Escena ${sIdx + 1}/${partPlan.scenes.length}${speedTag}`
          );
        };

        const cues = buildSceneSubtitleCues(
          partSubtitlePool,
          sIdx,
          partPlan.scenes.length,
          sc.durationSec
        );
        retryStage = speedMode === 'turbo' && aspectRatio === '16:9' ? 'scene_copy' : 'scene_transcode';
        let okScene = false;
        try {
          await renderSceneWithSourceFailover({
            candidates: healthyEntries,
            speedMode,
            aspectRatio,
            startSec: snappedStart,
            durationSec: sc.durationSec,
            outputPath: sceneOut,
            workDir,
            badgeText: badge,
            subtitleCues: cues,
            signal: sig,
            onProgress: handleRetryProgress,
          });
          okScene = true;
        } catch (primaryErr) {
          if (sig?.aborted) throw primaryErr;
          const shiftedStart =
            snappedStart + 25 + sc.durationSec < maxBound
              ? snappedStart + 25
              : Math.max(minBound, snappedStart - 25);
          await fs.promises.rm(sceneOut, { force: true }).catch(() => {});
          try {
            emitTransientRetryProgress(
              sceneBasePct,
              `Reintentando Parte ${partPlan.partNumber} · Reajustando escena ${sIdx + 1}/${partPlan.scenes.length}...`
            );
            await renderSceneWithSourceFailover({
              candidates: healthyEntries,
              speedMode,
              aspectRatio,
              startSec: shiftedStart,
              durationSec: sc.durationSec,
              outputPath: sceneOut,
              workDir,
              badgeText: badge,
              subtitleCues: cues,
              signal: sig,
              onProgress: handleRetryProgress,
            });
            okScene = true;
          } catch (shiftErr) {
            lastSceneErr = shiftErr;
            await fs.promises.rm(sceneOut, { force: true }).catch(() => {});
          }
        }
        if (okScene) {
          sceneFiles.push(sceneOut);
        }
        await updateJob((j) => {
          j.progressPct = Math.min(86, Math.round(sceneNextPct));
          j.statusMessage = `Reintentando Parte ${partPlan.partNumber} (${sIdx + 1}/${partPlan.scenes.length} escenas)`;
        });
      }

      if (sceneFiles.length === 0) {
        throw (
          lastSceneErr ||
          new RecapStageError(
            'scene_transcode',
            `No se pudo renderizar ninguna escena válida para la Parte ${partPlan.partNumber}.`
          )
        );
      }

      retryStage = 'concat_part';
      await updateJob((j) => {
        j.progressPct = 88;
        j.statusMessage = `Compilando Parte ${partPlan.partNumber}...`;
      });

      const partOutPath = path.resolve(jobDir, `${partKey}.mp4`);
      await concatMp4FilesSafe(sceneFiles, partOutPath, workDir, badge, {
        aspectRatio,
        resolution: aspectRatio === '9:16' ? '576p' : '720p',
        loudnorm: false,
        transitionSec: speedMode === 'turbo' ? 0 : 0.35,
        fastCopy: speedMode === 'turbo' && aspectRatio === '16:9',
        signal: sig,
      });
      for (const sf of sceneFiles) {
        await fs.promises.rm(sf, { force: true }).catch(() => {});
      }

      const [partStat, partDur] = await Promise.all([
        fs.promises.stat(partOutPath),
        probeClipDurationSec(partOutPath),
      ]);

      await updateJob((j) => {
        const p = j.parts.find((x) => x.partKey === partKey);
        if (p) {
          p.status = 'ready';
          p.error = undefined;
          p.actualDurationSec = Math.round(partDur || p.targetDurationSec);
          p.sizeBytes = partStat.size;
          p.videoUrl = `/api/clips/movie-recap/${encodeURIComponent(jobId)}/video/${partKey}.mp4`;
        }
        j.progressPct = 91;
      });

      const currentJob = jobsCache.find((x) => x.id === jobId);
      if (currentJob && currentJob.parts.every((p) => p.status === 'ready')) {
        const partPaths = currentJob.parts.map((p) => path.resolve(jobDir, `${p.partKey}.mp4`));
        if (partPaths.every((p) => fs.existsSync(p))) {
          retryStage = 'concat_master';
          await updateJob((j) => {
            j.status = 'stitching';
            j.stageKey = 'rendering_mp4';
            j.masterStatus = 'rendering';
            j.progressPct = 93;
            j.statusMessage = 'Uniendo todos los actos en Resumen Completo...';
          });
          const masterOutPath = path.resolve(jobDir, 'master.mp4');
          const cardDur = 1.5;
          const xfadeDur = 0.4;
          await concatMp4FilesSafe(partPaths, masterOutPath, workDir, `Resumen ${currentJob.title}`, {
            aspectRatio,
            resolution: aspectRatio === '9:16' ? '576p' : '720p',
            fastCopy: speedMode === 'turbo' && aspectRatio === '16:9',
            insertTitleCards: !(speedMode === 'turbo' && aspectRatio === '16:9'),
            titleCardDurationSec: cardDur,
            loudnorm: false,
            transitionSec: speedMode === 'turbo' && aspectRatio === '16:9' ? 0 : xfadeDur,
            chapterLabels:
              speedMode === 'turbo' && aspectRatio === '16:9'
                ? undefined
                : currentJob.parts.map((p) => sanitizeClipText(`Acto ${p.partNumber} · ${p.actTitle}`, 40)),
            signal: sig,
          });
          const [mStat, mDur] = await Promise.all([
            fs.promises.stat(masterOutPath),
            probeClipDurationSec(masterOutPath),
          ]);
          const chapters: MovieRecapChapterMarker[] = [];
          let cursorSec = 0;
          const usedTitleCards = !(speedMode === 'turbo' && aspectRatio === '16:9');
          for (let i = 0; i < currentJob.parts.length; i += 1) {
            const p = currentJob.parts[i];
            const dur = Math.max(4, p.actualDurationSec || p.targetDurationSec);
            const chStart = i === 0 ? 0 : Math.max(0, Math.round(cursorSec));
            chapters.push({
              partKey: p.partKey,
              actTitle: p.actTitle,
              startSec: chStart,
              durationSec: dur,
            });
            cursorSec = usedTitleCards
              ? chStart + cardDur - xfadeDur + dur - xfadeDur
              : chStart + dur;
          }
          await updateJob((j) => {
            j.status = 'completed';
            j.stageKey = 'completed';
            j.masterStatus = 'ready';
            j.chapters = chapters;
            j.masterDurationSec = Math.round(mDur || j.totalTargetSec);
            j.masterSizeBytes = mStat.size;
            j.masterUrl = `/api/clips/movie-recap/${encodeURIComponent(jobId)}/video/master.mp4`;
            j.progressPct = 100;
            j.statusMessage = `Resumen guiado de ${targetDurationMin} min listo (${j.parts.length} actos + completo)`;
          });
          void enqueueServerDriveUpload({
            riffanRefId: `${jobId}:master`,
            filePath: masterOutPath,
            fileName: `${currentJob.title.replace(/[^\w\s-]/g, '').trim() || 'Pelicula'} - Resumen Completo ${targetDurationMin}min.mp4`,
            title: `${currentJob.title} · Resumen Completo ${targetDurationMin}min`,
            folderKind: 'movie_recaps',
            subfolderName: currentJob.title,
            mimeType: 'video/mp4',
          });
          return;
        }
      }

      await updateJob((j) => {
        j.status = 'failed';
        j.statusMessage = `Parte ${partPlan.partNumber} lista · quedan otras partes por completar`;
      });
    } catch (err) {
      const rawMsg = (err as Error)?.message || 'Error reintentando el capítulo';
      const msg = sanitizeUserFacingMovieRecapError(rawMsg);
      const diag = extractRecapFailureDiagnostics(err, retryStage, retryCandidateLabel);
      await updateJob((j) => {
        j.status = ctrl?.cancelled ? 'cancelled' : 'failed';
        j.error = msg;
        j.statusMessage = msg;
        j.failedStage = diag.failedStage;
        j.failureHttpStatus = diag.failureHttpStatus;
        j.failureFfmpegCode = diag.failureFfmpegCode;
        j.failureCandidateLabel = diag.failureCandidateLabel;
        j.failureDetail = diag.failureDetail;
        const p = j.parts.find((x) => x.partKey === partKey);
        if (p) {
          p.status = 'error';
          p.error = msg;
        }
      });
    } finally {
      activeControllers.delete(jobId);
      await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  return target;
}

export async function listMovieRecapJobs(): Promise<MovieRecapJobRecord[]> {
  await ensureStorageReady();
  return [...jobsCache];
}

export async function getMovieRecapJob(jobId: string): Promise<MovieRecapJobRecord | null> {
  if (!isValidMovieRecapJobId(jobId)) return null;
  await ensureStorageReady();
  return jobsCache.find((j) => j.id === jobId) || null;
}

export async function getMovieRecapFile(
  jobId: string,
  fileKeyRaw: string
): Promise<{ filePath: string; fileName: string } | null> {
  const job = await getMovieRecapJob(jobId);
  if (!job) return null;
  const dir = getJobDir(jobId);
  if (!dir) return null;

  if (fileKeyRaw === 'poster.jpg') {
    const p = path.resolve(dir, 'poster.jpg');
    if (!p.startsWith(dir + path.sep) || !fs.existsSync(p)) return null;
    return { filePath: p, fileName: 'poster.jpg' };
  }

  const fileKey = String(fileKeyRaw || '').replace(/\.mp4$/i, '');
  if (!isValidMovieRecapPartKey(fileKey)) return null;
  const filePath = path.resolve(dir, `${fileKey}.mp4`);
  if (!filePath.startsWith(dir + path.sep) || !fs.existsSync(filePath)) return null;

  if (fileKey === 'master') {
    return { filePath, fileName: job.masterFileName };
  }
  const partRec = job.parts.find((p) => p.partKey === fileKey);
  return { filePath, fileName: partRec?.fileName || `${jobId}_${fileKey}.mp4` };
}

export async function deleteMovieRecapJob(jobId: string): Promise<boolean> {
  if (!isValidMovieRecapJobId(jobId)) return false;
  await ensureStorageReady();
  const ctrl = activeControllers.get(jobId);
  if (ctrl) {
    ctrl.cancelled = true;
    ctrl.abortController.abort();
  }
  const idx = jobsCache.findIndex((j) => j.id === jobId);
  if (idx >= 0) {
    jobsCache.splice(idx, 1);
  }
  const dir = getJobDir(jobId);
  if (dir) {
    await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
  await persistJobsAndPrune();
  return idx >= 0;
}
