/**
 * @module server/routes/viralStudioRoutes
 * @description Express endpoints for CineStudio Pro — Viral Engine & TikTok Studio.
 * Covers:
 * - Real Trend Radar (TMDB ES/LATAM + Google Trends RSS + Apple Music Charts RSS + Creative Center probe + manual import)
 * - FFmpeg Reference Video Analyzer (authorized raw upload <=80MB or rendered project MP4)
 * - Reusable Editing Profiles JSON CRUD
 * - Real Performance Tracker CRUD + JSON/CSV import + insights
 * - Audited Reference Repositories transparency endpoint
 * ZERO internal generative AI.
 */

import fs from 'fs';
import express, { type Application } from 'express';
import { asyncHandler, createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';
import {
  AUDITED_REFERENCE_REPOS,
  CAPTION_STUDIO_PRESETS,
  deriveEditingProfileFromMetrics,
  VIRAL_EDITING_PROFILES,
  type AnalyzedReferenceVideoMetrics,
  type CineStudioReferenceProfile,
  type ViralTrendRegion,
} from '../../shared/cineStudioViralStudio.ts';
import {
  bulkImportPerformanceEntries,
  deleteEditingProfile,
  deletePerformanceEntry,
  getPerformanceReport,
  listSavedEditingProfiles,
  saveEditingProfile,
  saveManualCreativeCenterImport,
  upsertPerformanceEntry,
} from '../services/viralPerformanceStore.ts';
import { getViralTrendSnapshot } from '../services/viralTrendRadarService.ts';
import {
  analyzeUploadedBufferToProfile,
  analyzeVideoFileToProfile,
  MAX_ANALYZER_UPLOAD_BYTES,
} from '../services/viralVideoAnalyzerService.ts';
import {
  isAllowedCineStudioFileKey,
  isValidCineStudioProjectId,
  resolveSafeProjectFilePath,
} from '../services/cineStudioProjectService.ts';

const viralWriteLimiter = createSlidingWindowRateLimiter({
  maxRequests: 40,
  windowMs: 60_000,
  keyPrefix: 'viral-studio-write',
});

const viralAnalyzeLimiter = createSlidingWindowRateLimiter({
  maxRequests: 10,
  windowMs: 60_000,
  keyPrefix: 'viral-studio-analyze',
});

function normalizeRegionParam(raw: unknown): ViralTrendRegion {
  const s = String(raw || 'ES').trim().toUpperCase();
  if (s === 'ES' || s === 'MX' || s === 'AR' || s === 'CO' || s === 'US') {
    return s;
  }
  return 'ES';
}

function safeDecodeHeader(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  try {
    return decodeURIComponent(raw).trim() || fallback;
  } catch {
    return raw.trim() || fallback;
  }
}

export function registerViralStudioRoutes(app: Application): void {
  /**
   * GET /api/cinestudio/viral-studio/trends?region=ES&refresh=0
   * Returns real trends from TMDB + Google Trends RSS + Apple Music Charts + manual imports.
   */
  app.get(
    '/api/cinestudio/viral-studio/trends',
    asyncHandler(async (req, res) => {
      const region = normalizeRegionParam(req.query.region);
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const snapshot = await getViralTrendSnapshot({ region, forceRefresh });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, snapshot });
    })
  );

  /**
   * POST /api/cinestudio/viral-studio/trends/manual
   * Imports user-copied trends from TikTok Creative Center (hashtags / audios / notes).
   */
  app.post(
    '/api/cinestudio/viral-studio/trends/manual',
    viralWriteLimiter,
    asyncHandler(async (req, res) => {
      const region = normalizeRegionParam(req.body?.region);
      const hashtags = Array.isArray(req.body?.hashtags)
        ? req.body.hashtags.map((x: unknown) => String(x || ''))
        : typeof req.body?.hashtagsText === 'string'
          ? req.body.hashtagsText.split(/[\n,;]+/)
          : [];
      const audios = Array.isArray(req.body?.audios)
        ? req.body.audios
            .filter((a: unknown): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
            .map((a: Record<string, unknown>) => ({
              title: String(a.title || ''),
              artist: String(a.artist || ''),
            }))
        : typeof req.body?.audiosText === 'string'
          ? req.body.audiosText
              .split(/\r?\n/)
              .map((line: string) => line.trim())
              .filter(Boolean)
              .map((line: string) => {
                const [title, artist] = line.split(/\s+[-—|]\s+/);
                return { title: title || line, artist: artist || '' };
              })
          : [];
      const notes =
        typeof req.body?.notes === 'string'
          ? req.body.notes
          : typeof req.body?.sourceNote === 'string'
            ? req.body.sourceNote
            : undefined;

      const manual = saveManualCreativeCenterImport({
        region,
        updatedAt: new Date().toISOString(),
        hashtags,
        audios,
        notes,
      });
      const snapshot = await getViralTrendSnapshot({ region, forceRefresh: true });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, manual, snapshot });
    })
  );

  /**
   * GET /api/cinestudio/viral-studio/profiles
   * Lists built-in retention profiles + saved reverse-engineered reference JSON profiles.
   */
  app.get(
    '/api/cinestudio/viral-studio/profiles',
    asyncHandler(async (_req, res) => {
      const savedProfiles = listSavedEditingProfiles();
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        builtInProfiles: VIRAL_EDITING_PROFILES,
        captionPresets: CAPTION_STUDIO_PRESETS,
        savedProfiles,
      });
    })
  );

  /**
   * POST /api/cinestudio/viral-studio/profiles
   * Saves or imports a JSON editing profile directly.
   */
  app.post(
    '/api/cinestudio/viral-studio/profiles',
    viralWriteLimiter,
    asyncHandler(async (req, res) => {
      const body = req.body as Partial<CineStudioReferenceProfile> | undefined;
      if (!body || typeof body !== 'object' || !body.name || !body.metrics) {
        res.status(400).json({
          ok: false,
          error: 'Perfil JSON incompleto: se requieren name y metrics.',
        });
        return;
      }
      const metrics = body.metrics as AnalyzedReferenceVideoMetrics;
      const derived = deriveEditingProfileFromMetrics(metrics);
      const saved = saveEditingProfile({
        id:
          typeof body.id === 'string' && body.id.trim()
            ? body.id.trim().slice(0, 64)
            : `ref_${Date.now().toString(36)}`,
        name: String(body.name).trim().slice(0, 80),
        createdAt: typeof body.createdAt === 'string' ? body.createdAt : new Date().toISOString(),
        sourceKind:
          body.sourceKind === 'uploaded_reference' || body.sourceKind === 'project_output'
            ? body.sourceKind
            : 'custom_preset',
        ...(typeof body.sourceFileName === 'string'
          ? { sourceFileName: body.sourceFileName.slice(0, 120) }
          : {}),
        metrics,
        recommendedProfileId: body.recommendedProfileId || derived.recommendedProfileId,
        recommendedSettings: body.recommendedSettings || derived.recommendedSettings,
        notes: Array.isArray(body.notes)
          ? body.notes.slice(0, 10).map((n) => String(n).slice(0, 200))
          : derived.notes,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, profile: saved, savedProfiles: listSavedEditingProfiles() });
    })
  );

  /**
   * DELETE /api/cinestudio/viral-studio/profiles/:id
   */
  app.delete(
    '/api/cinestudio/viral-studio/profiles/:id',
    viralWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!id || id.length > 64) {
        res.status(400).json({ ok: false, error: 'ID de perfil inválido.' });
        return;
      }
      const deleted = deleteEditingProfile(id);
      if (!deleted) {
        res.status(404).json({ ok: false, error: 'Perfil no encontrado.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, savedProfiles: listSavedEditingProfiles() });
    })
  );

  /**
   * POST /api/cinestudio/viral-studio/analyze-video
   * Mode A: JSON body `{ projectId, fileKey, profileName?, save? }` — analyzes an existing rendered CineStudio MP4.
   * Mode B: Raw binary upload (`Content-Type: video/*` or `application/octet-stream`, <= 80MB) with headers
   *         `X-File-Name`, `X-Profile-Name`, `X-Save-Profile` — analyzes via FFmpeg and deletes the temp file immediately.
   */
  app.post(
    '/api/cinestudio/viral-studio/analyze-video',
    viralAnalyzeLimiter,
    express.raw({
      type: ['video/*', 'application/octet-stream'],
      limit: MAX_ANALYZER_UPLOAD_BYTES,
    }),
    asyncHandler(async (req, res) => {
      req.setTimeout(95_000);
      res.setTimeout(95_000);

      const startedAt = Date.now();

      // Mode B: raw video upload
      if (Buffer.isBuffer(req.body)) {
        if (req.body.length < 1024) {
          res.status(400).json({ ok: false, error: 'El archivo de vídeo está vacío o corrupto.' });
          return;
        }
        if (req.body.length > MAX_ANALYZER_UPLOAD_BYTES) {
          res.status(413).json({
            ok: false,
            error: `El vídeo supera el límite de ${Math.round(MAX_ANALYZER_UPLOAD_BYTES / (1024 * 1024))} MB.`,
          });
          return;
        }
        const rawFileName = safeDecodeHeader(req.header('x-file-name'), 'referencia.mp4').slice(0, 120);
        const profileName = safeDecodeHeader(req.header('x-profile-name'), '').slice(0, 80);
        const shouldSave = req.header('x-save-profile') !== '0';

        try {
          const profile = await analyzeUploadedBufferToProfile({
            buffer: req.body,
            originalFileName: rawFileName,
            profileName: profileName || undefined,
          });
          const saved = shouldSave ? saveEditingProfile(profile) : profile;
          res.setHeader('Cache-Control', 'no-store');
          res.json({
            ok: true,
            profile: saved,
            elapsedMs: Date.now() - startedAt,
            savedProfiles: listSavedEditingProfiles(),
          });
        } catch (err) {
          res.status(422).json({
            ok: false,
            error: err instanceof Error ? err.message : 'No se pudo analizar el vídeo con FFmpeg.',
          });
        }
        return;
      }

      // Mode A: analyze existing rendered CineStudio MP4 by projectId + fileKey
      const body = req.body as {
        projectId?: unknown;
        fileKey?: unknown;
        profileName?: unknown;
        save?: unknown;
      } | undefined;
      const projectId = String(body?.projectId || '').trim();
      const fileKey = String(body?.fileKey || '').trim();
      if (!isValidCineStudioProjectId(projectId) || !isAllowedCineStudioFileKey(fileKey)) {
        res.status(400).json({
          ok: false,
          error: 'Envía un archivo de vídeo binario (Content-Type: video/mp4) o un projectId + fileKey válido.',
        });
        return;
      }
      const safePath = resolveSafeProjectFilePath(projectId, fileKey);
      if (!safePath || !fs.existsSync(safePath)) {
        res.status(404).json({ ok: false, error: 'Archivo MP4 del proyecto no encontrado.' });
        return;
      }
      const profileName =
        typeof body?.profileName === 'string' && body.profileName.trim()
          ? body.profileName.trim().slice(0, 80)
          : `Proyecto ${fileKey.replace(/\.mp4$/i, '')}`;
      const shouldSave = body?.save !== false;

      try {
        const profile = await analyzeVideoFileToProfile({
          filePath: safePath,
          profileName,
          sourceKind: 'project_output',
          sourceFileName: `${projectId}/${fileKey}`,
        });
        const saved = shouldSave ? saveEditingProfile(profile) : profile;
        res.setHeader('Cache-Control', 'no-store');
        res.json({
          ok: true,
          profile: saved,
          elapsedMs: Date.now() - startedAt,
          savedProfiles: listSavedEditingProfiles(),
        });
      } catch (err) {
        res.status(422).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Error analizando el MP4 del proyecto.',
        });
      }
    })
  );

  /**
   * GET /api/cinestudio/viral-studio/performance
   * Returns all persisted published video metrics + aggregated real insights.
   */
  app.get(
    '/api/cinestudio/viral-studio/performance',
    asyncHandler(async (_req, res) => {
      const report = getPerformanceReport();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, ...report });
    })
  );

  /**
   * POST /api/cinestudio/viral-studio/performance
   * Adds or updates a real published video performance entry.
   */
  app.post(
    '/api/cinestudio/viral-studio/performance',
    viralWriteLimiter,
    asyncHandler(async (req, res) => {
      const body = req.body as Record<string, unknown> | undefined;
      const movieTitle = String(body?.movieTitle || body?.title || '').trim();
      if (!body || typeof body !== 'object' || !movieTitle) {
        res.status(400).json({ ok: false, error: 'Se requiere al menos el título de la película o vídeo.' });
        return;
      }
      const saved = upsertPerformanceEntry({
        ...body,
        movieTitle,
      });
      const report = getPerformanceReport();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, entry: saved.entry, ...report });
    })
  );

  /**
   * POST /api/cinestudio/viral-studio/performance/import
   * Bulk imports entries from JSON array or CSV text exported by the user from TikTok/Studio analytics.
   */
  app.post(
    '/api/cinestudio/viral-studio/performance/import',
    viralWriteLimiter,
    asyncHandler(async (req, res) => {
      let entries: Array<Record<string, unknown>> = [];
      if (Array.isArray(req.body?.entries)) {
        entries = req.body.entries.filter(
          (item: unknown): item is Record<string, unknown> =>
            Boolean(item && typeof item === 'object' && !Array.isArray(item))
        );
      } else if (typeof req.body?.csvText === 'string' && req.body.csvText.trim()) {
        const lines = req.body.csvText
          .split(/\r?\n/)
          .map((l: string) => l.trim())
          .filter(Boolean);
        if (lines.length >= 2) {
          const headers = lines[0].split(',').map((h: string) => h.trim().toLowerCase());
          for (let i = 1; i < Math.min(lines.length, 201); i += 1) {
            const cols = lines[i].split(',').map((c: string) => c.trim().replace(/^"|"$/g, ''));
            const getCol = (...names: string[]) => {
              for (const n of names) {
                const idx = headers.indexOf(n);
                if (idx >= 0 && cols[idx] !== undefined) return cols[idx];
              }
              return '';
            };
            const movieTitle = getCol('movietitle', 'pelicula', 'película', 'title', 'titulo', 'título', 'video');
            if (!movieTitle) continue;
            entries.push({
              movieTitle,
              platform:
                getCol('platform', 'plataforma').toLowerCase() === 'reels'
                  ? 'reels'
                  : getCol('platform', 'plataforma').toLowerCase() === 'shorts'
                    ? 'shorts'
                    : 'tiktok',
              formatType:
                getCol('formattype', 'formato').toLowerCase().includes('clip')
                  ? 'viral_clip'
                  : 'recap_part',
              publishedAt: getCol('publishedat', 'fecha', 'date') || new Date().toISOString(),
              durationSec: Number(getCol('durationsec', 'duracion', 'duration') || 55),
              editingProfileId: getCol('editingprofileid', 'perfil', 'profile') || 'viral_fast',
              captionPreset: getCol('captionpreset', 'subtitulos', 'caption') || 'viral_karaoke',
              hookText: getCol('hooktext', 'gancho', 'hook'),
              views: Number(getCol('views', 'visualizaciones', 'vistas') || 0),
              likes: Number(getCol('likes', 'me gusta') || 0),
              comments: Number(getCol('comments', 'comentarios') || 0),
              shares: Number(getCol('shares', 'compartidos') || 0),
              saves: Number(getCol('saves', 'guardados') || 0),
              avgWatchTimeSec: Number(getCol('avgwatchtimesec', 'tiempo_medio', 'avg_watch') || 0),
              completionRatePct: Number(getCol('completionratepct', 'finalizacion', 'completion') || 0),
              followersGained: Number(getCol('followersgained', 'seguidores', 'followers') || 0),
              hashtags: getCol('hashtags').split(/\s+/).filter(Boolean),
            });
          }
        }
      }

      if (entries.length === 0) {
        res.status(400).json({
          ok: false,
          error: 'No se encontraron registros válidos para importar (JSON o CSV con encabezados).',
        });
        return;
      }

      const result = bulkImportPerformanceEntries(entries);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        importedCount: result.importedCount,
        entries: result.entries,
        insights: result.insights,
      });
    })
  );

  /**
   * DELETE /api/cinestudio/viral-studio/performance/:id
   */
  app.delete(
    '/api/cinestudio/viral-studio/performance/:id',
    viralWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!id || id.length > 64) {
        res.status(400).json({ ok: false, error: 'ID de registro inválido.' });
        return;
      }
      const result = deletePerformanceEntry(id);
      if (!result.deleted) {
        res.status(404).json({ ok: false, error: 'Registro no encontrado.' });
        return;
      }
      const report = getPerformanceReport();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, ...report });
    })
  );

  /**
   * GET /api/cinestudio/viral-studio/repo-audit
   * Returns the live-verified GitHub reference repositories audit (licenses, activity, integration status).
   */
  app.get('/api/cinestudio/viral-studio/repo-audit', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json({
      ok: true,
      auditedAt: '2026-12-24',
      repositories: AUDITED_REFERENCE_REPOS,
    });
  });
}
