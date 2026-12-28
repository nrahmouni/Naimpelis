import type express from 'express';
import { createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';
import {
  generateWorld2CodeScene,
  listWorld2CodeCatalog,
  listWorld2CodeCodeFiles,
  readWorld2CodeCodeFile,
  readWorld2CodePrompts,
} from '../services/world2codeStudio.ts';
import { publicErrorMessage } from '../services/aichat/aichatSecrets.ts';

function sendError(res: express.Response, error: unknown): void {
  const status = Number((error as { status?: number })?.status) || 500;
  res.status(status >= 400 && status < 600 ? status : 500).json({
    ok: false,
    error: publicErrorMessage(error, 'No se pudo completar la solicitud de World2Code.'),
  });
}

export function registerWorld2CodeRoutes(app: express.Express): void {
  const readLimiter = createSlidingWindowRateLimiter({
    maxRequests: 120,
    windowMs: 60_000,
    keyPrefix: 'world2code-read',
  });
  const generateLimiter = createSlidingWindowRateLimiter({
    maxRequests: 12,
    windowMs: 60_000,
    keyPrefix: 'world2code-generate',
  });

  app.get('/api/world2code/catalog', readLimiter, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, ...listWorld2CodeCatalog() });
  });

  app.get('/api/world2code/worlds/:id/prompts', readLimiter, (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, prompts: readWorld2CodePrompts(String(req.params.id || '')) });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.get('/api/world2code/worlds/:id/code', readLimiter, (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const files = listWorld2CodeCodeFiles(String(req.params.id || '')).map((file) => ({
        path: file.path,
        bytes: file.bytes,
        truncated: file.truncated,
      }));
      res.json({ ok: true, files });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.get('/api/world2code/worlds/:id/code-file', readLimiter, (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const file = readWorld2CodeCodeFile(String(req.params.id || ''), String(req.query.path || ''));
      res.json({ ok: true, file });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post('/api/world2code/generate', generateLimiter, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = await generateWorld2CodeScene({
        prompt: typeof body.prompt === 'string' ? body.prompt : '',
        existingHtml: typeof body.existingHtml === 'string' ? body.existingHtml : undefined,
        mode: body.mode === 'edit' ? 'edit' : 'create',
      });
      res.json({ ok: true, ...result });
    } catch (error) {
      sendError(res, error);
    }
  });
}
