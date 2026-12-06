import type { Express, Request, Response } from 'express';
import { createRiffanMix, getRiffanMix, listFeaturedRiffanMixes } from '../services/mixesStore.ts';
import { applyEdgeCacheHeaders } from '../middleware/errorHandler.ts';

export function registerMixesRoutes(app: Express): void {
  app.get('/api/mixes', (_req: Request, res: Response) => {
    applyEdgeCacheHeaders(res, 60, 30, 120);
    res.json({ success: true, mixes: listFeaturedRiffanMixes() });
  });

  app.get('/api/mixes/:id', async (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ success: false, error: 'Missing mix ID' });

    const mix = await getRiffanMix(id);
    if (!mix) return res.status(404).json({ success: false, error: 'Mix not found' });

    applyEdgeCacheHeaders(res, 60, 20, 180);
    res.json({ success: true, mix });
  });

  app.post('/api/mixes', async (req: Request, res: Response) => {
    try {
      const { title, description, author, items } = req.body || {};
      if (!title || typeof title !== 'string' || title.trim().length === 0) {
        return res.status(400).json({ success: false, error: 'Title is required' });
      }

      const mix = await createRiffanMix({
        title,
        description,
        author,
        items: Array.isArray(items) ? items : [],
      });

      res.status(201).json({ success: true, mix });
    } catch {
      res.status(500).json({ success: false, error: 'Failed to create mix' });
    }
  });
}
