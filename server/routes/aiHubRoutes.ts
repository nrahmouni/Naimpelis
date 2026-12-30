/**
 * @module server/routes/aiHubRoutes
 * Exposes the unified multi-AI gateway inside RiffanTV (/api/ai-hub/*)
 * for fast assistant chat, semantic catalog reranking, vision QA,
 * FLUX 3 poster generation, TRELLIS 3D, Cosmos 3 Nano, and safety gates.
 */
import type express from 'express';
import {
  evaluateActionSafety,
  generateFlux3Image,
  generateTrellis3D,
  getAiHubCatalog,
  getAiHubHealth,
  invokeCosmos3Nano,
  rerankCatalogPassages,
  routeAiChat,
  type AiChatTask,
} from '../services/riffanAiHubService.ts';

const VALID_CHAT_TASKS = new Set<AiChatTask>(['fast', 'code', 'orchestrator', 'vision']);

export function registerAiHubRoutes(app: express.Application): void {
  app.get('/api/ai-hub/health', async (_req, res) => {
    try {
      const data = await getAiHubHealth();
      res.json(data);
    } catch (err) {
      res.status(503).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/ai-hub/catalog', async (_req, res) => {
    try {
      const data = await getAiHubCatalog();
      res.json(data);
    } catch (err) {
      res.status(503).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/ai-hub/chat', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const rawTask = String(body.task || 'fast').toLowerCase() as AiChatTask;
      const task: AiChatTask = VALID_CHAT_TASKS.has(rawTask) ? rawTask : 'fast';
      const data = await routeAiChat({
        task,
        prompt: typeof body.prompt === 'string' ? body.prompt : undefined,
        messages: Array.isArray(body.messages) ? body.messages : undefined,
        maxTokens: typeof body.max_tokens === 'number' ? body.max_tokens : undefined,
        temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
        enableThinking: Boolean(body.enable_thinking),
      });
      res.status(data.ok ? 200 : 502).json(data);
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/ai-hub/rerank', async (req, res) => {
    try {
      const { query, passages } = (req.body || {}) as { query?: string; passages?: string[] };
      if (!query || !Array.isArray(passages) || passages.length === 0) {
        res.status(400).json({ ok: false, error: 'query_and_passages_required' });
        return;
      }
      const data = await rerankCatalogPassages(query, passages.slice(0, 50));
      res.status(data.ok ? 200 : 502).json(data);
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/ai-hub/safety', async (req, res) => {
    try {
      const { state, questions } = (req.body || {}) as {
        state?: string;
        questions?: Record<string, unknown>;
      };
      if (!state) {
        res.status(400).json({ ok: false, error: 'state_required' });
        return;
      }
      const data = await evaluateActionSafety(state, questions);
      res.status(data.ok ? 200 : 502).json(data);
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/ai-hub/image', async (req, res) => {
    try {
      const { prompt, width, height, steps } = (req.body || {}) as {
        prompt?: string;
        width?: number;
        height?: number;
        steps?: number;
      };
      if (!prompt) {
        res.status(400).json({ ok: false, error: 'prompt_required' });
        return;
      }
      const data = await generateFlux3Image({ prompt, width, height, steps });
      res.status(data.ok ? 200 : 502).json(data);
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/ai-hub/3d', async (req, res) => {
    try {
      const { image } = (req.body || {}) as { image?: string };
      if (!image) {
        res.status(400).json({ ok: false, error: 'image_data_uri_required' });
        return;
      }
      const data = await generateTrellis3D(image);
      res.status(data.ok ? 200 : 502).json(data);
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/ai-hub/cosmos', async (req, res) => {
    try {
      const { prompt } = (req.body || {}) as { prompt?: string };
      if (!prompt) {
        res.status(400).json({ ok: false, error: 'prompt_required' });
        return;
      }
      const data = await invokeCosmos3Nano(prompt);
      res.status(data.ok ? 200 : 502).json(data);
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });
}
