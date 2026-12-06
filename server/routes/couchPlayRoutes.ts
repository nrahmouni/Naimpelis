import type express from 'express';

export function registerCouchPlayRoutes(app: express.Express): void {
  app.get('/api/couch-play/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, ready: true });
  });
}
