import type express from 'express';

export function registerFlemishTtsRoutes(app: express.Express): void {
  app.get('/api/tts/flemish/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, supported: true });
  });
}
