import { isAllowedCineStudioProvider, priority as studioPriority } from './cineStudioV4/sourcePriority.ts';
import crypto from 'crypto';
import { DEFAULT_CINESTUDIO_CONTENT_PLAN } from '../../shared/cineStudioViralStudio.ts';
import {
  resolveClipDialogueCaptionCues,
  transcribeNarrationAudioWithWhisper,
} from './cineStudioWhisperService.ts';
import { isMeaningfulSubtitleText, normalizeWhisperLanguageCode, secToMs } from './whisperHttpService.ts';
import {
  DEFAULT_HOOK_SOUND_ID,
  isValidHookSoundId,
  normalizeHookSoundId,
} from '../../shared/cineStudioHookSounds.ts';
import { normalizeMotionLayers } from '../../shared/studioMotionLayers.ts';
import { normalizeSceneKaraokeWordTimings } from '../../shared/studioCaptionMotion.ts';
import { parseExternalRecapScriptJson } from '../../shared/studioChatPrompt.ts';
import {
  buildScriptValidationReport,
  normalizeCameraModeV2,
  optimizeRepeatedCameraModes,
  type CineStudioV2Framing,
} from '../../shared/cineStudioV2.ts';
import {
  buildCineStudioV3RepairPrompt,
  CINESTUDIO_V3_EXPORT_PROFILES,
  normalizeRefPackProfile,
  resolveFocusCenterX,
  validateCineStudioV3Script,
  type CineStudioV3RefPackManifest,
  type CineStudioV3RefPackProfile,
  type CineStudioV3RefPackVolume,
} from '../../shared/cineStudioV3.ts';
import { reconcilePartDurationsToMinimum } from '../../shared/cineStudioDurationReconciler.ts';
import {
  buildInitialPartRenderProgress,
  buildInitialViralClipRenderProgress,
  classifyNarrationOverflow,
  updatePartProgressEntry,
  updateViralClipProgressEntry,
  validateProjectForRender,
  type CineStudioExportBlockCode,
} from '../../shared/cineStudioExportGuard.ts';
import {
  extractSafeTmdbId,
  formatCineStudioSourceFailureReason,
  isStrictTitleYearMatch,
  normalizePreferLangCode,
  type CineStudioSourceFailureCode,
  type CineStudioSourceOption,
} from '../../shared/cineStudioSourceResolver.ts';
import {
  applySrtOffsetAndDrift,
  generateReferencePackV3,
  parseSrtToCuesMs,
  previewSrtAlignmentCheckpoints,
  resolveSafeRefPackArtifactPath,
  type GeneratedReferencePackV3Result,
} from './cineStudioReferencePackService.ts';
import { isLocalFilesystemPath, lookupCachedLocalMediaAsset } from './cineStudioMediaCacheService.ts';
import {
  extractSelectiveSegmentPreviews,
  probeLightweightMovieMetadata,
  type LightweightMovieMetadata,
  type SelectivePreviewSegmentResult,
} from './cineStudioLightweightService.ts';
import { editorialCandidates, editorialClipDuration } from './cineStudioEditorialPlan.ts';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  defaultVoiceForLang,
  normalizeDubbingVariant,
  resolveVoiceVariant,
  type AnalyzeCineStudioInput,
  type CineStudioAiAssistAction,
  type CineStudioAiAssistResult,
  type CineStudioAntiCopyrightConfig,
  type CineStudioAspectRatio,
  type CineStudioColorGrade,
  type CineStudioDubbingVariant,
  type CineStudioEndingMode,
  type CineStudioErrorReport,
  type CineStudioErrorReportIssue,
  type CineStudioExportProfile,
  type CineStudioMusicMood,
  type CineStudioNarrativeStyle,
  type CineStudioPartBannerStyle,
  type CineStudioPostRenderPartQc,
  type CineStudioProject,
  type CineStudioReframeMode,
  type CineStudioRenderedPartOutput,
  type CineStudioRenderedViralClipOutput,
  type CineStudioResolution,
  type CineStudioSceneCandidate,
  type CineStudioSceneClip,
  type CineStudioSubtitlePreset,
  type CineStudioViralAudioMode,
  type CineStudioViralClip,
  type CineStudioViralTemplate,
  type CineStudioVoiceProvider,
} from '../../shared/cineStudioTypes.ts';
import {
  calibrateSrtAgainstVideoAudio,
  decodeSrtBufferSafe,
  parseSrtCuesRobust,
  snapClipBoundaryToSilenceValley,
  srtTimeToVideoSec,
} from './srtAutoCalibrationService.ts';
import {
  buildDeterministicSceneIdeas,
  buildDeterministicShotPrompt,
  buildDeterministicSynopsis,
  runCineStudioAiToolAction,
} from './cineStudioDeterministicHelpers.ts';
import { ENV } from '../config/env.ts';
import { logger } from '../utils/logger.ts';
import { emotionToProsody, synthesizeEdgeNeuralMp3 } from './neuralEdgeTts.ts';
import { normalizeTextForTts } from './ttsPronunciation.ts';
import { validateSafeOutboundUrl } from '../utils/ssrfGuard.ts';
import {fetchMoviePlotContext,boundedImportedText} from './studioMovieContext.ts';
import {
  type ClipVideoSpec,
  probeClipDurationSec,
  runFfmpegClipRender,
  sanitizeClipText,
} from './clipFfmpegRenderer.ts';
import {
  analyzeMovieWithGeminiVisionAndScript,
  applyAiCopilotEditToProject,
  type AssCueInput,
  buildAssSubtitleDocument,
  buildCineStudioZipBuffer,
  type CineStudioConcatSfxEvent,
  createCineStudioZipStream,
  buildSrtDocument,
  censorSubtitleForTikTok,
  chunkWordsForDynamicCaptions,
  computeFileSha256,
  concatNormalizedClipsWithMusicAndChapters,
  detectSceneBoundariesAndSampleFrames,
  estimateWordTimestampsProportional,
  extractCoverFrameWithBannerPng,
  extractEmbeddedSubtitlesFromSource,
  generateAdaptiveMusicBed,
  generateReferencePackZip,
  generateThumbnailFromMp4,
  type HlsSegmentCache,
  inspectMediaSourceWithFfprobe,
  type ParsedSubtitleLine,
  parseSrtOrVttText,
  prefetchHlsSegmentsForScene,
  renderCineStudioSceneClip,
  renderIntroCardMp4,
  renderViralClipStandalone,
  runTechnicalPartQc,
  snapClipWindowToSrtCues,
  synthesizeNarrationWithTimestamps,
  verifyRenderedMp4Integrity,
} from './cineStudioEngine.ts';
import {
  buildStreamCandidateFromUrl,
  getLocalOrigin,
  type HlsMovieTimeline,
  parseHlsMovieTimeline,
  probeRecapStreamCandidateHealth,
  type ResolvedRecapStreamCandidate,
  resolveMovieStreamCandidatesDetailed,
} from './movieRecapService.ts';
import {
  acquireJobLease,
  cineStudioHeavyJobSemaphore,
  enqueuePersistedRefPackJob,
  readPersistedRefPackJobSync,
  renewJobLease,
  requestCancelPersistedRefPackJob,
  savePersistedRefPackJob,
  type PersistedRefPackJobRecord,
} from './cineStudioJobQueueService.ts';
import type { ReferencePackProgressDetails } from './cineStudioReferencePackService.ts';

import { onPostgresReady } from '../db/postgresClient.ts';
import {
  isRedisReady,
  redisAcquireLock,
  redisExtendLock,
  redisReleaseLock,
  redisSetJson,
  type DistributedLockHandle,
} from '../db/redisClient.ts';
import {
  deleteCineStudioProjectFromPostgres,
  loadCineStudioProjectsFromPostgres,
  upsertCineStudioProjectInPostgres,
} from '../db/repositories.ts';

const CINE_STUDIO_ROOT = process.env.VITEST
  ? path.resolve(os.tmpdir(), 'riffantv-cinestudio')
  : path.resolve(ENV.dataDir, 'cinestudio');
const MAX_PROJECTS = 16;
const CINE_RENDER_LOCK_KEY = 'lock:cinepro:render';
const CINE_RENDER_QUEUE_STATE_KEY = 'cinepro:render-queue:state';
const CINE_RENDER_LOCK_TTL_MS = 15 * 60 * 1000;

const projectsMap = new Map<string, CineStudioProject>();
const activeControllers = new Map<string, AbortController>();
const internalSourcePaths = new Map<string, string>();
const streamSubscribers = new Map<string, Set<(project: CineStudioProject) => void>>();
const RESOLVED_SOURCE_CACHE_TTL_MS = 5 * 60_000;
export interface ResolvedWorkingSourceResult {
  candidate: ResolvedRecapStreamCandidate | null;
  hlsTimeline: HlsMovieTimeline | null;
  probedDurationSec: number | null;
  sourceKind: 'hls' | 'mp4' | 'synthetic' | 'unknown';
  availableSources: CineStudioSourceOption[];
  failureCode?: CineStudioSourceFailureCode;
  failureReason?: string;
  unreleased?: boolean;
  releaseDate?: string;
  triedLanguages: string[];
  triedServersCount: number;
}

const MAX_RESOLVED_SOURCE_CACHE_ENTRIES = 200;

const resolvedSourceCache = new Map<
  string,
  {
    expiresAt: number;
    value: ResolvedWorkingSourceResult;
  }
>();

function setResolvedSourceCache(
  key: string,
  entry: { expiresAt: number; value: ResolvedWorkingSourceResult }
): void {
  const now = Date.now();
  if (resolvedSourceCache.has(key)) {
    resolvedSourceCache.delete(key);
  }
  resolvedSourceCache.set(key, entry);
  if (resolvedSourceCache.size > MAX_RESOLVED_SOURCE_CACHE_ENTRIES) {
    for (const [k, v] of resolvedSourceCache.entries()) {
      if (v.expiresAt <= now) {
        resolvedSourceCache.delete(k);
      }
    }
    while (resolvedSourceCache.size > MAX_RESOLVED_SOURCE_CACHE_ENTRIES) {
      const oldestKey = resolvedSourceCache.keys().next().value;
      if (!oldestKey) break;
      resolvedSourceCache.delete(oldestKey);
    }
  }
}

interface QueuedCineRender {
  projectId: string;
  controller: AbortController;
  onlyPartNumber?: number;
  renderScope?: 'parts' | 'viral_clips' | 'all';
}

interface RefPackJobState {
  status: 'idle' | 'queued' | 'generating' | 'completed' | 'incomplete' | 'cancelled' | 'failed';
  phase?: ReferencePackProgressDetails['phase'] | 'queued' | 'done';
  progressPct: number;
  message: string;
  controller?: AbortController;
  error?: string;
  elapsedMs?: number;
  processedUpToMs?: number;
  totalDurationMs?: number;
  validFramesCount?: number;
  provisionalCoveragePct?: number;
  failedBlocksCount?: number;
  speedX?: number | null;
  etaSec?: number | null;
  cacheStatus?: 'cold' | 'warm' | 'unknown';
  phaseTimingsMs?: Record<string, number>;
  qualityGatePassed?: boolean;
  qualityGateStatus?: 'ready' | 'incomplete' | 'failed';
  qualityGateReasons?: string[];
  diagnosticZipUrl?: string;
  hasResumableCheckpoint?: boolean;
  updatedAt: number;
}

const pendingRenderQueue: QueuedCineRender[] = [];
const refPackJobs = new Map<string, RefPackJobState>();
let activeRenderCount = 0;
let lastRenderLockBackend: 'redis' | 'memory' = 'memory';
let postgresProjectsHydrated = false;

const ALLOWLIST_EXACT_FILES = new Set([
  'master.mp4',
  'vertical_9_16.mp4',
  'subtitles.srt',
  'subtitles.ass',
  'thumbnail.jpg',
  'qa_report.json',
  'error_report.json',
  'original_script.json',
  'optimized_script_v2.json',
  'optimized_script_v3.json',
  'sync_check_early.mp4',
  'sync_check_late.mp4',
]);

export function isValidCineStudioProjectId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{4,80}$/.test(String(id || ''));
}

export function isAllowedCineStudioFileKey(fileKey: string): boolean {
  const clean = String(fileKey || '').trim();
  if (!clean) return false;
  if (ALLOWLIST_EXACT_FILES.has(clean)) return true;
  if (/^part-([1-9]|1\d|20)\.mp4$/.test(clean)) return true;
  if (/^part-([1-9]|1\d|20)-hookb\.mp4$/.test(clean)) return true;
  if (/^viral-clip-([1-9]|1\d|20)\.mp4$/.test(clean)) return true;
  if (/^cover-part-([1-9]|1\d|20)\.png$/.test(clean)) return true;
  if (/^tts_[a-zA-Z0-9_-]{1,64}\.(mp3|wav)$/.test(clean)) return true;
  return false;
}

function resolveUniqueViralClipSlot(
  rawRank: unknown,
  fallbackIdx: number,
  usedSlots: Set<number>
): { rank: 1 | 2 | 3 | 4 | 5; fileSlot: number } {
  const numericRank =
    typeof rawRank === 'number' && Number.isInteger(rawRank) && rawRank >= 1 && rawRank <= 5
      ? rawRank
      : Math.min(5, Math.max(1, fallbackIdx + 1));
  const preferredSlot =
    typeof rawRank === 'number' && Number.isInteger(rawRank) && rawRank >= 1 && rawRank <= 20
      ? rawRank
      : fallbackIdx + 1;
  let fileSlot = preferredSlot;
  while (usedSlots.has(fileSlot) && fileSlot < 20) {
    fileSlot += 1;
  }
  usedSlots.add(fileSlot);
  return {
    rank: numericRank as 1 | 2 | 3 | 4 | 5,
    fileSlot,
  };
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
  if (!process.env.VITEST) {
    void upsertCineStudioProjectInPostgres(project, dir).catch((err) => {
      logger.warn({ projectId: project.id, err: (err as Error)?.message }, 'cinestudio_pg_upsert_failed');
    });
  }
}

function resolveEffectiveCineLockBackend(): 'redis' | 'memory' {
  if (activeRenderCount > 0) return lastRenderLockBackend;
  return isRedisReady() ? 'redis' : 'memory';
}

async function publishCineRenderQueueState(): Promise<void> {
  if (process.env.VITEST) return;
  await redisSetJson(
    CINE_RENDER_QUEUE_STATE_KEY,
    {
      activeRenders: activeRenderCount,
      queuedProjectIds: pendingRenderQueue.map((item) => item.projectId),
      maxConcurrentRenders: ENV.cineMaxConcurrentRenders,
      lockBackend: resolveEffectiveCineLockBackend(),
      updatedAt: Date.now(),
    },
    180
  ).catch(() => {});
}

export function getCineStudioRuntimeSummary(): {
  totalProjects: number;
  rendering: number;
  analyzing: number;
  queued: number;
  completed: number;
  failed: number;
  maxConcurrentRenders: number;
  lockBackend: 'redis' | 'memory';
} {
  let rendering = 0;
  let analyzing = 0;
  let completed = 0;
  let failed = 0;
  for (const project of projectsMap.values()) {
    if (project.status === 'rendering') rendering += 1;
    else if (project.status === 'analyzing') analyzing += 1;
    else if (project.status === 'completed') completed += 1;
    else if (project.status === 'failed') failed += 1;
  }
  return {
    totalProjects: projectsMap.size,
    rendering: Math.max(rendering, activeRenderCount),
    analyzing,
    queued: pendingRenderQueue.length,
    completed,
    failed,
    maxConcurrentRenders: ENV.cineMaxConcurrentRenders,
    lockBackend: resolveEffectiveCineLockBackend(),
  };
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

async function hydrateProjectsFromPostgresOnce(): Promise<void> {
  if (postgresProjectsHydrated || process.env.VITEST) return;
  const rows = await loadCineStudioProjectsFromPostgres(MAX_PROJECTS * 2).catch(() => null);
  if (!rows) return;
  postgresProjectsHydrated = true;
  for (const parsed of rows) {
    if (!parsed || !isValidCineStudioProjectId(parsed.id)) continue;
    const existing = projectsMap.get(parsed.id);
    if (existing && existing.updatedAt >= parsed.updatedAt) continue;
    if (parsed.status === 'rendering' || parsed.status === 'analyzing') {
      parsed.status = parsed.scenes?.length ? 'ready' : 'failed';
      parsed.statusMessage = parsed.scenes?.length ? 'Listo para editar o exportar' : 'El análisis se interrumpió al reiniciar el servidor. Vuelve a analizar la película.';
      if(parsed.status==='failed')parsed.error=parsed.statusMessage;
    }
    reconcileProjectOutputsOnDisk(parsed);
    projectsMap.set(parsed.id, parsed);
  }
}

onPostgresReady(() => {
  void hydrateProjectsFromPostgresOnce().catch(() => {});
});

async function loadProjectsFromDiskOnce(): Promise<void> {
  if (!postgresProjectsHydrated) {
    await hydrateProjectsFromPostgresOnce();
  }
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
        // Keep edits and footage from older projects, but hide retired provider metadata.
        if (parsed.aiEngineMeta && !['gemini', 'deterministic'].includes(parsed.aiEngineMeta.engine)) {
          delete parsed.aiEngineMeta;
        }
        if (parsed.status === 'rendering' || parsed.status === 'analyzing') {
          parsed.status = parsed.scenes?.length ? 'ready' : 'failed';
          parsed.statusMessage = parsed.scenes?.length ? 'Listo para editar o exportar' : 'El análisis se interrumpió al reiniciar el servidor. Vuelve a analizar la película.';
          if(parsed.status==='failed')parsed.error=parsed.statusMessage;
        }
        reconcileProjectOutputsOnDisk(parsed);
        projectsMap.set(parsed.id, parsed);
      }
    } catch {
      // ignore corrupt project files
    }
  }
}


function normalizePartCount(raw: unknown): 1 | 2 | 3 | 4 | 5 | 6 {
  const n = Number(raw);
  if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5 || n === 6) return n;
  return 5;
}

function normalizeTargetDurationMin(raw: unknown): 1 | 2 | 3 | 4 | 5 | 6 | 10 {
  const n = Number(raw);
  if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5 || n === 6 || n === 10) return n;
  return 6;
}

function normalizeAspectRatio(raw: unknown): CineStudioAspectRatio {
  if (raw === '16:9' || raw === '1:1' || raw === '9:16') return raw;
  return '9:16';
}

function normalizePartBannerStyle(raw: unknown): CineStudioPartBannerStyle {
  if (
    raw === 'top_bar_part_badge' ||
    raw === 'white_pov_header' ||
    raw === 'center_bio_cta' ||
    raw === 'floating_pill' ||
    raw === 'purple_cow_dots' ||
    raw === 'none'
  ) {
    return raw;
  }
  return 'top_bar_part_badge';
}

function normalizeViralTemplate(raw: unknown): CineStudioViralTemplate {
  if (
    raw === 'part_series_original' ||
    raw === 'pov_rhythm_edit' ||
    raw === 'flash_1word_cliffhanger' ||
    raw === 'sigma_bio_funnel' ||
    raw === 'dreamfilm_cold_open'
  ) {
    return raw;
  }
  return 'part_series_original';
}

function normalizeAntiCopyrightConfig(raw: unknown): CineStudioAntiCopyrightConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<CineStudioAntiCopyrightConfig>;
  return {
    dynamicZoom: obj.dynamicZoom !== undefined ? Boolean(obj.dynamicZoom) : true,
    subtleSpeedBoost: Boolean(obj.subtleSpeedBoost ?? false),
    horizontalFlip: Boolean(obj.horizontalFlip ?? false),
  };
}

function normalizeResolution(raw: unknown): CineStudioResolution {
  if (raw === '576p') return '576p';
  if (raw === '1080p' || raw === '1080x1920') return '1080p';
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
  return 'viral_fast';
}

function normalizeViralAudioMode(raw: unknown): CineStudioViralAudioMode {
  if (raw === 'original_only' || raw === 'guided_narration' || raw === 'interleaved_hybrid') {
    return raw;
  }
  return 'interleaved_hybrid';
}

function normalizeColorGrade(raw: unknown): CineStudioColorGrade {
  if (
    raw === 'none' ||
    raw === 'teal_orange' ||
    raw === 'dark_thriller' ||
    raw === 'vibrant_hdr' ||
    raw === 'retro_vhs' ||
    raw === 'topaz_4k_crisp'
  ) {
    return raw;
  }
  return 'topaz_4k_crisp';
}

function normalizeSubtitlePreset(raw: unknown): CineStudioSubtitlePreset {
  if (
    raw === 'viral_karaoke' ||
    raw === 'cinematic_bold' ||
    raw === 'cinema_minimal' ||
    raw === 'neon_pop' ||
    raw === 'bold_yellow' ||
    raw === 'kinetic_glow_center' ||
    raw === 'single_word_flash' ||
    raw === 'none'
  ) {
    return raw;
  }
  return 'viral_karaoke';
}

function normalizeReframeMode(raw: unknown): CineStudioReframeMode {
  if (raw === 'letterbox_blur') return 'letterbox_blur';
  if (raw === 'cinematic_hybrid') return 'cinematic_hybrid';
  if (raw === 'letterbox_black') return 'letterbox_black';
  if (raw === 'full_vertical') return 'full_vertical';
  if (raw === 'smart_pan') return 'smart_pan';
  return 'letterbox_blur';
}

function normalizeMusicMood(raw: unknown): CineStudioMusicMood {
  if (
    raw === 'none' ||
    raw === 'epic_tension' ||
    raw === 'dark_thriller' ||
    raw === 'emotional_drama' ||
    raw === 'epic_orchestral' ||
    raw === 'dark_tension' ||
    raw === 'action_synth' ||
    raw === 'emotional_piano'
  ) {
    return raw;
  }
  return 'none';
}

function mapReframeToV2Framing(mode?: CineStudioReframeMode): CineStudioV2Framing {
  if (mode === 'full_vertical') return 'full_vertical';
  if (mode === 'cinematic_hybrid') return 'cinematic_hybrid';
  if (mode === 'letterbox_blur') return 'blurred_background';
  if (mode === 'letterbox_black') return 'original_cinema';
  return 'smart_crop';
}

function normalizeVoiceProvider(raw: unknown): CineStudioVoiceProvider {
  if (raw === 'edge' || raw === 'gemini') return 'edge';
  return 'auto';
}

function isHlsCandidateUrl(url: string): boolean {
  return /\.m3u8(\?|$)|\/api\/hls-proxy/i.test(url);
}

export function isTrustedAppApiStreamUrl(rawUrl: string): boolean {
  const clean = String(rawUrl || '').trim();
  if (!clean) return false;
  if (clean.startsWith('/api/')) return true;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (!parsed.pathname.startsWith('/api/')) return false;
    const localOrigin = getLocalOrigin();
    if (localOrigin && parsed.origin === localOrigin) return true;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (host === '127.0.0.1' || host === 'localhost' || host === '::1') {
      const expectedPort = new URL(localOrigin).port || '3000';
      const actualPort = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
      return actualPort === expectedPort;
    }
    if (ENV.publicBaseUrl) {
      try {
        if (parsed.origin === new URL(ENV.publicBaseUrl).origin) return true;
      } catch {
        // ignore invalid configured publicBaseUrl
      }
    }
    return false;
  } catch {
    return false;
  }
}

export async function resolveWorkingSourceCandidate(opts: {
  project: Pick<
    CineStudioProject,
    | 'id'
    | 'title'
    | 'origTitle'
    | 'year'
    | 'tmdbId'
    | 'catalogId'
    | 'mediaType'
    | 'season'
    | 'episode'
    | 'preferLang'
    | 'movidyUrl'
    | 'gnulaUrl'
    | 'vestUrl'
    | 'directUrl'
  >;
  internalLocalFilePath?: string;
  ignoreInternalLocalPath?: boolean;
  forceAllMirrors?: boolean;
  singleLanguageOnly?: boolean;
  requireReportedLanguage?: boolean;
  includeAllSources?: boolean;
  excludeUrls?: Set<string>;
}): Promise<ResolvedWorkingSourceResult> {
  const localPath = opts.ignoreInternalLocalPath
    ? undefined
    : opts.internalLocalFilePath || internalSourcePaths.get(opts.project.id);
  const primaryLang = normalizePreferLangCode(opts.project.preferLang);
  if (localPath && fs.existsSync(localPath)) {
    return {
      candidate: {
        streamUrl: localPath,
        headersArgs: [],
        resolvedLang: primaryLang,
        label: 'Archivo local autorizado',
      },
      hlsTimeline: null,
      probedDurationSec: null,
      sourceKind: 'synthetic',
      availableSources: [
        {
          id: 'local_file',
          label: 'Archivo local autorizado',
          lang: primaryLang,
          streamUrl: localPath,
          healthy: true,
        },
      ],
      triedLanguages: [primaryLang],
      triedServersCount: 1,
    };
  }

  const cacheKey = opts.project.id;
  const canUseCache =
    !opts.forceAllMirrors &&
    (!opts.singleLanguageOnly || (opts.requireReportedLanguage && opts.project.id.startsWith('probe_'))) &&
    (!opts.excludeUrls || opts.excludeUrls.size === 0);
  if (canUseCache) {
    const cached = resolvedSourceCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now() && cached.value.candidate) {
      return cached.value;
    }
  }

  const excluded = opts.excludeUrls;
  const candidates: ResolvedRecapStreamCandidate[] = [];
  const availableSourcesMap = new Map<string, CineStudioSourceOption>();
  const triedLanguagesSet = new Set<string>([primaryLang]);
  let unreleased = false;
  let releaseDate: string | undefined;
  let upstreamError: string | undefined;
  let timedOut = false;
  let triedServersCount = 0;

  const registerSource = (opt: CineStudioSourceOption) => {
    const existing = availableSourcesMap.get(opt.streamUrl);
    if (!existing) {
      availableSourcesMap.set(opt.streamUrl, opt);
    } else if (existing.id === 'direct_selected' && opt.id !== 'direct_selected') {
      availableSourcesMap.set(opt.streamUrl, {
        ...existing,
        ...opt,
        sourceUrl: opt.sourceUrl ?? existing.sourceUrl,
        pageUrl: opt.pageUrl ?? existing.pageUrl,
        healthy: opt.healthy ?? existing.healthy,
      });
    } else if (opt.healthy !== undefined) {
      availableSourcesMap.set(opt.streamUrl, {
        ...existing,
        ...opt,
        sourceUrl: opt.sourceUrl ?? existing.sourceUrl,
        pageUrl: opt.pageUrl ?? existing.pageUrl,
      });
    } else if ((!existing.pageUrl && opt.pageUrl) || (!existing.sourceUrl && opt.sourceUrl)) {
      availableSourcesMap.set(opt.streamUrl, {
        ...existing,
        sourceUrl: existing.sourceUrl ?? opt.sourceUrl,
        pageUrl: existing.pageUrl ?? opt.pageUrl,
      });
    }
  };

  if (opts.project.directUrl && !opts.requireReportedLanguage) {
    const clean = opts.project.directUrl.trim();
    if (!excluded?.has(clean)) {
      let allowDirect = isTrustedAppApiStreamUrl(clean);
      if (!allowDirect && /^https?:\/\//i.test(clean)) {
        const check = await validateSafeOutboundUrl(clean).catch(() => ({ safe: false as const }));
        if (check.safe) allowDirect = true;
      }
      if (allowDirect) {
        const built = buildStreamCandidateFromUrl(clean, primaryLang, undefined, {
          trackId: 'direct_selected',
          label: `Servidor seleccionado (${primaryLang})`,
        });
        if (built && !excluded?.has(built.streamUrl)) {
          candidates.push(built);
          registerSource({
            id: built.trackId || 'direct_selected',
            label: built.label || `Servidor seleccionado (${primaryLang})`,
            lang: built.resolvedLang,
            streamUrl: built.streamUrl,
          });
        }
      }
    }
  }

  const fetchCandidatesDetailed = async (forceAll: boolean) => {
    const detailed = await resolveMovieStreamCandidatesDetailed({
      title: opts.project.title,
      origTitle: opts.project.origTitle,
      year: opts.project.year,
      tmdbId: extractSafeTmdbId(opts.project.tmdbId, opts.project.catalogId),
      catalogId: opts.project.catalogId,
      mediaType: opts.project.mediaType,
      season: opts.project.season,
      episode: opts.project.episode,
      preferLang: primaryLang,
      movidyUrl: opts.project.movidyUrl,
      gnulaUrl: opts.project.gnulaUrl,
      vestUrl: opts.project.vestUrl,
      directUrl: opts.project.directUrl,
      forceAllMirrors: forceAll,
      singleLanguageOnly: opts.singleLanguageOnly,
      requireReportedLanguage: opts.requireReportedLanguage,
      tryFallbackLanguages: !opts.singleLanguageOnly,
    }).catch(() => ({
      candidates: [] as ResolvedRecapStreamCandidate[],
      availableSources: [] as CineStudioSourceOption[],
      unreleased: false,
      releaseDate: undefined,
      upstreamError: undefined,
      triedLanguages: [primaryLang],
      timedOut: false,
    }));

    for (const l of detailed.triedLanguages) triedLanguagesSet.add(l);
    if (detailed.unreleased) {
      unreleased = true;
      if (detailed.releaseDate) releaseDate = detailed.releaseDate;
    }
    if (detailed.upstreamError && !upstreamError) {
      upstreamError = detailed.upstreamError;
    }
    if (detailed.timedOut) timedOut = true;
    detailed.candidates = detailed.candidates.filter((c) => isAllowedCineStudioProvider(c));
    detailed.availableSources = detailed.availableSources.filter((c) => isAllowedCineStudioProvider(c));
    if (opts.requireReportedLanguage) {
      detailed.candidates.sort((a, b) => studioPriority(a) - studioPriority(b));
      detailed.availableSources.sort((a, b) => studioPriority(a) - studioPriority(b));
    }
    for (const src of detailed.availableSources) {
      registerSource(src);
    }

    const allowed = excluded?.size
      ? detailed.candidates.filter((c) => !excluded.has(c.streamUrl))
      : detailed.candidates;
    return allowed;
  };

  if (candidates.length === 0 || opts.includeAllSources) {
    const resolvedList = await fetchCandidatesDetailed(Boolean(opts.forceAllMirrors));
    for (const c of resolvedList) {
      if (!candidates.some((ex) => ex.streamUrl === c.streamUrl)) {
        candidates.push(c);
      }
    }
  }

  const buildSuccessResult = (
    cand: ResolvedRecapStreamCandidate,
    hlsTimeline: HlsMovieTimeline | null,
    probedDurationSec: number | null,
    sourceKind: 'hls' | 'mp4'
  ): ResolvedWorkingSourceResult => {
    registerSource({
      id: cand.trackId || 'active_source',
      label:
        cand.label ||
        [cand.providerName || 'Servidor Cinema', cand.resolvedLang, cand.quality]
          .filter(Boolean)
          .join(' · '),
      providerId: cand.providerId,
      providerName: cand.providerName,
      lang: cand.resolvedLang,
      quality: cand.quality,
      streamUrl: cand.streamUrl,
      sourceUrl: cand.sourceUrl,
      pageUrl: cand.pageUrl,
      resolverType: cand.resolverType,
      healthy: true,
    });
    return {
      candidate: cand,
      hlsTimeline,
      probedDurationSec,
      sourceKind,
      availableSources: Array.from(availableSourcesMap.values()),
      triedLanguages: Array.from(triedLanguagesSet),
      triedServersCount,
    };
  };

  const probeList = async (list: ResolvedRecapStreamCandidate[]) => {
    for (const cand of list) {
      if (excluded?.has(cand.streamUrl)) continue;
      triedServersCount += 1;
      const isHls = isHlsCandidateUrl(cand.streamUrl);
      const probe = await probeRecapStreamCandidateHealth(cand).catch(() => ({
        healthy: false,
        hlsTimeline: null,
        durationSec: null,
      }));
      if (!probe.healthy) {
        const existing = availableSourcesMap.get(cand.streamUrl);
        if (existing) availableSourcesMap.set(cand.streamUrl, { ...existing, healthy: false });
        continue;
      }
      if (isHls && probe.hlsTimeline && probe.hlsTimeline.segments.length > 0) {
        return buildSuccessResult(cand, probe.hlsTimeline, probe.durationSec, 'hls');
      }
      return buildSuccessResult(
        cand,
        probe.hlsTimeline,
        probe.durationSec,
        isHls ? 'hls' : 'mp4'
      );
    }
    return null;
  };

  const healthyMatch = await probeList(candidates);
  if (healthyMatch) {
    if (canUseCache) {
      setResolvedSourceCache(cacheKey, {
        expiresAt: Date.now() + RESOLVED_SOURCE_CACHE_TTL_MS,
        value: healthyMatch,
      });
    }
    return healthyMatch;
  }

  // Fetch all fallback mirrors & compatible languages if initial pass had no healthy unexcluded match
  // (unless Cinema explicitly reported the movie is unreleased).
  if (!unreleased) {
    const fallbackList = await fetchCandidatesDetailed(true);
    const unseenFallback = fallbackList.filter(
      (fb) => !excluded?.has(fb.streamUrl) && !candidates.some((c) => c.streamUrl === fb.streamUrl)
    );
    if (unseenFallback.length > 0) {
      const fallbackMatch = await probeList(unseenFallback);
      if (fallbackMatch) {
        if (canUseCache) {
          setResolvedSourceCache(cacheKey, {
            expiresAt: Date.now() + RESOLVED_SOURCE_CACHE_TTL_MS,
            value: fallbackMatch,
          });
        }
        return fallbackMatch;
      }
      candidates.push(...unseenFallback);
    }
  }

  // Last-resort fallback for valid HLS playlists
  for (const cand of candidates) {
    if (excluded?.has(cand.streamUrl)) continue;
    if (isHlsCandidateUrl(cand.streamUrl)) {
      const tl = await parseHlsMovieTimeline(cand.streamUrl).catch(() => null);
      if (tl && tl.segments.length >= 4) {
        const result = buildSuccessResult(cand, tl, tl.totalDurationSec, 'hls');
        if (canUseCache) {
          setResolvedSourceCache(cacheKey, {
            expiresAt: Date.now() + RESOLVED_SOURCE_CACHE_TTL_MS,
            value: result,
          });
        }
        return result;
      }
    }
  }

  const triedLanguages = Array.from(triedLanguagesSet);
  const failureCode: CineStudioSourceFailureCode = unreleased
    ? 'unreleased'
    : triedServersCount > 0
      ? 'all_servers_unhealthy'
      : timedOut
        ? 'probe_timeout'
        : 'no_sources_found';
  const failureReason = formatCineStudioSourceFailureReason({
    failureCode,
    title: opts.project.title,
    year: opts.project.year,
    preferLang: primaryLang,
    upstreamError,
    unreleased,
    releaseDate,
    triedLanguages,
    triedServersCount,
  });

  return {
    candidate: null,
    hlsTimeline: null,
    probedDurationSec: null,
    sourceKind: 'unknown',
    availableSources: Array.from(availableSourcesMap.values()),
    failureCode,
    failureReason,
    unreleased,
    releaseDate,
    triedLanguages,
    triedServersCount,
  };
}

async function fetchTmdbMovieMetadataForCineStudio(opts: {
  title: string;
  origTitle?: string;
  year?: string;
  tmdbId?: number;
  mediaType?: 'movie' | 'tv';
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
  const kind = opts.mediaType === 'tv' ? 'tv' : 'movie';

  try {
    let targetId = opts.tmdbId && opts.tmdbId > 0 ? opts.tmdbId : 0;
    if (!targetId) {
      const queries = Array.from(
        new Set([opts.title, opts.origTitle].map((v) => String(v || '').trim()).filter(Boolean))
      );
      for (const q of queries) {
        const searchUrl = new URL(`https://api.themoviedb.org/3/search/${kind}`);
        searchUrl.searchParams.set('api_key', key);
        searchUrl.searchParams.set('language', tmdbLang);
        searchUrl.searchParams.set('query', q);
        if (opts.year && /^\d{4}$/.test(opts.year)) {
          searchUrl.searchParams.set(kind === 'tv' ? 'first_air_date_year' : 'year', opts.year);
        }
        const sr = await fetch(searchUrl.toString(), { signal: AbortSignal.timeout(3_200) });
        if (!sr.ok) continue;
        const sj = (await sr.json()) as {
          results?: Array<{
            id?: number;
            title?: string;
            name?: string;
            original_title?: string;
            original_name?: string;
            release_date?: string;
            first_air_date?: string;
            overview?: string;
            poster_path?: string;
          }>;
        };
        const hit = (sj.results || []).find(
          (row) =>
            Boolean(row?.id) &&
            isStrictTitleYearMatch({
              candidateTitle: row.title || row.name,
              candidateOriginalTitle: row.original_title || row.original_name,
              candidateReleaseDate: row.release_date || row.first_air_date,
              expectedTitle: opts.title,
              expectedOrigTitle: opts.origTitle,
              expectedYear: opts.year,
            })
        );
        if (hit?.id) {
          targetId = hit.id;
          break;
        }
      }
    }

    if (!targetId) return {};

    const detailUrl = new URL(`https://api.themoviedb.org/3/${kind}/${targetId}`);
    detailUrl.searchParams.set('api_key', key);
    detailUrl.searchParams.set('language', tmdbLang);
    const dr = await fetch(detailUrl.toString(), { signal: AbortSignal.timeout(3_200) });
    if (!dr.ok) return { tmdbId: targetId };
    const dj = (await dr.json()) as {
      id?: number;
      overview?: string;
      tagline?: string;
      runtime?: number;
      episode_run_time?: number[];
      poster_path?: string;
      genres?: Array<{ name?: string }>;
    };

    let overview = String(dj.overview || '').trim();
    let tagline = String(dj.tagline || '').trim();

    if (!overview && tmdbLang !== 'en-US') {
      const enUrl = new URL(`https://api.themoviedb.org/3/${kind}/${targetId}`);
      enUrl.searchParams.set('api_key', key);
      enUrl.searchParams.set('language', 'en-US');
      const er = await fetch(enUrl.toString(), { signal: AbortSignal.timeout(2_500) }).catch(() => null);
      if (er?.ok) {
        const ej = (await er.json()) as { overview?: string; tagline?: string };
        overview = String(ej.overview || '').trim();
        if (!tagline) tagline = String(ej.tagline || '').trim();
      }
    }

    const epRuntime =
      Array.isArray(dj.episode_run_time) && dj.episode_run_time.length > 0
        ? dj.episode_run_time[0]
        : undefined;
    const resolvedRuntime = kind === 'tv' ? epRuntime || 45 : dj.runtime;

    return {
      tmdbId: dj.id || targetId,
      overview: overview || undefined,
      tagline: tagline || undefined,
      genres: (Array.isArray(dj.genres) ? dj.genres : [])
        .map((g) => String(g.name || '').trim())
        .filter(Boolean)
        .slice(0, 4),
      posterUrl: dj.poster_path ? `https://image.tmdb.org/t/p/w500${dj.poster_path}` : undefined,
      runtimeMin:
        Number.isFinite(resolvedRuntime) && (resolvedRuntime || 0) > 10
          ? resolvedRuntime
          : undefined,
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

function resolveViralTargetSecPerPart(targetDurationMin: number): number {
  if (targetDurationMin >= 10) return 92;
  if (targetDurationMin >= 6) return 74;
  if (targetDurationMin >= 5) return 62;
  if (targetDurationMin >= 4) return 54;
  return 56;
}

function ensureMinimumViralPartDurations(project: CineStudioProject): void {
  if (
    project.editorialEvidence ||
    project.originalScriptJson ||
    project.schemaVersion === '2.0' ||
    project.schemaVersion === '3.0' ||
    !project.viralFactoryMode ||
    !Array.isArray(project.scenes) ||
    project.scenes.length === 0
  ) {
    return;
  }
  const minPartSec = resolveViralTargetSecPerPart(project.targetDurationMin);
  const srcMax = project.analysis?.sourceDurationSec || 5400;
  for (let p = 0; p < project.partCount; p += 1) {
    const partScenes = project.scenes.filter((s) => s.partIndex === p);
    if (partScenes.length === 0) continue;
    const currentPartSec = partScenes.reduce(
      (acc, s) => acc + Math.max(3, s.sourceDurationSec - s.trimInSec - s.trimOutSec),
      0
    );
    if (currentPartSec < 48) {
      const targetPerScene = Math.max(17, Math.ceil(minPartSec / partScenes.length));
      for (const sc of partScenes) {
        const neededDur = Math.max(sc.sourceDurationSec, targetPerScene + sc.trimInSec + sc.trimOutSec);
        sc.sourceDurationSec = Math.min(45, Math.max(16, Math.min(neededDur, Math.max(18, srcMax - sc.sourceStartSec - 1))));
      }
    }
  }
}

function reconcileProjectOutputsOnDisk(project: CineStudioProject): void {
  ensureMinimumViralPartDurations(project);
  if (project.status !== 'completed') return;
  try {
    const dir = getCineStudioProjectDir(project.id);
    const masterPath = path.join(dir, 'master.mp4');
    const hasMaster = fs.existsSync(masterPath) && fs.statSync(masterPath).size >= 4096;
    const validParts = (project.outputs.parts || []).filter((part) => {
      const partPath = path.join(dir, `${part.partKey}.mp4`);
      return fs.existsSync(partPath) && fs.statSync(partPath).size >= 4096;
    });
    const hasAnyPartOnDisk =
      validParts.length > 0 ||
      Array.from({ length: project.partCount }, (_, idx) => path.join(dir, `part-${idx + 1}.mp4`)).some(
        (partPath) => fs.existsSync(partPath) && fs.statSync(partPath).size >= 4096
      );
    const validViralClips = (project.outputs.viralClips || []).filter((vc) => {
      const key = vc.fileKey || `viral-clip-${vc.rank}.mp4`;
      const vcPath = path.join(dir, key);
      return fs.existsSync(vcPath) && fs.statSync(vcPath).size >= 4096;
    });
    const hasAnyViralClipOnDisk =
      validViralClips.length > 0 ||
      (project.viralClips || []).some((vc, idx) => {
        const vcPath = path.join(dir, `viral-clip-${vc.rank || idx + 1}.mp4`);
        return fs.existsSync(vcPath) && fs.statSync(vcPath).size >= 4096;
      });
    if (!hasMaster && !hasAnyPartOnDisk && !hasAnyViralClipOnDisk) {
      project.status = 'ready';
      project.statusMessage =
        'El MP4 temporal ya no está en el servidor. Pulsa Renderizar para generarlo de nuevo.';
      project.outputs = {
        ...project.outputs,
        socialCopy: project.outputs.socialCopy,
        parts: [],
        viralClips: [],
      };
    } else {
      const partsChanged = validParts.length !== (project.outputs.parts || []).length;
      const viralsChanged = validViralClips.length !== (project.outputs.viralClips || []).length;
      if (partsChanged || viralsChanged) {
        project.outputs = {
          ...project.outputs,
          ...(partsChanged ? { parts: validParts } : {}),
          ...(viralsChanged ? { viralClips: validViralClips } : {}),
        };
      }
    }
  } catch {
    // ignore path check errors
  }
}

export async function listCineStudioProjects(): Promise<CineStudioProject[]> {
  await ensureRootDir();
  await loadProjectsFromDiskOnce();
  const list = Array.from(projectsMap.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  list.forEach(reconcileProjectOutputsOnDisk);
  return list;
}

export async function getCineStudioProject(projectId: string): Promise<CineStudioProject | null> {
  if (!isValidCineStudioProjectId(projectId)) return null;
  await loadProjectsFromDiskOnce();
  const proj = projectsMap.get(projectId) || null;
  if (proj) reconcileProjectOutputsOnDisk(proj);
  return proj;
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
  const viralFactoryMode = input.viralFactoryMode !== false;
  const viralTemplate = normalizeViralTemplate(input.viralTemplate);
  const viralAudioMode = normalizeViralAudioMode(
    input.viralAudioMode ?? (input.narrationEnabled === false ? 'original_only' : 'interleaved_hybrid')
  );
  const interleaveLeadInSec =
    typeof input.interleaveLeadInSec === 'number' && Number.isFinite(input.interleaveLeadInSec)
      ? Math.max(0.5, Math.min(7, Number(input.interleaveLeadInSec.toFixed(1))))
      : 2.4;
  const narrationEnabled = viralAudioMode !== 'original_only';
  const narrativeStyle: CineStudioNarrativeStyle =
    viralAudioMode === 'original_only'
      ? 'no_narrator'
      : input.narrativeStyle && input.narrativeStyle !== 'no_narrator'
        ? normalizeNarrativeStyle(input.narrativeStyle)
        : 'viral_fast';

  const defaultBannerForTemplate: CineStudioPartBannerStyle =
    viralTemplate === 'pov_rhythm_edit'
      ? 'white_pov_header'
      : viralTemplate === 'sigma_bio_funnel'
        ? 'center_bio_cta'
        : viralTemplate === 'dreamfilm_cold_open'
          ? 'floating_pill'
          : 'top_bar_part_badge';
  const defaultSubForTemplate: CineStudioSubtitlePreset =
    viralTemplate === 'pov_rhythm_edit'
      ? 'kinetic_glow_center'
      : viralTemplate === 'flash_1word_cliffhanger' || viralTemplate === 'dreamfilm_cold_open'
        ? 'single_word_flash'
        : viralTemplate === 'sigma_bio_funnel'
          ? 'cinema_minimal'
          : 'viral_karaoke';

  const project: CineStudioProject = {
    id,
    title,
    origTitle: input.origTitle ? sanitizeClipText(input.origTitle, 80) : undefined,
    year: input.year ? String(input.year).slice(0, 8) : undefined,
    tmdbId: extractSafeTmdbId(input.tmdbId, input.catalogId),
    mediaType: input.mediaType === 'tv' ? 'tv' : 'movie',
    season:
      input.mediaType === 'tv' && Number.isFinite(Number(input.season)) && Number(input.season) > 0
        ? Math.floor(Number(input.season))
        : undefined,
    episode:
      input.mediaType === 'tv' && Number.isFinite(Number(input.episode)) && Number(input.episode) > 0
        ? Math.floor(Number(input.episode))
        : undefined,
    poster: input.poster ? String(input.poster).slice(0, 500) : undefined,
    catalogId: input.catalogId ? String(input.catalogId).slice(0, 120) : undefined,
    imdbId: input.imdbId ? String(input.imdbId).slice(0, 32) : undefined,
    releaseDate: input.releaseDate ? String(input.releaseDate).slice(0, 32) : undefined,
    providerId: input.providerId ? String(input.providerId).slice(0, 64) : undefined,
    xtreamProviderId: input.xtreamProviderId ? String(input.xtreamProviderId).slice(0, 64) : undefined,
    platform: input.platform ? String(input.platform).slice(0, 64) : undefined,
    preferLang,
    movidyUrl: input.movidyUrl,
    gnulaUrl: input.gnulaUrl,
    vestUrl: input.vestUrl,
    directUrl: input.directUrl,
    activeSourceLabel: input.activeSourceLabel,
    activeSourceProvider: input.activeSourceProvider,
    partCount: normalizePartCount(input.partCount ?? 5),
    targetDurationMin: normalizeTargetDurationMin(input.targetDurationMin ?? 6),
    aspectRatio: normalizeAspectRatio(input.aspectRatio ?? '9:16'),
    resolution: normalizeResolution(input.resolution),
    narrativeStyle,
    spoilerFree: Boolean(input.spoilerFree ?? true),
    colorGrade: normalizeColorGrade(input.colorGrade ?? 'topaz_4k_crisp'),
    subtitlePreset: normalizeSubtitlePreset(input.subtitlePreset ?? defaultSubForTemplate),
    reframeMode: normalizeReframeMode(input.reframeMode),
    introCardEnabled: viralFactoryMode ? false : true,
    watermarkEnabled: input.editorialEvidence !== true,
    watermarkText:
      input.editorialEvidence === true ? 'RIFFAN CINESTUDIO' : viralTemplate === 'pov_rhythm_edit'
        ? 'RIZER-EDITS'
        : viralTemplate === 'sigma_bio_funnel'
          ? 'CineAlquimista.com'
          : 'RIFFAN CINESTUDIO',
    musicMood: normalizeMusicMood(
      input.musicMood ??
        (viralTemplate === 'pov_rhythm_edit'
          ? 'action_synth'
          : viralTemplate === 'dreamfilm_cold_open'
            ? 'dark_tension'
            : 'none')
    ),
    musicVolume: viralFactoryMode ? 0.12 : 0.22,
    duckingEnabled: true,
    narrationEnabled,
    voiceProvider: normalizeVoiceProvider(input.voiceProvider),
    dubbingVariant: normalizeDubbingVariant(input.dubbingVariant, preferLang),
    voiceId: String(
      input.voiceId || defaultVoiceForLang(preferLang, normalizeDubbingVariant(input.dubbingVariant, preferLang))
    ),
    voiceRate: 1.04,
    avoidHardsubs: Boolean(input.avoidHardsubs),
    ...(typeof input.selectedAudioStreamIndex === 'number' && Number.isFinite(input.selectedAudioStreamIndex)
      ? { selectedAudioStreamIndex: Math.max(0, Math.floor(input.selectedAudioStreamIndex)) }
      : {}),
    ...(input.customPronunciationDict && typeof input.customPronunciationDict === 'object'
      ? { customPronunciationDict: input.customPronunciationDict }
      : {}),
    ...(typeof input.syncConfidence === 'number' && Number.isFinite(input.syncConfidence)
      ? { syncConfidence: Math.max(0, Math.min(1, Number(input.syncConfidence.toFixed(3)))) }
      : {}),
    exportQualityProfile:
      input.exportQualityProfile === 'light' ||
      input.exportQualityProfile === 'balanced' ||
      input.exportQualityProfile === 'high'
        ? input.exportQualityProfile
        : 'balanced',
    maxPartSizeMb:
      typeof input.maxPartSizeMb === 'number' &&
      Number.isFinite(input.maxPartSizeMb) &&
      input.maxPartSizeMb >= 5 &&
      input.maxPartSizeMb <= 250
        ? Math.round(input.maxPartSizeMb)
        : undefined,
    targetFps:
      input.targetFps === 24 || input.targetFps === 25 || input.targetFps === 30
        ? input.targetFps
        : 30,
    srtOffsetMs:
      typeof input.srtOffsetMs === 'number' && Number.isFinite(input.srtOffsetMs)
        ? Math.max(-600_000, Math.min(600_000, Math.round(input.srtOffsetMs)))
        : 0,
    srtDriftRatio:
      typeof input.srtDriftRatio === 'number' &&
      Number.isFinite(input.srtDriftRatio) &&
      input.srtDriftRatio >= 0.95 &&
      input.srtDriftRatio <= 1.05
        ? Number(input.srtDriftRatio.toFixed(6))
        : 1.0,
    exportDualVertical: true,
    viralFactoryMode,
    editorialEvidence: input.editorialEvidence === true,
    viralTemplate,
    viralAudioMode,
    interleaveLeadInSec,
    povHeaderText:
      sanitizeClipText(
        input.povHeaderText || `POV: LO EMPEORABA CADA VEZ MAS EN ${title.toUpperCase()}`,
        48
      ) || `POV: ${title.toUpperCase()}`,
    partBannerStyle: normalizePartBannerStyle(input.partBannerStyle ?? 'none'),
    cliffhangerOutroBadge: Boolean(input.cliffhangerOutroBadge ?? false),
    showMovieTitle: input.showMovieTitle === true,
    showPartNumber: input.showPartNumber !== false,
    showProgressBar: input.showProgressBar !== false,
    separateParts: input.separateParts !== false,
    combinedVideo: input.combinedVideo === true,
    optimizeRepeatedCamera: input.optimizeRepeatedCamera !== false,
    targetLufs: -14,
    truePeakDb: -1,
    exportProfile: input.exportProfile || 'viral_growth_55s',
    endingMode: input.endingMode || 'cliffhanger_cut',
    hideMovieTitleInSeo: input.hideMovieTitleInSeo ?? DEFAULT_CINESTUDIO_CONTENT_PLAN.hideMovieTitleInSeo,
    clipPlaybackRate:
      typeof input.clipPlaybackRate === 'number' && Number.isFinite(input.clipPlaybackRate)
        ? Math.max(0.9, Math.min(1.25, input.clipPlaybackRate))
        : 1.04,
    sfxEnabled: input.sfxEnabled === true,
    sfxVolume:
      typeof input.sfxVolume === 'number' && Number.isFinite(input.sfxVolume)
        ? Math.max(0.05, Math.min(0.85, input.sfxVolume))
        : 0.42,
    hookSoundId: normalizeHookSoundId(
      input.hookSoundId,
      input.sfxEnabled === true ? DEFAULT_HOOK_SOUND_ID : 'none',
    ),
    antiCopyrightConfig:
      input.antiCopyrightConfig !== undefined
        ? normalizeAntiCopyrightConfig(input.antiCopyrightConfig)
        : {
            dynamicZoom: false,
            subtleSpeedBoost: viralTemplate === 'dreamfilm_cold_open',
            horizontalFlip: viralTemplate === 'dreamfilm_cold_open',
          },
    tiktokCensorSubtitles:
      input.tiktokCensorSubtitles !== undefined
        ? Boolean(input.tiktokCensorSubtitles)
        : viralTemplate === 'sigma_bio_funnel',
    mysteryNoTitleMode:
      input.mysteryNoTitleMode !== undefined
        ? Boolean(input.mysteryNoTitleMode)
        : viralTemplate === 'sigma_bio_funnel',
    globalGeoHashtagsMode: Boolean(input.globalGeoHashtagsMode ?? false),
    coldOpenNoSubsSec:
      typeof input.coldOpenNoSubsSec === 'number'
        ? Math.max(0, Math.min(12, input.coldOpenNoSubsSec))
        : viralTemplate === 'dreamfilm_cold_open'
          ? 7
          : 0,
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
    const rawExternalJson =
      typeof input.externalScriptJson === 'string' ? input.externalScriptJson.trim() : '';
    const parsedExternalScript = rawExternalJson
      ? parseExternalRecapScriptJson(rawExternalJson)
      : null;
    const externalDurationIssues = (parsedExternalScript?.v3Issues ?? []).filter(
      (issue) =>
        issue.code === 'PART_DURATION_UNDER_TARGET' || issue.code === 'VIRAL_CLIP_DURATION_OUTLIER'
    );
    if (externalDurationIssues.length) {
      throw new Error(externalDurationIssues.slice(0, 3).map((issue) => issue.message).join(' '));
    }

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
            mediaType: project.mediaType,
            preferLang: project.preferLang,
          }),
    ]);

    if (!project.poster && tmdbMeta.posterUrl) {
      project.poster = tmdbMeta.posterUrl;
    }
    if (!project.tmdbId && tmdbMeta.tmdbId) {
      project.tmdbId = tmdbMeta.tmdbId;
    }

    const plotPromise=project.editorialEvidence&&project.narrationEnabled&&!internalOpts?.internalLocalFilePath?fetchMoviePlotContext(input.tmdbId,project.preferLang==='EN'?'en':'es'):Promise.resolve(null);
    const screenplayText=boundedImportedText(input.screenplayText,100000);
    const timedSubtitlesText = boundedImportedText(
      input.timedSubtitlesText || input.customSrtText,
      250000
    );
    if (timedSubtitlesText) {
      await fs.promises
        .writeFile(path.join(projectDir, 'subtitles.srt'), timedSubtitlesText, 'utf8')
        .catch(() => {});
    }
    let sourceDurationSec = Math.max(
      90,
      Math.round((Number(input.runtimeMin) || tmdbMeta.runtimeMin || 95) * 60)
    );
    let durationVerified = false;
    let sourceWidth: number | undefined;
    let sourceHeight: number | undefined;
    let streamStartTimeSec = 0;
    let isHdr = false;
    let detectedAudioStreams: Array<{ index: number; lang: string; codec: string; title?: string }> = [];
    let detectedSubtitleTracks: Array<{ index: number; lang: string; codec: string }> = [];
    let dialogueCues: ParsedSubtitleLine[] = [];
    let candidates: CineStudioSceneCandidate[] = [];
    let detectedSceneCutsSec: number[] = [];
    let peakMomentsSec: number[] = [];

    let activeResolved = resolved;
    const verifyCandidateDuration = async (
      resCand: typeof activeResolved
    ): Promise<boolean> => {
      if (!resCand.candidate) return false;
      const isLocal = resCand.sourceKind === 'synthetic';
      const hasFastHlsDuration =
        resCand.hlsTimeline && resCand.hlsTimeline.totalDurationSec > 20;

      if (hasFastHlsDuration && resCand.hlsTimeline) {
        sourceDurationSec = Math.round(resCand.hlsTimeline.totalDurationSec);
        if (!project.editorialEvidence) {
          detectedAudioStreams = [{ index: 1, lang: project.preferLang.toLowerCase(), codec: 'aac' }];
        }
        return true;
      }

      const probed = await inspectMediaSourceWithFfprobe(
        resCand.candidate.streamUrl,
        resCand.candidate.headersArgs,
        isLocal
      ).catch(() => null);

      if (probed && probed.durationSec > 10) {
        sourceDurationSec = Math.round(probed.durationSec);
        sourceWidth = probed.width || undefined;
        sourceHeight = probed.height || undefined;
        streamStartTimeSec = Number(probed.startTimeSec || 0);
        isHdr = Boolean(probed.isHdr);
        detectedAudioStreams = probed.audioStreams;
        detectedSubtitleTracks = probed.subtitleStreams;
        return true;
      }
      if (resCand.probedDurationSec && resCand.probedDurationSec > 20) {
        sourceDurationSec = Math.round(resCand.probedDurationSec);
        return true;
      }
      return false;
    };

    if (activeResolved.candidate) {
      durationVerified = await verifyCandidateDuration(activeResolved);
      if (!durationVerified && activeResolved.sourceKind !== 'synthetic') {
        const failedUrls = new Set<string>([activeResolved.candidate.streamUrl]);
        if (project.directUrl?.trim()) failedUrls.add(project.directUrl.trim());
        resolvedSourceCache.delete(project.id);
        for (let mirrorAttempt = 0; mirrorAttempt < 2 && !durationVerified; mirrorAttempt += 1) {
          const alt = await resolveWorkingSourceCandidate({
            project,
            forceAllMirrors: true,
            excludeUrls: failedUrls,
          }).catch(() => null);
          if (!alt?.candidate) break;
          activeResolved = alt;
          durationVerified = await verifyCandidateDuration(activeResolved);
          if (!durationVerified) {
            failedUrls.add(alt.candidate.streamUrl);
          }
        }
      }
    }

    if (activeResolved !== resolved) {
      resolved.candidate = activeResolved.candidate;
      resolved.hlsTimeline = activeResolved.hlsTimeline;
      resolved.probedDurationSec = activeResolved.probedDurationSec;
      resolved.sourceKind = activeResolved.sourceKind;
      resolved.availableSources = activeResolved.availableSources;
      resolved.failureCode = activeResolved.failureCode;
      resolved.failureReason = activeResolved.failureReason;
      resolved.unreleased = activeResolved.unreleased;
      resolved.releaseDate = activeResolved.releaseDate;
      resolved.triedLanguages = activeResolved.triedLanguages;
      resolved.triedServersCount = activeResolved.triedServersCount;
    }

    if (resolved.availableSources.length > 0) {
      project.availableSources = resolved.availableSources;
    }
    if (resolved.candidate) {
      project.activeSourceLabel =
        resolved.candidate.label ||
        project.activeSourceLabel ||
        `${resolved.candidate.providerName || 'Servidor Cinema'} (${resolved.candidate.resolvedLang})`;
      project.activeSourceProvider =
        resolved.candidate.providerName || resolved.candidate.providerId || project.activeSourceProvider;
      project.activeSourceLang = resolved.candidate.resolvedLang;
      project.sourceFailureCode = undefined;
      project.sourceDiagnostic = undefined;
    } else {
      project.sourceFailureCode = resolved.failureCode;
      project.sourceDiagnostic = resolved.failureReason;
    }

    if (resolved.candidate) {
      const isLocal = resolved.sourceKind === 'synthetic';
      const hasFastHlsDuration =
        resolved.hlsTimeline && resolved.hlsTimeline.totalDurationSec > 20;

      if (timedSubtitlesText && durationVerified) {
        const hasShift =
          (project.srtOffsetMs ?? 0) !== 0 || Math.abs((project.srtDriftRatio ?? 1.0) - 1.0) > 1e-6;
        const parsedCues: ParsedSubtitleLine[] = hasShift
          ? (() => {
              const msCues = parseSrtToCuesMs(timedSubtitlesText);
              if (msCues.length > 0) {
                return applySrtOffsetAndDrift(
                  msCues,
                  project.srtOffsetMs ?? 0,
                  project.srtDriftRatio ?? 1.0
                ).alignedCues.map((c) => ({
                  startSec: Number((c.startMs / 1000).toFixed(3)),
                  endSec: Number((c.endMs / 1000).toFixed(3)),
                  text: c.text,
                }));
              }
              const drift =
                typeof project.srtDriftRatio === 'number' && project.srtDriftRatio >= 0.95 && project.srtDriftRatio <= 1.05
                  ? project.srtDriftRatio
                  : 1.0;
              const offsetSec = (project.srtOffsetMs ?? 0) / 1000;
              return parseSrtOrVttText(timedSubtitlesText).map((c) => {
                const startSec = Math.max(0, Number((c.startSec * drift + offsetSec).toFixed(3)));
                const endSec = Math.max(startSec + 0.2, Number((c.endSec * drift + offsetSec).toFixed(3)));
                return { startSec, endSec, text: c.text };
              });
            })()
          : parseSrtOrVttText(timedSubtitlesText);
        dialogueCues = parsedCues
          .filter(
            (c) =>
              Number.isFinite(c.startSec) &&
              Number.isFinite(c.endSec) &&
              c.startSec >= 0 &&
              c.endSec <= sourceDurationSec + 0.1
          )
          .slice(0, 12000);
      }
      if (dialogueCues.length===0 && detectedSubtitleTracks.length > 0 && (isLocal||!hasFastHlsDuration)) {
        const subLangRegex = project.preferLang === 'EN' ? /^(en|eng)/i : /^(es|spa)/i;
        const bestSub =
          detectedSubtitleTracks.find((t) => subLangRegex.test(t.lang)) || detectedSubtitleTracks[0];
        dialogueCues = await extractEmbeddedSubtitlesFromSource({
          inputPathOrUrl: resolved.candidate.streamUrl,
          subtitleStreamIndex: bestSub.index,
          headersArgs: resolved.candidate.headersArgs,
          isLocal,
          workDir: projectDir,
        }).catch(() => []);
      }

      // Fast path: external JSON script from Gemini / ChatGPT skips the slow 12-window scan completely!
      if (parsedExternalScript) {
        const parsedScript = parsedExternalScript;
        if (!durationVerified) {
          throw new Error(
            'No se pudo verificar la duración real del vídeo para este título/episodio. Prueba otro idioma o título.'
          );
        }

        const safePartCount = Math.max(
          1,
          Math.min(6, parsedScript.parts.length || project.partCount)
        ) as 1 | 2 | 3 | 4 | 5 | 6;
        project.partCount = safePartCount;
        project.schemaVersion = parsedScript.schemaVersion;
        project.srtOnlyLimitedMode = parsedScript.srtOnlyLimitedMode;
        project.originalScriptJson = rawExternalJson;
        project.optimizedScriptV2 = parsedScript.optimizedScriptV2;
        project.optimizedScriptV3 = parsedScript.optimizedScriptV3
          ? (parsedScript.optimizedScriptV3 as unknown as Record<string, unknown>)
          : undefined;
        project.narrationEnabled = parsedScript.narratorCount > 0;
        project.viralAudioMode =
          parsedScript.narratorCount > 0 ? 'interleaved_hybrid' : 'original_only';
        project.narrativeStyle = parsedScript.narratorCount > 0 ? 'viral_fast' : 'no_narrator';
        project.duckingEnabled = parsedScript.audioConfig?.dynamicDucking ?? true;
        project.subtitlePreset = input.subtitlePreset
          ? normalizeSubtitlePreset(input.subtitlePreset)
          : parsedScript.captionStyle;
        if (parsedScript.captionsConfig) {
          project.captionsConfig = parsedScript.captionsConfig;
        }
        project.reframeMode = input.reframeMode
          ? normalizeReframeMode(input.reframeMode)
          : parsedScript.reframeMode;
        if (parsedScript.colorPreset) {
          project.colorGrade = parsedScript.colorPreset;
        }
        if (input.showMovieTitle === undefined && parsedScript.showMovieTitle !== undefined) {
          project.showMovieTitle = parsedScript.showMovieTitle;
        }
        if (input.showPartNumber === undefined && parsedScript.showPartNumber !== undefined) {
          project.showPartNumber = parsedScript.showPartNumber;
        }
        if (input.showProgressBar === undefined && parsedScript.showProgressBar !== undefined) {
          project.showProgressBar = parsedScript.showProgressBar;
        }
        if (parsedScript.voiceConfig?.voiceId && !input.voiceId) {
          project.voiceId = parsedScript.voiceConfig.voiceId;
        }
        if (parsedScript.voiceConfig?.speed && Number.isFinite(parsedScript.voiceConfig.speed)) {
          project.voiceRate = Math.max(0.8, Math.min(1.35, parsedScript.voiceConfig.speed));
        }
        if (parsedScript.voiceConfig) {
          project.voiceFitConfig = {
            fitMode: parsedScript.voiceConfig.fitMode || 'adaptive',
            minAdaptRatio: parsedScript.voiceConfig.minAdaptRatio ?? 0.95,
            maxAdaptRatio: parsedScript.voiceConfig.maxAdaptRatio ?? 1.12,
          };
        }
        if (parsedScript.audioConfig) {
          if (parsedScript.audioConfig.targetLufs) {
            project.targetLufs = parsedScript.audioConfig.targetLufs;
          }
          if (parsedScript.audioConfig.truePeakDb) {
            project.truePeakDb = parsedScript.audioConfig.truePeakDb;
          }
          project.audioMixConfig = {
            narratorVolume: parsedScript.audioConfig.narratorVolume ?? 1.0,
            originalDuringNarration: parsedScript.audioConfig.originalDuringNarration ?? 0.04,
            originalDuringClips: parsedScript.audioConfig.originalDuringClips ?? 1.0,
            duckingAttackMs: parsedScript.audioConfig.duckingAttackMs ?? 25,
            duckingReleaseMs: parsedScript.audioConfig.duckingReleaseMs ?? 280,
            lufsTolerance: parsedScript.audioConfig.lufsTolerance ?? 1.5,
          };
        }
        if (parsedScript.exportConfig) {
          // User-selected effective resolution always overrides JSON resolution; default remains 720p (720x1280)
          if (input.resolution === undefined && parsedScript.exportConfig.resolution === '720x1280') {
            project.resolution = '720p';
          }
          if (input.exportQualityProfile === undefined && parsedScript.exportConfig.qualityProfile) {
            project.exportQualityProfile =
              parsedScript.exportConfig.qualityProfile === 'light'
                ? 'balanced'
                : parsedScript.exportConfig.qualityProfile;
          }
          if (typeof parsedScript.exportConfig.maxPartSizeMb === 'number') {
            project.maxPartSizeMb = parsedScript.exportConfig.maxPartSizeMb;
          }
          if (input.targetFps === undefined && parsedScript.exportConfig.fps) {
            project.targetFps = Math.max(25, parsedScript.exportConfig.fps) === 25 ? 25 : 30;
          }
          if (input.separateParts === undefined && parsedScript.exportConfig.separateParts !== undefined) {
            project.separateParts = parsedScript.exportConfig.separateParts;
          }
          if (input.combinedVideo === undefined && parsedScript.exportConfig.combinedVideo !== undefined) {
            project.combinedVideo = parsedScript.exportConfig.combinedVideo;
          }
          if (input.exportProfile === undefined && parsedScript.exportConfig.exportProfile) {
            project.exportProfile = parsedScript.exportConfig.exportProfile;
          }
          if (input.endingMode === undefined && parsedScript.exportConfig.endingMode) {
            project.endingMode = parsedScript.exportConfig.endingMode;
          }
          if (
            input.hideMovieTitleInSeo === undefined &&
            parsedScript.exportConfig.hideMovieTitleInSeo !== undefined
          ) {
            project.hideMovieTitleInSeo = parsedScript.exportConfig.hideMovieTitleInSeo;
          }
        }
        if (input.exportProfile === undefined && parsedScript.exportProfile) {
          project.exportProfile = parsedScript.exportProfile;
        }
        if (input.endingMode === undefined && parsedScript.endingMode) {
          project.endingMode = parsedScript.endingMode;
        }
        if (input.hideMovieTitleInSeo === undefined && parsedScript.hideMovieTitleInSeo !== undefined) {
          project.hideMovieTitleInSeo = parsedScript.hideMovieTitleInSeo;
        }
        if (input.clipPlaybackRate === undefined && parsedScript.audioConfig?.clipPlaybackRate) {
          project.clipPlaybackRate = parsedScript.audioConfig.clipPlaybackRate;
        }
        if (input.sfxEnabled === undefined && parsedScript.audioConfig?.sfxEnabled !== undefined) {
          project.sfxEnabled = parsedScript.audioConfig.sfxEnabled;
        }
        if (input.sfxVolume === undefined && parsedScript.audioConfig?.sfxVolume !== undefined) {
          project.sfxVolume = parsedScript.audioConfig.sfxVolume;
        }

        const maxAllowedSec = Math.max(30, sourceDurationSec - 2.5);
        const scriptSourceRef = parsedScript.optimizedScriptV3?.sourceReference;
        const scriptOffsetMs = typeof scriptSourceRef?.srtOffsetMs === 'number' ? scriptSourceRef.srtOffsetMs : 0;
        const scriptDriftRatio =
          typeof scriptSourceRef?.srtDriftRatio === 'number' && scriptSourceRef.srtDriftRatio > 0.9
            ? scriptSourceRef.srtDriftRatio
            : 1.0;
        const deltaOffsetMs = (project.srtOffsetMs ?? 0) - scriptOffsetMs;
        const deltaDriftRatio = (project.srtDriftRatio ?? 1.0) / scriptDriftRatio;
        const hasTimingComp =
          Math.abs(deltaOffsetMs) >= 1 ||
          Math.abs(deltaDriftRatio - 1.0) > 1e-6 ||
          streamStartTimeSec > 0.01;

        project.partMeta = parsedScript.parts.map((p) => ({
          partNumber: p.partNumber,
          hookTitle: p.hookTitle,
          ...(p.alternateHook ? { alternateHook: p.alternateHook } : {}),
          targetDurationSec: p.targetDurationSec,
          cliffhangerText: p.cliffhanger,
          cliffhangerMode: p.cliffhangerMode,
          storyBeats: p.storyBeats,
          tiktokDescription: p.tiktok?.description,
          tiktokHashtags: p.tiktok?.hashtags,
          tiktokPinnedComment: p.tiktok?.pinnedComment,
          ...(p.tiktok?.revealComment ? { tiktokRevealComment: p.tiktok.revealComment } : {}),
        }));

        if (parsedScript.viralClips && parsedScript.viralClips.length > 0) {
          project.viralClips = parsedScript.viralClips.map((vc) => ({
            ...vc,
            cuts: vc.cuts.map((c) => {
              const s = hasTimingComp
                ? srtTimeToVideoSec(c.startSec, {
                    srtOffsetMs: deltaOffsetMs,
                    srtDriftRatio: deltaDriftRatio,
                    streamStartTimeSec,
                  })
                : c.startSec;
              const e = hasTimingComp
                ? srtTimeToVideoSec(c.endSec, {
                    srtOffsetMs: deltaOffsetMs,
                    srtDriftRatio: deltaDriftRatio,
                    streamStartTimeSec,
                  })
                : c.endSec;
              const clampedS = Number(Math.max(0, Math.min(maxAllowedSec - 2, s)).toFixed(3));
              const clampedE = Number(Math.max(clampedS + 2, Math.min(sourceDurationSec - 0.3, e)).toFixed(3));
              return { ...c, startSec: clampedS, endSec: clampedE };
            }),
          }));
        }

        const parseHeadersArgs = (args?: string[]): Record<string, string> | undefined => {
          if (!args || args.length < 2) return undefined;
          const out: Record<string, string> = {};
          for (let h = 0; h < args.length - 1; h += 2) {
            const flag = args[h];
            const val = args[h + 1];
            if (!val) continue;
            if (flag === '-user_agent') out['User-Agent'] = val;
            else if (flag === '-referer') out['Referer'] = val;
            else if (flag === '-headers') {
              for (const line of val.split(/\r?\n/)) {
                const idx = line.indexOf(':');
                if (idx > 0) {
                  const k = line.slice(0, idx).trim();
                  const v = line.slice(idx + 1).trim();
                  if (k && v) out[k] = v;
                }
              }
            }
          }
          return Object.keys(out).length > 0 ? out : undefined;
        };
        const candHeadersObj = parseHeadersArgs(resolved.candidate?.headersArgs);

        const importedScenesRaw: CineStudioSceneClip[] = await Promise.all(
          parsedScript.flatSegments.map(async (seg, idx) => {
            const rawStart = hasTimingComp
              ? srtTimeToVideoSec(seg.startSec, {
                  srtOffsetMs: deltaOffsetMs,
                  srtDriftRatio: deltaDriftRatio,
                  streamStartTimeSec,
                })
              : seg.startSec;
            const rawEnd = hasTimingComp
              ? srtTimeToVideoSec(seg.startSec + seg.durationSec, {
                  srtOffsetMs: deltaOffsetMs,
                  srtDriftRatio: deltaDriftRatio,
                  streamStartTimeSec,
                })
              : seg.startSec + seg.durationSec;
            let clampedStart = Number(
              Math.max(0, Math.min(maxAllowedSec - 2.2, rawStart)).toFixed(3)
            );
            let clampedDur = Number(
              Math.max(
                2.2,
                Math.min(24, Math.max(2.2, rawEnd - rawStart), sourceDurationSec - clampedStart - 0.5)
              ).toFixed(3)
            );
            const isClip = seg.type === 'clip';
            let didSrtSnap = false;
            if (isClip && dialogueCues.length > 0) {
              const srtSnapped = snapClipWindowToSrtCues({
                startSec: clampedStart,
                endSec: clampedStart + clampedDur,
                cues: dialogueCues,
                preRollSec: 0.16,
                postRollSec: 0.24,
                maxExtendSec: 1.6,
                sourceDurationSec,
              });
              if (srtSnapped.snapped && srtSnapped.endSec - srtSnapped.startSec >= 2.2) {
                didSrtSnap = true;
                clampedStart = Number(
                  Math.max(0, Math.min(maxAllowedSec - 2.2, srtSnapped.startSec)).toFixed(3)
                );
                clampedDur = Number(
                  Math.max(
                    2.2,
                    Math.min(24, srtSnapped.endSec - clampedStart, sourceDurationSec - clampedStart - 0.5)
                  ).toFixed(3)
                );
              }
            }
            if (isClip && resolved.candidate?.streamUrl && resolved.sourceKind !== 'hls') {
              const [snappedStart, snappedEnd] = await Promise.all([
                snapClipBoundaryToSilenceValley({
                  videoUrl: resolved.candidate.streamUrl,
                  targetSec: clampedStart,
                  audioStreamIndex: project.selectedAudioStreamIndex,
                  headers: candHeadersObj,
                }).catch(() => null),
                snapClipBoundaryToSilenceValley({
                  videoUrl: resolved.candidate.streamUrl,
                  targetSec: clampedStart + clampedDur,
                  audioStreamIndex: project.selectedAudioStreamIndex,
                  headers: candHeadersObj,
                }).catch(() => null),
              ]);
              if (snappedStart && snappedEnd) {
                const safeStart = didSrtSnap
                  ? Math.min(clampedStart + 0.04, snappedStart.snappedSec)
                  : snappedStart.snappedSec;
                const safeEnd = didSrtSnap
                  ? Math.max(clampedStart + clampedDur - 0.04, snappedEnd.snappedSec)
                  : snappedEnd.snappedSec;
                if (safeEnd - safeStart >= 2.2) {
                  clampedStart = Number(Math.max(0, Math.min(maxAllowedSec - 2.2, safeStart)).toFixed(3));
                  clampedDur = Number(
                    Math.max(
                      2.2,
                      Math.min(24, safeEnd - clampedStart, sourceDurationSec - clampedStart - 0.5)
                    ).toFixed(3)
                  );
                }
              }
            }
            const matchedSrt =
              isClip && !seg.dialogue && dialogueCues.length > 0
                ? dialogueCues
                    .filter((c) => c.startSec >= clampedStart - 0.5 && c.endSec <= clampedStart + clampedDur + 0.5)
                    .map((c) => c.text)
                    .join(' ')
                    .trim()
                : '';
            const finalSubText = isClip ? seg.dialogue || matchedSrt : seg.text;
            const clipWordTimestamps =
              isClip && finalSubText
                ? estimateWordTimestampsProportional(finalSubText, clampedDur)
                : [];
            const defaultAmbienceVol = parsedScript.audioConfig?.originalDuringNarration ?? 0.04;
            const focusResolved = resolveFocusCenterX(seg.focus);
            return {
              id: seg.id || `sc_${idx + 1}`,
              partIndex: Math.min(Math.max(0, safePartCount - 1), Math.max(0, seg.partIndex)),
              actTitle: sanitizeClipText(seg.reason || (isClip ? 'Escena original' : 'Narración'), 60),
              sourceStartSec: clampedStart,
              sourceDurationSec: clampedDur,
              trimInSec: 0,
              trimOutSec: 0,
              speed: 1,
              transition: seg.visuals?.[0]?.transition || 'cut',
              narrationText: isClip ? '' : seg.text,
              subtitleText: finalSubText,
              wordTimestamps: clipWordTimestamps,
              keepOriginalDialogue: isClip,
              narrationDelaySec: 0,
              originalVolume: isClip ? (parsedScript.audioConfig?.originalDuringClips ?? 1.0) : defaultAmbienceVol,
              focalPanRatio: focusResolved.x,
              audioPeakScore: isClip ? 0.85 : 0.55,
              sceneSummary: sanitizeClipText(isClip ? seg.dialogue || seg.reason : seg.text, 140),
              cameraCue: seg.camera,
              emotion: seg.emotion,
              emphasisWords: seg.emphasisWords,
              ...(seg.beatLabel ? { beatLabel: seg.beatLabel } : {}),
              ...(seg.calloutText ? { calloutText: seg.calloutText } : {}),
              framingOverride: seg.framing,
              focus: seg.focus,
              sceneRefId: seg.sceneRefId,
              isFlashforward: seg.isFlashforward,
              allowReuse: seg.allowReuse,
              verification: seg.verification,
              visuals: seg.visuals,
            };
          })
        );

        // Optional anti-monotony camera variation when legacy JSON repeats slow_zoom on >=80% of segments
        const variedCameras =
          project.optimizeRepeatedCamera !== false
            ? optimizeRepeatedCameraModes(
                importedScenesRaw.map((sc) => ({
                  camera: normalizeCameraModeV2(sc.cameraCue),
                  type: sc.keepOriginalDialogue ? ('clip' as const) : ('narrator' as const),
                }))
              )
            : null;
        const importedScenes: CineStudioSceneClip[] = variedCameras
          ? importedScenesRaw.map((sc, i) => ({
              ...sc,
              cameraCue: variedCameras[i]?.camera || sc.cameraCue,
            }))
          : importedScenesRaw;

        project.candidatePool = importedScenes.map((sc, idx) => ({
          id: `cand_${idx + 1}`,
          startSec: sc.sourceStartSec,
          durationSec: sc.sourceDurationSec,
          partHint: sc.partIndex,
          audioPeakScore: sc.audioPeakScore,
          motionScore: 0.65,
          focalPanRatio: sc.focalPanRatio,
          sceneTag: sc.keepOriginalDialogue ? 'dialogue_clip' : 'narrator_cut',
          isDarkOrStatic: false,
        }));

        if (parsedScript.narratorCount > 0) {
          project.progressPct = 55;
          project.statusMessage = `Sintetizando ${parsedScript.narratorCount} locuciones con voz neuronal (${project.voiceId})...`;
          await persistProjectToDisk(project);
          broadcastProjectUpdate(project);

          const narratorIndices = importedScenes
            .map((sc, idx) => (sc.keepOriginalDialogue || !sc.narrationText ? -1 : idx))
            .filter((idx) => idx >= 0);
          let doneTts = 0;
          // Concurrency cap of 2 + 120ms stagger keeps Edge Neural WS reliable with zero mid-video voice switches
          const TTS_BATCH = 2;
          const failedIndices: number[] = [];
          for (let i = 0; i < narratorIndices.length; i += TTS_BATCH) {
            const batchIndices = narratorIndices.slice(i, i + TTS_BATCH);
            await Promise.all(
              batchIndices.map(async (sceneIdx) => {
                const sc = importedScenes[sceneIdx];
                const stem = `tts_${sc.id}`;
                const tts = await synthesizeNarrationWithTimestamps({
                  text: sc.narrationText,
                  voiceId: project.voiceId,
                  voiceProvider: project.voiceProvider,
                  voiceRate: project.voiceRate,
                  emotion: sc.emotion,
                  preferLang: project.preferLang,
                  customPronunciationDict: project.customPronunciationDict,
                  outputDir: projectDir,
                  fileStem: stem,
                  strictVoiceLock: true,
                }).catch(() => null);
                if (tts?.ok && tts.audioPath) {
                  const fileName = path.basename(tts.audioPath);
                  sc.narrationAudioFile = tts.audioPath;
                  sc.narrationAudioUrl = `/api/cinestudio/projects/${encodeURIComponent(id)}/files/${encodeURIComponent(fileName)}`;
                  sc.narrationDurationSec = tts.durationSec;
                  sc.wordTimestamps = tts.wordTimestamps;
                } else {
                  failedIndices.push(sceneIdx);
                }
              })
            );
            doneTts += batchIndices.length;
            project.progressPct = Math.min(94, 55 + Math.round((doneTts / Math.max(1, narratorIndices.length)) * 38));
            project.statusMessage = `Voz neuronal lista: ${doneTts}/${narratorIndices.length} locuciones...`;
            await persistProjectToDisk(project);
            broadcastProjectUpdate(project);
            if (i + TTS_BATCH < narratorIndices.length) {
              await new Promise((r) => setTimeout(r, 150));
            }
          }

          if (failedIndices.length > 0) {
            await new Promise((r) => setTimeout(r, 1200));
            for (const sceneIdx of failedIndices) {
              const sc = importedScenes[sceneIdx];
              const stem = `tts_${sc.id}`;
              const tts = await synthesizeNarrationWithTimestamps({
                text: sc.narrationText,
                voiceId: project.voiceId,
                voiceProvider: project.voiceProvider,
                voiceRate: project.voiceRate,
                emotion: sc.emotion,
                preferLang: project.preferLang,
                customPronunciationDict: project.customPronunciationDict,
                outputDir: projectDir,
                fileStem: stem,
                strictVoiceLock: true,
              }).catch(() => null);
              if (tts?.ok && tts.audioPath) {
                const fileName = path.basename(tts.audioPath);
                sc.narrationAudioFile = tts.audioPath;
                sc.narrationAudioUrl = `/api/cinestudio/projects/${encodeURIComponent(id)}/files/${encodeURIComponent(fileName)}`;
                sc.narrationDurationSec = tts.durationSec;
                sc.wordTimestamps = tts.wordTimestamps;
              }
              await new Promise((r) => setTimeout(r, 250));
            }
          }
        }

        // Reconcile any part shorter than its requested targetDurationSec globally before QA & render
        const reconciledImport = reconcilePartDurationsToMinimum({
          scenes: importedScenes,
          partMeta: project.partMeta,
          defaultPartTargetSec:
            project.exportProfile === 'viral_growth_55s'
              ? 55
              : project.exportProfile === 'viral_standard_75s'
                ? 75
                : undefined,
          sourceDurationSec,
          voiceRate: project.voiceRate,
          clipPlaybackRate: project.clipPlaybackRate,
          language: project.dubbingVariant || project.preferLang,
          narrationEnabled: project.narrationEnabled,
        });
        if (reconciledImport.adjustments.length > 0) {
          logger.info(
            `[CineStudio] Reconciled short part durations on import (${id}): ` +
              reconciledImport.adjustments
                .map((a) => `P${a.partNumber}: ${a.beforeSec}s -> ${a.afterSec}s (min ${a.targetDurationSec}s, atempo=${a.voiceAtempoApplied})`)
                .join(' | ')
          );
        }

        // Persist original JSON, optimized V2/V3 JSON, and structured V3 QA Report on disk
        project.scenes = reconciledImport.scenes;
        const validationReport = await buildProjectV3QaReport({
          project,
          projectDir,
          sourceDurationSec,
          rawScriptJson: rawExternalJson,
          unknownFields: parsedScript.unknownFields,
        });
        project.errorReport = validationReport;
        await Promise.all([
          fs.promises.writeFile(path.join(projectDir, 'original_script.json'), rawExternalJson, 'utf8'),
          fs.promises.writeFile(
            path.join(projectDir, 'optimized_script_v2.json'),
            JSON.stringify(parsedScript.optimizedScriptV2, null, 2),
            'utf8'
          ),
          ...(parsedScript.optimizedScriptV3
            ? [
                fs.promises.writeFile(
                  path.join(projectDir, 'optimized_script_v3.json'),
                  JSON.stringify(parsedScript.optimizedScriptV3, null, 2),
                  'utf8'
                ),
              ]
            : []),
          fs.promises.writeFile(
            path.join(projectDir, 'error_report.json'),
            JSON.stringify(validationReport, null, 2),
            'utf8'
          ),
          fs.promises.writeFile(
            path.join(projectDir, 'qa_report.json'),
            JSON.stringify(validationReport, null, 2),
            'utf8'
          ),
        ]).catch(() => {});

        const isEnglishJson = project.preferLang === 'EN';
        const baseFiles = `/api/cinestudio/projects/${encodeURIComponent(id)}/files`;
        project.outputs = {
          ...project.outputs,
          reportUrl: `${baseFiles}/qa_report.json`,
          originalJsonUrl: `${baseFiles}/original_script.json`,
          optimizedJsonUrl: parsedScript.optimizedScriptV3
            ? `${baseFiles}/optimized_script_v3.json`
            : `${baseFiles}/optimized_script_v2.json`,
          socialCopy: {
            youtubeTitle: parsedScript.parts[0]?.hookTitle || project.title,
            tiktokHook: parsedScript.parts[0]?.hookTitle || project.title,
            description:
              parsedScript.parts[0]?.tiktok?.description ||
              tmdbMeta.overview ||
              (isEnglishJson ? `Vertical recap of ${project.title}` : `Resumen vertical de ${project.title}`),
            hashtags:
              parsedScript.parts[0]?.tiktok?.hashtags && parsedScript.parts[0].tiktok.hashtags.length > 0
                ? parsedScript.parts[0].tiktok.hashtags
                : isEnglishJson
                  ? ['#movies', '#recap', '#film', '#fyp']
                  : ['#cine', '#resumen', '#peliculas', '#series'],
            chaptersText: parsedScript.parts
              .map((p) => `${isEnglishJson ? 'Part' : 'Parte'} ${p.partNumber}: ${p.hookTitle}`)
              .join('\n'),
          },
          partSocialCopy: parsedScript.parts.map((p) => ({
            partIndex: p.partNumber - 1,
            tiktokHook: p.hookTitle,
            ...(p.alternateHook?.hookTitle ? { hookBText: p.alternateHook.hookTitle } : {}),
            tiktokCaption:
              p.tiktok?.description ||
              (p.cliffhanger
                ? `${p.hookTitle} · ${p.cliffhanger}`
                : `${project.title} — ${isEnglishJson ? 'Part' : 'Parte'} ${p.partNumber}`),
            pinnedSearchComment: p.tiktok?.pinnedComment,
            ...(p.tiktok?.revealComment ? { revealComment: p.tiktok.revealComment } : {}),
            tiktokHashtags:
              p.tiktok?.hashtags && p.tiktok.hashtags.length > 0
                ? p.tiktok.hashtags
                : isEnglishJson
                  ? ['#movies', '#recap', '#fyp']
                  : ['#cine', '#resumen', '#fyp'],
          })),
        };
        project.synopsis = tmdbMeta.overview || buildDeterministicSynopsis(project);
        project.analysis = {
          streamResolved: true,
          sourceKind: resolved.sourceKind,
          sourceDurationSec,
          sourceWidth,
          sourceHeight,
          streamStartTimeSec,
          isHdr,
          detectedAudioStreams,
          detectedSubtitleTracks,
          extractedSubtitleCuesCount: dialogueCues.length,
          detectedSceneCutsSec: importedScenes.map((s) => s.sourceStartSec),
          peakMomentsSec: importedScenes
            .filter((s) => s.keepOriginalDialogue)
            .map((s) => s.sourceStartSec),
          visualSamplesAnalyzed: importedScenes.length,
          antiSpoilerMaxSec: null,
          strategyUsed: 'multimodal_vision_subtitles',
          analyzedAt: Date.now(),
        };
        project.status = 'ready';
        project.progressPct = 100;
        const missingVoices = importedScenes.filter(
          (sc) => !sc.keepOriginalDialogue && !sc.narrationAudioFile
        ).length;
        const warnNote =
          validationReport.summary.warningsCount > 0 || validationReport.summary.errorsCount > 0
            ? ` · ${validationReport.summary.errorsCount} errores / ${validationReport.summary.warningsCount} avisos QC`
            : '';
        project.statusMessage = missingVoices
          ? `Guion JSON v${parsedScript.schemaVersion} cargado (${importedScenes.length} bloques · ${missingVoices} voces pendientes${warnNote}).`
          : `Guion JSON v${parsedScript.schemaVersion} listo: ${parsedScript.narratorCount} narraciones + ${parsedScript.clipCount} clips${warnNote}.`;
        project.updatedAt = Date.now();
        await persistProjectToDisk(project);
        broadcastProjectUpdate(project);
        await pruneOldProjectsIfNeeded();
        return project;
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
        maxSamples: project.editorialEvidence
          ? Math.min(12, Math.max(6, project.partCount * 3))
          : Math.min(8, Math.max(4, project.partCount * 2)),
      }).catch(() => null);

      if (sampled && sampled.candidates.length > 0) {
        candidates = sampled.candidates;
        detectedSceneCutsSec = sampled.detectedSceneCutsSec;
        peakMomentsSec = sampled.peakMomentsSec;
      }
    }

    if (parsedExternalScript) {
      throw new Error(
        resolved.failureReason ||
          formatCineStudioSourceFailureReason({
            failureCode: resolved.failureCode || 'no_sources_found',
            title: project.title,
            year: project.year,
            preferLang: project.preferLang,
            unreleased: resolved.unreleased,
            releaseDate: resolved.releaseDate,
            triedLanguages: resolved.triedLanguages,
            triedServersCount: resolved.triedServersCount,
          })
      );
    }

    if (project.editorialEvidence) {
      if (!resolved.candidate || !durationVerified) {
        throw new Error(
          resolved.failureReason ||
            formatCineStudioSourceFailureReason({
              failureCode: resolved.candidate ? 'duration_unreadable' : resolved.failureCode || 'no_sources_found',
              title: project.title,
              year: project.year,
              preferLang: project.preferLang,
              unreleased: resolved.unreleased,
              releaseDate: resolved.releaseDate,
              triedLanguages: resolved.triedLanguages,
              triedServersCount: resolved.triedServersCount,
            })
        );
      }
      candidates = editorialCandidates(candidates);
      if (candidates.length < project.partCount * 2) throw new Error('No hay suficientes fotogramas reales para las partes seleccionadas. Reduce el número de partes o comprueba la fuente.');
    }
    if (candidates.length === 0) {
      candidates = makeSyntheticFallbackCandidates(
        sourceDurationSec,
        project.partCount,
        project.spoilerFree
      );
    }

    project.candidatePool = candidates;
    project.progressPct = 66;
    project.statusMessage = 'Construyendo guion cronológico con análisis local y sinopsis...';
    await persistProjectToDisk(project);
    broadcastProjectUpdate(project);

    const plotContext=await plotPromise;
    if(plotContext)logger.info({projectId:id,source:plotContext.sourceUrl,dialogueCues:dialogueCues.length},'cinestudio_narrative_context');
    const plan = await analyzeMovieWithGeminiVisionAndScript({
      title: project.title,
      origTitle: project.origTitle,
      year: project.year,
      tmdbOverview: tmdbMeta.overview,
      plotContext: plotContext||undefined,
      screenplayText,
      tmdbTagline: tmdbMeta.tagline,
      genres: tmdbMeta.genres,
      partCount: project.partCount,
      targetDurationMin: project.targetDurationMin,
      narrativeStyle: project.narrativeStyle,
      spoilerFree: project.spoilerFree,
      preferLang: project.preferLang,
      candidates,
      dialogueCues,
      viralFactoryMode: project.viralFactoryMode,
      editorialEvidence: project.editorialEvidence,
      viralAudioMode: project.viralAudioMode,
      aspectRatio: project.aspectRatio,
      colorGrade: project.colorGrade,
    });

    const candMap = new Map(candidates.map((c) => [c.id, c]));
    // TikTok parts must last at least ~52-92s (minimum 45s-1m+) for maximum retention & monetization
    const targetSecPerPart = project.viralFactoryMode
      ? resolveViralTargetSecPerPart(project.targetDurationMin)
      : Math.max(30, Math.round((project.targetDurationMin * 60) / Math.max(1, project.partCount)));
    const effectiveTotalSec = project.partCount * targetSecPerPart;
    const perSceneTargetSec = Math.max(
      project.viralFactoryMode ? 17 : 8,
      Math.min(36, Math.round(effectiveTotalSec / Math.max(1, plan.acts.length)))
    );

    const effectiveAudioMode: CineStudioViralAudioMode =
      project.viralAudioMode || (project.narrationEnabled ? 'interleaved_hybrid' : 'original_only');
    const leadInSec = project.interleaveLeadInSec ?? 2.4;

    const builtScenes: CineStudioSceneClip[] = plan.acts.map((act, idx) => {
      const matched =
        candMap.get(act.selectedCandidateId) ||
        candidates[Math.min(candidates.length - 1, idx)];
      const safeStart = project.editorialEvidence ? matched.startSec : project.spoilerFree
        ? Math.min(Math.round(sourceDurationSec * 0.68), matched.startSec)
        : matched.startSec;
      const nextMatched = candMap.get(plan.acts[idx + 1]?.selectedCandidateId || '');
      const safeDur = project.editorialEvidence ? editorialClipDuration(safeStart, perSceneTargetSec, project.spoilerFree ? sourceDurationSec * 0.68 : sourceDurationSec, nextMatched?.startSec) : Math.max(
        project.viralFactoryMode ? 18 : 6,
        Math.min(perSceneTargetSec, Math.max(18, sourceDurationSec - safeStart - 1))
      );
      const keepOrig =
        effectiveAudioMode === 'original_only' || !project.narrationEnabled
          ? true
          : effectiveAudioMode === 'guided_narration'
            ? Boolean(plan.aiEngineMeta?.fallbackUsed && act.keepOriginalDialogue && !act.narrationText)
            : Boolean(act.keepOriginalDialogue);
      const narDelay =
        keepOrig || effectiveAudioMode !== 'interleaved_hybrid' ? 0 : leadInSec;
      const actualCues = project.editorialEvidence && keepOrig ? dialogueCues.filter(c => c.startSec >= safeStart && c.endSec <= safeStart + safeDur) : [];
      const realWords = actualCues.flatMap(c => estimateWordTimestampsProportional(c.text, c.endSec - c.startSec).map(w => ({...w,startSec:w.startSec+c.startSec-safeStart,endSec:Math.min(safeDur,w.endSec+c.startSec-safeStart)})));
      const subText = project.editorialEvidence ? (keepOrig ? actualCues.map(c=>c.text).join(' ') : act.narrationText) : act.subtitleText || act.narrationText;
      const fallbackShot = buildDeterministicShotPrompt(
        {
          actTitle: act.actTitle,
          focalPanRatio: matched.focalPanRatio ?? 0.5,
          audioPeakScore: matched.audioPeakScore ?? 0.5,
          keepOriginalDialogue: keepOrig,
          partIndex: act.partIndex,
        },
        project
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
        transition: project.editorialEvidence ? 'cut' : idx % 3 === 2 ? 'fade_black' : 'crossfade',
        narrationText: project.editorialEvidence && keepOrig ? '' : act.narrationText,
        subtitleText: subText,
        wordTimestamps: keepOrig ? (project.editorialEvidence ? realWords : estimateWordTimestampsProportional(subText, safeDur)) : [],
        keepOriginalDialogue: keepOrig,
        narrationDelaySec: narDelay,
        originalVolume: keepOrig ? 1 : effectiveAudioMode === 'interleaved_hybrid' ? 0.96 : 0.20,
        focalPanRatio: matched.focalPanRatio ?? 0.5,
        thumbnailDataUrl: matched.thumbnailDataUrl,
        audioPeakScore: matched.audioPeakScore ?? 0.5,
        sceneSummary: act.sceneSummary,
        shotPrompt: act.shotPrompt || fallbackShot.shotPrompt,
        cameraCue: act.cameraCue || fallbackShot.cameraCue,
        lightingNote: act.lightingNote || fallbackShot.lightingNote,
        tags: act.tags || fallbackShot.tags,
      };
    });

    builtScenes.sort((a, b) => a.sourceStartSec - b.sourceStartSec);
    if (!project.editorialEvidence) builtScenes.forEach((sc, idx) => {
      sc.partIndex = Math.min(
        project.partCount - 1,
        Math.floor((idx / Math.max(1, builtScenes.length)) * project.partCount)
      );
    });

    if (project.narrationEnabled && effectiveAudioMode !== 'original_only') {
      project.progressPct = 84;
      project.statusMessage =
        effectiveAudioMode === 'interleaved_hybrid'
          ? 'Sintetizando voz guiada intercalada con el diálogo real de la película...'
          : 'Sintetizando locución de voz con timestamps palabra a palabra...';
      await persistProjectToDisk(project);
      broadcastProjectUpdate(project);

      const BATCH_SIZE = 2;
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
              customPronunciationDict: project.customPronunciationDict,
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
      // Keep the validated timeline if TTS fails; render already retries missing tracks.
    } else {
      project.progressPct = 88;
      project.statusMessage = 'Sincronizando audio original 100% y subtítulos dinámicos...';
      await persistProjectToDisk(project);
      broadcastProjectUpdate(project);
    }

    project.candidatePool = candidates;
    project.scenes = builtScenes;
    project.outputs = {
      ...project.outputs,
      socialCopy: {
        youtubeTitle: plan.socialCopy.hookTitle,
        tiktokHook: plan.socialCopy.hookTitle,
        description: plan.socialCopy.description,
        hashtags: plan.socialCopy.hashtags,
        chaptersText: (() => { let elapsed = 0; return builtScenes.map(sc => { const t = Math.floor(elapsed); elapsed += sc.sourceDurationSec; return `${Math.floor(t/60)}:${String(t%60).padStart(2,'0')} ${sc.actTitle}`; }).join('\n'); })(),
      },
      partSocialCopy: plan.partSocialCopy,
    };
    project.synopsis = plan.synopsis || buildDeterministicSynopsis(project);
    project.sceneIdeas =
      plan.sceneIdeas && plan.sceneIdeas.length > 0
        ? plan.sceneIdeas
        : buildDeterministicSceneIdeas(project);
    project.aiEngineMeta = plan.aiEngineMeta;
    project.analysis = {
      streamResolved: Boolean(resolved.candidate),
      sourceKind: resolved.sourceKind,
      sourceDurationSec,
      sourceWidth,
      sourceHeight,
      streamStartTimeSec,
      isHdr,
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
      aiEngineMeta: plan.aiEngineMeta,
      analyzedAt: Date.now(),
    };
    project.status = 'ready';
    project.progressPct = 100;
    const missingVoices=builtScenes.filter(sc=>!sc.keepOriginalDialogue&&!sc.narrationAudioFile).length;
    const pendingNarrations=project.editorialEvidence&&project.narrationEnabled&&effectiveAudioMode!=='original_only'&&plan.aiEngineMeta?.fallbackUsed?builtScenes.filter(sc=>sc.keepOriginalDialogue&&!sc.narrationText&&(sc.sceneSummary?.includes('narración pendiente')||sc.sceneSummary?.includes('narration pending'))).length:0;
    project.statusMessage = pendingNarrations ? `${builtScenes.length} tomas listas · ${pendingNarrations} narraciones pendientes. Se conserva el audio original; revisa y edita el guion.` : missingVoices ? `${builtScenes.length} escenas listas · ${missingVoices} locuciones pendientes; se reintentarán al exportar.` : project.editorialEvidence ? `${builtScenes.length} tomas verificadas. Revisa vídeo y audio antes de exportar.` : `${builtScenes.length} escenas listas en el editor NLE`;
    project.updatedAt = Date.now();

    await persistProjectToDisk(project);
    broadcastProjectUpdate(project);
    await pruneOldProjectsIfNeeded();
    return project;
  } catch (err) {
    project.status = 'failed';
    const reason=(err as Error)?.message || 'Error analizando la película';
    project.error=reason==='TIMEOUT'?'Se agotó el tiempo de análisis. Puedes volver a analizar sin eliminar el proyecto.':reason;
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
  if (project.status === 'rendering') {
    throw new Error('No se puede modificar el proyecto mientras se está renderizando.');
  }

  if (typeof patch.title === 'string' && patch.title.trim()) {
    project.title = sanitizeClipText(patch.title, 80) || project.title;
  }
  let sourceSettingsChanged = false;
  if (typeof patch.preferLang === 'string' && patch.preferLang.trim()) {
    const nextLang = normalizePreferLangCode(patch.preferLang);
    if (nextLang !== project.preferLang) {
      project.preferLang = nextLang;
      sourceSettingsChanged = true;
    }
  }
  if (patch.directUrl !== undefined) {
    const nextDirect = typeof patch.directUrl === 'string' ? patch.directUrl.trim() : '';
    if (nextDirect !== (project.directUrl || '')) {
      project.directUrl = nextDirect || undefined;
      sourceSettingsChanged = true;
    }
  }
  if (typeof patch.activeSourceLabel === 'string') {
    project.activeSourceLabel = patch.activeSourceLabel.trim().slice(0, 140) || undefined;
  }
  if (typeof patch.activeSourceProvider === 'string') {
    project.activeSourceProvider = patch.activeSourceProvider.trim().slice(0, 80) || undefined;
  }
  if (sourceSettingsChanged) {
    resolvedSourceCache.delete(project.id);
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
  const prevVoiceId = project.voiceId;
  const prevVoiceRate = project.voiceRate;
  const prevDictSig = JSON.stringify(project.customPronunciationDict || {});
  if (patch.dubbingVariant !== undefined) {
    project.dubbingVariant = normalizeDubbingVariant(patch.dubbingVariant, project.preferLang);
  }
  if (patch.avoidHardsubs !== undefined) {
    project.avoidHardsubs = Boolean(patch.avoidHardsubs);
  }
  if (patch.selectedAudioStreamIndex !== undefined) {
    project.selectedAudioStreamIndex =
      typeof patch.selectedAudioStreamIndex === 'number' && Number.isFinite(patch.selectedAudioStreamIndex)
        ? Math.max(0, Math.floor(patch.selectedAudioStreamIndex))
        : undefined;
  }
  if (patch.customPronunciationDict !== undefined && typeof patch.customPronunciationDict === 'object') {
    project.customPronunciationDict = patch.customPronunciationDict;
  }
  if (typeof patch.syncConfidence === 'number' && Number.isFinite(patch.syncConfidence)) {
    project.syncConfidence = Math.max(0, Math.min(1, Number(patch.syncConfidence.toFixed(3))));
  }
  if (patch.voiceProvider !== undefined) {
    project.voiceProvider = normalizeVoiceProvider(patch.voiceProvider);
  }
  if (typeof patch.voiceId === 'string' && patch.voiceId.trim()) {
    project.voiceId = patch.voiceId.trim().slice(0, 64);
  }
  if (typeof patch.voiceRate === 'number' && Number.isFinite(patch.voiceRate)) {
    project.voiceRate = Math.max(0.8, Math.min(1.35, patch.voiceRate));
  }
  const voiceSettingsChanged =
    project.voiceId !== prevVoiceId ||
    Math.abs(project.voiceRate - prevVoiceRate) > 0.01 ||
    JSON.stringify(project.customPronunciationDict || {}) !== prevDictSig;
  if (voiceSettingsChanged && project.scenes.length > 0) {
    project.scenes = project.scenes.map((sc) =>
      sc.keepOriginalDialogue
        ? sc
        : {
            ...sc,
            narrationAudioFile: undefined,
            narrationAudioUrl: undefined,
            narrationDurationSec: undefined,
            wordTimestamps: [],
          }
    );
  }
  if (patch.exportDualVertical !== undefined) {
    project.exportDualVertical = Boolean(patch.exportDualVertical);
  }
  if (patch.viralFactoryMode !== undefined) {
    project.viralFactoryMode = Boolean(patch.viralFactoryMode);
    if (project.viralFactoryMode) {
      project.aspectRatio = '9:16';
      project.introCardEnabled = false;
      if (!project.viralAudioMode) {
        project.viralAudioMode = 'interleaved_hybrid';
      }
    }
  }
  if (typeof patch.interleaveLeadInSec === 'number' && Number.isFinite(patch.interleaveLeadInSec)) {
    project.interleaveLeadInSec = Math.max(0.5, Math.min(7, Number(patch.interleaveLeadInSec.toFixed(1))));
    if ((project.viralAudioMode || 'interleaved_hybrid') === 'interleaved_hybrid') {
      project.scenes = project.scenes.map((sc) => ({
        ...sc,
        narrationDelaySec: sc.keepOriginalDialogue ? 0 : project.interleaveLeadInSec,
      }));
    }
  }
  if (patch.viralAudioMode !== undefined) {
    const mode = normalizeViralAudioMode(patch.viralAudioMode);
    project.viralAudioMode = mode;
    const leadIn = project.interleaveLeadInSec ?? 2.4;
    if (mode === 'original_only') {
      project.narrationEnabled = false;
      project.narrativeStyle = 'no_narrator';
      project.scenes = project.scenes.map((sc) => ({
        ...sc,
        keepOriginalDialogue: true,
        narrationDelaySec: 0,
        originalVolume: 1,
        wordTimestamps:
          sc.wordTimestamps && sc.wordTimestamps.length > 0
            ? sc.wordTimestamps
            : estimateWordTimestampsProportional(sc.subtitleText || sc.narrationText, sc.sourceDurationSec),
      }));
    } else if (mode === 'interleaved_hybrid') {
      project.narrationEnabled = true;
      if (project.narrativeStyle === 'no_narrator') {
        project.narrativeStyle = 'viral_fast';
      }
      project.scenes = project.scenes.map((sc, idx) => {
        const keepOrig = idx % 3 === 1;
        return {
          ...sc,
          keepOriginalDialogue: keepOrig,
          narrationDelaySec: keepOrig ? 0 : leadIn,
          originalVolume: keepOrig ? 1 : 0.96,
        };
      });
    } else {
      project.narrationEnabled = true;
      if (project.narrativeStyle === 'no_narrator') {
        project.narrativeStyle = 'viral_fast';
      }
      project.scenes = project.scenes.map((sc) => ({
        ...sc,
        keepOriginalDialogue: false,
        narrationDelaySec: 0,
        originalVolume: 0.54,
      }));
    }
  }
  if (patch.viralTemplate !== undefined) {
    project.viralTemplate = normalizeViralTemplate(patch.viralTemplate);
  }
  if (typeof patch.povHeaderText === 'string') {
    project.povHeaderText =
      sanitizeClipText(patch.povHeaderText, 48) || `POV: ${project.title.toUpperCase()}`;
  }
  if (patch.partBannerStyle !== undefined) {
    project.partBannerStyle = normalizePartBannerStyle(patch.partBannerStyle);
  }
  if (patch.cliffhangerOutroBadge !== undefined) {
    project.cliffhangerOutroBadge = Boolean(patch.cliffhangerOutroBadge);
  }
  if (patch.antiCopyrightConfig !== undefined) {
    project.antiCopyrightConfig = normalizeAntiCopyrightConfig(patch.antiCopyrightConfig);
  }
  if (patch.tiktokCensorSubtitles !== undefined) {
    project.tiktokCensorSubtitles = Boolean(patch.tiktokCensorSubtitles);
  }
  if (patch.mysteryNoTitleMode !== undefined) {
    project.mysteryNoTitleMode = Boolean(patch.mysteryNoTitleMode);
  }
  if (patch.globalGeoHashtagsMode !== undefined) {
    project.globalGeoHashtagsMode = Boolean(patch.globalGeoHashtagsMode);
  }
  if (typeof patch.coldOpenNoSubsSec === 'number' && Number.isFinite(patch.coldOpenNoSubsSec)) {
    project.coldOpenNoSubsSec = Math.max(0, Math.min(12, Math.round(patch.coldOpenNoSubsSec)));
  }
  if (patch.showMovieTitle !== undefined) project.showMovieTitle = Boolean(patch.showMovieTitle);
  if (patch.showPartNumber !== undefined) project.showPartNumber = Boolean(patch.showPartNumber);
  if (patch.showProgressBar !== undefined) project.showProgressBar = Boolean(patch.showProgressBar);
  if (patch.separateParts !== undefined) project.separateParts = Boolean(patch.separateParts);
  if (patch.combinedVideo !== undefined) project.combinedVideo = Boolean(patch.combinedVideo);
  if (patch.optimizeRepeatedCamera !== undefined) {
    project.optimizeRepeatedCamera = Boolean(patch.optimizeRepeatedCamera);
  }
  if (
    patch.exportProfile === 'viral_growth_55s' ||
    patch.exportProfile === 'viral_standard_75s' ||
    patch.exportProfile === 'classic'
  ) {
    project.exportProfile = patch.exportProfile as CineStudioExportProfile;
  }
  if (
    patch.endingMode === 'cliffhanger_cut' ||
    patch.endingMode === 'seamless_loop' ||
    patch.endingMode === 'fade_black'
  ) {
    project.endingMode = patch.endingMode as CineStudioEndingMode;
  }
  if (patch.hideMovieTitleInSeo !== undefined) {
    project.hideMovieTitleInSeo = Boolean(patch.hideMovieTitleInSeo);
  }
  if (typeof patch.clipPlaybackRate === 'number' && Number.isFinite(patch.clipPlaybackRate)) {
    project.clipPlaybackRate = Math.max(0.9, Math.min(1.25, patch.clipPlaybackRate));
  }
  if (patch.sfxEnabled !== undefined) {
    project.sfxEnabled = Boolean(patch.sfxEnabled);
  }
  if (typeof patch.sfxVolume === 'number' && Number.isFinite(patch.sfxVolume)) {
    project.sfxVolume = Math.max(0.05, Math.min(0.85, patch.sfxVolume));
  }
  if (patch.hookSoundId !== undefined && isValidHookSoundId(patch.hookSoundId)) {
    project.hookSoundId = patch.hookSoundId;
    if (patch.hookSoundId !== 'none' && patch.sfxEnabled === undefined) {
      project.sfxEnabled = true;
    }
  }
  if (typeof patch.targetLufs === 'number' && Number.isFinite(patch.targetLufs)) {
    project.targetLufs = Math.max(-24, Math.min(-9, patch.targetLufs));
  }
  if (typeof patch.truePeakDb === 'number' && Number.isFinite(patch.truePeakDb)) {
    project.truePeakDb = Math.max(-3, Math.min(0, patch.truePeakDb));
  }
  if (
    patch.exportQualityProfile === 'light' ||
    patch.exportQualityProfile === 'balanced' ||
    patch.exportQualityProfile === 'high'
  ) {
    project.exportQualityProfile = patch.exportQualityProfile;
  }
  if (typeof patch.maxPartSizeMb === 'number' && Number.isFinite(patch.maxPartSizeMb)) {
    project.maxPartSizeMb = Math.max(5, Math.min(250, Math.round(patch.maxPartSizeMb)));
  }
  if (patch.targetFps === 24 || patch.targetFps === 25 || patch.targetFps === 30) {
    project.targetFps = patch.targetFps;
  }
  if (typeof patch.srtOffsetMs === 'number' && Number.isFinite(patch.srtOffsetMs)) {
    project.srtOffsetMs = Math.max(-600_000, Math.min(600_000, Math.round(patch.srtOffsetMs)));
  }
  if (typeof patch.srtDriftRatio === 'number' && Number.isFinite(patch.srtDriftRatio)) {
    project.srtDriftRatio = Math.max(0.95, Math.min(1.05, Number(patch.srtDriftRatio.toFixed(6))));
  }
  if (patch.captionsConfig && typeof patch.captionsConfig === 'object') {
    project.captionsConfig = { ...(project.captionsConfig || {}), ...patch.captionsConfig };
  }
  if (patch.audioMixConfig && typeof patch.audioMixConfig === 'object') {
    project.audioMixConfig = { ...(project.audioMixConfig || {}), ...patch.audioMixConfig };
  }
  if (patch.voiceFitConfig && typeof patch.voiceFitConfig === 'object') {
    project.voiceFitConfig = { ...(project.voiceFitConfig || {}), ...patch.voiceFitConfig };
  }
  if ((patch.partCount !== undefined || patch.targetDurationMin !== undefined) && project.scenes.length > 0) {
    project.scenes.forEach((sc, idx) => {
      sc.partIndex = Math.min(
        project.partCount - 1,
        Math.floor((idx / Math.max(1, project.scenes.length)) * project.partCount)
      );
    });
    if (patch.targetDurationMin !== undefined || patch.partCount !== undefined) {
      const targetSecPerPart = project.viralFactoryMode
        ? resolveViralTargetSecPerPart(project.targetDurationMin)
        : Math.max(30, Math.round((project.targetDurationMin * 60) / Math.max(1, project.partCount)));
      const totalTargetSec = project.partCount * targetSecPerPart;
      const perSceneSec = Math.max(
        project.viralFactoryMode ? 17 : 8,
        Math.min(36, Math.round(totalTargetSec / Math.max(1, project.scenes.length)))
      );
      const orderedScenes = [...project.scenes].sort((a, b) => a.sourceStartSec - b.sourceStartSec);
      const sourceLimit = project.editorialEvidence
        ? project.analysis?.antiSpoilerMaxSec ?? project.analysis?.sourceDurationSec ?? 5400
        : project.analysis?.sourceDurationSec ?? 5400;
      orderedScenes.forEach((sc, idx) => {
        if (project.editorialEvidence) {
          const nextStart = orderedScenes[idx + 1]?.sourceStartSec;
          const maxAvailable = Math.max(3, Math.min(sourceLimit, nextStart ?? sourceLimit) - sc.sourceStartSec);
          sc.sourceDurationSec = Math.max(3, Math.min(perSceneSec, Math.floor(maxAvailable * 1000) / 1000));
        } else {
          sc.sourceDurationSec = perSceneSec;
        }
      });
    }
    ensureMinimumViralPartDurations(project);
    if (patch.partCount !== undefined) {
      const totalParts = project.partCount;
      const slugTag = `#${project.title.replace(/[^a-zA-Z0-9]/g, '').slice(0, 18) || 'pelicula'}`;
      project.outputs.partSocialCopy = Array.from({ length: totalParts }, (_, p) => {
        const hasNext = p + 1 < totalParts;
        return {
          partIndex: p,
          tiktokHook: hasNext
            ? `Nadie esperaba lo que pasa en "${project.title}" 😱 (PARTE ${p + 1}/${totalParts}) · Sigue para la Parte ${p + 2}`
            : `El desenlace de "${project.title}" que dejó a todos en shock 🔥 (PARTE FINAL ${p + 1}/${totalParts})`,
          tiktokCaption: `${project.title} — Parte ${p + 1} de ${totalParts}. ${
            hasNext ? `La Parte ${p + 2} ya está en el perfil.` : '¿Qué película resumimos ahora?'
          }`,
          mysteryCaption:
            'Una pequeña acción puede cambiar muchas cosas 👀 | Películas completas en el enlace de nuestra BIO 🔥',
          pinnedSearchComment: `🔍 Película: ${project.title.toUpperCase()}${project.year ? ` (${project.year})` : ''} · Parte ${p + 1}/${totalParts} completa en el enlace de la BIO`,
          tiktokHashtags: [
            '#peliculas',
            '#clipsdepeliculas',
            '#tiktokcine',
            `#parte${p + 1}`,
            slugTag,
            '#fyp',
            '#parati',
          ],
        };
      });
    }
  }

  if (Array.isArray(patch.scenes)) {
    const srcDur = project.analysis?.sourceDurationSec || 5400;
    const antiMax = project.spoilerFree ? Math.round(srcDur * 0.68) : srcDur;
    const projDir = getCineStudioProjectDir(project.id);
    const existingSceneMap = new Map(project.scenes.map((sc) => [sc.id, sc]));
    project.scenes = patch.scenes
      .filter((s) => s && typeof s.id === 'string')
      .slice(0, 96)
      .map((s) => {
        const existing = existingSceneMap.get(s.id);
        const textChanged = Boolean(
          existing && String(s.narrationText || '').trim() !== String(existing.narrationText || '').trim()
        );
        const safeAudioFile =
          !textChanged &&
          !voiceSettingsChanged &&
          existing?.narrationAudioFile &&
          path.resolve(existing.narrationAudioFile).startsWith(projDir + path.sep)
            ? existing.narrationAudioFile
            : undefined;
        const narrationDelaySec = Number.isFinite(Number(s.narrationDelaySec))
          ? Math.max(0, Math.min(8, Number(Number(s.narrationDelaySec).toFixed(1))))
          : existing?.narrationDelaySec;
        return {
          ...s,
          motionLayers: normalizeMotionLayers(s.motionLayers===undefined?existing?.motionLayers:s.motionLayers),
          narrationAudioFile: safeAudioFile,
          narrationAudioUrl: safeAudioFile ? existing?.narrationAudioUrl : undefined,
          narrationDurationSec: safeAudioFile ? existing?.narrationDurationSec : undefined,
          wordTimestamps: textChanged || voiceSettingsChanged ? [] : s.wordTimestamps,
          narrationDelaySec,
          sourceStartSec: Math.max(0, Math.min(antiMax, Number(s.sourceStartSec) || 0)),
          sourceDurationSec: Math.max(3, Math.min(90, Number(s.sourceDurationSec) || 10)),
          trimInSec: Math.max(0, Math.min(20, Number(s.trimInSec) || 0)),
          trimOutSec: Math.max(0, Math.min(20, Number(s.trimOutSec) || 0)),
          speed: Math.max(0.5, Math.min(2.0, Number(s.speed) || 1)),
          partIndex: Math.max(0, Math.min(project.partCount - 1, Number(s.partIndex) || 0)),
          focalPanRatio: Math.max(0.1, Math.min(0.9, Number(s.focalPanRatio) || 0.5)),
          originalVolume: Number.isFinite(Number(s.originalVolume))
            ? Math.max(0, Math.min(1, Number(s.originalVolume)))
            : 0.96,
        };
      });
  } else if (project.spoilerFree && project.analysis?.sourceDurationSec) {
    const maxSec = Math.round(project.analysis.sourceDurationSec * 0.68);
    project.scenes = project.scenes.filter((sc) => sc.sourceStartSec <= maxSec);
  }

  if (Array.isArray(patch.scenes) && project.editorialEvidence && project.aiEngineMeta?.fallbackUsed && project.aiEngineMeta.model === 'verified-draft') {
    const pending=project.scenes.filter(sc=>sc.keepOriginalDialogue&&!sc.narrationText&&/narración pendiente|narration pending/i.test(sc.sceneSummary||'')).length;
    project.aiEngineMeta={...project.aiEngineMeta,fallbackReason:pending?`${pending} tomas conservadas con audio original; narración pendiente.`:'Guion editado. Revisa las voces y el montaje antes de exportar.',updatedAt:Date.now()};
    project.statusMessage=pending?`${project.scenes.length} tomas listas · ${pending} narraciones pendientes.`:'Guion actualizado. Revisa y exporta el montaje.';
  }

  // Synthesize missing TTS in background if user switched a scene or project into interleaved/guided mode
  if (
    project.narrationEnabled &&
    (project.viralAudioMode || 'interleaved_hybrid') !== 'original_only' &&
    project.scenes.some((sc) => !sc.keepOriginalDialogue && (!sc.narrationAudioFile || !fs.existsSync(sc.narrationAudioFile)))
  ) {
    const projDir = getCineStudioProjectDir(project.id);
    await Promise.all(
      project.scenes.map(async (sc) => {
        if (sc.keepOriginalDialogue) return;
        if (sc.narrationAudioFile && fs.existsSync(sc.narrationAudioFile)) return;
        const tts = await synthesizeNarrationWithTimestamps({
          text: sc.narrationText,
          voiceId: project.voiceId,
          voiceProvider: project.voiceProvider,
          voiceRate: project.voiceRate,
          preferLang: project.preferLang,
          customPronunciationDict: project.customPronunciationDict,
          outputDir: projDir,
          fileStem: `tts_${sc.id}_${Date.now().toString(36)}`,
        }).catch(() => null);
        if (tts?.ok && tts.audioPath) {
          const fname = path.basename(tts.audioPath);
          sc.narrationAudioFile = tts.audioPath;
          sc.narrationAudioUrl = `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files/${encodeURIComponent(fname)}`;
          sc.narrationDurationSec = tts.durationSec;
          sc.wordTimestamps = tts.wordTimestamps;
        }
      })
    );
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
    voiceProvider: 'edge',
    voiceRate,
    preferLang: project.preferLang,
    customPronunciationDict: project.customPronunciationDict,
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

export async function updateProjectSceneWords(
  projectId: string,
  sceneId: string,
  rawWords: ReadonlyArray<{ text: string; startSec: number; endSec: number; probability?: number; lowConfidence?: boolean }>
): Promise<{ project: CineStudioProject; scene: CineStudioSceneClip } | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  const idx = project.scenes.findIndex((s) => s.id === sceneId);
  if (idx < 0) return null;

  const cleaned = rawWords
    .map((w) => {
      const text = String(w.text || '').trim().slice(0, 80);
      const startSec = Number.isFinite(w.startSec) ? Math.max(0, Number(w.startSec.toFixed(3))) : 0;
      const endSec = Number.isFinite(w.endSec)
        ? Math.max(startSec + 0.05, Number(w.endSec.toFixed(3)))
        : startSec + 0.2;
      const prob =
        typeof w.probability === 'number' && Number.isFinite(w.probability)
          ? Math.max(0, Math.min(1, Number(w.probability.toFixed(4))))
          : undefined;
      return {
        text,
        startSec,
        endSec,
        startMs: secToMs(startSec),
        endMs: secToMs(endSec),
        ...(prob !== undefined ? { probability: prob } : {}),
        ...(w.lowConfidence ? { lowConfidence: true } : {}),
      };
    })
    .filter((w) => w.text.length > 0 && isMeaningfulSubtitleText(w.text))
    .sort((a, b) => a.startSec - b.startSec);

  const scene = { ...project.scenes[idx] };
  scene.wordTimestamps = cleaned;
  scene.subtitleText = cleaned.map((w) => w.text).join(' ').slice(0, 1200);
  scene.captionSource = 'manual_edit';
  scene.captionFallbackUsed = false;

  project.scenes[idx] = scene;
  project.updatedAt = Date.now();
  await persistProjectToDisk(project);
  broadcastProjectUpdate(project);
  return { project, scene };
}

export async function regenerateProjectSubtitles(
  projectId: string,
  opts: {
    sceneId?: string;
    mode?: 'whisper' | 'srt' | 'hybrid';
    language?: string;
    skipCache?: boolean;
  } = {}
): Promise<{
  project: CineStudioProject;
  updatedCount: number;
  fallbackCount: number;
  scenes: Array<{
    sceneId: string;
    captionSource: string;
    wordCount: number;
    fallbackUsed: boolean;
    fallbackReason?: string;
    warnings?: string[];
  }>;
} | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;

  const mode = opts.mode || project.whisperMode || 'hybrid';
  const language = normalizeWhisperLanguageCode(opts.language || project.whisperLanguage || project.preferLang);
  project.whisperMode = mode;
  project.whisperLanguage = language;

  const targetIndices = opts.sceneId
    ? project.scenes
        .map((s, i) => (s.id === opts.sceneId ? i : -1))
        .filter((i) => i >= 0)
    : project.scenes.map((_, i) => i);

  if (targetIndices.length === 0) {
    return null;
  }

  const workDir = path.join(getCineStudioProjectDir(projectId), 'whisper_regen_tmp');
  await fs.promises.mkdir(workDir, { recursive: true });
  const results: Array<{
    sceneId: string;
    captionSource: string;
    wordCount: number;
    fallbackUsed: boolean;
    fallbackReason?: string;
    warnings?: string[];
  }> = [];

  let updatedCount = 0;
  let fallbackCount = 0;

  try {
    for (const idx of targetIndices) {
      const scene = { ...project.scenes[idx] };
      const clipDurSec = Math.max(1, scene.sourceDurationSec || 5);
      const speed = Number.isFinite(scene.speed) && scene.speed > 0.25 ? scene.speed : 1.0;

      // Narration scene with existing audio file -> transcribe narration directly via Whisper HTTP
      if (!scene.keepOriginalDialogue && scene.narrationAudioFile && fs.existsSync(scene.narrationAudioFile)) {
        if (mode === 'srt') {
          scene.captionSource = 'tts_word_boundary';
          scene.captionTimingSource = 'tts_exact';
          scene.captionFallbackUsed = false;
          scene.captionFallbackReason = undefined;
          results.push({
            sceneId: scene.id,
            captionSource: 'tts_word_boundary',
            wordCount: scene.wordTimestamps.length,
            fallbackUsed: false,
          });
          project.scenes[idx] = scene;
          updatedCount += 1;
          continue;
        }
        const narRes = await transcribeNarrationAudioWithWhisper({
          audioPath: scene.narrationAudioFile,
          referenceText: scene.narrationText || scene.subtitleText,
          language,
          playbackRate: 1.0,
          workDir,
          fileStem: scene.id,
        });
        if (narRes.ok && narRes.words.length > 0) {
          scene.wordTimestamps = narRes.words;
          scene.subtitleText = narRes.text || scene.subtitleText;
          scene.captionSource = narRes.captionSource;
          scene.captionTimingSource = 'whisper_http';
          scene.captionFallbackUsed = false;
          scene.captionFallbackReason = undefined;
          scene.captionWarnings = narRes.warnings;
          scene.detectedLanguage = narRes.detectedLanguage;
          scene.detectedLanguageProbability = narRes.detectedLanguageProbability;
        } else {
          scene.captionFallbackUsed = narRes.fallbackUsed;
          scene.captionFallbackReason = narRes.fallbackReason;
          scene.captionWarnings = narRes.warnings;
          if (narRes.fallbackUsed) fallbackCount += 1;
        }
        project.scenes[idx] = scene;
        updatedCount += 1;
        results.push({
          sceneId: scene.id,
          captionSource: scene.captionSource || narRes.captionSource,
          wordCount: scene.wordTimestamps.length,
          fallbackUsed: Boolean(scene.captionFallbackUsed),
          fallbackReason: scene.captionFallbackReason,
          warnings: scene.captionWarnings,
        });
        continue;
      }

      // Dialogue / preview clip -> use selective preview file or local rendered source if present
      const candidateAudioPath =
        scene.selectivePreviewFile && fs.existsSync(scene.selectivePreviewFile)
          ? scene.selectivePreviewFile
          : project.directUrl && fs.existsSync(project.directUrl)
            ? project.directUrl
            : '';

      const fallbackCues =
        isMeaningfulSubtitleText(scene.subtitleText || scene.dialogueLine || '')
          ? [
              {
                startSec: 0.05,
                endSec: Math.max(0.5, clipDurSec / speed - 0.05),
                text: (scene.subtitleText || scene.dialogueLine || '').trim(),
                isClipDialogue: true,
              },
            ]
          : [];

      const resolved = await resolveClipDialogueCaptionCues({
        inputPath: candidateAudioPath,
        isLocalInput: Boolean(candidateAudioPath),
        srcHasAudio: Boolean(candidateAudioPath),
        seekSec: candidateAudioPath === scene.selectivePreviewFile ? 0 : Math.max(0, scene.sourceStartSec),
        sourceDurSec: clipDurSec,
        finalTargetDurSec: Math.max(0.8, clipDurSec / speed),
        playbackRate: speed,
        audioLang: language,
        whisperMode: mode,
        audioStreamIndex:
          typeof project.selectedAudioStreamIndex === 'number'
            ? project.selectedAudioStreamIndex
            : null,
        skipCache: opts.skipCache,
        workDir,
        fileStem: scene.id,
        matchedSrtCues: fallbackCues,
        fallbackText: scene.subtitleText || scene.dialogueLine || '',
        maxWordsPerChunk: Math.max(2, Math.min(4, project.captionsConfig?.maxWordsPerBlock || 2)),
      });

      if (resolved.words.length > 0) {
        scene.wordTimestamps = resolved.words;
        scene.subtitleText = resolved.words.map((w) => w.text).join(' ').slice(0, 1200);
      }
      scene.captionSource = resolved.captionSource;
      scene.captionTimingSource =
        resolved.captionSource === 'whisper_http'
          ? 'whisper_http'
          : resolved.captionSource === 'whisper_cpp'
            ? 'whisper_cpp'
            : resolved.captionSource === 'ffmpeg_whisper'
              ? 'ffmpeg_whisper'
              : 'srt_aligned';
      scene.captionFallbackUsed = Boolean(resolved.fallbackUsed);
      scene.captionFallbackReason = resolved.fallbackReason;
      scene.captionWarnings = resolved.warnings;
      scene.detectedLanguage = resolved.detectedLanguage;
      scene.detectedLanguageProbability = resolved.detectedLanguageProbability;
      if (scene.captionFallbackUsed) fallbackCount += 1;

      project.scenes[idx] = scene;
      updatedCount += 1;
      results.push({
        sceneId: scene.id,
        captionSource: resolved.captionSource,
        wordCount: scene.wordTimestamps.length,
        fallbackUsed: Boolean(resolved.fallbackUsed),
        fallbackReason: resolved.fallbackReason,
        warnings: resolved.warnings,
      });
    }
  } finally {
    await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }

  project.updatedAt = Date.now();
  await persistProjectToDisk(project);
  broadcastProjectUpdate(project);
  return { project, updatedCount, fallbackCount, scenes: results };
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

export async function runCineStudioAiAssistAction(
  projectId: string,
  opts: {
    action: CineStudioAiAssistAction;
    sceneId?: string;
    instruction?: string;
    requestId?: string;
  }
): Promise<CineStudioAiAssistResult | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;

  const result = await runCineStudioAiToolAction({
    project,
    action: opts.action,
    sceneId: opts.sceneId,
    instruction: opts.instruction,
    requestId: opts.requestId,
  });

  projectsMap.set(projectId, result.project);
  await persistProjectToDisk(result.project);
  broadcastProjectUpdate(result.project);
  return result;
}

export async function cancelCineStudioRender(projectId: string): Promise<CineStudioProject | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  const queuedIdx = pendingRenderQueue.findIndex((item) => item.projectId === projectId);
  if (queuedIdx >= 0) {
    pendingRenderQueue.splice(queuedIdx, 1);
  }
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
  void publishCineRenderQueueState();
  return project;
}

export async function deleteCineStudioProject(projectId: string): Promise<boolean> {
  if (!isValidCineStudioProjectId(projectId)) return false;
  const queuedIdx = pendingRenderQueue.findIndex((item) => item.projectId === projectId);
  if (queuedIdx >= 0) {
    pendingRenderQueue.splice(queuedIdx, 1);
  }
  const ctrl = activeControllers.get(projectId);
  if (ctrl) {
    ctrl.abort();
    activeControllers.delete(projectId);
  }
  cancelProjectReferencePackV3(projectId);
  refPackJobs.delete(projectId);
  internalSourcePaths.delete(projectId);
  resolvedSourceCache.delete(projectId);
  const existed = projectsMap.delete(projectId);
  const dir = getCineStudioProjectDir(projectId);
  const dirExisted = fs.existsSync(dir);
  await Promise.all([
    fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {}),
    process.env.VITEST
      ? Promise.resolve(false)
      : deleteCineStudioProjectFromPostgres(projectId).catch(() => false),
  ]);
  void publishCineRenderQueueState();
  return existed || dirExisted;
}

export class CineStudioRenderBlockedError extends Error {
  readonly code: CineStudioExportBlockCode;
  readonly blockingIssues: CineStudioErrorReportIssue[];
  readonly canOverride: boolean;
  readonly statusCode: number;

  constructor(opts: {
    message: string;
    code: CineStudioExportBlockCode;
    blockingIssues?: CineStudioErrorReportIssue[];
    canOverride?: boolean;
  }) {
    super(opts.message);
    this.name = 'CineStudioRenderBlockedError';
    this.code = opts.code;
    this.blockingIssues = opts.blockingIssues ?? [];
    this.canOverride = Boolean(opts.canOverride);
    this.statusCode = opts.code === 'QUALITY_GATE_BLOCKED' ? 422 : 400;
  }
}

async function acquireCineRenderDistributedLock(
  signal: AbortSignal,
  onWaiting?: () => void
): Promise<DistributedLockHandle | null> {
  if (process.env.VITEST) return null;
  const deadline = Date.now() + 10 * 60 * 1000;
  let notifiedWaiting = false;
  while (!signal.aborted && Date.now() < deadline) {
    const handle = await redisAcquireLock(CINE_RENDER_LOCK_KEY, CINE_RENDER_LOCK_TTL_MS);
    lastRenderLockBackend = handle.backend;
    if (handle.acquired) {
      return handle;
    }
    if (!notifiedWaiting) {
      notifiedWaiting = true;
      onWaiting?.();
    }
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 1500);
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true }
      );
    });
  }
  if (!signal.aborted) {
    throw new Error(
      'El motor de renderizado está ocupado con otro trabajo y se agotó el tiempo de espera. Reintenta en unos instantes.'
    );
  }
  return null;
}

function drainCineRenderQueue(): void {
  const maxConcurrent = Math.max(1, ENV.cineMaxConcurrentRenders);
  while (activeRenderCount < maxConcurrent && pendingRenderQueue.length > 0) {
    const nextJob = pendingRenderQueue.shift();
    if (!nextJob) break;
    const project = projectsMap.get(nextJob.projectId);
    if (!project || nextJob.controller.signal.aborted) {
      if (activeControllers.get(nextJob.projectId) === nextJob.controller) {
        activeControllers.delete(nextJob.projectId);
      }
      continue;
    }

    activeRenderCount += 1;
    void publishCineRenderQueueState();

    void (async () => {
      let lockHandle: DistributedLockHandle | null = null;
      let lockHeartbeat: NodeJS.Timeout | null = null;
      try {
        lockHandle = await acquireCineRenderDistributedLock(nextJob.controller.signal, () => {
          project.statusMessage = 'Esperando turno en el motor de renderizado…';
          project.updatedAt = Date.now();
          broadcastProjectUpdate(project);
        });
        if (nextJob.controller.signal.aborted) {
          throw new Error('Cancelado');
        }
        if (lockHandle) {
          lockHeartbeat = setInterval(() => {
            if (lockHandle) {
              void redisExtendLock(lockHandle, CINE_RENDER_LOCK_TTL_MS).catch(() => {});
            }
          }, 30_000);
          lockHeartbeat.unref();
        }
        await executeRenderPipeline(project, nextJob.controller.signal, {
          onlyPartNumber: nextJob.onlyPartNumber,
          renderScope: nextJob.renderScope,
        });
      } catch (err) {
        const message = (err as Error)?.message || 'Error iniciando el renderizado MP4';
        logger.warn(
          { projectId: project.id, err: message },
          'cinestudio_render_pipeline_error'
        );
        if (project.status === 'rendering') {
          if (nextJob.controller.signal.aborted) {
            project.status = 'cancelled';
            project.statusMessage = 'Renderizado cancelado';
          } else {
            project.status = 'failed';
            project.error = message;
            project.statusMessage = message;
            if (project.partRenderProgress) {
              project.partRenderProgress = project.partRenderProgress.map((entry) =>
                entry.status === 'completed' || entry.status === 'pending'
                  ? entry
                  : { ...entry, status: 'failed', error: message, message }
              );
            }
          }
          project.updatedAt = Date.now();
          await persistProjectToDisk(project).catch(() => {});
          broadcastProjectUpdate(project);
        }
      } finally {
        if (lockHeartbeat) {
          clearInterval(lockHeartbeat);
        }
        if (lockHandle) {
          await redisReleaseLock(lockHandle).catch(() => {});
        }
        if (activeControllers.get(project.id) === nextJob.controller) {
          activeControllers.delete(project.id);
        }
        activeRenderCount = Math.max(0, activeRenderCount - 1);
        void publishCineRenderQueueState();
        drainCineRenderQueue();
      }
    })();
  }
}

export async function startCineStudioProjectRender(
  projectId: string,
  opts?: { partNumber?: number; ignoreBlockingErrors?: boolean; renderScope?: 'parts' | 'viral_clips' | 'all' }
): Promise<CineStudioProject | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  const isActivelyRunningOrQueued =
    activeControllers.has(projectId) ||
    pendingRenderQueue.some((item) => item.projectId === projectId);
  if (project.status === 'rendering' && isActivelyRunningOrQueued) {
    return project;
  }

  const onlyPartNumber =
    typeof opts?.partNumber === 'number' && Number.isFinite(opts.partNumber)
      ? Math.round(opts.partNumber)
      : undefined;
  const renderScope: 'parts' | 'viral_clips' | 'all' =
    onlyPartNumber !== undefined
      ? 'parts'
      : opts?.renderScope ||
        (project.scenes.length === 0 && project.viralClips && project.viralClips.length > 0
          ? 'viral_clips'
          : project.viralClips && project.viralClips.length > 0
            ? 'all'
            : 'parts');

  const validation = validateProjectForRender(project, { ...opts, renderScope });
  if (!validation.ok) {
    throw new CineStudioRenderBlockedError({
      message: validation.error || 'No se puede iniciar el renderizado MP4.',
      code: validation.code || 'TIMELINE_INVALID',
      blockingIssues: validation.blockingIssues,
      canOverride: validation.canOverride,
    });
  }

  const prevCtrl = activeControllers.get(projectId);
  if (prevCtrl) prevCtrl.abort();
  const controller = new AbortController();
  activeControllers.set(projectId, controller);

  const willQueue = activeRenderCount >= Math.max(1, ENV.cineMaxConcurrentRenders);
  project.status = 'rendering';
  project.progressPct = willQueue ? 2 : 5;
  project.error = undefined;
  project.partRenderProgress =
    renderScope === 'viral_clips'
      ? project.partRenderProgress
      : buildInitialPartRenderProgress(project, onlyPartNumber);
  project.viralClipRenderProgress =
    renderScope !== 'parts' && Array.isArray(project.viralClips) && project.viralClips.length > 0
      ? buildInitialViralClipRenderProgress(project)
      : project.viralClipRenderProgress;
  const partLabel =
    renderScope === 'viral_clips'
      ? `${project.viralClips?.length || 0} clips virales`
      : onlyPartNumber
        ? `Parte ${onlyPartNumber}`
        : `${project.partCount} partes`;
  project.statusMessage = willQueue
    ? `En cola de renderizado (#${pendingRenderQueue.length + 1} · ${partLabel})...`
    : `Preparando render (${partLabel} · ${project.resolution === '1080p' ? '1080×1920' : '720×1280'})...`;
  project.updatedAt = Date.now();
  await persistProjectToDisk(project);
  broadcastProjectUpdate(project);

  pendingRenderQueue.push({ projectId, controller, onlyPartNumber, renderScope });
  void publishCineRenderQueueState();
  drainCineRenderQueue();

  return project;
}

async function resolveCineStudioWorkDir(projectDir: string, projectId: string): Promise<string> {
  const configured = ENV.cineStudioWorkDir;
  if (configured) {
    try {
      await fs.promises.mkdir(configured, { recursive: true });
      await fs.promises.access(configured, fs.constants.W_OK);
      const statfs = await fs.promises.statfs(configured);
      const freeBytes = Number(statfs.bavail) * Number(statfs.bsize);
      if (freeBytes >= 128 * 1024 * 1024) {
        // Lazily prune orphan work_* folders older than 2 hours
        const cutoffMs = Date.now() - 2 * 60 * 60 * 1000;
        void fs.promises
          .readdir(configured, { withFileTypes: true })
          .then(async (entries) => {
            for (const entry of entries) {
              if (!entry.isDirectory() || !entry.name.startsWith('work_')) continue;
              const full = path.join(configured, entry.name);
              const st = await fs.promises.stat(full).catch(() => null);
              if (st && st.mtimeMs < cutoffMs) {
                await fs.promises.rm(full, { recursive: true, force: true }).catch(() => {});
              }
            }
          })
          .catch(() => {});
        const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, '_');
        return path.join(configured, `work_${safeId}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`);
      }
    } catch {
      // fallback to projectDir below
    }
  }
  return path.join(projectDir, `work_${Date.now()}`);
}

async function loadCalibratedDialogueCuesForProject(
  project: CineStudioProject
): Promise<ParsedSubtitleLine[]> {
  const dir = getCineStudioProjectDir(project.id);
  const srtPath = path.join(dir, 'subtitles.srt');
  if (!fs.existsSync(srtPath)) return [];
  const rawSrt = decodeSrtBufferSafe(await fs.promises.readFile(srtPath).catch(() => Buffer.alloc(0)));
  if (!rawSrt.trim()) return [];
  const rawCues = parseSrtOrVttText(rawSrt);
  if (rawCues.length === 0) return [];
  const timing = {
    srtOffsetMs: project.srtOffsetMs ?? 0,
    srtDriftRatio: project.srtDriftRatio ?? 1.0,
    streamStartTimeSec: project.analysis?.streamStartTimeSec ?? 0,
  };
  return rawCues.map((c) => {
    const startSec = Number(srtTimeToVideoSec(c.startSec, timing).toFixed(3));
    const endSec = Number(Math.max(startSec + 0.15, srtTimeToVideoSec(c.endSec, timing)).toFixed(3));
    return { startSec, endSec, text: c.text };
  });
}

async function executeRenderPipeline(
  project: CineStudioProject,
  signal: AbortSignal,
  opts?: { onlyPartNumber?: number; renderScope?: 'parts' | 'viral_clips' | 'all' }
): Promise<void> {
  const dir = getCineStudioProjectDir(project.id);
  const workDir = await resolveCineStudioWorkDir(dir, project.id);
  await fs.promises.mkdir(workDir, { recursive: true });
  const onlyPartIdx =
    typeof opts?.onlyPartNumber === 'number' && opts.onlyPartNumber >= 1
      ? opts.onlyPartNumber - 1
      : null;
  const renderScope: 'parts' | 'viral_clips' | 'all' =
    onlyPartIdx !== null
      ? 'parts'
      : opts?.renderScope ||
        (project.scenes.length === 0 && project.viralClips && project.viralClips.length > 0
          ? 'viral_clips'
          : project.viralClips && project.viralClips.length > 0
            ? 'all'
            : 'parts');
  const scenesToRender =
    renderScope === 'viral_clips'
      ? []
      : onlyPartIdx !== null
        ? project.scenes.filter((sc) => sc.partIndex === onlyPartIdx)
        : project.scenes;
  const shouldRenderParts = renderScope !== 'viral_clips' && scenesToRender.length > 0;
  const shouldRenderViralClips =
    renderScope !== 'parts' &&
    onlyPartIdx === null &&
    Array.isArray(project.viralClips) &&
    project.viralClips.length > 0;

  let releaseCachedMediaPin: (() => void) | null = null;
  try {
    const resolved = await resolveWorkingSourceCandidate({ project });
    if (!resolved.candidate) {
      throw new Error('La fuente de vídeo no está disponible en este momento');
    }
    const calibratedDialogueCues = await loadCalibratedDialogueCuesForProject(project);

    // Step 1: Ensure fresh TTS audio for every narrated scene lacking a valid audio file (bounded parallel pool)
    if (
      shouldRenderParts &&
      project.narrationEnabled &&
      (project.viralAudioMode || 'interleaved_hybrid') !== 'original_only'
    ) {
      project.progressPct = 12;
      project.statusMessage = 'Sincronizando pistas de locución de voz...';
      broadcastProjectUpdate(project);

      const narratedScenes = scenesToRender.filter((sc) => !sc.keepOriginalDialogue);
      if (narratedScenes.length > 0) {
        const ttsConcurrency = Math.max(1, Math.min(ENV.cineTtsConcurrency, narratedScenes.length));
        const ttsAbort = new AbortController();
        const onParentAbortTts = () => ttsAbort.abort();
        signal.addEventListener('abort', onParentAbortTts, { once: true });
        let nextTtsIdx = 0;
        let firstTtsError: Error | null = null;

        const runTtsWorker = async () => {
          while (!ttsAbort.signal.aborted) {
            const idx = nextTtsIdx;
            nextTtsIdx += 1;
            if (idx >= narratedScenes.length) return;
            const sc = narratedScenes[idx];
            if (signal.aborted || ttsAbort.signal.aborted) return;

            let hasValidCachedTts = false;
            if (sc.narrationAudioFile && fs.existsSync(sc.narrationAudioFile)) {
              const cachedDur = await probeClipDurationSec(sc.narrationAudioFile).catch(() => null);
              if (cachedDur && cachedDur > 0.1) {
                hasValidCachedTts = true;
              } else {
                await fs.promises.rm(sc.narrationAudioFile, { force: true }).catch(() => {});
                sc.narrationAudioFile = undefined;
                sc.narrationAudioUrl = undefined;
                sc.narrationDurationSec = undefined;
              }
            }
            if (!hasValidCachedTts && !ttsAbort.signal.aborted) {
              const tts = await synthesizeNarrationWithTimestamps({
                text: sc.narrationText,
                voiceId: project.voiceId,
                voiceProvider: project.voiceProvider,
                voiceRate: project.voiceRate,
                emotion: sc.emotion,
                preferLang: project.preferLang,
                customPronunciationDict: project.customPronunciationDict,
                outputDir: dir,
                fileStem: `tts_${sc.id}_${Date.now().toString(36)}`,
                signal: ttsAbort.signal,
              }).catch(() => null);
              if (tts?.ok && tts.audioPath) {
                const fname = path.basename(tts.audioPath);
                sc.narrationAudioFile = tts.audioPath;
                sc.narrationAudioUrl = `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files/${encodeURIComponent(fname)}`;
                sc.narrationDurationSec = tts.durationSec;
                sc.wordTimestamps = tts.wordTimestamps;
              } else if (project.editorialEvidence && !ttsAbort.signal.aborted) {
                firstTtsError = new Error(
                  `No se pudo generar la voz de ${sc.actTitle}. Reintenta o selecciona audio original.`
                );
                ttsAbort.abort();
                return;
              }
            }
          }
        };

        try {
          await Promise.all(Array.from({ length: ttsConcurrency }, () => runTtsWorker()));
        } finally {
          signal.removeEventListener('abort', onParentAbortTts);
        }
        if (signal.aborted) throw new Error('Cancelado');
        if (firstTtsError) throw firstTtsError;
      }
    }

    // Reconcile part durations globally after TTS synthesis so rendered MP4s respect minimum targetDurationSec
    if (shouldRenderParts && project.scenes.length > 0) {
      const reconciledRender = reconcilePartDurationsToMinimum({
        scenes: project.scenes,
        partMeta: project.partMeta,
        defaultPartTargetSec:
          project.exportProfile === 'viral_growth_55s'
            ? 55
            : project.exportProfile === 'viral_standard_75s'
              ? 75
              : undefined,
        sourceDurationSec: project.analysis?.sourceDurationSec,
        voiceRate: project.voiceRate,
        clipPlaybackRate: project.clipPlaybackRate,
        language: project.dubbingVariant || project.preferLang,
        narrationEnabled: project.narrationEnabled,
      });
      project.scenes = reconciledRender.scenes;
      if (reconciledRender.adjustments.length > 0) {
        logger.info(
          `[CineStudio] Reconciled short part durations pre-render (${project.id}): ` +
            reconciledRender.adjustments
              .map((a) => `P${a.partNumber}: ${a.beforeSec}s -> ${a.afterSec}s (min ${a.targetDurationSec}s, atempo=${a.voiceAtempoApplied})`)
              .join(' | ')
        );
        await persistProjectToDisk(project);
      }
    }

    // Step 2: Optional Intro Card
    const renderedScenePaths: Array<{
      scene: CineStudioSceneClip;
      mp4Path: string;
      durationSec: number;
      cropApplied?: boolean;
      degradedFallback?: boolean;
      fallbackStage?: string;
    }> = [];
    let introMp4Path: string | null = null;
    let introDurationSec = 0;

    if (shouldRenderParts && project.introCardEnabled) {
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

    // Step 3: Render individual scene clips cleanly in parallel; reuse warm local media cache if present
    let activeCand = resolved.candidate;
    let activeHls = resolved.hlsTimeline;
    const warmCachedMedia = lookupCachedLocalMediaAsset(activeCand.streamUrl);
    if (warmCachedMedia) {
      releaseCachedMediaPin = warmCachedMedia.releaseLock;
      activeCand = {
        ...activeCand,
        streamUrl: warmCachedMedia.localFilePath,
        headersArgs: [],
      };
      activeHls = null;
    }
    const failedSourceUrls = new Set<string>();
    const hlsSegmentCache: HlsSegmentCache = new Map();
    const sourceSpecCache: { value: ClipVideoSpec | null } = { value: null };
    const sourceCropCache: { checked: boolean; value: string | null } = {
      checked: false,
      value: null,
    };
    let sourceGeneration = 0;
    let refreshInFlight: Promise<boolean> | null = null;

    const refreshSourceLocked = async (
      expectedGen: number,
      forceAllMirrors: boolean,
      failedUrl?: string
    ): Promise<boolean> => {
      if (sourceGeneration !== expectedGen) return true;
      if (refreshInFlight) {
        await refreshInFlight;
        return sourceGeneration !== expectedGen;
      }
      refreshInFlight = (async () => {
        const prevUrl = activeCand.streamUrl;
        if (forceAllMirrors && failedUrl) {
          failedSourceUrls.add(failedUrl);
        }
        resolvedSourceCache.delete(project.id);
        const refreshed = await resolveWorkingSourceCandidate({
          project,
          forceAllMirrors,
          ...(forceAllMirrors ? { excludeUrls: failedSourceUrls } : {}),
        }).catch(() => null);
        if (
          !refreshed?.candidate ||
          signal.aborted ||
          (forceAllMirrors && failedSourceUrls.has(refreshed.candidate.streamUrl))
        ) {
          return false;
        }
        const urlChanged = refreshed.candidate.streamUrl !== prevUrl;
        activeCand = refreshed.candidate;
        activeHls = refreshed.hlsTimeline;
        if (urlChanged || forceAllMirrors) {
          hlsSegmentCache.clear();
          sourceSpecCache.value = null;
          sourceCropCache.checked = false;
          sourceCropCache.value = null;
        }
        sourceGeneration += 1;
        return true;
      })();
      try {
        return await refreshInFlight;
      } finally {
        refreshInFlight = null;
      }
    };

    const sceneConcurrency = Math.max(1, Math.min(ENV.cineSceneConcurrency, Math.max(1, scenesToRender.length)));
    const cpuCount = Math.max(2, os.cpus().length || 4);
    const ffmpegThreads = Math.max(2, Math.floor(cpuCount / sceneConcurrency));
    const renderedSlots: Array<{
      scene: CineStudioSceneClip;
      mp4Path: string;
      durationSec: number;
      cropApplied?: boolean;
      degradedFallback?: boolean;
      fallbackStage?: string;
    } | null> = new Array(scenesToRender.length).fill(null);

    if (activeHls && activeHls.segments.length > 0) {
      for (let p = 0; p < Math.min(sceneConcurrency, scenesToRender.length); p += 1) {
        const sc = scenesToRender[p];
        prefetchHlsSegmentsForScene({
          hlsTimeline: activeHls,
          startSec: Math.max(0, sc.sourceStartSec + sc.trimInSec),
          durationSec: Math.max(3, sc.sourceDurationSec),
          cache: hlsSegmentCache,
        });
      }
    }

    const sceneAbort = new AbortController();
    const onParentAbortScene = () => sceneAbort.abort();
    signal.addEventListener('abort', onParentAbortScene, { once: true });
    let nextSceneIdx = 0;
    let completedScenes = 0;
    let fatalSceneError: Error | null = null;
    const partSceneTotals = new Map<number, number>();
    const partSceneDone = new Map<number, number>();
    for (const sc of scenesToRender) {
      partSceneTotals.set(sc.partIndex, (partSceneTotals.get(sc.partIndex) || 0) + 1);
    }

    // Pre-warm narrator Edge-TTS lines in parallel (concurrency 4) into SHA-256 cache before FFmpeg loop
    if (project.narrationEnabled && !sceneAbort.signal.aborted) {
      const narScenes = scenesToRender.filter(
        (s) => !s.keepOriginalDialogue && Boolean(s.narrationText?.trim())
      );
      if (narScenes.length > 1) {
        project.statusMessage = `Sintetizando ${narScenes.length} locuciones en paralelo…`;
        project.updatedAt = Date.now();
        broadcastProjectUpdate(project);
        let ttsIdx = 0;
        const ttsWorkers = Array.from({ length: Math.min(4, narScenes.length) }, async () => {
          while (!sceneAbort.signal.aborted) {
            const cur = ttsIdx;
            ttsIdx += 1;
            if (cur >= narScenes.length) return;
            const sc = narScenes[cur];
            const resolvedVoiceId =
              project.voiceId && !project.voiceId.startsWith('gemini:')
                ? project.voiceId
                : 'es-ES-AlvaroNeural';
            const cleanRaw = sc.narrationText.replace(/\s+/g, ' ').trim();
            if (!cleanRaw) continue;
            const cleanTts =
              normalizeTextForTts(cleanRaw, {
                language: project.preferLang,
                voiceId: resolvedVoiceId,
              }) || cleanRaw;
            const rateNum = Number.isFinite(project.voiceRate)
              ? Math.max(0.8, Math.min(1.35, Number(project.voiceRate)))
              : 1.0;
            const { rateStr, pitchStr } = emotionToProsody(sc.emotion || 'neutral', rateNum);
            await synthesizeEdgeNeuralMp3({
              text: cleanTts,
              voiceId: resolvedVoiceId,
              rateStr,
              pitchStr,
              signal: sceneAbort.signal,
            }).catch(() => {});
          }
        });
        await Promise.all(ttsWorkers);
      }
    }

    const runSceneWorker = async () => {
      while (!sceneAbort.signal.aborted) {
        const i = nextSceneIdx;
        nextSceneIdx += 1;
        if (i >= scenesToRender.length) return;
        const sc = scenesToRender[i];
        const outPath = path.join(workDir, `rendered_${sc.id}_${i}.mp4`);

        // Prefetch upcoming scene segments ahead of the active worker window
        const prefetchIdx = i + sceneConcurrency;
        if (activeHls && prefetchIdx < scenesToRender.length) {
          const nextSc = scenesToRender[prefetchIdx];
          prefetchHlsSegmentsForScene({
            hlsTimeline: activeHls,
            startSec: Math.max(0, nextSc.sourceStartSec + nextSc.trimInSec),
            durationSec: Math.max(3, nextSc.sourceDurationSec),
            cache: hlsSegmentCache,
          });
        }

        const pDoneNow = partSceneDone.get(sc.partIndex) || 0;
        const pTotalNow = partSceneTotals.get(sc.partIndex) || 1;
        project.partRenderProgress = updatePartProgressEntry(
          project.partRenderProgress,
          sc.partIndex,
          {
            status: 'rendering_scenes',
            progressPct: Math.min(68, Math.max(6, Math.round((pDoneNow / pTotalNow) * 68))),
            scenesCompleted: pDoneNow,
            scenesTotal: pTotalNow,
            message: `Renderizando toma ${Math.min(pTotalNow, pDoneNow + 1)}/${pTotalNow}…`,
          }
        );
        project.statusMessage = `Parte ${sc.partIndex + 1} · Renderizando escena ${completedScenes + 1}/${scenesToRender.length} (${sc.actTitle})...`;
        project.updatedAt = Date.now();
        broadcastProjectUpdate(project);

        const emitSceneStage = (detail: string) => {
          project.statusMessage = `Parte ${sc.partIndex + 1} · Escena ${i + 1}/${scenesToRender.length} (${sc.actTitle}): ${detail}...`;
          project.updatedAt = Date.now();
          broadcastProjectUpdate(project);
        };

        let gen = sourceGeneration;
        let attemptCand = activeCand;
        let attemptHls = activeHls;
        const nextSc = scenesToRender[i + 1];
        const nextSegmentIsNarrator = Boolean(
          nextSc && nextSc.partIndex === sc.partIndex && !nextSc.keepOriginalDialogue
        );

        let result = await renderCineStudioSceneClip({
          sourceUrl: attemptCand.streamUrl,
          headersArgs: attemptCand.headersArgs,
          hlsTimeline: attemptHls,
          scene: sc,
          project,
          workDir,
          outputPath: outPath,
          ffmpegThreads,
          nextSegmentIsNarrator,
          dialogueCues: calibratedDialogueCues,
          hlsSegmentCache,
          sourceSpecCache,
          sourceCropCache,
          signal: sceneAbort.signal,
          onStage: emitSceneStage,
        }).catch((e) => ({
          ok: false,
          spec: null,
          durationSec: 0,
          cropApplied: false,
          errorReason: (e as Error)?.message || 'error inesperado',
        }));

        // Step 3b: Refresh signed HLS URL / token first (long 30+ scene renders often outlive CDN tokens)
        if (!result.ok && resolved.sourceKind !== 'synthetic' && !sceneAbort.signal.aborted) {
          emitSceneStage('renovando enlace de vídeo');
          const refreshedOk = await refreshSourceLocked(gen, false);
          if (refreshedOk && !sceneAbort.signal.aborted) {
            gen = sourceGeneration;
            attemptCand = activeCand;
            attemptHls = activeHls;
            result = await renderCineStudioSceneClip({
              sourceUrl: attemptCand.streamUrl,
              headersArgs: attemptCand.headersArgs,
              hlsTimeline: attemptHls,
              scene: sc,
              project,
              workDir,
              outputPath: outPath,
              ffmpegThreads,
              nextSegmentIsNarrator,
              dialogueCues: calibratedDialogueCues,
              hlsSegmentCache,
              sourceSpecCache,
              sourceCropCache,
              signal: sceneAbort.signal,
              onStage: emitSceneStage,
            }).catch((e) => ({
              ok: false,
              spec: null,
              durationSec: 0,
              cropApplied: false,
              errorReason: (e as Error)?.message || 'error tras renovar enlace',
            }));
          }
        }

        // Step 3c: Mirror failover across up to 2 alternative servers if primary still fails
        if (!result.ok && resolved.sourceKind !== 'synthetic' && !sceneAbort.signal.aborted) {
          for (let mirrorAttempt = 0; mirrorAttempt < 2 && !result.ok && !sceneAbort.signal.aborted; mirrorAttempt += 1) {
            project.statusMessage = `Cambiando de servidor (${mirrorAttempt + 1}/2) para escena ${i + 1}/${project.scenes.length} (${sc.actTitle})...`;
            project.updatedAt = Date.now();
            broadcastProjectUpdate(project);

            const switched = await refreshSourceLocked(gen, true, attemptCand.streamUrl);
            if (!switched || sceneAbort.signal.aborted) break;
            gen = sourceGeneration;
            attemptCand = activeCand;
            attemptHls = activeHls;
            result = await renderCineStudioSceneClip({
              sourceUrl: attemptCand.streamUrl,
              headersArgs: attemptCand.headersArgs,
              hlsTimeline: attemptHls,
              scene: sc,
              project,
              workDir,
              outputPath: outPath,
              ffmpegThreads,
              nextSegmentIsNarrator,
              dialogueCues: calibratedDialogueCues,
              hlsSegmentCache,
              sourceSpecCache,
              sourceCropCache,
              signal: sceneAbort.signal,
              onStage: emitSceneStage,
            }).catch((e) => ({
              ok: false,
              spec: null,
              durationSec: 0,
              cropApplied: false,
              errorReason: (e as Error)?.message || 'error en servidor alternativo',
            }));
          }
        }

        if (!result.ok) {
          if (sceneAbort.signal.aborted) return;
          const cleanReason = String(result.errorReason || 'fallo de codificación')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 180);
          fatalSceneError = new Error(
            `No se pudo renderizar la Parte ${sc.partIndex + 1} · escena ${i + 1}/${scenesToRender.length} (${sc.actTitle}): ${cleanReason}`
          );
          project.partRenderProgress = updatePartProgressEntry(
            project.partRenderProgress,
            sc.partIndex,
            {
              status: 'failed',
              error: fatalSceneError.message,
              message: fatalSceneError.message,
            }
          );
          sceneAbort.abort();
          return;
        }

        renderedSlots[i] = {
          scene: sc,
          mp4Path: outPath,
          durationSec: result.durationSec,
          cropApplied: Boolean(result.cropApplied),
          degradedFallback: 'degradedFallback' in result && Boolean(result.degradedFallback),
          fallbackStage: 'fallbackStage' in result ? result.fallbackStage : undefined,
        };
        completedScenes += 1;
        const nextPartDone = (partSceneDone.get(sc.partIndex) || 0) + 1;
        partSceneDone.set(sc.partIndex, nextPartDone);
        const partTotal = partSceneTotals.get(sc.partIndex) || 1;
        project.partRenderProgress = updatePartProgressEntry(
          project.partRenderProgress,
          sc.partIndex,
          {
            status: 'rendering_scenes',
            progressPct: Math.min(72, Math.max(8, Math.round((nextPartDone / partTotal) * 72))),
            scenesCompleted: nextPartDone,
            scenesTotal: partTotal,
            message:
              nextPartDone >= partTotal
                ? `Tomas listas (${nextPartDone}/${partTotal}) · preparando ensamblado MP4…`
                : `Tomas renderizadas: ${nextPartDone}/${partTotal}`,
          }
        );
        project.progressPct = 18 + Math.round((completedScenes / Math.max(1, scenesToRender.length)) * 44);
        project.statusMessage = `Parte ${sc.partIndex + 1} · Escena ${completedScenes}/${scenesToRender.length} completada (${sc.actTitle})`;
        project.updatedAt = Date.now();
        broadcastProjectUpdate(project);
        if (completedScenes % 6 === 0) {
          await persistProjectToDisk(project).catch(() => {});
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: sceneConcurrency }, () => runSceneWorker()));
    } finally {
      signal.removeEventListener('abort', onParentAbortScene);
    }

    if (signal.aborted) throw new Error('Cancelado');
    if (fatalSceneError) throw fatalSceneError;

    for (const slot of renderedSlots) {
      if (slot) renderedScenePaths.push(slot);
    }

    // Step 4: Build full timeline SRT + ASS subtitle exports + Chapter markers
    const fullCues: AssCueInput[] = [];
    const chapters: Array<{ title: string; startSec: number; endSec: number }> = [];
    let timelineCursor = introDurationSec;

    const actBounds = new Map<number, { title: string; startSec: number; endSec: number }>();
    for (const item of renderedScenePaths) {
      const scStart = timelineCursor;
      const scEnd = timelineCursor + item.durationSec;

      const effectiveAudioMode: CineStudioViralAudioMode =
        project.viralAudioMode ||
        (project.narrationEnabled ? 'interleaved_hybrid' : 'original_only');
      const sceneNarDelaySec =
        project.narrationEnabled &&
        effectiveAudioMode === 'interleaved_hybrid' &&
        !item.scene.keepOriginalDialogue
          ? Math.max(
              0,
              Math.min(
                6,
                typeof item.scene.narrationDelaySec === 'number'
                  ? item.scene.narrationDelaySec
                  : project.interleaveLeadInSec ?? 2.4
              )
            )
          : 0;
      const isClipDialogue = Boolean(item.scene.keepOriginalDialogue);
      const rawSceneBase = isClipDialogue
        ? item.scene.subtitleText || item.scene.dialogueLine || ''
        : item.scene.subtitleText || item.scene.narrationText;
      const rawSceneCaption = project.tiktokCensorSubtitles
        ? censorSubtitleForTikTok(rawSceneBase)
        : rawSceneBase;
      if (rawSceneCaption.trim()) {
        const hasExactWords = Boolean(
          item.scene.wordTimestamps && item.scene.wordTimestamps.length > 0 && !isClipDialogue
        );
        const sceneAtempo =
          hasExactWords &&
          typeof item.scene.voiceAtempoOverride === 'number' &&
          Number.isFinite(item.scene.voiceAtempoOverride) &&
          item.scene.voiceAtempoOverride >= 0.5 &&
          item.scene.voiceAtempoOverride <= 2.0
            ? item.scene.voiceAtempoOverride
            : 1.0;
        const rawWords =
          item.scene.wordTimestamps && item.scene.wordTimestamps.length > 0
            ? item.scene.wordTimestamps.map((w) => ({
                ...w,
                text: project.tiktokCensorSubtitles ? censorSubtitleForTikTok(w.text) : w.text,
              }))
            : estimateWordTimestampsProportional(
                rawSceneCaption,
                Math.max(isClipDialogue ? 1.5 : 2, item.durationSec - sceneNarDelaySec)
              );
        const effectiveWords = normalizeSceneKaraokeWordTimings({
          words: rawWords,
          finalTargetDur: item.durationSec,
          leadOffsetSec: sceneNarDelaySec,
          atempoRatio: sceneAtempo,
          scaleToWindow: !hasExactWords && sceneNarDelaySec > 0,
        });

        if (effectiveWords.length > 0) {
          const captionMaxWords =
            project.subtitlePreset === 'single_word_flash'
              ? 1
              : Math.max(1, Math.min(8, project.captionsConfig?.maxWordsPerBlock || (isClipDialogue ? 6 : 3)));
          const chunked = chunkWordsForDynamicCaptions(
            effectiveWords,
            scStart + (hasExactWords ? 0 : 0.04),
            captionMaxWords
          ).map((c) => (isClipDialogue ? { ...c, isClipDialogue: true } : c));
          fullCues.push(...chunked);
        } else {
          fullCues.push({
            startSec: scStart + Math.max(isClipDialogue ? 0.12 : 0.25, sceneNarDelaySec),
            endSec: Math.max(scStart + sceneNarDelaySec + 1.2, scEnd - 0.18),
            text: rawSceneCaption,
            ...(isClipDialogue ? { isClipDialogue: true } : {}),
          });
        }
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

    const expectedWidth =
      project.aspectRatio === '9:16'
        ? project.resolution === '1080p'
          ? 1080
          : project.resolution === '576p'
            ? 576
            : 720
        : project.aspectRatio === '1:1'
          ? project.resolution === '1080p'
            ? 1080
            : 720
          : project.resolution === '1080p'
            ? 1920
            : 1280;
    const expectedHeight =
      project.aspectRatio === '9:16'
        ? project.resolution === '1080p'
          ? 1920
          : project.resolution === '576p'
            ? 1024
            : 1280
        : project.aspectRatio === '1:1'
          ? expectedWidth
          : project.resolution === '1080p'
            ? 1080
            : 720;

    const srtContent = buildSrtDocument(fullCues);
    const assContent = buildAssSubtitleDocument({
      cues: fullCues,
      preset: project.subtitlePreset === 'none' ? 'cinema_minimal' : project.subtitlePreset,
      width: expectedWidth,
      height: expectedHeight,
      captionsConfig: project.captionsConfig,
    });
    if (srtContent) {
      await fs.promises.writeFile(path.join(dir, 'subtitles.srt'), srtContent, 'utf8');
    }
    if (assContent) {
      await fs.promises.writeFile(path.join(dir, 'subtitles.ass'), assContent, 'utf8');
    }

    const loudnessConfig = {
      targetLufs: project.targetLufs ?? -14,
      truePeakDb: project.truePeakDb ?? -1,
    };
    const qualityProfile = CINESTUDIO_V3_EXPORT_PROFILES[project.exportQualityProfile || 'balanced'];
    const audioBitrateKbps = qualityProfile.audioBitrateKbps;

    const safeBase =
      project.title.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 32) || 'pelicula';
    const isEnglishPart = project.preferLang === 'EN';

    // Step 5: Independent Part MP4 exports with two-pass EBU R128 -14 LUFS loudness normalization & real post-render QC
    project.progressPct = 70;
    project.statusMessage =
      onlyPartIdx !== null
        ? `Re-renderizando Parte ${onlyPartIdx + 1} (${expectedWidth}×${expectedHeight} · -14 LUFS)...`
        : `Exportando partes independientes (${expectedWidth}×${expectedHeight} · -14 LUFS)...`;
    broadcastProjectUpdate(project);

    const totalMasterDur = Math.max(5, timelineCursor);
    const musicPath = path.join(workDir, 'music_bed.m4a');
    const hasMusic = shouldRenderParts
      ? await generateAdaptiveMusicBed({
          mood: project.musicMood,
          durationSec: totalMasterDur + 2,
          outputPath: musicPath,
          signal,
        })
      : false;

    const nonEmptyParts: Array<{
      p: number;
      partScenes: Array<{
        scene: CineStudioSceneClip;
        mp4Path: string;
        durationSec: number;
        cropApplied?: boolean;
        degradedFallback?: boolean;
        fallbackStage?: string;
      }>;
    }> = [];
    if (shouldRenderParts) {
      for (let p = 0; p < project.partCount; p += 1) {
        if (onlyPartIdx !== null && p !== onlyPartIdx) continue;
        const partScenes = renderedScenePaths.filter((r) => r.scene.partIndex === p);
        if (partScenes.length > 0) nonEmptyParts.push({ p, partScenes });
      }
    }

    const partOutputSlots: Array<CineStudioRenderedPartOutput | null> = new Array(
      nonEmptyParts.length
    ).fill(null);
    const partQcSlots: Array<CineStudioPostRenderPartQc | null> = new Array(
      nonEmptyParts.length
    ).fill(null);

    if (nonEmptyParts.length > 0) {
      const partConcurrency = Math.max(1, Math.min(ENV.cinePartConcurrency, nonEmptyParts.length));
      let nextPartIdx = 0;
      let finishedPartsCount = 0;
      const runPartWorker = async () => {
        while (!signal.aborted) {
          const slotIdx = nextPartIdx;
          nextPartIdx += 1;
          if (slotIdx >= nonEmptyParts.length) return;
          const { p, partScenes } = nonEmptyParts[slotIdx];
          const partKey = `part-${p + 1}`;
          const partPath = path.join(dir, `${partKey}.mp4`);
          const partNumPadded = String(p + 1).padStart(2, '0');
          const partFileName = `${safeBase}_${isEnglishPart ? 'Part' : 'Parte'}_${partNumPadded}.mp4`;

          project.partRenderProgress = updatePartProgressEntry(
            project.partRenderProgress,
            p,
            {
              status: 'assembling',
              progressPct: 78,
              scenesCompleted: partScenes.length,
              scenesTotal: partScenes.length,
              message: `Ensamblando Parte ${p + 1} y normalizando audio (-14 LUFS)…`,
            }
          );
          project.statusMessage = `Ensamblando Parte ${p + 1}/${project.partCount} (${expectedWidth}×${expectedHeight} · -14 LUFS)...`;
          project.updatedAt = Date.now();
          broadcastProjectUpdate(project);

          const clipRangesSec: Array<{ startSec: number; endSec: number; isClipDialogue: boolean }> = [];
          let partCursorSec = 0;
          for (const ps of partScenes) {
            const d = Math.max(0.5, ps.durationSec);
            clipRangesSec.push({
              startSec: partCursorSec,
              endSec: partCursorSec + d,
              isClipDialogue: Boolean(ps.scene.keepOriginalDialogue),
            });
            partCursorSec += d;
          }
          // Inject curated intro hook SFX at t=0 when enabled and selected
          const sfxEvents: CineStudioConcatSfxEvent[] = [];
          if (project.sfxEnabled === true) {
            const resolvedHookId = normalizeHookSoundId(project.hookSoundId, DEFAULT_HOOK_SOUND_ID);
            if (resolvedHookId !== 'none') {
              sfxEvents.push({
                kind: 'hook_sound',
                hookSoundId: resolvedHookId,
                atSec: 0,
                volume: project.sfxVolume ?? 0.42,
              });
            }
          }

          const concatResult = await concatNormalizedClipsWithMusicAndChapters({
            clipPaths: partScenes.map((s) => s.mp4Path),
            outputPath: partPath,
            workDir,
            musicBedPath: hasMusic ? musicPath : null,
            musicVolume: project.musicVolume,
            normalizeLoudness: loudnessConfig,
            audioBitrateKbps,
            endingMode: project.endingMode || 'cliffhanger_cut',
            sfxEvents,
            sfxVolume: project.sfxVolume ?? 0.42,
            clipRangesSec,
            signal,
          });

          // Cache raw encoded scenes 2..N into part-N_tail.mp4 so Hook B renders in <10s
          const tailPath = path.join(dir, `${partKey}_tail.mp4`);
          if (partScenes.length >= 2) {
            const tailClips = partScenes.slice(1).map((s) => s.mp4Path);
            if (tailClips.length === 1) {
              await fs.promises.copyFile(tailClips[0], tailPath).catch(() => {});
            } else {
              const tailList = path.join(workDir, `tail_${partKey}.txt`);
              await fs.promises
                .writeFile(
                  tailList,
                  tailClips.map((cp) => `file '${cp.replace(/'/g, "'\\''")}'`).join('\n'),
                  'utf8'
                )
                .catch(() => {});
              await runFfmpegClipRender(
                ['-y', '-f', 'concat', '-safe', '0', '-i', tailList, '-c', 'copy', '-movflags', '+faststart', tailPath],
                25_000,
                { signal }
              ).catch(() => {});
            }
          } else {
            await fs.promises.rm(tailPath, { force: true }).catch(() => {});
          }

          project.partRenderProgress = updatePartProgressEntry(
            project.partRenderProgress,
            p,
            {
              status: 'assembling',
              progressPct: 92,
              message: `Verificando integridad MP4 y QC de Parte ${p + 1}…`,
            }
          );
          project.updatedAt = Date.now();
          broadcastProjectUpdate(project);

          const pCheck = await verifyRenderedMp4Integrity(partPath, 1.5);
          const requestedSeconds = project.partMeta?.find(part => part.partNumber === p + 1)?.targetDurationSec;
          const minimumSeconds = requestedSeconds ?? (
            project.editorialEvidence && project.viralFactoryMode
              ? resolveViralTargetSecPerPart(project.targetDurationMin)
              : 0
          );
          const tooShort = pCheck.ok && minimumSeconds > 0 && pCheck.durationSec < minimumSeconds - 2;
          if (!pCheck.ok || tooShort) {
            const errMsg = tooShort
              ? `La parte ${p + 1} dura ${pCheck.durationSec.toFixed(1)} s. El objetivo era ${minimumSeconds} s. Amplía las tomas o ajusta la duración objetivo.`
              : `La Parte ${p + 1} no superó la verificación MP4 (${pCheck.reason || 'archivo vacío o corrupto'}).`;
            await fs.promises.rm(partPath, { force: true }).catch(() => {});
            if (project.outputs.parts) project.outputs.parts = project.outputs.parts.filter(part => part.partIndex !== p);
            project.partRenderProgress = updatePartProgressEntry(
              project.partRenderProgress,
              p,
              {
                status: 'failed',
                error: errMsg,
                message: errMsg,
              }
            );
            throw new Error(errMsg);
          }

          const sceneDegradedCount = partScenes.filter((ps) => ps.degradedFallback).length;
          const qc = await runTechnicalPartQc({
            partNumber: p + 1,
            fileName: partFileName,
            filePath: partPath,
            expectedWidth,
            expectedHeight,
            targetLufs: loudnessConfig.targetLufs,
            truePeakLimitDb: loudnessConfig.truePeakDb,
            lufsTolerance: project.audioMixConfig?.lufsTolerance ?? 1.5,
            maxPartSizeMb: project.maxPartSizeMb,
            precomputedIntegrity: pCheck,
            concatDegradedFallback: Boolean(concatResult?.degradedFallback),
            concatFallbackReason: concatResult?.fallbackReason,
            sceneDegradedCount,
          });
          partQcSlots[slotIdx] = qc;

          const matchedCopy = project.outputs.partSocialCopy?.find((pc) => pc.partIndex === p);
          const partMetaEntry = project.partMeta?.find((pm) => pm.partNumber === p + 1);
          const fallbackHook = isEnglishPart
            ? p < project.partCount - 1
              ? `Nobody expected what happens in "${project.title}" (PART ${p + 1}/${project.partCount})`
              : `The ending of "${project.title}" (FINAL PART ${p + 1}/${project.partCount})`
            : p < project.partCount - 1
              ? `Nadie esperaba lo que pasa en "${project.title}" (PARTE ${p + 1}/${project.partCount})`
              : `El desenlace de "${project.title}" (PARTE FINAL ${p + 1}/${project.partCount})`;
          const hookTitleForCover = matchedCopy?.tiktokHook || partMetaEntry?.hookTitle || fallbackHook;
          const coverPngKey = `cover-part-${p + 1}.png`;
          const coverPngPath = path.join(dir, coverPngKey);
          const coverPngName = `${safeBase}_${isEnglishPart ? 'Cover' : 'Portada'}_${partNumPadded}.png`;
          const hasCoverPng = await extractCoverFrameWithBannerPng({
            mp4Path: partPath,
            outputPngPath: coverPngPath,
            hookTitle: hookTitleForCover,
            partNumber: p + 1,
            totalParts: project.partCount,
            preferLang: project.preferLang,
            signal,
          }).catch(() => false);

          const prevOut = project.outputs.parts?.find((existing) => existing.partIndex === p);
          const hookBKey = `${partKey}-hookb.mp4`;
          const hasExistingHookB = Boolean(prevOut?.hookBVideoUrl && fs.existsSync(path.join(dir, hookBKey)));

          const renderedPartOut: CineStudioRenderedPartOutput = {
            partIndex: p,
            partKey,
            actTitle: partScenes[0].scene.actTitle,
            durationSec: pCheck.durationSec,
            sizeBytes: pCheck.sizeBytes,
            fileName: partFileName,
            videoUrl: `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files/${encodeURIComponent(`${partKey}.mp4`)}`,
            ...(hasExistingHookB && prevOut
              ? {
                  hookBVideoUrl: prevOut.hookBVideoUrl,
                  hookBFileName: prevOut.hookBFileName,
                  hookBDurationSec: prevOut.hookBDurationSec,
                  hookBSizeBytes: prevOut.hookBSizeBytes,
                }
              : {}),
            ...(hasCoverPng
              ? {
                  coverPngUrl: `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files/${encodeURIComponent(coverPngKey)}`,
                  coverPngFileName: coverPngName,
                }
              : {}),
            tiktokHook: hookTitleForCover,
            tiktokCaption:
              matchedCopy?.tiktokCaption ||
              (isEnglishPart
                ? `${project.title} — Part ${p + 1} of ${project.partCount}.`
                : `${project.title} — Parte ${p + 1} de ${project.partCount}.`),
            tiktokHashtags:
              matchedCopy?.tiktokHashtags ||
              (isEnglishPart
                ? ['#movies', '#movierecap', '#filmclips', `#part${p + 1}`, '#fyp']
                : ['#peliculas', '#clipsdepeliculas', '#tiktokcine', `#parte${p + 1}`, '#fyp']),
            ...(matchedCopy?.pinnedSearchComment || partMetaEntry?.tiktokPinnedComment
              ? { pinnedSearchComment: matchedCopy?.pinnedSearchComment || partMetaEntry?.tiktokPinnedComment }
              : {}),
            ...(matchedCopy?.revealComment || partMetaEntry?.tiktokRevealComment
              ? { revealComment: matchedCopy?.revealComment || partMetaEntry?.tiktokRevealComment }
              : {}),
          };
          partOutputSlots[slotIdx] = renderedPartOut;

          finishedPartsCount += 1;
          // Expose each finished part immediately so UI enables individual download as soon as ready
          const incrementalParts = [
            ...(project.outputs.parts || []).filter((existing) => existing.partIndex !== p),
            renderedPartOut,
          ].sort((a, b) => a.partIndex - b.partIndex);
          project.outputs = {
            ...project.outputs,
            parts: incrementalParts,
          };
          project.partRenderProgress = updatePartProgressEntry(
            project.partRenderProgress,
            p,
            {
              status: 'completed',
              progressPct: 100,
              scenesCompleted: partScenes.length,
              scenesTotal: partScenes.length,
              message: `MP4 listo (${pCheck.durationSec.toFixed(1)}s · ${(pCheck.sizeBytes / (1024 * 1024)).toFixed(1)} MB)`,
            }
          );
          project.progressPct = Math.min(
            94,
            70 + Math.round((finishedPartsCount / Math.max(1, nonEmptyParts.length)) * 22)
          );
          project.statusMessage = `Parte ${p + 1} completada y lista para descargar (${finishedPartsCount}/${nonEmptyParts.length})...`;
          project.updatedAt = Date.now();
          await persistProjectToDisk(project).catch(() => {});
          broadcastProjectUpdate(project);
        }
      };
      const workers = await Promise.allSettled(Array.from({ length: partConcurrency }, () => runPartWorker()));
      const failedWorker = workers.find(worker => worker.status === 'rejected');
      if (failedWorker?.status === 'rejected') throw failedWorker.reason;
    }

    const newlyRenderedParts: CineStudioRenderedPartOutput[] = partOutputSlots.filter(
      (x): x is CineStudioRenderedPartOutput => Boolean(x)
    );
    const newlyMeasuredQc: CineStudioPostRenderPartQc[] = partQcSlots.filter(
      (x): x is CineStudioPostRenderPartQc => Boolean(x)
    );

    // When re-rendering a single part or rendering only viral clips, preserve untouched rendered parts and QC metrics
    const partOutputs: CineStudioRenderedPartOutput[] =
      !shouldRenderParts || onlyPartIdx !== null
        ? [
            ...(project.outputs.parts || []).filter((p) => !shouldRenderParts || p.partIndex !== onlyPartIdx),
            ...newlyRenderedParts,
          ].sort((a, b) => a.partIndex - b.partIndex)
        : newlyRenderedParts;

    const postRenderQcList: CineStudioPostRenderPartQc[] =
      !shouldRenderParts || onlyPartIdx !== null
        ? [
            ...(project.errorReport?.postRenderQc || []).filter(
              (q) => !shouldRenderParts || q.partNumber !== (onlyPartIdx !== null ? onlyPartIdx + 1 : -1)
            ),
            ...newlyMeasuredQc,
          ].sort((a, b) => a.partNumber - b.partNumber)
        : newlyMeasuredQc;

    if (shouldRenderParts && onlyPartIdx === null) {
      for (let staleIdx = project.partCount + 1; staleIdx <= 6; staleIdx += 1) {
        for (const staleName of [
          `part-${staleIdx}.mp4`,
          `part-${staleIdx}-hookb.mp4`,
          `part-${staleIdx}_tail.mp4`,
          `cover-part-${staleIdx}.png`,
        ]) {
          const stalePath = path.join(dir, staleName);
          if (fs.existsSync(stalePath)) {
            await fs.promises.rm(stalePath, { force: true }).catch(() => {});
          }
        }
      }
    }

    // Step 5b: Render standalone viral clips if present (with per-clip progress tracking)
    let renderedViralOutputs: CineStudioRenderedViralClipOutput[] = project.outputs.viralClips || [];
    if (shouldRenderViralClips && project.viralClips) {
      const targetClips = project.viralClips.slice(0, 10);
      if (!project.viralClipRenderProgress || project.viralClipRenderProgress.length === 0) {
        project.viralClipRenderProgress = buildInitialViralClipRenderProgress(project);
      }
      project.progressPct = shouldRenderParts ? 86 : 30;
      project.statusMessage = `Renderizando ${targetClips.length} clips virales independientes...`;
      await persistProjectToDisk(project).catch(() => {});
      broadcastProjectUpdate(project);

      const viralSlots: Array<CineStudioRenderedViralClipOutput | null> = new Array(targetClips.length).fill(null);
      const usedViralFileSlots = new Set<number>();
      let nextVcIdx = 0;
      let finishedVirals = 0;
      const vcConcurrency = Math.max(1, Math.min(2, targetClips.length));
      const runViralWorker = async () => {
        while (!signal.aborted) {
          const idx = nextVcIdx;
          nextVcIdx += 1;
          if (idx >= targetClips.length) return;
          const vc = targetClips[idx];
          const { rank: vcRank, fileSlot } = resolveUniqueViralClipSlot(
            vc.rank,
            idx,
            usedViralFileSlots
          );
          const fileKey = `viral-clip-${fileSlot}.mp4`;
          const outPath = path.join(dir, fileKey);
          const vcFileName = `${safeBase}_Viral_${String(fileSlot).padStart(2, '0')}.mp4`;

          project.viralClipRenderProgress = updateViralClipProgressEntry(
            project.viralClipRenderProgress,
            vc.id,
            {
              status: 'rendering_scenes',
              progressPct: 35,
              message: `Renderizando Clip Viral #${vcRank} (${vc.title.slice(0, 28)})…`,
            }
          );
          project.updatedAt = Date.now();
          broadcastProjectUpdate(project);

          const res = await renderViralClipStandalone({
            clip: vc,
            project,
            sourceUrl: activeCand.streamUrl,
            headersArgs: activeCand.headersArgs,
            hlsTimeline: activeHls,
            dialogueCues: calibratedDialogueCues,
            workDir,
            outputPath: outPath,
            ffmpegThreads,
            hlsSegmentCache,
            sourceSpecCache,
            sourceCropCache,
            signal,
          }).catch((e) => ({
            ok: false,
            durationSec: 0,
            sizeBytes: 0,
            width: 720,
            height: 1280,
            captionSources: undefined,
            skippedCutsCount: undefined,
            errorReason: (e as Error)?.message || 'error FFmpeg',
          }));
          finishedVirals += 1;
          if (res.ok && fs.existsSync(outPath)) {
            const captionSources =
              Array.isArray(res.captionSources) && res.captionSources.length > 0
                ? res.captionSources
                : undefined;
            const skippedCutsCount =
              typeof res.skippedCutsCount === 'number' && res.skippedCutsCount > 0
                ? res.skippedCutsCount
                : undefined;
            const outItem: CineStudioRenderedViralClipOutput = {
              id: vc.id,
              rank: vcRank,
              title: vc.title,
              ...(vc.viralAngle ? { viralAngle: vc.viralAngle } : {}),
              hookTitle: vc.hookTitle,
              durationSec: res.durationSec,
              sizeBytes: res.sizeBytes,
              fileKey,
              fileName: vcFileName,
              videoUrl: `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files/${encodeURIComponent(fileKey)}`,
              ...(vc.tiktok?.description ? { tiktokDescription: vc.tiktok.description } : {}),
              ...(vc.tiktok?.hashtags ? { tiktokHashtags: vc.tiktok.hashtags } : {}),
              ...(vc.tiktok?.pinnedComment ? { pinnedComment: vc.tiktok.pinnedComment } : {}),
              ...(vc.tiktok?.revealComment ? { revealComment: vc.tiktok.revealComment } : {}),
              ...(captionSources ? { captionSources } : {}),
              ...(skippedCutsCount ? { skippedCutsCount } : {}),
            };
            viralSlots[idx] = outItem;
            project.outputs = {
              ...project.outputs,
              viralClips: viralSlots.filter((x): x is CineStudioRenderedViralClipOutput => Boolean(x)),
            };
            const skippedNote = skippedCutsCount
              ? ` · ${skippedCutsCount} corte(s) omitido(s)`
              : '';
            project.viralClipRenderProgress = updateViralClipProgressEntry(
              project.viralClipRenderProgress,
              vc.id,
              {
                status: 'completed',
                progressPct: 100,
                scenesCompleted: Array.isArray(vc.cuts) ? vc.cuts.length : 1,
                message: `Clip viral listo (${res.durationSec.toFixed(1)}s · ${(res.sizeBytes / (1024 * 1024)).toFixed(1)} MB${skippedNote})`,
              }
            );
            if (!shouldRenderParts) {
              project.progressPct = Math.min(
                95,
                30 + Math.round((finishedVirals / Math.max(1, targetClips.length)) * 65)
              );
            }
            project.updatedAt = Date.now();
            await persistProjectToDisk(project).catch(() => {});
            broadcastProjectUpdate(project);
          } else {
            const failMsg = ('errorReason' in res && res.errorReason) || 'No se pudo renderizar el clip viral';
            project.viralClipRenderProgress = updateViralClipProgressEntry(
              project.viralClipRenderProgress,
              vc.id,
              {
                status: 'failed',
                error: failMsg,
                message: failMsg,
              }
            );
            project.updatedAt = Date.now();
            broadcastProjectUpdate(project);
          }
        }
      };
      await Promise.all(Array.from({ length: vcConcurrency }, () => runViralWorker()));
      renderedViralOutputs = viralSlots
        .filter((x): x is CineStudioRenderedViralClipOutput => Boolean(x))
        .sort((a, b) => a.rank - b.rank);
    }

    // Step 6: Optional Combined Master MP4 (only on full render when combinedVideo === true OR when parts failed/empty)
    const shouldBuildCombinedMaster =
      shouldRenderParts &&
      onlyPartIdx === null &&
      (project.combinedVideo === true || partOutputs.length === 0);
    const masterPath = path.join(dir, 'master.mp4');
    let masterIntegrity: Awaited<ReturnType<typeof verifyRenderedMp4Integrity>> | null = null;
    let masterSha256: string | undefined;

    if (shouldBuildCombinedMaster) {
      project.progressPct = 84;
      project.statusMessage = 'Ensamblando vídeo completo combinado y normalizando audio...';
      broadcastProjectUpdate(project);

      const masterClips = [
        ...(introMp4Path ? [introMp4Path] : []),
        ...renderedScenePaths.map((r) => r.mp4Path),
      ];
      await concatNormalizedClipsWithMusicAndChapters({
        clipPaths: masterClips,
        outputPath: masterPath,
        workDir,
        musicBedPath: hasMusic ? musicPath : null,
        musicVolume: project.musicVolume,
        chapters,
        normalizeLoudness: loudnessConfig,
        audioBitrateKbps,
        signal,
      });
      masterIntegrity = await verifyRenderedMp4Integrity(masterPath, 2);
      if (!masterIntegrity.ok) {
        throw new Error(`Integrity gate rechazó el master.mp4 (${masterIntegrity.reason})`);
      }
      masterSha256 = await computeFileSha256(masterPath);
    } else if (onlyPartIdx === null && fs.existsSync(masterPath)) {
      await fs.promises.rm(masterPath, { force: true }).catch(() => {});
    }

    // Step 7: Thumbnail JPG (prefer part-1.mp4 if combined master was skipped)
    const thumbSourcePath =
      shouldBuildCombinedMaster && fs.existsSync(masterPath)
        ? masterPath
        : partOutputs.length > 0
          ? path.join(dir, `${partOutputs[0].partKey}.mp4`)
          : masterPath;
    const thumbPath = path.join(dir, 'thumbnail.jpg');
    const hasThumb = fs.existsSync(thumbSourcePath)
      ? await generateThumbnailFromMp4({
          mp4Path: thumbSourcePath,
          outputJpgPath: thumbPath,
          titleText: project.title,
          signal,
        })
      : false;

    // Step 8: Optional Dual 9:16 Vertical Auto-Reframe Version (only when main output was 16:9)
    let verticalUrl: string | undefined;
    let verticalFileName: string | undefined;
    let verticalSizeBytes: number | undefined;
    if (project.exportDualVertical && project.aspectRatio !== '9:16' && fs.existsSync(thumbSourcePath)) {
      project.progressPct = 90;
      project.statusMessage = 'Generando versión vertical 9:16 (TikTok / Reels)...';
      await persistProjectToDisk(project);
      broadcastProjectUpdate(project);

      // When master.mp4 was skipped and multiple parts exist, concat all parts so 9:16 covers the full project
      let dualVerticalInputPath = thumbSourcePath;
      if (!fs.existsSync(masterPath) && partOutputs.length > 1) {
        const partPaths = partOutputs
          .map((p) => path.join(dir, `${p.partKey}.mp4`))
          .filter((p) => fs.existsSync(p));
        if (partPaths.length > 1) {
          const allPartsList = path.join(workDir, 'dual_vertical_parts.txt');
          const allPartsMerged = path.join(workDir, 'dual_vertical_full_src.mp4');
          await fs.promises
            .writeFile(
              allPartsList,
              partPaths.map((cp) => `file '${cp.replace(/'/g, "'\\''")}'`).join('\n'),
              'utf8'
            )
            .catch(() => {});
          const mergedOk = await runFfmpegClipRender(
            ['-y', '-f', 'concat', '-safe', '0', '-i', allPartsList, '-c', 'copy', allPartsMerged],
            60_000,
            { signal }
          )
            .then(() => fs.existsSync(allPartsMerged))
            .catch(() => false);
          if (mergedOk) {
            dualVerticalInputPath = allPartsMerged;
          }
        }
      }

      const vertMasterPath = path.join(dir, 'vertical_9_16.mp4');
      const vf =
        project.reframeMode === 'smart_pan' || project.reframeMode === 'full_vertical'
          ? `[0:v]scale=720:1280:force_original_aspect_ratio=increase:flags=bicubic,crop=720:1280:(iw-720)*0.5:(ih-1280)/2,setsar=1[vout]`
          : project.reframeMode === 'letterbox_black'
            ? `[0:v]scale=720:1280:force_original_aspect_ratio=decrease:flags=bicubic,pad=720:1280:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1[vout]`
            : `[0:v]split=2[bg][fg];[bg]scale=270:480:force_original_aspect_ratio=increase:flags=bilinear,crop=270:480,gblur=sigma=18,colorlevels=romax=0.45:gomax=0.45:bomax=0.45,eq=saturation=0.78,scale=720:1280:flags=bilinear,setsar=1[bgblur];[fg]scale=720:-2:force_original_aspect_ratio=decrease:flags=bicubic,setsar=1[fgsc];[bgblur][fgsc]overlay=(W-w)/2:(H-h)/2,setsar=1[vout]`;

      await runFfmpegClipRender(
        [
          '-y',
          '-threads',
          String(ffmpegThreads),
          '-i',
          dualVerticalInputPath,
          '-filter_complex',
          vf,
          '-map',
          '[vout]',
          '-map',
          '0:a?',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '21',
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

    // Step 9: Refresh structured V3 Error & Post-Render QC Report
    const cropDetectAppliedCount = renderedScenePaths.filter((r) => r.cropApplied).length;
    const fullQcReport = await buildProjectV3QaReport({
      project,
      projectDir: dir,
      sourceDurationSec: project.analysis?.sourceDurationSec || totalMasterDur,
      rawScriptJson: project.originalScriptJson,
      postRenderQc: postRenderQcList,
      cropDetectAppliedCount,
    });
    project.errorReport = fullQcReport;
    await Promise.all([
      fs.promises.writeFile(path.join(dir, 'error_report.json'), JSON.stringify(fullQcReport, null, 2), 'utf8'),
      fs.promises.writeFile(path.join(dir, 'qa_report.json'), JSON.stringify(fullQcReport, null, 2), 'utf8'),
    ]).catch(() => {});

    const baseFileUrl = `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files`;
    const primaryPart = partOutputs[0];
    project.outputs = {
      ...project.outputs,
      masterFileName: masterIntegrity
        ? `${safeBase}_resumen_${project.targetDurationMin}min.mp4`
        : primaryPart?.fileName,
      masterUrl: masterIntegrity ? `${baseFileUrl}/master.mp4` : primaryPart?.videoUrl,
      masterDurationSec: masterIntegrity
        ? masterIntegrity.durationSec
        : partOutputs.reduce((acc, p) => acc + p.durationSec, 0),
      masterSizeBytes: masterIntegrity
        ? masterIntegrity.sizeBytes
        : partOutputs.reduce((acc, p) => acc + p.sizeBytes, 0),
      masterSha256,
      verticalMasterUrl: verticalUrl,
      verticalFileName,
      verticalSizeBytes,
      thumbnailUrl: hasThumb ? `${baseFileUrl}/thumbnail.jpg` : project.outputs.thumbnailUrl,
      srtUrl: srtContent ? `${baseFileUrl}/subtitles.srt` : project.outputs.srtUrl,
      assUrl: assContent ? `${baseFileUrl}/subtitles.ass` : project.outputs.assUrl,
      reportUrl: `${baseFileUrl}/qa_report.json`,
      originalJsonUrl: fs.existsSync(path.join(dir, 'original_script.json'))
        ? `${baseFileUrl}/original_script.json`
        : undefined,
      optimizedJsonUrl: fs.existsSync(path.join(dir, 'optimized_script_v3.json'))
        ? `${baseFileUrl}/optimized_script_v3.json`
        : fs.existsSync(path.join(dir, 'optimized_script_v2.json'))
          ? `${baseFileUrl}/optimized_script_v2.json`
          : undefined,
      zipUrl: `/api/cinestudio/projects/${encodeURIComponent(project.id)}/pack.zip`,
      parts: partOutputs,
      ...(renderedViralOutputs.length > 0 ? { viralClips: renderedViralOutputs } : {}),
    };

    project.status = 'completed';
    project.progressPct = 100;
    const qcPassedParts = postRenderQcList.filter((q) => q.passed).length;
    const viralNote =
      renderedViralOutputs.length > 0 ? ` + ${renderedViralOutputs.length} clips virales` : '';
    project.statusMessage =
      renderScope === 'viral_clips'
        ? `Top ${renderedViralOutputs.length} clips virales listos (${expectedWidth}×${expectedHeight} · -14 LUFS).`
        : onlyPartIdx !== null
          ? `Parte ${onlyPartIdx + 1} re-renderizada (${expectedWidth}×${expectedHeight} · QC ${qcPassedParts}/${postRenderQcList.length} OK).`
          : partOutputs.length > 0
            ? `Exportación lista: ${partOutputs.length} partes${viralNote} (${expectedWidth}×${expectedHeight} · -14 LUFS · QC ${qcPassedParts}/${postRenderQcList.length} OK).`
            : '¡Exportación completa verificada y lista para descargar!';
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
      if (project.partRenderProgress) {
        project.partRenderProgress = project.partRenderProgress.map((entry) =>
          entry.status === 'completed' || entry.status === 'pending'
            ? entry
            : {
                ...entry,
                status: 'failed',
                error: project.error,
                message: project.error || 'Error al renderizar esta parte',
              }
        );
      }
    }
    project.updatedAt = Date.now();
    await persistProjectToDisk(project).catch(() => {});
    broadcastProjectUpdate(project);
  } finally {
    releaseCachedMediaPin?.();
    await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

const inFlightScenePreviews = new Map<string, Promise<string | null>>();

export async function generateScenePreviewClip(
  projectId: string,
  sceneId: string
): Promise<{ filePath: string; fileName: string } | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  const scene = project.scenes.find((s) => s.id === sceneId);
  if (!scene) return null;

  const dir = getCineStudioProjectDir(project.id);
  if (
    project.narrationEnabled &&
    (project.viralAudioMode || 'interleaved_hybrid') !== 'original_only' &&
    !scene.keepOriginalDialogue &&
    (!scene.narrationAudioFile || !fs.existsSync(scene.narrationAudioFile))
  ) {
    const tts = await synthesizeNarrationWithTimestamps({
      text: scene.narrationText,
      voiceId: project.voiceId,
      voiceProvider: project.voiceProvider,
      voiceRate: project.voiceRate,
      preferLang: project.preferLang,
      customPronunciationDict: project.customPronunciationDict,
      outputDir: dir,
      fileStem: `tts_${scene.id}_${Date.now().toString(36)}`,
    }).catch(() => null);
    if (tts?.ok && tts.audioPath) {
      const fname = path.basename(tts.audioPath);
      scene.narrationAudioFile = tts.audioPath;
      scene.narrationAudioUrl = `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files/${encodeURIComponent(fname)}`;
      scene.narrationDurationSec = tts.durationSec;
      scene.wordTimestamps = tts.wordTimestamps;
      await persistProjectToDisk(project).catch(() => {});
    }
  }
  const sigHash = crypto
    .createHash('sha1')
    .update(
      JSON.stringify({
        s: scene.sourceStartSec,
        d: scene.sourceDurationSec,
        ti: scene.trimInSec,
        to: scene.trimOutSec,
        sp: scene.speed,
        kd: scene.keepOriginalDialogue,
        nd: scene.narrationDelaySec,
        ov: scene.originalVolume,
        st: scene.subtitleText || '',
        nt: scene.narrationText || '',
        ml: normalizeMotionLayers(scene.motionLayers),
        fp: scene.focalPanRatio ?? 0.5,
        nar: scene.narrationAudioFile || '',
        vi: project.voiceId,
        vr: project.voiceRate,
        ne: project.narrationEnabled,
        vam: project.viralAudioMode,
        ili: project.interleaveLeadInSec,
        ns: project.narrativeStyle,
        ar: project.aspectRatio,
        cg: project.colorGrade,
        sub: project.subtitlePreset,
        dk: project.duckingEnabled,
        vf: project.viralFactoryMode,
        vt: project.viralTemplate,
        pov: project.povHeaderText,
        pb: project.partBannerStyle,
        co: project.cliffhangerOutroBadge,
        ac: project.antiCopyrightConfig,
        tc: project.tiktokCensorSubtitles,
        cs: project.coldOpenNoSubsSec,
        wm: project.watermarkText,
        pi: scene.partIndex,
        pc: project.partCount,
      })
    )
    .digest('hex')
    .slice(0, 10);

  const fileName = `preview_${scene.id}_${sigHash}.mp4`;
  const previewPath = path.join(dir, fileName);
  if (fs.existsSync(previewPath) && fs.statSync(previewPath).size > 4096) {
    return { filePath: previewPath, fileName };
  }

  const inflightKey = `${project.id}:${fileName}`;
  const existingPromise = inFlightScenePreviews.get(inflightKey);
  if (existingPromise) {
    const out = await existingPromise;
    return out ? { filePath: out, fileName } : null;
  }

  const job = (async (): Promise<string | null> => {
    const workDir = path.join(dir, `prev_${Date.now()}`);
    await fs.promises.mkdir(workDir, { recursive: true });
    try {
      const resolved = await resolveWorkingSourceCandidate({ project });
      if (!resolved.candidate) return null;

      // Remove stale previews for this scene to keep /tmp footprint minimal
      const existingFiles = await fs.promises.readdir(dir).catch(() => [] as string[]);
      await Promise.all(
        existingFiles
          .filter((f) => f.startsWith(`preview_${scene.id}_`) && f !== fileName)
          .map((f) => fs.promises.rm(path.join(dir, f), { force: true }).catch(() => {}))
      );

      const previewScene: CineStudioSceneClip = {
        ...scene,
        sourceDurationSec: Math.min(scene.sourceDurationSec, scene.trimInSec + scene.trimOutSec + 10),
      };
      const previewProject: CineStudioProject = {
        ...project,
        resolution: '576p',
      };

      const res = await renderCineStudioSceneClip({
        sourceUrl: resolved.candidate.streamUrl,
        headersArgs: resolved.candidate.headersArgs,
        hlsTimeline: resolved.hlsTimeline,
        scene: previewScene,
        project: previewProject,
        workDir,
        outputPath: previewPath,
      });

      return res.ok && fs.existsSync(previewPath) ? previewPath : null;
    } catch {
      await fs.promises.rm(previewPath, { force: true }).catch(() => {});
      return null;
    } finally {
      await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
      inFlightScenePreviews.delete(inflightKey);
    }
  })();

  inFlightScenePreviews.set(inflightKey, job);
  const finalPath = await job;
  return finalPath ? { filePath: finalPath, fileName } : null;
}

export async function createCineStudioProjectZipStream(projectId: string): Promise<{
  stream: NodeJS.ReadableStream;
  fileName: string;
} | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  const dir = getCineStudioProjectDir(projectId);
  return createCineStudioZipStream({ project, projectDir: dir });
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

export async function reimportCorrectedScriptJson(
  projectId: string,
  rawJson: string
): Promise<CineStudioProject | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  if (project.status === 'rendering' || project.status === 'analyzing') {
    throw new Error('No se puede reimportar el guion mientras el proyecto está analizando o renderizando.');
  }
  const cleanJson = String(rawJson || '').trim();
  if (!cleanJson) {
    throw new Error('Pega o sube un JSON válido para reimportar.');
  }

  const parsedScript = parseExternalRecapScriptJson(cleanJson);
  const durationIssues = (parsedScript.v3Issues ?? []).filter(
    (issue) =>
      issue.code === 'PART_DURATION_UNDER_TARGET' || issue.code === 'VIRAL_CLIP_DURATION_OUTLIER'
  );
  if (durationIssues.length) {
    throw new Error(durationIssues.slice(0, 3).map((issue) => issue.message).join(' '));
  }
  const dir = getCineStudioProjectDir(projectId);
  await fs.promises.mkdir(dir, { recursive: true });

  // Cache existing valid TTS audio by normalized (text + emotion) so unchanged narrations don't re-synthesize
  const ttsCache = new Map<
    string,
    {
      narrationAudioFile: string;
      narrationAudioUrl?: string;
      narrationDurationSec?: number;
      wordTimestamps?: CineStudioSceneClip['wordTimestamps'];
    }
  >();
  for (const prev of project.scenes) {
    if (!prev.keepOriginalDialogue && prev.narrationText && prev.narrationAudioFile && fs.existsSync(prev.narrationAudioFile)) {
      const key = `${prev.narrationText.trim()}|${prev.emotion || 'neutral'}`;
      ttsCache.set(key, {
        narrationAudioFile: prev.narrationAudioFile,
        narrationAudioUrl: prev.narrationAudioUrl,
        narrationDurationSec: prev.narrationDurationSec,
        wordTimestamps: prev.wordTimestamps,
      });
    }
  }

  const sourceDurationSec = project.analysis?.sourceDurationSec || 5400;
  const maxAllowedSec = Math.max(30, sourceDurationSec - 2.5);
  const safePartCount = Math.max(1, Math.min(6, parsedScript.parts.length || project.partCount)) as
    | 1
    | 2
    | 3
    | 4
    | 5
    | 6;
  const defaultAmbienceVol = parsedScript.audioConfig?.originalDuringNarration ?? 0.04;

  project.partCount = safePartCount;
  project.schemaVersion = parsedScript.schemaVersion;
  project.srtOnlyLimitedMode = parsedScript.srtOnlyLimitedMode;
  project.originalScriptJson = cleanJson;
  project.optimizedScriptV2 = parsedScript.optimizedScriptV2;
  project.optimizedScriptV3 = parsedScript.optimizedScriptV3
    ? (parsedScript.optimizedScriptV3 as unknown as Record<string, unknown>)
    : undefined;
  project.narrationEnabled = parsedScript.narratorCount > 0;
  project.viralAudioMode = parsedScript.narratorCount > 0 ? 'interleaved_hybrid' : 'original_only';
  project.subtitlePreset = parsedScript.captionStyle;
  if (parsedScript.captionsConfig) project.captionsConfig = parsedScript.captionsConfig;
  project.reframeMode = parsedScript.reframeMode;
  if (parsedScript.colorPreset) project.colorGrade = parsedScript.colorPreset;
  if (parsedScript.showMovieTitle !== undefined) project.showMovieTitle = parsedScript.showMovieTitle;
  if (parsedScript.showPartNumber !== undefined) project.showPartNumber = parsedScript.showPartNumber;
  if (parsedScript.showProgressBar !== undefined) project.showProgressBar = parsedScript.showProgressBar;
  if (parsedScript.exportProfile) project.exportProfile = parsedScript.exportProfile;
  if (parsedScript.endingMode) project.endingMode = parsedScript.endingMode;
  if (parsedScript.hideMovieTitleInSeo !== undefined) {
    project.hideMovieTitleInSeo = parsedScript.hideMovieTitleInSeo;
  }
  if (parsedScript.voiceConfig) {
    project.voiceFitConfig = {
      fitMode: parsedScript.voiceConfig.fitMode || 'adaptive',
      minAdaptRatio: parsedScript.voiceConfig.minAdaptRatio ?? 0.95,
      maxAdaptRatio: parsedScript.voiceConfig.maxAdaptRatio ?? 1.12,
    };
  }
  if (parsedScript.audioConfig) {
    if (parsedScript.audioConfig.targetLufs) project.targetLufs = parsedScript.audioConfig.targetLufs;
    if (parsedScript.audioConfig.truePeakDb) project.truePeakDb = parsedScript.audioConfig.truePeakDb;
    if (parsedScript.audioConfig.clipPlaybackRate) {
      project.clipPlaybackRate = parsedScript.audioConfig.clipPlaybackRate;
    }
    if (parsedScript.audioConfig.sfxEnabled !== undefined) {
      project.sfxEnabled = parsedScript.audioConfig.sfxEnabled;
    }
    if (parsedScript.audioConfig.sfxVolume !== undefined) {
      project.sfxVolume = parsedScript.audioConfig.sfxVolume;
    }
    project.audioMixConfig = {
      narratorVolume: parsedScript.audioConfig.narratorVolume ?? 1.0,
      originalDuringNarration: parsedScript.audioConfig.originalDuringNarration ?? 0.04,
      originalDuringClips: parsedScript.audioConfig.originalDuringClips ?? 1.0,
      duckingAttackMs: parsedScript.audioConfig.duckingAttackMs ?? 25,
      duckingReleaseMs: parsedScript.audioConfig.duckingReleaseMs ?? 280,
      lufsTolerance: parsedScript.audioConfig.lufsTolerance ?? 1.5,
    };
  }
  if (parsedScript.exportConfig) {
    if (
      parsedScript.exportConfig.qualityProfile &&
      parsedScript.exportConfig.qualityProfile !== 'light'
    ) {
      project.exportQualityProfile = parsedScript.exportConfig.qualityProfile;
    }
    if (typeof parsedScript.exportConfig.maxPartSizeMb === 'number') {
      project.maxPartSizeMb = parsedScript.exportConfig.maxPartSizeMb;
    }
    if (parsedScript.exportConfig.fps && parsedScript.exportConfig.fps >= 25) {
      project.targetFps = parsedScript.exportConfig.fps;
    }
    if (parsedScript.exportConfig.exportProfile) {
      project.exportProfile = parsedScript.exportConfig.exportProfile;
    }
    if (parsedScript.exportConfig.endingMode) {
      project.endingMode = parsedScript.exportConfig.endingMode;
    }
    if (parsedScript.exportConfig.hideMovieTitleInSeo !== undefined) {
      project.hideMovieTitleInSeo = parsedScript.exportConfig.hideMovieTitleInSeo;
    }
  }
  project.partMeta = parsedScript.parts.map((p) => ({
    partNumber: p.partNumber,
    hookTitle: p.hookTitle,
    ...(p.alternateHook ? { alternateHook: p.alternateHook } : {}),
    targetDurationSec: p.targetDurationSec,
    cliffhangerText: p.cliffhanger,
    cliffhangerMode: p.cliffhangerMode,
    storyBeats: p.storyBeats,
    tiktokDescription: p.tiktok?.description,
    tiktokHashtags: p.tiktok?.hashtags,
    tiktokPinnedComment: p.tiktok?.pinnedComment,
    ...(p.tiktok?.revealComment ? { tiktokRevealComment: p.tiktok.revealComment } : {}),
  }));
  project.viralClips = parsedScript.viralClips;

  const reimportDialogueCues: ParsedSubtitleLine[] = await loadCalibratedDialogueCuesForProject(project).catch(
    (): ParsedSubtitleLine[] => []
  );
  const rebuiltRaw: CineStudioSceneClip[] = parsedScript.flatSegments.map((seg, idx) => {
    let clampedStart = Number(Math.max(0, Math.min(maxAllowedSec - 2.2, seg.startSec)).toFixed(3));
    let clampedDur = Number(
      Math.max(2.2, Math.min(24, seg.durationSec, sourceDurationSec - clampedStart - 0.5)).toFixed(3)
    );
    const isClip = seg.type === 'clip';
    if (isClip && reimportDialogueCues.length > 0) {
      const srtSnapped = snapClipWindowToSrtCues({
        startSec: clampedStart,
        endSec: clampedStart + clampedDur,
        cues: reimportDialogueCues,
        preRollSec: 0.16,
        postRollSec: 0.24,
        maxExtendSec: 1.6,
        sourceDurationSec,
      });
      if (srtSnapped.snapped && srtSnapped.endSec - srtSnapped.startSec >= 2.2) {
        clampedStart = Number(Math.max(0, Math.min(maxAllowedSec - 2.2, srtSnapped.startSec)).toFixed(3));
        clampedDur = Number(
          Math.max(2.2, Math.min(24, srtSnapped.endSec - clampedStart, sourceDurationSec - clampedStart - 0.5)).toFixed(3)
        );
      }
    }
    const matchedReimportSrt =
      isClip && !seg.dialogue && reimportDialogueCues.length > 0
        ? reimportDialogueCues
            .filter((c) => c.startSec >= clampedStart - 0.5 && c.endSec <= clampedStart + clampedDur + 0.5)
            .map((c) => c.text)
            .join(' ')
            .trim()
        : '';
    const finalSubText = isClip ? seg.dialogue || matchedReimportSrt : seg.text;
    const cacheKey = `${seg.text.trim()}|${seg.emotion || 'neutral'}`;
    const cached = !isClip ? ttsCache.get(cacheKey) : undefined;
    const focusResolved = resolveFocusCenterX(seg.focus);
    return {
      id: seg.id || `sc_${idx + 1}`,
      partIndex: Math.min(safePartCount - 1, Math.max(0, seg.partIndex)),
      actTitle: sanitizeClipText(seg.reason || (isClip ? 'Escena original' : 'Narración'), 60),
      sourceStartSec: clampedStart,
      sourceDurationSec: clampedDur,
      trimInSec: 0,
      trimOutSec: 0,
      speed: 1,
      transition: seg.visuals?.[0]?.transition || 'cut',
      narrationText: isClip ? '' : seg.text,
      subtitleText: finalSubText,
      narrationAudioFile: cached?.narrationAudioFile,
      narrationAudioUrl: cached?.narrationAudioUrl,
      narrationDurationSec: cached?.narrationDurationSec,
      wordTimestamps:
        cached?.wordTimestamps && cached.wordTimestamps.length > 0
          ? cached.wordTimestamps
          : isClip && finalSubText
            ? estimateWordTimestampsProportional(finalSubText, clampedDur)
            : [],
      keepOriginalDialogue: isClip,
      narrationDelaySec: 0,
      originalVolume: isClip ? (parsedScript.audioConfig?.originalDuringClips ?? 1.0) : defaultAmbienceVol,
      focalPanRatio: focusResolved.x,
      audioPeakScore: isClip ? 0.85 : 0.55,
      sceneSummary: sanitizeClipText(isClip ? seg.dialogue || seg.reason : seg.text, 140),
      cameraCue: seg.camera,
      emotion: seg.emotion,
      emphasisWords: seg.emphasisWords,
      ...(seg.beatLabel ? { beatLabel: seg.beatLabel } : {}),
      ...(seg.calloutText ? { calloutText: seg.calloutText } : {}),
      framingOverride: seg.framing,
      focus: seg.focus,
      sceneRefId: seg.sceneRefId,
      isFlashforward: seg.isFlashforward,
      allowReuse: seg.allowReuse,
      verification: seg.verification,
      visuals: seg.visuals,
    };
  });

  const variedRebuiltCameras =
    project.optimizeRepeatedCamera !== false
      ? optimizeRepeatedCameraModes(
          rebuiltRaw.map((sc) => ({
            camera: normalizeCameraModeV2(sc.cameraCue),
            type: sc.keepOriginalDialogue ? ('clip' as const) : ('narrator' as const),
          }))
        )
      : null;
  const rebuilt: CineStudioSceneClip[] = variedRebuiltCameras
    ? rebuiltRaw.map((sc, i) => ({
        ...sc,
        cameraCue: variedRebuiltCameras[i]?.camera || sc.cameraCue,
      }))
    : rebuiltRaw;

  const missingNarratorIndices = rebuilt
    .map((sc, idx) => (!sc.keepOriginalDialogue && sc.narrationText && !sc.narrationAudioFile ? idx : -1))
    .filter((idx) => idx >= 0);

  const TTS_BATCH = 2;
  for (let i = 0; i < missingNarratorIndices.length; i += TTS_BATCH) {
    const batch = missingNarratorIndices.slice(i, i + TTS_BATCH);
    await Promise.all(
      batch.map(async (sceneIdx) => {
        const sc = rebuilt[sceneIdx];
        const stem = `tts_${sc.id}_${Date.now().toString(36)}`;
        const tts = await synthesizeNarrationWithTimestamps({
          text: sc.narrationText,
          voiceId: project.voiceId,
          voiceProvider: project.voiceProvider,
          voiceRate: project.voiceRate,
          emotion: sc.emotion,
          preferLang: project.preferLang,
          customPronunciationDict: project.customPronunciationDict,
          outputDir: dir,
          fileStem: stem,
        }).catch(() => null);
        if (tts?.ok && tts.audioPath) {
          const fileName = path.basename(tts.audioPath);
          sc.narrationAudioFile = tts.audioPath;
          sc.narrationAudioUrl = `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files/${encodeURIComponent(fileName)}`;
          sc.narrationDurationSec = tts.durationSec;
          sc.wordTimestamps = tts.wordTimestamps;
        }
      })
    );
    if (i + TTS_BATCH < missingNarratorIndices.length) {
      await new Promise((r) => setTimeout(r, 120));
    }
  }

  const reconciledReimport = reconcilePartDurationsToMinimum({
    scenes: rebuilt,
    partMeta: project.partMeta,
    defaultPartTargetSec:
      project.exportProfile === 'viral_growth_55s'
        ? 55
        : project.exportProfile === 'viral_standard_75s'
          ? 75
          : undefined,
    sourceDurationSec,
    voiceRate: project.voiceRate,
    clipPlaybackRate: project.clipPlaybackRate,
    language: project.dubbingVariant || project.preferLang,
    narrationEnabled: project.narrationEnabled,
  });
  if (reconciledReimport.adjustments.length > 0) {
    logger.info(
      `[CineStudio] Reconciled short part durations on reimport (${project.id}): ` +
        reconciledReimport.adjustments
          .map((a) => `P${a.partNumber}: ${a.beforeSec}s -> ${a.afterSec}s (min ${a.targetDurationSec}s, atempo=${a.voiceAtempoApplied})`)
          .join(' | ')
    );
  }
  project.scenes = reconciledReimport.scenes;
  const report = await buildProjectV3QaReport({
    project,
    projectDir: dir,
    sourceDurationSec,
    rawScriptJson: cleanJson,
    unknownFields: parsedScript.unknownFields,
  });

  // Clear stale rendered MP4s from previous script versions before writing new script outputs
  const staleFiles = await fs.promises.readdir(dir).catch(() => []);
  await Promise.all(
    staleFiles
      .filter(
        (fname) =>
          /^part-[1-6](?:-hookb|_tail)?\.mp4$/i.test(fname) ||
          /^viral-clip-(?:[1-9]|1\d|20)\.mp4$/i.test(fname) ||
          /^cover-part-[1-6]\.png$/i.test(fname) ||
          fname === 'master.mp4' ||
          fname === 'vertical_9_16.mp4'
      )
      .map((fname) => fs.promises.rm(path.join(dir, fname), { force: true }).catch(() => {}))
  );

  project.errorReport = report;
  const baseFiles = `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files`;
  const isEnglishReimport = project.preferLang === 'EN';
  project.outputs = {
    ...(project.outputs.referencePackUrl ? { referencePackUrl: project.outputs.referencePackUrl } : {}),
    ...(project.outputs.srtUrl ? { srtUrl: project.outputs.srtUrl } : {}),
    parts: [],
    viralClips: [],
    reportUrl: `${baseFiles}/qa_report.json`,
    originalJsonUrl: `${baseFiles}/original_script.json`,
    optimizedJsonUrl: parsedScript.optimizedScriptV3
      ? `${baseFiles}/optimized_script_v3.json`
      : `${baseFiles}/optimized_script_v2.json`,
    partSocialCopy: parsedScript.parts.map((p) => ({
      partIndex: p.partNumber - 1,
      tiktokHook: p.hookTitle,
      ...(p.alternateHook?.hookTitle ? { hookBText: p.alternateHook.hookTitle } : {}),
      tiktokCaption:
        p.tiktok?.description ||
        (p.cliffhanger
          ? `${p.hookTitle} · ${p.cliffhanger}`
          : `${project.title} — ${isEnglishReimport ? 'Part' : 'Parte'} ${p.partNumber}`),
      pinnedSearchComment: p.tiktok?.pinnedComment,
      ...(p.tiktok?.revealComment ? { revealComment: p.tiktok.revealComment } : {}),
      tiktokHashtags:
        p.tiktok?.hashtags && p.tiktok.hashtags.length > 0
          ? p.tiktok.hashtags
          : isEnglishReimport
            ? ['#movies', '#recap', '#fyp']
            : ['#cine', '#resumen', '#fyp'],
    })),
  };
  await Promise.all([
    fs.promises.writeFile(path.join(dir, 'original_script.json'), cleanJson, 'utf8'),
    fs.promises.writeFile(
      path.join(dir, 'optimized_script_v2.json'),
      JSON.stringify(parsedScript.optimizedScriptV2, null, 2),
      'utf8'
    ),
    ...(parsedScript.optimizedScriptV3
      ? [
          fs.promises.writeFile(
            path.join(dir, 'optimized_script_v3.json'),
            JSON.stringify(parsedScript.optimizedScriptV3, null, 2),
            'utf8'
          ),
        ]
      : []),
    fs.promises.writeFile(path.join(dir, 'error_report.json'), JSON.stringify(report, null, 2), 'utf8'),
    fs.promises.writeFile(path.join(dir, 'qa_report.json'), JSON.stringify(report, null, 2), 'utf8'),
  ]).catch(() => {});

  const reusedCount = rebuilt.filter((s) => !s.keepOriginalDialogue).length - missingNarratorIndices.length;
  project.status = 'ready';
  project.progressPct = 100;
  project.statusMessage = `JSON v${parsedScript.schemaVersion} reimportado (${rebuilt.length} bloques · ${Math.max(0, reusedCount)} voces reutilizadas · ${report.summary.errorsCount} errores / ${report.summary.warningsCount} avisos).`;
  project.updatedAt = Date.now();
  await persistProjectToDisk(project);
  broadcastProjectUpdate(project);
  return project;
}

export async function loadRefPackReferenceSets(projectDir: string): Promise<{
  validFrameIds?: Set<string>;
  validSceneIds?: Set<string>;
  expectedVideoHash?: string;
}> {
  const refDir = path.join(projectDir, 'refpack');
  const sceneIdxPath = path.join(refDir, 'scene_index.json');
  const manifestPath = path.join(refDir, 'manifest.json');
  if (!fs.existsSync(sceneIdxPath)) return {};

  try {
    const rawJson = JSON.parse(await fs.promises.readFile(sceneIdxPath, 'utf8')) as unknown;
    const rawScenes = Array.isArray(rawJson)
      ? rawJson
      : rawJson && typeof rawJson === 'object' && Array.isArray((rawJson as Record<string, unknown>).scenes)
        ? ((rawJson as Record<string, unknown>).scenes as unknown[])
        : [];
    const validFrameIds = new Set<string>();
    const validSceneIds = new Set<string>();
    for (const entry of rawScenes) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      if (typeof e.sceneId === 'string' && e.sceneId) validSceneIds.add(e.sceneId);
      const frameEntries = Array.isArray(e.referenceFrames)
        ? e.referenceFrames
        : Array.isArray(e.frames)
          ? e.frames
          : [];
      for (const fr of frameEntries) {
        if (fr && typeof fr === 'object' && typeof (fr as Record<string, unknown>).frameId === 'string') {
          validFrameIds.add(String((fr as Record<string, unknown>).frameId));
        }
      }
    }
    let expectedVideoHash: string | undefined;
    if (fs.existsSync(manifestPath)) {
      const manifestRaw = JSON.parse(await fs.promises.readFile(manifestPath, 'utf8')) as Record<string, unknown>;
      if (typeof manifestRaw.videoHash === 'string' && manifestRaw.videoHash) {
        expectedVideoHash = manifestRaw.videoHash;
      }
    } else if (
      rawJson &&
      typeof rawJson === 'object' &&
      !Array.isArray(rawJson) &&
      typeof (rawJson as Record<string, unknown>).videoHash === 'string'
    ) {
      expectedVideoHash = String((rawJson as Record<string, unknown>).videoHash);
    }
    return {
      validFrameIds: validFrameIds.size > 0 ? validFrameIds : undefined,
      validSceneIds: validSceneIds.size > 0 ? validSceneIds : undefined,
      expectedVideoHash,
    };
  } catch {
    return {};
  }
}

export async function buildProjectV3QaReport(opts: {
  project: CineStudioProject;
  projectDir: string;
  sourceDurationSec: number;
  rawScriptJson?: string;
  unknownFields?: string[];
  postRenderQc?: CineStudioPostRenderPartQc[];
  cropDetectAppliedCount?: number;
}): Promise<CineStudioErrorReport> {
  const { project, projectDir, sourceDurationSec, rawScriptJson, unknownFields, postRenderQc } = opts;

  const baseLegacy = buildScriptValidationReport({
    movie: project.title,
    schemaVersion: project.schemaVersion || '3.0',
    sourceDurationSec,
    scenes: project.scenes,
    unknownFields,
    postRenderQc,
  });

  const issues: CineStudioErrorReportIssue[] = [];
  let storyCoverage: CineStudioErrorReport['storyCoverage'];
  let srtOnlyLimitedMode = Boolean(project.srtOnlyLimitedMode);
  let semanticDisclaimer =
    'La cobertura narrativa (storyBeats) es declarativa de la IA externa y no se verifica semánticamente dentro de la app.';

  const refSets = await loadRefPackReferenceSets(projectDir);

  if (rawScriptJson && rawScriptJson.trim()) {
    try {
      const parsedRaw = JSON.parse(rawScriptJson) as unknown;
      const hasVisualReferencePack = Boolean(
        project.referencePackInfo?.qualityGatePassed ||
          (refSets.validFrameIds && refSets.validFrameIds.size > 0)
      );
      const v3Val = validateCineStudioV3Script(parsedRaw, {
        sourceDurationSec,
        validFrameIds: refSets.validFrameIds,
        validSceneIds: refSets.validSceneIds,
        expectedVideoHash: refSets.expectedVideoHash,
        hasVisualReferencePack,
        strictUnknownProperties: true,
        expectedDubbingVariant: normalizeDubbingVariant(project.dubbingVariant, project.preferLang),
        expectedFraming: mapReframeToV2Framing(project.reframeMode),
      });
      srtOnlyLimitedMode = v3Val.srtOnlyLimitedMode;
      storyCoverage = v3Val.storyCoverage;
      if (v3Val.storyCoverage?.note) {
        semanticDisclaimer = v3Val.storyCoverage.note;
      }
      for (const issue of v3Val.issues) {
        issues.push({
          part: issue.part,
          segmentId: issue.segmentId,
          severity: issue.severity,
          timestamp: issue.timestamp,
          code: issue.code,
          message: issue.message,
          suggestedAction: issue.suggestedAction,
        });
      }
    } catch {
      // Keep base legacy issues if raw JSON is unavailable or unparseable
      issues.push(...baseLegacy.issues);
    }
  } else {
    issues.push(...baseLegacy.issues);
  }

  // Post-TTS voice fit audit: check real measured narrationDurationSec against available visual duration
  const maxAdaptRatio = project.voiceFitConfig?.maxAdaptRatio ?? 1.12;
  const fitMode = project.voiceFitConfig?.fitMode || 'adaptive';
  for (const sc of project.scenes) {
    if (sc.keepOriginalDialogue) continue;
    const availDur =
      sc.visuals && sc.visuals.length > 0
        ? sc.visuals.reduce((acc, v) => acc + Math.max(0, v.endSec - v.startSec), 0)
        : Math.max(0.5, sc.sourceDurationSec - sc.trimInSec - sc.trimOutSec);
    const narDur = sc.narrationDurationSec;
    if (typeof narDur === 'number' && narDur > 0.2) {
      const verdict = classifyNarrationOverflow({
        availableDurationSec: availDur,
        generatedVoiceDurationSec: narDur,
        fitMode,
        maxAdaptRatio,
      });
      if (verdict === 'error' || verdict === 'warning') {
        issues.push({
          part: sc.partIndex + 1,
          segmentId: sc.id,
          severity: verdict,
          code: 'NARRATION_OVERFLOW_REQUIRES_EXTERNAL_REPAIR',
          message:
            verdict === 'error'
              ? `Desajuste grave de locución (${narDur.toFixed(2)}s vs ${availDur.toFixed(2)}s de vídeo disponible). Corrige el guion antes de exportar.`
              : `La locución sintetizada (${narDur.toFixed(2)}s) supera ligeramente los planos (${availDur.toFixed(2)}s × ${maxAdaptRatio.toFixed(2)}); el motor ajustará el ritmo y extenderá la toma de forma continua sin congelar fotogramas.`,
          availableDuration: Number(availDur.toFixed(2)),
          generatedVoiceDuration: Number(narDur.toFixed(2)),
          suggestedAction:
            'Si deseas más precisión rítmica, acorta la frase o añade más planos en visuals[] con el Prompt de Reparación.',
        });
      } else if (verdict === 'tempo_adapted') {
        issues.push({
          part: sc.partIndex + 1,
          segmentId: sc.id,
          severity: 'info',
          code: 'NARRATION_TEMPO_ADAPTED',
          message: `La voz (${narDur.toFixed(2)}s) se ajustará con atempo acotado (≤${maxAdaptRatio}x) para encajar en ${availDur.toFixed(2)}s.`,
          availableDuration: Number(availDur.toFixed(2)),
          generatedVoiceDuration: Number(narDur.toFixed(2)),
          suggestedAction: 'Ajuste automático dentro de márgenes naturales.',
        });
      }
    }
  }

  // Merge post-render QC failures into structured issues
  if (postRenderQc && postRenderQc.length > 0) {
    for (const qc of postRenderQc) {
      if (!qc.passed) {
        issues.push({
          part: qc.partNumber,
          segmentId: `part-${qc.partNumber}`,
          severity: 'warning',
          code: 'POST_RENDER_QC_ALERT',
          message: `Parte ${qc.partNumber} (${qc.fileName}): ${qc.notes.join(' · ') || 'Revisa métricas técnicas'}`,
          suggestedAction: 'Revisa los clips afectados y usa Re-render Parte N tras corregir el JSON.',
        });
      }
    }
  }

  // Compute reframing coverage & fallback metrics
  let totalShots = 0;
  let explicitFocusCount = 0;
  let geometricMotionFallbackCount = 0;
  let hybridFallbackCount = 0;
  let blurredFallbackCount = 0;
  let lowConfidenceCount = 0;
  let occupancySum = 0;
  for (const sc of project.scenes) {
    const shots = sc.visuals && sc.visuals.length > 0 ? sc.visuals : [{ framing: sc.framingOverride, focus: sc.focus }];
    for (const shot of shots) {
      totalShots += 1;
      const mode = shot.framing || project.reframeMode || 'cinematic_hybrid';
      const hasCoords = Boolean(
        shot.focus &&
          (typeof shot.focus.x === 'number' ||
            (Array.isArray(shot.focus.keyframes) && shot.focus.keyframes.length >= 2) ||
            (shot.focus.position && shot.focus.position !== 'center'))
      );
      if (hasCoords) {
        explicitFocusCount += 1;
      } else {
        geometricMotionFallbackCount += 1;
      }
      if (shot.focus?.type === 'two_subjects' || shot.focus?.type === 'wide' || mode === 'cinematic_hybrid') {
        hybridFallbackCount += 1;
      }
      if (mode === 'letterbox_blur') {
        blurredFallbackCount += 1;
      }
      if (typeof shot.focus?.confidence === 'number' && shot.focus.confidence < 0.5) {
        lowConfidenceCount += 1;
      }
      const occ =
        mode === 'smart_pan' || mode === 'full_vertical'
          ? 1.0
          : mode === 'cinematic_hybrid'
            ? 0.64
            : 0.42;
      occupancySum += occ;
    }
  }

  const errorsCount = issues.filter((i) => i.severity === 'error').length;
  const warningsCount = issues.filter((i) => i.severity === 'warning').length;
  const infoCount = issues.filter((i) => i.severity === 'info').length;
  const status: CineStudioErrorReport['status'] =
    errorsCount > 0 ? 'needs_correction' : warningsCount > 0 ? 'warnings' : 'ok';

  return {
    reportVersion: '3.0',
    movie: project.title,
    schemaVersion: project.schemaVersion || '3.0',
    status,
    generatedAt: new Date().toISOString(),
    srtOnlyLimitedMode,
    semanticDisclaimer,
    reframingMetrics: {
      totalShots,
      explicitFocusCount,
      geometricMotionFallbackCount,
      hybridFallbackCount,
      blurredFallbackCount,
      lowConfidenceCount,
      averageImageOccupancyRatio: totalShots > 0 ? Number((occupancySum / totalShots).toFixed(2)) : 0,
      cropDetectAppliedCount:
        opts.cropDetectAppliedCount ?? project.errorReport?.reframingMetrics?.cropDetectAppliedCount ?? 0,
    },
    storyCoverage,
    summary: {
      totalParts: project.partCount,
      totalSegments: project.scenes.length,
      errorsCount,
      warningsCount,
      infoCount,
    },
    issues,
    postRenderQc,
  };
}

export interface ProjectRefPackCompletedPayload {
  manifest: CineStudioV3RefPackManifest & {
    qualityGatePassed?: boolean;
    qualityGateStatus?: 'ready' | 'incomplete' | 'failed';
    qualityGateReasons?: string[];
  };
  qualityGatePassed: boolean;
  qualityGateStatus: 'ready' | 'incomplete' | 'failed';
  qualityGateReasons: string[];
  primaryZipUrl?: string;
  diagnosticZipUrl?: string;
  volumes: Array<CineStudioV3RefPackVolume & { downloadUrl: string }>;
  individualFiles: Array<{ file: string; downloadUrl: string }>;
}

export function readExistingProjectReferencePackPayload(
  projectId: string
): ProjectRefPackCompletedPayload | null {
  if (!isValidCineStudioProjectId(projectId)) return null;
  const refDir = path.join(getCineStudioProjectDir(projectId), 'refpack');
  const manifestPath = path.join(refDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) return null;
  try {
    const raw = fs.readFileSync(manifestPath, 'utf8');
    const manifest = JSON.parse(raw) as CineStudioV3RefPackManifest & {
      qualityGatePassed?: boolean;
      qualityGateStatus?: 'ready' | 'incomplete' | 'failed';
      qualityGateReasons?: string[];
    };
    if (!manifest || !Array.isArray(manifest.splitVolumes) || manifest.splitVolumes.length === 0) {
      return null;
    }
    const primaryFileName = manifest.splitVolumes[0].fileName || 'reference_pack_v3.zip';
    const primaryZipAbs = resolveSafeRefPackArtifactPath(refDir, primaryFileName);
    if (!primaryZipAbs || !fs.existsSync(primaryZipAbs)) return null;
    const encodedId = encodeURIComponent(projectId);
    const fileUrl = (f: string) =>
      `/api/cinestudio/projects/${encodedId}/reference-pack/file?file=${encodeURIComponent(f)}&download=1`;

    // Fail-closed: if qualityGatePassed === false, DO NOT expose primaryZipUrl/volumes as a valid pack!
    const gatePassed = manifest.qualityGatePassed !== false;
    const gateStatus: 'ready' | 'incomplete' | 'failed' = gatePassed
      ? 'ready'
      : manifest.qualityGateStatus || 'incomplete';
    const gateReasons = Array.isArray(manifest.qualityGateReasons) ? manifest.qualityGateReasons : [];

    return {
      manifest,
      qualityGatePassed: gatePassed,
      qualityGateStatus: gateStatus,
      qualityGateReasons: gateReasons,
      ...(gatePassed
        ? {
            primaryZipUrl: fileUrl(primaryFileName),
            volumes: manifest.splitVolumes.map((v) => ({
              ...v,
              downloadUrl: fileUrl(v.fileName),
            })),
          }
        : {
            diagnosticZipUrl: fileUrl(primaryFileName),
            volumes: [],
          }),
      individualFiles: (manifest.files || []).map((f) => ({
        file: f,
        downloadUrl: fileUrl(f),
      })),
    };
  } catch {
    return null;
  }
}

function hasProjectRefPackCheckpoint(projectId: string): boolean {
  if (!isValidCineStudioProjectId(projectId)) return false;
  const cpPath = path.join(getCineStudioProjectDir(projectId), 'refpack_checkpoint', 'refpack_checkpoint.json');
  return fs.existsSync(cpPath);
}

export function getProjectReferencePackStatus(projectId: string): {
  status: RefPackJobState['status'];
  phase?: RefPackJobState['phase'];
  progressPct: number;
  message: string;
  error?: string;
  elapsedMs?: number;
  processedUpToMs?: number;
  totalDurationMs?: number;
  validFramesCount?: number;
  provisionalCoveragePct?: number;
  failedBlocksCount?: number;
  speedX?: number | null;
  etaSec?: number | null;
  cacheStatus?: 'cold' | 'warm' | 'unknown';
  phaseTimingsMs?: Record<string, number>;
  qualityGatePassed?: boolean;
  qualityGateStatus?: 'ready' | 'incomplete' | 'failed';
  qualityGateReasons?: string[];
  diagnosticZipUrl?: string;
  hasResumableCheckpoint?: boolean;
  updatedAt: number;
  manifest?: CineStudioV3RefPackManifest;
  primaryZipUrl?: string;
  volumes?: Array<CineStudioV3RefPackVolume & { downloadUrl: string }>;
  individualFiles?: Array<{ file: string; downloadUrl: string }>;
} {
  const hasCheckpoint = hasProjectRefPackCheckpoint(projectId);
  const job = refPackJobs.get(projectId);
  const persisted = readPersistedRefPackJobSync(projectId);

  if (job) {
    const completedPayload =
      job.status === 'completed' || job.status === 'incomplete'
        ? readExistingProjectReferencePackPayload(projectId)
        : null;
    return {
      status: job.status,
      phase: job.phase,
      progressPct: job.progressPct,
      message: job.message,
      error: job.error,
      elapsedMs: job.elapsedMs,
      processedUpToMs: job.processedUpToMs,
      totalDurationMs: job.totalDurationMs,
      validFramesCount: job.validFramesCount,
      provisionalCoveragePct: job.provisionalCoveragePct,
      failedBlocksCount: job.failedBlocksCount,
      speedX: job.speedX,
      etaSec: job.etaSec,
      cacheStatus: job.cacheStatus,
      phaseTimingsMs: job.phaseTimingsMs,
      qualityGatePassed: job.qualityGatePassed ?? completedPayload?.qualityGatePassed,
      qualityGateStatus: job.qualityGateStatus ?? completedPayload?.qualityGateStatus,
      qualityGateReasons: job.qualityGateReasons ?? completedPayload?.qualityGateReasons,
      diagnosticZipUrl: job.diagnosticZipUrl ?? completedPayload?.diagnosticZipUrl,
      hasResumableCheckpoint: hasCheckpoint,
      updatedAt: job.updatedAt,
      ...(completedPayload || {}),
    };
  }

  // Hydrate status from persistent queue record (survives browser reloads & container restarts!)
  if (persisted) {
    const isStaleRunning =
      persisted.status === 'running' &&
      typeof persisted.leaseExpiresAt === 'number' &&
      persisted.leaseExpiresAt < Date.now();
    const mappedStatus: RefPackJobState['status'] = isStaleRunning
      ? hasCheckpoint
        ? 'incomplete'
        : 'failed'
      : persisted.status === 'running'
        ? 'generating'
        : persisted.status;
    const payload =
      mappedStatus === 'completed' || mappedStatus === 'incomplete'
        ? readExistingProjectReferencePackPayload(projectId)
        : null;
    const encodedId = encodeURIComponent(projectId);
    const diagUrl =
      payload?.diagnosticZipUrl ||
      (persisted.diagnosticZipFileName
        ? `/api/cinestudio/projects/${encodedId}/reference-pack/file?file=${encodeURIComponent(persisted.diagnosticZipFileName)}&download=1`
        : undefined);
    return {
      status: mappedStatus,
      phase: persisted.phase,
      progressPct: isStaleRunning ? Math.min(95, persisted.progressPct) : persisted.progressPct,
      message: isStaleRunning
        ? 'Proceso interrumpido tras reinicio del servidor. Puedes reanudar desde el último checkpoint verificado.'
        : persisted.message,
      error: isStaleRunning ? 'El worker se reinició antes de completar la extracción.' : persisted.error,
      elapsedMs: persisted.elapsedMs,
      processedUpToMs: persisted.processedUpToMs,
      totalDurationMs: persisted.totalDurationMs,
      validFramesCount: persisted.validFramesCount,
      provisionalCoveragePct: persisted.provisionalCoveragePct,
      failedBlocksCount: persisted.failedBlocksCount,
      speedX: persisted.speedX,
      etaSec: persisted.etaSec,
      cacheStatus: persisted.cacheStatus,
      phaseTimingsMs: persisted.phaseTimingsMs as Record<string, number>,
      qualityGatePassed: persisted.qualityGatePassed ?? payload?.qualityGatePassed,
      qualityGateStatus: persisted.qualityGateStatus ?? payload?.qualityGateStatus,
      qualityGateReasons: persisted.qualityGateReasons ?? payload?.qualityGateReasons,
      diagnosticZipUrl: diagUrl,
      hasResumableCheckpoint: hasCheckpoint,
      updatedAt: persisted.updatedAt,
      ...(payload || {}),
    };
  }

  const existing = readExistingProjectReferencePackPayload(projectId);
  if (existing) {
    return {
      ...existing,
      status: existing.qualityGatePassed ? 'completed' : 'incomplete',
      phase: 'done',
      progressPct: existing.qualityGatePassed ? 100 : 0,
      message: existing.qualityGatePassed
        ? `Paquete visual V3 listo (${existing.manifest.counts.frames} frames · ${existing.manifest.counts.sheets} contact sheets).`
        : `Paquete anterior bloqueado por Quality Gate (${existing.qualityGateReasons[0] || 'cobertura insuficiente'}).`,
      hasResumableCheckpoint: hasCheckpoint,
      updatedAt: Date.now(),
    };
  }

  return {
    status: 'idle',
    progressPct: 0,
    message: '',
    hasResumableCheckpoint: hasCheckpoint,
    updatedAt: 0,
  };
}

export function cancelProjectReferencePackV3(projectId: string): boolean {
  let cancelled = false;
  const job = refPackJobs.get(projectId);
  if (job && (job.status === 'generating' || job.status === 'queued')) {
    job.controller?.abort();
    job.status = 'cancelled';
    job.phase = 'done';
    job.message = 'Generación de paquete visual cancelada.';
    job.updatedAt = Date.now();
    cancelled = true;
  }
  void requestCancelPersistedRefPackJob(projectId).catch(() => {});
  return cancelled || Boolean(readPersistedRefPackJobSync(projectId)?.cancelRequested);
}

export function resolveSafeProjectRefPackFile(projectId: string, relativeFile: string): string | null {
  if (!isValidCineStudioProjectId(projectId)) return null;
  const refDir = path.join(getCineStudioProjectDir(projectId), 'refpack');
  return resolveSafeRefPackArtifactPath(refDir, relativeFile);
}

export async function startProjectReferencePackV3Job(
  projectId: string,
  opts?: Parameters<typeof generateProjectReferencePackV3>[1]
): Promise<boolean> {
  const project = await getCineStudioProject(projectId);
  if (!project) return false;

  const { record, deduplicated } = await enqueuePersistedRefPackJob({
    projectId,
    payload: (opts || {}) as Record<string, unknown>,
  });
  if (deduplicated) {
    return true;
  }

  // If external worker mode is configured on the web container, let the private worker claim the lease
  if (
    String(process.env.CINESTUDIO_WORKER_MODE || 'inline').trim().toLowerCase() === 'external' &&
    String(process.env.CINESTUDIO_ROLE || 'web').trim().toLowerCase() !== 'worker'
  ) {
    refPackJobs.delete(projectId);
    return true;
  }

  const prevJob = refPackJobs.get(projectId);
  if (prevJob?.controller) {
    prevJob.controller.abort();
  }
  const controller = new AbortController();
  refPackJobs.set(projectId, {
    status: 'queued',
    phase: 'queued',
    progressPct: 1,
    message: record.message,
    controller,
    updatedAt: Date.now(),
  });
  void generateProjectReferencePackV3(projectId, opts, controller).catch((err) => {
    const cur = refPackJobs.get(projectId);
    if (cur && cur.controller === controller) {
      if (controller.signal.aborted) {
        cur.status = 'cancelled';
        cur.phase = 'done';
        cur.message = 'Generación de paquete visual cancelada.';
      } else {
        cur.status = 'failed';
        cur.phase = 'done';
        cur.error = (err as Error)?.message || 'Error generando el paquete visual V3';
        cur.message = cur.error;
      }
      cur.controller = undefined;
      cur.updatedAt = Date.now();
    }
  });
  return true;
}

export async function generateProjectReferencePackV3(
  projectId: string,
  opts?: {
    profile?: CineStudioV3RefPackProfile;
    budgetMb?: number;
    srtText?: string;
    srtOffsetMs?: number;
    srtDriftRatio?: number;
    rangeStartSec?: number;
    rangeEndSec?: number;
    refineStartSec?: number;
    refineEndSec?: number;
    refineStepSec?: number;
    maxFramesCap?: number;
    resumeFromCheckpoint?: boolean;
    alternateSourceUrl?: string;
    cacheRootDir?: string;
  },
  preAllocatedController?: AbortController
): Promise<GeneratedReferencePackV3Result | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  const dir = getCineStudioProjectDir(projectId);

  const prevJob = refPackJobs.get(projectId);
  if (prevJob?.controller && prevJob.controller !== preAllocatedController) {
    prevJob.controller.abort();
  }
  const controller = preAllocatedController || new AbortController();
  const state: RefPackJobState = {
    status: 'queued',
    phase: 'queued',
    progressPct: 2,
    message: 'Esperando turno del motor multimedia (máx. 1 trabajo pesado concurrente)…',
    controller,
    updatedAt: Date.now(),
  };
  refPackJobs.set(projectId, state);

  const existingQueueRec = readPersistedRefPackJobSync(projectId);
  let persistedRec: PersistedRefPackJobRecord = existingQueueRec || {
    jobId: `job_${Date.now().toString(36)}`,
    projectId,
    idempotencyKey: `${projectId}:${Date.now()}`,
    kind: 'refpack_v3',
    status: 'queued',
    phase: 'queued',
    progressPct: 2,
    message: state.message,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    elapsedMs: 0,
    processedUpToMs: 0,
    totalDurationMs: 0,
    validFramesCount: 0,
    provisionalCoveragePct: 0,
    failedBlocksCount: 0,
    speedX: null,
    etaSec: null,
    cacheStatus: 'unknown',
    phaseTimingsMs: {},
    payload: (opts || {}) as Record<string, unknown>,
  };

  let releaseSemaphore: (() => void) | null = null;
  let leaseTimer: NodeJS.Timeout | null = null;
  let tempWorkDir = '';

  try {
    releaseSemaphore = await cineStudioHeavyJobSemaphore.acquire(controller.signal);
    const leasedRec = await acquireJobLease(persistedRec);
    if (!leasedRec) {
      throw new Error('El trabajo de paquete visual ya está siendo procesado o alcanzó el máximo de reintentos.');
    }
    persistedRec = leasedRec;

    leaseTimer = setInterval(() => {
      void renewJobLease(projectId)
        .then((res) => {
          if (res.cancelled && !controller.signal.aborted) {
            controller.abort();
          }
        })
        .catch(() => {});
    }, 10_000);

    state.status = 'generating';
    state.phase = 'validation';
    state.progressPct = 3;
    state.message = 'Resolviendo fuente multimedia autorizada y preparando caché local…';
    state.updatedAt = Date.now();

    // Support explicit alternate authorized source URL when primary mirror is unstable
    let effectiveSourceUrl = '';
    let effectiveHeadersArgs: string[] = [];
    if (typeof opts?.alternateSourceUrl === 'string' && opts.alternateSourceUrl.trim()) {
      const altClean = opts.alternateSourceUrl.trim();
      if (isTrustedAppApiStreamUrl(altClean)) {
        effectiveSourceUrl = altClean;
      } else if (/^https?:\/\//i.test(altClean)) {
        const ssrf = await validateSafeOutboundUrl(altClean).catch(() => ({ safe: false as const }));
        if (!ssrf.safe) {
          throw new Error('La fuente alternativa indicada fue bloqueada por seguridad SSRF.');
        }
        effectiveSourceUrl = altClean;
      } else {
        throw new Error('La fuente alternativa debe ser una URL HTTP(S) autorizada.');
      }
    } else {
      const resolved = await resolveWorkingSourceCandidate({ project });
      if (!resolved.candidate) {
        throw new Error(
          'No se pudo resolver el vídeo de origen para generar el paquete visual de referencia. Prueba a seleccionar otra fuente autorizada.'
        );
      }
      effectiveSourceUrl = resolved.candidate.streamUrl;
      effectiveHeadersArgs = resolved.sourceKind === 'synthetic' ? [] : resolved.candidate.headersArgs;
    }

    const refOutputDir = path.join(dir, 'refpack');
    const checkpointDir = path.join(dir, 'refpack_checkpoint');
    tempWorkDir = path.join(dir, `refwork_${Date.now()}`);
    await fs.promises.mkdir(tempWorkDir, { recursive: true });

    const srtPath = path.join(dir, 'subtitles.srt');
    const hasExplicitSrt = typeof opts?.srtText === 'string' && opts.srtText.trim().length > 0;
    const srtText = hasExplicitSrt
      ? opts.srtText
      : fs.existsSync(srtPath)
        ? await fs.promises.readFile(srtPath, 'utf8').catch(() => undefined)
        : undefined;
    if (hasExplicitSrt && srtText) {
      await fs.promises.mkdir(dir, { recursive: true });
      await fs.promises.writeFile(srtPath, srtText, 'utf8').catch(() => {});
    }
    const effectiveSrtOffsetMs =
      typeof opts?.srtOffsetMs === 'number' && Number.isFinite(opts.srtOffsetMs)
        ? Math.max(-600_000, Math.min(600_000, Math.round(opts.srtOffsetMs)))
        : (project.srtOffsetMs ?? 0);
    const effectiveSrtDriftRatio =
      typeof opts?.srtDriftRatio === 'number' &&
      Number.isFinite(opts.srtDriftRatio) &&
      opts.srtDriftRatio >= 0.9 &&
      opts.srtDriftRatio <= 1.1
        ? Number(opts.srtDriftRatio.toFixed(6))
        : (project.srtDriftRatio ?? 1.0);

    const langNorm: 'ES' | 'LAT' | 'VOSE' | 'EN' =
      project.preferLang === 'EN'
        ? 'EN'
        : project.preferLang === 'LAT'
          ? 'LAT'
          : project.preferLang === 'VOSE'
            ? 'VOSE'
            : 'ES';

    let lastDiskProgressPersistAt = 0;

    const result = await generateReferencePackV3({
      projectId,
      movieTitle: project.title,
      movieYear: project.year,
      language: langNorm,
      partCount: project.partCount || 3,
      resolution: project.resolution === '1080p' ? '1080x1920' : '720x1280',
      sourceUrl: effectiveSourceUrl,
      headersArgs: effectiveHeadersArgs,
      workDir: tempWorkDir,
      outputDir: refOutputDir,
      checkpointDir,
      cacheRootDir: opts?.cacheRootDir,
      resumeFromCheckpoint: opts?.resumeFromCheckpoint ?? true,
      srtText,
      srtOffsetMs: effectiveSrtOffsetMs,
      srtDriftRatio: effectiveSrtDriftRatio,
      profile: normalizeRefPackProfile(opts?.profile),
      rangeStartSec: opts?.rangeStartSec,
      rangeEndSec: opts?.rangeEndSec,
      refineStartSec: opts?.refineStartSec,
      refineEndSec: opts?.refineEndSec,
      refineStepSec: opts?.refineStepSec,
      budgetMb: opts?.budgetMb,
      maxFramesCap: opts?.maxFramesCap,
      signal: controller.signal,
      onDetailedProgress: (details) => {
        state.phase = details.phase;
        state.progressPct = details.progressPct;
        state.message = details.message;
        state.elapsedMs = details.elapsedMs;
        state.processedUpToMs = details.processedUpToMs;
        state.totalDurationMs = details.totalDurationMs;
        state.validFramesCount = details.validFramesCount;
        state.provisionalCoveragePct = details.provisionalCoveragePct;
        state.failedBlocksCount = details.failedBlocksCount;
        state.speedX = details.speedX;
        state.etaSec = details.etaSec;
        state.cacheStatus = details.cacheStatus;
        state.phaseTimingsMs = details.phaseTimingsMs as Record<string, number>;
        state.updatedAt = Date.now();

        const now = Date.now();
        if (now - lastDiskProgressPersistAt >= 1200) {
          lastDiskProgressPersistAt = now;
          persistedRec = {
            ...persistedRec,
            status: 'running',
            phase: details.phase,
            progressPct: details.progressPct,
            message: details.message,
            elapsedMs: details.elapsedMs,
            processedUpToMs: details.processedUpToMs,
            totalDurationMs: details.totalDurationMs,
            validFramesCount: details.validFramesCount,
            provisionalCoveragePct: details.provisionalCoveragePct,
            failedBlocksCount: details.failedBlocksCount,
            speedX: details.speedX,
            etaSec: details.etaSec,
            cacheStatus: details.cacheStatus,
            phaseTimingsMs: details.phaseTimingsMs,
          };
          void savePersistedRefPackJob(persistedRec).catch(() => {});
        }
      },
    });

    const gatePassed = result.qualityGate.passed;
    const encodedId = encodeURIComponent(projectId);
    const diagFileName = !gatePassed && result.diagnosticZipPath ? path.basename(result.diagnosticZipPath) : undefined;
    const diagUrl = diagFileName
      ? `/api/cinestudio/projects/${encodedId}/reference-pack/file?file=${encodeURIComponent(diagFileName)}&download=1`
      : undefined;

    project.srtOffsetMs = effectiveSrtOffsetMs;
    project.srtDriftRatio = effectiveSrtDriftRatio;
    project.referencePackInfo = {
      packVersion: '3.0',
      profile: result.manifest.profile,
      videoHash: result.manifest.videoHash,
      generatedAt: result.manifest.generatedAt,
      totalSizeBytes: result.manifest.totalSizeBytes,
      scenesCount: result.manifest.counts.scenes,
      framesCount: result.manifest.counts.frames,
      sheetsCount: result.manifest.counts.sheets,
      coveragePct: result.coverageReport.coveragePct,
      maxGapSec: result.coverageReport.maxGapSec,
      srtOriginalSha256: result.coverageReport.srtOriginalSha256,
      warningsCount: result.coverageReport.warnings.length,
      qualityGatePassed: gatePassed,
      qualityGateStatus: result.qualityGate.status,
      qualityGateReasons: result.qualityGate.reasons,
      diagnosticZipFileName: diagFileName,
      sceneDetectionMode: result.coverageReport.sceneDetectionMode,
      extractionMode: result.coverageReport.extractionMode,
      files: result.manifest.files,
      splitVolumes: gatePassed ? result.manifest.splitVolumes : [],
    };
    project.outputs = {
      ...project.outputs,
      ...(hasExplicitSrt
        ? { srtUrl: `/api/cinestudio/projects/${encodeURIComponent(projectId)}/files/subtitles.srt` }
        : {}),
      ...(gatePassed
        ? { referencePackUrl: `/api/cinestudio/projects/${encodeURIComponent(projectId)}/reference-pack` }
        : {}),
    };
    project.updatedAt = Date.now();
    await persistProjectToDisk(project);
    broadcastProjectUpdate(project);

    // Fail-closed: NEVER mark incomplete/failed packs as completed / 100% READY!
    state.status = gatePassed ? 'completed' : result.qualityGate.status === 'incomplete' ? 'incomplete' : 'failed';
    state.phase = 'done';
    state.progressPct = gatePassed ? 100 : Math.min(95, Math.round(result.coverageReport.coveragePct));
    state.message = gatePassed
      ? `Paquete visual V3 verificado (${result.manifest.counts.frames} frames · ${result.manifest.counts.sheets} mosaicos · cobertura ${result.coverageReport.coveragePct}%).`
      : `Paquete bloqueado por Quality Gate (${result.qualityGate.status}): ${result.qualityGate.reasons[0] || 'cobertura insuficiente'}`;
    state.error = gatePassed ? undefined : result.qualityGate.reasons.join(' ');
    state.qualityGatePassed = gatePassed;
    state.qualityGateStatus = result.qualityGate.status;
    state.qualityGateReasons = result.qualityGate.reasons;
    state.diagnosticZipUrl = diagUrl;
    state.processedUpToMs = result.coverageReport.processedUpToMs;
    state.totalDurationMs = result.coverageReport.movieDurationMs;
    state.validFramesCount = result.manifest.counts.frames;
    state.provisionalCoveragePct = result.coverageReport.coveragePct;
    state.phaseTimingsMs = result.coverageReport.phaseTimingsMs as unknown as Record<string, number>;
    state.controller = undefined;
    state.updatedAt = Date.now();

    persistedRec = {
      ...persistedRec,
      status: gatePassed ? 'completed' : result.qualityGate.status === 'incomplete' ? 'incomplete' : 'failed',
      phase: 'done',
      progressPct: state.progressPct,
      message: state.message,
      error: state.error,
      completedAt: Date.now(),
      elapsedMs: result.coverageReport.phaseTimingsMs.totalMs,
      processedUpToMs: result.coverageReport.processedUpToMs,
      totalDurationMs: result.coverageReport.movieDurationMs,
      validFramesCount: result.manifest.counts.frames,
      provisionalCoveragePct: result.coverageReport.coveragePct,
      failedBlocksCount: result.coverageReport.failedChunksCount,
      phaseTimingsMs: result.coverageReport.phaseTimingsMs,
      qualityGatePassed: gatePassed,
      qualityGateStatus: result.qualityGate.status,
      qualityGateReasons: result.qualityGate.reasons,
      diagnosticZipFileName: diagFileName,
      hasResumableCheckpoint: hasProjectRefPackCheckpoint(projectId),
    };
    await savePersistedRefPackJob(persistedRec).catch(() => {});

    return result;
  } catch (err) {
    const isCancelled = controller.signal.aborted;
    state.status = isCancelled ? 'cancelled' : 'failed';
    state.phase = 'done';
    state.error = isCancelled ? undefined : (err as Error)?.message || 'Error generando el paquete visual V3';
    state.message = isCancelled
      ? 'Generación de paquete visual cancelada.'
      : state.error || 'Error generando el paquete visual V3';
    state.controller = undefined;
    state.updatedAt = Date.now();

    persistedRec = {
      ...persistedRec,
      status: state.status,
      phase: 'done',
      message: state.message,
      error: state.error,
      completedAt: Date.now(),
      hasResumableCheckpoint: hasProjectRefPackCheckpoint(projectId),
    };
    await savePersistedRefPackJob(persistedRec).catch(() => {});
    throw err;
  } finally {
    if (leaseTimer) clearInterval(leaseTimer);
    releaseSemaphore?.();
    if (tempWorkDir) {
      await fs.promises.rm(tempWorkDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

export async function buildProjectRepairPrompt(projectId: string): Promise<{
  prompt: string;
  report: CineStudioErrorReport;
} | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  const dir = getCineStudioProjectDir(projectId);
  const report =
    project.errorReport ||
    (await buildProjectV3QaReport({
      project,
      projectDir: dir,
      sourceDurationSec: project.analysis?.sourceDurationSec || 5400,
      rawScriptJson: project.originalScriptJson,
    }));
  const previousJson =
    project.originalScriptJson ||
    (project.optimizedScriptV3 ? JSON.stringify(project.optimizedScriptV3, null, 2) : '') ||
    (project.optimizedScriptV2 ? JSON.stringify(project.optimizedScriptV2, null, 2) : '{}');

  const langNorm: 'ES' | 'LAT' | 'VOSE' | 'EN' =
    project.preferLang === 'EN'
      ? 'EN'
      : project.preferLang === 'LAT'
        ? 'LAT'
        : project.preferLang === 'VOSE'
          ? 'VOSE'
          : 'ES';

  const prompt = buildCineStudioV3RepairPrompt({
    movieTitle: project.title,
    previousJson,
    qaReportJson: JSON.stringify(report, null, 2),
    lang: langNorm,
  });

  return { prompt, report };
}

export function previewProjectSrtOffset(opts: {
  srtText: string;
  offsetMs: number;
  driftRatio?: number;
  videoDurationMs?: number;
}) {
  return previewSrtAlignmentCheckpoints(
    opts.srtText,
    opts.offsetMs,
    opts.driftRatio ?? 1.0,
    opts.videoDurationMs
  );
}

export async function buildCineStudioReferencePack(
  projectId: string,
  intervalSec = 5
): Promise<{ buffer: Buffer; fileName: string; framesExtracted: number } | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  const dir = getCineStudioProjectDir(projectId);
  const resolved = await resolveWorkingSourceCandidate({ project });
  if (!resolved.candidate) {
    throw new Error('No se pudo resolver el vídeo de origen para generar el paquete de referencia.');
  }
  const srtPath = path.join(dir, 'subtitles.srt');
  const srtContent = fs.existsSync(srtPath)
    ? await fs.promises.readFile(srtPath, 'utf8').catch(() => null)
    : null;
  return generateReferencePackZip({
    project,
    sourceUrl: resolved.candidate.streamUrl,
    headersArgs: resolved.candidate.headersArgs,
    isLocal: resolved.sourceKind === 'synthetic',
    srtContent,
    intervalSec,
    workDir: dir,
  });
}

const SAFE_SELECTIVE_PREVIEW_FILE_RE = /^sel_[a-zA-Z0-9_-]{1,64}\.jpg$/;

export function resolveSafeSelectivePreviewPath(projectId: string, fileName: string): string | null {
  if (!isValidCineStudioProjectId(projectId)) return null;
  const clean = String(fileName || '').trim();
  if (!SAFE_SELECTIVE_PREVIEW_FILE_RE.test(clean)) return null;
  const dir = path.resolve(getCineStudioProjectDir(projectId), 'selective_previews');
  const resolved = path.resolve(dir, clean);
  if (!resolved.startsWith(dir + path.sep)) return null;
  return fs.existsSync(resolved) ? resolved : null;
}

export async function listCineStudioProjectSources(
  projectId: string,
  opts?: { preferLang?: string; forceRefresh?: boolean }
): Promise<{
  project: CineStudioProject;
  availableSources: CineStudioSourceOption[];
  activeSource?: {
    label: string;
    providerName?: string;
    lang: string;
    streamUrl: string;
  };
  unreleased?: boolean;
  releaseDate?: string;
  failureCode?: CineStudioSourceFailureCode;
  failureReason?: string;
  triedLanguages: string[];
} | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;

  const effectiveLang = normalizePreferLangCode(opts?.preferLang || project.preferLang);
  const resolved = await resolveWorkingSourceCandidate({
    project: {
      ...project,
      preferLang: effectiveLang,
      directUrl: opts?.forceRefresh ? undefined : project.directUrl,
    },
    ignoreInternalLocalPath: true,
    forceAllMirrors: true,
  });

  if (resolved.availableSources.length > 0) {
    project.availableSources = resolved.availableSources;
    project.updatedAt = Date.now();
    await persistProjectToDisk(project);
    broadcastProjectUpdate(project);
  }

  const activeSource = resolved.candidate
    ? {
        label:
          resolved.candidate.label ||
          `${resolved.candidate.providerName || 'Servidor Cinema'} (${resolved.candidate.resolvedLang})`,
        providerName: resolved.candidate.providerName || resolved.candidate.providerId,
        lang: resolved.candidate.resolvedLang,
        streamUrl: resolved.candidate.streamUrl,
      }
    : undefined;

  return {
    project,
    availableSources: resolved.availableSources,
    activeSource,
    unreleased: resolved.unreleased,
    releaseDate: resolved.releaseDate,
    failureCode: resolved.failureCode,
    failureReason: resolved.failureReason,
    triedLanguages: resolved.triedLanguages,
  };
}

/**
 * Switches server and/or language on an existing CineStudio project WITHOUT
 * modifying or discarding the imported JSON script or any generated TTS narrations.
 */
export async function switchCineStudioProjectSource(
  projectId: string,
  opts: {
    preferLang?: string;
    directUrl?: string;
    sourceLabel?: string;
    sourceProvider?: string;
    singleLanguageOnly?: boolean;
  }
): Promise<{
  project: CineStudioProject;
  activeSource: {
    label: string;
    providerName?: string;
    lang: string;
    streamUrl: string;
    durationSec?: number;
  };
  availableSources: CineStudioSourceOption[];
} | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  if (project.status === 'rendering') {
    throw new Error('No se puede cambiar la fuente de vídeo mientras se está renderizando.');
  }

  const nextLang = normalizePreferLangCode(opts.preferLang || project.preferLang);
  const requestedDirectUrl = typeof opts.directUrl === 'string' ? opts.directUrl.trim() : '';
  const hasExplicitDirect = requestedDirectUrl.length > 0;

  // Allow the app's own /api/ stream URLs (relative, local loopback, or configured public origin);
  // validate external URLs against SSRF before probing.
  if (hasExplicitDirect && !isTrustedAppApiStreamUrl(requestedDirectUrl)) {
    if (!/^https?:\/\//i.test(requestedDirectUrl)) {
      throw new Error('La URL del servidor seleccionado no es válida.');
    }
    const check = await validateSafeOutboundUrl(requestedDirectUrl).catch(() => ({
      safe: false as const,
      reason: 'validation_failed',
    }));
    if (!check.safe) {
      throw new Error(
        'status' in check && check.status === 502
          ? 'No se pudo resolver el dominio del servidor seleccionado.'
          : 'La URL del servidor seleccionado no está permitida por seguridad.'
      );
    }
  }

  resolvedSourceCache.delete(project.id);

  const probeProject = {
    ...project,
    preferLang: nextLang,
    // When switching language without an explicit server URL, ignore old pinned server URL so Cinema resolves the new language cleanly.
    directUrl: hasExplicitDirect ? requestedDirectUrl : undefined,
  };

  const resolved = await resolveWorkingSourceCandidate({
    project: probeProject,
    ignoreInternalLocalPath: true,
    forceAllMirrors: !hasExplicitDirect,
    singleLanguageOnly: Boolean(opts.singleLanguageOnly && !hasExplicitDirect),
  });

  if (!resolved.candidate) {
    throw new Error(
      resolved.failureReason ||
        formatCineStudioSourceFailureReason({
          failureCode: resolved.failureCode || 'no_sources_found',
          title: project.title,
          year: project.year,
          preferLang: nextLang,
          unreleased: resolved.unreleased,
          releaseDate: resolved.releaseDate,
          triedLanguages: resolved.triedLanguages,
          triedServersCount: resolved.triedServersCount,
        })
    );
  }

  const chosenCand = resolved.candidate;
  const chosenLabel =
    opts.sourceLabel?.trim() ||
    chosenCand.label ||
    `${chosenCand.providerName || 'Servidor Cinema'} (${chosenCand.resolvedLang})`;
  const chosenProvider =
    opts.sourceProvider?.trim() || chosenCand.providerName || chosenCand.providerId;

  // Update ONLY source-resolution fields; strictly preserve originalScriptJson, optimizedScriptV2/V3,
  // scenes, and EVERY scene's narrationAudioFile / narrationAudioUrl / narrationDurationSec / wordTimestamps.
  internalSourcePaths.delete(project.id);
  project.preferLang = nextLang;
  project.directUrl = chosenCand.streamUrl;
  project.activeSourceLabel = chosenLabel;
  project.activeSourceProvider = chosenProvider;
  project.activeSourceLang = chosenCand.resolvedLang;
  project.availableSources =
    resolved.availableSources.length > 0 ? resolved.availableSources : project.availableSources;
  project.sourceFailureCode = undefined;
  project.sourceDiagnostic = undefined;

  const verifiedDurSec =
    resolved.hlsTimeline?.totalDurationSec && resolved.hlsTimeline.totalDurationSec > 20
      ? Math.round(resolved.hlsTimeline.totalDurationSec)
      : resolved.probedDurationSec && resolved.probedDurationSec > 20
        ? Math.round(resolved.probedDurationSec)
        : undefined;

  if (project.analysis) {
    project.analysis = {
      ...project.analysis,
      streamResolved: true,
      sourceKind: resolved.sourceKind,
      ...(verifiedDurSec ? { sourceDurationSec: verifiedDurSec } : {}),
    };
  }
  if (project.status === 'failed') {
    project.status = 'ready';
    project.error = undefined;
  }
  project.statusMessage = `Fuente cambiada a ${chosenLabel} (JSON y locuciones conservados).`;
  project.updatedAt = Date.now();

  setResolvedSourceCache(project.id, {
    expiresAt: Date.now() + RESOLVED_SOURCE_CACHE_TTL_MS,
    value: resolved,
  });

  await persistProjectToDisk(project);
  broadcastProjectUpdate(project);

  return {
    project,
    activeSource: {
      label: chosenLabel,
      providerName: chosenProvider,
      lang: chosenCand.resolvedLang,
      streamUrl: chosenCand.streamUrl,
      durationSec: verifiedDurSec,
    },
    availableSources: project.availableSources || [],
  };
}

export async function probeLightweightMovieMetaFromCatalogInput(input: {
  strictLanguage?: boolean;
  title: string;
  origTitle?: string;
  year?: string;
  tmdbId?: string | number;
  catalogId?: string;
  imdbId?: string;
  releaseDate?: string;
  providerId?: string;
  xtreamProviderId?: string;
  platform?: string;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
  preferLang?: 'ES' | 'LAT' | 'VOSE' | 'EN';
  movidyUrl?: string;
  gnulaUrl?: string;
  vestUrl?: string;
  directUrl?: string;
  fallbackDurationMs?: number;
}): Promise<LightweightMovieMetadata> {
  const parsedTmdbId = extractSafeTmdbId(input.tmdbId, input.catalogId);
  const probeInput = {
    strictLanguage: input.strictLanguage,
    title: String(input.title || 'Película').trim() || 'Película',
    origTitle: input.origTitle,
    year: input.year,
    tmdbId: parsedTmdbId,
    catalogId: input.catalogId,
    mediaType: input.mediaType === 'tv' ? ('tv' as const) : ('movie' as const),
    season: input.season,
    episode: input.episode,
    preferLang: normalizePreferLangCode(input.preferLang),
    movidyUrl: input.movidyUrl,
    gnulaUrl: input.gnulaUrl,
    vestUrl: input.vestUrl,
    directUrl: input.directUrl,
  };
  // Use a stable identity so repeated catalog probes reuse the resolver's short-lived cache.
  const probeProject = {
    id: `probe_${crypto.createHash('sha256').update(JSON.stringify(probeInput)).digest('hex')}`,
    ...probeInput,
  };

  let sourcePathOrUrl = '';
  let headersArgs: string[] | undefined;
  let fallbackDurationMs =
    typeof input.fallbackDurationMs === 'number' && input.fallbackDurationMs > 0
      ? input.fallbackDurationMs
      : undefined;
  let probedDurationAlreadyVerified = false;
  let activeSource: LightweightMovieMetadata['activeSource'];
  let availableSources: CineStudioSourceOption[] = [];
  let failureCode: CineStudioSourceFailureCode | undefined;
  let failureReason: string | undefined;
  let unreleased: boolean | undefined;
  let releaseDate: string | undefined;
  let triedLanguages: string[] | undefined;
  let triedServersCount: number | undefined;

  try {
    const resolved = await resolveWorkingSourceCandidate({
      project: probeProject,
      singleLanguageOnly: input.strictLanguage,
      requireReportedLanguage: input.strictLanguage,
      includeAllSources: true,
    });
    availableSources = resolved.availableSources;
    failureCode = resolved.failureCode;
    failureReason = resolved.failureReason;
    unreleased = resolved.unreleased;
    releaseDate = resolved.releaseDate;
    triedLanguages = resolved.triedLanguages;
    triedServersCount = resolved.triedServersCount;

    if (resolved.candidate?.streamUrl) {
      sourcePathOrUrl = resolved.candidate.streamUrl;
      headersArgs = resolved.candidate.headersArgs;
      activeSource = {
        label:
          resolved.candidate.label ||
          [resolved.candidate.providerName || 'Servidor Cinema', resolved.candidate.resolvedLang, resolved.candidate.quality]
            .filter(Boolean)
            .join(' · '),
        providerName: resolved.candidate.providerName || resolved.candidate.providerId,
        lang: resolved.candidate.resolvedLang,
        quality: resolved.candidate.quality,
        streamUrl: resolved.candidate.streamUrl,
        ...(resolved.candidate.sourceUrl ? { sourceUrl: resolved.candidate.sourceUrl } : {}),
        ...(resolved.candidate.pageUrl ? { pageUrl: resolved.candidate.pageUrl } : {}),
      };
    }
    const verifiedSec =
      resolved.hlsTimeline?.totalDurationSec && resolved.hlsTimeline.totalDurationSec > 1
        ? resolved.hlsTimeline.totalDurationSec
        : resolved.probedDurationSec && resolved.probedDurationSec > 1
          ? resolved.probedDurationSec
          : null;
    if (verifiedSec) {
      fallbackDurationMs = Math.round(verifiedSec * 1000);
      probedDurationAlreadyVerified = true;
    }
  } catch (err) {
    failureCode = 'upstream_error';
    failureReason = err instanceof Error ? err.message : 'Error consultando fuentes de Cinema.';
  }

  return probeLightweightMovieMetadata({
    title: probeProject.title,
    year: probeProject.year,
    mediaType: probeProject.mediaType,
    season: probeProject.season,
    episode: probeProject.episode,
    sourcePathOrUrl: sourcePathOrUrl || undefined,
    headersArgs,
    fallbackDurationMs,
    probedDurationAlreadyVerified,
    activeSource,
    availableSources,
    failureCode,
    failureReason,
    unreleased,
    releaseDate,
    triedLanguages,
    triedServersCount,
    timeoutMs: 10_000,
  });
}

export async function generateProjectSelectivePreviews(
  projectId: string,
  sceneIds?: string[],
  internalLocalFilePath?: string
): Promise<{
  project: CineStudioProject;
  results: SelectivePreviewSegmentResult[];
  elapsedMs: number;
  succeededCount: number;
  failedCount: number;
} | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;

  const projectDir = getCineStudioProjectDir(projectId);
  const previewDir = path.join(projectDir, 'selective_previews');
  const resolved = await resolveWorkingSourceCandidate({
    project,
    internalLocalFilePath,
  });
  if (!resolved.candidate?.streamUrl) {
    throw new Error(
      'No se pudo conectar con la fuente de vídeo para previsualizar segmentos. Puedes renderizar o volver a intentarlo.'
    );
  }

  const warmCached = lookupCachedLocalMediaAsset(resolved.candidate.streamUrl);
  const sourcePathOrUrl = warmCached?.localFilePath || resolved.candidate.streamUrl;
  const isLocal = Boolean(warmCached?.localFilePath) || resolved.sourceKind === 'synthetic';
  const headersArgs = warmCached?.localFilePath ? [] : resolved.candidate.headersArgs;

  const requestedSet =
    Array.isArray(sceneIds) && sceneIds.length > 0
      ? new Set(sceneIds.map((id) => String(id || '').trim()).filter(Boolean))
      : null;

  const targetScenes = requestedSet
    ? project.scenes.filter((sc) => requestedSet.has(sc.id))
    : project.scenes.length <= 18
      ? project.scenes
      : project.scenes
          .filter(
            (sc) =>
              sc.verification?.status !== 'frame_verified' &&
              sc.verification?.status !== 'selective_verified'
          )
          .slice(0, 12);

  let extracted: Awaited<ReturnType<typeof extractSelectiveSegmentPreviews>>;
  try {
    extracted = await extractSelectiveSegmentPreviews({
      sourcePathOrUrl,
      headersArgs,
      isLocal,
      outputDir: previewDir,
      maxConcurrency: 2,
      ffmpegThreads: Math.max(1, Math.min(2, Number(process.env.CINE_FFMPEG_THREADS) || 2)),
      segments: targetScenes.map((sc) => ({
        sceneId: sc.id,
        startSec: sc.sourceStartSec,
        durationSec: Math.max(0.5, sc.sourceDurationSec - sc.trimInSec - sc.trimOutSec),
      })),
    });
  } finally {
    warmCached?.releaseLock();
  }

  const resultMap = new Map<string, SelectivePreviewSegmentResult>();
  for (const r of extracted.results) {
    resultMap.set(r.sceneId, r);
  }

  for (const sc of project.scenes) {
    const r = resultMap.get(sc.id);
    if (!r || !r.ok || !r.fileName) continue;
    const previewUrl = `/api/cinestudio/projects/${encodeURIComponent(project.id)}/selective-previews/${encodeURIComponent(r.fileName)}`;
    sc.selectivePreviewFile = r.fileName;
    sc.selectivePreviewUrl = previewUrl;
    sc.thumbnailDataUrl = previewUrl;
  }

  project.updatedAt = Date.now();
  await persistProjectToDisk(project);
  broadcastProjectUpdate(project);

  return {
    project,
    results: extracted.results,
    elapsedMs: extracted.elapsedMs,
    succeededCount: extracted.succeededCount,
    failedCount: extracted.failedCount,
  };
}

export async function updateProjectSceneSelectiveVerification(
  projectId: string,
  sceneId: string,
  payload: {
    verified: boolean;
    note?: string;
    sourceStartSec?: number;
    sourceDurationSec?: number;
    focalPanRatio?: number;
  }
): Promise<{ project: CineStudioProject; scene: CineStudioSceneClip } | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  const scene = project.scenes.find((s) => s.id === sceneId);
  if (!scene) return null;

  const maxSourceSec = project.analysis?.sourceDurationSec || 18_000;
  if (typeof payload.sourceStartSec === 'number' && Number.isFinite(payload.sourceStartSec)) {
    scene.sourceStartSec = Math.max(0, Math.min(maxSourceSec - 0.5, Number(payload.sourceStartSec.toFixed(2))));
    if (scene.visuals && scene.visuals.length > 0) {
      const firstDur = Math.max(0.5, scene.visuals[0].endSec - scene.visuals[0].startSec);
      scene.visuals[0].startSec = scene.sourceStartSec;
      scene.visuals[0].endSec = Number((scene.sourceStartSec + firstDur).toFixed(2));
    }
  }
  if (typeof payload.sourceDurationSec === 'number' && Number.isFinite(payload.sourceDurationSec)) {
    scene.sourceDurationSec = Math.max(1.0, Math.min(30, Number(payload.sourceDurationSec.toFixed(2))));
    if (scene.visuals && scene.visuals.length === 1) {
      scene.visuals[0].endSec = Number((scene.visuals[0].startSec + scene.sourceDurationSec).toFixed(2));
    }
  }
  if (typeof payload.focalPanRatio === 'number' && Number.isFinite(payload.focalPanRatio)) {
    const clampedFocus = Math.max(0.05, Math.min(0.95, Number(payload.focalPanRatio.toFixed(2))));
    scene.focalPanRatio = clampedFocus;
    scene.focus = {
      type: scene.focus?.type || 'person',
      position: clampedFocus < 0.35 ? 'left' : clampedFocus > 0.65 ? 'right' : 'center',
      x: clampedFocus,
      y: scene.focus?.y ?? 0.45,
    };
    if (scene.visuals && scene.visuals.length > 0) {
      scene.visuals[0].focus = { ...scene.focus };
    }
  }

  const trimmedNote = typeof payload.note === 'string' ? payload.note.trim().slice(0, 240) : undefined;
  if (payload.verified) {
    const refId = scene.selectivePreviewFile || `selective:${scene.id}`;
    scene.verification = {
      status: 'selective_verified',
      referenceIds: [refId],
      ...(trimmedNote ? { note: trimmedNote } : { note: 'Verificado manualmente mediante previsualización selectiva.' }),
    };
    scene.selectiveVerifiedAt = Date.now();
  } else {
    scene.verification = {
      status: 'unverified',
      referenceIds: [],
      ...(trimmedNote ? { note: trimmedNote } : {}),
    };
    scene.selectiveVerifiedAt = undefined;
  }

  if (scene.visuals && scene.visuals.length > 0) {
    scene.visuals[0].verification = { ...scene.verification };
  }

  project.updatedAt = Date.now();
  await persistProjectToDisk(project);
  broadcastProjectUpdate(project);
  return { project, scene };
}

export async function autoCalibrateProjectSrt(opts: {
  projectId?: string;
  srtText?: string;
  srtBase64?: string;
  sourceUrl?: string;
  directUrl?: string;
  preferLang?: string;
  title?: string;
  year?: string;
  tmdbId?: number;
  audioStreamIndex?: number;
  videoDurationSec?: number;
}): Promise<{
  ok: boolean;
  srtOffsetMs: number;
  srtDriftRatio: number;
  syncConfidence: number;
  earlyOffsetMs: number;
  lateOffsetMs: number;
  earlyScore: number;
  lateScore: number;
  warning?: string;
  project?: CineStudioProject;
}> {
  const rawInput: Buffer | string =
    typeof opts.srtBase64 === 'string' && opts.srtBase64.trim()
      ? Buffer.from(opts.srtBase64.trim(), 'base64')
      : String(opts.srtText || '');
  const decodedSrt = decodeSrtBufferSafe(rawInput);
  const cues = parseSrtCuesRobust(decodedSrt);
  if (cues.length < 10) {
    throw new Error('El archivo .SRT no contiene suficientes diálogos válidos (>=10) para calibrar.');
  }

  let project: CineStudioProject | null = null;
  let videoUrl = '';
  let headers: Record<string, string> | undefined;
  let videoDurationSec = Number(opts.videoDurationSec || 0);
  let audioStreamIndex = opts.audioStreamIndex;

  if (opts.projectId && isValidCineStudioProjectId(opts.projectId)) {
    project = await getCineStudioProject(opts.projectId);
  }

  let releaseWarmCachedPin: (() => void) | null = null;
  try {
    if (project) {
      const resolved = await resolveWorkingSourceCandidate({ project });
      if (!resolved.candidate?.streamUrl) {
        throw new Error('No se encontró una fuente de vídeo activa para calibrar los subtítulos.');
      }
      const warmCached = lookupCachedLocalMediaAsset(resolved.candidate.streamUrl);
      if (warmCached) releaseWarmCachedPin = warmCached.releaseLock;
      videoUrl = warmCached?.localFilePath || resolved.candidate.streamUrl;
      if (!warmCached?.localFilePath && resolved.candidate.headersArgs?.length) {
        const parsed: Record<string, string> = {};
        for (let h = 0; h < resolved.candidate.headersArgs.length - 1; h += 2) {
          const flag = resolved.candidate.headersArgs[h];
          const val = resolved.candidate.headersArgs[h + 1];
          if (!val) continue;
          if (flag === '-user_agent') parsed['User-Agent'] = val;
          else if (flag === '-referer') parsed['Referer'] = val;
          else if (flag === '-headers') {
            for (const line of val.split(/\r?\n/)) {
              const idx = line.indexOf(':');
              if (idx > 0) {
                const k = line.slice(0, idx).trim();
                const v = line.slice(idx + 1).trim();
                if (k && v) parsed[k] = v;
              }
            }
          }
        }
        if (Object.keys(parsed).length > 0) headers = parsed;
      }
      if (!videoDurationSec) {
        videoDurationSec =
          project.analysis?.sourceDurationSec ||
          resolved.probedDurationSec ||
          resolved.hlsTimeline?.totalDurationSec ||
          0;
      }
      audioStreamIndex = audioStreamIndex ?? project.selectedAudioStreamIndex;
    } else {
      const candidateRaw = (opts.directUrl || opts.sourceUrl || '').trim();
      if (!candidateRaw) {
        throw new Error('Se requiere un projectId o sourceUrl/directUrl para calibrar contra el audio.');
      }
      if (isLocalFilesystemPath(candidateRaw)) {
        videoUrl = candidateRaw;
      } else {
        const ssrf = await validateSafeOutboundUrl(candidateRaw).catch(() => ({ safe: false as const }));
        if (!ssrf.safe && !isTrustedAppApiStreamUrl(candidateRaw)) {
          throw new Error('URL de vídeo bloqueada por seguridad.');
        }
        videoUrl = candidateRaw;
      }
      if (!videoDurationSec) {
        const probed = await inspectMediaSourceWithFfprobe(
          videoUrl,
          [],
          isLocalFilesystemPath(videoUrl)
        ).catch(() => null);
        videoDurationSec = probed?.durationSec || 0;
      }
    }

    if (!videoDurationSec || videoDurationSec < 180) {
      throw new Error('No se pudo determinar una duración suficiente de vídeo (>= 3 min) para calibrar en 2 puntos.');
    }

    const cal = await calibrateSrtAgainstVideoAudio({
      videoUrl,
      cues,
      videoDurationSec,
      audioStreamIndex,
      headers,
    });

    if (project) {
      project.srtOffsetMs = cal.srtOffsetMs;
      project.srtDriftRatio = cal.srtDriftRatio;
      project.syncConfidence = cal.syncConfidence;
      project.updatedAt = Date.now();
      const dir = getCineStudioProjectDir(project.id);
      await fs.promises.mkdir(dir, { recursive: true });
      await fs.promises.writeFile(path.join(dir, 'subtitles.srt'), decodedSrt, 'utf8').catch(() => {});
      await persistProjectToDisk(project);
      broadcastProjectUpdate(project);
    }

    return {
      ok: true,
      ...cal,
      ...(project ? { project } : {}),
    };
  } finally {
    releaseWarmCachedPin?.();
  }
}

export async function generateTwoPointSyncCheckClips(
  projectId: string,
  srtTextOverride?: string
): Promise<{
  earlyUrl: string;
  lateUrl: string;
  earlySec: number;
  lateSec: number;
  earlyLine: string;
  lateLine: string;
} | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;

  const dir = getCineStudioProjectDir(projectId);
  const srtPath = path.join(dir, 'subtitles.srt');
  const rawSrt =
    typeof srtTextOverride === 'string' && srtTextOverride.trim()
      ? decodeSrtBufferSafe(srtTextOverride)
      : fs.existsSync(srtPath)
        ? decodeSrtBufferSafe(await fs.promises.readFile(srtPath))
        : '';
  const cues = rawSrt ? parseSrtCuesRobust(rawSrt) : [];

  const resolved = await resolveWorkingSourceCandidate({ project });
  if (!resolved.candidate?.streamUrl) {
    throw new Error('No se pudo resolver la fuente de vídeo para comprobar la sincronización.');
  }
  const warmCached = lookupCachedLocalMediaAsset(resolved.candidate.streamUrl);
  const effectiveSource = warmCached?.localFilePath || resolved.candidate.streamUrl;
  const effectiveHeaders = warmCached?.localFilePath ? [] : resolved.candidate.headersArgs;

  const totalDur =
    project.analysis?.sourceDurationSec ||
    resolved.probedDurationSec ||
    resolved.hlsTimeline?.totalDurationSec ||
    5400;
  const timing = {
    srtOffsetMs: project.srtOffsetMs ?? 0,
    srtDriftRatio: project.srtDriftRatio ?? 1.0,
    streamStartTimeSec: project.analysis?.streamStartTimeSec ?? 0,
  };

  const pickCueNear = (targetSrtSec: number): { startSec: number; text: string } => {
    if (cues.length > 0) {
      let best = cues[0];
      let bestDist = Infinity;
      for (const c of cues) {
        const d = Math.abs(c.startSec - targetSrtSec);
        if (d < bestDist && c.text.length >= 6) {
          bestDist = d;
          best = c;
        }
      }
      const videoSec = srtTimeToVideoSec(best.startSec, timing);
      return {
        startSec: Math.max(0, Math.min(Math.max(0, totalDur - 5), videoSec - 0.5)),
        text: best.text,
      };
    }
    return {
      startSec: Math.max(0, Math.min(Math.max(0, totalDur - 5), targetSrtSec)),
      text: `Checkpoint ${Math.round(targetSrtSec)}s`,
    };
  };

  const earlyPick = pickCueNear(totalDur * 0.15);
  const latePick = pickCueNear(totalDur * 0.75);

  const workDir = path.join(dir, `prev_sync_${Date.now()}`);
  await fs.promises.mkdir(workDir, { recursive: true });
  const earlyOut = path.join(dir, 'sync_check_early.mp4');
  const lateOut = path.join(dir, 'sync_check_late.mp4');
  const checkProject: CineStudioProject = {
    ...project,
    resolution: '576p',
    narrationEnabled: false,
    viralAudioMode: 'original_only',
  };

  const makeCheckScene = (id: string, startSec: number, text: string): CineStudioSceneClip => ({
    id,
    partIndex: 0,
    actTitle: text,
    sourceStartSec: startSec,
    sourceDurationSec: 4.2,
    trimInSec: 0,
    trimOutSec: 0,
    speed: 1,
    transition: 'cut',
    narrationText: '',
    subtitleText: text,
    wordTimestamps: estimateWordTimestampsProportional(text, 4.0),
    keepOriginalDialogue: true,
    originalVolume: 1.0,
    focalPanRatio: 0.5,
    audioPeakScore: 0.8,
  });

  try {
    const [rEarly, rLate] = await Promise.all([
      renderCineStudioSceneClip({
        sourceUrl: effectiveSource,
        headersArgs: effectiveHeaders,
        hlsTimeline: warmCached ? null : resolved.hlsTimeline,
        scene: makeCheckScene('sync_early', earlyPick.startSec, earlyPick.text),
        project: checkProject,
        workDir,
        outputPath: earlyOut,
      }),
      renderCineStudioSceneClip({
        sourceUrl: effectiveSource,
        headersArgs: effectiveHeaders,
        hlsTimeline: warmCached ? null : resolved.hlsTimeline,
        scene: makeCheckScene('sync_late', latePick.startSec, latePick.text),
        project: checkProject,
        workDir,
        outputPath: lateOut,
      }),
    ]);
    if (!rEarly.ok || !rLate.ok) {
      throw new Error('No se pudieron generar los clips de comprobación de sincronía.');
    }
    const base = `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files`;
    const ts = Date.now();
    return {
      earlyUrl: `${base}/sync_check_early.mp4?t=${ts}`,
      lateUrl: `${base}/sync_check_late.mp4?t=${ts}`,
      earlySec: Number(earlyPick.startSec.toFixed(2)),
      lateSec: Number(latePick.startSec.toFixed(2)),
      earlyLine: earlyPick.text,
      lateLine: latePick.text,
    };
  } finally {
    warmCached?.releaseLock();
    await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Fast A/B Hook B renderer (<10s when `part-N_tail.mp4` exists): synthesizes ONLY the alternate
 * opening hook narration + scene 1, reuses cached tail scenes 2..N, and normalizes audio at -14 LUFS.
 */
export async function renderProjectPartHookB(
  projectId: string,
  partNumber: number,
  override?: {
    hookTitle?: string;
    text?: string;
    emotion?: string;
  }
): Promise<{
  project: CineStudioProject;
  part: CineStudioRenderedPartOutput;
  usedCachedTail: boolean;
} | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  if (project.status === 'rendering') {
    throw new Error('Espera a que finalice el render actual antes de generar el Hook B.');
  }

  const pNum = Math.round(partNumber);
  if (pNum < 1 || pNum > project.partCount) {
    throw new Error(`Número de parte inválido (${partNumber}).`);
  }
  const partIdx = pNum - 1;
  const partScenes = project.scenes.filter((sc) => sc.partIndex === partIdx);
  if (partScenes.length === 0) {
    throw new Error(`La Parte ${pNum} no tiene escenas asignadas.`);
  }

  const dir = getCineStudioProjectDir(project.id);
  const workDir = await resolveCineStudioWorkDir(dir, project.id);
  await fs.promises.mkdir(workDir, { recursive: true });

  let releaseWarmCachedHookB: (() => void) | null = null;
  try {
    const resolved = await resolveWorkingSourceCandidate({ project });
    if (!resolved.candidate) {
      throw new Error('La fuente de vídeo no está disponible para renderizar el Hook B.');
    }
    const warmCached = lookupCachedLocalMediaAsset(resolved.candidate.streamUrl);
    if (warmCached) releaseWarmCachedHookB = warmCached.releaseLock;
    const activeUrl = warmCached?.localFilePath || resolved.candidate.streamUrl;
    const activeHeaders = warmCached?.localFilePath ? [] : resolved.candidate.headersArgs;
    const activeHls = warmCached?.localFilePath ? null : resolved.hlsTimeline;
    const calibratedDialogueCues = await loadCalibratedDialogueCuesForProject(project);

    const partMetaEntry = project.partMeta?.find((pm) => pm.partNumber === pNum);
    const altHook = partMetaEntry?.alternateHook;
    const hookTitleB =
      sanitizeClipText(override?.hookTitle || altHook?.hookTitle || '', 120) ||
      `POV: ${partScenes[0].actTitle || project.title}`;
    const hookTextB =
      sanitizeClipText(
        override?.text || altHook?.text || partScenes[0].narrationText || hookTitleB,
        360
      ) || hookTitleB;
    const rawEmotion = override?.emotion || altHook?.emotion || partScenes[0].emotion || 'intrigue';
    const mappedEmotion: CineStudioSceneClip['emotion'] =
      rawEmotion === 'action' || rawEmotion === 'twist' || rawEmotion === 'climax'
        ? 'urgency'
        : (rawEmotion as CineStudioSceneClip['emotion']);

    const hookSceneBase = partScenes[0];
    const tts = await synthesizeNarrationWithTimestamps({
      text: hookTextB,
      voiceId: project.voiceId,
      voiceProvider: project.voiceProvider,
      voiceRate: project.voiceRate || 1.08,
      emotion: mappedEmotion,
      preferLang: project.preferLang,
      customPronunciationDict: project.customPronunciationDict,
      outputDir: dir,
      fileStem: `tts_hookb_p${pNum}_${Date.now().toString(36)}`,
    }).catch(() => null);

    const hookVisuals =
      altHook?.visuals && altHook.visuals.length > 0 ? altHook.visuals : hookSceneBase.visuals;
    const hookBScene: CineStudioSceneClip = {
      ...hookSceneBase,
      id: `${hookSceneBase.id}_hookb`,
      keepOriginalDialogue: false,
      narrationText: hookTextB,
      subtitleText: hookTextB,
      emotion: mappedEmotion,
      emphasisWords: altHook?.emphasisWords || hookSceneBase.emphasisWords,
      visuals: hookVisuals,
      ...(tts?.ok && tts.audioPath
        ? {
            narrationAudioFile: tts.audioPath,
            narrationAudioUrl: `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files/${encodeURIComponent(path.basename(tts.audioPath))}`,
            narrationDurationSec: tts.durationSec,
            wordTimestamps: tts.wordTimestamps,
          }
        : {
            narrationAudioFile: undefined,
            wordTimestamps: estimateWordTimestampsProportional(hookTextB, Math.max(2.2, hookSceneBase.sourceDurationSec)),
          }),
    };

    const hookBMp4 = path.join(workDir, `hookb_scene1_p${pNum}.mp4`);
    const sourceSpecCache: { value: ClipVideoSpec | null } = { value: null };
    const sourceCropCache: { checked: boolean; value: string | null } = { checked: false, value: null };
    const hookRes = await renderCineStudioSceneClip({
      sourceUrl: activeUrl,
      headersArgs: activeHeaders,
      hlsTimeline: activeHls,
      scene: hookBScene,
      project,
      workDir,
      outputPath: hookBMp4,
      dialogueCues: calibratedDialogueCues,
      hookTitleOverride: hookTitleB,
      sourceSpecCache,
      sourceCropCache,
    });
    if (!hookRes.ok || !fs.existsSync(hookBMp4)) {
      throw new Error(`No se pudo renderizar la escena de Hook B (${hookRes.errorReason || 'error FFmpeg'}).`);
    }

    const tailPath = path.join(dir, `part-${pNum}_tail.mp4`);
    let usedCachedTail = false;
    const concatClips: string[] = [hookBMp4];
    let tailDurationEst = 0;

    if (partScenes.length >= 2) {
      if (fs.existsSync(tailPath) && fs.statSync(tailPath).size > 8192) {
        usedCachedTail = true;
        concatClips.push(tailPath);
        tailDurationEst = (await probeClipDurationSec(tailPath).catch(() => null)) || 40;
      } else {
        const renderedTailPaths: string[] = [];
        for (let tIdx = 1; tIdx < partScenes.length; tIdx += 1) {
          const tScene = partScenes[tIdx];
          const tOut = path.join(workDir, `tail_s_${tIdx}.mp4`);
          const tRes = await renderCineStudioSceneClip({
            sourceUrl: activeUrl,
            headersArgs: activeHeaders,
            hlsTimeline: activeHls,
            scene: tScene,
            project,
            workDir,
            outputPath: tOut,
            dialogueCues: calibratedDialogueCues,
            sourceSpecCache,
            sourceCropCache,
          });
          if (tRes.ok && fs.existsSync(tOut)) {
            renderedTailPaths.push(tOut);
            tailDurationEst += tRes.durationSec;
          }
        }
        if (renderedTailPaths.length > 0) {
          if (renderedTailPaths.length === 1) {
            await fs.promises.copyFile(renderedTailPaths[0], tailPath).catch(() => {});
          } else {
            const tailList = path.join(workDir, `tail_build_${pNum}.txt`);
            await fs.promises.writeFile(
              tailList,
              renderedTailPaths.map((cp) => `file '${cp.replace(/'/g, "'\\''")}'`).join('\n'),
              'utf8'
            );
            await runFfmpegClipRender(
              ['-y', '-f', 'concat', '-safe', '0', '-i', tailList, '-c', 'copy', '-movflags', '+faststart', tailPath],
              25_000
            ).catch(() => {});
          }
          concatClips.push(...renderedTailPaths);
        }
      }
    }

    const totalDurEst = Math.max(4, hookRes.durationSec + tailDurationEst);
    const musicPath = path.join(workDir, 'music_hookb.m4a');
    const hasMusic =
      project.musicMood && project.musicMood !== 'none'
        ? await generateAdaptiveMusicBed({
            mood: project.musicMood,
            durationSec: totalDurEst + 2,
            outputPath: musicPath,
          }).catch(() => false)
        : false;

    const hookBKey = `part-${pNum}-hookb.mp4`;
    const hookBOutPath = path.join(dir, hookBKey);
    const qProf = CINESTUDIO_V3_EXPORT_PROFILES[project.exportQualityProfile || 'balanced'];
    // Inject curated intro hook SFX at t=0 when enabled and selected
    const sfxEvents: CineStudioConcatSfxEvent[] = [];
    if (project.sfxEnabled === true) {
      const resolvedHookId = normalizeHookSoundId(project.hookSoundId, DEFAULT_HOOK_SOUND_ID);
      if (resolvedHookId !== 'none') {
        sfxEvents.push({
          kind: 'hook_sound',
          hookSoundId: resolvedHookId,
          atSec: 0,
          volume: project.sfxVolume ?? 0.42,
        });
      }
    }

    await concatNormalizedClipsWithMusicAndChapters({
      clipPaths: concatClips,
      outputPath: hookBOutPath,
      workDir,
      musicBedPath: hasMusic ? musicPath : null,
      musicVolume: project.musicVolume,
      normalizeLoudness: {
        targetLufs: project.targetLufs ?? -14,
        truePeakDb: project.truePeakDb ?? -1,
      },
      audioBitrateKbps: qProf.audioBitrateKbps,
      endingMode: project.endingMode || 'cliffhanger_cut',
      sfxEvents,
      sfxVolume: project.sfxVolume ?? 0.42,
    });

    const integrity = await verifyRenderedMp4Integrity(hookBOutPath, 1.5);
    if (!integrity.ok) {
      throw new Error(`El Hook B de la Parte ${pNum} no superó la verificación MP4.`);
    }

    const safeBase =
      project.title.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 32) || 'pelicula';
    const isEn = project.preferLang === 'EN';
    const partNumPadded = String(pNum).padStart(2, '0');
    const hookBFileName = `${safeBase}_${isEn ? 'Part' : 'Parte'}_${partNumPadded}_HookB.mp4`;
    const hookBVideoUrl = `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files/${encodeURIComponent(hookBKey)}`;

    const existingIdx = project.outputs.parts.findIndex((item) => item.partIndex === partIdx);
    const updatedPart: CineStudioRenderedPartOutput =
      existingIdx >= 0
        ? {
            ...project.outputs.parts[existingIdx],
            hookBVideoUrl,
            hookBFileName,
            hookBDurationSec: integrity.durationSec,
            hookBSizeBytes: integrity.sizeBytes,
          }
        : {
            partIndex: partIdx,
            partKey: `part-${pNum}`,
            actTitle: hookSceneBase.actTitle,
            durationSec: integrity.durationSec,
            sizeBytes: integrity.sizeBytes,
            fileName: `${safeBase}_${isEn ? 'Part' : 'Parte'}_${partNumPadded}.mp4`,
            videoUrl: `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files/part-${pNum}.mp4`,
            hookBVideoUrl,
            hookBFileName,
            hookBDurationSec: integrity.durationSec,
            hookBSizeBytes: integrity.sizeBytes,
            tiktokHook: partMetaEntry?.hookTitle,
          };

    project.outputs = {
      ...project.outputs,
      parts:
        existingIdx >= 0
          ? project.outputs.parts.map((item, idx) => (idx === existingIdx ? updatedPart : item))
          : [...project.outputs.parts, updatedPart].sort((a, b) => a.partIndex - b.partIndex),
    };
    project.statusMessage = `Hook B listo para Parte ${pNum} (${usedCachedTail ? 'corte rápido desde caché' : 'render completo'}).`;
    project.updatedAt = Date.now();
    await persistProjectToDisk(project);
    broadcastProjectUpdate(project);

    return { project, part: updatedPart, usedCachedTail };
  } finally {
    releaseWarmCachedHookB?.();
    await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Generates or regenerates a 9:16 TikTok cover PNG (`cover-part-N.png`) from a rendered part MP4.
 */
export async function exportProjectPartCoverPng(
  projectId: string,
  partNumber: number
): Promise<{
  project: CineStudioProject;
  coverPngUrl: string;
  coverPngFileName: string;
} | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  const pNum = Math.round(partNumber);
  if (pNum < 1 || pNum > project.partCount) {
    throw new Error(`Número de parte inválido (${partNumber}).`);
  }
  const dir = getCineStudioProjectDir(project.id);
  const mp4Path = path.join(dir, `part-${pNum}.mp4`);
  if (!fs.existsSync(mp4Path)) {
    throw new Error(`Primero renderiza la Parte ${pNum} para extraer su portada PNG.`);
  }

  const partIdx = pNum - 1;
  const matchedCopy = project.outputs.partSocialCopy?.find((pc) => pc.partIndex === partIdx);
  const partMetaEntry = project.partMeta?.find((pm) => pm.partNumber === pNum);
  const existingPart = project.outputs.parts.find((item) => item.partIndex === partIdx);
  const hookTitle =
    existingPart?.tiktokHook || matchedCopy?.tiktokHook || partMetaEntry?.hookTitle || project.title;

  const coverPngKey = `cover-part-${pNum}.png`;
  const coverPngPath = path.join(dir, coverPngKey);
  const ok = await extractCoverFrameWithBannerPng({
    mp4Path,
    outputPngPath: coverPngPath,
    hookTitle,
    partNumber: pNum,
    totalParts: project.partCount,
    preferLang: project.preferLang,
  });
  if (!ok || !fs.existsSync(coverPngPath)) {
    throw new Error(`No se pudo generar la portada PNG para la Parte ${pNum}.`);
  }

  const safeBase =
    project.title.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 32) || 'pelicula';
  const isEn = project.preferLang === 'EN';
  const coverPngFileName = `${safeBase}_${isEn ? 'Cover' : 'Portada'}_${String(pNum).padStart(2, '0')}.png`;
  const coverPngUrl = `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files/${encodeURIComponent(coverPngKey)}?t=${Date.now()}`;

  project.outputs = {
    ...project.outputs,
    parts: project.outputs.parts.map((item) =>
      item.partIndex === partIdx
        ? { ...item, coverPngUrl, coverPngFileName }
        : item
    ),
  };
  project.updatedAt = Date.now();
  await persistProjectToDisk(project);
  broadcastProjectUpdate(project);

  return { project, coverPngUrl, coverPngFileName };
}

/**
 * Renders one standalone Top 3 viral clip (`viral-clip-1..3.mp4`) or all configured viral clips.
 */
export async function renderProjectViralClips(
  projectId: string,
  singleClipId?: string
): Promise<{
  project: CineStudioProject;
  rendered: CineStudioRenderedViralClipOutput[];
} | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  if (project.status === 'rendering' || activeControllers.has(projectId)) {
    throw new Error('Espera a que finalice el render actual antes de renderizar clips virales.');
  }
  const allClips = project.viralClips || [];
  if (allClips.length === 0) {
    throw new Error('Este proyecto no incluye viralClips en el JSON V3.');
  }
  const targetClips = singleClipId
    ? allClips.filter((vc) => vc.id === singleClipId)
    : allClips.slice(0, 10);
  if (targetClips.length === 0) {
    throw new Error(`No se encontró el clip viral "${singleClipId}".`);
  }

  const validation = validateProjectForRender(project, { renderScope: 'viral_clips' });
  if (!validation.ok) {
    throw new CineStudioRenderBlockedError({
      message: validation.error || 'Los clips virales contienen cortes inválidos.',
      code: validation.code || 'TIMELINE_INVALID',
      blockingIssues: validation.blockingIssues,
      canOverride: validation.canOverride,
    });
  }

  const prevStatus = project.status;
  const controller = new AbortController();
  activeControllers.set(projectId, controller);

  const dir = getCineStudioProjectDir(project.id);
  const workDir = await resolveCineStudioWorkDir(dir, project.id);
  await fs.promises.mkdir(workDir, { recursive: true });

  let lockHandle: DistributedLockHandle | null = null;
  let lockHeartbeat: NodeJS.Timeout | null = null;
  let releaseWarmCachedPin: (() => void) | null = null;

  try {
    project.status = 'rendering';
    project.progressPct = 5;
    project.error = undefined;
    project.viralClipRenderProgress = buildInitialViralClipRenderProgress(project, singleClipId);
    project.statusMessage =
      targetClips.length === 1
        ? `Preparando render del clip viral "${targetClips[0].title}"…`
        : `Preparando render de ${targetClips.length} clips virales…`;
    project.updatedAt = Date.now();
    await persistProjectToDisk(project);
    broadcastProjectUpdate(project);

    lockHandle = await acquireCineRenderDistributedLock(controller.signal, () => {
      project.statusMessage = 'Esperando turno en el motor de renderizado para clips virales…';
      project.updatedAt = Date.now();
      broadcastProjectUpdate(project);
    });
    if (controller.signal.aborted) {
      throw new Error('Render de clips virales cancelado.');
    }
    if (lockHandle) {
      lockHeartbeat = setInterval(() => {
        if (lockHandle) {
          void redisExtendLock(lockHandle, CINE_RENDER_LOCK_TTL_MS).catch(() => {});
        }
      }, 30_000);
      lockHeartbeat.unref();
    }

    const resolved = await resolveWorkingSourceCandidate({ project });
    if (!resolved.candidate) {
      throw new Error('La fuente de vídeo no está disponible para renderizar clips virales.');
    }
    const warmCached = lookupCachedLocalMediaAsset(resolved.candidate.streamUrl);
    if (warmCached) releaseWarmCachedPin = warmCached.releaseLock;
    const activeUrl = warmCached?.localFilePath || resolved.candidate.streamUrl;
    const activeHeaders = warmCached?.localFilePath ? [] : resolved.candidate.headersArgs;
    const activeHls = warmCached?.localFilePath ? null : resolved.hlsTimeline;
    const calibratedDialogueCues = await loadCalibratedDialogueCuesForProject(project);
    const safeBase =
      project.title.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 32) || 'pelicula';
    const sourceSpecCache: { value: ClipVideoSpec | null } = { value: null };
    const sourceCropCache: { checked: boolean; value: string | null } = { checked: false, value: null };
    const hlsSegmentCache: HlsSegmentCache = new Map();

    const rendered: CineStudioRenderedViralClipOutput[] = [];
    const usedViralFileSlots = new Set<number>();
    for (let idx = 0; idx < targetClips.length; idx += 1) {
      if (controller.signal.aborted) {
        throw new Error('Render de clips virales cancelado.');
      }
      const vc = targetClips[idx];
      const { rank, fileSlot } = resolveUniqueViralClipSlot(vc.rank, idx, usedViralFileSlots);
      const fileKey = `viral-clip-${fileSlot}.mp4`;
      const outPath = path.join(dir, fileKey);
      const vcFileName = `${safeBase}_Viral_${String(fileSlot).padStart(2, '0')}.mp4`;

      project.viralClipRenderProgress = updateViralClipProgressEntry(
        project.viralClipRenderProgress,
        vc.id,
        {
          status: 'rendering_scenes',
          progressPct: 30,
          message: `Renderizando Clip Viral #${rank} (${vc.title.slice(0, 32)})…`,
        }
      );
      project.progressPct = 10 + Math.round((idx / Math.max(1, targetClips.length)) * 80);
      project.statusMessage = `Renderizando Clip Viral #${rank}/${targetClips.length} (${vc.title})…`;
      project.updatedAt = Date.now();
      broadcastProjectUpdate(project);

      const res = await renderViralClipStandalone({
        clip: vc,
        project,
        sourceUrl: activeUrl,
        headersArgs: activeHeaders,
        hlsTimeline: activeHls,
        dialogueCues: calibratedDialogueCues,
        workDir,
        outputPath: outPath,
        hlsSegmentCache,
        sourceSpecCache,
        sourceCropCache,
        signal: controller.signal,
      });
      if (!res.ok || !fs.existsSync(outPath)) {
        const failReason = res.errorReason || 'error FFmpeg';
        project.viralClipRenderProgress = updateViralClipProgressEntry(
          project.viralClipRenderProgress,
          vc.id,
          { status: 'failed', error: failReason, message: failReason }
        );
        throw new Error(`No se pudo renderizar el Clip Viral #${rank} (${failReason}).`);
      }
      const captionSources =
        Array.isArray(res.captionSources) && res.captionSources.length > 0
          ? res.captionSources
          : undefined;
      const skippedCutsCount =
        typeof res.skippedCutsCount === 'number' && res.skippedCutsCount > 0
          ? res.skippedCutsCount
          : undefined;
      const item: CineStudioRenderedViralClipOutput = {
        id: vc.id,
        rank,
        title: vc.title,
        ...(vc.viralAngle ? { viralAngle: vc.viralAngle } : {}),
        hookTitle: vc.hookTitle,
        durationSec: res.durationSec,
        sizeBytes: res.sizeBytes,
        fileKey,
        fileName: vcFileName,
        videoUrl: `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files/${encodeURIComponent(fileKey)}?t=${Date.now()}`,
        ...(vc.tiktok?.description ? { tiktokDescription: vc.tiktok.description } : {}),
        ...(vc.tiktok?.hashtags ? { tiktokHashtags: vc.tiktok.hashtags } : {}),
        ...(vc.tiktok?.pinnedComment ? { pinnedComment: vc.tiktok.pinnedComment } : {}),
        ...(vc.tiktok?.revealComment ? { revealComment: vc.tiktok.revealComment } : {}),
        ...(captionSources ? { captionSources } : {}),
        ...(skippedCutsCount ? { skippedCutsCount } : {}),
      };
      rendered.push(item);
      const skippedNote = skippedCutsCount ? ` · ${skippedCutsCount} corte(s) omitido(s)` : '';
      project.viralClipRenderProgress = updateViralClipProgressEntry(
        project.viralClipRenderProgress,
        vc.id,
        {
          status: 'completed',
          progressPct: 100,
          scenesCompleted: Array.isArray(vc.cuts) ? vc.cuts.length : 1,
          message: `Clip viral listo (${res.durationSec.toFixed(1)}s · ${(res.sizeBytes / (1024 * 1024)).toFixed(1)} MB${skippedNote})`,
        }
      );
      project.updatedAt = Date.now();
      broadcastProjectUpdate(project);
    }

    const renderedIds = new Set(rendered.map((r) => r.id));
    project.outputs = {
      ...project.outputs,
      viralClips: [
        ...(project.outputs.viralClips || []).filter((existing) => !renderedIds.has(existing.id)),
        ...rendered,
      ].sort((a, b) => a.rank - b.rank),
    };
    project.status = 'completed';
    project.progressPct = 100;
    project.statusMessage =
      rendered.length === 1
        ? `Clip viral "${rendered[0].title}" renderizado (${rendered[0].durationSec.toFixed(1)}s).`
        : `${rendered.length} clips virales renderizados y listos para TikTok.`;
    project.updatedAt = Date.now();
    await persistProjectToDisk(project);
    broadcastProjectUpdate(project);

    return { project, rendered };
  } catch (err) {
    if (controller.signal.aborted) {
      project.status = prevStatus === 'completed' ? 'completed' : 'cancelled';
      project.statusMessage = 'Render de clips virales cancelado.';
    } else {
      project.status = prevStatus === 'completed' ? 'completed' : 'failed';
      project.error = (err as Error)?.message || 'Error renderizando clips virales';
      project.statusMessage = project.error;
    }
    project.updatedAt = Date.now();
    await persistProjectToDisk(project).catch(() => {});
    broadcastProjectUpdate(project);
    throw err;
  } finally {
    releaseWarmCachedPin?.();
    if (lockHeartbeat) clearInterval(lockHeartbeat);
    if (lockHandle) await redisReleaseLock(lockHandle).catch(() => {});
    if (activeControllers.get(projectId) === controller) {
      activeControllers.delete(projectId);
    }
    await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function normalizeProjectFraming(
  projectId: string,
  framingMode?: CineStudioReframeMode
): Promise<CineStudioProject | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  if (project.status === 'rendering') {
    throw new Error('No se puede normalizar el encuadre mientras el proyecto se está renderizando.');
  }
  const targetReframe = normalizeReframeMode(framingMode || project.reframeMode || 'smart_pan');
  const targetV2Framing = mapReframeToV2Framing(targetReframe);

  project.reframeMode = targetReframe;
  project.scenes = project.scenes.map((sc) => ({
    ...sc,
    framingOverride: targetReframe,
    visuals: sc.visuals?.map((v) => ({
      ...v,
      framing: targetReframe,
    })),
  }));

  const rawFramingFallback =
    !project.optimizedScriptV3 && project.originalScriptJson
      ? (() => {
          try {
            const p = JSON.parse(project.originalScriptJson) as unknown;
            return p && typeof p === 'object' ? (p as Record<string, unknown>) : null;
          } catch {
            return null;
          }
        })()
      : null;
  const framingScriptBase =
    project.optimizedScriptV3 && typeof project.optimizedScriptV3 === 'object'
      ? project.optimizedScriptV3
      : rawFramingFallback;

  if (framingScriptBase) {
    const v3 = { ...framingScriptBase };
    const styleObj = (v3.style && typeof v3.style === 'object' ? { ...(v3.style as Record<string, unknown>) } : {});
    styleObj.framing = targetV2Framing;
    v3.style = styleObj;
    if (Array.isArray(v3.parts)) {
      v3.parts = v3.parts.map((part) => {
        if (!part || typeof part !== 'object') return part;
        const pObj = { ...(part as Record<string, unknown>) };
        if (Array.isArray(pObj.segments)) {
          pObj.segments = pObj.segments.map((seg) => {
            if (!seg || typeof seg !== 'object') return seg;
            const sObj = { ...(seg as Record<string, unknown>) };
            if (sObj.type === 'clip') {
              sObj.framing = targetV2Framing;
            } else if (Array.isArray(sObj.visuals)) {
              sObj.visuals = sObj.visuals.map((v) =>
                v && typeof v === 'object'
                  ? { ...(v as Record<string, unknown>), framing: targetV2Framing }
                  : v
              );
            }
            return sObj;
          });
        }
        return pObj;
      });
    }
    if (project.optimizedScriptV3) {
      project.optimizedScriptV3 = v3;
    }
    project.originalScriptJson = JSON.stringify(v3, null, 2);
  }

  const dir = getCineStudioProjectDir(project.id);
  project.errorReport = await buildProjectV3QaReport({
    project,
    projectDir: dir,
    sourceDurationSec: project.analysis?.sourceDurationSec || 5400,
    rawScriptJson: project.originalScriptJson,
  });
  project.statusMessage = `Encuadre unificado (${targetReframe}) en todas las tomas.`;
  project.updatedAt = Date.now();
  await persistProjectToDisk(project);
  broadcastProjectUpdate(project);
  return project;
}

export async function adaptProjectVoiceToAccent(
  projectId: string,
  targetVariant?: CineStudioDubbingVariant
): Promise<CineStudioProject | null> {
  const project = await getCineStudioProject(projectId);
  if (!project) return null;
  if (project.status === 'rendering') {
    throw new Error('No se puede cambiar la voz mientras el proyecto se está renderizando.');
  }

  const resolvedVariant = normalizeDubbingVariant(
    targetVariant || project.dubbingVariant,
    project.preferLang
  );
  const currentVariant = resolveVoiceVariant(project.voiceId);
  const nextVoiceId =
    currentVariant === resolvedVariant
      ? project.voiceId
      : defaultVoiceForLang(project.preferLang, resolvedVariant);

  project.dubbingVariant = resolvedVariant;
  project.voiceId = nextVoiceId;

  const rawVoiceFallback =
    !project.optimizedScriptV3 && project.originalScriptJson
      ? (() => {
          try {
            const p = JSON.parse(project.originalScriptJson) as unknown;
            return p && typeof p === 'object' ? (p as Record<string, unknown>) : null;
          } catch {
            return null;
          }
        })()
      : null;
  const voiceScriptBase =
    project.optimizedScriptV3 && typeof project.optimizedScriptV3 === 'object'
      ? project.optimizedScriptV3
      : rawVoiceFallback;

  if (voiceScriptBase) {
    const v3 = { ...voiceScriptBase };
    v3.language = resolvedVariant;
    const voiceObj =
      v3.voice && typeof v3.voice === 'object'
        ? { ...(v3.voice as Record<string, unknown>) }
        : {};
    voiceObj.voiceId = nextVoiceId;
    v3.voice = voiceObj;
    if (project.optimizedScriptV3) {
      project.optimizedScriptV3 = v3;
    }
    project.originalScriptJson = JSON.stringify(v3, null, 2);
  }

  // Clear stale TTS tracks and re-synthesize narrator lines with the target accent voice
  const dir = getCineStudioProjectDir(project.id);
  await fs.promises.mkdir(dir, { recursive: true });
  project.scenes = project.scenes.map((sc) =>
    sc.keepOriginalDialogue
      ? sc
      : {
          ...sc,
          narrationAudioFile: undefined,
          narrationAudioUrl: undefined,
          narrationDurationSec: undefined,
          wordTimestamps: [],
        }
  );

  const narratorScenes = project.scenes.filter((sc) => !sc.keepOriginalDialogue && sc.narrationText.trim());
  for (let i = 0; i < narratorScenes.length; i += 2) {
    const batch = narratorScenes.slice(i, i + 2);
    await Promise.all(
      batch.map(async (sc) => {
        const tts = await synthesizeNarrationWithTimestamps({
          text: sc.narrationText,
          voiceId: project.voiceId,
          voiceProvider: project.voiceProvider,
          voiceRate: project.voiceRate,
          emotion: sc.emotion,
          preferLang: project.preferLang,
          customPronunciationDict: project.customPronunciationDict,
          outputDir: dir,
          fileStem: `tts_${sc.id}_${Date.now().toString(36)}`,
          strictVoiceLock: true,
        }).catch(() => null);
        if (tts?.ok && tts.audioPath) {
          const fileName = path.basename(tts.audioPath);
          sc.narrationAudioFile = tts.audioPath;
          sc.narrationAudioUrl = `/api/cinestudio/projects/${encodeURIComponent(project.id)}/files/${encodeURIComponent(fileName)}`;
          sc.narrationDurationSec = tts.durationSec;
          sc.wordTimestamps = tts.wordTimestamps;
        }
      })
    );
  }

  project.errorReport = await buildProjectV3QaReport({
    project,
    projectDir: dir,
    sourceDurationSec: project.analysis?.sourceDurationSec || 5400,
    rawScriptJson: project.originalScriptJson,
  });
  project.statusMessage = `Voz adaptada a ${resolvedVariant} (${nextVoiceId}).`;
  project.updatedAt = Date.now();
  await persistProjectToDisk(project);
  broadcastProjectUpdate(project);
  return project;
}

export async function cleanupOrphanCineStudioTempDirs(
  maxAgeMs = 2 * 60 * 60 * 1000
): Promise<number> {
  const cutoff = Date.now() - Math.max(0, maxAgeMs);
  let removedCount = 0;
  const roots = [CINE_STUDIO_ROOT, ENV.cineStudioWorkDir].filter(Boolean);
  const TEMP_DIR_RE = /^(?:work_|render_|prev_|prev_sync_|refwork_)/;

  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const entries = await fs.promises.readdir(root, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const fullPath = path.join(root, entry.name);
      if (TEMP_DIR_RE.test(entry.name)) {
        const st = await fs.promises.stat(fullPath).catch(() => null);
        if (st && st.mtimeMs <= cutoff) {
          await fs.promises.rm(fullPath, { recursive: true, force: true }).catch(() => {});
          removedCount += 1;
        }
      } else {
        // Scan inside each project folder for stale render_*, prev_*, work_*, refwork_* directories
        const subEntries = await fs.promises.readdir(fullPath, { withFileTypes: true }).catch(() => []);
        for (const sub of subEntries) {
          if (!sub.isDirectory() || !TEMP_DIR_RE.test(sub.name)) continue;
          const subPath = path.join(fullPath, sub.name);
          const st = await fs.promises.stat(subPath).catch(() => null);
          if (st && st.mtimeMs <= cutoff) {
            await fs.promises.rm(subPath, { recursive: true, force: true }).catch(() => {});
            removedCount += 1;
          }
        }
      }
    }
  }
  if (removedCount > 0) {
    logger.info({ removedCount }, 'cinestudio_orphan_temp_dirs_cleaned');
  }
  return removedCount;
}

export async function purgeStaleCineStudioCaches(
  maxAgeMs = 48 * 60 * 60 * 1000
): Promise<{ tempDirsRemoved: number; cacheFilesRemoved: number }> {
  const tempDirsRemoved = await cleanupOrphanCineStudioTempDirs(Math.min(maxAgeMs, 6 * 60 * 60 * 1000));
  const cutoff = Date.now() - Math.max(60_000, maxAgeMs);
  let cacheFilesRemoved = 0;
  const cacheDirs = [
    path.join(ENV.dataDir, 'tts-cache'),
    path.join(ENV.dataDir, 'whisper-cache'),
  ];
  for (const dir of cacheDirs) {
    if (!fs.existsSync(dir)) continue;
    const files = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const f of files) {
      if (!f.isFile()) continue;
      const fullPath = path.join(dir, f.name);
      const st = await fs.promises.stat(fullPath).catch(() => null);
      if (st && st.mtimeMs <= cutoff) {
        await fs.promises.unlink(fullPath).catch(() => {});
        cacheFilesRemoved += 1;
      }
    }
  }
  if (cacheFilesRemoved > 0) {
    logger.info({ cacheFilesRemoved }, 'cinestudio_stale_cache_files_purged');
  }
  return { tempDirsRemoved, cacheFilesRemoved };
}

if (!process.env.VITEST && process.env.NODE_ENV !== 'test') {
  const initialTimer = setTimeout(() => {
    void purgeStaleCineStudioCaches().catch(() => {});
  }, 3 * 60 * 1000);
  initialTimer.unref();
  const periodicTimer = setInterval(() => {
    void purgeStaleCineStudioCaches().catch(() => {});
  }, 6 * 60 * 60 * 1000);
  periodicTimer.unref();
}


