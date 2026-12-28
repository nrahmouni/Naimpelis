import type express from 'express';
import fs from 'fs';
import path from 'path';
import { ENV } from '../../config/env.ts';
import type { LruTtlCache } from '../../utils/lruCache.ts';
import { resolveSafePublicOrigin } from '../../utils/ssrfGuard.ts';
import { applyProxyCorsHeaders, getOrCreateRequestId } from './proxyUtils.ts';
import {
  extractHighestDvbSegmentSeq,
  rewriteLiveDvbPlaylistFromDisk,
} from './dvbUpstreamHelpers.ts';
import { runtimeMetrics } from '../../services/runtimeMetricsCollector.ts';
import { videoTranscodeGuard } from '../../services/videoTranscodeGuard.ts';
import type { DvbSessionUpstreamRecord } from '../../services/dvbLiveSessionStore.ts';

export type { DvbSessionUpstreamRecord } from '../../services/dvbLiveSessionStore.ts';

export interface DvbLiveSessionRef {
  dir: string;
  lastAccessAt: number;
  lastPlaylistMtimeMs?: number;
  readyPromise: Promise<boolean>;
  dead: boolean;
  startNumber?: number;
  restartCount?: number;
}

export function createDvbLiveHandlers(deps: {
  liveDvbSessions: Map<string, DvbLiveSessionRef>;
  dvbSessionUpstreamMeta: LruTtlCache<string, DvbSessionUpstreamRecord>;
  ensureLiveDvbCleanHlsSession: (
    rawUpstreamUrl: string,
    profile?: 'hd' | 'fast' | 'iptv',
    referer?: string
  ) => Promise<string | null>;
}) {
  const { liveDvbSessions, dvbSessionUpstreamMeta, ensureLiveDvbCleanHlsSession } = deps;

  const readLiveDvbPlaylistForIptv = (
    sessionPath: string,
    publicOrigin = '',
    options?: { touchSession?: boolean }
  ): string | null => {
    const m = String(sessionPath || '').match(/\/api\/dvb-live\/([^/]+)\/index\.m3u8/i);
    if (!m) return null;
    const sessionKey = m[1].replace(/[^a-zA-Z0-9_-]/g, '');
    const sess = liveDvbSessions.get(sessionKey);
    if (!sess || sess.dead) return null;
    if (options?.touchSession !== false) {
      sess.lastAccessAt = Date.now();
    }
    const rewritten = rewriteLiveDvbPlaylistFromDisk(sessionKey, sess.dir, publicOrigin, {
      startNumber: sess.startNumber,
      restartCount: sess.restartCount,
    });
    if (rewritten) {
      const remembered = dvbSessionUpstreamMeta.get(sessionKey);
      const maxSeq = extractHighestDvbSegmentSeq(rewritten);
      if (remembered && maxSeq >= 0) {
        remembered.lastMaxSeq = Math.max(remembered.lastMaxSeq ?? -1, maxSeq);
      }
    }
    return rewritten;
  };

  const handleDvbLive = async (
    req: express.Request,
    res: express.Response
  ): Promise<void> => {
    runtimeMetrics.recordMediaRequest('dvb');
    const reqId = getOrCreateRequestId(req);
    const sessionKey = String(req.params.sessionKey || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const filename = String(req.params.filename || '').replace(/[^a-zA-Z0-9_.-]/g, '');
    const isProbeReq =
      req.method === 'HEAD' ||
      req.query.probe === '1' ||
      req.headers['x-riffan-probe'] === '1';
    if (!filename || filename.includes('..')) {
      res.status(404).send('Invalid filename');
      return;
    }

    let sess = liveDvbSessions.get(sessionKey);
    if ((!sess || sess.dead) && filename === 'index.m3u8' && !isProbeReq) {
      const remembered = dvbSessionUpstreamMeta.get(sessionKey);
      if (remembered) {
        await ensureLiveDvbCleanHlsSession(
          remembered.upstreamUrl,
          remembered.profile,
          remembered.referer
        ).catch(() => null);
        sess = liveDvbSessions.get(sessionKey);
      }
    }

    if (!sess || sess.dead) {
      res.status(404).send('Live session expired');
      return;
    }

    if (!isProbeReq) {
      sess.lastAccessAt = Date.now();
      videoTranscodeGuard.touchSlot(`dvb:${sessionKey}`, sess.lastAccessAt);
    }
    const filePath = path.join(sess.dir, filename);
    let fileStat: fs.Stats | null = await fs.promises.stat(filePath).catch(() => null);
    if (!fileStat && filename === 'index.m3u8') {
      await sess.readyPromise.catch(() => false);
      fileStat = await fs.promises.stat(filePath).catch(() => null);
    }
    if (!fileStat) {
      res.status(404).send('Segment not ready');
      return;
    }
    if (filename === 'index.m3u8') {
      sess.lastPlaylistMtimeMs = Math.max(sess.lastPlaylistMtimeMs ?? 0, fileStat.mtimeMs);
    }

    applyProxyCorsHeaders(res, reqId);
    if (filename.endsWith('.m3u8')) {
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const origin =
        req.query.abs === '1'
          ? resolveSafePublicOrigin(
              {
                queryOrigin: String(req.query.origin || ''),
                forwardedProto: String(req.headers['x-forwarded-proto'] || ''),
                forwardedHost: String(req.headers['x-forwarded-host'] || ''),
                hostHeader: String(req.get('host') || ''),
                protocol: req.protocol,
              },
              ENV.publicDomain || undefined
            )
          : '';
      const playlistText = rewriteLiveDvbPlaylistFromDisk(sessionKey, sess.dir, origin, {
        startNumber: sess.startNumber,
        restartCount: sess.restartCount,
      });
      if (playlistText) {
        const remembered = dvbSessionUpstreamMeta.get(sessionKey);
        const maxSeq = extractHighestDvbSegmentSeq(playlistText);
        if (remembered && maxSeq >= 0) {
          remembered.lastMaxSeq = Math.max(remembered.lastMaxSeq ?? -1, maxSeq);
        }
        if (req.query.abs === '1' || (sess.restartCount ?? 0) > 0) {
          if (req.method === 'HEAD') {
            res.setHeader('Content-Length', String(Buffer.byteLength(playlistText, 'utf8')));
            res.status(200).end();
            return;
          }
          res.setHeader('Content-Length', String(Buffer.byteLength(playlistText, 'utf8')));
          res.send(playlistText);
          return;
        }
      }
    } else {
      res.setHeader('Content-Type', 'video/mp2t');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=15');
      const segMatch = filename.match(/^seg_(\d+)\.ts$/i);
      if (segMatch && segMatch[1]) {
        const seqNum = Number.parseInt(segMatch[1], 10);
        const remembered = dvbSessionUpstreamMeta.get(sessionKey);
        if (remembered && Number.isFinite(seqNum)) {
          remembered.lastMaxSeq = Math.max(remembered.lastMaxSeq ?? -1, seqNum);
        }
      }
    }
    if (req.method === 'HEAD') {
      res.setHeader('Content-Length', String(fileStat.size));
      res.status(200).end();
      return;
    }
    if (!filename.endsWith('.m3u8')) {
      runtimeMetrics.recordUpstreamTransport(false, fileStat.size);
    }
    res.sendFile(filePath, (err) => {
      if (err && !res.headersSent) {
        const code = (err as NodeJS.ErrnoException).code;
        res.status(code === 'ENOENT' ? 404 : 500).send(
          code === 'ENOENT' ? 'Segment rotated' : 'Segment send error'
        );
      }
    });
  };

  return { readLiveDvbPlaylistForIptv, handleDvbLive };
}
