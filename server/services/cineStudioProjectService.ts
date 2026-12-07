import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type {
  AnalyzeCineStudioInput,
  CineStudioAspectRatio,
  CineStudioColorGrade,
  CineStudioMusicMood,
  CineStudioNarrativeStyle,
  CineStudioProject,
  CineStudioReframeMode,
  CineStudioRenderedPartOutput,
  CineStudioResolution,
  CineStudioSceneCandidate,
  CineStudioSceneClip,
  CineStudioSubtitlePreset,
  CineStudioVoiceProvider,
} from '../../shared/cineStudioTypes.ts';
import { ENV } from '../config/env.ts';
import { logger } from '../utils/logger.ts';
import { validateSafeOutboundUrl } from '../utils/ssrfGuard.ts';
import { getSanitizedGeminiApiKey, isGeminiKeyCircuitOpen } from './geminiKeyState.ts';
import { probeClipDurationSec, runFfmpegClipRender, sanitizeClipText } from './clipFfmpegRenderer.ts';
import {
  analyzeMovieWithGeminiVisionAndScript,
  applyAiCopilotEditToProject,
  type AssCueInput,
  buildAssSubtitleDocument,
  buildCineStudioZipBuffer,
  buildSrtDocument,
  chunkWordsForDynamicCaptions,
  computeFileSha256,
  concatNormalizedClipsWithMusicAndChapters,
  detectSceneBoundariesAndSampleFrames,
  extractEmbeddedSubtitlesFromSource,
  generateAdaptiveMusicBed,
  generateThumbnailFromMp4,
  inspectMediaSourceWithFfprobe,
  type ParsedSubtitleLine,
  renderCineStudioSceneClip,
  renderIntroCardMp4,
  synthesizeNarrationWithTimestamps,
  verifyRenderedMp4Integrity,
} from './cineStudioEngine.ts';
import {
  buildStreamCandidateFromUrl,
  type HlsMovieTimeline,
  parseHlsMovieTimeline,
  probeRecapStreamCandidateHealth,
  type ResolvedRecapStreamCandidate,
  resolveMovieStreamCandidatesForRecap,
} from './movieRecapService.ts';

const CINE_STUDIO_ROOT = path.resolve(os.tmpdir(), 'riffantv-cinestudio');
const MAX_PROJECTS = 16;

const projectsMap = new Map<string, CineStudioProject>();
const activeControllers = new Map<string, AbortController>();
const internalSourcePaths = new Map<string, string>();
const streamSubscribers = new Map<string, Set<(project: CineStudioProject) => void>>();

const ALLOWLIST_EXACT_FILES = new Set([
  'master.mp4',
  'vertical_9_16.mp4',
  'subtitles.srt',
  'subtitles.ass',
  'thumbnail.jpg',
]);

export function isValidCineStudioProjectId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{4,80}$/.test(String(id || ''));
}

export function isAllowedCineStudioFileKey(fileKey: string): boolean {
  const clean = String(fileKey || '').trim();
  if (!clean) return false;
  if (ALLOWLIST_EXACT_FILES.has(clean)) return true;
  if (/^part-[1-5]\.mp4$/.test(clean)) return true;
  if (/^tts_[a-zA-Z0-9_-]{1,64}\.(mp3|wav)$/.test(clean)) return true;
  return false;
}

export function getCineStudioProjectDir(projectId: string): string {
  if (!isValidCineStudioProjectId(projectId)) {
    throw new Error('Invalid CineStudio project ID');
  }
  const resolved = path.resolve(CINE_STUDIO_ROOT, projectId);
  if (!resolved.startsWith(CINE_STUDIO_ROOT + path.sep)) {
    throw new Error('Unsafe CineStudio project path');
  }
  return resolved;
}

export function resolveSafeProjectFilePath(projectId: string, fileKey: string): string | null {
  if (!isValidCineStudioProjectId(projectId) || !isAllowedCineStudioFileKey(fileKey)) {
    return null;
  }
  const dir = getCineStudioProjectDir(projectId);
  const resolved = path.resolve(dir, fileKey);
  if (!resolved.startsWith(dir + path.sep)) {
    return null;
  }
  return fs.existsSync(resolved) ? resolved : null;
}

async function ensureRootDir(): Promise<void> {
  await fs.promises.mkdir(CINE_STUDIO_ROOT, { recursive: true });
}

async function persistProjectToDisk(project: CineStudioProject): Promise<void> {
  const dir = getCineStudioProjectDir(project.id);
  await fs.promises.mkdir(dir, { recursive: true });
  const jsonPath = path.join(dir, 'project.json');
  await fs.promises.writeFile(jsonPath, JSON.stringify(project, null, 2), 'utf8');
}

function broadcastProjectUpdate(project: CineStudioProject): void {
  const listeners = streamSubscribers.get(project.id);
  if (!listeners || listeners.size === 0) return;
  for (const fn of listeners) {
    try {
      fn(project);
    } catch {
      // ignore subscriber errors
    }
  }
}

export function subscribeCineStudioProject(
  projectId: string,
  listener: (project: CineStudioProject) => void
): () => void {
  let set = streamSubscribers.get(projectId);
  if (!set) {
    set = new Set();
    streamSubscribers.set(projectId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) {
      streamSubscribers.delete(projectId);
    }
  };
}

async function pruneOldProjectsIfNeeded(): Promise<void> {
  if (projectsMap.size <= MAX_PROJECTS) return;
  const sorted = Array.from(projectsMap.values()).sort((a, b) => a.updatedAt - b.updatedAt);
  while (sorted.length > MAX_PROJECTS) {
    const oldest = sorted.shift();
    if (!oldest) break;
    if (oldest.status === 'rendering' || oldest.status === 'analyzing') continue;
    await deleteCineStudioProject(oldest.id).catch(() => {});
  }
}

async function loadProjectsFromDiskOnce(): Promise<void> {
  if (!fs.existsSync(CINE_STUDIO_ROOT)) return;
  const entries = await fs.promises.readdir(CINE_STUDIO_ROOT, { withFileTypes: true }).catch(() => []);
  for (const ent of entries) {
    if (!ent.isDirectory() || !isValidCineStudioProjectId(ent.name)) continue;
    if (projectsMap.has(ent.name)) continue;
    const pJson = path.join(CINE_STUDIO_ROOT, ent.name, 'project.json');
    if (!fs.existsSync(pJson)) continue;
    try {
      const raw = await fs.promises.readFile(pJson, 'utf8');
      const parsed = JSON.parse(raw) as CineStudioProject;
      if (parsed && parsed.id === ent.name) {
        if (parsed.status === 'rendering' || parsed.status === 'analyzing') {
          parsed.status = 'ready';
          parsed.statusMessage = 'Listo para editar o exportar';
        }
        projectsMap.set(parsed.id, parsed);
      }
    } catch {
      // ignore corrupt project files
    }
  }
}

function defaultVoiceForLang(preferLang: string): string {
  const up = String(preferLang || 'ES').toUpperCase();
  if (up === 'LAT') return 'es-MX-JorgeNeural';
  if (up === 'EN') return 'en-US-AndrewNeural';
  return 'es-ES-AlvaroNeural';
}

function normalizePartCount(raw: unknown): 2 | 3 | 4 | 5 {
  const n = Number(raw);
  if (n === 2 || n === 3 || n === 4 || n === 5) return n;
  return 4;
}

function normalizeTargetDurationMin(raw: unknown): 1 | 2 | 3 | 4 | 5 | 6 | 10 {
  const n = Number(raw);
  if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5 || n === 6 || n === 10) return n;
  return 3;
}

function normalizeAspectRatio(raw: unknown): CineStudioAspectRatio {
  if (raw === '9:16' || raw === '1:1') return raw;
  return '16:9';
}

function normalizeResolution(raw: unknown): CineStudioResolution {
  if (raw === '576p' || raw === '1080p') return raw;
  return '720p';
}

function normalizeNarrativeStyle(raw: unknown): CineStudioNarrativeStyle {
  if (
    raw === 'epic' ||
    raw === 'viral_fast' ||
    raw === 'critic_ending' ||
    raw === 'trailer' ||
    raw === 'no_narrator'
  ) {
    return raw;
  }
  return 'epic';
}

function normalizeColorGrade(raw: unknown): CineStudioColorGrade {
  if (
    raw === 'none' ||
    raw === 'teal_orange' ||
    raw === 'dark_thriller' ||
    raw === 'vibrant_hdr' ||
    raw === 'retro_vhs'
  ) {
    return raw;
  }
  return 'teal_orange';
}

function normalizeSubtitlePreset(raw: unknown): CineStudioSubtitlePreset {
  if (
    raw === 'viral_karaoke' ||
    raw === 'cinema_minimal' ||
    raw === 'neon_pop' ||
    raw === 'bold_yellow' ||
    raw === 'none'
  ) {
    return raw;
  }
  return 'viral_karaoke';
}

function normalizeReframeMode(raw: unknown): CineStudioReframeMode {
  return raw === 'letterbox_blur' ? 'letterbox_blur' : 'smart_pan';
}

function normalizeMusicMood(raw: unknown): CineStudioMusicMood {
  if (
    raw === 'none' ||
    raw === 'epic_orchestral' ||
    raw === 'dark_tension' ||
    raw === 'action_synth' ||
    raw === 'emotional_piano'
  ) {
    return raw;
  }
  return 'epic_orchestral';
}

function normalizeVoiceProvider(raw: unknown): CineStudioVoiceProvider {
  if (raw === 'edge' || raw === 'gemini') return raw;
  return 'auto';
}

function isHlsCandidateUrl(url: string): boolean {
  return /\.m3u8(\?|$)|\/api\/hls-proxy/i.test(url);
}

async function resolveWorkingSourceCandidate(opts: {
  project: Pick<
    CineStudioProject,
    'id' | 'title' | 'origTitle' | 'year' | 'tmdbId' | 'preferLang' | 'movidyUrl' | 'gnulaUrl' | 'vestUrl' | 'directUrl'
  >;
  internalLocalFilePath?: string;
  forceAllMirrors?: boolean;
}): Promise<{
  candidate: ResolvedRecapStreamCandidate | null;
  hlsTimeline: HlsMovieTimeline | null;
  probedDurationSec: number | null;
  sourceKind: 'hls' | 'mp4' | 'synthetic' | 'unknown';
}> {
  const localPath = opts.internalLocalFilePath || internalSourcePaths.get(opts.project.id);
  if (localPath && fs.existsSync(localPath)) {
    return {
      candidate: {
        streamUrl: localPath,
        headersArgs: [],
        resolvedLang: opts.project.preferLang || 'ES',
      },
      hlsTimeline: null,
      probedDurationSec: null,
      sourceKind: 'synthetic',
    };
  }

  const candidates: ResolvedRecapStreamCandidate[] = [];
  if (opts.project.directUrl) {
    const clean = opts.project.directUrl.trim();
    let allowDirect = clean.startsWith('/api/');
    if (!allowDirect && /^https?:\/\//i.test(clean)) {
      const check = await validateSafeOutboundUrl(clean).catch(() => ({ safe: false as const }));
      if (check.safe) allowDirect = true;
    }
    if (allowDirect) {
      const built = buildStreamCandidateFromUrl(clean, opts.project.preferLang || 'ES');
      if (built) candidates.push(built);
    }
  }

  const fetchCandidates = async (forceAll: boolean) => {
    return await resolveMovieStreamCandidatesForRecap({
      title: opts.project.title,
      origTitle: opts.project.origTitle,
      year: opts.project.year,
      tmdbId: opts.project.tmdbId,
      preferLang: opts.project.preferLang,
      movidyUrl: opts.project.movidyUrl,
      gnulaUrl: opts.project.gnulaUrl,
      vestUrl: opts.project.vestUrl,
      directUrl: opts.project.directUrl,
      forceAllMirrors: forceAll,
    }).catch(() => []);
  };

  if (candidates.length === 0) {
    const resolvedList = await fetchCandidates(Boolean(opts.forceAllMirrors));
    candidates.push(...resolvedList);
  }

  const probeList = async (list: ResolvedRecapStreamCandidate[]) => {
    for (const cand of list) {
      const isHls = isHlsCandidateUrl(cand.streamUrl);
      const probe = await probeRecapStreamCandidateHealth(cand).catch(() => ({
        healthy: false,
        hlsTimeline: null,
        durationSec: null,
      }));
      if (!probe.healthy) continue;
      if (isHls && probe.hlsTimeline && probe.hlsTimeline.segments.length > 0) {
        return {
          candidate: cand,
          hlsTimeline: probe.hlsTimeline,
          probedDurationSec: probe.durationSec,
          sourceKind: 'hls' as const,
        };
      }
      return {
        candidate: cand,
        hlsTimeline: probe.hlsTimeline,
        probedDurationSec: probe.durationSec,
        sourceKind: isHls ? ('hls' as const) : ('mp4' as const),
      };
    }
    return null;
  };

  const healthyMatch = await probeList(candidates);
  if (healthyMatch) return healthyMatch;

  // If initial pass had no healthy streams, fetch all fallback mirrors (Shark, Gnula, etc.)
  if (!opts.forceAllMirrors) {
    const fallbackList = await fetchCandidates(true);
    const fallbackMatch = await probeList(fallbackList);
    if (fallbackMatch) return fallbackMatch;
    for (const fb of fallbackList) {
      if (!candidates.some((c) => c.streamUrl === fb.streamUrl)) {
        candidates.push(fb);
      }
    }
  }

  // Last-resort fallback for valid HLS playlists
  for (const cand of candidates) {
    if (isHlsCandidateUrl(cand.streamUrl)) {
      const tl = await parseHlsMovieTimeline(cand.streamUrl).catch(() => null);
      if (tl && tl.segments.length >= 4) {
        return {
          candidate: cand,
          hlsTimeline: tl,
          probedDurationSec: tl.totalDurationSec,
          sourceKind: 'hls',
        };
      }
    }
  }

  return { candidate: null, hlsTimeline: null, probedDurationSec: null, sourceKind: 'unknown' };
}

async function fetchTmdbMovieMetadataForCineStudio(opts: {
  title: string;
  origTitle?: string;
  year?: string;
  tmdbId?: number;
  preferLang: string;
}): Promise<{
  tmdbId?: number;
  overview?: string;
  tagline?: string;
  genres?: string[];
  posterUrl?: string;
  runtimeMin?: number;
}> {
  const key = String(ENV.tmdbApiKey || '').trim();
  if (!key || !opts.title) return {};
  const tmdbLang =
    opts.preferLang === 'EN' ? 'en-US' : opts.preferLang === 'LAT' ? 'es-MX' : 'es-ES';

  try {
    let targetId = opts.tmdbId && opts.tmdbId > 0 ? opts.tmdbId : 0;
    if (!targetId) {
      const queries = Array.from(
        new Set([opts.title, opts.origTitle].map((v) => String(v || '').trim()).filter(Boolean))
      );
      for (const q of queries) {
        const searchUrl = new URL('https://api.themoviedb.org/3/search/movie');
        searchUrl.searchParams.set('api_key', key);
        searchUrl.searchParams.set('language', tmdbLang);
        searchUrl.searchParams.set('query', q);
        if (opts.year && /^\d{4}$/.test(opts.year)) {
          searchUrl.searchParams.set('year', opts.year);
        }
        const sr = await fetch(searchUrl.toString(), { signal: AbortSignal.timeout(3_200) });
        if (!sr.ok) continue;
        const sj = (await sr.json()) as {
          results?: Array<{ id?: number; overview?: string; poster_path?: string }>;
        };
        const hit = sj.results?.[0];
        if (hit?.id) {
          targetId = hit.id;
          break;
        }
      }
    }

    if (!targetId) return {};

    const detailUrl = new URL(`https://api.themoviedb.org/3/movie/${targetId}`);
    detailUrl.searchParams.set('api_key', key);
    detailUrl.searchParams.set('language', tmdbLang);
    const dr = await fetch(detailUrl.toString(), { signal: AbortSignal.timeout(3_200) });
    if (!dr.ok) return { tmdbId: targetId };
    const dj = (await dr.json()) as {
      id?: number;
      overview?: string;
      tagline?: string;
      runtime?: number;
      poster_path?: string;
      genres?: Array<{ name?: string }>;
    };

    let overview = String(dj.overview || '').trim();
    let tagline = String(dj.tagline || '').trim();

    if (!overview && tmdbLang !== 'en-US') {
      const enUrl = new URL(`https://api.themoviedb.org/3/movie/${targetId}`);
      enUrl.searchParams.set('api_key', key);
      enUrl.searchParams.set('language', 'en-US');
      const er = await fetch(enUrl.toString(), { signal: AbortSignal.timeout(2_500) }).catch(() => null);
      if (er?.ok) {
        const ej = (await er.json()) as { overview?: string; tagline?: string };
        overview = String(ej.overview || '').trim();
        if (!tagline) tagline = String(ej.tagline || '').trim();
      }
    }

    return {
      tmdbId: dj.id || targetId,
      overview: overview || undefined,
      tagline: tagline || undefined,
      genres: (Array.isArray(dj.genres) ? dj.genres : [])
        .map((g) => String(g.name || '').trim())
        .filter(Boolean)
        .slice(0, 4),
      posterUrl: dj.poster_path ? `https://image.tmdb.org/t/p/w500${dj.poster_path}` : undefined,
      runtimeMin: Number.isFinite(dj.runtime) && (dj.runtime || 0) > 20 ? dj.runtime : undefined,
    };
  } catch {
    return {};
  }
}

function makeSyntheticFallbackCandidates(
  sourceDurationSec: number,
  partCount: number,
  spoilerFree: boolean
): CineStudioSceneCandidate[] {
  const maxFrac = spoilerFree ? 0.68 : 0.92;
  const maxSec = Math.max(40, Math.round(sourceDurationSec * maxFrac));
  const minSec = Math.max(10, Math.round(sourceDurationSec * 0.04));
  const count = Math.max(partCount * 2, 8);
  const out: CineStudioSceneCandidate[] = [];
  for (let i = 0; i < count; i += 1) {
    const frac = count > 1 ? i / (count - 1) : 0.5;
    const startSec = Math.round(minSec + (maxSec - minSec) * frac);
    out.push({
      id: `cand_${i + 1}`,
      startSec,
      durationSec: 14,
      partHint: Math.min(partCount - 1, Math.floor(frac * partCount)),
      audioPeakScore: Number((0.45 + (i % 3) * 0.16).toFixed(2)),
      motionScore: Number((0.4 + (i % 4) * 0.14).toFixed(2)),
      focalPanRatio: 0.5,
      sceneTag: i % 3 === 1 ? 'climax_action' : 'story_beat',
      isDarkOrStatic: false,
    });
  }
  return out;
}

export async function listCineStudioProjects(): Promise<CineStudioProject[]> {
  await ensureRootDir();
  await loadProjectsFromDiskOnce();
  return Array.from(projectsMap.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getCineStudioProject(projectId: string): Promise<CineStudioProject | null> {
  if (!isValidCineStudioProjectId(projectId)) return null;
  await loadProjectsFromDiskOnce();
  return projectsMap.get(projectId) || null;
}

async function buildInitialAnalyzingProject(
  input: AnalyzeCineStudioInput,
  internalOpts?: { internalLocalFilePath?: string }
): Promise<{ project: CineStudioProject; projectDir: string }> {
  await ensureRootDir();
  await loadProjectsFromDiskOnce();

  const title = sanitizeClipText(String(input.title || '').trim(), 80) || 'Película Sin Título';
  const preferLang = String(input.preferLang || 'ES').toUpperCase().slice(0, 4);
  const id = `csp_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const projectDir = getCineStudioProjectDir(id);
  await fs.promises.mkdir(projectDir, { recursive: true });

  if (internalOpts?.internalLocalFilePath) {
    internalSourcePaths.set(id, internalOpts.internalLocalFilePath);
  }

  const now = Date.now();
  const project: CineStudioProject = {
    id,
    title,
    origTitle: input.origTitle ? sanitizeClipText(input.origTitle, 80) : undefined,
    year: input.year ? String(input.year).slice(0, 8) : undefined,
    tmdbId: Number.isFinite(Number(input.tmdbId)) && Number(input.tmdbId) > 0 ? Number(input.tmdbId) : undefined,
    poster: input.poster ? String(input.poster).slice(0, 500) : undefined,
    preferLang,
    movidyUrl: input.movidyUrl,
    gnulaUrl: input.gnulaUrl,
    vestUrl: input.vestUrl,
    directUrl: input.directUrl,
    partCount: normalizePartCount(input.partCount),
    targetDurationMin: normalizeTargetDurationMin(input.targetDurationMin),
    aspectRatio: normalizeAspectRatio(input.aspectRatio),
    resolution: normalizeResolution(input.resolution),
    narrativeStyle: normalizeNarrativeStyle(input.narrativeStyle),
    spoilerFree: Boolean(input.spoilerFree ?? true),
    colorGrade: normalizeColorGrade(input.colorGrade),
    subtitlePreset: normalizeSubtitlePreset(input.subtitlePreset),
    reframeMode: normalizeReframeMode(input.reframeMode),
    introCardEnabled: true,
    watermarkEnabled: true,
    watermarkText: 'RIFFAN CINESTUDIO',
    musicMood: normalizeMusicMood(input.musicMood),
    musicVolume: 0.22,
    duckingEnabled: true,
    narrationEnabled: input.narrationEnabled !== false,
    voiceProvider: normalizeVoiceProvider(input.voiceProvider),
    voiceId: String(input.voiceId || defaultVoiceForLang(preferLang)),
    voiceRate: 1.04,
    exportDualVertical: true,
    status: 'analyzing',
    progressPct: 12,
    statusMessage: 'Resolviendo fuente de vídeo y metadatos...',
    candidatePool: [],
    scenes: [],
    outputs: { parts: [] },
    createdAt: now,
    updatedAt: now,
  };

  projectsMap.set(id, project);
  await persistProjectToDisk(project);
  broadcastProjectUpdate(project);
  return { project, projectDir };
}

async function executeAnalyzePipeline(
  project: CineStudioProject,
  projectDir: string,
  input: AnalyzeCineStudioInput,
  internalOpts?: { internalLocalFilePath?: string }
): Promise<CineStudioProject> {
  const id = project.id;
  try {
    const [resolved, tmdbMeta] = await Promise.all([
      resolveWorkingSourceCandidate({
        project,
        internalLocalFilePath: internalOpts?.internalLocalFilePath,
      }),
      internalOpts?.internalLocalFilePath
        ? Promise.resolve({} as Awaited<ReturnType<typeof fetchTmdbMovieMetadataForCineStudio>>)
        : fetchTmdbMovieMetadataForCineStudio({
            title: project.title,
            origTitle: project.origTitle,
            year: project.year,
            tmdbId: project.tmdbId,
            preferLang: project.preferLang,
          }),
    ]);

    if (!project.poster && tmdbMeta.posterUrl) {
      project.poster = tmdbMeta.posterUrl;
    }
    if (!project.tmdbId && tmdbMeta.tmdbId) {
      project.tmdbId = tmdbMeta.tmdbId;
    }

    let sourceDurationSec = Math.max(
      90,
      Math.round((Number(input.runtimeMin) || tmdbMeta.runtimeMin || 95) * 60)
    );
    let sourceWidth: number | undefined;
    let sourceHeight: number | undefined;
    let detectedAudioStreams: Array<{ index: number; lang: string; codec: string }> = [];
    let detectedSubtitleTracks: Array<{ index: number; lang: string; codec: string }> = [];
    let dialogueCues: ParsedSubtitleLine[] = [];
    let candidates: CineStudioSceneCandidate[] = [];
    let detectedSceneCutsSec: number[] = [];
    let peakMomentsSec: number[] = [];

    if (resolved.candidate) {
      const isLocal = resolved.sourceKind === 'synthetic';
      const hasFastHlsDuration =
        resolved.hlsTimeline && resolved.hlsTimeline.totalDurationSec > 20;

      if (hasFastHlsDuration && resolved.hlsTimeline) {
        sourceDurationSec = Math.round(resolved.hlsTimeline.totalDurationSec);
        detectedAudioStreams = [{ index: 1, lang: project.preferLang.toLowerCase(), codec: 'aac' }];
      } else {
        const probed = await inspectMediaSourceWithFfprobe(
          resolved.candidate.streamUrl,
          resolved.candidate.headersArgs,
          isLocal
        ).catch(() => null);

        if (probed && probed.durationSec > 10) {
          sourceDurationSec = Math.round(probed.durationSec);
          sourceWidth = probed.width || undefined;
          sourceHeight = probed.height || undefined;
          detectedAudioStreams = probed.audioStreams;
          detectedSubtitleTracks = probed.subtitleStreams;
        } else if (resolved.probedDurationSec && resolved.probedDurationSec > 20) {
          sourceDurationSec = Math.round(resolved.probedDurationSec);
        }
      }

      if (detectedSubtitleTracks.length > 0 && isLocal) {
        const bestSub =
          detectedSubtitleTracks.find((t) => /^(es|spa)/i.test(t.lang)) || detectedSubtitleTracks[0];
        dialogueCues = await extractEmbeddedSubtitlesFromSource({
          inputPathOrUrl: resolved.candidate.streamUrl,
          subtitleStreamIndex: bestSub.index,
          isLocal,
          workDir: projectDir,
        }).catch(() => []);
      }

      project.progressPct = 38;
      project.statusMessage = 'Analizando cortes de escena, picos de audio y fotogramas...';
      await persistProjectToDisk(project);
      broadcastProjectUpdate(project);

      const sampled = await detectSceneBoundariesAndSampleFrames({
        cand: resolved.candidate,
        hlsTimeline: resolved.hlsTimeline,
        sourceDurationSec,
        spoilerFree: project.spoilerFree,
        partCount: project.partCount,
        workDir: projectDir,
        maxSamples: Math.min(8, Math.max(4, project.partCount * 2)),
      }).catch(() => null);

      if (sampled && sampled.candidates.length > 0) {
        candidates = sampled.candidates;
        detectedSceneCutsSec = sampled.detectedSceneCutsSec;
        peakMomentsSec = sampled.peakMomentsSec;
      }
    }

    if (candidates.length === 0) {
      candidates = makeSyntheticFallbackCandidates(
        sourceDurationSec,
        project.partCount,
        project.spoilerFree
      );
    }

    project.progressPct = 66;
    project.statusMessage =
      !getSanitizedGeminiApiKey() || isGeminiKeyCircuitOpen()
        ? 'Construyendo guión cronológico con análisis local y sinopsis...'
        : 'Construyendo guión cronológico con Gemini Vision...';
    await persistProjectToDisk(project);
    broadcastProjectUpdate(project);

    const plan = await analyzeMovieWithGeminiVisionAndScript({
      title: project.title,
      origTitle: project.origTitle,
      year: project.year,
      tmdbOverview: tmdbMeta.overview,
      tmdbTagline: tmdbMeta.tagline,
      genres: tmdbMeta.genres,
      partCount: project.partCount,
      targetDurationMin: project.targetDurationMin,
      narrativeStyle: project.narrativeStyle,
      spoilerFree: project.spoilerFree,
      preferLang: project.preferLang,
      candidates,
      dialogueCues,
    });

    const candMap = new Map(candidates.map((c) => [c.id, c]));
    const perSceneTargetSec = Math.max(
      6,
      Math.min(28, Math.round((project.targetDurationMin * 60) / Math.max(1, plan.acts.length)))
    );

    const builtScenes: CineStudioSceneClip[] = plan.acts.map((act, idx) => {
      const matched =
        candMap.get(act.selectedCandidateId) ||
        candidates[Math.min(candidates.length - 1, idx)];
      const safeStart = project.spoilerFree
        ? Math.min(Math.round(sourceDurationSec * 0.68), matched.startSec)
        : matched.startSec;
      const safeDur = Math.max(
        5,
        Math.min(perSceneTargetSec, Math.max(5, sourceDurationSec - safeStart - 1))
      );
      return {
        id: `sc_${idx + 1}`,
        partIndex: act.partIndex,
        actTitle: act.actTitle,
        sourceStartSec: Math.max(0, safeStart),
        sourceDurationSec: safeDur,
        trimInSec: 0,
        trimOutSec: 0,
        speed: 1,
        transition: idx % 3 === 2 ? 'fade_black' : 'crossfade',
        narrationText: act.narrationText,
        subtitleText: act.subtitleText,
        wordTimestamps: [],
        keepOriginalDialogue: act.keepOriginalDialogue,
        originalVolume: act.keepOriginalDialogue ? 0.92 : 0.28,
        focalPanRatio: matched.focalPanRatio ?? 0.5,
        thumbnailDataUrl: matched.thumbnailDataUrl,
        audioPeakScore: matched.audioPeakScore ?? 0.5,
        sceneSummary: act.sceneSummary,
      };
    });

    builtScenes.sort((a, b) => a.sourceStartSec - b.sourceStartSec);
    builtScenes.forEach((sc, idx) => {
      sc.partIndex = Math.min(
        project.partCount - 1,
        Math.floor((idx / Math.max(1, builtScenes.length)) * project.partCount)
      );
    });

    project.progressPct = 84;
    project.statusMessage = 'Sintetizando locución neural con timestamps palabra a palabra...';
    await persistProjectToDisk(project);
    broadcastProjectUpdate(project);

    if (project.narrationEnabled && project.narrativeStyle !== 'no_narrator') {
      const BATCH_SIZE = 4;
      for (let i = 0; i < builtScenes.length; i += BATCH_SIZE) {
        const batch = builtScenes.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (sc) => {
            if (sc.keepOriginalDialogue) return;
            const stem = `tts_${sc.id}`;
            const tts = await synthesizeNarrationWithTimestamps({
              text: sc.narrationText,
              voiceId: project.voiceId,
              voiceProvider: project.voiceProvider,
              voiceRate: project.voiceRate,
              preferLang: project.preferLang,
              outputDir: projectDir,
              fileStem: stem,
            }).catch(() => null);
            if (tts?.ok && tts.audioPath) {
              const fileName = path.basename(tts.audioPath);
              sc.narrationAudioFile = tts.audioPath;
              sc.narrationAudioUrl = `/api/cinestudio/projects/${encodeURIComponent(id)}/files/${encodeURIComponent(fileName)}`;
              sc.narrationDurationSec = tts.durationSec;
              sc.wordTimestamps = tts.wordTimestamps;
            }
          })
        );
      }
    }

    project.candidatePool = candidates;
    project.scenes = builtScenes;
    project.outputs = {
      ...project.outputs,
      socialCopy: plan.socialCopy,
    };
    project.analysis = {
      streamResolved: Boolean(resolved.candidate),
      sourceKind: resolved.sourceKind,
      sourceDurationSec,
      sourceWidth,
      sourceHeight,
      detectedAudioStreams,
      detectedSubtitleTracks,
      extractedSubtitleCuesCount: dialogueCues.length,
      detectedSceneCutsSec,
      peakMomentsSec,
      visualSamplesAnalyzed: candidates.filter((c) => Boolean(c.thumbnailDataUrl)).length,
      antiSpoilerMaxSec: project.spoilerFree ? Math.round(sourceDurationSec * 0.68) : null,
      strategyUsed:
        plan.usedVision && dialogueCues.length > 0
          ? 'multimodal_vision_subtitles'
          : plan.usedVision
            ? 'vision_scene_detect'
            : 'heuristic_scene_detect',
      analyzedAt: Date.now(),
    };
    project.status = 'ready';
    project.progressPct = 100;
    project.statusMessage = `${builtScenes.length} escenas listas en el editor NLE`;
    project.updatedAt = Date.now();

    await persistProjectToDisk(project);
    broadcastProjectUpdate(project);
    await pruneOldProjectsIfNeeded();
    return project;
  } catch (err) {
    project.status = 'failed';
    project.error = (err as Error)?.message || 'Error analizando la película';
    project.statusMessage = project.error;
    project.updatedAt = Date.now();
    await persistProjectToDisk(project).catch(() => {});
    broadcastProjectUpdate(project);
    throw err;
  }
}

export async function startCineStudioAnalyzeJob(
  input: AnalyzeCineStudioInput
): Promise<CineStudioProject> {
  const { project, projectDir } = await buildInitialAnalyzingProject(input);
  void executeAnalyzePipeline(project, projectDir, input).catch((err) => {
    logger.warn({ projectId: project.id, err: (err as Error)?.message }, 'cinestudio_async_analyze_failed');
  });
  return project;
}

export async function analyzeAndCreateCineStudioProject(
  input: AnalyzeCineStudioInput,
  internalOpts?: { internalLocalFilePath?: string }
): Promise<CineStudioProject> {
  const { project, projectDir } = await buildInitialAnalyzingProject(input, internalOpts);
  return executeAnalyzePipeline(project, projectDir, input, internalOpts);
}

export async function patchCineStudioProject(
  projectId: string,
  patch: Partial<CineStudioProject>
): Promise<CineStudioProject | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;

  if (typeof patch.title === 'string' && patch.title.trim()) {
    project.title = sanitizeClipText(patch.title, 80) || project.title;
  }
  if (patch.partCount !== undefined) project.partCount = normalizePartCount(patch.partCount);
  if (patch.targetDurationMin !== undefined) {
    project.targetDurationMin = normalizeTargetDurationMin(patch.targetDurationMin);
  }
  if (patch.aspectRatio !== undefined) project.aspectRatio = normalizeAspectRatio(patch.aspectRatio);
  if (patch.resolution !== undefined) project.resolution = normalizeResolution(patch.resolution);
  if (patch.narrativeStyle !== undefined) {
    project.narrativeStyle = normalizeNarrativeStyle(patch.narrativeStyle);
  }
  if (patch.spoilerFree !== undefined) project.spoilerFree = Boolean(patch.spoilerFree);
  if (patch.colorGrade !== undefined) project.colorGrade = normalizeColorGrade(patch.colorGrade);
  if (patch.subtitlePreset !== undefined) {
    project.subtitlePreset = normalizeSubtitlePreset(patch.subtitlePreset);
  }
  if (patch.reframeMode !== undefined) project.reframeMode = normalizeReframeMode(patch.reframeMode);
  if (patch.introCardEnabled !== undefined) project.introCardEnabled = Boolean(patch.introCardEnabled);
  if (patch.watermarkEnabled !== undefined) project.watermarkEnabled = Boolean(patch.watermarkEnabled);
  if (typeof patch.watermarkText === 'string') {
    project.watermarkText = sanitizeClipText(patch.watermarkText, 24) || 'RIFFAN CINESTUDIO';
  }
  if (patch.musicMood !== undefined) project.musicMood = normalizeMusicMood(patch.musicMood);
  if (typeof patch.musicVolume === 'number' && Number.isFinite(patch.musicVolume)) {
    project.musicVolume = Math.max(0, Math.min(0.8, patch.musicVolume));
  }
  if (patch.duckingEnabled !== undefined) project.duckingEnabled = Boolean(patch.duckingEnabled);
  if (patch.narrationEnabled !== undefined) project.narrationEnabled = Boolean(patch.narrationEnabled);
  if (patch.voiceProvider !== undefined) {
    project.voiceProvider = normalizeVoiceProvider(patch.voiceProvider);
  }
  if (typeof patch.voiceId === 'string' && patch.voiceId.trim()) {
    project.voiceId = patch.voiceId.trim().slice(0, 64);
  }
  if (typeof patch.voiceRate === 'number' && Number.isFinite(patch.voiceRate)) {
    project.voiceRate = Math.max(0.8, Math.min(1.35, patch.voiceRate));
  }
  if (patch.exportDualVertical !== undefined) {
    project.exportDualVertical = Boolean(patch.exportDualVertical);
  }

  if (Array.isArray(patch.scenes)) {
    const srcDur = project.analysis?.sourceDurationSec || 5400;
    const antiMax = project.spoilerFree ? Math.round(srcDur * 0.68) : srcDur;
    const projDir = getCineStudioProjectDir(project.id);
    const existingSceneMap = new Map(project.scenes.map((sc) => [sc.id, sc]));
    project.scenes = patch.scenes
      .filter((s) => s && typeof s.id === 'string')
      .slice(0, 24)
      .map((s) => {
        const existing = existingSceneMap.get(s.id);
        const safeAudioFile =
          existing?.narrationAudioFile &&
          path.resolve(existing.narrationAudioFile).startsWith(projDir + path.sep)
            ? existing.narrationAudioFile
            : undefined;
        return {
          ...s,
          narrationAudioFile: safeAudioFile,
          narrationAudioUrl: safeAudioFile ? existing?.narrationAudioUrl : undefined,
          sourceStartSec: Math.max(0, Math.min(antiMax, Number(s.sourceStartSec) || 0)),
          sourceDurationSec: Math.max(3, Math.min(90, Number(s.sourceDurationSec) || 10)),
          trimInSec: Math.max(0, Math.min(20, Number(s.trimInSec) || 0)),
          trimOutSec: Math.max(0, Math.min(20, Number(s.trimOutSec) || 0)),
          speed: Math.max(0.5, Math.min(2.0, Number(s.speed) || 1)),
          partIndex: Math.max(0, Math.min(project.partCount - 1, Number(s.partIndex) || 0)),
          focalPanRatio: Math.max(0.1, Math.min(0.9, Number(s.focalPanRatio) || 0.5)),
          originalVolume: Math.max(0, Math.min(1, Number(s.originalVolume) || 0.3)),
        };
      });
  } else if (project.spoilerFree && project.analysis?.sourceDurationSec) {
    const maxSec = Math.round(project.analysis.sourceDurationSec * 0.68);
    project.scenes = project.scenes.filter((sc) => sc.sourceStartSec <= maxSec);
  }

  project.updatedAt = Date.now();
  await persistProjectToDisk(project);
  broadcastProjectUpdate(project);
  return project;
}

export async function regenerateSceneSpeech(
  projectId: string,
  sceneId: string,
  opts: {
    narrationText?: string;
    subtitleText?: string;
    voiceId?: string;
    voiceRate?: number;
  }
): Promise<{ project: CineStudioProject; scene: CineStudioSceneClip } | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  const idx = project.scenes.findIndex((s) => s.id === sceneId);
  if (idx < 0) return null;

  const scene = { ...project.scenes[idx] };
  if (typeof opts.narrationText === 'string' && opts.narrationText.trim()) {
    scene.narrationText = opts.narrationText.trim().slice(0, 600);
  }
  if (typeof opts.subtitleText === 'string') {
    scene.subtitleText = opts.subtitleText.trim().slice(0, 600);
  }
  const voiceId = opts.voiceId?.trim() || project.voiceId;
  const voiceRate =
    typeof opts.voiceRate === 'number' && Number.isFinite(opts.voiceRate)
      ? opts.voiceRate
      : project.voiceRate;

  const dir = getCineStudioProjectDir(projectId);
  const stem = `tts_${scene.id}_${Date.now().toString(36)}`;
  const tts = await synthesizeNarrationWithTimestamps({
    text: scene.narrationText,
    voiceId,
    voiceProvider: voiceId.startsWith('gemini:') ? 'gemini' : project.voiceProvider,
    voiceRate,
    preferLang: project.preferLang,
    outputDir: dir,
    fileStem: stem,
  });

  if (tts.ok && tts.audioPath) {
    const fileName = path.basename(tts.audioPath);
    scene.narrationAudioFile = tts.audioPath;
    scene.narrationAudioUrl = `/api/cinestudio/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileName)}`;
    scene.narrationDurationSec = tts.durationSec;
    scene.wordTimestamps = tts.wordTimestamps;
  }

  project.scenes[idx] = scene;
  project.updatedAt = Date.now();
  await persistProjectToDisk(project);
  broadcastProjectUpdate(project);
  return { project, scene };
}

export async function runCineStudioCopilot(
  projectId: string,
  instruction: string
): Promise<{ project: CineStudioProject; summary: string } | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;

  const { updatedProject, summary } = await applyAiCopilotEditToProject({
    project,
    instruction,
  });

  // Invalidate old TTS buffers when narration lines changed significantly
  const oldTextMap = new Map(project.scenes.map((s) => [s.id, s.narrationText]));
  updatedProject.scenes = updatedProject.scenes.map((sc) => {
    if (oldTextMap.get(sc.id) !== sc.narrationText) {
      return {
        ...sc,
        narrationAudioFile: undefined,
        narrationAudioUrl: undefined,
        wordTimestamps: [],
      };
    }
    return sc;
  });

  projectsMap.set(projectId, updatedProject);
  await persistProjectToDisk(updatedProject);
  broadcastProjectUpdate(updatedProject);
  return { project: updatedProject, summary };
}

export async function cancelCineStudioRender(projectId: string): Promise<CineStudioProject | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  const ctrl = activeControllers.get(projectId);
  if (ctrl) {
    ctrl.abort();
    activeControllers.delete(projectId);
  }
  project.status = 'cancelled';
  project.statusMessage = 'Renderizado cancelado por el usuario';
  project.updatedAt = Date.now();
  await persistProjectToDisk(project);
  broadcastProjectUpdate(project);
  return project;
}

export async function deleteCineStudioProject(projectId: string): Promise<boolean> {
  if (!isValidCineStudioProjectId(projectId)) return false;
  const ctrl = activeControllers.get(projectId);
  if (ctrl) {
    ctrl.abort();
    activeControllers.delete(projectId);
  }
  internalSourcePaths.delete(projectId);
  const existed = projectsMap.delete(projectId);
  const dir = getCineStudioProjectDir(projectId);
  const dirExisted = fs.existsSync(dir);
  await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
  return existed || dirExisted;
}

export async function startCineStudioProjectRender(
  projectId: string
): Promise<CineStudioProject | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  if (project.status === 'rendering') return project;
  if (project.scenes.length === 0) {
    throw new Error('El proyecto no tiene escenas en la línea de tiempo');
  }

  const prevCtrl = activeControllers.get(projectId);
  if (prevCtrl) prevCtrl.abort();
  const controller = new AbortController();
  activeControllers.set(projectId, controller);

  project.status = 'rendering';
  project.progressPct = 5;
  project.error = undefined;
  project.statusMessage = 'Preparando pistas de vídeo, voz y color...';
  project.updatedAt = Date.now();
  await persistProjectToDisk(project);
  broadcastProjectUpdate(project);

  void executeRenderPipeline(project, controller.signal)
    .catch((err) => {
      logger.warn({ projectId, err: (err as Error)?.message }, 'cinestudio_render_pipeline_error');
    })
    .finally(() => {
      if (activeControllers.get(projectId) === controller) {
        activeControllers.delete(projectId);
      }
    });

  return project;
}

async function executeRenderPipeline(
  project: CineStudioProject,
  signal: AbortSignal
): Promise<void> {
  const dir = getCineStudioProjectDir(project.id);
  const workDir = path.join(dir, `work_${Date.now()}`);
  await fs.promises.mkdir(workDir, { recursive: true });

  try {
    const resolved = await resolveWorkingSourceCandidate({ project });
    if (!resolved.candidate) {
      throw new Error('La fuente de vídeo no está disponible en este momento');
    }

    // Step 1: Ensure fresh TTS audio for every narrated scene lacking a valid audio file
    if (project.narrationEnabled && project.narrativeStyle !== 'no_narrator') {
      project.progressPct = 12;
      project.statusMessage = 'Sincronizando pistas de locución neural...';
      broadcastProjectUpdate(project);

      for (const sc of project.scenes) {
        if (signal.aborted) throw new Error('Cancelado');
        if (sc.keepOriginalDialogue) continue;
        if (!sc.narrationAudioFile || !fs.existsSync(sc.narrationAudioFile)) {
          const tts = await synthesizeNarrationWithTimestamps({
            text: sc.narrationText,
            voiceId: project.voiceId,
            voiceProvider: project.voiceProvider,
            voiceRate: project.voiceRate,
            preferLang: project.preferLang,
            outputDir: dir,
            fileStem: `tts_${sc.id}_${Date.now().toString(36)}`,
            signal,
          }).catch(() => null);
          if (tts?.ok && tts.audioPath) {
            const fname = path.basename(tts.audioPath);
            sc.narrationAudioFile = tts.audioPath;
            sc.narrationAudioUrl = `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files/${encodeURIComponent(fname)}`;
            sc.narrationDurationSec = tts.durationSec;
            sc.wordTimestamps = tts.wordTimestamps;
          }
        }
      }
    }

    // Step 2: Optional Intro Card
    const renderedScenePaths: Array<{ scene: CineStudioSceneClip; mp4Path: string; durationSec: number }> = [];
    let introMp4Path: string | null = null;
    let introDurationSec = 0;

    if (project.introCardEnabled) {
      const candidateIntro = path.join(workDir, 'intro_card.mp4');
      const okIntro = await renderIntroCardMp4({
        title: project.title,
        year: project.year,
        targetDurationMin: project.targetDurationMin,
        aspectRatio: project.aspectRatio,
        resolution: project.resolution,
        outputPath: candidateIntro,
        signal,
      });
      if (okIntro) {
        introMp4Path = candidateIntro;
        introDurationSec = (await probeClipDurationSec(candidateIntro)) || 2.4;
      }
    }

    // Step 3: Render individual scene clips cleanly
    let activeCand = resolved.candidate;
    let activeHls = resolved.hlsTimeline;

    for (let i = 0; i < project.scenes.length; i += 1) {
      if (signal.aborted) throw new Error('Cancelado');
      const sc = project.scenes[i];
      const outPath = path.join(workDir, `rendered_${sc.id}_${i}.mp4`);

      project.progressPct = 18 + Math.round(((i + 0.3) / project.scenes.length) * 44);
      project.statusMessage = `Renderizando escena ${i + 1}/${project.scenes.length} (${sc.actTitle})...`;
      broadcastProjectUpdate(project);

      let result = await renderCineStudioSceneClip({
        sourceUrl: activeCand.streamUrl,
        headersArgs: activeCand.headersArgs,
        hlsTimeline: activeHls,
        scene: sc,
        project,
        workDir,
        outputPath: outPath,
        signal,
      }).catch((e) => ({
        ok: false,
        spec: null,
        durationSec: 0,
        errorReason: (e as Error)?.message || 'error inesperado',
      }));

      // Failover: re-resolve movie source with all mirrors if stream link expired mid-render
      if (!result.ok && resolved.sourceKind !== 'synthetic') {
        const refreshed = await resolveWorkingSourceCandidate({ project, forceAllMirrors: true });
        if (refreshed.candidate) {
          activeCand = refreshed.candidate;
          activeHls = refreshed.hlsTimeline;
          result = await renderCineStudioSceneClip({
            sourceUrl: activeCand.streamUrl,
            headersArgs: activeCand.headersArgs,
            hlsTimeline: activeHls,
            scene: sc,
            project,
            workDir,
            outputPath: outPath,
            signal,
          }).catch((e) => ({
            ok: false,
            spec: null,
            durationSec: 0,
            errorReason: (e as Error)?.message || 'error en reintento',
          }));
        }
      }

      if (!result.ok) {
        throw new Error(`No se pudo renderizar la escena ${i + 1} (${sc.actTitle}): ${result.errorReason || 'fallo de codificación'}`);
      }

      renderedScenePaths.push({
        scene: sc,
        mp4Path: outPath,
        durationSec: result.durationSec,
      });
    }

    // Step 4: Build full timeline SRT + ASS subtitle exports + Chapter markers
    const fullCues: AssCueInput[] = [];
    const chapters: Array<{ title: string; startSec: number; endSec: number }> = [];
    let timelineCursor = introDurationSec;

    const actBounds = new Map<number, { title: string; startSec: number; endSec: number }>();
    for (const item of renderedScenePaths) {
      const scStart = timelineCursor;
      const scEnd = timelineCursor + item.durationSec;

      if (
        item.scene.wordTimestamps &&
        item.scene.wordTimestamps.length > 0 &&
        !item.scene.keepOriginalDialogue
      ) {
        fullCues.push(...chunkWordsForDynamicCaptions(item.scene.wordTimestamps, scStart + 0.08, 4));
      } else if (item.scene.subtitleText || item.scene.narrationText) {
        fullCues.push({
          startSec: scStart + 0.25,
          endSec: Math.max(scStart + 1.5, scEnd - 0.25),
          text: item.scene.subtitleText || item.scene.narrationText,
        });
      }

      const prevAct = actBounds.get(item.scene.partIndex);
      if (!prevAct) {
        actBounds.set(item.scene.partIndex, {
          title: item.scene.actTitle,
          startSec: scStart,
          endSec: scEnd,
        });
      } else {
        prevAct.endSec = scEnd;
      }

      timelineCursor = scEnd;
    }

    for (const [, bound] of Array.from(actBounds.entries()).sort((a, b) => a[0] - b[0])) {
      chapters.push(bound);
    }

    const srtContent = buildSrtDocument(fullCues);
    const assContent = buildAssSubtitleDocument({
      cues: fullCues,
      preset: project.subtitlePreset === 'none' ? 'cinema_minimal' : project.subtitlePreset,
      width: project.aspectRatio === '9:16' ? 720 : 1280,
      height: project.aspectRatio === '9:16' ? 1280 : 720,
    });
    if (srtContent) {
      await fs.promises.writeFile(path.join(dir, 'subtitles.srt'), srtContent, 'utf8');
    }
    if (assContent) {
      await fs.promises.writeFile(path.join(dir, 'subtitles.ass'), assContent, 'utf8');
    }

    // Step 5: Adaptive music bed + Master MP4 stitch + Integrity Gate
    project.progressPct = 70;
    project.statusMessage = 'Mezclando banda sonora adaptativa y capítulos MP4...';
    broadcastProjectUpdate(project);

    const totalMasterDur = Math.max(5, timelineCursor);
    const musicPath = path.join(workDir, 'music_bed.m4a');
    const hasMusic = await generateAdaptiveMusicBed({
      mood: project.musicMood,
      durationSec: totalMasterDur + 2,
      outputPath: musicPath,
      signal,
    });

    const masterClips = [
      ...(introMp4Path ? [introMp4Path] : []),
      ...renderedScenePaths.map((r) => r.mp4Path),
    ];

    const masterPath = path.join(dir, 'master.mp4');
    await concatNormalizedClipsWithMusicAndChapters({
      clipPaths: masterClips,
      outputPath: masterPath,
      workDir,
      musicBedPath: hasMusic ? musicPath : null,
      musicVolume: project.musicVolume,
      chapters,
      signal,
    });

    const masterIntegrity = await verifyRenderedMp4Integrity(masterPath, 2);
    if (!masterIntegrity.ok) {
      throw new Error(`Integrity gate rechazó el master.mp4 (${masterIntegrity.reason})`);
    }
    const masterSha256 = await computeFileSha256(masterPath);

    // Step 6: Individual downloadable Acts (Parte 1..N)
    project.progressPct = 82;
    project.statusMessage = 'Exportando actos individuales y portada HD...';
    broadcastProjectUpdate(project);

    const safeBase =
      project.title.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 32) || 'pelicula';
    const partOutputs: CineStudioRenderedPartOutput[] = [];
    for (let p = 0; p < project.partCount; p += 1) {
      const partScenes = renderedScenePaths.filter((r) => r.scene.partIndex === p);
      if (partScenes.length === 0) continue;
      const partKey = `part-${p + 1}`;
      const partPath = path.join(dir, `${partKey}.mp4`);
      await concatNormalizedClipsWithMusicAndChapters({
        clipPaths: partScenes.map((s) => s.mp4Path),
        outputPath: partPath,
        workDir,
        musicBedPath: hasMusic ? musicPath : null,
        musicVolume: project.musicVolume,
        signal,
      });
      const pCheck = await verifyRenderedMp4Integrity(partPath, 1.5);
      if (pCheck.ok) {
        partOutputs.push({
          partIndex: p,
          partKey,
          actTitle: partScenes[0].scene.actTitle,
          durationSec: pCheck.durationSec,
          sizeBytes: pCheck.sizeBytes,
          fileName: `${safeBase}_parte_${p + 1}.mp4`,
          videoUrl: `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files/${encodeURIComponent(`${partKey}.mp4`)}`,
        });
      }
    }

    // Step 7: Thumbnail JPG
    const thumbPath = path.join(dir, 'thumbnail.jpg');
    const hasThumb = await generateThumbnailFromMp4({
      mp4Path: masterPath,
      outputJpgPath: thumbPath,
      titleText: project.title,
      signal,
    });

    // Step 8: Optional Dual 9:16 Vertical Auto-Reframe Version
    let verticalUrl: string | undefined;
    let verticalFileName: string | undefined;
    let verticalSizeBytes: number | undefined;
    if (project.exportDualVertical && project.aspectRatio !== '9:16') {
      project.progressPct = 90;
      project.statusMessage = 'Generando versión vertical 9:16 (TikTok / Reels)...';
      await persistProjectToDisk(project);
      broadcastProjectUpdate(project);

      const vertMasterPath = path.join(dir, 'vertical_9_16.mp4');
      const vf =
        project.reframeMode === 'smart_pan'
          ? `[0:v]scale=720:1280:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=720:1280:(iw-720)*0.5:(ih-1280)/2,setsar=1[vout]`
          : `[0:v]split=2[bg][fg];[bg]scale=144:256:force_original_aspect_ratio=increase,crop=144:256,boxblur=6:1,eq=brightness=-0.22,scale=720:1280:flags=fast_bilinear,setsar=1[bgblur];[fg]scale=720:-2:force_original_aspect_ratio=decrease:flags=fast_bilinear,setsar=1[fgsc];[bgblur][fgsc]overlay=(W-w)/2:(H-h)/2,setsar=1[vout]`;

      await runFfmpegClipRender(
        [
          '-y',
          '-threads',
          '0',
          '-i',
          masterPath,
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
          '-crf',
          '22',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'copy',
          '-movflags',
          '+faststart',
          vertMasterPath,
        ],
        120_000,
        { signal }
      ).catch(() => {});

      const vCheck = await verifyRenderedMp4Integrity(vertMasterPath, 2);
      if (vCheck.ok) {
        verticalUrl = `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files/vertical_9_16.mp4`;
        verticalFileName = `${safeBase}_vertical_9_16.mp4`;
        verticalSizeBytes = vCheck.sizeBytes;
      }
    }

    const baseFileUrl = `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files`;
    project.outputs = {
      ...project.outputs,
      masterFileName: `${safeBase}_resumen_${project.targetDurationMin}min.mp4`,
      masterUrl: `${baseFileUrl}/master.mp4`,
      masterDurationSec: masterIntegrity.durationSec,
      masterSizeBytes: masterIntegrity.sizeBytes,
      masterSha256,
      verticalMasterUrl: verticalUrl,
      verticalFileName,
      verticalSizeBytes,
      thumbnailUrl: hasThumb ? `${baseFileUrl}/thumbnail.jpg` : undefined,
      srtUrl: srtContent ? `${baseFileUrl}/subtitles.srt` : undefined,
      assUrl: assContent ? `${baseFileUrl}/subtitles.ass` : undefined,
      zipUrl: `/api/cinestudio/projects/${encodeURIComponent(project.id)}/pack.zip`,
      parts: partOutputs,
    };

    project.status = 'completed';
    project.progressPct = 100;
    project.statusMessage = '¡Exportación completa verificada y lista para descargar!';
    project.updatedAt = Date.now();
    await persistProjectToDisk(project);
    broadcastProjectUpdate(project);
  } catch (err) {
    if (signal.aborted) {
      project.status = 'cancelled';
      project.statusMessage = 'Renderizado cancelado';
    } else {
      project.status = 'failed';
      project.error = (err as Error)?.message || 'Error exportando el vídeo';
      project.statusMessage = project.error;
    }
    project.updatedAt = Date.now();
    await persistProjectToDisk(project).catch(() => {});
    broadcastProjectUpdate(project);
  } finally {
    await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function buildCineStudioProjectZip(projectId: string): Promise<{
  buffer: Buffer;
  fileName: string;
} | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  const dir = getCineStudioProjectDir(projectId);
  const buffer = await buildCineStudioZipBuffer({ project, projectDir: dir });
  const safeBase =
    project.title.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 32) || 'pelicula';
  return {
    buffer,
    fileName: `RiffanCineStudio_${safeBase}.zip`,
  };
}
