import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { logger } from '../utils/logger.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const SHARED_ROOT = process.env.SHARED_GOALS_STORAGE_DIR
  ? path.resolve(process.env.SHARED_GOALS_STORAGE_DIR)
  : path.resolve(ROOT_DIR, '.cache', 'shared-goals');
const CLIPS_DIR = path.resolve(SHARED_ROOT, 'clips');
const INDEX_FILE = path.resolve(SHARED_ROOT, 'index.json');

const CLIP_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;
const MAX_SHARED_CLIPS = 100;
const MAX_AGE_MS = 48 * 60 * 60 * 1000;

export interface SharedGoalRecord {
  id: string;
  title: string;
  matchTitle: string;
  minuteLabel: string;
  scoreLabel: string;
  aspectRatio: '16:9' | '9:16';
  cropMode?: 'letterbox' | 'smart_pan';
  durationSec: number;
  createdAt: number;
  fileName: string;
  hasPoster: boolean;
}

let inMemoryIndex: SharedGoalRecord[] | null = null;

function isPathInsideDir(targetPath: string, baseDir: string): boolean {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget.startsWith(resolvedBase + path.sep);
}

async function ensureStorage(): Promise<void> {
  await fs.promises.mkdir(CLIPS_DIR, { recursive: true });
}

async function readIndex(): Promise<SharedGoalRecord[]> {
  if (inMemoryIndex) return inMemoryIndex;
  try {
    await ensureStorage();
    if (!fs.existsSync(INDEX_FILE)) {
      inMemoryIndex = [];
      return [];
    }
    const raw = await fs.promises.readFile(INDEX_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    inMemoryIndex = Array.isArray(parsed) ? (parsed as SharedGoalRecord[]) : [];
    return inMemoryIndex;
  } catch {
    inMemoryIndex = [];
    return [];
  }
}

async function writeIndex(records: SharedGoalRecord[]): Promise<void> {
  const cutoff = Date.now() - MAX_AGE_MS;
  const sorted = [...records]
    .filter((r) => CLIP_ID_RE.test(r.id) && r.createdAt >= cutoff)
    .sort((a, b) => b.createdAt - a.createdAt);

  const kept = sorted.slice(0, MAX_SHARED_CLIPS);
  const pruned = sorted.slice(MAX_SHARED_CLIPS);
  inMemoryIndex = kept;

  try {
    await ensureStorage();
    await fs.promises.writeFile(INDEX_FILE, JSON.stringify(kept, null, 2), 'utf8');
    for (const old of pruned) {
      const mp4 = path.resolve(CLIPS_DIR, `${old.id}.mp4`);
      const jpg = path.resolve(CLIPS_DIR, `${old.id}.jpg`);
      if (isPathInsideDir(mp4, CLIPS_DIR)) {
        await fs.promises.rm(mp4, { force: true }).catch(() => {});
      }
      if (isPathInsideDir(jpg, CLIPS_DIR)) {
        await fs.promises.rm(jpg, { force: true }).catch(() => {});
      }
    }
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, 'shared_goals_index_write_failed');
  }
}

export function normalizeSafeClipId(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!CLIP_ID_RE.test(trimmed)) return null;
  return trimmed;
}

export async function publishSharedGoalClip(opts: {
  requestedId?: string;
  mp4Buffer: Buffer;
  posterBuffer?: Buffer | null;
  title: string;
  matchTitle: string;
  minuteLabel: string;
  scoreLabel: string;
  aspectRatio: '16:9' | '9:16';
  cropMode?: 'letterbox' | 'smart_pan';
  durationSec: number;
  fileName?: string;
}): Promise<SharedGoalRecord> {
  await ensureStorage();
  const safeId =
    normalizeSafeClipId(opts.requestedId || '') ||
    `gol_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

  const mp4Path = path.resolve(CLIPS_DIR, `${safeId}.mp4`);
  if (!isPathInsideDir(mp4Path, CLIPS_DIR)) {
    throw new Error('Invalid shared clip path');
  }
  await fs.promises.writeFile(mp4Path, opts.mp4Buffer);

  let hasPoster = false;
  if (opts.posterBuffer && opts.posterBuffer.length > 128) {
    const posterPath = path.resolve(CLIPS_DIR, `${safeId}.jpg`);
    if (isPathInsideDir(posterPath, CLIPS_DIR)) {
      await fs.promises.writeFile(posterPath, opts.posterBuffer);
      hasPoster = true;
    }
  }

  const record: SharedGoalRecord = {
    id: safeId,
    title: String(opts.title || 'Gol en RiffanTV').slice(0, 80),
    matchTitle: String(opts.matchTitle || 'RiffanTV').slice(0, 80),
    minuteLabel: String(opts.minuteLabel || 'EN VIVO').slice(0, 24),
    scoreLabel: String(opts.scoreLabel || '').slice(0, 24),
    aspectRatio: opts.aspectRatio === '9:16' ? '9:16' : '16:9',
    cropMode: opts.cropMode === 'smart_pan' ? 'smart_pan' : 'letterbox',
    durationSec: Math.max(1, Math.round(opts.durationSec || 28)),
    createdAt: Date.now(),
    fileName: String(opts.fileName || `${safeId}.mp4`).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64),
    hasPoster,
  };

  const current = await readIndex();
  const filtered = current.filter((r) => r.id !== safeId);
  await writeIndex([record, ...filtered]);
  return record;
}

export async function getSharedGoalRecord(clipId: string): Promise<SharedGoalRecord | null> {
  const safeId = normalizeSafeClipId(clipId);
  if (!safeId) return null;
  const list = await readIndex();
  return list.find((r) => r.id === safeId) || null;
}

export async function getSharedGoalVideoFile(clipId: string): Promise<string | null> {
  const safeId = normalizeSafeClipId(clipId);
  if (!safeId) return null;
  const filePath = path.resolve(CLIPS_DIR, `${safeId}.mp4`);
  if (!isPathInsideDir(filePath, CLIPS_DIR)) return null;
  return fs.existsSync(filePath) ? filePath : null;
}

export async function getSharedGoalPosterFile(clipId: string): Promise<string | null> {
  const safeId = normalizeSafeClipId(clipId);
  if (!safeId) return null;
  const filePath = path.resolve(CLIPS_DIR, `${safeId}.jpg`);
  if (!isPathInsideDir(filePath, CLIPS_DIR)) return null;
  return fs.existsSync(filePath) ? filePath : null;
}
