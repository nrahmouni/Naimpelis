import crypto from 'crypto';
import path from 'path';
import type { Express, Request, Response } from 'express';
import {
  getMagicCamSessionStatus,
  hostMagicCamSessionHttp,
  joinMagicCamSessionHttp,
  pollMagicCamPhoneHttp,
  pollMagicCamTvHttp,
  pushMagicCamCmdHttp,
  pushMagicCamFrameHttp,
} from '../ws/handlers/magicCamHandlers.ts';

interface StoredSnapshot {
  buf: Buffer;
  createdAt: number;
}

const MAX_SNAPSHOTS = 40;
const SNAPSHOT_TTL_MS = 20 * 60 * 1000;
const snapshotStore = new Map<string, StoredSnapshot>();

function pruneSnapshots(): void {
  const now = Date.now();
  for (const [id, item] of snapshotStore.entries()) {
    if (now - item.createdAt > SNAPSHOT_TTL_MS) {
      snapshotStore.delete(id);
    }
  }
  while (snapshotStore.size > MAX_SNAPSHOTS) {
    const oldest = snapshotStore.keys().next().value;
    if (!oldest) break;
    snapshotStore.delete(oldest);
  }
}

export function registerMagicCamRoutes(app: Express, rootDir: string): void {
  app.get('/cam-party', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.sendFile(path.resolve(rootDir, 'public', 'cam-party.html'));
  });

  app.post('/api/cam-party/host', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const requested = typeof req.body?.code === 'string' ? req.body.code : undefined;
    const hosted = hostMagicCamSessionHttp(requested);
    return res.json({ ok: true, code: hosted.code });
  });

  app.post('/api/cam-party/join', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const result = joinMagicCamSessionHttp({
      code: String(req.body?.code || ''),
      peerId: typeof req.body?.peerId === 'string' ? req.body.peerId : undefined,
      role: typeof req.body?.role === 'string' ? req.body.role : undefined,
      name: typeof req.body?.name === 'string' ? req.body.name : undefined,
    });
    if (!result.ok) {
      return res.status(404).json(result);
    }
    return res.json(result);
  });

  app.post('/api/cam-party/frame', (req: Request, res: Response) => {
    const ok = pushMagicCamFrameHttp({
      code: String(req.body?.code || ''),
      peerId: typeof req.body?.peerId === 'string' ? req.body.peerId : undefined,
      frameData: String(req.body?.frameData || ''),
      w: Number(req.body?.w || 640),
      h: Number(req.body?.h || 360),
      facing: typeof req.body?.facing === 'string' ? req.body.facing : 'environment',
      faces: Array.isArray(req.body?.faces) ? req.body.faces : [],
      motion: Array.isArray(req.body?.motion) ? req.body.motion : [],
      seq: Number(req.body?.seq || 0),
    });
    return res.json({ ok });
  });

  app.post('/api/cam-party/cmd', (req: Request, res: Response) => {
    const from = req.body?.from === 'tv' ? 'tv' : 'phone';
    const cmd = (req.body?.cmd && typeof req.body.cmd === 'object' ? req.body.cmd : req.body || {}) as Record<string, unknown>;
    const ok = pushMagicCamCmdHttp({
      code: String(req.body?.code || ''),
      from,
      cmd,
    });
    return res.json({ ok });
  });

  app.get('/api/cam-party/poll/:code', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const sinceFrame = parseInt(String(req.query.sinceFrame || '0'), 10) || 0;
    const sinceCmd = parseInt(String(req.query.sinceCmd || '0'), 10) || 0;
    const poll = pollMagicCamTvHttp(String(req.params.code || ''), sinceFrame, sinceCmd);
    if (!poll) return res.json({ ok: true, active: false });
    return res.json({ ok: true, ...poll });
  });

  app.get('/api/cam-party/phone-poll/:code', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const sinceCmd = parseInt(String(req.query.sinceCmd || '0'), 10) || 0;
    const poll = pollMagicCamPhoneHttp(String(req.params.code || ''), sinceCmd);
    if (!poll) return res.json({ ok: true, active: false });
    return res.json({ ok: true, ...poll });
  });

  app.get('/api/cam-party/status/:code', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const snap = getMagicCamSessionStatus(String(req.params.code || ''));
    if (!snap) return res.json({ ok: true, active: false });
    return res.json({ ok: true, ...snap });
  });

  app.post('/api/cam-party/photo', (req: Request, res: Response) => {
    try {
      pruneSnapshots();
      const raw = String(req.body?.imageDataUrl || req.body?.imageData || '');
      const match = raw.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i);
      if (!match) {
        return res.status(400).json({ ok: false, error: 'Invalid image data' });
      }
      const buf = Buffer.from(match[2], 'base64');
      if (buf.length < 500 || buf.length > 3 * 1024 * 1024) {
        return res.status(413).json({ ok: false, error: 'Image too large' });
      }
      const id = crypto.randomBytes(6).toString('hex');
      snapshotStore.set(id, { buf, createdAt: Date.now() });
      return res.json({ ok: true, id, url: `/api/cam-party/photo/${id}` });
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to store snapshot' });
    }
  });

  app.get('/api/cam-party/photo/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '').replace(/[^a-f0-9]/gi, '').slice(0, 24);
    const entry = snapshotStore.get(id);
    if (!entry) {
      return res.status(404).send('Foto expirada o no encontrada');
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Content-Disposition', `inline; filename="riffan-magic-cam-${id}.jpg"`);
    res.setHeader('Cache-Control', 'private, max-age=1200');
    return res.status(200).send(entry.buf);
  });
}
