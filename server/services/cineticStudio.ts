/**
 * Cinetic Studio jobs: AI direction via the Naimpelis free cascade, music assembly, export.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ENV, ROOT_DIR } from '../config/env.ts';
import {
  buildCineticDirectorPrompt,
  buildFallbackCineticFilm,
  clampCineticDuration,
  compileCineticHtml,
  musicFileForMood,
  normalizeCineticAspect,
  parseCineticFilmJson,
  validateCineticHtml,
  type CineticAspect,
  type CineticFilmSpec,
} from '../../shared/cineticStudio.ts';
import { cineStudioFreeCascadeChat, hasAnyFreeCascadeProvider } from './cineStudioFallbackAi.ts';
import { downloadFreesoundEffect } from './cineStudioFreeMedia.ts';
import { resolveCineticChrome, resolveCineticFfmpeg, renderCineticHtmlToMp4 } from './cineticRenderer.ts';
import { logger } from '../utils/logger.ts';

export interface CineticProject {
  id: string;
  brief: string;
  spec: CineticFilmSpec;
  html: string;
  provider: string;
  createdAt: string;
  updatedAt: string;
}

export interface CineticJob {
  id: string;
  projectId: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress: number;
  step: string;
  renderer?: 'chrome' | 'ffmpeg-fallback';
  outputFileName?: string;
  outputUrl?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

const projects = new Map<string, CineticProject>();
const jobs = new Map<string, CineticJob>();

export function getCineticDataDir(): string {
  return path.resolve(ENV.dataDir || path.join(ROOT_DIR, 'data'), 'cinetic');
}

export function getCineticExportsDir(): string {
  return path.join(getCineticDataDir(), 'exports');
}

function projectDir(id: string): string {
  return path.join(getCineticDataDir(), 'projects', id);
}

export function resolveCineticExportPath(fileName: string): string {
  const base = path.basename(fileName);
  if (!/^cinetic_[a-z0-9]+\.mp4$/i.test(base)) {
    throw new Error('Nombre de exportación no válido.');
  }
  return path.join(getCineticExportsDir(), base);
}

async function ensureDirs(): Promise<void> {
  await fsp.mkdir(getCineticExportsDir(), { recursive: true });
  await fsp.mkdir(path.join(getCineticDataDir(), 'projects'), { recursive: true });
}

function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

async function persistProject(project: CineticProject): Promise<void> {
  const dir = projectDir(project.id);
  await fsp.mkdir(dir, { recursive: true });
  await fsp.writeFile(path.join(dir, 'project.json'), JSON.stringify(project, null, 2));
  await fsp.writeFile(path.join(dir, 'film.html'), project.html);
}

async function loadProjectFromDisk(id: string): Promise<CineticProject | null> {
  try {
    const raw = await fsp.readFile(path.join(projectDir(id), 'project.json'), 'utf8');
    const parsed = JSON.parse(raw) as CineticProject;
    if (parsed?.id === id && parsed.html) {
      projects.set(id, parsed);
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export async function getCineticProject(id: string): Promise<CineticProject | null> {
  return projects.get(id) || loadProjectFromDisk(id);
}

export function listCineticProjects(): CineticProject[] {
  return [...projects.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getCineticJob(id: string): CineticJob | null {
  return jobs.get(id) || null;
}

export function listCineticJobs(): CineticJob[] {
  return [...jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getCineticStatus() {
  return {
    ffmpeg: Boolean(resolveCineticFfmpeg()),
    chrome: resolveCineticChrome(),
    cascade: hasAnyFreeCascadeProvider(),
    geminiRequired: false,
    license: 'MIT',
    upstream: 'https://github.com/Leonxlnx/cinetic',
  };
}

export async function generateCineticProject(input: {
  brief: string;
  language?: string;
  durationSec?: number;
  aspect?: CineticAspect | string;
}): Promise<CineticProject> {
  const brief = String(input.brief || '').trim();
  if (brief.length < 8) throw new Error('Describe la idea del vídeo con al menos 8 caracteres.');
  const language = String(input.language || 'es').trim() || 'es';
  const durationSec = clampCineticDuration(input.durationSec);
  const aspect = normalizeCineticAspect(input.aspect);
  await ensureDirs();

  let spec = buildFallbackCineticFilm({ brief, language, durationSec, aspect });
  let provider = 'fallback_spec';

  if (hasAnyFreeCascadeProvider()) {
    try {
      const result = await cineStudioFreeCascadeChat({
        messages: [
          { role: 'system', content: buildCineticDirectorPrompt(language) },
          {
            role: 'user',
            content: `Brief: ${brief}\nDuration seconds: ${durationSec}\nAspect: ${aspect}\nReturn JSON now.`,
          },
        ],
        maxTokens: 1400,
        timeoutMs: 42_000,
        validate: (text) => {
          parseCineticFilmJson(text, { brief, language, durationSec, aspect });
        },
      });
      spec = parseCineticFilmJson(result.text, { brief, language, durationSec, aspect });
      provider = result.provider;
    } catch (err) {
      logger.info({ err: (err as Error)?.message }, 'cinetic_ai_fallback_spec');
    }
  }

  const now = new Date().toISOString();
  const project: CineticProject = {
    id: newId('cin'),
    brief,
    spec,
    html: compileCineticHtml(spec),
    provider,
    createdAt: now,
    updatedAt: now,
  };
  projects.set(project.id, project);
  await persistProject(project);
  return project;
}

export async function updateCineticProjectHtml(id: string, html: string): Promise<CineticProject> {
  const project = await getCineticProject(id);
  if (!project) throw new Error('Proyecto no encontrado.');
  project.html = validateCineticHtml(html);
  project.updatedAt = new Date().toISOString();
  projects.set(project.id, project);
  await persistProject(project);
  return project;
}

async function resolveMusicBed(project: CineticProject, workDir: string): Promise<string | null> {
  const freesoundPath = path.join(workDir, 'freesound.mp3');
  if (process.env.FREESOUND_API_KEY?.trim()) {
    const ok = await downloadFreesoundEffect({
      query: project.spec.musicQuery || 'cinematic underscore',
      outputPath: freesoundPath,
    }).catch(() => false);
    if (ok) return freesoundPath;
  }
  const local = path.join(ROOT_DIR, 'assets', 'music', musicFileForMood(project.spec.musicMood));
  if (fs.existsSync(local)) return local;
  return null;
}

export async function startCineticRenderJob(projectId: string): Promise<CineticJob> {
  const project = await getCineticProject(projectId);
  if (!project) throw new Error('Proyecto no encontrado.');
  validateCineticHtml(project.html);
  await ensureDirs();
  const now = new Date().toISOString();
  const job: CineticJob = {
    id: newId('cjob'),
    projectId,
    status: 'queued',
    progress: 2,
    step: 'En cola',
    createdAt: now,
    updatedAt: now,
  };
  jobs.set(job.id, job);
  void runRender(job.id).catch((err) => {
    const current = jobs.get(job.id);
    if (!current) return;
    current.status = 'failed';
    current.error = (err as Error)?.message || 'No se pudo renderizar.';
    current.updatedAt = new Date().toISOString();
  });
  return job;
}

async function runRender(jobId: string): Promise<void> {
  const job = jobs.get(jobId);
  if (!job) return;
  const project = await getCineticProject(job.projectId);
  if (!project) throw new Error('Proyecto no encontrado.');
  job.status = 'running';
  job.step = 'Preparando música y lienzo';
  job.progress = 8;
  job.updatedAt = new Date().toISOString();

  const workDir = await fsp.mkdtemp(path.join(getCineticDataDir(), 'work-'));
  try {
    const htmlPath = path.join(workDir, 'film.html');
    await fsp.writeFile(htmlPath, project.html);
    const musicPath = await resolveMusicBed(project, workDir);
    const fileName = `cinetic_${job.id.replace(/[^a-z0-9]/gi, '')}.mp4`;
    const outputPath = resolveCineticExportPath(fileName);
    const result = await renderCineticHtmlToMp4({
      htmlPath,
      outputPath,
      musicPath,
      spec: project.spec,
      onProgress: (progress, step) => {
        job.progress = progress;
        job.step = step;
        job.updatedAt = new Date().toISOString();
      },
    });
    job.status = 'completed';
    job.progress = 100;
    job.step = 'Listo';
    job.renderer = result.renderer;
    job.outputFileName = fileName;
    job.outputUrl = `/api/cinetic/jobs/${job.id}/video`;
    job.updatedAt = new Date().toISOString();
  } finally {
    await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function deleteCineticJob(jobId: string): Promise<boolean> {
  const job = jobs.get(jobId);
  if (!job) return false;
  jobs.delete(jobId);
  if (job.outputFileName) {
    await fsp.rm(resolveCineticExportPath(job.outputFileName), { force: true }).catch(() => {});
  }
  return true;
}
