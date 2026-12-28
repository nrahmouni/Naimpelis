import type express from 'express';
import { isOwnerFullAccessEmail } from '../../src/shared/adminAccess.ts';
import { createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';
import { requireLocalAuth, type AuthenticatedRequest } from './authRoutes.ts';
import {
  controlKaggleBridge,
  executeAiChat,
  executeAiChatCompare,
  listAiChatModelsPayload,
  openAiChatStream,
  AiChatError,
  type AiChatMessage,
} from '../services/aichat/aichatRuntime.ts';
import { assertNoSecretLeak, publicErrorMessage } from '../services/aichat/aichatSecrets.ts';

function requireAiChatOwner(req: AuthenticatedRequest, res: express.Response): boolean {
  res.setHeader('Cache-Control', 'no-store');
  const email = req.authUser?.email?.trim().toLowerCase();
  if (!email || !isOwnerFullAccessEmail(email)) {
    res.status(403).json({ ok: false, error: 'AICHAT está reservado a las cuentas propietarias.' });
    return false;
  }
  return true;
}

function readMessages(raw: unknown): AiChatMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw as AiChatMessage[];
}

function sendAiChatError(res: express.Response, error: unknown): void {
  const status = error instanceof AiChatError ? error.status : 502;
  const payload = {
    ok: false,
    error: publicErrorMessage(error),
    retryWithAuto: error instanceof AiChatError ? error.retryWithAuto : true,
    fallbackChain: error instanceof AiChatError ? error.fallbackChain : [],
    suggestions: ['auto', 'nvidia', 'groq', 'cloudflare'],
  };
  assertNoSecretLeak(payload);
  res.status(status >= 400 && status < 600 ? status : 502).json(payload);
}

export function registerAiChatRoutes(app: express.Express): void {
  const limiter = createSlidingWindowRateLimiter({
    maxRequests: 40,
    windowMs: 60_000,
    keyPrefix: 'aichat',
  });

  app.get('/api/aichat/models', requireLocalAuth, limiter, async (req: AuthenticatedRequest, res) => {
    if (!requireAiChatOwner(req, res)) return;
    try {
      const payload = await listAiChatModelsPayload();
      const body = { ok: true, ...payload };
      assertNoSecretLeak(body);
      res.json(body);
    } catch (error) {
      sendAiChatError(res, error);
    }
  });

  app.get('/api/aichat/health', requireLocalAuth, limiter, async (req: AuthenticatedRequest, res) => {
    if (!requireAiChatOwner(req, res)) return;
    try {
      const payload = await listAiChatModelsPayload();
      const body = { ok: true, providers: payload.providers };
      assertNoSecretLeak(body);
      res.json(body);
    } catch (error) {
      sendAiChatError(res, error);
    }
  });

  app.post('/api/aichat/chat', requireLocalAuth, limiter, async (req: AuthenticatedRequest, res) => {
    if (!requireAiChatOwner(req, res)) return;
    const body = (req.body || {}) as Record<string, unknown>;
    const wantsStream = body.stream === true || String(req.headers.accept || '').includes('text/event-stream');
    const request = {
      provider: typeof body.provider === 'string' ? body.provider : 'auto',
      model: typeof body.model === 'string' ? body.model : undefined,
      messages: readMessages(body.messages),
      systemPrompt: typeof body.systemPrompt === 'string' ? body.systemPrompt : undefined,
      temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
      maxTokens: typeof body.maxTokens === 'number' ? body.maxTokens : undefined,
      imageDataUrl: typeof body.imageDataUrl === 'string' ? body.imageDataUrl : undefined,
      includeCatalogContext: body.includeCatalogContext === true,
    };

    if (wantsStream) {
      try {
        const opened = await openAiChatStream(request);
        res.status(200);
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Connection', 'keep-alive');
        res.write(`event: meta\ndata: ${JSON.stringify({
          providerUsed: opened.target.providerId,
          modelUsed: opened.target.modelId,
          fallbackChain: opened.fallbackChain,
        })}\n\n`);
        const reader = opened.body.getReader();
        const decoder = new TextDecoder();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          res.write(chunk);
        }
        res.write('event: done\ndata: {}\n\n');
        res.end();
      } catch (error) {
        if (!res.headersSent) sendAiChatError(res, error);
        else res.end();
      }
      return;
    }

    try {
      const result = await executeAiChat(request);
      const payload = { ok: true, ...result };
      assertNoSecretLeak(payload);
      res.json(payload);
    } catch (error) {
      sendAiChatError(res, error);
    }
  });

  app.post('/api/aichat/compare', requireLocalAuth, limiter, async (req: AuthenticatedRequest, res) => {
    if (!requireAiChatOwner(req, res)) return;
    const body = (req.body || {}) as Record<string, unknown>;
    const targets = Array.isArray(body.targets)
      ? body.targets
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const provider = String((item as { provider?: unknown }).provider || '');
          const model = typeof (item as { model?: unknown }).model === 'string' ? String((item as { model?: string }).model) : undefined;
          return provider ? { provider, model } : null;
        })
        .filter((item): item is { provider: string; model: string | undefined } => Boolean(item))
      : [];
    try {
      const result = await executeAiChatCompare({
        messages: readMessages(body.messages),
        systemPrompt: typeof body.systemPrompt === 'string' ? body.systemPrompt : undefined,
        temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
        maxTokens: typeof body.maxTokens === 'number' ? body.maxTokens : undefined,
        imageDataUrl: typeof body.imageDataUrl === 'string' ? body.imageDataUrl : undefined,
        includeCatalogContext: body.includeCatalogContext === true,
        targets,
      });
      const payload = { ok: true, ...result };
      assertNoSecretLeak(payload);
      res.json(payload);
    } catch (error) {
      sendAiChatError(res, error);
    }
  });

  app.post('/api/aichat/kaggle/:action', requireLocalAuth, limiter, async (req: AuthenticatedRequest, res) => {
    if (!requireAiChatOwner(req, res)) return;
    const action = String(req.params.action || '');
    if (action !== 'start' && action !== 'stop') {
      res.status(400).json({ ok: false, error: 'Acción Kaggle no válida.' });
      return;
    }
    try {
      const result = await controlKaggleBridge(action);
      const payload = { ...result, ok: true };
      assertNoSecretLeak(payload);
      res.json(payload);
    } catch (error) {
      sendAiChatError(res, error);
    }
  });
}
