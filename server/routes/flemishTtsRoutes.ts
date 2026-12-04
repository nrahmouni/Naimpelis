import type { Express, Request, Response } from 'express';

const MAX_CACHE_ENTRIES = 250;
const ttsCache = new Map<string, Buffer>();

function sanitizeTtsText(raw: unknown): string {
  return String(raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s.,!?'"()\-+:]/gu, '')
    .trim()
    .slice(0, 160);
}

export function registerFlemishTtsRoutes(app: Express): void {
  app.get('/api/tts/flemish', async (req: Request, res: Response) => {
    try {
      const text = sanitizeTtsText(req.query.text);
      if (!text) {
        return res.status(400).json({ error: 'Missing text' });
      }
      const slow = String(req.query.slow || '') === '1' || String(req.query.slow || '') === 'true';
      const langParam = String(req.query.lang || 'nl').toLowerCase();
      const tl = langParam === 'es' ? 'es' : 'nl';
      const cacheKey = `${tl}:${slow ? 'slow' : 'norm'}:${text.toLowerCase()}`;

      const cached = ttsCache.get(cacheKey);
      if (cached && cached.length > 100) {
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('Content-Length', String(cached.length));
        return res.status(200).send(cached);
      }

      const speedParam = slow ? '&ttsspeed=0.5' : '&ttsspeed=1';
      const upstreamUrl =
        `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(tl)}` +
        `${speedParam}&q=${encodeURIComponent(text)}`;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6500);
      const upstream = await fetch(upstreamUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) AppleWebKit/537.36',
          Referer: 'https://translate.google.com/',
        },
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!upstream.ok) {
        return res.status(502).json({ error: 'TTS upstream unavailable' });
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length < 100) {
        return res.status(502).json({ error: 'Empty TTS audio' });
      }

      if (ttsCache.size >= MAX_CACHE_ENTRIES) {
        const firstKey = ttsCache.keys().next().value;
        if (firstKey) ttsCache.delete(firstKey);
      }
      ttsCache.set(cacheKey, buf);

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Content-Length', String(buf.length));
      return res.status(200).send(buf);
    } catch {
      return res.status(502).json({ error: 'TTS fetch failed' });
    }
  });
}
