import type express from 'express';

export function registerMagicCamRoutes(app: express.Express, _rootDir: string): void {
  app.get('/api/cam-party/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, activeSessions: 0 });
  });
}
