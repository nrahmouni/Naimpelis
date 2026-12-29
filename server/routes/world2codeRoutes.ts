import type express from 'express';
import { z } from 'zod';
import { isOwnerFullAccessEmail } from '../../src/shared/adminAccess.ts';
import { asyncHandler, createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';
import { requireLocalAuth, type AuthenticatedRequest } from './authRoutes.ts';
import {
  World2CodeStudioError,
  generateWorld2CodeScene,
  listWorld2CodeCatalog,
  listWorld2CodeCodeFiles,
  readWorld2CodeCodeFile,
  readWorld2CodePrompts,
} from '../services/world2codeStudio.ts';
import { publicErrorMessage } from '../services/aichat/aichatSecrets.ts';

const demoIdSchema = z.object({
  id: z.string().trim().min(1).max(64),
});

const codeFileQuerySchema = z.object({
  path: z.string().trim().min(1).max(512),
});

const MAX_EXISTING_HTML_LENGTH = 120_000;

const generateBodySchema = z.object({
  prompt: z.string().trim().min(4).max(4000),
  existingHtml: z.string().optional(),
  mode: z.enum(['create', 'edit']).optional(),
});

function parseDemoId(raw: unknown): string {
  const parsed = demoIdSchema.safeParse({ id: String(raw || '') });
  if (!parsed.success) {
    throw new World2CodeStudioError(400, 'Identificador de mundo no válido.');
  }
  return parsed.data.id;
}

function sendError(res: express.Response, error: unknown): void {
  if (res.writableEnded) return;
  if (res.headersSent) {
    // Headers were already flushed but the body was not fully written; tear down the
    // connection instead of leaving the client waiting on a half-sent response.
    res.destroy?.();
    return;
  }
  const status =
    error instanceof World2CodeStudioError
      ? error.status
      : Number((error as { status?: number })?.status) || 500;
  const safeStatus = status === 499 ? 499 : status >= 400 && status < 600 ? status : 500;
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.status(safeStatus).json({
      ok: false,
      error: publicErrorMessage(error, 'No se pudo completar la solicitud de World2Code.'),
    });
  } catch {
    // The connection may already be gone; nothing else to do.
  }
}

function requireWorld2CodeOwner(req: AuthenticatedRequest, res: express.Response): boolean {
  const email = req.authUser?.email?.trim().toLowerCase();
  if (!email || !isOwnerFullAccessEmail(email)) {
    res.status(403).json({ ok: false, error: 'World2Code está reservado a las cuentas propietarias.' });
    return false;
  }
  return true;
}

export function registerWorld2CodeRoutes(app: express.Express): void {
  const readLimiter = createSlidingWindowRateLimiter({
    maxRequests: 240,
    windowMs: 60_000,
    keyPrefix: 'world2code-read',
  });
  const generateLimiter = createSlidingWindowRateLimiter({
    maxRequests: 12,
    windowMs: 60_000,
    keyPrefix: 'world2code-generate',
  });

  app.get('/api/world2code/catalog', readLimiter, (_req, res) => {
    // Catalog data is pinned to the vendored upstream commit, so it is safe to cache briefly.
    res.setHeader('Cache-Control', 'public, max-age=600');
    res.json({ ok: true, ...listWorld2CodeCatalog() });
  });

  app.get('/api/world2code/worlds/:id/prompts', readLimiter, (req, res) => {
    try {
      const id = parseDemoId(req.params.id);
      const prompts = readWorld2CodePrompts(id);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json({ ok: true, prompts });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.get('/api/world2code/worlds/:id/code', readLimiter, (req, res) => {
    try {
      const id = parseDemoId(req.params.id);
      const files = listWorld2CodeCodeFiles(id).map((file) => ({
        path: file.path,
        bytes: file.bytes,
        truncated: file.truncated,
      }));
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json({ ok: true, files });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.get('/api/world2code/worlds/:id/code-file', readLimiter, (req, res) => {
    try {
      const id = parseDemoId(req.params.id);
      const parsedQuery = codeFileQuerySchema.safeParse({ path: req.query.path });
      if (!parsedQuery.success) {
        throw new World2CodeStudioError(400, 'Archivo no válido');
      }
      const file = readWorld2CodeCodeFile(id, parsedQuery.data.path);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json({ ok: true, file });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post(
    '/api/world2code/generate',
    requireLocalAuth,
    generateLimiter,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!requireWorld2CodeOwner(req, res)) return;

      const parsedBody = generateBodySchema.safeParse(req.body || {});
      if (!parsedBody.success) {
        const issue = parsedBody.error.issues[0];
        const message =
          issue?.path?.[0] === 'prompt'
            ? 'Describe el mundo 3D con al menos 4 caracteres (máximo 4000).'
            : 'Datos de generación no válidos.';
        res.status(400).json({ ok: false, error: message });
        return;
      }

      const body = parsedBody.data;
      if (
        body.existingHtml !== undefined &&
        body.existingHtml.length > MAX_EXISTING_HTML_LENGTH
      ) {
        res.status(400).json({ ok: false, error: 'El código actual supera el tamaño permitido.' });
        return;
      }

      const controller = new AbortController();
      let completed = false;
      let clientGone = false;
      const onDone = () => {
        if (completed) return;
        clientGone = true;
        controller.abort();
      };
      const onReqClose = () => {
        if (!res.writableEnded) onDone();
      };
      res.on('finish', onDone);
      res.on('close', onReqClose);

      try {
        const result = await generateWorld2CodeScene({
          prompt: body.prompt,
          existingHtml: body.existingHtml,
          mode: body.mode,
          signal: controller.signal,
        });
        completed = true;
        if (clientGone || res.writableEnded || res.headersSent) return;
        res.json({ ok: true, ...result });
      } catch (error) {
        completed = true;
        if (!clientGone) sendError(res, error);
      } finally {
        res.off('finish', onDone);
        res.off('close', onReqClose);
      }
    })
  );
}
