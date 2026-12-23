/**
 * @module server/routes/screenplayRoutes
 * @description REST routes for CineStudio Pro Screenplay Intelligence Engine.
 * Handles multi-provider search, cancellation, safe download/selection,
 * manual multi-format import, deterministic SRT alignment, and scene preview.
 */

import express from 'express';
import type { ScreenplayCandidate, ScreenplayMovieQuery } from '../../shared/screenplayTypes.ts';
import { asyncHandler, createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';
import { buildSceneContextArtifacts } from '../services/screenplay/screenplayAligner.ts';
import { MAX_SCREENPLAY_FILE_BYTES } from '../services/screenplay/screenplayParser.ts';
import {
  alignAndCacheScreenplayDoc,
  buildScreenplayMovieKey,
  cancelScreenplaySearch,
  getCachedScreenplayDoc,
  getScreenplaySearchStatus,
  isValidScreenplayDocId,
  listCachedScreenplaysForMovie,
  processScreenplayBuffer,
  searchScreenplays,
  selectAndFetchScreenplayCandidate,
  toScreenplaySummary,
} from '../services/screenplay/screenplayService.ts';

const screenplayWriteLimiter = createSlidingWindowRateLimiter({
  maxRequests: 40,
  windowMs: 60_000,
  keyPrefix: 'screenplay-write',
});

function parseQueryFromBody(body: Record<string, unknown>): ScreenplayMovieQuery {
  const altRaw = Array.isArray(body.alternativeTitles)
    ? body.alternativeTitles.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 8)
    : undefined;
  return {
    title: String(body.title || '').trim().slice(0, 180),
    ...(typeof body.originalTitle === 'string' && body.originalTitle.trim()
      ? { originalTitle: body.originalTitle.trim().slice(0, 180) }
      : {}),
    ...(typeof body.translatedTitle === 'string' && body.translatedTitle.trim()
      ? { translatedTitle: body.translatedTitle.trim().slice(0, 180) }
      : {}),
    ...(body.year !== undefined && String(body.year).trim()
      ? { year: String(body.year).trim().slice(0, 8) }
      : {}),
    ...(body.tmdbId !== undefined && String(body.tmdbId).trim()
      ? { tmdbId: String(body.tmdbId).trim().slice(0, 24) }
      : {}),
    ...(typeof body.imdbId === 'string' && body.imdbId.trim()
      ? { imdbId: body.imdbId.trim().slice(0, 24) }
      : {}),
    ...(typeof body.director === 'string' && body.director.trim()
      ? { director: body.director.trim().slice(0, 120) }
      : {}),
    ...(typeof body.writer === 'string' && body.writer.trim()
      ? { writer: body.writer.trim().slice(0, 120) }
      : {}),
    ...(altRaw && altRaw.length > 0 ? { alternativeTitles: altRaw } : {}),
    ...(typeof body.preferredLang === 'string' && body.preferredLang.trim()
      ? { preferredLang: body.preferredLang.trim().slice(0, 10) }
      : {}),
  };
}

export function registerScreenplayRoutes(app: express.Application): void {
  app.post(
    '/api/cinestudio/screenplay/search',
    screenplayWriteLimiter,
    asyncHandler(async (req, res) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const query = parseQueryFromBody(body);
      if (!query.title && !query.originalTitle) {
        res.status(400).json({ ok: false, error: 'El título de la película es obligatorio.' });
        return;
      }
      const searchId =
        typeof body.searchId === 'string' && /^[a-zA-Z0-9_-]{4,48}$/.test(body.searchId.trim())
          ? body.searchId.trim()
          : undefined;
      const forceRefresh = body.forceRefresh === true;
      req.setTimeout(35_000);
      res.setTimeout(35_000);
      try {
        const result = await searchScreenplays({
          query,
          searchId,
          forceRefresh,
          timeoutMs: 6_500,
          maxConcurrency: 3,
        });
        const cachedDocs = listCachedScreenplaysForMovie(result.movieKey);
        res.setHeader('Cache-Control', 'no-store');
        res.json({ ok: true, success: true, result, cachedDocs });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error buscando guiones.';
        res.status(502).json({ ok: false, error: msg });
      }
    })
  );

  app.post(
    '/api/cinestudio/screenplay/search/:searchId/cancel',
    asyncHandler(async (req, res) => {
      const searchId = String(req.params.searchId || '').trim();
      const cancelled = cancelScreenplaySearch(searchId);
      res.json({ ok: true, success: true, cancelled });
    })
  );

  app.get(
    '/api/cinestudio/screenplay/search/:searchId/status',
    asyncHandler(async (req, res) => {
      const searchId = String(req.params.searchId || '').trim();
      const status = getScreenplaySearchStatus(searchId);
      if (!status) {
        res.status(404).json({ ok: false, error: 'Búsqueda no encontrada.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, success: true, status });
    })
  );

  app.get(
    '/api/cinestudio/screenplay/cache',
    asyncHandler(async (req, res) => {
      const query = parseQueryFromBody({
        title: req.query.title,
        originalTitle: req.query.originalTitle,
        year: req.query.year,
        tmdbId: req.query.tmdbId,
        imdbId: req.query.imdbId,
      });
      const movieKey = buildScreenplayMovieKey(query);
      const docs = listCachedScreenplaysForMovie(movieKey);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, success: true, movieKey, docs });
    })
  );

  app.post(
    '/api/cinestudio/screenplay/select',
    screenplayWriteLimiter,
    asyncHandler(async (req, res) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const query = parseQueryFromBody(body);
      const candidate = body.candidate as ScreenplayCandidate | undefined;
      if (!candidate || typeof candidate !== 'object' || !candidate.sourceUrl || !candidate.providerId) {
        res.status(400).json({ ok: false, error: 'Candidato de guion inválido.' });
        return;
      }
      if (!query.title) query.title = String(candidate.title || 'Película').trim();
      req.setTimeout(30_000);
      res.setTimeout(30_000);
      try {
        const doc = await selectAndFetchScreenplayCandidate({
          candidate,
          query,
          allowLocalOcr: body.allowLocalOcr === true,
        });
        res.setHeader('Cache-Control', 'no-store');
        res.json({
          ok: true,
          success: true,
          doc: toScreenplaySummary(doc),
          previewMarkdown: doc.cleanMarkdown.slice(0, 24_000),
          characters: doc.characters.slice(0, 40),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo descargar/procesar el guion.';
        res.status(422).json({ ok: false, error: msg });
      }
    })
  );

  app.post(
    '/api/cinestudio/screenplay/import',
    screenplayWriteLimiter,
    express.json({ limit: '25mb' }),
    asyncHandler(async (req, res) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const query = parseQueryFromBody(body);
      if (!query.title && !query.originalTitle) {
        res.status(400).json({ ok: false, error: 'El título de la película es obligatorio.' });
        return;
      }
      const fileName = String(body.fileName || 'guion_manual.txt').trim().slice(0, 140);
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.slice(0, 100) : undefined;
      const author = typeof body.author === 'string' ? body.author.trim().slice(0, 120) : undefined;
      const contentBase64 = typeof body.contentBase64 === 'string' ? body.contentBase64 : '';
      const rawText = typeof body.text === 'string' ? body.text : '';

      let buffer: Buffer;
      if (contentBase64) {
        buffer = Buffer.from(contentBase64, 'base64');
      } else if (rawText.trim()) {
        buffer = Buffer.from(rawText, 'utf8');
      } else {
        res.status(400).json({ ok: false, error: 'Debes adjuntar un archivo o pegar el texto del guion.' });
        return;
      }
      if (buffer.length > MAX_SCREENPLAY_FILE_BYTES) {
        res.status(413).json({ ok: false, error: 'El archivo excede el límite máximo de 18 MB.' });
        return;
      }

      try {
        const doc = await processScreenplayBuffer({
          buffer,
          fileName,
          mimeType,
          query,
          providerId: 'manual',
          providerName: 'Importación manual',
          author,
          downloadAllowed: true,
          redistributionAllowed: false,
          licenseNote: 'Archivo importado manualmente por el usuario.',
          allowLocalOcr: body.allowLocalOcr === true,
        });
        res.setHeader('Cache-Control', 'no-store');
        res.status(201).json({
          ok: true,
          success: true,
          doc: toScreenplaySummary(doc),
          previewMarkdown: doc.cleanMarkdown.slice(0, 24_000),
          characters: doc.characters.slice(0, 40),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo procesar el guion importado.';
        res.status(422).json({ ok: false, error: msg });
      }
    })
  );

  app.post(
    '/api/cinestudio/screenplay/align',
    screenplayWriteLimiter,
    asyncHandler(async (req, res) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const docId = String(body.docId || '').trim();
      const srtText = typeof body.srtText === 'string' ? body.srtText : '';
      const bridgeSrtText = typeof body.bridgeSrtText === 'string' ? body.bridgeSrtText : undefined;
      const srtLanguage = typeof body.srtLanguage === 'string' ? body.srtLanguage : undefined;
      const durationMs =
        typeof body.durationMs === 'number' && Number.isFinite(body.durationMs)
          ? body.durationMs
          : undefined;
      const force = body.force === true;

      if (!isValidScreenplayDocId(docId)) {
        res.status(400).json({ ok: false, error: 'docId inválido.' });
        return;
      }
      if (srtText.length > 2 * 1024 * 1024) {
        res.status(413).json({ ok: false, error: 'El SRT excede el límite de 2 MB.' });
        return;
      }

      const doc = getCachedScreenplayDoc(docId);
      if (!doc) {
        res.status(404).json({ ok: false, error: 'Guion no encontrado en caché.' });
        return;
      }

      try {
        const alignment = alignAndCacheScreenplayDoc({
          docId,
          srtText,
          bridgeSrtText,
          srtLanguage,
          durationMs,
          force,
        });
        const context = buildSceneContextArtifacts({
          doc,
          alignment,
          srtText,
          hasVisualRefs: body.hasVisualRefs === true,
          hasResearchMetadata: true,
        });
        res.setHeader('Cache-Control', 'no-store');
        res.json({
          ok: true,
          success: true,
          alignment,
          sceneContext: context.sceneContext,
          characterIndex: context.characterIndex,
          qualityReport: context.qualityReport,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error sincronizando guion y SRT.';
        res.status(422).json({ ok: false, error: msg });
      }
    })
  );

  app.get(
    '/api/cinestudio/screenplay/:docId/preview',
    asyncHandler(async (req, res) => {
      const docId = String(req.params.docId || '').trim();
      if (!isValidScreenplayDocId(docId)) {
        res.status(400).json({ ok: false, error: 'docId inválido.' });
        return;
      }
      const doc = getCachedScreenplayDoc(docId);
      if (!doc) {
        res.status(404).json({ ok: false, error: 'Guion no encontrado.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        success: true,
        doc: toScreenplaySummary(doc),
        previewMarkdown: doc.cleanMarkdown.slice(0, 60_000),
        scenes: doc.scenes.slice(0, 120).map((s) => ({
          sceneId: s.sceneId,
          sceneNumber: s.sceneNumber,
          heading: s.heading,
          location: s.location,
          characters: s.characters,
          actionSummary: s.actionSummary,
          dialogueCount: s.dialogues.length,
          emotionalNotes: s.emotionalNotes,
          nonDialogueBeats: s.nonDialogueBeats,
        })),
        characters: doc.characters.slice(0, 60),
      });
    })
  );
}
