import type express from 'express';
import { searchMusicCatalog } from '../services/riffanMusicService.ts';

export function registerMusicRoutes(app: express.Express): void {
  app.get('/api/music/search', async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 120);
    const kind = String(req.query.type || 'all').trim().toLowerCase() as
      | 'all'
      | 'track'
      | 'artist'
      | 'album'
      | 'playlist';
    if (!q) {
      return res.json({ ok: true, tracks: [], artists: [], albums: [], playlists: [] });
    }
    const result = await searchMusicCatalog(q, kind);
    return res.json({ ok: true, ...result });
  });

  app.post('/api/music/match-tracks', async (req, res) => {
    const rawItems = Array.isArray(req.body?.tracks) ? req.body.tracks.slice(0, 25) : [];
    const matched = await Promise.all(
      rawItems.map(async (entry: { title?: string; artist?: string }) => {
        const query = `${String(entry?.title || '').trim()} ${String(entry?.artist || '').trim()}`.trim();
        if (!query) return null;
        const hit = await searchMusicCatalog(query, 'track');
        return hit.tracks[0] || null;
      })
    );
    return res.json({ ok: true, matched: matched.filter(Boolean) });
  });

  app.get('/api/music/stream-proxy', (req, res) => {
    const target = String(req.query.url || '').trim();
    if (!/^https?:\/\//i.test(target)) {
      return res.status(400).json({ ok: false, error: 'Missing stream url' });
    }
    return res.redirect(302, target);
  });
}
