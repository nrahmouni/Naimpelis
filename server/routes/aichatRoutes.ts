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
import type { AiChatAttachment } from '../../shared/aichat.ts';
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
    suggestions: ['auto', 'nvidia', 'groq', 'cloudflare', 'ovhcloud'],
  };
  assertNoSecretLeak(payload);
  res.status(status >= 400 && status < 600 ? status : 502).json(payload);
}

function writeSse(res: express.Response, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export function registerAiChatRoutes(app: express.Express): void {
  const chatLimiter = createSlidingWindowRateLimiter({
    maxRequests: 40,
    windowMs: 60_000,
    keyPrefix: 'aichat',
  });
  const healthLimiter = createSlidingWindowRateLimiter({
    maxRequests: 120,
    windowMs: 60_000,
    keyPrefix: 'aichat-health',
  });

  app.get('/api/aichat/models', requireLocalAuth, healthLimiter, async (req: AuthenticatedRequest, res) => {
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

  app.get('/api/aichat/health', requireLocalAuth, healthLimiter, async (req: AuthenticatedRequest, res) => {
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

  app.post('/api/aichat/chat', requireLocalAuth, chatLimiter, async (req: AuthenticatedRequest, res) => {
    if (!requireAiChatOwner(req, res)) return;
    const body = (req.body || {}) as Record<string, unknown>;
    const deepReasoning = body.deepReasoning === true;
    const wantsStream = body.stream === true || deepReasoning || String(req.headers.accept || '').includes('text/event-stream');
    const request = {
      provider: typeof body.provider === 'string' ? body.provider : 'auto',
      model: typeof body.model === 'string' ? body.model : undefined,
      messages: readMessages(body.messages),
      systemPrompt: typeof body.systemPrompt === 'string' ? body.systemPrompt : undefined,
      temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
      maxTokens: typeof body.maxTokens === 'number' ? body.maxTokens : undefined,
      imageDataUrl: typeof body.imageDataUrl === 'string' ? body.imageDataUrl : undefined,
      attachments: Array.isArray(body.attachments) ? (body.attachments as AiChatAttachment[]) : undefined,
      includeCatalogContext: body.includeCatalogContext === true,
      webSearch: body.webSearch === true,
      deepReasoning,
      autoFallback: body.autoFallback === true,
    };

    if (wantsStream) {
      const upstreamAbort = new AbortController();
      let responseFinished = false;
      const onClientGone = () => {
        if (!responseFinished) upstreamAbort.abort();
      };
      res.on('finish', () => {
        responseFinished = true;
      });
      req.on('aborted', onClientGone);
      req.on('close', () => {
        if (req.aborted) onClientGone();
      });
      res.on('close', onClientGone);
      let heartbeat: ReturnType<typeof setInterval> | null = null;
      try {
        const opened = await openAiChatStream({ ...request, stream: true, signal: upstreamAbort.signal });
        res.status(200);
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        if (typeof res.flushHeaders === 'function') res.flushHeaders();
        writeSse(res, 'meta', {
          providerUsed: opened.target.providerId,
          modelUsed: opened.target.modelId,
          fallbackChain: opened.fallbackChain,
        });
        if (opened.webSources.length) {
          writeSse(res, 'sources', { webSources: opened.webSources });
        }
        heartbeat = setInterval(() => {
          if (!res.writableEnded) res.write(': ping\n\n');
        }, 10_000);
        const reader = opened.body.getReader();
        const decoder = new TextDecoder();
        try {
          while (true) {
            if (upstreamAbort.signal.aborted) break;
            const { done, value } = await reader.read();
            if (done) break;
            if (value) res.write(decoder.decode(value, { stream: true }));
          }
          if (!upstreamAbort.signal.aborted) writeSse(res, 'done', {});
        } catch (streamError) {
          if (!upstreamAbort.signal.aborted) {
            writeSse(res, 'error', {
              error: publicErrorMessage(streamError, 'El stream se interrumpió.'),
              retryWithAuto: true,
            });
          }
        }
        res.end();
      } catch (error) {
        if (!res.headersSent) sendAiChatError(res, error);
        else {
          writeSse(res, 'error', {
            error: publicErrorMessage(error),
            retryWithAuto: error instanceof AiChatError ? error.retryWithAuto : true,
            fallbackChain: error instanceof AiChatError ? error.fallbackChain : [],
          });
          res.end();
        }
      } finally {
        if (heartbeat) clearInterval(heartbeat);
        req.off('aborted', onClientGone);
        res.off('close', onClientGone);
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

  app.post('/api/aichat/compare', requireLocalAuth, chatLimiter, async (req: AuthenticatedRequest, res) => {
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
        attachments: Array.isArray(body.attachments) ? (body.attachments as AiChatAttachment[]) : undefined,
        includeCatalogContext: body.includeCatalogContext === true,
        webSearch: body.webSearch === true,
        deepReasoning: body.deepReasoning === true,
        targets,
      });
      const payload = { ok: true, ...result };
      assertNoSecretLeak(payload);
      res.json(payload);
    } catch (error) {
      sendAiChatError(res, error);
    }
  });

  app.post('/api/aichat/kaggle/:action', requireLocalAuth, chatLimiter, async (req: AuthenticatedRequest, res) => {
    if (!requireAiChatOwner(req, res)) return;
    const action = String(req.params.action || '');
    if (action !== 'start' && action !== 'stop') {
      res.status(400).json({ ok: false, error: 'Acción Kaggle no válida.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    try {
      const result = await controlKaggleBridge(action, {
        model: typeof body.model === 'string' ? body.model : undefined,
        confirmRestart: body.confirmRestart === true,
      });
      if (result.needsConfirmation) {
        res.status(409).json({ ...result, ok: false, error: result.detail });
        return;
      }
      const payload = { ...result, ok: true };
      assertNoSecretLeak(payload);
      res.json(payload);
    } catch (error) {
      sendAiChatError(res, error);
    }
  });
}
