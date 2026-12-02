import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type express from 'express';
import { getCastReceiverSnapshot } from '../ws/handlers/castHandlers.ts';
import { registerMixesRoutes } from './mixesRoutes.ts';

interface CastUploadedMedia {
  id: string;
  filePath: string;
  mimeType: string;
  fileName: string;
  size: number;
  createdAt: number;
  expiresAt: number;
}

const CAST_MEDIA_DIR = path.join(os.tmpdir(), 'riffan-cast-media');
const CAST_MEDIA_TTL_MS = 45 * 60 * 1000;
const MAX_UPLOAD_BYTES = 350 * 1024 * 1024; // 350 MB max per streamed local video/audio/photo
const MAX_TRACKED_FILES = 160;

const uploadedMediaMap = new Map<string, CastUploadedMedia>();

function ensureCastDir(): void {
  try {
    if (!fs.existsSync(CAST_MEDIA_DIR)) {
      fs.mkdirSync(CAST_MEDIA_DIR, { recursive: true });
    }
  } catch {
    // ignore
  }
}

function sanitizeSafeMime(rawMime: string, rawName: string): string {
  const mime = String(rawMime || '').split(';')[0].trim().toLowerCase();
  if (/^(video|audio|image)\/[a-z0-9.+-]+$/i.test(mime)) {
    return mime;
  }
  const ext = path.extname(rawName || '').toLowerCase();
  if (ext === '.mp4' || ext === '.m4v') return 'video/mp4';
  if (ext === '.mov') return 'video/quicktime';
  if (ext === '.webm') return 'video/webm';
  if (ext === '.mkv') return 'video/x-matroska';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.m4a' || ext === '.aac') return 'audio/mp4';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.ogg') return 'audio/ogg';
  if (ext === '.flac') return 'audio/flac';
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  return 'image/jpeg';
}

function removeMediaEntry(id: string): void {
  const entry = uploadedMediaMap.get(id);
  if (!entry) return;
  uploadedMediaMap.delete(id);
  fs.unlink(entry.filePath, () => {});
}

function pruneExpiredCastMedia(): void {
  const now = Date.now();
  for (const [id, entry] of uploadedMediaMap.entries()) {
    if (entry.expiresAt <= now) {
      removeMediaEntry(id);
    }
  }
  while (uploadedMediaMap.size > MAX_TRACKED_FILES) {
    const oldestKey = uploadedMediaMap.keys().next().value;
    if (!oldestKey) break;
    removeMediaEntry(oldestKey);
  }
}

export function registerCastRoutes(app: express.Express): void {
  registerMixesRoutes(app);
  ensureCastDir();

  // Periodic cleanup of expired temporary media files
  const timer = setInterval(pruneExpiredCastMedia, 5 * 60 * 1000);
  timer.unref?.();

  app.get('/api/cast/status/:code', (req, res) => {
    const code = String(req.params.code || '').replace(/\D/g, '').slice(0, 4);
    res.setHeader('Cache-Control', 'no-store');
    if (code.length !== 4) {
      return res.status(400).json({ ok: false, active: false, error: 'Código de 4 dígitos inválido' });
    }
    const snap = getCastReceiverSnapshot(code);
    if (!snap) {
      return res.json({ ok: true, active: false });
    }
    return res.json({ ok: true, ...snap });
  });

  app.post('/api/cast/upload', (req, res) => {
    ensureCastDir();
    pruneExpiredCastMedia();

    const code = String(req.query.code || req.headers['x-cast-code'] || '')
      .replace(/\D/g, '')
      .slice(0, 4);
    if (code.length === 4) {
      const snap = getCastReceiverSnapshot(code);
      if (!snap || !snap.enabled) {
        return res.status(409).json({
          ok: false,
          error: 'La TV no está lista para recibir en este momento.',
        });
      }
    }

    const rawName = String(
      req.headers['x-file-name'] || req.query.name || 'media'
    ).slice(0, 140);
    let decodedName = rawName;
    try {
      decodedName = decodeURIComponent(rawName);
    } catch {
      // keep raw
    }
    const safeName = decodedName.replace(/[^\w.\-\s()]/g, '_').trim() || 'media';
    const mimeType = sanitizeSafeMime(
      String(req.headers['content-type'] || req.query.mime || ''),
      safeName
    );
    const declaredLen = Number(req.headers['content-length'] || 0);
    if (Number.isFinite(declaredLen) && declaredLen > MAX_UPLOAD_BYTES) {
      return res.status(413).json({
        ok: false,
        error: 'El archivo supera el límite de 350 MB.',
      });
    }

    const mediaId = crypto.randomBytes(12).toString('hex');
    const extMatch = safeName.match(/\.[a-z0-9]{1,8}$/i);
    const safeExt = extMatch ? extMatch[0].toLowerCase() : '.bin';
    const filePath = path.join(CAST_MEDIA_DIR, `${mediaId}${safeExt}`);
    const writeStream = fs.createWriteStream(filePath);

    let totalBytes = 0;
    let aborted = false;

    const cleanupFailure = () => {
      try {
        writeStream.destroy();
      } catch {
        // ignore
      }
      fs.unlink(filePath, () => {});
    };

    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_UPLOAD_BYTES) {
        aborted = true;
        cleanupFailure();
        if (!res.headersSent) {
          res.status(413).json({
            ok: false,
            error: 'El archivo supera el límite de 350 MB.',
          });
        }
        req.destroy();
        return;
      }
      const ok = writeStream.write(chunk);
      if (!ok) {
        req.pause();
        writeStream.once('drain', () => {
          if (!aborted) req.resume();
        });
      }
    });

    req.on('end', () => {
      if (aborted) return;
      writeStream.end(() => {
        if (totalBytes <= 0) {
          fs.unlink(filePath, () => {});
          return res.status(400).json({ ok: false, error: 'Archivo vacío' });
        }
        const now = Date.now();
        uploadedMediaMap.set(mediaId, {
          id: mediaId,
          filePath,
          mimeType,
          fileName: safeName,
          size: totalBytes,
          createdAt: now,
          expiresAt: now + CAST_MEDIA_TTL_MS,
        });
        return res.json({
          ok: true,
          mediaId,
          mediaUrl: `/api/cast/media/${mediaId}`,
          mimeType,
          fileName: safeName,
          size: totalBytes,
        });
      });
    });

    req.on('aborted', () => {
      if (!aborted) {
        aborted = true;
        cleanupFailure();
      }
    });

    req.on('error', () => {
      if (!aborted) {
        aborted = true;
        cleanupFailure();
        if (!res.headersSent) {
          res.status(500).json({ ok: false, error: 'Error al recibir el archivo.' });
        }
      }
    });
  });

  app.get('/api/cast/media/:mediaId', (req, res) => {
    const mediaId = String(req.params.mediaId || '').replace(/[^a-f0-9]/gi, '');
    const entry = uploadedMediaMap.get(mediaId);
    if (!entry || entry.expiresAt <= Date.now() || !fs.existsSync(entry.filePath)) {
      if (entry) removeMediaEntry(mediaId);
      return res.status(404).json({ ok: false, error: 'Archivo no encontrado o caducado' });
    }

    // Extend TTL while actively streamed
    entry.expiresAt = Date.now() + CAST_MEDIA_TTL_MS;

    const totalSize = entry.size;
    res.setHeader('Content-Type', entry.mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Access-Control-Allow-Origin', '*');

    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/i.exec(String(range).trim());
      if (!match) {
        res.setHeader('Content-Range', `bytes */${totalSize}`);
        return res.status(416).end();
      }
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(totalSize - 1, Number(match[2])) : totalSize - 1;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= totalSize) {
        res.setHeader('Content-Range', `bytes */${totalSize}`);
        return res.status(416).end();
      }
      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', String(chunkSize));
      const stream = fs.createReadStream(entry.filePath, { start, end });
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
      });
      return stream.pipe(res);
    }

    res.setHeader('Content-Length', String(totalSize));
    const stream = fs.createReadStream(entry.filePath);
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
    });
    return stream.pipe(res);
  });

  app.delete('/api/cast/media/:mediaId', (req, res) => {
    const mediaId = String(req.params.mediaId || '').replace(/[^a-f0-9]/gi, '');
    if (mediaId && uploadedMediaMap.has(mediaId)) {
      removeMediaEntry(mediaId);
    }
    return res.json({ ok: true });
  });
}
