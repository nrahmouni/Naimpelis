import type express from 'express';
import { Readable } from 'stream';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import {
  getPreferredUpstreamUa,
  isDvbHeadendStream,
  resolveKnownUpstreamReferer,
} from '../../extractors/httpHelpers.ts';
import {
  applyProxyCorsHeaders,
  findDisguisedTsOffset,
  getOrCreateRequestId,
} from './proxyUtils.ts';
import { remuxDvbTsToAac } from './dvbTranscoder.ts';
import { runtimeMetrics } from '../../services/runtimeMetricsCollector.ts';
import {
  getOrFetchSharedSegment,
  getWarmPrefetchedSegment,
} from './liveManifestWarmCache.ts';
import { verifyMediaProxyRequest } from '../../services/mediaTokenService.ts';
import { providerCircuitRegistry } from '../../services/liveSignalOrchestrator.ts';
import {
  applyIdrGateToTsBuffer,
  codecFingerprintStore,
} from '../../services/mpegtsNalParser.ts';

const SEGMENT_FETCH_TIMEOUT_MS = Math.max(
  2_500,
  Number(process.env.TS_SEGMENT_TIMEOUT_MS || 4_500)
);

function getHostCircuitKey(targetUrl: string): string {
  try {
    return `origin:${new URL(targetUrl).hostname.toLowerCase()}`;
  } catch {
    return 'origin:unknown';
  }
}

function applyImmutableSegmentCacheHeaders(res: express.Response, isSubtitle: boolean): void {
  if (isSubtitle) {
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600');
    res.setHeader('CDN-Cache-Control', 'public, s-maxage=600');
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600, immutable');
  res.setHeader('CDN-Cache-Control', 'public, s-maxage=600, immutable');
}

export async function handleTsProxy(req: express.Request, res: express.Response): Promise<void> {
  const reqId = getOrCreateRequestId(req);
  const auth = verifyMediaProxyRequest(req);
  if (!auth.allowed) {
    res.status(403).send(auth.reason || 'Forbidden');
    return;
  }

  const targetUrl = String(req.query.url || '');
  const referer = resolveKnownUpstreamReferer(targetUrl, String(req.query.referer || ''));
  const forceAac = req.query.aac === '1' || isDvbHeadendStream(targetUrl);
  if (!targetUrl) {
    res.status(400).end();
    return;
  }
  try {
    await assertSafeProxyUrl(targetUrl);
  } catch {
    res.status(403).end();
    return;
  }

  runtimeMetrics.recordMediaRequest('ts');

  const isUrlSubtitle = /\.(vtt|webvtt|srt)(\?|$)/i.test(targetUrl);
  const isUrlMp4 =
    /\.mp4$/i.test(req.path) ||
    /\.(m4s|mp4|cmfv|cmfa)(\?|$)/i.test(targetUrl) ||
    /\/segs\/[^/]+\/init\./i.test(targetUrl) ||
    /bcdn\.hakunaymatata\.com/i.test(targetUrl) ||
    /[?&](?:mime|type)=video(?:%2F|\/)mp4/i.test(targetUrl);
  const effectiveForceAac = !isUrlSubtitle && !isUrlMp4 && forceAac;

  if (req.method === 'HEAD') {
    if (effectiveForceAac) {
      try {
        const remuxedBuf = await remuxDvbTsToAac(targetUrl, referer, true);
        if (req.destroyed || res.writableEnded) return;
        if (!remuxedBuf || remuxedBuf.length < 564 || remuxedBuf[0] !== 0x47) {
          res.setHeader('X-Signal-Failover', '1');
          res.status(503).end();
          return;
        }
        applyProxyCorsHeaders(res, reqId, req);
        applyImmutableSegmentCacheHeaders(res, false);
        res.status(200);
        res.setHeader('Content-Type', 'video/mp2t');
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Content-Length', String(remuxedBuf.length));
        res.end();
        return;
      } catch {
        if (!res.writableEnded) {
          res.setHeader('X-Signal-Failover', '1');
          res.status(503).end();
        }
        return;
      }
    }
    const defaultHeadCt = isUrlSubtitle
      ? 'text/vtt; charset=utf-8'
      : isUrlMp4
      ? 'video/mp4'
      : 'video/mp2t';
    try {
      const headers: Record<string, string> = {
        'User-Agent': getPreferredUpstreamUa(targetUrl),
        Accept: '*/*',
      };
      if (referer) headers['Referer'] = referer;
      const upstream = await streamingFetch(targetUrl, {
        method: 'HEAD',
        headers,
        timeoutMs: 3_500,
      });
      applyProxyCorsHeaders(res, reqId, req);
      applyImmutableSegmentCacheHeaders(res, isUrlSubtitle);
      res.status(upstream.status);
      res.setHeader('Content-Type', defaultHeadCt);
      res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
      const cl = upstream.headers.get('content-length');
      if (cl) res.setHeader('Content-Length', cl);
      res.end();
      return;
    } catch {
      applyProxyCorsHeaders(res, reqId, req);
      applyImmutableSegmentCacheHeaders(res, isUrlSubtitle);
      res.status(200);
      res.setHeader('Content-Type', defaultHeadCt);
      res.setHeader('Accept-Ranges', 'bytes');
      res.end();
      return;
    }
  }

  if (effectiveForceAac) {
    try {
      const remuxedBuf = await remuxDvbTsToAac(targetUrl, referer, true);
      if (req.destroyed || res.writableEnded) return;
      if (!remuxedBuf || remuxedBuf.length < 564 || remuxedBuf[0] !== 0x47) {
        res.setHeader('X-Signal-Failover', '1');
        res.status(503).end();
        return;
      }
      applyProxyCorsHeaders(res, reqId, req);
      applyImmutableSegmentCacheHeaders(res, false);
      res.setHeader('Content-Type', 'video/mp2t');
      res.setHeader('Accept-Ranges', 'bytes');
      const aacRange = String(req.headers.range || '').match(/^bytes=(\d+)-(\d*)$/i);
      if (aacRange) {
        const start = parseInt(aacRange[1], 10);
        const rawEnd = aacRange[2] ? parseInt(aacRange[2], 10) : remuxedBuf.length - 1;
        if (start >= 0 && start < remuxedBuf.length) {
          const end = Math.min(remuxedBuf.length - 1, Math.max(start, rawEnd));
          const slice = remuxedBuf.subarray(start, end + 1);
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${remuxedBuf.length}`);
          res.setHeader('Content-Length', String(slice.length));
          res.end(slice);
          return;
        }
      }
      res.status(200);
      res.setHeader('Content-Length', String(remuxedBuf.length));
      res.end(remuxedBuf);
      return;
    } catch {
      if (req.destroyed || res.writableEnded) return;
      res.setHeader('X-Signal-Failover', '1');
      res.status(503).end();
      return;
    }
  }

  // Non-Range live TS segment path: shared LRU cache + Single-Flight request collapsing.
  // 2,000 concurrent viewers watching the same live match generate exactly 1 upstream fetch per segment.
  if (!effectiveForceAac && !isUrlSubtitle && !isUrlMp4 && !req.headers.range) {
    const warmSeg =
      getWarmPrefetchedSegment(targetUrl) ||
      (await getOrFetchSharedSegment(targetUrl, referer, SEGMENT_FETCH_TIMEOUT_MS));
    if (req.destroyed || res.writableEnded) return;
    if (warmSeg && warmSeg.buffer.length > 0) {
      const stripOffset = findDisguisedTsOffset(warmSeg.buffer);
      const alignedBuf = stripOffset > 0 ? warmSeg.buffer.subarray(stripOffset) : warmSeg.buffer;
      const shouldStripOrphans = req.query.idr === '1' || req.query.seq === '0';
      const idrRes = applyIdrGateToTsBuffer(alignedBuf, {
        stripLeadingOrphans: shouldStripOrphans,
      });
      if (idrRes.inspection.validTs && idrRes.inspection.hasVideo) {
        codecFingerprintStore.set(targetUrl, {
          videoCodec: idrRes.inspection.videoCodec,
          audioCodec: idrRes.inspection.audioCodec,
          needsAacRemux: idrRes.inspection.needsAacRemux,
          needsVideoNormalize: idrRes.inspection.videoCodec === 'mpeg2video',
          mseCompatible: idrRes.inspection.mseCompatible,
        });
      }
      const outBuf = idrRes.inspection.validTs ? idrRes.gatedBuffer : alignedBuf;
      applyProxyCorsHeaders(res, reqId, req);
      applyImmutableSegmentCacheHeaders(res, false);
      res.status(200);
      res.setHeader('Content-Type', 'video/mp2t');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Length', String(outBuf.length));
      res.end(outBuf);
      return;
    }
  }

  // Pure streaming path for Range / VOD MP4 / fMP4 / large files (ZERO curl subprocesses, ZERO full-file RAM buffering)
  const hostKey = getHostCircuitKey(targetUrl);
  if (!providerCircuitRegistry.canAttempt(hostKey)) {
    applyProxyCorsHeaders(res, reqId, req);
    res.setHeader('X-Signal-Failover', '1');
    res.status(503).end();
    return;
  }

  const headers: Record<string, string> = {
    'User-Agent': getPreferredUpstreamUa(targetUrl),
    Accept: '*/*',
  };
  if (referer) {
    headers['Referer'] = referer;
    try {
      headers['Origin'] = new URL(referer).origin;
    } catch {
      // ignore
    }
  }

  const rawRange = String(req.headers.range || '');
  const rangeMatch = rawRange.match(/^bytes=(\d+)-(\d*)$/i);
  const isInitialByteZeroRangeProbe =
    Boolean(rangeMatch && parseInt(rangeMatch[1], 10) === 0 && !isUrlMp4);

  if (req.headers.range && !isInitialByteZeroRangeProbe) {
    headers['Range'] = req.headers.range;
  }

  const hdrCtrl = new AbortController();
  const hdrTimer = setTimeout(() => hdrCtrl.abort(), SEGMENT_FETCH_TIMEOUT_MS);
  req.on('close', () => {
    if (!res.writableEnded) hdrCtrl.abort();
  });

  try {
    let upstream = await streamingFetch(targetUrl, {
      headers,
      signal: hdrCtrl.signal,
      timeoutMs: SEGMENT_FETCH_TIMEOUT_MS,
    });
    if (
      (upstream.status === 400 ||
        upstream.status === 401 ||
        upstream.status === 403 ||
        upstream.status === 406) &&
      headers['Origin']
    ) {
      void upstream.body?.cancel?.().catch(() => {});
      const noOriginHeaders: Record<string, string> = { ...headers };
      delete noOriginHeaders['Origin'];
      const retryResp = await streamingFetch(targetUrl, {
        headers: noOriginHeaders,
        signal: hdrCtrl.signal,
        timeoutMs: SEGMENT_FETCH_TIMEOUT_MS,
      }).catch(() => null);
      if (retryResp && retryResp.ok && retryResp.body) {
        upstream = retryResp;
      }
    } else if (upstream.status >= 500 || upstream.status === 429) {
      void upstream.body?.cancel?.().catch(() => {});
      await new Promise((r) => setTimeout(r, 140));
      if (!hdrCtrl.signal.aborted) {
        const retryResp = await streamingFetch(targetUrl, {
          headers,
          signal: hdrCtrl.signal,
          timeoutMs: SEGMENT_FETCH_TIMEOUT_MS,
        }).catch(() => null);
        if (retryResp && retryResp.ok && retryResp.body) {
          upstream = retryResp;
        }
      }
    }
    clearTimeout(hdrTimer);

    if (!upstream.ok || !upstream.body) {
      void upstream.body?.cancel?.().catch(() => {});
      if (upstream.status >= 500 || upstream.status === 404) {
        providerCircuitRegistry.recordFailure(hostKey, `ts_http_${upstream.status}`);
      }
      applyProxyCorsHeaders(res, reqId, req);
      res.setHeader('X-Signal-Failover', '1');
      res.status(upstream.status === 429 ? 429 : 503).end();
      return;
    }

    providerCircuitRegistry.recordSuccess(hostKey);

    const rawCt = (upstream.headers.get('content-type') || '').toLowerCase();
    if (isUrlMp4 && (rawCt.startsWith('text/html') || rawCt.includes('application/json'))) {
      void upstream.body?.cancel?.().catch(() => {});
      applyProxyCorsHeaders(res, reqId, req);
      res.setHeader('X-Signal-Failover', '1');
      res.status(503).end();
      return;
    }

    const isSubtitleContent = isUrlSubtitle || rawCt.includes('vtt') || rawCt.includes('subrip');
    const isDisguisedSegment =
      !isSubtitleContent &&
      (!rawCt ||
        rawCt.startsWith('text/html') ||
        rawCt.startsWith('text/plain') ||
        rawCt.startsWith('text/css') ||
        rawCt.startsWith('image/') ||
        rawCt.startsWith('font/') ||
        rawCt.includes('woff') ||
        rawCt.includes('javascript') ||
        rawCt.startsWith('application/octet-stream'));

    const shouldSniffImageHeader =
      !isUrlMp4 &&
      !isSubtitleContent &&
      isDisguisedSegment &&
      (!req.headers.range || isInitialByteZeroRangeProbe);

    const cl = upstream.headers.get('content-length');
    const cr = upstream.headers.get('content-range');
    const ar = upstream.headers.get('accept-ranges');

    if (isInitialByteZeroRangeProbe && shouldSniffImageHeader && rangeMatch) {
      const parsedReqEnd = rangeMatch[2] ? parseInt(rangeMatch[2], 10) : 65535;
      const maxProbeBytes = Math.min(512 * 1024, Math.max(65536, parsedReqEnd + 16384));
      const reader = upstream.body.getReader();
      const probeChunks: Buffer[] = [];
      let totalRead = 0;
      let streamCompleted = false;
      try {
        while (totalRead < maxProbeBytes) {
          const { done, value } = await reader.read();
          if (done) {
            streamCompleted = true;
            break;
          }
          if (value && value.length > 0) {
            const b = Buffer.from(value);
            probeChunks.push(b);
            totalRead += b.length;
          }
        }
      } finally {
        await reader.cancel().catch(() => {});
      }

      const fullBuf = Buffer.concat(probeChunks);
      const offset = findDisguisedTsOffset(fullBuf);
      const cleanBuf = offset > 0 ? fullBuf.subarray(offset) : fullBuf;
      const crTotalMatch = cr?.match(/\/(\d+)$/);
      const rawTotalLen = crTotalMatch
        ? parseInt(crTotalMatch[1], 10)
        : cl
        ? parseInt(cl, 10)
        : streamCompleted
        ? fullBuf.length
        : 0;
      const adjustedTotal =
        rawTotalLen > offset ? rawTotalLen - offset : Math.max(cleanBuf.length, 1);
      const reqEnd = rangeMatch[2] ? parseInt(rangeMatch[2], 10) : cleanBuf.length - 1;
      const end = Math.min(Math.max(cleanBuf.length - 1, 0), Math.max(0, reqEnd));
      const slice = cleanBuf.subarray(0, end + 1);
      applyProxyCorsHeaders(res, reqId, req);
      applyImmutableSegmentCacheHeaders(res, false);
      res.status(206);
      res.setHeader('Content-Type', 'video/mp2t');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Range', `bytes 0-${end}/${adjustedTotal}`);
      res.setHeader('Content-Length', String(slice.length));
      res.end(slice);
      return;
    }

    const writeCommonHeaders = (clAdjust = 0) => {
      res.status(upstream.status);
      applyProxyCorsHeaders(res, reqId, req);
      applyImmutableSegmentCacheHeaders(res, isSubtitleContent);
      res.setHeader(
        'Content-Type',
        isSubtitleContent
          ? 'text/vtt; charset=utf-8'
          : isDisguisedSegment
          ? isUrlMp4
            ? 'video/mp4'
            : 'video/mp2t'
          : rawCt
      );
      if (cl) {
        const numCl = Number(cl);
        if (Number.isFinite(numCl) && numCl > clAdjust) {
          res.setHeader('Content-Length', String(numCl - clAdjust));
        }
      }
      if (cr) res.setHeader('Content-Range', cr);
      res.setHeader('Accept-Ranges', ar || 'bytes');
    };

    const nodeStream = Readable.fromWeb(upstream.body as never);
    runtimeMetrics.adjustActiveMediaStreams(1);
    let streamMetricClosed = false;
    const releaseStreamMetric = () => {
      if (streamMetricClosed) return;
      streamMetricClosed = true;
      runtimeMetrics.adjustActiveMediaStreams(-1);
    };
    res.once('close', releaseStreamMetric);
    res.once('finish', releaseStreamMetric);

    let streamIdleTimer: ReturnType<typeof setTimeout> | null = null;
    const armIdleTimer = () => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      streamIdleTimer = setTimeout(() => {
        nodeStream.destroy();
      }, 20_000);
    };
    armIdleTimer();
    nodeStream.on('data', armIdleTimer);
    nodeStream.once('end', () => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
    });
    nodeStream.once('close', () => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      releaseStreamMetric();
    });
    nodeStream.on('error', () => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      releaseStreamMetric();
      if (!res.headersSent) {
        res.setHeader('X-Signal-Failover', '1');
        res.status(503);
      }
      if (!res.writableEnded) res.end();
    });
    req.on('close', () => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      releaseStreamMetric();
      if (!res.writableEnded && !nodeStream.destroyed) nodeStream.destroy();
    });

    runtimeMetrics.recordUpstreamTransport(false);
    if (!shouldSniffImageHeader) {
      writeCommonHeaders(0);
      nodeStream.pipe(res);
      return;
    }

    let headerChecked = false;
    const probeChunks: Buffer[] = [];
    let probeLen = 0;

    const flushInitial = (ended: boolean) => {
      if (headerChecked) return;
      headerChecked = true;
      const headBuf = Buffer.concat(probeChunks);
      const offset = findDisguisedTsOffset(headBuf);
      writeCommonHeaders(offset);
      if (offset > 0) {
        res.write(headBuf.subarray(offset));
      } else if (headBuf.length > 0) {
        res.write(headBuf);
      }
      probeChunks.length = 0;
      if (ended) {
        res.end();
      }
    };

    nodeStream.on('data', (chunk: Buffer) => {
      if (!headerChecked) {
        const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        probeChunks.push(b);
        probeLen += b.length;
        if (probeLen >= 512) {
          flushInitial(false);
        }
      } else if (!res.writableEnded) {
        if (!res.write(chunk)) {
          nodeStream.pause();
          res.once('drain', () => nodeStream.resume());
        }
      }
    });
    nodeStream.once('end', () => {
      if (!headerChecked) {
        flushInitial(true);
      } else if (!res.writableEnded) {
        res.end();
      }
    });
  } catch (err) {
    clearTimeout(hdrTimer);
    if (req.destroyed || res.writableEnded) return;
    const reason = err instanceof Error ? err.name || err.message : 'ts_stream_error';
    providerCircuitRegistry.recordFailure(hostKey, reason);
    if (res.headersSent) {
      res.end();
      return;
    }
    applyProxyCorsHeaders(res, reqId, req);
    res.setHeader('X-Signal-Failover', '1');
    res.status(503).end();
  }
}
