import { spawn } from 'child_process';
import type express from 'express';
import { tryTurboStream } from './turboStreamProxy.ts';
import { Readable } from 'stream';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { logger } from '../../utils/logger.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import { shouldEscalateToStealthTls } from '../../utils/stealthHttpClient.ts';
import {
  clearHostCurlFallbackFailure,
  curlGetBuffer,
  getPreferredUpstreamUa,
  isCleanAacPublicCdnUrl,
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
import { processBudgetGuard } from '../../services/processBudgetGuard.ts';
import { observability } from '../../services/observabilityService.ts';
import {
  getWarmPrefetchedSegment,
  notifyVodPlaybackPosition,
  scheduleVodLookaheadPrefetch,
  storeWarmSegmentEntry,
  VOD_WARM_SEGMENT_CACHE_TTL_MS,
  waitForInFlightWarmSegment,
} from './liveManifestWarmCache.ts';
import {
  isHostMarkedRangeUnsupported,
  streamRangeAccelerated,
} from './rangeAcceleratedFetch.ts';
import {
  getCachedLiveTsSegment,
  MAX_LIVE_TS_SEGMENT_BYTES,
  setCachedLiveTsSegment,
} from './liveSegmentCache.ts';
import { ingestReplaySegment } from '../../services/liveReplayRingBuffer.ts';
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
import { recordServerProxySpan } from '../../services/playbackDiagnosticLog.ts';
import {
  getRecommendedVodLookahead,
  isVodHostThrottled,
  recordVodHostOutcome,
  recordVodHostThroughput,
} from '../../services/vodHostCircuitBreaker.ts';

const TS_CURL_MAX_BUFFER_BYTES = 8 * 1024 * 1024;
const tsUrlFailureCooldown = new LruTtlCache<string, { status: number; reason: string }>(400, 15_000);

export function clearTsProxyFailureCooldownForTest(): void {
  tsUrlFailureCooldown.clear();
}

export async function handleTsProxy(req: express.Request, res: express.Response): Promise<void> {
  const reqStartedMs = Date.now();
  const reqId = getOrCreateRequestId(req);
  const targetUrl = String(req.query.url || '');
  const replayChannelId = String(req.query.channelId || '').trim();
  const referer = resolveKnownUpstreamReferer(targetUrl, String(req.query.referer || ''));
  const forceAac =
    (req.query.aac === '1' && !isCleanAacPublicCdnUrl(targetUrl)) ||
    isDvbHeadendStream(targetUrl);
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

  // On modern Node.js (18/20/22+), `req` emits 'close' as soon as the GET request body
  // finishes reading — long before `res` finishes! Always observe `res` close while
  // `!res.writableEnded` so we only cancel upstream work on a real client disconnect.
  const isResponseClosed = (): boolean => Boolean(res.destroyed || res.writableEnded);
  const onClientDisconnect = (cb: () => void): (() => void) => {
    let fired = false;
    const handleClose = () => {
      if (fired || res.writableEnded) return;
      fired = true;
      cb();
    };
    const handleFinish = () => {
      res.off('close', handleClose);
    };
    res.once('close', handleClose);
    res.once('finish', handleFinish);
    return () => {
      res.off('close', handleClose);
      res.off('finish', handleFinish);
    };
  };

  const reqTraceId =
    typeof req.headers['x-riffan-trace-id'] === 'string'
      ? req.headers['x-riffan-trace-id']
      : undefined;
  res.once('finish', () => {
    const totalMs = Math.max(0, Date.now() - reqStartedMs);
    const routeMode = String(res.getHeader('X-Riffan-Media-Route') || 'legacy').toLowerCase();
    const turboEdge = String(res.getHeader('X-Riffan-Turbo-Edge') || '') === '1';
    const turboCache = String(res.getHeader('X-Riffan-Turbo-Cache') || 'none');
    const failureHdr = res.getHeader('X-Riffan-Failure-Reason');
    const fallbackReason =
      typeof failureHdr === 'string' && failureHdr.trim() ? failureHdr.trim() : undefined;
    // Record TS/MP4 spans when slow, failed, redirected to Turbo, or carrying a failure reason
    if (
      totalMs >= 900 ||
      res.statusCode >= 400 ||
      routeMode !== 'legacy' ||
      Boolean(fallbackReason)
    ) {
      const contentLen = Number(res.getHeader('Content-Length'));
      recordServerProxySpan({
        traceId: reqTraceId,
        endpoint: 'ts-proxy',
        method: req.method,
        isRange: typeof req.headers.range === 'string' && req.headers.range.trim().length > 0,
        isHead: req.method === 'HEAD',
        targetUrlOrHost: targetUrl,
        routeMode,
        turboEdge,
        turboCache,
        statusCode: res.statusCode,
        totalMs,
        bytes: Number.isFinite(contentLen) && contentLen > 0 ? contentLen : undefined,
        fallbackReason,
      });
    }
  });

  const requiresLegacy =
    forceAac ||
    isDvbHeadendStream(targetUrl) ||
    shouldBypassNodeFetch(targetUrl) ||
    Boolean(getSpainProxyUrlForTarget(targetUrl));
  if (await tryTurboStream(req, res, targetUrl, 'binary', requiresLegacy, { referer })) return;

  const cooledTs = tsUrlFailureCooldown.get(targetUrl);
  if (cooledTs && req.query.bypass_cooldown !== '1') {
    applyProxyCorsHeaders(res, reqId);
    res.setHeader('X-Riffan-Failure-Reason', `upstream_cooldown:${cooledTs.reason}`);
    res.status(424).end();
    return;
  }

  runtimeMetrics.recordMediaRequest('ts');

  const isUrlSubtitle = /\.(vtt|webvtt|srt)(\?|$)/i.test(targetUrl);
  const isRbtvDisguisedTs =
    /\/cfall\/s\d+\//i.test(targetUrl) ||
    /(?:^|\.|\/\/)(?:[a-z0-9-]+\.)?(?:cdq805neth|c6v3rich82xy8wdiscussion|4kjwn7originaltyd4e7consist)\.xyz/i.test(
      targetUrl
    );
  const isUrlMp4 =
    !isRbtvDisguisedTs &&
    (/\.mp4$/i.test(req.path) ||
      /\.(m4s|mp4|cmfv|cmfa)(\?|$)/i.test(targetUrl) ||
      /\/segs\/[^/]+\/init\./i.test(targetUrl) ||
      /bcdn\.hakunaymatata\.com/i.test(targetUrl) ||
      /[?&](?:mime|type)=video(?:%2F|\/)mp4/i.test(targetUrl));
  const effectiveForceAac = !isUrlSubtitle && !isUrlMp4 && forceAac;

  const domainProfile = resolveDomainHeaderProfile(
    targetUrl,
    referer ? { Referer: referer } : undefined
  );

  if (req.method === 'HEAD') {
    if (effectiveForceAac) {
      try {
        const remuxedBuf = await remuxDvbTsToAac(targetUrl, referer, true);
        if (isResponseClosed()) return;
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
    const offHeadClose = onClientDisconnect(() => {
      headAbortCtrl.abort();
    });
    try {
      const upstream = await streamingFetch(targetUrl, {
        method: 'HEAD',
        headers: stripProxyAndInternalHeaders(domainProfile.headers),
        timeoutMs: 5000,
        signal: headAbortCtrl.signal,
        stageHint: 'segment_http',
      });
      if (headAbortCtrl.signal.aborted || isResponseClosed()) return;
      applyProxyCorsHeaders(res, reqId);
      res.status(upstream.status);
      res.setHeader('Content-Type', defaultHeadCt);
      res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
      const cl = upstream.headers.get('content-length');
      if (cl) res.setHeader('Content-Length', cl);
      res.end();
      return;
    } catch {
      if (headAbortCtrl.signal.aborted || isResponseClosed()) return;
      applyProxyCorsHeaders(res, reqId);
      res.status(200);
      res.setHeader('Content-Type', defaultHeadCt);
      res.setHeader('Accept-Ranges', 'bytes');
      res.end();
      return;
    } finally {
      offHeadClose();
    }
  }

  if (effectiveForceAac) {
    const remuxStartedAt = Date.now();
    try {
      const remuxedBuf = await remuxDvbTsToAac(targetUrl, referer, true);
      if (isResponseClosed()) return;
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
      if (isResponseClosed()) return;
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

  const rawRange = String(req.headers.range || '');
  const rangeMatch = rawRange.match(/^bytes=(\d+)-(\d*)$/i);

  let lookaheadScheduled = false;
  const triggerVodLookaheadOnce = () => {
    if (lookaheadScheduled || effectiveForceAac || isUrlSubtitle || isUrlMp4) return;
    lookaheadScheduled = true;
    scheduleVodLookaheadPrefetch(targetUrl, referer, getRecommendedVodLookahead(targetUrl));
  };

  if (!effectiveForceAac && !isUrlSubtitle && !isUrlMp4) {
    // Immediately abort any stale background prefetches from an earlier timeline position on seek
    notifyVodPlaybackPosition(targetUrl);

    const serveCachedTsBuffer = (rawBuf: Buffer, contentType = 'video/mp2t'): boolean => {
      if (!rawBuf || rawBuf.length === 0) return false;
      const stripOffset = findDisguisedTsOffset(rawBuf);
      const cleanBuf = stripOffset > 0 ? rawBuf.subarray(stripOffset) : rawBuf;
      if (cleanBuf.length === 0) return false;
      applyProxyCorsHeaders(res, reqId);
      res.setHeader('Content-Type', contentType || 'video/mp2t');
      res.setHeader('Accept-Ranges', 'bytes');
      if (rangeMatch) {
        const start = parseInt(rangeMatch[1], 10);
        const rawEnd = rangeMatch[2] ? parseInt(rangeMatch[2], 10) : cleanBuf.length - 1;
        if (start >= 0 && start < cleanBuf.length) {
          const end = Math.min(cleanBuf.length - 1, Math.max(start, rawEnd));
          const slice = cleanBuf.subarray(start, end + 1);
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${cleanBuf.length}`);
          res.setHeader('Content-Length', String(slice.length));
          runtimeMetrics.recordUpstreamTransport(false, slice.length);
          res.end(slice);
          return true;
        }
        res.status(416);
        res.setHeader('Content-Range', `bytes */${cleanBuf.length}`);
        res.end();
        return true;
      }
      res.status(200);
      res.setHeader('Content-Length', String(cleanBuf.length));
      runtimeMetrics.recordUpstreamTransport(false, cleanBuf.length);
      res.end(cleanBuf);
      return true;
    };

    const cachedLiveSeg = getCachedLiveTsSegment(targetUrl);
    if (cachedLiveSeg && serveCachedTsBuffer(cachedLiveSeg.buf, cachedLiveSeg.contentType)) {
      triggerVodLookaheadOnce();
      return;
    }

    const warmSeg = getWarmPrefetchedSegment(targetUrl);
    if (warmSeg && warmSeg.buffer.length > 0) {
      const stripOffset = findDisguisedTsOffset(warmSeg.buffer);
      const cleanWarm = stripOffset > 0 ? warmSeg.buffer.subarray(stripOffset) : warmSeg.buffer;
      if (cleanWarm.length > 0 && cleanWarm.length <= MAX_LIVE_TS_SEGMENT_BYTES) {
        setCachedLiveTsSegment(targetUrl, cleanWarm, 'video/mp2t');
      }
      if (serveCachedTsBuffer(cleanWarm, 'video/mp2t')) {
        triggerVodLookaheadOnce();
        return;
      }
    }

    // If our lookahead prefetcher is ALREADY downloading this exact segment in RAM,
    // wait for it to finish instead of starting a redundant slow download from 0%.
    const waitCtrl = new AbortController();
    const offWaitClose = onClientDisconnect(() => {
      waitCtrl.abort();
    });
    try {
      const coalescedWarm = await waitForInFlightWarmSegment(targetUrl, waitCtrl.signal);
      if (waitCtrl.signal.aborted || isResponseClosed()) return;
      if (coalescedWarm && coalescedWarm.buffer.length > 0) {
        const stripOffset = findDisguisedTsOffset(coalescedWarm.buffer);
        const cleanWarm =
          stripOffset > 0 ? coalescedWarm.buffer.subarray(stripOffset) : coalescedWarm.buffer;
        if (cleanWarm.length > 0 && cleanWarm.length <= MAX_LIVE_TS_SEGMENT_BYTES) {
          setCachedLiveTsSegment(targetUrl, cleanWarm, 'video/mp2t');
        }
        if (serveCachedTsBuffer(cleanWarm, 'video/mp2t')) {
          triggerVodLookaheadOnce();
          return;
        }
      }
    } finally {
      offWaitClose();
    }

    // Progressive ordered multi-range accelerator for throttled VOD CDNs:
    // Streams chunk 0 (192 KB) directly to `res` in <1s while parts 1..4 download in parallel
    // on pooled keep-alive sockets with fresh-socket hedged tail retries.
    if (
      !req.headers.range &&
      isVodHostThrottled(targetUrl) &&
      !isHostMarkedRangeUnsupported(targetUrl)
    ) {
      const accelCtrl = new AbortController();
      const offAccelClose = onClientDisconnect(() => {
        accelCtrl.abort();
      });
      let releaseAccelSlot: (() => void) | null = null;
      const writeChunkWithBackpressure = async (buf: Buffer): Promise<boolean> => {
        if (accelCtrl.signal.aborted || isResponseClosed()) return false;
        if (buf.byteLength === 0) return true;
        runtimeMetrics.recordUpstreamTransport(false, buf.byteLength);
        if (res.write(buf)) return true;
        return new Promise<boolean>((resolve) => {
          const cleanupWait = () => {
            res.off('drain', onDrain);
            res.off('close', onGone);
            accelCtrl.signal.removeEventListener('abort', onGone);
          };
          const onDrain = () => {
            cleanupWait();
            resolve(!accelCtrl.signal.aborted && !isResponseClosed());
          };
          const onGone = () => {
            cleanupWait();
            resolve(false);
          };
          res.once('drain', onDrain);
          res.once('close', onGone);
          accelCtrl.signal.addEventListener('abort', onGone, { once: true });
        });
      };

      try {
        releaseAccelSlot = await acquireHostTrafficSlot(targetUrl, {
          priority: 'interactive',
          signal: accelCtrl.signal,
        });
        let stripOffset = 0;
        const outcome = await streamRangeAccelerated(
          targetUrl,
          domainProfile.headers,
          {
            onHeaders: async (info) => {
              if (accelCtrl.signal.aborted || isResponseClosed()) return false;
              stripOffset = findDisguisedTsOffset(info.firstChunk);
              const cleanFirst =
                stripOffset > 0 ? info.firstChunk.subarray(stripOffset) : info.firstChunk;
              const outTotalLen = Math.max(cleanFirst.byteLength, info.totalBytes - stripOffset);
              applyProxyCorsHeaders(res, reqId);
              res.status(200);
              res.setHeader('Content-Type', 'video/mp2t');
              res.setHeader('Accept-Ranges', 'bytes');
              res.setHeader('Content-Length', String(outTotalLen));
              const ok = await writeChunkWithBackpressure(cleanFirst);
              if (ok) {
                markStreamHealthy(`ts:${targetUrl}`, {
                  component: 'hls-proxy',
                  url: targetUrl,
                  bytes: cleanFirst.byteLength,
                });
                // Schedule next segments only after the user's current segment has begun streaming
                triggerVodLookaheadOnce();
              }
              return ok;
            },
            onPart: async (partBuf) => writeChunkWithBackpressure(partBuf),
          },
          {
            additionalParts: 4,
            hedgeDelayMs: 2_000,
            chunkTimeoutMs: 12_000,
            headerTimeoutMs: 5_500,
            signal: accelCtrl.signal,
          }
        );

        if (accelCtrl.signal.aborted || isResponseClosed()) return;
        if (outcome && outcome.started) {
          if (outcome.chunk0Bytes >= 128 * 1024 && outcome.chunk0ElapsedMs >= 100) {
            recordVodHostThroughput(targetUrl, outcome.chunk0Bytes, outcome.chunk0ElapsedMs);
          }
          if (outcome.completed && outcome.fullBuffer && outcome.fullBuffer.byteLength > 0) {
            const cleanFull =
              stripOffset > 0 ? outcome.fullBuffer.subarray(stripOffset) : outcome.fullBuffer;
            if (cleanFull.byteLength > 0) {
              storeWarmSegmentEntry(
                targetUrl,
                { status: 200, contentType: 'video/mp2t', buffer: cleanFull },
                VOD_WARM_SEGMENT_CACHE_TTL_MS
              );
              if (cleanFull.byteLength <= MAX_LIVE_TS_SEGMENT_BYTES) {
                setCachedLiveTsSegment(targetUrl, cleanFull, 'video/mp2t');
              }
            }
          }
          if (!res.writableEnded) {
            res.end();
          }
          return;
        }
      } catch {
        if (res.headersSent) {
          if (!res.writableEnded) res.end();
          return;
        }
      } finally {
        offAccelClose();
        releaseAccelSlot?.();
        releaseAccelSlot = null;
      }
    }
  }

  let headers: Record<string, string> = { ...domainProfile.headers };

  // For iOS Safari & LG webOS initial Range: bytes=0-... probes on non-fMP4 TS segments,
  // defer truncating upstream bytes until we strip any disguised PNG/GIF/JPEG header bytes!
  const isInitialByteZeroRangeProbe =
    Boolean(rangeMatch && parseInt(rangeMatch[1], 10) === 0 && !isUrlMp4);

  if (req.headers.range && !isInitialByteZeroRangeProbe) {
    headers['Range'] = req.headers.range;
  }
  headers = enforceRangePolicy(targetUrl, stripProxyAndInternalHeaders(headers));

  const isLiveSportsStreamHost =
    /footunder\.online|7odxv0l067ka\.net|futlivehd\.com|streamxhd\.(?:sbs|st)|tilinhd\.lol/i.test(
      targetUrl
    );
  // Stealth HTTP/2 (got-scraping) buffers the full HLS segment before returning the Response;
  // allow up to 28s on VOD segments so slow 1080p chunks aren't aborted mid-download while
  // direct sockets still enforce segHdrTimeoutMs on headers internally in streamingFetch.
  const allowSegmentStealth = !isUrlMp4 && !isInitialByteZeroRangeProbe;
  const segHdrTimeoutMs = !replayChannelId && !isLiveSportsStreamHost ? 14_000 : 10_000;
  const segAbortBudgetMs =
    allowSegmentStealth && !replayChannelId && !isLiveSportsStreamHost ? 28_000 : segHdrTimeoutMs;

  const startedAt = Date.now();
  const hdrCtrl = new AbortController();
  const hdrTimer = setTimeout(() => hdrCtrl.abort(), segAbortBudgetMs);
  hdrTimer.unref?.();
  let clientAborted = false;
  const offHdrClose = onClientDisconnect(() => {
    clientAborted = true;
    hdrCtrl.abort();
  });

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
    if (!isLiveSportsStreamHost && !shouldEscalateToStealthTls(targetUrl) && shouldBypassNodeFetch(targetUrl)) {
      throw new Error('Use fast curl/h2 fallback');
    }
    let upstream: Response;
    try {
      upstream = await streamingFetch(targetUrl, {
        headers,
        signal: hdrCtrl.signal,
        timeoutMs: segHdrTimeoutMs,
        stageHint: 'segment_http',
        allowStealthFallback: allowSegmentStealth,
      });
    } catch (firstErr) {
      const firstReason = classifyStreamErrorReason(firstErr);
      const isTransientConnect =
        !hdrCtrl.signal.aborted &&
        !clientAborted &&
        /timeout|reset|econn|socket|fetch_failed/i.test(firstReason);
      if (!isTransientConnect) {
        throw firstErr;
      }
      await new Promise<void>((resolve) => {
        if (hdrCtrl.signal.aborted) {
          resolve();
          return;
        }
        const onAbort = () => {
          clearTimeout(retryTimer);
          resolve();
        };
        const retryTimer = setTimeout(() => {
          hdrCtrl.signal.removeEventListener('abort', onAbort);
          resolve();
        }, 120);
        retryTimer.unref?.();
        hdrCtrl.signal.addEventListener('abort', onAbort, { once: true });
      });
      if (hdrCtrl.signal.aborted || clientAborted) {
        throw firstErr;
      }
      upstream = await streamingFetch(targetUrl, {
        headers,
        signal: hdrCtrl.signal,
        timeoutMs: segHdrTimeoutMs,
        stageHint: 'segment_http',
        allowStealthFallback: allowSegmentStealth,
      });
    }
    if (upstream.ok) {
      clearHostCurlFallbackFailure(targetUrl);
    }
    if (
      (upstream.status === 400 ||
        upstream.status === 401 ||
        upstream.status === 403 ||
        upstream.status === 406 ||
        upstream.status === 416) &&
      (headers['Origin'] || headers['Referer'] || headers['Range'])
    ) {
      void upstream.body?.cancel?.().catch(() => {});
      if (
        headers['Origin'] ||
        headers['Accept-Language'] ||
        (headers['Range'] && (upstream.status === 403 || upstream.status === 416))
      ) {
        const retryBaseHeaders: Record<string, string> = { ...headers };
        delete retryBaseHeaders['Origin'];
        if (!/(?:^|\.)fastream\.[a-z]+/i.test(targetUrl)) {
          delete retryBaseHeaders['Accept-Language'];
        }
        const noOriginHeaders = enforceRangePolicy(targetUrl, retryBaseHeaders, {
          stripRangeOnRetry: upstream.status === 403 || upstream.status === 416,
        });
        const retryResp = await streamingFetch(targetUrl, {
          headers: noOriginHeaders,
          signal: hdrCtrl.signal,
          timeoutMs: 7500,
          stageHint: 'segment_http',
          allowStealthFallback: allowSegmentStealth,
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
          allowStealthFallback: allowSegmentStealth,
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
      await new Promise<void>((resolve) => {
        if (hdrCtrl.signal.aborted) {
          resolve();
          return;
        }
        const onAbort = () => {
          clearTimeout(retryDelayTimer);
          resolve();
        };
        const retryDelayTimer = setTimeout(() => {
          hdrCtrl.signal.removeEventListener('abort', onAbort);
          resolve();
        }, 180);
        retryDelayTimer.unref?.();
        hdrCtrl.signal.addEventListener('abort', onAbort, { once: true });
      });
      if (!hdrCtrl.signal.aborted) {
        const retryResp = await streamingFetch(targetUrl, {
          headers,
          signal: hdrCtrl.signal,
          timeoutMs: 9000,
          stageHint: 'segment_http',
          allowStealthFallback: allowSegmentStealth,
        }).catch(() => null);
        if (retryResp && retryResp.ok && retryResp.body) {
          upstream = retryResp;
        } else if (retryResp) {
          void retryResp.body?.cancel?.().catch(() => {});
        }
      }
    }
    clearTimeout(hdrTimer);
    offHdrClose();
    if (upstream.ok) {
      triggerVodLookaheadOnce();
    }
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
        rawCt.startsWith('application/zip') ||
        rawCt.startsWith('application/json') ||
        rawCt.startsWith('audio/ogg') ||
        rawCt.startsWith('application/ogg') ||
        rawCt.startsWith('application/pdf') ||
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

    const isUnexpectedPartialOnPlainGet = !req.headers.range && upstream.status === 206;
    const writeCommonHeaders = (clAdjust = 0) => {
      res.status(isUnexpectedPartialOnPlainGet ? 200 : upstream.status);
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
      if (cr && !isUnexpectedPartialOnPlainGet) res.setHeader('Content-Range', cr);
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

    const canCacheLiveTs =
      !effectiveForceAac &&
      !isUrlSubtitle &&
      !isUrlMp4 &&
      !isSubtitleContent &&
      !req.headers.range &&
      !cr &&
      upstream.status === 200 &&
      (expectedCl === 0 || expectedCl <= MAX_LIVE_TS_SEGMENT_BYTES);
    let captureLiveCache = canCacheLiveTs;
    const liveCacheChunks: Buffer[] = [];
    let liveCacheBytes = 0;
    const pushLiveCacheChunk = (buf: Buffer) => {
      if (!captureLiveCache || buf.length === 0) return;
      if (liveCacheBytes + buf.length > MAX_LIVE_TS_SEGMENT_BYTES) {
        captureLiveCache = false;
        liveCacheChunks.length = 0;
        liveCacheBytes = 0;
        return;
      }
      liveCacheChunks.push(buf);
      liveCacheBytes += buf.length;
    };
    const commitLiveCacheIfClean = () => {
      if (
        !captureLiveCache ||
        liveCacheBytes <= 0 ||
        clientAborted ||
        streamTimedOut ||
        streamErrored ||
        (expectedCl > 0 && bytesSent < expectedCl)
      ) {
        liveCacheChunks.length = 0;
        return;
      }
      const fullBuf = Buffer.concat(liveCacheChunks, liveCacheBytes);
      liveCacheChunks.length = 0;
      const offset = shouldSniffImageHeader ? 0 : findDisguisedTsOffset(fullBuf);
      const cleanBuf = offset > 0 ? fullBuf.subarray(offset) : fullBuf;
      if (cleanBuf.length > 0 && cleanBuf.length <= MAX_LIVE_TS_SEGMENT_BYTES) {
        setCachedLiveTsSegment(targetUrl, cleanBuf, 'video/mp2t');
        if (replayChannelId) {
          ingestReplaySegment(replayChannelId, { buffer: cleanBuf, contentType: 'video/mp2t' });
        }
      }
    };

    let onDrainResume: (() => void) | null = null;
    let isPausedForBackpressure = false;
    const clearDrainListener = () => {
      if (onDrainResume) {
        res.off('drain', onDrainResume);
        onDrainResume = null;
      }
      isPausedForBackpressure = false;
    };

    const clearIdleTimer = () => {
      if (streamIdleTimer) {
        clearTimeout(streamIdleTimer);
        streamIdleTimer = null;
      }
    };

    const armIdleTimer = () => {
      if (isPausedForBackpressure) return;
      clearIdleTimer();
      streamIdleTimer = setTimeout(() => {
        if (isPausedForBackpressure) return;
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
          recordVodHostOutcome(targetUrl, false, Math.max(1, Date.now() - reqStartedMs));
        }
        nodeStream.destroy();
      }, 30_000);
      streamIdleTimer.unref?.();
    };
    armIdleTimer();
    nodeStream.on('data', (chunk: Buffer) => {
      armIdleTimer();
      const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk || ''));
      noteBytes(b.length);
      if (!shouldSniffImageHeader) {
        pushLiveCacheChunk(b);
      }
    });
    nodeStream.once('end', () => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      clearDrainListener();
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
        recordVodHostOutcome(targetUrl, false, Math.max(1, Date.now() - reqStartedMs));
      } else if (!clientAborted && !streamTimedOut && !streamErrored && bytesSent >= 128 * 1024) {
        recordVodHostThroughput(targetUrl, bytesSent, Math.max(1, Date.now() - reqStartedMs));
      }
      if (!shouldSniffImageHeader) {
        commitLiveCacheIfClean();
      }
    });
    nodeStream.once('close', () => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      clearDrainListener();
      releaseStreamMetric();
    });
    nodeStream.on('error', (streamErr) => {
      streamErrored = true;
      liveCacheChunks.length = 0;
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      clearDrainListener();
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
        recordVodHostOutcome(targetUrl, false, Math.max(1, Date.now() - reqStartedMs));
      }
      if (!res.headersSent) res.status(424);
      if (!res.writableEnded) res.end();
    });
    const offStreamClose = onClientDisconnect(() => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      clearDrainListener();
      releaseStreamMetric();
      clientAborted = true;
      if (!nodeStream.destroyed) nodeStream.destroy();
    });
    res.once('close', clearDrainListener);
    res.once('finish', () => {
      clearDrainListener();
      offStreamClose();
    });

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
      const initialOut = offset > 0 ? headBuf.subarray(offset) : headBuf;
      if (initialOut.length > 0) {
        pushLiveCacheChunk(initialOut);
        res.write(initialOut);
      }
      probeChunks.length = 0;
      if (ended) {
        commitLiveCacheIfClean();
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
        const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        pushLiveCacheChunk(b);
        if (!res.write(b)) {
          isPausedForBackpressure = true;
          clearIdleTimer();
          nodeStream.pause();
          if (!onDrainResume) {
            onDrainResume = () => {
              onDrainResume = null;
              isPausedForBackpressure = false;
              if (!nodeStream.destroyed && !res.writableEnded) {
                armIdleTimer();
                nodeStream.resume();
              }
            };
            res.once('drain', onDrainResume);
          }
        }
      }
    });
    nodeStream.once('end', () => {
      if (!headerChecked) {
        flushInitial(true);
      } else {
        commitLiveCacheIfClean();
        if (!res.writableEnded) {
          res.end();
        }
      }
    });
  } catch (err) {
    clearTimeout(hdrTimer);
    offHdrClose();
    if (clientAborted || isResponseClosed()) return;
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
      if (clientAborted || isResponseClosed()) return;
      const curlSlotCtrl = new AbortController();
      const offCurlSlotClose = onClientDisconnect(() => {
        clientAborted = true;
        curlSlotCtrl.abort();
      });
      let releaseCurlSlot: (() => void) | null = null;
      try {
        releaseCurlSlot = await processBudgetGuard.acquireSlot('curl', {
          label: 'ts-proxy-curl',
          priority: 'live',
          signal: curlSlotCtrl.signal,
          timeoutMs: 8_000,
        });
      } catch {
        offCurlSlotClose();
        if (!res.headersSent) {
          applyProxyCorsHeaders(res, reqId);
          res.setHeader('X-Riffan-Failure-Reason', 'curl_concurrency_saturated');
          res.status(503);
        }
        if (!res.writableEnded) res.end();
        return;
      } finally {
        offCurlSlotClose();
      }
      if (clientAborted || isResponseClosed()) {
        releaseCurlSlot();
        return;
      }

      await new Promise<void>((resolve) => {
        const args = [
          '-4',
          '-sS',
          '-f',
          '-L',
          '-k',
          '--proto',
          '=http,https',
          '--proto-redir',
          '=http,https',
          '--max-redirs',
          '5',
          '--connect-timeout',
          '6',
          '--max-time',
          '25',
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
        let curlSettled = false;
        let headerFlushed = false;
        let isCurlFmp4 = false;
        // The raw curl streaming path verifies HTTP >= 400 rejection via curl --fail,
        // but still avoids caching untrusted partial bodies without verified Content-Length.
        let captureCurlCache = false;
        const curlCacheChunks: Buffer[] = [];
        let curlCacheBytes = 0;
        const headChunks: Buffer[] = [];
        let headLen = 0;
        let curlStderr = '';
        let onCurlDrainResume: (() => void) | null = null;
        let curlHardTimer: ReturnType<typeof setTimeout> | null = null;

        const clearCurlDrainListener = () => {
          if (onCurlDrainResume) {
            res.off('drain', onCurlDrainResume);
            onCurlDrainResume = null;
          }
        };

        let offCurlDisconnect: (() => void) | null = null;
        const cleanupCurl = () => {
          if (curlHardTimer) {
            clearTimeout(curlHardTimer);
            curlHardTimer = null;
          }
          clearCurlDrainListener();
          offCurlDisconnect?.();
          offCurlDisconnect = null;
          res.off('close', clearCurlDrainListener);
        };

        const settleCurl = () => {
          if (curlSettled) return;
          curlSettled = true;
          cleanupCurl();
          releaseCurlSlot?.();
          releaseCurlSlot = null;
          resolve();
        };

        const pushCurlCacheChunk = (b: Buffer) => {
          if (!captureCurlCache || isCurlFmp4 || b.length === 0) return;
          if (curlCacheBytes + b.length > MAX_LIVE_TS_SEGMENT_BYTES) {
            captureCurlCache = false;
            curlCacheChunks.length = 0;
            curlCacheBytes = 0;
            return;
          }
          curlCacheChunks.push(b);
          curlCacheBytes += b.length;
        };

        child.stderr.on('data', (chunk: Buffer) => {
          curlStderr = (curlStderr + chunk.toString('utf8')).slice(-240);
        });

        const finishEarly = (statusCode: number, failReason: string) => {
          curlCacheChunks.length = 0;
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
            child.stdout.destroy();
            child.stderr.destroy();
            child.kill('SIGKILL');
          } catch {
            // ignore
          }
          settleCurl();
        };

        curlHardTimer = setTimeout(() => {
          curlHardTimer = null;
          finishEarly(424, 'curl_hard_timeout');
        }, 28_000);
        curlHardTimer.unref?.();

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
          isCurlFmp4 =
            isUrlMp4 ||
            boxType === 'ftyp' ||
            boxType === 'styp' ||
            boxType === 'moof' ||
            boxType === 'sidx';
          let cleanHead = headBuf;
          if (!isCurlFmp4) {
            const tsOff = findDisguisedTsOffset(headBuf);
            if (tsOff > 0) cleanHead = headBuf.subarray(tsOff);
          } else {
            captureCurlCache = false;
            curlCacheChunks.length = 0;
          }
          res.status(200);
          applyProxyCorsHeaders(res, reqId);
          res.setHeader('Content-Type', isCurlFmp4 ? 'video/mp4' : 'video/mp2t');
          triggerVodLookaheadOnce();
          if (cleanHead.length > 0) {
            pushCurlCacheChunk(cleanHead);
            res.write(cleanHead);
            runtimeMetrics.recordUpstreamTransport(true, cleanHead.length);
          }
          if (ended) {
            if (captureCurlCache && !clientAborted && curlCacheBytes > 0) {
              setCachedLiveTsSegment(
                targetUrl,
                Buffer.concat(curlCacheChunks, curlCacheBytes),
                'video/mp2t'
              );
            }
            curlCacheChunks.length = 0;
            if (!res.writableEnded) {
              res.end();
            }
            settleCurl();
          }
        };

        let curlBytesSent = 0;
        offCurlDisconnect = onClientDisconnect(() => {
          clientAborted = true;
          try {
            child.stdout.destroy();
            child.stderr.destroy();
            child.kill('SIGKILL');
          } catch {
            // ignore
          }
          settleCurl();
        });
        res.once('close', clearCurlDrainListener);

        child.stdout.on('data', (chunk: Buffer) => {
          if (clientAborted || isResponseClosed()) return;
          const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          curlBytesSent += b.length;
          if (!headerFlushed) {
            headChunks.push(b);
            headLen += b.length;
            if (headLen >= 512) flushHead(false);
          } else {
            pushCurlCacheChunk(b);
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
              if (!onCurlDrainResume) {
                onCurlDrainResume = () => {
                  onCurlDrainResume = null;
                  if (!child.stdout.destroyed && !res.writableEnded) {
                    child.stdout.resume();
                  }
                };
                res.once('drain', onCurlDrainResume);
              }
            }
          }
        });

        child.on('close', (code) => {
          if (!headerFlushed) {
            flushHead(true);
          } else {
            if (code === 0 && !clientAborted && captureCurlCache && curlCacheBytes > 0) {
              setCachedLiveTsSegment(
                targetUrl,
                Buffer.concat(curlCacheChunks, curlCacheBytes),
                'video/mp2t'
              );
            }
            curlCacheChunks.length = 0;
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
          settleCurl();
        });

        child.on('error', () => {
          finishEarly(424, 'curl_spawn_error');
        });
      });
      return;
    }

    try {
      if (clientAborted || isResponseClosed()) return;
      const buf = await new Promise<Buffer>((resolve, reject) => {
        let settled = false;
        let hardTimer: ReturnType<typeof setTimeout> | null = null;
        let offBufClose: (() => void) | null = null;
        const done = (fn: () => void) => {
          if (settled) return;
          settled = true;
          if (hardTimer) clearTimeout(hardTimer);
          offBufClose?.();
          offBufClose = null;
          fn();
        };
        offBufClose = onClientDisconnect(() => {
          clientAborted = true;
          done(() => resolve(Buffer.alloc(0)));
        });
        hardTimer = setTimeout(() => {
          done(() => reject(new Error('curl_buffer_hard_timeout')));
        }, 12_000);
        hardTimer.unref?.();
        curlGetBuffer(targetUrl, headers, 10)
          .then((result) => done(() => resolve(result)))
          .catch((curlErr) => done(() => reject(curlErr)));
      });
      if (clientAborted || isResponseClosed()) return;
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
        // Buffered curl bytes are request-local, not a verified complete cache object.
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
