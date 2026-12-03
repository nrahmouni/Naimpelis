import crypto from 'crypto';
import { Readable } from 'stream';
import express from 'express';
import { createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';
import { logger } from '../utils/logger.ts';
import {
  requireCreatorStudioOwner,
  type StudioSessionClaims,
} from '../services/creatorStudioAuth.ts';
import {
  clearLiveOwnerDriveSession,
  flushServerDriveOutbox,
  getServerDriveSyncStatus,
  setLiveOwnerDriveSession,
} from '../services/serverGoogleDriveSync.ts';

const DRIVE_FILE_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;
const TICKET_ID_RE = /^[a-f0-9-]{20,64}$/i;
const TICKET_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_TICKETS = 200;

interface DriveTicketEntry {
  fileId: string;
  token: string;
  fileName: string;
  mimeType: string;
  expiresAt: number;
}

const ticketStore = new Map<string, DriveTicketEntry>();

function pruneExpiredTickets(): void {
  const now = Date.now();
  for (const [k, v] of ticketStore.entries()) {
    if (v.expiresAt <= now) {
      ticketStore.delete(k);
    }
  }
  while (ticketStore.size > MAX_TICKETS) {
    const oldestKey = ticketStore.keys().next().value;
    if (!oldestKey) break;
    ticketStore.delete(oldestKey);
  }
}

const ticketRateLimit = createSlidingWindowRateLimiter({
  maxRequests: 60,
  windowMs: 60_000,
  keyPrefix: 'drive-ticket',
});

export function registerDriveStreamRoutes(app: express.Application): void {
  app.post('/api/drive/playback-ticket', ticketRateLimit, express.json({ limit: '8kb' }), (req, res) => {
    const authHeader = String(req.headers.authorization || '').trim();
    const bearerMatch = authHeader.match(/^Bearer\s+([^\s]{16,4096})$/i);
    const token = bearerMatch?.[1];
    if (!token) {
      res.status(401).json({ ok: false, error: 'Missing Authorization Bearer token' });
      return;
    }

    const fileId = String(req.body?.fileId || '').trim();
    if (!DRIVE_FILE_ID_RE.test(fileId)) {
      res.status(400).json({ ok: false, error: 'Invalid Drive fileId' });
      return;
    }

    const fileName = String(req.body?.fileName || 'riffantv_drive.mp4')
      .replace(/[^\p{L}\p{N}._\-\s]/gu, '_')
      .slice(0, 80);
    const rawMime = String(req.body?.mimeType || 'video/mp4').trim();
    const mimeType = /^video\/[a-zA-Z0-9.+-]+$/i.test(rawMime) ? rawMime : 'video/mp4';

    pruneExpiredTickets();
    const ticket = crypto.randomUUID();
    ticketStore.set(ticket, {
      fileId,
      token,
      fileName,
      mimeType,
      expiresAt: Date.now() + TICKET_TTL_MS,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      ticket,
      mediaUrl: `/api/drive/media/${encodeURIComponent(ticket)}`,
      expiresInSec: Math.round(TICKET_TTL_MS / 1000),
    });
  });

  const handleDriveMedia = async (req: express.Request, res: express.Response) => {
    const ticket = String(req.params.ticketId || '').trim();
    if (!TICKET_ID_RE.test(ticket)) {
      res.status(400).json({ ok: false, error: 'Invalid playback ticket' });
      return;
    }

    const entry = ticketStore.get(ticket);
    if (!entry || entry.expiresAt <= Date.now()) {
      if (entry) ticketStore.delete(ticket);
      res.status(404).json({ ok: false, error: 'Playback ticket expired or not found' });
      return;
    }

    // Extend TTL slightly while actively playing
    entry.expiresAt = Date.now() + TICKET_TTL_MS;

    const driveUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(entry.fileId)}?alt=media`;
    const upstreamHeaders: Record<string, string> = {
      Authorization: `Bearer ${entry.token}`,
    };
    const rangeHeader = req.headers.range;
    if (typeof rangeHeader === 'string' && /^bytes=\d*-\d*$/i.test(rangeHeader.trim())) {
      upstreamHeaders.Range = rangeHeader.trim();
    }

    const abortController = new AbortController();
    req.on('close', () => {
      abortController.abort();
    });

    try {
      const upstream = await fetch(driveUrl, {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: upstreamHeaders,
        signal: abortController.signal,
      });

      if (!upstream.ok && upstream.status !== 206) {
        if (upstream.status === 401 || upstream.status === 403) {
          ticketStore.delete(ticket);
        }
        res.status(upstream.status).json({
          ok: false,
          error: upstream.status === 401 ? 'Drive token expired' : 'Drive media unavailable',
        });
        return;
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || entry.mimeType);
      const contentLen = upstream.headers.get('content-length');
      if (contentLen) res.setHeader('Content-Length', contentLen);
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);
      res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
      res.setHeader('Content-Disposition', `inline; filename="${entry.fileName}"`);
      res.setHeader('Cache-Control', 'no-store');

      if (req.method === 'HEAD' || !upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
      nodeStream.on('error', () => {
        if (!res.headersSent) {
          res.status(502).end();
        } else {
          res.destroy();
        }
      });
      nodeStream.pipe(res);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      logger.warn({ err: (err as Error)?.message }, 'drive_media_proxy_failed');
      if (!res.headersSent) {
        res.status(502).json({ ok: false, error: 'Failed to stream file from Google Drive' });
      }
    }
  };

  app.get('/api/drive/media/:ticketId', (req, res) => {
    void handleDriveMedia(req, res);
  });
  app.head('/api/drive/media/:ticketId', (req, res) => {
    void handleDriveMedia(req, res);
  });

  // Owner-authenticated 24/7 Server Google Drive Sync Bridge & Persistent Outbox
  app.get('/api/drive/server-sync/status', ticketRateLimit, requireCreatorStudioOwner, async (_req, res) => {
    try {
      const status = await getServerDriveSyncStatus();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, status });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error)?.message || 'Error consultando sync de Drive.' });
    }
  });

  app.post(
    '/api/drive/server-sync/session',
    ticketRateLimit,
    express.json({ limit: '16kb' }),
    requireCreatorStudioOwner,
    async (req, res) => {
      try {
        const claims = (req as express.Request & { studioClaims?: StudioSessionClaims }).studioClaims;
        const accessToken = String(req.body?.accessToken || '').trim();
        const expiresInSecRaw = Number(req.body?.expiresInSec || 3300);
        if (!accessToken || accessToken.length < 20 || accessToken.length > 4096) {
          res.status(400).json({ ok: false, error: 'Token OAuth de Google Drive inválido.' });
          return;
        }
        const status = await setLiveOwnerDriveSession({
          accessToken,
          email: claims?.email || String(req.body?.email || ''),
          expiresInSec: Number.isFinite(expiresInSecRaw) ? expiresInSecRaw : 3300,
        });
        res.setHeader('Cache-Control', 'no-store');
        res.json({ ok: true, status });
      } catch (err) {
        res.status(400).json({ ok: false, error: (err as Error)?.message || 'No se pudo sincronizar sesión Drive.' });
      }
    }
  );

  app.delete('/api/drive/server-sync/session', ticketRateLimit, requireCreatorStudioOwner, async (_req, res) => {
    try {
      const status = await clearLiveOwnerDriveSession();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, status });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error)?.message || 'Error desconectando sync.' });
    }
  });

  app.post('/api/drive/server-sync/flush', ticketRateLimit, requireCreatorStudioOwner, async (_req, res) => {
    try {
      const result = await flushServerDriveOutbox();
      const status = await getServerDriveSyncStatus();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, result, status });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error)?.message || 'Error sincronizando cola de Drive.' });
    }
  });
}
