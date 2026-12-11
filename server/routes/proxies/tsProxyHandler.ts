import { spawn } from 'child_process';
import type express from 'express';
import { Readable } from 'stream';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { logger } from '../../utils/logger.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import {
  curlGetBuffer,
  getPreferredUpstreamUa,
  isDvbHeadendStream,
  markHostNeedsCurlFallback,
  resolveKnownUpstreamReferer,
  shouldBypassNodeFetch,
} from '../../extractors/httpHelpers.ts';
import {
  applyProxyCorsHeaders,
  classifyStreamErrorReason,
  findDisguisedTsOffset,
  getOrCreateRequestId,
  sanitizeUrlForDiagnosticLog,
} from './proxyUtils.ts';
import { remuxDvbTsToAac } from './dvbTranscoder.ts';
import { runtimeMetrics } from '../../services/runtimeMetricsCollector.ts';
import { observability } from '../../services/observabilityService.ts';
import { getWarmPrefetchedSegment } from './liveManifestWarmCache.ts';
import {
  markStreamHealthy,
  reportStreamInterruption,
} from '../../services/streamStabilityTracker.ts';
import {
  enforceRangePolicy,
  resolveDomainHeaderProfile,
  stripProxyAndInternalHeaders,
} from './domainHeaderProfiles.ts';
import {
  acquireHostTrafficSlot,
  markHostRateLimitCooldown,
  recordStreamStageEvent,
} from '../../services/hostTrafficController.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { getSpainProxyUrlForTarget } from '../../services/spainVpnGatewayService.ts';

const TS_CURL_MAX_BUFFER_BYTES = 8 * 1024 * 1024;
const tsUrlFailureCooldown = new LruTtlCache<string, { status: number; reason: string }>(400, 15_000);

export function clearTsProxyFailureCooldownForTest(): void {
  tsUrlFailureCooldown.clear();
}

export async function handleTsProxy(req: express.Request, res: express.Response): Promise<void> {
  const reqId = getOrCreateRequestId(req);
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

  const cooledTs = tsUrlFailureCooldown.get(targetUrl);
  if (cooledTs && req.query.bypass_cooldown !== '1') {
    applyProxyCorsHeaders(res, reqId);
    res.setHeader('X-Riffan-Failure-Reason', `upstream_cooldown:${cooledTs.reason}`);
    res.status(424).end();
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

  const domainProfile = resolveDomainHeaderProfile(
    targetUrl,
    referer ? { Referer: referer } : undefined
  );

  if (req.method === 'HEAD') {
    if (effectiveForceAac) {
      try {
        const remuxedBuf = await remuxDvbTsToAac(targetUrl, referer, true);
        if (req.destroyed || res.writableEnded) return;
        if (!remuxedBuf || remuxedBuf.length < 564 || remuxedBuf[0] !== 0x47) {
          res.status(424).end();
          return;
        }
        applyProxyCorsHeaders(res, reqId);
        res.status(200);
        res.setHeader('Content-Type', 'video/mp2t');
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Content-Length', String(remuxedBuf.length));
        res.end();
        return;
      } catch {
        if (!res.writableEnded) res.status(424).end();
        return;
      }
    }
    const defaultHeadCt = isUrlSubtitle
      ? 'text/vtt; charset=utf-8'
      : isUrlMp4
      ? 'video/mp4'
      : 'video/mp2t';
    const headAbortCtrl = new AbortController();
    const onHeadClose = () => {
      if (!res.writableEnded) headAbortCtrl.abort();
    };
    req.once('close', onHeadClose);
    try {
      const upstream = await streamingFetch(targetUrl, {
        method: 'HEAD',
        headers: stripProxyAndInternalHeaders(domainProfile.headers),
        timeoutMs: 5000,
        signal: headAbortCtrl.signal,
        stageHint: 'segment_http',
      });
      if (headAbortCtrl.signal.aborted || res.writableEnded) return;
      applyProxyCorsHeaders(res, reqId);
      res.status(upstream.status);
      res.setHeader('Content-Type', defaultHeadCt);
      res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
      const cl = upstream.headers.get('content-length');
      if (cl) res.setHeader('Content-Length', cl);
      res.end();
      return;
    } catch {
      if (headAbortCtrl.signal.aborted || res.writableEnded) return;
      applyProxyCorsHeaders(res, reqId);
      res.status(200);
      res.setHeader('Content-Type', defaultHeadCt);
      res.setHeader('Accept-Ranges', 'bytes');
      res.end();
      return;
    } finally {
      req.off('close', onHeadClose);
    }
  }

  if (effectiveForceAac) {
    const remuxStartedAt = Date.now();
    try {
      const remuxedBuf = await remuxDvbTsToAac(targetUrl, referer, true);
      if (req.destroyed || res.writableEnded) return;
      if (!remuxedBuf || remuxedBuf.length < 564 || remuxedBuf[0] !== 0x47) {
        const target = sanitizeUrlForDiagnosticLog(targetUrl);
        logger.warn(
          {
            reqId,
            host: target.host,
            path: target.path,
            reason: 'dvb_aac_remux_empty',
            elapsedMs: Date.now() - remuxStartedAt,
          },
          'ts_proxy_remux_failed'
        );
        applyProxyCorsHeaders(res, reqId);
        res.setHeader('X-Riffan-Failure-Reason', 'dvb_aac_remux_empty');
        res.status(424).end();
        return;
      }
      applyProxyCorsHeaders(res, reqId);
      res.setHeader('Content-Type', 'video/mp2t');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=20');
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
    } catch (remuxErr) {
      if (req.destroyed || res.writableEnded) return;
      const target = sanitizeUrlForDiagnosticLog(targetUrl);
      const reason = classifyStreamErrorReason(remuxErr);
      logger.warn(
        { reqId, host: target.host, path: target.path, reason, elapsedMs: Date.now() - remuxStartedAt },
        'ts_proxy_remux_failed'
      );
      applyProxyCorsHeaders(res, reqId);
      res.setHeader('X-Riffan-Failure-Reason', reason);
      res.status(424).end();
      return;
    }
  }

  if (!effectiveForceAac && !isUrlSubtitle && !isUrlMp4 && !req.headers.range) {
    const warmSeg = getWarmPrefetchedSegment(targetUrl);
    if (warmSeg && warmSeg.buffer.length > 0) {
      const stripOffset = findDisguisedTsOffset(warmSeg.buffer);
      const outBuf = stripOffset > 0 ? warmSeg.buffer.subarray(stripOffset) : warmSeg.buffer;
      applyProxyCorsHeaders(res, reqId);
      res.status(200);
      res.setHeader('Content-Type', 'video/mp2t');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Length', String(outBuf.length));
      runtimeMetrics.recordUpstreamTransport(false, outBuf.length);
      res.end(outBuf);
      return;
    }
  }

  let headers: Record<string, string> = { ...domainProfile.headers };

  const rawRange = String(req.headers.range || '');
  const rangeMatch = rawRange.match(/^bytes=(\d+)-(\d*)$/i);
  // For iOS Safari & LG webOS initial Range: bytes=0-... probes on non-fMP4 TS segments,
  // defer truncating upstream bytes until we strip any disguised PNG/GIF/JPEG header bytes!
  const isInitialByteZeroRangeProbe =
    Boolean(rangeMatch && parseInt(rangeMatch[1], 10) === 0 && !isUrlMp4);

  if (req.headers.range && !isInitialByteZeroRangeProbe) {
    headers['Range'] = req.headers.range;
  }
  headers = enforceRangePolicy(targetUrl, stripProxyAndInternalHeaders(headers));

  const startedAt = Date.now();
  const hdrCtrl = new AbortController();
  const hdrTimer = setTimeout(() => hdrCtrl.abort(), 10_000);
  hdrTimer.unref?.();
  let clientAborted = false;
  const onHdrClose = () => {
    if (!res.writableEnded) {
      clientAborted = true;
      hdrCtrl.abort();
    }
  };
  req.once('close', onHdrClose);
  res.once('finish', () => req.off('close', onHdrClose));

  const isLiveSportsStreamHost =
    /footunder\.online|7odxv0l067ka\.net|futlivehd\.com|streamxhd\.(?:sbs|st)|tilinhd\.lol/i.test(
      targetUrl
    );

  let releaseSlot: (() => void) | null = null;
  const freeSlot = () => {
    if (releaseSlot) {
      const fn = releaseSlot;
      releaseSlot = null;
      fn();
    }
  };
  res.once('close', freeSlot);
  res.once('finish', freeSlot);

  try {
    releaseSlot = await acquireHostTrafficSlot(targetUrl, {
      priority: 'interactive',
      signal: hdrCtrl.signal,
    });
    if (!isLiveSportsStreamHost && shouldBypassNodeFetch(targetUrl)) {
      throw new Error('Use fast curl/h2 fallback');
    }
    let upstream = await streamingFetch(targetUrl, {
      headers,
      signal: hdrCtrl.signal,
      timeoutMs: 10_000,
      stageHint: 'segment_http',
    });
    if (
      (upstream.status === 400 ||
        upstream.status === 401 ||
        upstream.status === 403 ||
        upstream.status === 406 ||
        upstream.status === 416) &&
      (headers['Origin'] || headers['Referer'] || headers['Range'])
    ) {
      void upstream.body?.cancel?.().catch(() => {});
      if (headers['Origin'] || (headers['Range'] && (upstream.status === 403 || upstream.status === 416))) {
        const retryBaseHeaders: Record<string, string> = { ...headers };
        delete retryBaseHeaders['Origin'];
        const noOriginHeaders = enforceRangePolicy(targetUrl, retryBaseHeaders, {
          stripRangeOnRetry: upstream.status === 403 || upstream.status === 416,
        });
        const retryResp = await streamingFetch(targetUrl, {
          headers: noOriginHeaders,
          signal: hdrCtrl.signal,
          timeoutMs: 7500,
          stageHint: 'segment_http',
        }).catch(() => null);
        if (retryResp && retryResp.ok && retryResp.body) {
          upstream = retryResp;
        } else if (retryResp) {
          void retryResp.body?.cancel?.().catch(() => {});
        }
      }
      if ((!upstream.ok || !upstream.body) && (headers['Referer'] || headers['Range']) && !hdrCtrl.signal.aborted) {
        const cleanRetryHeaders = enforceRangePolicy(
          targetUrl,
          stripProxyAndInternalHeaders({
            'User-Agent': headers['User-Agent'] || domainProfile.userAgent || getPreferredUpstreamUa(targetUrl),
            Accept: '*/*',
          }),
          { stripRangeOnRetry: true }
        );
        const retryClean = await streamingFetch(targetUrl, {
          headers: cleanRetryHeaders,
          signal: hdrCtrl.signal,
          timeoutMs: 6500,
          stageHint: 'segment_http',
        }).catch(() => null);
        if (retryClean && retryClean.ok && retryClean.body) {
          upstream = retryClean;
        } else if (retryClean) {
          void retryClean.body?.cancel?.().catch(() => {});
        }
      }
    } else if (upstream.status >= 500 || upstream.status === 429) {
      if (upstream.status === 429 || upstream.status === 503) {
        markHostRateLimitCooldown(targetUrl, 3_000);
      }
      void upstream.body?.cancel?.().catch(() => {});
      await new Promise((r) => setTimeout(r, 180));
      if (!hdrCtrl.signal.aborted) {
        const retryResp = await streamingFetch(targetUrl, {
          headers,
          signal: hdrCtrl.signal,
          timeoutMs: 9000,
          stageHint: 'segment_http',
        }).catch(() => null);
        if (retryResp && retryResp.ok && retryResp.body) {
          upstream = retryResp;
        } else if (retryResp) {
          void retryResp.body?.cancel?.().catch(() => {});
        }
      }
    }
    clearTimeout(hdrTimer);
    const upstreamOpenMs = Date.now() - startedAt;
    recordStreamStageEvent({
      stage: 'segment_http',
      ok: upstream.ok,
      targetOrHost: targetUrl,
      statusCode: upstream.status,
      error: upstream.ok ? undefined : `HTTP ${upstream.status}`,
      latencyMs: upstreamOpenMs,
    });
    if (upstreamOpenMs >= 2500) {
      const target = sanitizeUrlForDiagnosticLog(targetUrl);
      observability.recordLatency('stream', upstreamOpenMs, {
        slowThresholdMs: 2500,
        requestId: reqId,
        message: 'ts_proxy_upstream_slow',
        context: { host: target.host, path: target.path, status: upstream.status },
      });
    } else {
      observability.recordLatency('stream', upstreamOpenMs);
    }
    if (!upstream.ok || !upstream.body) {
      if (
        isUrlMp4 &&
        (upstream.status === 429 ||
          upstream.status === 403 ||
          upstream.status === 404 ||
          upstream.status === 410)
      ) {
        const target = sanitizeUrlForDiagnosticLog(targetUrl);
        logger.warn(
          { component: 'stream', reqId, host: target.host, path: target.path, upstreamStatus: upstream.status, elapsedMs: upstreamOpenMs },
          'ts_proxy_mp4_http_rejected'
        );
        try {
          await upstream.body?.cancel?.();
        } catch {
          // ignore
        }
        res.status(upstream.status === 429 ? 429 : 424).end();
        return;
      }
      throw new Error(`TS upstream ${upstream.status}`);
    }

    const rawCt = (upstream.headers.get('content-type') || '').toLowerCase();
    if (
      isUrlMp4 &&
      (rawCt.startsWith('text/html') || rawCt.includes('application/json'))
    ) {
      try {
        await upstream.body?.cancel?.();
      } catch {
        // ignore
      }
      res.status(424).end();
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

    // Always strip disguised image headers on !isUrlMp4 even on Safari/webOS Range: bytes=0-... probes!
    const shouldSniffImageHeader =
      !isUrlMp4 &&
      !isSubtitleContent &&
      isDisguisedSegment &&
      (!req.headers.range || isInitialByteZeroRangeProbe);

    const cl = upstream.headers.get('content-length');
    const cr = upstream.headers.get('content-range');
    const ar = upstream.headers.get('accept-ranges');

    // When Safari sends Range: bytes=0-1 or bytes=0-65535 on a disguised TS segment, read bounded head bytes & slice cleanly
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
      applyProxyCorsHeaders(res, reqId);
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
      applyProxyCorsHeaders(res, reqId);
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
      if (ar) res.setHeader('Accept-Ranges', ar);
    };

    const nodeStream = Readable.fromWeb(upstream.body as never);
    runtimeMetrics.adjustActiveMediaStreams(1);
    let bytesSent = 0;
    let streamMetricClosed = false;
    const releaseStreamMetric = () => {
      if (streamMetricClosed) return;
      streamMetricClosed = true;
      runtimeMetrics.adjustActiveMediaStreams(-1);
      runtimeMetrics.recordUpstreamTransport(false, bytesSent);
    };
    res.once('close', releaseStreamMetric);
    res.once('finish', releaseStreamMetric);

    let streamIdleTimer: ReturnType<typeof setTimeout> | null = null;
    const expectedCl = cl && Number.isFinite(Number(cl)) && Number(cl) > 0 ? Number(cl) : 0;
    const tsSessionKey = `ts:${targetUrl}`;
    let streamTimedOut = false;
    let streamErrored = false;

    const noteBytes = (len: number) => {
      bytesSent += len;
      if (bytesSent >= 65_536) {
        markStreamHealthy(tsSessionKey, {
          component: 'hls-proxy',
          url: targetUrl,
          bytes: len,
        });
      }
    };

    const armIdleTimer = () => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      streamIdleTimer = setTimeout(() => {
        streamTimedOut = true;
        if (!clientAborted) {
          reportStreamInterruption(tsSessionKey, {
            cutReason: 'ts_idle_read_timeout',
            component: 'hls-proxy',
            requestId: reqId,
            url: targetUrl,
            bytesDelivered: bytesSent,
            level: 'warn',
          });
        }
        nodeStream.destroy();
      }, 20_000);
      streamIdleTimer.unref?.();
    };
    armIdleTimer();
    nodeStream.on('data', (chunk: Buffer) => {
      armIdleTimer();
      noteBytes(Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk || '')));
    });
    nodeStream.once('end', () => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      if (
        !clientAborted &&
        !streamTimedOut &&
        !streamErrored &&
        expectedCl > 0 &&
        bytesSent < expectedCl
      ) {
        reportStreamInterruption(tsSessionKey, {
          cutReason: 'ts_truncated_body',
          component: 'hls-proxy',
          requestId: reqId,
          url: targetUrl,
          bytesDelivered: bytesSent,
          level: 'warn',
          extraContext: { expectedBytes: expectedCl },
        });
      }
    });
    nodeStream.once('close', () => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      releaseStreamMetric();
    });
    nodeStream.on('error', (streamErr) => {
      streamErrored = true;
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      releaseStreamMetric();
      if (!clientAborted) {
        reportStreamInterruption(tsSessionKey, {
          cutReason: classifyStreamErrorReason(streamErr),
          component: 'hls-proxy',
          requestId: reqId,
          url: targetUrl,
          bytesDelivered: bytesSent,
          level: 'warn',
        });
      }
      if (!res.headersSent) res.status(424);
      if (!res.writableEnded) res.end();
    });
    const onStreamClose = () => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      releaseStreamMetric();
      if (!res.writableEnded) clientAborted = true;
      if (!res.writableEnded && !nodeStream.destroyed) nodeStream.destroy();
    };
    req.once('close', onStreamClose);
    res.once('finish', () => req.off('close', onStreamClose));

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
    const errMsg = err instanceof Error ? err.message : String(err);
    const upstreamStatusMatch = errMsg.match(/^TS upstream (\d{3})$/);
    const upstreamStatus = upstreamStatusMatch ? Number.parseInt(upstreamStatusMatch[1], 10) : 0;
    const primaryReason = classifyStreamErrorReason(err, upstreamStatus || undefined);
    if (
      upstreamStatus === 400 ||
      upstreamStatus === 403 ||
      upstreamStatus === 404 ||
      upstreamStatus === 410 ||
      upstreamStatus === 503
    ) {
      tsUrlFailureCooldown.set(targetUrl, {
        status: upstreamStatus,
        reason: primaryReason,
      });
    }
    if (!errMsg.startsWith('TS upstream ') && !errMsg.includes('Use fast curl')) {
      markHostNeedsCurlFallback(targetUrl);
    }
    if (res.headersSent) {
      res.end();
      return;
    }
    if (upstreamStatus === 400 || upstreamStatus === 404 || upstreamStatus === 410) {
      applyProxyCorsHeaders(res, reqId);
      res.setHeader('X-Riffan-Failure-Reason', primaryReason);
      res.status(424).end();
      return;
    }
    if (!rangeMatch) {
      await new Promise<void>((resolve) => {
        const args = [
          '-4',
          '-sS',
          '-L',
          '-k',
          '--proto',
          '=http,https',
          '--proto-redir',
          '=http,https',
          '--max-redirs',
          '5',
          '--connect-timeout',
          '5',
          '--max-time',
          '12',
        ];
        const curlProxyUrl = getSpainProxyUrlForTarget(targetUrl);
        if (curlProxyUrl) {
          args.push('--proxy', curlProxyUrl);
        }
        for (const [k, v] of Object.entries(headers)) {
          if (v) args.push('-H', `${k}: ${String(v).replace(/[\r\n\0]+/g, ' ')}`);
        }
        args.push('--', targetUrl);
        const child = spawn('curl', args, { stdio: ['ignore', 'pipe', 'pipe'] });
        let headerFlushed = false;
        const headChunks: Buffer[] = [];
        let headLen = 0;
        let curlStderr = '';
        child.stderr.on('data', (chunk: Buffer) => {
          curlStderr = (curlStderr + chunk.toString('utf8')).slice(-240);
        });

        const finishEarly = (statusCode: number, failReason: string) => {
          const target = sanitizeUrlForDiagnosticLog(targetUrl);
          logger.warn(
            {
              reqId,
              host: target.host,
              path: target.path,
              upstreamStatus,
              reason: failReason,
              primaryReason,
              curlStderr: curlStderr.trim() || undefined,
              elapsedMs: Date.now() - startedAt,
            },
            'ts_proxy_curl_failed'
          );
          if (!res.headersSent) {
            applyProxyCorsHeaders(res, reqId);
            res.setHeader('X-Riffan-Failure-Reason', failReason);
            res.status(statusCode);
          }
          if (!res.writableEnded) res.end();
          try {
            child.kill('SIGKILL');
          } catch {
            // ignore
          }
          resolve();
        };

        const flushHead = (ended: boolean) => {
          if (headerFlushed) return;
          headerFlushed = true;
          const headBuf = Buffer.concat(headChunks);
          headChunks.length = 0;
          if (headBuf.length === 0) {
            return finishEarly(424, primaryReason || 'curl_empty_body');
          }
          const headProbe = headBuf.subarray(0, Math.min(headBuf.length, 64)).toString('utf8').trimStart();
          if (/^(<!doctype|<html\b|<head\b|<body\b)/i.test(headProbe)) {
            return finishEarly(424, 'invalid_segment_html');
          }
          const boxType = headBuf.length >= 8 ? headBuf.subarray(4, 8).toString('ascii') : '';
          const isFmp4 =
            isUrlMp4 ||
            boxType === 'ftyp' ||
            boxType === 'styp' ||
            boxType === 'moof' ||
            boxType === 'sidx';
          let cleanHead = headBuf;
          if (!isFmp4) {
            const tsOff = findDisguisedTsOffset(headBuf);
            if (tsOff > 0) cleanHead = headBuf.subarray(tsOff);
          }
          res.status(200);
          applyProxyCorsHeaders(res, reqId);
          res.setHeader('Content-Type', isFmp4 ? 'video/mp4' : 'video/mp2t');
          if (cleanHead.length > 0) {
            res.write(cleanHead);
            runtimeMetrics.recordUpstreamTransport(true, cleanHead.length);
          }
          if (ended && !res.writableEnded) {
            res.end();
            resolve();
          }
        };

        let curlBytesSent = 0;
        const onCurlClose = () => {
          if (!res.writableEnded) {
            clientAborted = true;
            try {
              child.kill('SIGKILL');
            } catch {
              // ignore
            }
          }
          resolve();
        };
        req.once('close', onCurlClose);
        child.once('close', () => req.off('close', onCurlClose));

        child.stdout.on('data', (chunk: Buffer) => {
          if (req.destroyed || res.writableEnded) return;
          const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          curlBytesSent += b.length;
          if (!headerFlushed) {
            headChunks.push(b);
            headLen += b.length;
            if (headLen >= 512) flushHead(false);
          } else {
            runtimeMetrics.recordUpstreamTransport(true, b.length);
            if (curlBytesSent >= 65_536) {
              markStreamHealthy(`ts:${targetUrl}`, {
                component: 'hls-proxy',
                url: targetUrl,
                bytes: b.length,
              });
            }
            if (!res.write(b)) {
              child.stdout.pause();
              res.once('drain', () => child.stdout.resume());
            }
          }
        });

        child.on('close', (code) => {
          if (!headerFlushed) {
            flushHead(true);
          } else {
            if (code !== 0 && !clientAborted) {
              reportStreamInterruption(`ts:${targetUrl}`, {
                cutReason: 'ts_curl_midstream_abort',
                component: 'hls-proxy',
                requestId: reqId,
                url: targetUrl,
                bytesDelivered: curlBytesSent,
                level: 'warn',
                extraContext: { curlExitCode: code ?? -1 },
              });
            }
            if (!res.writableEnded) {
              res.end();
            }
          }
          resolve();
        });

        child.on('error', () => {
          finishEarly(424, 'curl_spawn_error');
        });
      });
      return;
    }

    try {
      const buf = await curlGetBuffer(targetUrl, headers, 10);
      if (req.destroyed || res.writableEnded) return;
      if (!buf || buf.length === 0 || buf.length > TS_CURL_MAX_BUFFER_BYTES) {
        const failReason =
          buf && buf.length > TS_CURL_MAX_BUFFER_BYTES
            ? 'segment_exceeds_buffer_cap'
            : primaryReason || 'curl_empty_body';
        tsUrlFailureCooldown.set(targetUrl, { status: 424, reason: failReason });
        const target = sanitizeUrlForDiagnosticLog(targetUrl);
        logger.warn(
          {
            reqId,
            host: target.host,
            path: target.path,
            upstreamStatus,
            reason: failReason,
            elapsedMs: Date.now() - startedAt,
          },
          'ts_proxy_upstream_failed'
        );
        applyProxyCorsHeaders(res, reqId);
        res.setHeader('X-Riffan-Failure-Reason', failReason);
        res.status(424).end();
        return;
      }
      const headProbe = buf.subarray(0, Math.min(buf.length, 64)).toString('utf8').trimStart();
      if (/^(<!doctype|<html\b|<head\b|<body\b)/i.test(headProbe)) {
        const target = sanitizeUrlForDiagnosticLog(targetUrl);
        logger.warn(
          {
            reqId,
            host: target.host,
            path: target.path,
            upstreamStatus,
            reason: 'invalid_segment_html',
            elapsedMs: Date.now() - startedAt,
          },
          'ts_proxy_upstream_failed'
        );
        applyProxyCorsHeaders(res, reqId);
        res.setHeader('X-Riffan-Failure-Reason', 'invalid_segment_html');
        res.status(424).end();
        return;
      }
      const boxType = buf.length >= 8 ? buf.subarray(4, 8).toString('ascii') : '';
      const isFmp4Buffer =
        isUrlMp4 ||
        boxType === 'ftyp' ||
        boxType === 'styp' ||
        boxType === 'moof' ||
        boxType === 'sidx';

      let cleanFullBuf = buf;
      if (!isFmp4Buffer) {
        const tsOff = findDisguisedTsOffset(buf);
        if (tsOff > 0) cleanFullBuf = buf.subarray(tsOff);
      }

      let outBuf = cleanFullBuf;
      let statusCode = 200;
      if (rangeMatch) {
        const start = parseInt(rangeMatch[1], 10);
        const rawEnd = rangeMatch[2] ? parseInt(rangeMatch[2], 10) : cleanFullBuf.length - 1;
        if (start >= 0 && start < cleanFullBuf.length) {
          const end = Math.min(cleanFullBuf.length - 1, Math.max(start, rawEnd));
          outBuf = cleanFullBuf.subarray(start, end + 1);
          statusCode = 206;
          res.setHeader('Content-Range', `bytes ${start}-${end}/${cleanFullBuf.length}`);
          res.setHeader('Accept-Ranges', 'bytes');
        }
      }

      res.status(statusCode);
      applyProxyCorsHeaders(res, reqId);
      res.setHeader('Content-Type', isFmp4Buffer ? 'video/mp4' : 'video/mp2t');
      res.setHeader('Content-Length', String(outBuf.length));
      runtimeMetrics.recordUpstreamTransport(true, outBuf.length);
      res.end(outBuf);
    } catch {
      if (!res.headersSent) res.status(424);
      res.end();
    }
  }
}
