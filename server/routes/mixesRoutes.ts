import type express from 'express';

export function registerMixesRoutes(app: express.Express): void {
  app.get('/api/mixes/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, active: true, stations: [] });
  });
}
