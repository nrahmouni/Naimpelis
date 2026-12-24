/**
 * @module server/services/viralPerformanceStore
 * @description Lightweight JSON persistence for CineStudio Viral Studio:
 * - Published video real performance metrics (`performance.json`)
 * - Saved reference & custom editing profiles (`profiles.json`)
 * - Manual TikTok Creative Center imports (`manual_trends.json`)
 * Strictly confined inside `<ROOT_DIR>/data/cinestudio/viral_studio`.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { ROOT_DIR } from '../config/env.ts';
import type { CineStudioSubtitlePreset } from '../../shared/cineStudioTypes.ts';
import {
  computePerformanceInsights,
  type CineStudioReferenceProfile,
  type PerformanceInsightsReport,
  type PublishedVideoMetricEntry,
  type ViralEditingProfileId,
  type ViralTrendRegion,
} from '../../shared/cineStudioViralStudio.ts';

const VIRAL_STUDIO_DATA_DIR = path.resolve(ROOT_DIR, 'data', 'cinestudio', 'viral_studio');

export interface ManualCreativeCenterImport {
  region: ViralTrendRegion;
  updatedAt: string;
  hashtags: string[];
  audios: Array<{ title: string; artist: string }>;
  notes?: string;
}

function ensureViralStudioDir(): string {
  fs.mkdirSync(VIRAL_STUDIO_DATA_DIR, { recursive: true });
  return VIRAL_STUDIO_DATA_DIR;
}

function resolveConfinedStorePath(fileName: string): string {
  const dir = ensureViralStudioDir();
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const resolved = path.resolve(dir, safeName);
  if (!resolved.startsWith(dir + path.sep)) {
    throw new Error('Invalid viral studio store path');
  }
  return resolved;
}

function readJsonFileSafe<T>(fileName: string, fallback: T): T {
  try {
    const filePath = resolveConfinedStorePath(fileName);
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonFileAtomic(fileName: string, payload: unknown): void {
  const filePath = resolveConfinedStorePath(fileName);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

/* -------------------------------------------------------------------------- */
/* SAVED REFERENCE / CUSTOM EDITING PROFILES                                  */
/* -------------------------------------------------------------------------- */

export function listSavedEditingProfiles(): CineStudioReferenceProfile[] {
  const raw = readJsonFileSafe<unknown>('profiles.json', []);
  return Array.isArray(raw) ? (raw as CineStudioReferenceProfile[]) : [];
}

export function saveEditingProfile(profile: CineStudioReferenceProfile): CineStudioReferenceProfile {
  const existing = listSavedEditingProfiles();
  const id = profile.id?.trim() || `prof_${crypto.randomBytes(6).toString('hex')}`;
  const clean: CineStudioReferenceProfile = {
    ...profile,
    id,
    name: String(profile.name || 'Perfil personalizado').trim().slice(0, 80),
    createdAt: profile.createdAt || new Date().toISOString(),
  };
  const next = [clean, ...existing.filter((p) => p.id !== id)].slice(0, 40);
  writeJsonFileAtomic('profiles.json', next);
  return clean;
}

export function deleteEditingProfile(profileId: string): boolean {
  const existing = listSavedEditingProfiles();
  const next = existing.filter((p) => p.id !== profileId);
  if (next.length === existing.length) return false;
  writeJsonFileAtomic('profiles.json', next);
  return true;
}

/* -------------------------------------------------------------------------- */
/* PUBLISHED VIDEO REAL PERFORMANCE TRACKER                                   */
/* -------------------------------------------------------------------------- */

const VALID_PROFILE_IDS = new Set<ViralEditingProfileId>([
  'viral_fast',
  'cinematic_storytelling',
  'suspense',
  'emotional',
  'action',
  'mystery',
  'documentary',
]);

function clampNonNegativeInt(value: unknown, max = 500_000_000): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(max, Math.round(num));
}

function clampFloat(value: unknown, min: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return min;
  return Number(Math.max(min, Math.min(max, num)).toFixed(2));
}

export function sanitizePerformanceEntryInput(
  raw: Record<string, unknown>
): PublishedVideoMetricEntry {
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)
      : `perf_${crypto.randomBytes(6).toString('hex')}`;
  const platform =
    raw.platform === 'reels' || raw.platform === 'shorts' ? raw.platform : 'tiktok';
  const formatType = raw.formatType === 'viral_clip' ? 'viral_clip' : 'recap_part';
  const editingProfileId: ViralEditingProfileId =
    typeof raw.editingProfileId === 'string' &&
    VALID_PROFILE_IDS.has(raw.editingProfileId as ViralEditingProfileId)
      ? (raw.editingProfileId as ViralEditingProfileId)
      : 'viral_fast';
  const captionPreset = (
    typeof raw.captionPreset === 'string' && raw.captionPreset.trim()
      ? raw.captionPreset.trim().slice(0, 40)
      : 'viral_karaoke'
  ) as CineStudioSubtitlePreset;

  const rawHashtags = Array.isArray(raw.hashtags)
    ? raw.hashtags
    : typeof raw.hashtags === 'string'
      ? raw.hashtags.split(/[\s,]+/)
      : [];
  const hashtags = rawHashtags
    .map((h) => String(h || '').trim())
    .filter(Boolean)
    .map((h) => (h.startsWith('#') ? h : `#${h}`))
    .slice(0, 12);

  const publishedRaw =
    typeof raw.publishedAt === 'string' && !Number.isNaN(Date.parse(raw.publishedAt))
      ? new Date(raw.publishedAt).toISOString()
      : new Date().toISOString();

  return {
    id,
    publishedAt: publishedRaw,
    platform,
    movieTitle: String(raw.movieTitle || 'Sin título').trim().slice(0, 140) || 'Sin título',
    formatType,
    ...(typeof raw.partNumber === 'number' && Number.isFinite(raw.partNumber) && raw.partNumber >= 1
      ? { partNumber: Math.min(20, Math.round(raw.partNumber)) }
      : {}),
    durationSec: clampFloat(raw.durationSec ?? 55, 5, 600),
    editingProfileId,
    captionPreset,
    hookText: String(raw.hookText || '').trim().slice(0, 220),
    hashtags,
    views: clampNonNegativeInt(raw.views),
    likes: clampNonNegativeInt(raw.likes),
    comments: clampNonNegativeInt(raw.comments),
    shares: clampNonNegativeInt(raw.shares),
    saves: clampNonNegativeInt(raw.saves),
    avgWatchTimeSec: clampFloat(raw.avgWatchTimeSec ?? 0, 0, 600),
    completionRatePct: clampFloat(raw.completionRatePct ?? 0, 0, 100),
    followersGained: clampNonNegativeInt(raw.followersGained, 10_000_000),
    ...(typeof raw.notes === 'string' && raw.notes.trim()
      ? { notes: raw.notes.trim().slice(0, 300) }
      : {}),
  };
}

export function listPerformanceEntries(): PublishedVideoMetricEntry[] {
  const raw = readJsonFileSafe<unknown>('performance.json', []);
  return Array.isArray(raw) ? (raw as PublishedVideoMetricEntry[]) : [];
}

export function upsertPerformanceEntry(
  raw: Record<string, unknown>
): { entry: PublishedVideoMetricEntry; insights: PerformanceInsightsReport } {
  const entry = sanitizePerformanceEntryInput(raw);
  const existing = listPerformanceEntries();
  const next = [entry, ...existing.filter((e) => e.id !== entry.id)].slice(0, 500);
  writeJsonFileAtomic('performance.json', next);
  return { entry, insights: computePerformanceInsights(next) };
}

export function bulkImportPerformanceEntries(
  items: Array<Record<string, unknown>>
): { importedCount: number; entries: PublishedVideoMetricEntry[]; insights: PerformanceInsightsReport } {
  const sanitized = items.slice(0, 200).map((item) => sanitizePerformanceEntryInput(item));
  const existing = listPerformanceEntries();
  const map = new Map<string, PublishedVideoMetricEntry>();
  for (const e of existing) map.set(e.id, e);
  for (const e of sanitized) map.set(e.id, e);
  const next = [...map.values()]
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, 500);
  writeJsonFileAtomic('performance.json', next);
  return {
    importedCount: sanitized.length,
    entries: next,
    insights: computePerformanceInsights(next),
  };
}

export function deletePerformanceEntry(entryId: string): {
  deleted: boolean;
  insights: PerformanceInsightsReport;
} {
  const existing = listPerformanceEntries();
  const next = existing.filter((e) => e.id !== entryId);
  const deleted = next.length !== existing.length;
  if (deleted) {
    writeJsonFileAtomic('performance.json', next);
  }
  return { deleted, insights: computePerformanceInsights(next) };
}

export function getPerformanceReport(): {
  entries: PublishedVideoMetricEntry[];
  insights: PerformanceInsightsReport;
} {
  const entries = listPerformanceEntries();
  return { entries, insights: computePerformanceInsights(entries) };
}

/* -------------------------------------------------------------------------- */
/* MANUAL TIKTOK CREATIVE CENTER IMPORTS                                      */
/* -------------------------------------------------------------------------- */

export function getManualCreativeCenterImport(
  region: ViralTrendRegion
): ManualCreativeCenterImport | null {
  const map = readJsonFileSafe<Record<string, ManualCreativeCenterImport>>('manual_trends.json', {});
  return map[region] || null;
}

export function saveManualCreativeCenterImport(
  input: ManualCreativeCenterImport
): ManualCreativeCenterImport {
  const map = readJsonFileSafe<Record<string, ManualCreativeCenterImport>>('manual_trends.json', {});
  const clean: ManualCreativeCenterImport = {
    region: input.region,
    updatedAt: new Date().toISOString(),
    hashtags: Array.from(
      new Set(
        (input.hashtags || [])
          .map((h) => String(h || '').trim().replace(/\s+/g, ''))
          .filter(Boolean)
          .map((h) => (h.startsWith('#') ? h : `#${h}`))
      )
    ).slice(0, 40),
    audios: (input.audios || [])
      .map((a) => ({
        title: String(a.title || '').trim().slice(0, 120),
        artist: String(a.artist || '').trim().slice(0, 100),
      }))
      .filter((a) => a.title.length >= 2)
      .slice(0, 25),
    ...(input.notes ? { notes: String(input.notes).trim().slice(0, 240) } : {}),
  };
  map[input.region] = clean;
  writeJsonFileAtomic('manual_trends.json', map);
  return clean;
}
