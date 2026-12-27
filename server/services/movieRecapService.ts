import {priority as studioPriority} from './cineStudioV4/sourcePriority.ts';
import {detectVodAudioLanguage} from '../../shared/vodAudioLanguage.ts';
import crypto from 'crypto';
import { EventEmitter } from 'events';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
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
import { HAS_FFPROBE_BIN, probeMediaViaFfmpeg } from '../routes/proxies/proxyUtils.ts';
import { VOD_SERVER_SEARCH_TIMEOUT_MS } from '../../shared/playbackRequestTiming.ts';
import {
  buildCinemaExtractQueryParams,
  extractSafeTmdbId,
  getCompatibleFallbackLanguages,
  normalizePreferLangCode,
  type CineStudioSourceOption,
} from '../../shared/cineStudioSourceResolver.ts';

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
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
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

export function getLocalOrigin(): string {
  const configured = String(process.env.CINESTUDIO_INTERNAL_WEB_ORIGIN || '')
    .trim()
    .replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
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
    if (!u.pathname.startsWith('/api/')) return false;
    const configuredOrigin = getLocalOrigin();
    if (u.origin === configuredOrigin) return true;
    return (
      u.protocol === 'http:' &&
      u.hostname === '127.0.0.1' &&
      Number(u.port || 80) === (Number(ENV.port) || 3000)
    );
  } catch {
    return false;
  }
}

export interface ResolvedRecapStreamCandidate {
  streamUrl: string;
  headersArgs: string[];
  resolvedLang: string;
  trackId?: string;
  label?: string;
  providerId?: string;
  providerName?: string;
  quality?: string;
  resolverType?: string;
  sourceUrl?: string;
  pageUrl?: string;
  rawHeaders?: Record<string, string>;
}

export interface DetailedStreamResolutionResult {
  candidates: ResolvedRecapStreamCandidate[];
  availableSources: CineStudioSourceOption[];
  unreleased: boolean;
  releaseDate?: string;
  upstreamError?: string;
  triedLanguages: string[];
  timedOut: boolean;
}

export function buildStreamCandidateFromUrl(
  rawUrl: string,
  preferLang: string,
  explicitHeaders?: Record<string, string>,
  meta?: Partial<
    Pick<
      ResolvedRecapStreamCandidate,
      'trackId' | 'label' | 'providerId' | 'providerName' | 'quality' | 'resolverType' | 'sourceUrl' | 'pageUrl'
    >
  >
): ResolvedRecapStreamCandidate | null {
  const finalUrl = normalizePlayableUrl(rawUrl);
  if (!finalUrl) return null;
  const normalizedMeta = {
    ...(meta?.trackId ? { trackId: meta.trackId } : {}),
    ...(meta?.label ? { label: meta.label } : {}),
    ...(meta?.providerId ? { providerId: meta.providerId } : {}),
    ...(meta?.providerName ? { providerName: meta.providerName } : {}),
    ...(meta?.quality ? { quality: meta.quality } : {}),
    ...(meta?.resolverType ? { resolverType: meta.resolverType } : {}),
    ...(meta?.sourceUrl ? { sourceUrl: meta.sourceUrl } : {}),
    ...(meta?.pageUrl ? { pageUrl: meta.pageUrl } : {}),
    ...(explicitHeaders && Object.keys(explicitHeaders).length > 0
      ? { rawHeaders: explicitHeaders }
      : {}),
  };
  if (isLocalLoopbackApiUrl(finalUrl)) {
    let effectiveLocalUrl = finalUrl;
    try {
      const parsedLocal = new URL(finalUrl);
      const isDirectProviderVod =
        (/^\/api\/(?:providers\/(?:vod|series-stream)|belix\/vod)\//i.test(parsedLocal.pathname) &&
          !/\.m3u8$/i.test(parsedLocal.pathname));
      if (isDirectProviderVod) {
        // Internal FFmpeg/ffprobe needs the seekable raw container (real duration + instant -ss),
        // never the browser's empty_moov fragmented MP4 remux pipe (which reports ~4s duration).
        parsedLocal.searchParams.delete('remux');
        parsedLocal.searchParams.set('raw', '1');
        effectiveLocalUrl = parsedLocal.href;
      }
    } catch {
      // keep finalUrl
    }
    return {
      streamUrl: effectiveLocalUrl,
      headersArgs: ['-user_agent', CHROME_UA],
      resolvedLang: preferLang,
      ...normalizedMeta,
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
      ...normalizedMeta,
    };
  } catch {
    return null;
  }
}

export async function probeRecapStreamCandidateHealth(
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
      // Probe first, early-quarter & middle segment to verify upstream actually serves real media
      const firstSeg = timeline.segments[0];
      const earlySeg = timeline.segments[Math.min(timeline.segments.length - 1, Math.floor(timeline.segments.length * 0.15))];
      const midSeg = timeline.segments[Math.floor(timeline.segments.length / 2)];
      const probeSegs = Array.from(new Set([firstSeg, earlySeg, midSeg]));
      const results = await Promise.all(
        probeSegs.map((seg) =>
          fetchBinarySafe(seg.url, timeline.headers, seg.url.startsWith(getLocalOrigin())).catch(() => null)
        )
      );
      const isRealMediaSegment = (b: Buffer | null): boolean => {
        if (!b || b.length < 1536) return false;
        const head = b.subarray(0, 256).toString('utf8');
        if (/<!doctype|<html|<head|<title|502 bad gateway|404 not found|error code:/i.test(head)) return false;
        return true;
      };
      if (results.some((b) => isRealMediaSegment(b))) {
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
    const isLocal = isLocalLoopbackApiUrl(cand.streamUrl);
    const r = await fetch(cand.streamUrl, {
      headers: isLocal ? { Range: 'bytes=0-4095' } : { Range: 'bytes=0-4095', 'User-Agent': CHROME_UA },
      signal: AbortSignal.timeout(7000),
    });
    if (r.ok || r.status === 206) {
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('text/html') && !ct.includes('application/json')) {
        let receivedBytes = 0;
        if (r.body) {
          const reader = r.body.getReader();
          try {
            while (receivedBytes < 1024) {
              const { done, value } = await reader.read();
              if (done || !value) break;
              receivedBytes += value.byteLength;
            }
          } finally {
            void reader.cancel().catch(() => {});
          }
        }
        if (receivedBytes >= 512) {
          return { healthy: true, hlsTimeline: null, durationSec: dur || null };
        }
      } else {
        void r.body?.cancel().catch(() => {});
      }
    } else {
      void r.body?.cancel().catch(() => {});
    }
  } catch {
    // unhealthy
  }
  return { healthy: false, hlsTimeline: null, durationSec: null };
}

interface CinemaExtractTrackPayload {
  id?: string;
  label?: string;
  lang?: string;
  quality?: string;
  providerId?: string;
  providerName?: string;
  resolverType?: string;
  url?: string;
  streamUrl?: string;
  sourceUrl?: string;
  pageUrl?: string;
  resolvedStreamUrl?: string;
  headers?: Record<string, string>;
}

interface CinemaExtractResponsePayload {
  success?: boolean;
  unreleased?: boolean;
  airDate?: string;
  error?: string;
  streamUrl?: string;
  resolvedLang?: string;
  providerId?: string;
  providerName?: string;
  movidyUrl?: string;
  gnulaUrl?: string;
  headers?: Record<string, string>;
  tracks?: CinemaExtractTrackPayload[];
}

function isDirectlyPlayableMediaUrl(rawUrl: string): boolean {
  const clean = String(rawUrl || '').trim();
  if (!clean) return false;
  if (clean.startsWith('/api/') || isLocalLoopbackApiUrl(clean)) return true;
  return /\.(?:m3u8|mp4|mkv|webm|mov|ts)(?:\?|$)/i.test(clean);
}

export async function resolveMovieStreamCandidatesDetailed(
  params: StartMovieRecapParams & {
    catalogId?: string;
    forceAllMirrors?: boolean;
    singleLanguageOnly?: boolean;
    requireReportedLanguage?: boolean;
    tryFallbackLanguages?: boolean;
  },
  signal?: AbortSignal
): Promise<DetailedStreamResolutionResult> {
  const primaryLang = normalizePreferLangCode(params.preferLang);
  if (signal?.aborted) {
    return {
      candidates: [],
      availableSources: [],
      unreleased: false,
      triedLanguages: [primaryLang],
      timedOut: false,
    };
  }

  const candidates: ResolvedRecapStreamCandidate[] = [];
  const availableSources: CineStudioSourceOption[] = [];
  const seenUrls = new Set<string>();
  const seenSourceKeys = new Set<string>();
  const triedLanguages: string[] = [];
  let unreleased = false;
  let releaseDate: string | undefined;
  let upstreamError: string | undefined;
  let timedOut = false;

  const pushCandidate = (c: ResolvedRecapStreamCandidate | null) => {
    if (!c || seenUrls.has(c.streamUrl)) return;
    if (params.requireReportedLanguage && detectVodAudioLanguage(c.resolvedLang, c.label) !== primaryLang) return;
    seenUrls.add(c.streamUrl);
    candidates.push(c);
    const sourceKey = `${c.streamUrl}|${c.resolvedLang}`;
    if (!seenSourceKeys.has(sourceKey)) {
      seenSourceKeys.add(sourceKey);
      availableSources.push({
        id: c.trackId || `src_${availableSources.length + 1}`,
        label:
          c.label ||
          [c.providerName || 'Servidor Cinema', c.resolvedLang, c.quality]
            .filter(Boolean)
            .join(' · '),
        providerId: c.providerId,
        providerName: c.providerName,
        lang: c.resolvedLang,
        quality: c.quality,
        streamUrl: c.streamUrl,
        sourceUrl: c.sourceUrl,
        pageUrl: c.pageUrl,
        resolverType: c.resolverType,
        headers: c.rawHeaders,
      });
    }
  };

  const rawDirect = String(params.directUrl || '').trim();
  if (rawDirect && !params.requireReportedLanguage) {
    pushCandidate(
      buildStreamCandidateFromUrl(rawDirect, primaryLang, undefined, {
        trackId: 'direct_catalog',
        label: `Fuente directa (${primaryLang})`,
      })
    );
  }

  const safeTmdbId = extractSafeTmdbId(params.tmdbId, params.catalogId);
  // Local extract already caps VOD search at VOD_SERVER_SEARCH_TIMEOUT_MS (12s).
  const extractTimeoutMs = VOD_SERVER_SEARCH_TIMEOUT_MS + 2_000;

  const tryExtract = async (
    query: URLSearchParams
  ): Promise<{ ok: boolean; status: number; data: CinemaExtractResponsePayload | null; timedOut: boolean }> => {
    if (params.requireReportedLanguage) query.set('prefetch', '1');
    const timeoutSig = AbortSignal.timeout(extractTimeoutMs);
    const mergedSig = signal ? AbortSignal.any([signal, timeoutSig]) : timeoutSig;
    try {
      const res = await fetch(`${getLocalOrigin()}/api/extract/stream?${query.toString()}`, {
        headers: { 'User-Agent': CHROME_UA, Accept: 'application/json' },
        signal: mergedSig,
      });
      const data = (await res.json().catch(() => null)) as CinemaExtractResponsePayload | null;
      return { ok: res.ok, status: res.status, data, timedOut: false };
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      return {
        ok: false,
        status: 0,
        data: null,
        timedOut: name === 'TimeoutError' || name === 'AbortError',
      };
    }
  };

  const pendingUnresolvedTracks: Array<{ track: CinemaExtractTrackPayload; lang: string }> = [];

  const absorbExtractPayload = (
    extracted: CinemaExtractResponsePayload | null,
    lang: string
  ) => {
    if (!extracted) return;
    if (extracted.unreleased) {
      unreleased = true;
      if (extracted.airDate) releaseDate = extracted.airDate;
      if (extracted.error) upstreamError = extracted.error;
      return;
    }
    if (!extracted.success && extracted.error && !upstreamError) {
      upstreamError = extracted.error;
    }
    const inferCatalogPageUrl = (
      tr?: CinemaExtractTrackPayload
    ): string | undefined => {
      if (tr?.pageUrl) return tr.pageUrl;
      const hint = `${tr?.label || ''} ${tr?.id || ''} ${tr?.resolverType || ''}`.toLowerCase();
      if (extracted.movidyUrl && (hint.includes('movidy') || tr?.resolverType === 'movidy_embed')) {
        return extracted.movidyUrl;
      }
      if (extracted.gnulaUrl && hint.includes('gnula')) {
        return extracted.gnulaUrl;
      }
      return undefined;
    };
    if (extracted.streamUrl) {
      const matchingTrack = Array.isArray(extracted.tracks)
        ? extracted.tracks.find(
            (tr) =>
              tr.resolvedStreamUrl === extracted.streamUrl ||
              tr.streamUrl === extracted.streamUrl ||
              tr.url === extracted.streamUrl
          )
        : undefined;
      pushCandidate(
        buildStreamCandidateFromUrl(
          extracted.streamUrl,
          params.requireReportedLanguage
            ? matchingTrack?.lang || extracted.resolvedLang || ''
            : extracted.resolvedLang || matchingTrack?.lang || lang,
          matchingTrack?.headers || extracted.headers,
          {
            trackId: matchingTrack?.id,
            label: matchingTrack?.label,
            providerId: matchingTrack?.providerId || extracted.providerId,
            providerName: matchingTrack?.providerName || extracted.providerName,
            quality: matchingTrack?.quality,
            resolverType: matchingTrack?.resolverType,
            sourceUrl: matchingTrack?.sourceUrl || matchingTrack?.url,
            pageUrl: inferCatalogPageUrl(matchingTrack),
          }
        )
      );
    }
    if (Array.isArray(extracted.tracks)) {
      for (const tr of extracted.tracks.slice(0, params.requireReportedLanguage ? 64 : 14)) {
        const effectiveLang = tr.lang || (params.requireReportedLanguage ? '' : extracted.resolvedLang || lang);
        const directPlayable =
          tr.resolvedStreamUrl ||
          tr.streamUrl ||
          (tr.url && isDirectlyPlayableMediaUrl(tr.url) ? tr.url : '');
        if (directPlayable) {
          pushCandidate(
            buildStreamCandidateFromUrl(directPlayable, effectiveLang, tr.headers || extracted.headers, {
              trackId: tr.id,
              label: tr.label,
              providerId: tr.providerId || extracted.providerId,
              providerName: tr.providerName || extracted.providerName,
              quality: tr.quality,
              resolverType: tr.resolverType,
              sourceUrl: tr.sourceUrl || tr.url,
              pageUrl: inferCatalogPageUrl(tr),
            })
          );
        } else if (tr.sourceUrl || tr.url) {
          pendingUnresolvedTracks.push({ track: tr, lang: effectiveLang });
        }
      }
    }
  };

  const queryLanguagePass = async (lang: 'ES' | 'LAT' | 'VOSE' | 'EN', forceFull: boolean) => {
    if (!triedLanguages.includes(lang)) triedLanguages.push(lang);
    const baseInput = {
      title: params.title,
      origTitle: params.origTitle,
      year: params.year,
      tmdbId: safeTmdbId,
      catalogId: params.catalogId,
      mediaType: params.mediaType,
      season: params.season,
      episode: params.episode,
      preferLang: lang,
      movidyUrl: params.movidyUrl,
      gnulaUrl: params.gnulaUrl,
      vestUrl: params.vestUrl,
      directUrl: params.directUrl,
    };

    if (!forceFull) {
      const fastRes = await tryExtract(
        buildCinemaExtractQueryParams({ ...baseInput, directOnly: true })
      );
      if (fastRes.timedOut) timedOut = true;
      absorbExtractPayload(fastRes.data, lang);
      if (unreleased) return;
    }

    if ((forceFull || candidates.length === 0) && !signal?.aborted) {
      const fullRes = await tryExtract(
        buildCinemaExtractQueryParams({ ...baseInput, directOnly: false, force: forceFull })
      );
      if (fullRes.timedOut) timedOut = true;
      absorbExtractPayload(fullRes.data, lang);
    }
  };

  await queryLanguagePass(primaryLang, Boolean(params.forceAllMirrors));

  // If Cinema returned alternate server tracks with unresolved sourceUrls (e.g. embed/mirror tracks),
  // resolve a bounded selection via Cinema's exact `/api/extract/stream?url=...&resolverType=...` flow.
  if (
    (candidates.length === 0 || params.forceAllMirrors) &&
    !unreleased &&
    pendingUnresolvedTracks.length > 0 &&
    !signal?.aborted
  ) {
    // One mirror URL can be listed for several audio tracks. Filter before deduplication.
    const eligible = params.requireReportedLanguage
      ? pendingUnresolvedTracks.filter(({ track, lang }) => {
          const known = detectVodAudioLanguage(lang, track.label);
          return !known || known === primaryLang;
        }).sort((a, b) => studioPriority(a.track) - studioPriority(b.track))
      : pendingUnresolvedTracks;
    const ranked = eligible.filter(
      (entry, idx, arr) =>
        arr.findIndex((other) => (other.track.sourceUrl || other.track.url) === (entry.track.sourceUrl || entry.track.url)) === idx
    );
    // Cover each studio provider before spending the remaining budget on its other mirrors.
    const distinct = params.requireReportedLanguage ? ranked.filter((v, i) =>
      ranked.findIndex(x => studioPriority(x.track) === studioPriority(v.track)) === i
    ) : [];
    const selected = params.requireReportedLanguage
      ? [...distinct, ...ranked.filter(x => !distinct.includes(x))].slice(0, 8)
      : ranked.slice(0,3);
    const resolveTrack = async (entry: typeof selected[number]) => {
      if (signal?.aborted) return;
      const trackSourceUrl = String(entry.track.sourceUrl || entry.track.url || '').trim();
      if (!trackSourceUrl) return;
      const qs = buildCinemaExtractQueryParams({
        title: params.title,
        origTitle: params.origTitle,
        year: params.year,
        tmdbId: safeTmdbId,
        catalogId: params.catalogId,
        mediaType: params.mediaType,
        season: params.season,
        episode: params.episode,
        preferLang: params.requireReportedLanguage ? primaryLang : entry.lang,
        url: trackSourceUrl,
        resolverType: entry.track.resolverType,
      });
      const sourceLang = detectVodAudioLanguage(entry.lang, entry.track.label);
      if (params.requireReportedLanguage && sourceLang) qs.set('sourceLang', sourceLang);
      const resolvedTrack = await tryExtract(qs);
      if (resolvedTrack.ok && resolvedTrack.data?.streamUrl) {
        pushCandidate(
          buildStreamCandidateFromUrl(
            resolvedTrack.data.streamUrl,
            resolvedTrack.data.resolvedLang || entry.lang,
            resolvedTrack.data.headers || entry.track.headers,
            {
              trackId: entry.track.id,
              label: entry.track.label,
              providerId: entry.track.providerId || resolvedTrack.data.providerId,
              providerName: entry.track.providerName || resolvedTrack.data.providerName,
              quality: entry.track.quality,
              resolverType: entry.track.resolverType,
              sourceUrl: trackSourceUrl,
              pageUrl: entry.track.pageUrl,
            }
          )
        );
      }
    };
    const concurrency = 3;
    for (let i = 0; i < selected.length && !signal?.aborted; i += concurrency) {
      await Promise.all(selected.slice(i, i + concurrency).map(resolveTrack));
    }
  }

  // Automatically probe compatible fallback languages for the EXACT same movie when primary language
  // had no playable streams (unless Cinema explicitly reported the movie is unreleased).
  const shouldTryFallbackLangs =
    !params.singleLanguageOnly &&
    (params.tryFallbackLanguages !== false) &&
    !unreleased &&
    (candidates.length === 0 || params.forceAllMirrors);

  if (shouldTryFallbackLangs && !signal?.aborted) {
    const fallbackLangs = getCompatibleFallbackLanguages(primaryLang).filter(
      (l) => l !== primaryLang
    );
    for (const altLang of fallbackLangs) {
      if (signal?.aborted || unreleased) break;
      const beforeCount = candidates.length;
      await queryLanguagePass(altLang, true);
      if (!params.forceAllMirrors && candidates.length > beforeCount) {
        break;
      }
    }
  }

  return {
    candidates,
    availableSources,
    unreleased,
    releaseDate,
    upstreamError,
    triedLanguages,
    timedOut,
  };
}

export async function resolveMovieStreamCandidatesForRecap(
  params: StartMovieRecapParams & { forceAllMirrors?: boolean },
  signal?: AbortSignal
): Promise<ResolvedRecapStreamCandidate[]> {
  const detailed = await resolveMovieStreamCandidatesDetailed(params, signal);
  return detailed.candidates;
}

async function resolveMovieStreamForRecap(
  params: StartMovieRecapParams,
  signal?: AbortSignal
): Promise<ResolvedRecapStreamCandidate | null> {
  const candidates = await resolveMovieStreamCandidatesForRecap(params, signal);
  return candidates[0] || null;
}

async function probeRemoteStreamDurationSec(
  streamUrl: string,
  headersArgs: string[]
): Promise<number | null> {
  if (!HAS_FFPROBE_BIN) {
    const info = await probeMediaViaFfmpeg(streamUrl, { headersArgs, timeoutMs: 12_000 });
    return info.probed && info.durationSec > 60 ? info.durationSec : null;
  }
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
        probeMediaViaFfmpeg(streamUrl, { headersArgs, timeoutMs: 12_000 })
          .then((info) => resolve(info.probed && info.durationSec > 60 ? info.durationSec : null))
          .catch(() => resolve(null));
        return;
      }
      const val = Number.parseFloat(String(stdout || '').trim());
      resolve(Number.isFinite(val) && val > 60 ? val : null);
    });
  });
}

export interface HlsMovieSegment {
  url: string;
  startSec: number;
  durationSec: number;
}

export interface HlsMovieTimeline {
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

export async function fetchBinarySafe(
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

export async function parseHlsMovieTimeline(streamUrl: string): Promise<HlsMovieTimeline | null> {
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

async function planDeterministicMovieNarrative(opts: {
  title: string;
  origTitle?: string;
  year?: string;
  parts: Array<{ partKey: string; partNumber: number; actTitle: string }>;
  spoilerFree: boolean;
  narrationEnabled: boolean;
  targetDurationMin: MovieRecapDurationMin;
}): Promise<IntelligentNarrativePlanResult> {
  const fallback = buildFallbackNarrativePlan({
    title: opts.title,
    parts: opts.parts,
    spoilerFree: opts.spoilerFree,
  });
  if (!opts.narrationEnabled) {
    return fallback;
  }
  const narrations: Record<string, string> = {};
  opts.parts.forEach((part, idx) => {
    const label = part.actTitle || `Parte ${part.partNumber}`;
    if (idx === 0) {
      narrations[part.partKey] = `Comenzamos el recorrido por ${opts.title}${opts.year ? ` (${opts.year})` : ''}. En ${label.toLowerCase()} conocemos el detonante principal.`;
    } else if (idx === opts.parts.length - 1) {
      narrations[part.partKey] = opts.spoilerFree
        ? `Cerramos en ${label.toLowerCase()} de ${opts.title} dejando el misterio abierto sin desvelar el final.`
        : `Llegamos a ${label.toLowerCase()} de ${opts.title}, donde convergen los momentos decisivos.`;
    } else {
      narrations[part.partKey] = `Avanzamos hacia ${label.toLowerCase()} de ${opts.title}, con mayor tensión y giros en la trama.`;
    }
  });
  return {
    ...fallback,
    narrations,
  };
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
  if (!HAS_FFPROBE_BIN) {
    return Promise.resolve([]);
  }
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
  if (!opts.narrationText || opts.signal?.aborted) return;

  const mp3Path = path.join(opts.workDir, `nar_${opts.partKey}.mp3`);
  const mixedPath = path.join(opts.workDir, `mixed_${opts.partKey}.mp4`);

  try {
    let audioInputPath: string | null = null;
    if (!audioInputPath) {
      try {
        const { Communicate } = await import('edge-tts-universal');
        const comm = new Communicate(opts.narrationText, {
          voice: 'es-ES-AlvaroNeural',
          connectionTimeout: 3_500,
        });
        const streamEdge = async () => {
          const audioBufs: Buffer[] = [];
          for await (const chunk of comm.stream()) {
            if (opts.signal?.aborted) return null;
            if (chunk.type === 'audio' && chunk.data) audioBufs.push(chunk.data);
          }
          return audioBufs.length > 0 ? Buffer.concat(audioBufs) : null;
        };
        const edgeBuf = await Promise.race([
          streamEdge(),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 4_500)),
        ]);
        if (edgeBuf) {
          await fs.promises.writeFile(mp3Path, edgeBuf);
          audioInputPath = mp3Path;
        }
      } catch {
        // fallback exhausted
      }
    }

    if (opts.signal?.aborted || !audioInputPath) return;

    const spec = await probeClipVideoSpec(opts.partPath);
    const args: string[] = ['-y', '-threads', '2', '-i', opts.partPath, '-i', audioInputPath];

    if (spec?.hasAudio) {
      args.push(
        '-filter_complex',
        '[0:a]aformat=sample_rates=44100:channel_layouts=stereo[bg];[1:a]aresample=44100,aformat=channel_layouts=stereo,volume=1.18,apad=pad_dur=30,asplit=2[nar][nar_sc];[bg][nar_sc]sidechaincompress=threshold=0.03:ratio=3.5:attack=40:release=320[ducked];[ducked][nar]amix=inputs=2:duration=first:dropout_transition=2[aout]',
        '-map',
        '0:v:0',
        '-map',
        '[aout]',
        '-dn',
        '-sn',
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
    await fs.promises.rm(mp3Path, { force: true }).catch(() => {});
    await fs.promises.rm(mixedPath, { force: true }).catch(() => {});
  }
}

async function runSceneTranscodeFfmpeg(opts: {
  inputPath: string;
  isLocalInput: boolean;
  headersArgs: string[];
  startSec: number;
  durationSec: number;
  aspectRatio: MovieRecapAspectRatio;
  badgeText: string;
  subtitleCues?: SceneSubtitleCue[];
  outputPath: string;
  signal?: AbortSignal;
}): Promise<void> {
  const {
    inputPath,
    isLocalInput,
    headersArgs,
    startSec,
    durationSec,
    aspectRatio,
    badgeText,
    subtitleCues,
    outputPath,
    signal,
  } = opts;

  const safeBadge = sanitizeClipText(badgeText, 46);
  const hasLogo = fs.existsSync(LOGO_MARK_PATH);
  const isVertical = aspectRatio === '9:16';

  const args: string[] = [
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

  if (hasLogo) {
    args.push('-i', LOGO_MARK_PATH);
  }

  let vf = isVertical
    ? '[0:v]split=2[bg][fg];' +
      '[bg]scale=144:256:force_original_aspect_ratio=increase,crop=144:256,boxblur=6:1,eq=brightness=-0.24,scale=576:1024:flags=fast_bilinear,setsar=1[bgblur];' +
      '[fg]scale=576:-2:force_original_aspect_ratio=decrease,fps=25,setsar=1[fgscaled];' +
      '[bgblur][fgscaled]overlay=(W-w)/2:(H-h)/2,setsar=1[base]'
    : '[0:v]scale=1280:720:flags=fast_bilinear:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=#05060A,fps=25,setsar=1[base]';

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
    '-af',
    'volume=0.82,loudnorm=I=-16:TP=-1.5:LRA=11',
    '-c:v',
    'libx264',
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

  await runFfmpegClipRenderWithTextFallback(args, isLocalInput ? 45_000 : 120_000, { signal });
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
  subtitleCues?: SceneSubtitleCue[];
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
    subtitleCues,
    signal,
  } = opts;

  if (signal?.aborted) {
    throw new Error('FFmpeg render cancelled');
  }

  const hasSubtitles = Boolean(subtitleCues && subtitleCues.length > 0);
  const allowStreamCopy = speedMode === 'turbo' && aspectRatio === '16:9' && !hasSubtitles;

  // 1) ULTRA-FAST HLS SEGMENT SLICER: download matching chunks directly in Node
  if (hlsTimeline) {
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
            if (allowStreamCopy) {
              const muxArgs = [
                '-y',
                '-threads',
                '1',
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
            } else {
              // Local chunk-assisted cinema transcode with burned-in subtitles (avoids remote HTTP seek timeouts)
              const localStart = Math.max(0, startSec - chosen[0].startSec);
              await runSceneTranscodeFfmpeg({
                inputPath: rawPath,
                isLocalInput: true,
                headersArgs: [],
                startSec: localStart,
                durationSec,
                aspectRatio,
                badgeText,
                subtitleCues,
                outputPath,
                signal,
              });
              if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 16_384) {
                return;
              }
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
          '1',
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

  // 3) CLEAN GUIDED CINEMA TRANSCODE (burned-in explanatory subtitles, attenuated balanced audio, -threads 1)
  await runSceneTranscodeFfmpeg({
    inputPath: streamUrl,
    isLocalInput: false,
    headersArgs,
    startSec,
    durationSec,
    aspectRatio,
    badgeText,
    subtitleCues,
    outputPath,
    signal,
  });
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
  subtitleCues?: SceneSubtitleCue[];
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
        subtitleCues: opts.subtitleCues,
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
    await fs.promises.copyFile(inputFiles[0], outputPath);
    return;
  }
  const fastCopy = Boolean(opts?.fastCopy);
  await compileHighlightsConcatTurbo(inputFiles, outputPath, fallbackTitle, workDir, {
    aspectRatio: opts?.aspectRatio || '16:9',
    resolution: opts?.resolution,
    chapterLabels: fastCopy ? undefined : opts?.chapterLabels,
    insertTitleCards: fastCopy ? false : Boolean(opts?.insertTitleCards),
    titleCardDurationSec: opts?.titleCardDurationSec ?? 1.5,
    loudnorm: !fastCopy,
    transitionSec: fastCopy ? 0 : 0.35,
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
      j.stageKey = 'narrative_analysis';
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
      j.stageKey = 'narrative_analysis';
      j.progressPct = 8;
      j.statusMessage = '1. Estructurando actos y capítulos locales...';
    });

    const speedMode: MovieRecapSpeedMode = params.speedMode === 'hd' ? 'hd' : 'turbo';
    const probedDuration = activeEntries[0].durationSec;
    const fallbackDuration =
      params.runtimeMin && params.runtimeMin > 20 ? params.runtimeMin * 60 : 5700;
    const sourceDurationSec = Math.max(720, Math.round(probedDuration || fallbackDuration));

    const layout = normalizePartLayout(params.layout, targetDurationMin);
    const baseLabels = getActLabelsForLayout(layout, spoilerFree);
    const aiPlan = await planDeterministicMovieNarrative({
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

    // Snap each planned cut to the closest IDR keyframe / HLS segment boundary so dialogue/action never cuts mid-frame
    const primaryEntry = activeEntries[0];
    const minBound = Math.max(12, Math.round(sourceDurationSec * 0.04));
    const maxBound = Math.round(sourceDurationSec * (spoilerFree ? 0.68 : 0.94));
    for (const partPlan of plan) {
      for (const sc of partPlan.scenes) {
        if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;
        sc.startSec = await snapStartToKeyframeAndSceneCut({
          targetStartSec: sc.startSec,
          hlsTimeline: primaryEntry.hlsTimeline,
          streamUrl: primaryEntry.cand.streamUrl,
          headersArgs: primaryEntry.cand.headersArgs,
          minSec: minBound,
          maxSec: Math.max(minBound + 5, maxBound - sc.durationSec),
        });
      }
    }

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
        });
        sceneFiles.push(sceneOut);
        completedScenes += 1;
        const pct = Math.min(89, 20 + Math.round((completedScenes / Math.max(1, totalScenes)) * 69));
        await updateJob((j) => {
          j.progressPct = pct;
          j.statusMessage = `Acto ${partPlan.partNumber}/${plan.length} (${completedScenes}/${totalScenes} escenas con subtítulos)`;
        });
      }

      if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;

      const partOutPath = path.resolve(jobDir, `${partPlan.partKey}.mp4`);
      if (!partOutPath.startsWith(jobDir + path.sep)) {
        throw new Error('Ruta de archivo inválida');
      }

      await concatMp4FilesSafe(sceneFiles, partOutPath, workDir, badge, {
        aspectRatio,
        resolution: aspectRatio === '9:16' ? '576p' : '720p',
        loudnorm: false,
        transitionSec: 0.35,
        fastCopy: false,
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
    }

    if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;

    await updateJob((j) => {
      j.status = 'stitching';
      j.stageKey = 'rendering_mp4';
      j.masterStatus = 'rendering';
      j.progressPct = 92;
      j.statusMessage = `4. Uniendo actos en Resumen Completo Guiado (${targetDurationMin} min)...`;
    });

    const masterOutPath = path.resolve(jobDir, 'master.mp4');
    if (masterOutPath.startsWith(jobDir + path.sep) && readyPartFiles.length > 0) {
      const useFastMasterCopy = aspectRatio === '16:9' && speedMode === 'turbo';
      const cardDur = 1.5;
      const xfadeDur = 0.4;
      await concatMp4FilesSafe(readyPartFiles, masterOutPath, workDir, `Resumen ${params.title}`, {
        aspectRatio,
        resolution: aspectRatio === '9:16' ? '576p' : '720p',
        fastCopy: useFastMasterCopy,
        insertTitleCards: true,
        titleCardDurationSec: cardDur,
        loudnorm: false,
        transitionSec: xfadeDur,
        chapterLabels: plan.map((p) => sanitizeClipText(`Acto ${p.partNumber} · ${p.actTitle}`, 40)),
        signal: ctrl.abortController.signal,
      });
      const masterSpec = await probeClipVideoSpec(masterOutPath);
      if (!masterSpec || masterSpec.codec !== 'h264') {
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
        cursorSec = chapterStart + cardDur - xfadeDur + partDur - xfadeDur;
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

      const badge = `Acto ${partPlan.partNumber}/${plan.length} · ${partPlan.actTitle}`;
      const fallbackPlan = buildFallbackNarrativePlan({
        title: target.title,
        parts: [{ partKey: partPlan.partKey, partNumber: partPlan.partNumber, actTitle: partPlan.actTitle }],
        spoilerFree,
      });
      const partSubtitlePool = fallbackPlan.subtitles[partPlan.partKey] || [];
      const sceneFiles: string[] = [];
      for (let sIdx = 0; sIdx < partPlan.scenes.length; sIdx += 1) {
        if (sig?.aborted) throw new Error('Operación cancelada');
        const sc = partPlan.scenes[sIdx];
        const sceneOut = path.join(workDir, `p${partPlan.partNumber}_s${sIdx + 1}.mp4`);
        const snappedStart = await snapStartToKeyframeAndSceneCut({
          targetStartSec: sc.startSec,
          hlsTimeline,
          streamUrl: resolved.streamUrl,
          headersArgs: resolved.headersArgs,
          minSec: Math.max(12, Math.round(target.sourceDurationSec * 0.04)),
          maxSec: Math.max(
            24,
            Math.round(target.sourceDurationSec * (spoilerFree ? 0.68 : 0.94)) - sc.durationSec
          ),
        });
        await renderSceneSegmentFast({
          streamUrl: resolved.streamUrl,
          headersArgs: resolved.headersArgs,
          hlsTimeline,
          speedMode,
          aspectRatio,
          startSec: snappedStart,
          durationSec: sc.durationSec,
          outputPath: sceneOut,
          workDir,
          badgeText: badge,
          subtitleCues: buildSceneSubtitleCues(
            partSubtitlePool,
            sIdx,
            partPlan.scenes.length,
            sc.durationSec
          ),
          signal: sig,
        });
        sceneFiles.push(sceneOut);
      }

      const partOutPath = path.resolve(jobDir, `${partKey}.mp4`);
      await concatMp4FilesSafe(sceneFiles, partOutPath, workDir, badge, {
        aspectRatio,
        resolution: aspectRatio === '9:16' ? '576p' : '720p',
        loudnorm: false,
        transitionSec: 0.35,
        fastCopy: false,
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
            j.stageKey = 'rendering_mp4';
            j.masterStatus = 'rendering';
            j.statusMessage = 'Uniendo todos los actos...';
          });
          const masterOutPath = path.resolve(jobDir, 'master.mp4');
          const cardDur = 1.5;
          const xfadeDur = 0.4;
          await concatMp4FilesSafe(partPaths, masterOutPath, workDir, `Resumen ${currentJob.title}`, {
            aspectRatio,
            resolution: aspectRatio === '9:16' ? '576p' : '720p',
            insertTitleCards: true,
            titleCardDurationSec: cardDur,
            loudnorm: false,
            transitionSec: xfadeDur,
            chapterLabels: currentJob.parts.map((p) =>
              sanitizeClipText(`Acto ${p.partNumber} · ${p.actTitle}`, 40)
            ),
            signal: sig,
          });
          const [mStat, mDur] = await Promise.all([
            fs.promises.stat(masterOutPath),
            probeClipDurationSec(masterOutPath),
          ]);
          const chapters: MovieRecapChapterMarker[] = [];
          let cursorSec = 0;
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
            cursorSec = chStart + cardDur - xfadeDur + dur - xfadeDur;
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
