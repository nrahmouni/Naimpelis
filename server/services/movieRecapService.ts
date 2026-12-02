import crypto from 'crypto';
import { EventEmitter } from 'events';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { ENV } from '../config/env.ts';
import { CHROME_UA, getPreferredUpstreamUa, resolveKnownUpstreamReferer } from '../extractors/httpHelpers.ts';
import { logger } from '../utils/logger.ts';
import { validateSafeOutboundUrl } from '../utils/ssrfGuard.ts';
import { streamingFetch } from '../utils/tlsFetch.ts';
import {
  buildDrawtextFilter,
  compileHighlightsConcatTurbo,
  FFPROBE_BIN,
  LOGO_MARK_PATH,
  probeClipDurationSec,
  probeClipVideoSpec,
  runFfmpegClipRender,
  runFfmpegClipRenderWithTextFallback,
  sanitizeClipText,
} from './clipFfmpegRenderer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const STORAGE_ROOT = process.env.MOVIE_RECAP_STORAGE_DIR
  ? path.resolve(process.env.MOVIE_RECAP_STORAGE_DIR)
  : path.resolve(ROOT_DIR, '.cache', 'movie-recaps');
const INDEX_FILE = path.resolve(STORAGE_ROOT, 'index.json');

const JOB_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;
const PART_KEY_RE = /^(?:part-[1-5]|master)(?:\.mp4)?$/i;
const MAX_STORED_JOBS = 12;
const MAX_JOB_AGE_MS = 48 * 60 * 60 * 1000;

export type MovieRecapPartLayout = '2_parts' | '3_parts' | '4_parts' | '5_parts';
export type MovieRecapSpeedMode = 'turbo' | 'hd';
export type MovieRecapDurationMin = 3 | 5 | 10;
export type MovieRecapAspectRatio = '16:9' | '9:16';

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
  progressPct: number;
  statusMessage: string;
  error?: string;
  sourceDurationSec: number;
  totalTargetSec: number;
  createdAt: number;
  updatedAt: number;
  hasPoster: boolean;
  posterUrl?: string;
  parts: MovieRecapPartStatus[];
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
  'Planteamiento e Inicio',
  'Desarrollo de la Trama',
  'Giro y Tensión',
  'Clímax y Desenlace',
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
  const n = Number(raw);
  if (n === 3) return 3;
  if (n === 5) return 5;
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

export function sanitizeUserFacingMovieRecapError(raw: unknown): string {
  const text = raw instanceof Error ? raw.message : String(raw || '');
  const low = text.toLowerCase();
  if (!text.trim()) {
    return 'No se pudo completar el resumen de película. Inténtalo de nuevo.';
  }
  if (/cancelled|cancelada|abort/i.test(low)) {
    return 'Generación cancelada por el usuario.';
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
  if (clean.startsWith('/api/')) {
    return `${getLocalOrigin()}${clean}`;
  }
  return clean;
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

interface ResolvedRecapStreamCandidate {
  streamUrl: string;
  headersArgs: string[];
  resolvedLang: string;
}

function buildStreamCandidateFromUrl(
  rawUrl: string,
  preferLang: string,
  explicitHeaders?: Record<string, string>
): ResolvedRecapStreamCandidate | null {
  const finalUrl = normalizePlayableUrl(rawUrl);
  if (!finalUrl) return null;
  if (isLocalLoopbackApiUrl(finalUrl)) {
    return {
      streamUrl: finalUrl,
      headersArgs: ['-user_agent', CHROME_UA],
      resolvedLang: preferLang,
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
    const headersArgs = ['-user_agent', ua];
    if (ref) {
      headersArgs.push('-headers', `Referer: ${ref}\r\n`);
    }
    return {
      streamUrl: parsedFinal.href,
      headersArgs,
      resolvedLang: preferLang,
    };
  } catch {
    return null;
  }
}

async function probeRecapStreamCandidateHealth(
  cand: ResolvedRecapStreamCandidate,
  signal?: AbortSignal
): Promise<{
  healthy: boolean;
  hlsTimeline: HlsMovieTimeline | null;
  durationSec: number | null;
}> {
  if (signal?.aborted) return { healthy: false, hlsTimeline: null, durationSec: null };
  if (cand.streamUrl.includes('.m3u8') || cand.streamUrl.includes('/api/hls-proxy')) {
    const timeline = await parseHlsMovieTimeline(cand.streamUrl).catch(() => null);
    if (timeline && timeline.segments.length >= 4) {
      // Probe first & middle segment to verify upstream actually serves media (avoids mid-job 502)
      const firstSeg = timeline.segments[0];
      const midSeg = timeline.segments[Math.floor(timeline.segments.length / 2)];
      const [b1, b2] = await Promise.all([
        fetchBinarySafe(firstSeg.url, timeline.headers, firstSeg.url.startsWith(getLocalOrigin())),
        fetchBinarySafe(midSeg.url, timeline.headers, midSeg.url.startsWith(getLocalOrigin())),
      ]);
      if ((b1 && b1.length > 512) || (b2 && b2.length > 512)) {
        return {
          healthy: true,
          hlsTimeline: timeline,
          durationSec: timeline.totalDurationSec,
        };
      }
      return { healthy: false, hlsTimeline: null, durationSec: null };
    }
  }
  const dur = await probeRemoteStreamDurationSec(cand.streamUrl, cand.headersArgs);
  if (dur && dur > 120) {
    return { healthy: true, hlsTimeline: null, durationSec: dur };
  }
  // Quick HTTP byte-range check for direct MP4/MKV streams when ffprobe times out
  try {
    const r = await fetch(cand.streamUrl, {
      headers: { Range: 'bytes=0-2047', 'User-Agent': CHROME_UA },
      signal: AbortSignal.timeout(6000),
    });
    if (r.ok || r.status === 206) {
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('text/html')) {
        return { healthy: true, hlsTimeline: null, durationSec: null };
      }
    }
  } catch {
    // unhealthy
  }
  return { healthy: false, hlsTimeline: null, durationSec: null };
}

async function resolveMovieStreamCandidatesForRecap(
  params: StartMovieRecapParams,
  signal?: AbortSignal
): Promise<ResolvedRecapStreamCandidate[]> {
  if (signal?.aborted) return [];
  const candidates: ResolvedRecapStreamCandidate[] = [];
  const seenUrls = new Set<string>();
  const pushCandidate = (c: ResolvedRecapStreamCandidate | null) => {
    if (!c || seenUrls.has(c.streamUrl)) return;
    seenUrls.add(c.streamUrl);
    candidates.push(c);
  };

  const rawDirect = String(params.directUrl || '').trim();
  if (rawDirect) {
    pushCandidate(buildStreamCandidateFromUrl(rawDirect, params.preferLang || 'ES'));
  }

  const qs = new URLSearchParams({
    mediaType: 'movie',
    title: params.title,
    preferLang: params.preferLang || 'ES',
    directOnly: '1',
  });
  if (params.tmdbId && params.tmdbId > 0) qs.set('tmdbId', String(params.tmdbId));
  if (params.origTitle) qs.set('origTitle', params.origTitle);
  if (params.year) qs.set('year', params.year);
  if (params.movidyUrl) qs.set('movidyUrl', params.movidyUrl);
  if (params.gnulaUrl) qs.set('gnulaUrl', params.gnulaUrl);
  if (params.vestUrl) qs.set('vestUrl', params.vestUrl);
  if (params.directUrl) qs.set('directUrl', params.directUrl);

  const tryExtract = async (query: URLSearchParams) => {
    const timeoutSig = AbortSignal.timeout(22_000);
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
      tracks?: Array<{
        url?: string;
        streamUrl?: string;
        lang?: string;
        headers?: Record<string, string>;
      }>;
    } | null;
  };

  let extracted = await tryExtract(qs).catch(() => null);
  if ((!extracted || !extracted.streamUrl) && !signal?.aborted) {
    qs.delete('directOnly');
    extracted = await tryExtract(qs).catch(() => null);
  }
  if (extracted?.streamUrl) {
    pushCandidate(
      buildStreamCandidateFromUrl(
        extracted.streamUrl,
        extracted.resolvedLang || params.preferLang || 'ES',
        extracted.headers
      )
    );
  }
  if (Array.isArray(extracted?.tracks)) {
    for (const tr of extracted.tracks.slice(0, 6)) {
      const trUrl = tr.url || tr.streamUrl;
      if (trUrl) {
        pushCandidate(
          buildStreamCandidateFromUrl(
            trUrl,
            tr.lang || extracted?.resolvedLang || params.preferLang || 'ES',
            tr.headers || extracted?.headers
          )
        );
      }
    }
  }
  return candidates;
}

async function resolveMovieStreamForRecap(
  params: StartMovieRecapParams,
  signal?: AbortSignal
): Promise<ResolvedRecapStreamCandidate | null> {
  const candidates = await resolveMovieStreamCandidatesForRecap(params, signal);
  return candidates[0] || null;
}

function probeRemoteStreamDurationSec(streamUrl: string, headersArgs: string[]): Promise<number | null> {
  return new Promise((resolve) => {
    const args = [
      '-v',
      'error',
      ...headersArgs,
      '-show_entries',
      'format=duration',
      '-of',
      'default=nw=1:nk=1',
      streamUrl,
    ];
    execFile(FFPROBE_BIN, args, { timeout: 12_000 }, (err, stdout) => {
      if (err) {
        resolve(null);
        return;
      }
      const val = Number.parseFloat(String(stdout || '').trim());
      resolve(Number.isFinite(val) && val > 60 ? val : null);
    });
  });
}

interface HlsMovieSegment {
  url: string;
  startSec: number;
  durationSec: number;
}

interface HlsMovieTimeline {
  initUrl: string | null;
  segments: HlsMovieSegment[];
  totalDurationSec: number;
  headers: Record<string, string>;
  isLocal: boolean;
}

async function fetchTextSafe(
  url: string,
  headers: Record<string, string>,
  isLocal: boolean
): Promise<{ text: string; finalUrl: string } | null> {
  if (!isLocal) {
    const check = await validateSafeOutboundUrl(url).catch(() => ({ safe: false as const }));
    if (check.safe) {
      const r = await streamingFetch(check.url.href, { headers, timeoutMs: 5500 });
      if (!r.ok) return null;
      return { text: await r.text(), finalUrl: r.url || check.url.href };
    }
  }
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(5500) });
  if (!r.ok) return null;
  return { text: await r.text(), finalUrl: r.url || url };
}

async function fetchBinarySafe(
  url: string,
  headers: Record<string, string>,
  isLocal: boolean
): Promise<Buffer | null> {
  if (!isLocal) {
    const check = await validateSafeOutboundUrl(url).catch(() => ({ safe: false as const }));
    if (check.safe) {
      const r = await streamingFetch(check.url.href, { headers, timeoutMs: 8500 });
      if (!r.ok) return null;
      const ab = await r.arrayBuffer();
      if (ab.byteLength === 0 || ab.byteLength > 20 * 1024 * 1024) return null;
      return Buffer.from(ab);
    }
  }
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(8500) });
  if (!r.ok) return null;
  const ab = await r.arrayBuffer();
  if (ab.byteLength === 0 || ab.byteLength > 20 * 1024 * 1024) return null;
  return Buffer.from(ab);
}

async function parseHlsMovieTimeline(streamUrl: string): Promise<HlsMovieTimeline | null> {
  if (!streamUrl.includes('.m3u8') && !streamUrl.includes('/api/hls-proxy')) {
    return null;
  }
  const isLocal = streamUrl.startsWith(getLocalOrigin());
  const headers: Record<string, string> = {
    'User-Agent': getPreferredUpstreamUa(streamUrl),
    Accept: '*/*',
  };
  if (!isLocal) {
    headers.Referer = resolveKnownUpstreamReferer(streamUrl) || `${new URL(streamUrl).origin}/`;
  }

  try {
    let cur = await fetchTextSafe(streamUrl, headers, isLocal);
    if (!cur || !cur.text.includes('#EXTM3U')) return null;

    if (cur.text.includes('#EXT-X-STREAM-INF')) {
      const lines = cur.text.split(/\r?\n/).map((l) => l.trim());
      let bestUrl: string | null = null;
      let bestBw = -1;
      for (let i = 0; i < lines.length; i += 1) {
        if (lines[i].startsWith('#EXT-X-STREAM-INF:')) {
          const bwMatch = lines[i].match(/BANDWIDTH=(\d+)/i);
          const bw = bwMatch ? Number(bwMatch[1]) : 1_200_000;
          const next = lines[i + 1];
          if (next && !next.startsWith('#')) {
            const cand = new URL(next, cur.finalUrl).href;
            if ((bw > bestBw && bw <= 6_500_000) || !bestUrl) {
              bestBw = bw;
              bestUrl = cand;
            }
          }
        }
      }
      if (!bestUrl) return null;
      cur = await fetchTextSafe(bestUrl, headers, bestUrl.startsWith(getLocalOrigin()));
      if (!cur || !cur.text.includes('#EXTM3U')) return null;
    }

    if (/#EXT-X-KEY:/i.test(cur.text)) {
      return null;
    }

    const lines = cur.text.split(/\r?\n/).map((l) => l.trim());
    let initUrl: string | null = null;
    const segments: HlsMovieSegment[] = [];
    let accSec = 0;
    let pendingDur = 4;

    for (const line of lines) {
      if (!line) continue;
      if (line.startsWith('#EXT-X-MAP:')) {
        const m = line.match(/URI="([^"]+)"/i);
        if (m?.[1]) initUrl = new URL(m[1], cur.finalUrl).href;
      } else if (line.startsWith('#EXTINF:')) {
        const m = line.match(/#EXTINF:([0-9.]+)/i);
        pendingDur = m ? Math.max(0.5, Number(m[1])) : 4;
      } else if (!line.startsWith('#')) {
        segments.push({
          url: new URL(line, cur.finalUrl).href,
          startSec: accSec,
          durationSec: pendingDur,
        });
        accSec += pendingDur;
        pendingDur = 4;
      }
    }

    if (segments.length < 4 || accSec < 120) return null;
    return {
      initUrl,
      segments,
      totalDurationSec: accSec,
      headers,
      isLocal: cur.finalUrl.startsWith(getLocalOrigin()),
    };
  } catch {
    return null;
  }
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

interface IntelligentNarrativePlanResult {
  narrations: Record<string, string>;
  chapterWindows: Array<{ partKey: string; actTitle: string; startPct: number; endPct: number }>;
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
  const apiKey = process.env.GEMINI_API_KEY || '';
  if (!apiKey || opts.signal?.aborted) {
    return { narrations: {}, chapterWindows: [] };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const partsPrompt = opts.parts
      .map((p) => `${p.partKey} (${p.actTitle})`)
      .join(', ');

    const spoilerInstruction = opts.spoilerFree
      ? 'REGLA ESTRICTA: MODO SIN SPOILERS. No excedas startPct/endPct de 0.68 ni reveles el final.'
      : 'Cubre toda la estructura dramática completa: planteamiento, punto de giro, clímax y desenlace en orden cronológico real.';

    const response = await ai.models.generateContent({
      model: 'gemini-4-neon',
      contents:
        `Película: "${opts.title}"${opts.origTitle ? ` (${opts.origTitle})` : ''}${opts.year ? ` [${opts.year}]` : ''}. ` +
        `Duración del resumen: ${opts.targetDurationMin} minutos en ${opts.parts.length} partes (${partsPrompt}). ` +
        `Diseña capítulos narrativos coherentes de principio a fin (con rangos porcentuales cronológicos startPct..endPct entre 0.04 y ${opts.spoilerFree ? '0.68' : '0.94'}) ` +
        `y una narración en español directa (máximo 26 palabras por parte) que conecte la historia como un resumen real, no clips sueltos.`,
      config: {
        systemInstruction:
          `Eres un guionista y editor profesional de resúmenes cinematográficos inteligentes en español neutro. ${spoilerInstruction}`,
        thinkingConfig: { thinkingLevel: ThinkingLevel.XHIGH },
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
                  narration: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
    });

    const rawText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawText) as {
      chapters?: Array<{
        partKey?: string;
        actTitle?: string;
        startPct?: number;
        endPct?: number;
        narration?: string;
      }>;
    };
    const narrations: Record<string, string> = {};
    const chapterWindows: IntelligentNarrativePlanResult['chapterWindows'] = [];
    for (const item of parsed.chapters || []) {
      if (!item.partKey) continue;
      if (opts.narrationEnabled && item.narration) {
        narrations[item.partKey] = item.narration.trim();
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
    return { narrations, chapterWindows };
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, 'movie_recap_ai_script_skipped');
    return { narrations: {}, chapterWindows: [] };
  }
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
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const ttsRes = await ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: opts.narrationText,
              speechMetadata: {
                style: 'Warm cinematic movie recap narrator in Spanish',
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Charon' },
          },
        },
      },
    });

    if (opts.signal?.aborted) return;
    const b64 = ttsRes.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!b64) return;
    await fs.promises.writeFile(wavPath, Buffer.from(b64, 'base64'));

    const spec = await probeClipVideoSpec(opts.partPath);
    const args: string[] = ['-y', '-threads', '2', '-i', opts.partPath, '-i', wavPath];

    if (spec?.hasAudio) {
      args.push(
        '-filter_complex',
        '[0:a]volume=0.28[bg];[1:a]aresample=44100,volume=1.18[nar];[bg][nar]amix=inputs=2:duration=first:dropout_transition=2[aout]',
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
        '-movflags',
        '+faststart',
        mixedPath
      );
    } else {
      args.push(
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-ar',
        '44100',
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

async function renderSceneSegmentFast(opts: {
  streamUrl: string;
  headersArgs: string[];
  hlsTimeline: HlsMovieTimeline | null;
  speedMode: MovieRecapSpeedMode;
  aspectRatio: MovieRecapAspectRatio;
  startSec: number;
  durationSec: number;
  outputPath: string;
  workDir: string;
  badgeText: string;
  signal?: AbortSignal;
}): Promise<void> {
  const {
    streamUrl,
    headersArgs,
    hlsTimeline,
    speedMode,
    aspectRatio,
    startSec,
    durationSec,
    outputPath,
    workDir,
    badgeText,
    signal,
  } = opts;

  if (signal?.aborted) {
    throw new Error('FFmpeg render cancelled');
  }

  const allowStreamCopy = speedMode === 'turbo' && aspectRatio === '16:9';

  // 1) ULTRA-FAST HLS SEGMENT SLICER: download only matching chunks directly in Node, remux with -c copy (<0.5s!)
  if (hlsTimeline && allowStreamCopy) {
    const endSec = startSec + durationSec;
    const chosen = hlsTimeline.segments.filter(
      (seg) => seg.startSec + seg.durationSec > startSec && seg.startSec < endSec + 2
    );
    if (chosen.length > 0) {
      try {
        const initPromise = hlsTimeline.initUrl
          ? fetchBinarySafe(
              hlsTimeline.initUrl,
              hlsTimeline.headers,
              hlsTimeline.headers.Referer === undefined
                ? hlsTimeline.isLocal
                : hlsTimeline.initUrl.startsWith(getLocalOrigin())
            )
          : Promise.resolve(null);
        const segPromises = chosen.map((s) =>
          fetchBinarySafe(s.url, hlsTimeline.headers, s.url.startsWith(getLocalOrigin()))
        );
        const [initBuf, ...segBufs] = await Promise.all([initPromise, ...segPromises]);
        const bufs: Buffer[] = [];
        if (initBuf && initBuf.length > 0) bufs.push(initBuf);
        for (const b of segBufs) {
          if (b && b.length > 512) bufs.push(b);
        }
        if (bufs.length > 0) {
          const joined = Buffer.concat(bufs);
          const isTsRaw = !initBuf && joined.length > 4 && joined[0] === 0x47;
          const rawPath = path.join(
            workDir,
            `hls_raw_${crypto.randomUUID().slice(0, 6)}.${isTsRaw ? 'ts' : 'mp4'}`
          );
          await fs.promises.writeFile(rawPath, joined);
          try {
            const muxArgs = [
              '-y',
              '-threads',
              '2',
              '-i',
              rawPath,
              '-t',
              String(durationSec),
              '-map',
              '0:v:0',
              '-map',
              '0:a:0?',
              '-c',
              'copy',
              ...(isTsRaw ? ['-bsf:a', 'aac_adtstoasc'] : []),
              '-avoid_negative_ts',
              'make_zero',
              '-movflags',
              '+faststart',
              outputPath,
            ];
            await runFfmpegClipRender(muxArgs, 25_000, { signal });
            const spec = await probeClipVideoSpec(outputPath);
            if (
              fs.existsSync(outputPath) &&
              fs.statSync(outputPath).size > 16_384 &&
              spec &&
              spec.codec === 'h264'
            ) {
              return;
            }
          } finally {
            await fs.promises.rm(rawPath, { force: true }).catch(() => {});
          }
        }
      } catch (err) {
        if (signal?.aborted) throw err;
        // Fall through to input-seek stream copy / transcode below
      }
    }
  }

  // 2) TURBO DIRECT STREAM COPY: input seeking (-ss before -i) + zero re-encode (~1-3s per scene)
  if (allowStreamCopy) {
    try {
      await runFfmpegClipRender(
        [
          '-y',
          '-threads',
          '2',
          ...headersArgs,
          '-reconnect',
          '1',
          '-reconnect_streamed',
          '1',
          '-reconnect_delay_max',
          '3',
          '-ss',
          String(startSec),
          '-i',
          streamUrl,
          '-t',
          String(durationSec),
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
          '-c',
          'copy',
          '-avoid_negative_ts',
          'make_zero',
          '-movflags',
          '+faststart',
          outputPath,
        ],
        45_000,
        { signal }
      );
      const spec = await probeClipVideoSpec(outputPath);
      if (
        fs.existsSync(outputPath) &&
        fs.statSync(outputPath).size > 16_384 &&
        spec &&
        spec.codec === 'h264'
      ) {
        return;
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      // Fallback to fast transcode below if remote container rejects -c copy
    }
  }

  // 3) CLEAN HD FAST TRANSCODE (explicit fontfile via buildDrawtextFilter + zero-fail fallback + -threads 2)
  const safeBadge = sanitizeClipText(badgeText, 46);
  const hasLogo = fs.existsSync(LOGO_MARK_PATH);
  const isVertical = aspectRatio === '9:16';

  const args: string[] = [
    '-y',
    '-threads',
    '2',
    ...headersArgs,
    '-reconnect',
    '1',
    '-reconnect_streamed',
    '1',
    '-reconnect_delay_max',
    '3',
    '-ss',
    String(startSec),
    '-i',
    streamUrl,
  ];

  if (hasLogo) {
    args.push('-i', LOGO_MARK_PATH);
  }

  let vf = isVertical
    ? '[0:v]split=2[bg][fg];' +
      '[bg]scale=144:256:force_original_aspect_ratio=increase,crop=144:256,boxblur=6:1,eq=brightness=-0.24,scale=576:1024:flags=fast_bilinear,setsar=1[bgblur];' +
      '[fg]scale=576:-2:force_original_aspect_ratio=decrease,fps=25,setsar=1[fgscaled];' +
      '[bgblur][fgscaled]overlay=(W-w)/2:(H-h)/2,setsar=1[base]'
    : '[0:v]scale=1024:576:flags=fast_bilinear:force_original_aspect_ratio=decrease,pad=1024:576:(ow-iw)/2:(oh-ih)/2:color=#05060A,fps=25,setsar=1[base]';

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
      `[1:v]scale=26:26,format=rgba[lg];` +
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
      y: isVertical ? 'h-92' : 'h-38',
      fontsize: 14,
      fontcolor: 'white@0.94',
      bold: true,
      box: true,
      boxcolor: 'black@0.72',
      boxborderw: 7,
    });
    vf += `,${badgeDraw}`;
  }
  vf += '[vout]';

  args.push(
    '-t',
    String(durationSec),
    '-filter_complex',
    vf,
    '-map',
    '[vout]',
    '-map',
    '0:a?',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-tune',
    'zerolatency',
    '-crf',
    '24',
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

  await runFfmpegClipRenderWithTextFallback(args, 120_000, { signal });
}

async function renderSceneWithSourceFailover(opts: {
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
  signal?: AbortSignal;
}): Promise<void> {
  let lastErr: unknown = null;
  for (const entry of opts.candidates) {
    if (opts.signal?.aborted) throw new Error('Generación cancelada por el usuario');
    try {
      await renderSceneSegmentFast({
        streamUrl: entry.cand.streamUrl,
        headersArgs: entry.cand.headersArgs,
        hlsTimeline: entry.hlsTimeline,
        speedMode: opts.speedMode,
        aspectRatio: opts.aspectRatio,
        startSec: opts.startSec,
        durationSec: opts.durationSec,
        outputPath: opts.outputPath,
        workDir: opts.workDir,
        badgeText: opts.badgeText,
        signal: opts.signal,
      });
      return;
    } catch (err) {
      lastErr = err;
      if (opts.signal?.aborted) throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('No se pudo procesar esta escena');
}

async function concatMp4FilesSafe(
  inputFiles: string[],
  outputPath: string,
  workDir: string,
  fallbackTitle: string,
  opts?: {
    aspectRatio?: MovieRecapAspectRatio;
    chapterLabels?: string[];
    fastCopy?: boolean;
    signal?: AbortSignal;
  }
): Promise<void> {
  if (inputFiles.length === 1) {
    await fs.promises.copyFile(inputFiles[0], outputPath);
    return;
  }
  const fastCopy = Boolean(opts?.fastCopy);
  await compileHighlightsConcatTurbo(inputFiles, outputPath, fallbackTitle, workDir, {
    aspectRatio: opts?.aspectRatio || '16:9',
    chapterLabels: fastCopy ? undefined : opts?.chapterLabels,
    loudnorm: !fastCopy,
    transitionSec: fastCopy ? 0 : 0.35,
    threads: 0,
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

  const workDir = path.join(os.tmpdir(), `riffan-recap-${jobId}`);
  const targetDurationMin = normalizeDurationMin(params.targetDurationMin);
  const aspectRatio = normalizeAspectRatio(params.aspectRatio);
  const spoilerFree = Boolean(params.spoilerFree);
  const narrationEnabled = Boolean(params.narrationEnabled);

  try {
    await fs.promises.mkdir(jobDir, { recursive: true });
    await fs.promises.mkdir(workDir, { recursive: true });

    await updateJob((j) => {
      j.status = 'resolving';
      j.progressPct = 4;
      j.statusMessage = `Buscando señal HD de "${params.title}" (${params.preferLang || 'ES'})...`;
    });

    if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;

    const allCandidates = await resolveMovieStreamCandidatesForRecap(params, ctrl.abortController.signal);
    if (allCandidates.length === 0) {
      throw new Error('No se encontró un enlace de reproducción compatible para generar el resumen.');
    }

    const healthyEntries: Array<{
      cand: ResolvedRecapStreamCandidate;
      hlsTimeline: HlsMovieTimeline | null;
      durationSec: number | null;
    }> = [];
    for (const cand of allCandidates.slice(0, 4)) {
      if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;
      const health = await probeRecapStreamCandidateHealth(cand, ctrl.abortController.signal);
      if (health.healthy) {
        healthyEntries.push({
          cand,
          hlsTimeline: health.hlsTimeline,
          durationSec: health.durationSec,
        });
        if (healthyEntries.length >= 2) break;
      }
    }
    const activeEntries =
      healthyEntries.length > 0
        ? healthyEntries
        : allCandidates.slice(0, 2).map((cand) => ({ cand, hlsTimeline: null, durationSec: null }));
    const resolved = activeEntries[0].cand;

    if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;

    await updateJob((j) => {
      j.preferLang = resolved.resolvedLang;
      j.progressPct = 8;
      j.statusMessage = 'Diseñando estructura narrativa inteligente y capítulos de la película...';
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

    const plan = computePartScenePlan(sourceDurationSec, layout, {
      targetDurationMin,
      spoilerFree,
      aiChapterWindows: aiPlan.chapterWindows,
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
      j.progressPct = 10;
      j.statusMessage =
        speedMode === 'turbo'
          ? `⚡ Modo Turbo activo · ${plan.length} partes (${targetDurationMin} min · ${aspectRatio})`
          : `🎬 Modo Cine HD activo · ${plan.length} partes (${targetDurationMin} min · ${aspectRatio})`;
    });

    const narrationScripts = aiPlan.narrations;
    const readyPartFiles: string[] = [];

    for (const partPlan of plan) {
      if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;

      await updateJob((j) => {
        const partRec = j.parts.find((p) => p.partNumber === partPlan.partNumber);
        if (partRec) partRec.status = 'rendering';
        j.statusMessage = `Procesando Parte ${partPlan.partNumber}/${plan.length}: ${partPlan.actTitle}...`;
      });

      const badge = `Parte ${partPlan.partNumber}/${plan.length} · ${params.title}`;
      const sceneFiles = await Promise.all(
        partPlan.scenes.map(async (sc, sIdx) => {
          const sceneOut = path.join(workDir, `p${partPlan.partNumber}_s${sIdx + 1}.mp4`);
          await renderSceneWithSourceFailover({
            candidates: activeEntries,
            speedMode,
            aspectRatio,
            startSec: sc.startSec,
            durationSec: sc.durationSec,
            outputPath: sceneOut,
            workDir,
            badgeText: badge,
            signal: ctrl.abortController.signal,
          });
          completedScenes += 1;
          const pct = Math.min(88, 10 + Math.round((completedScenes / Math.max(1, totalScenes)) * 78));
          await updateJob((j) => {
            j.progressPct = pct;
            j.statusMessage = `Parte ${partPlan.partNumber}/${plan.length} (${completedScenes}/${totalScenes} escenas listas)`;
          });
          return sceneOut;
        })
      );

      if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;

      const partOutPath = path.resolve(jobDir, `${partPlan.partKey}.mp4`);
      if (!partOutPath.startsWith(jobDir + path.sep)) {
        throw new Error('Ruta de archivo inválida');
      }

      const useFastCopyConcat = speedMode === 'turbo' && aspectRatio === '16:9';
      await concatMp4FilesSafe(sceneFiles, partOutPath, workDir, badge, {
        aspectRatio,
        fastCopy: useFastCopyConcat,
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
    }

    if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;

    await updateJob((j) => {
      j.status = 'stitching';
      j.masterStatus = 'rendering';
      j.progressPct = 92;
      j.statusMessage = `Uniendo las partes en Resumen Completo de ${targetDurationMin} min...`;
    });

    const masterOutPath = path.resolve(jobDir, 'master.mp4');
    if (masterOutPath.startsWith(jobDir + path.sep) && readyPartFiles.length > 0) {
      const useFastMasterCopy = speedMode === 'turbo' && aspectRatio === '16:9';
      await concatMp4FilesSafe(readyPartFiles, masterOutPath, workDir, `Resumen ${params.title}`, {
        aspectRatio,
        fastCopy: useFastMasterCopy,
        chapterLabels: useFastMasterCopy
          ? undefined
          : plan.map((p) => sanitizeClipText(`Parte ${p.partNumber} · ${p.actTitle}`, 40)),
        signal: ctrl.abortController.signal,
      });
      const masterSpec = await probeClipVideoSpec(masterOutPath);
      if (!masterSpec || masterSpec.codec !== 'h264') {
        await concatMp4FilesSafe(readyPartFiles, masterOutPath, workDir, `Resumen ${params.title}`, {
          aspectRatio,
          fastCopy: false,
          signal: ctrl.abortController.signal,
        });
      }
      const [masterStat, masterDur] = await Promise.all([
        fs.promises.stat(masterOutPath),
        probeClipDurationSec(masterOutPath),
      ]);

      await updateJob((j) => {
        j.status = 'completed';
        j.masterStatus = 'ready';
        j.masterDurationSec = Math.round(masterDur || j.totalTargetSec);
        j.masterSizeBytes = masterStat.size;
        j.masterUrl = `/api/clips/movie-recap/${encodeURIComponent(jobId)}/video/master.mp4`;
        j.progressPct = 100;
        j.statusMessage = `Resumen de ${targetDurationMin} min listo (${j.parts.length} partes + completo)`;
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
    logger.warn({ jobId, err: rawMsg }, 'movie_recap_job_failed');
    await updateJob((j) => {
      j.status = 'failed';
      j.error = msg;
      j.statusMessage = msg;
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
    progressPct: 1,
    statusMessage: `En cola para procesar resumen de ${targetDurationMin} min (${labels.length} partes)...`,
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

  await updateJob((j) => {
    j.status = 'rendering';
    j.error = undefined;
    const p = j.parts.find((x) => x.partKey === partKey);
    if (p) {
      p.status = 'rendering';
      p.error = undefined;
    }
    j.statusMessage = `Reintentando Parte ${partRec.partNumber}...`;
  });

  enqueueRecapTask(async () => {
    const workDir = path.join(os.tmpdir(), `riffan-recap-retry-${jobId}-${partKey}`);
    const ctrl = activeControllers.get(jobId);
    const sig = ctrl?.abortController.signal;
    try {
      await fs.promises.mkdir(jobDir, { recursive: true });
      await fs.promises.mkdir(workDir, { recursive: true });

      const resolved = await resolveMovieStreamForRecap(
        {
          tmdbId: target.tmdbId,
          title: target.title,
          origTitle: target.origTitle,
          year: target.year,
          preferLang: target.preferLang,
          movidyUrl: target.movidyUrl,
          gnulaUrl: target.gnulaUrl,
          vestUrl: target.vestUrl,
          directUrl: target.directUrl,
        },
        sig
      );
      if (!resolved) {
        throw new Error('No se encontró fuente compatible para reintentar esta parte.');
      }

      const targetDurationMin = normalizeDurationMin(target.targetDurationMin);
      const aspectRatio = normalizeAspectRatio(target.aspectRatio);
      const spoilerFree = Boolean(target.spoilerFree);
      const speedMode: MovieRecapSpeedMode = target.speedMode === 'hd' ? 'hd' : 'turbo';
      const hlsTimeline =
        speedMode === 'turbo' && aspectRatio === '16:9'
          ? await parseHlsMovieTimeline(resolved.streamUrl).catch(() => null)
          : null;

      const plan = computePartScenePlan(target.sourceDurationSec, target.layout, {
        targetDurationMin,
        spoilerFree,
      });
      const partPlan = plan.find((p) => p.partKey === partKey);
      if (!partPlan) throw new Error('Capítulo no encontrado');

      const badge = `Parte ${partPlan.partNumber}/${plan.length} · ${target.title}`;
      const sceneFiles = await Promise.all(
        partPlan.scenes.map(async (sc, sIdx) => {
          const sceneOut = path.join(workDir, `p${partPlan.partNumber}_s${sIdx + 1}.mp4`);
          await renderSceneSegmentFast({
            streamUrl: resolved.streamUrl,
            headersArgs: resolved.headersArgs,
            hlsTimeline,
            speedMode,
            aspectRatio,
            startSec: sc.startSec,
            durationSec: sc.durationSec,
            outputPath: sceneOut,
            workDir,
            badgeText: badge,
            signal: sig,
          });
          return sceneOut;
        })
      );

      const partOutPath = path.resolve(jobDir, `${partKey}.mp4`);
      await concatMp4FilesSafe(sceneFiles, partOutPath, workDir, badge, {
        aspectRatio,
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
      });

      const currentJob = jobsCache.find((x) => x.id === jobId);
      if (currentJob && currentJob.parts.every((p) => p.status === 'ready')) {
        const partPaths = currentJob.parts.map((p) => path.resolve(jobDir, `${p.partKey}.mp4`));
        if (partPaths.every((p) => fs.existsSync(p))) {
          await updateJob((j) => {
            j.status = 'stitching';
            j.masterStatus = 'rendering';
            j.statusMessage = 'Uniendo todas las partes...';
          });
          const masterOutPath = path.resolve(jobDir, 'master.mp4');
          await concatMp4FilesSafe(partPaths, masterOutPath, workDir, `Resumen ${currentJob.title}`, {
            aspectRatio,
            chapterLabels: currentJob.parts.map((p) =>
              sanitizeClipText(`Parte ${p.partNumber} · ${p.actTitle}`, 40)
            ),
            signal: sig,
          });
          const [mStat, mDur] = await Promise.all([
            fs.promises.stat(masterOutPath),
            probeClipDurationSec(masterOutPath),
          ]);
          await updateJob((j) => {
            j.status = 'completed';
            j.masterStatus = 'ready';
            j.masterDurationSec = Math.round(mDur || j.totalTargetSec);
            j.masterSizeBytes = mStat.size;
            j.masterUrl = `/api/clips/movie-recap/${encodeURIComponent(jobId)}/video/master.mp4`;
            j.progressPct = 100;
            j.statusMessage = `Resumen de ${targetDurationMin} min listo (${j.parts.length} partes + completo)`;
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
      await updateJob((j) => {
        j.status = ctrl?.cancelled ? 'cancelled' : 'failed';
        j.error = msg;
        j.statusMessage = msg;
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
