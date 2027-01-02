import type express from 'express';
import { tryTurboStream } from './turboStreamProxy.ts';
import { logger } from '../../utils/logger.ts';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import { shouldEscalateToStealthTls } from '../../utils/stealthHttpClient.ts';
import { curlPlainGetText } from '../../services/vestMirrorService.ts';
import {
  buildHlsProxyUrl,
  buildTsProxyUrl,
  curlGetText,
  getPreferredUpstreamUa,
  isCleanAacPublicCdnUrl,
  isDvbHeadendStream,
  markHostNeedsCurlFallback,
  resolveKnownUpstreamReferer,
  shouldBypassNodeFetch,
  unwrapRelaySegmentUrl,
} from '../../extractors/httpHelpers.ts';
import {
  applyProxyCorsHeaders,
  classifyStreamErrorReason,
  getOrCreateRequestId,
  sanitizeUrlForDiagnosticLog,
} from './proxyUtils.ts';
import {
  dvbAacSegmentCache,
  dvbRollingPlaylistMap,
  ensureLiveDvbCleanHlsSession,
  isDvbUpstreamCoolingDown,
  readLiveDvbPlaylistForIptv,
  type RollingDvbSeg,
} from './dvbTranscoder.ts';
import { vodHlsManifestCache } from './vodManifestManager.ts';
import { manifestCacheKey, manifestCacheTtlMs } from './hlsManifestCachePolicy.ts';
import { inspectHlsPlaylistStructure } from './hlsPlaylistValidation.ts';
import { runtimeMetrics } from '../../services/runtimeMetricsCollector.ts';
import { recordServerProxySpan } from '../../services/playbackDiagnosticLog.ts';
import { observability } from '../../services/observabilityService.ts';
import { evaluateDirectPlayEligibility } from '../../services/mediaPlaneRouter.ts';
import {
  consumeWarmRawManifest,
  registerVodPlaylistSegments,
} from './liveManifestWarmCache.ts';
import {
  getStreamStabilitySnapshot,
  quarantinePromoTrapStream,
  reportStreamInterruption,
} from '../../services/streamStabilityTracker.ts';
import {
  enforceRangePolicy,
  injectAdaptiveLiveHlsStart,
  resolveDomainHeaderProfile,
  stripProxyAndInternalHeaders,
} from './domainHeaderProfiles.ts';
import {
  acquireHostTrafficSlot,
  markHostRateLimitCooldown,
  recordStreamStageEvent,
} from '../../services/hostTrafficController.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { hlsHealthWatchdog } from '../../services/hlsHealthWatchdog.ts';
import { getSpainProxyUrlForTarget } from '../../services/spainVpnGatewayService.ts';
import {
  normalizeLiveSegmentKey,
  stabilizeLivePlaylistSequence,
} from '../../services/providers/livePlaylistSequence.ts';

const PROMO_TRAP_MANIFEST_RE = /(?:1001tv|canal_?1001|promo[_-]?1001|\/1001\/)/i;

type RawManifestFetchResult =
  | { ok: true; baseUrl: string; manifestText: string }
  | {
      ok: false;
      status: number;
      reason: string;
      diagnosticReason: string;
      upstreamStatus?: number;
      usedCurl: boolean;
      elapsedMs: number;
    };

interface InFlightManifestEntry {
  promise: Promise<RawManifestFetchResult>;
  abortCtrl: AbortController;
  waiters: number;
}

const inFlightRawManifestMap = new Map<string, InFlightManifestEntry>();
const hlsUrlFailureCooldown = new LruTtlCache<string, { status: number; reason: string }>(400, 20_000);

export function clearHlsProxyFailureCooldownForTest(): void {
  hlsUrlFailureCooldown.clear();
}

async function curlPlainGetTextAbortable(
  targetUrl: string,
  maxTimeSec: number,
  signal?: AbortSignal
): Promise<string> {
  if (signal?.aborted) return '';
  if (!signal) {
    return curlPlainGetText(targetUrl, maxTimeSec).catch(() => '');
  }
  return await new Promise<string>((resolve) => {
    let settled = false;
    const done = (val: string) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', onAbort);
      resolve(val);
    };
    const onAbort = () => done('');
    signal.addEventListener('abort', onAbort, { once: true });
    curlPlainGetText(targetUrl, maxTimeSec)
      .then((txt) => done(signal.aborted ? '' : txt))
      .catch(() => done(''));
  });
}

async function fetchUpstreamHlsManifestWithFallback(
  targetUrl: string,
  headers: Record<string, string>,
  requestSignal?: AbortSignal
): Promise<RawManifestFetchResult> {
  const startedAt = Date.now();
  let baseUrl = targetUrl;
  let manifestText = '';
  let lastUpstreamStatus: number | undefined;
  let lastDiagnosticReason = 'upstream_hls_error';
  const cleanHeaders = enforceRangePolicy(
    targetUrl,
    stripProxyAndInternalHeaders(headers),
    { isManifest: true }
  );

  if (requestSignal?.aborted) {
    return {
      ok: false,
      status: 499,
      reason: 'Client closed request',
      diagnosticReason: 'aborted',
      usedCurl: false,
      elapsedMs: 0,
    };
  }

  let releaseSlot: (() => void) | null = null;
  try {
    releaseSlot = await acquireHostTrafficSlot(targetUrl, {
      priority: 'interactive',
      signal: requestSignal,
    });
  } catch {
    return {
      ok: false,
      status: 499,
      reason: 'Client closed request',
      diagnosticReason: 'aborted',
      usedCurl: false,
      elapsedMs: Date.now() - startedAt,
    };
  }

  try {
    if (!shouldEscalateToStealthTls(targetUrl) && shouldBypassNodeFetch(targetUrl)) {
      let fallback = await curlGetText(targetUrl, cleanHeaders, 5, false, true, requestSignal);
      if (requestSignal?.aborted) {
        return {
          ok: false,
          status: 499,
          reason: 'Client closed request',
          diagnosticReason: 'aborted',
          usedCurl: true,
          elapsedMs: Date.now() - startedAt,
        };
      }
      if (!fallback.text || !fallback.text.includes('#EXTM3U')) {
        const plainTxt = await curlPlainGetTextAbortable(targetUrl, 4, requestSignal);
        if (requestSignal?.aborted) {
          return {
            ok: false,
            status: 499,
            reason: 'Client closed request',
            diagnosticReason: 'aborted',
            usedCurl: true,
            elapsedMs: Date.now() - startedAt,
          };
        }
        if (plainTxt && plainTxt.includes('#EXTM3U')) {
          fallback = { text: plainTxt, effectiveUrl: targetUrl };
        } else {
          const diagnosticReason =
            fallback.text && /nosignal/i.test(fallback.text)
              ? 'nosignal_placeholder'
              : fallback.text && /<!doctype|<html/i.test(fallback.text)
                ? 'invalid_manifest_html'
                : 'curl_fetch_failed';
          recordStreamStageEvent({
            stage: 'manifest_http',
            ok: false,
            targetOrHost: targetUrl,
            error: diagnosticReason,
            latencyMs: Date.now() - startedAt,
          });
          return {
            ok: false,
            status: 424,
            reason: 'Upstream HLS error',
            diagnosticReason,
            usedCurl: true,
            elapsedMs: Date.now() - startedAt,
          };
        }
      }
      baseUrl = fallback.effectiveUrl || targetUrl;
      manifestText = fallback.text;
      runtimeMetrics.recordUpstreamTransport(true, Buffer.byteLength(manifestText));
    } else {
      const manifestFetchTimeoutMs = 9_000;
      const hdrCtrl = new AbortController();
      const hdrTimer = setTimeout(() => hdrCtrl.abort(), manifestFetchTimeoutMs);
      hdrTimer.unref?.();
      const onExternalAbort = () => hdrCtrl.abort();
      requestSignal?.addEventListener('abort', onExternalAbort, { once: true });
      let shouldTryCurlFallback = false;
      try {
        let upstream = await streamingFetch(targetUrl, {
          headers: cleanHeaders,
          signal: hdrCtrl.signal,
          timeoutMs: manifestFetchTimeoutMs,
          stageHint: 'manifest_http',
        });
        if (
          (upstream.status === 403 || upstream.status === 401) &&
          (cleanHeaders['Origin'] || cleanHeaders['Referer'] || cleanHeaders['Accept-Language']) &&
          !hdrCtrl.signal.aborted
        ) {
          void upstream.body?.cancel?.().catch(() => {});
          if (cleanHeaders['Referer'] && (cleanHeaders['Origin'] || cleanHeaders['Accept-Language'])) {
            const refOnlyHeaders = enforceRangePolicy(
              targetUrl,
              stripProxyAndInternalHeaders({
                'User-Agent': cleanHeaders['User-Agent'] || getPreferredUpstreamUa(targetUrl),
                Accept: '*/*',
                ...(cleanHeaders['Accept-Language']
                  ? { 'Accept-Language': cleanHeaders['Accept-Language'] }
                  : {}),
                Referer: cleanHeaders['Referer'],
              }),
              { isManifest: true }
            );
            const retryRef = await streamingFetch(targetUrl, {
              headers: refOnlyHeaders,
              signal: hdrCtrl.signal,
              timeoutMs: 4_500,
              stageHint: 'manifest_http',
            }).catch(() => null);
            if (retryRef && retryRef.ok) {
              upstream = retryRef;
            } else if (retryRef) {
              void retryRef.body?.cancel?.().catch(() => {});
            }
          }
          if (!upstream.ok && !hdrCtrl.signal.aborted) {
            const strippedHeaders = enforceRangePolicy(
              targetUrl,
              stripProxyAndInternalHeaders({
                'User-Agent': cleanHeaders['User-Agent'] || getPreferredUpstreamUa(targetUrl),
                Accept: '*/*',
              }),
              { isManifest: true }
            );
            const retryClean = await streamingFetch(targetUrl, {
              headers: strippedHeaders,
              signal: hdrCtrl.signal,
              timeoutMs: 5000,
              stageHint: 'manifest_http',
            }).catch(() => null);
            if (retryClean && retryClean.ok) {
              upstream = retryClean;
            } else if (retryClean) {
              void retryClean.body?.cancel?.().catch(() => {});
            }
          }
        }
        clearTimeout(hdrTimer);
        requestSignal?.removeEventListener('abort', onExternalAbort);
        lastUpstreamStatus = upstream.status;
        if (upstream.status === 429 || upstream.status === 503) {
          markHostRateLimitCooldown(targetUrl, 3_500);
        }
        if (!upstream.ok) {
          lastDiagnosticReason = classifyStreamErrorReason(null, upstream.status);
          void upstream.body?.cancel?.().catch(() => {});
          // Only fall back to curl on anti-bot/TLS/rate-limit/5xx blocks, not definitive 400/404/410 offline responses
          shouldTryCurlFallback =
            upstream.status !== 400 && upstream.status !== 404 && upstream.status !== 410;
          if (!shouldTryCurlFallback) {
            return {
              ok: false,
              status: 424,
              reason: `Upstream HTTP ${upstream.status}`,
              diagnosticReason: lastDiagnosticReason,
              upstreamStatus: upstream.status,
              usedCurl: false,
              elapsedMs: Date.now() - startedAt,
            };
          }
          throw new Error(`HTTP ${upstream.status}`);
        }
        baseUrl = upstream.url || targetUrl;
        manifestText = await upstream.text();
        if (/nosignal/i.test(manifestText)) {
          return {
            ok: false,
            status: 424,
            reason: 'Upstream signal offline',
            diagnosticReason: 'nosignal_placeholder',
            upstreamStatus: upstream.status,
            usedCurl: false,
            elapsedMs: Date.now() - startedAt,
          };
        }
        if (!manifestText.includes('#EXTM3U')) {
          lastDiagnosticReason = 'invalid_manifest_html';
          shouldTryCurlFallback = true;
          throw new Error('Not M3U8');
        }
        runtimeMetrics.recordUpstreamTransport(false, Buffer.byteLength(manifestText));
      } catch (err) {
        clearTimeout(hdrTimer);
        requestSignal?.removeEventListener('abort', onExternalAbort);
        if (requestSignal?.aborted) {
          return {
            ok: false,
            status: 499,
            reason: 'Client closed request',
            diagnosticReason: 'aborted',
            usedCurl: false,
            elapsedMs: Date.now() - startedAt,
          };
        }
        if (lastDiagnosticReason === 'upstream_hls_error') {
          lastDiagnosticReason = classifyStreamErrorReason(err, lastUpstreamStatus);
        }
        if (
          !shouldEscalateToStealthTls(targetUrl) &&
          (shouldTryCurlFallback ||
            lastDiagnosticReason === 'tls_error' ||
            lastDiagnosticReason === 'connection_reset' ||
            lastDiagnosticReason === 'network_error')
        ) {
          if (lastUpstreamStatus !== 400 && lastUpstreamStatus !== 404 && lastUpstreamStatus !== 410) {
            markHostNeedsCurlFallback(targetUrl);
          }
        }
        let fallback = await curlGetText(targetUrl, cleanHeaders, 5, false, true, requestSignal);
        if (requestSignal?.aborted) {
          return {
            ok: false,
            status: 499,
            reason: 'Client closed request',
            diagnosticReason: 'aborted',
            usedCurl: true,
            elapsedMs: Date.now() - startedAt,
          };
        }
        if (
          !fallback.text ||
          !fallback.text.includes('#EXTM3U') ||
          /nosignal/i.test(fallback.text)
        ) {
          const plainTxt = await curlPlainGetTextAbortable(targetUrl, 4, requestSignal);
          if (requestSignal?.aborted) {
            return {
              ok: false,
              status: 499,
              reason: 'Client closed request',
              diagnosticReason: 'aborted',
              usedCurl: true,
              elapsedMs: Date.now() - startedAt,
            };
          }
          if (plainTxt && plainTxt.includes('#EXTM3U') && !/nosignal/i.test(plainTxt)) {
            fallback = { text: plainTxt, effectiveUrl: targetUrl };
          } else {
            const finalDiag =
              fallback.text && /nosignal/i.test(fallback.text)
                ? 'nosignal_placeholder'
                : lastDiagnosticReason;
            return {
              ok: false,
              status: 424,
              reason: 'Upstream HLS error',
              diagnosticReason: finalDiag,
              upstreamStatus: lastUpstreamStatus,
              usedCurl: true,
              elapsedMs: Date.now() - startedAt,
            };
          }
        }
        baseUrl = fallback.effectiveUrl || targetUrl;
        manifestText = fallback.text;
        runtimeMetrics.recordUpstreamTransport(true, Buffer.byteLength(manifestText));
      }
    }

    if (/nosignal/i.test(manifestText) || PROMO_TRAP_MANIFEST_RE.test(`${baseUrl}\n${manifestText}`)) {
      const isPromo = PROMO_TRAP_MANIFEST_RE.test(`${baseUrl}\n${manifestText}`);
      if (isPromo) {
        quarantinePromoTrapStream(targetUrl, 'hls_manifest_1001_promo_trap');
      }
      return {
        ok: false,
        status: 424,
        reason: isPromo ? 'Upstream promo trap signal' : 'Upstream signal offline',
        diagnosticReason: isPromo ? 'promo_trap_1001' : 'nosignal_placeholder',
        upstreamStatus: lastUpstreamStatus,
        usedCurl: false,
        elapsedMs: Date.now() - startedAt,
      };
    }
    const elapsedMs = Date.now() - startedAt;
    recordStreamStageEvent({
      stage: 'manifest_http',
      ok: true,
      targetOrHost: baseUrl,
      statusCode: lastUpstreamStatus ?? 200,
      latencyMs: elapsedMs,
    });
    if (elapsedMs >= 2200) {
      const target = sanitizeUrlForDiagnosticLog(targetUrl);
      observability.recordLatency('hls-proxy', elapsedMs, {
        slowThresholdMs: 2200,
        message: 'hls_proxy_manifest_slow',
        context: { host: target.host, path: target.path },
      });
    } else {
      observability.recordLatency('hls-proxy', elapsedMs);
    }
    return { ok: true, baseUrl, manifestText };
  } finally {
    releaseSlot?.();
  }
}

export function createHlsProxyHandler(getPublicOrigin: (req: express.Request) => string) {
  return async (req: express.Request, res: express.Response): Promise<void> => {
    const reqStartedMs = Date.now();
    const reqId = getOrCreateRequestId(req);
    const targetUrl = String(req.query.url || '');
    const referer = resolveKnownUpstreamReferer(targetUrl, String(req.query.referer || ''));
    const forceAac =
      (req.query.aac === '1' && !isCleanAacPublicCdnUrl(targetUrl)) ||
      isDvbHeadendStream(targetUrl);
    const useAbs = req.query.abs === '1';
    const originPrefix = useAbs ? getPublicOrigin(req) : '';
    const vodCacheKey = manifestCacheKey(targetUrl, referer, originPrefix);
    if (!targetUrl) {
      res.status(400).send('Missing url');
      return;
    }
    try {
      await assertSafeProxyUrl(targetUrl);
    } catch {
      res.status(403).send('Forbidden target host');
      return;
    }

    const reqTraceId =
      typeof req.headers['x-riffan-trace-id'] === 'string'
        ? req.headers['x-riffan-trace-id']
        : undefined;
    // MEJORA 20: alimentar el watchdog HLS con la actividad real de esta
    // petición (track al inicio + touch en finish). Las sesiones que dejen de
    // recibir peticiones superan el umbral de silencio y el sweep periódico
    // del watchdog las reporta/borra como zombis.
    hlsHealthWatchdog.track(targetUrl);
    res.once('finish', () => {
      hlsHealthWatchdog.touch(targetUrl);
    });
    res.once('finish', () => {
      const totalMs = Math.max(0, Date.now() - reqStartedMs);
      const routeMode = String(res.getHeader('X-Riffan-Media-Route') || 'legacy').toLowerCase();
      const turboEdge = String(res.getHeader('X-Riffan-Turbo-Edge') || '') === '1';
      const turboCache = String(res.getHeader('X-Riffan-Turbo-Cache') || 'none');
      const failureHdr = res.getHeader('X-Riffan-Failure-Reason');
      const fallbackReason =
        typeof failureHdr === 'string' && failureHdr.trim() ? failureHdr.trim() : undefined;
      const contentLen = Number(res.getHeader('Content-Length'));
      recordServerProxySpan({
        traceId: reqTraceId,
        endpoint: 'hls-proxy',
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
    });

    const requiresLegacy =
      forceAac ||
      isDvbHeadendStream(targetUrl) ||
      shouldBypassNodeFetch(targetUrl) ||
      Boolean(getSpainProxyUrlForTarget(targetUrl));
    if (await tryTurboStream(req, res, targetUrl, 'hls', requiresLegacy, { referer })) return;

    if (isDvbHeadendStream(targetUrl) && isDvbUpstreamCoolingDown(targetUrl)) {
      const target = sanitizeUrlForDiagnosticLog(targetUrl);
      logger.warn({ reqId, host: target.host, path: target.path, reason: 'dvb_cooling_down' }, 'hls_proxy_dvb_cooling_down');
      applyProxyCorsHeaders(res, reqId);
      res.setHeader('X-Riffan-Failure-Reason', 'dvb_cooling_down');
      res.status(424).send('DVB upstream headend cooling down');
      return;
    }

    const cooledFailure = hlsUrlFailureCooldown.get(targetUrl);
    if (cooledFailure && req.query.bypass_cooldown !== '1') {
      applyProxyCorsHeaders(res, reqId);
      res.setHeader('X-Riffan-Failure-Reason', `upstream_cooldown:${cooledFailure.reason}`);
      res.status(424).send('Upstream HLS source cooling down');
      return;
    }

    const requestAbortCtrl = new AbortController();
    const onReqClose = () => {
      if (!res.writableEnded) {
        requestAbortCtrl.abort();
      }
    };
    // On modern Node, request 'close' also fires after a fully read GET.
    // Only abandon a waiter when its response connection actually closes.
    res.once('close', onReqClose);
    res.once('finish', () => res.off('close', onReqClose));

    runtimeMetrics.recordMediaRequest('hls');
    evaluateDirectPlayEligibility(targetUrl, { referer, forceAac });

    if (
      isDvbHeadendStream(targetUrl) &&
      req.query.raw_dvb !== '1' &&
      req.query.probe !== '1' &&
      req.headers['x-riffan-probe'] !== '1' &&
      req.method !== 'HEAD' &&
      process.env.NODE_ENV !== 'test' &&
      !process.env.VITEST
    ) {
      const profile: 'hd' | 'fast' = /profile=fast/i.test(targetUrl) || req.query.profile === 'fast' ? 'fast' : 'hd';
      let dvbRaceTimer: ReturnType<typeof setTimeout> | null = null;
      const dvbPath = await Promise.race([
        ensureLiveDvbCleanHlsSession(targetUrl, profile, referer).catch(() => null),
        new Promise<null>((r) => {
          dvbRaceTimer = setTimeout(() => r(null), 11_500);
          dvbRaceTimer.unref?.();
        }),
      ]).finally(() => {
        if (dvbRaceTimer) clearTimeout(dvbRaceTimer);
      });
      if (requestAbortCtrl.signal.aborted || res.writableEnded) return;
      if (dvbPath) {
        const cleanPlaylist = readLiveDvbPlaylistForIptv(dvbPath, originPrefix);
        if (cleanPlaylist) {
          applyProxyCorsHeaders(res, reqId);
          res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Content-Length', String(Buffer.byteLength(cleanPlaylist)));
          res.send(cleanPlaylist);
          return;
        }
      }
    }

    const cachedVod = !forceAac ? vodHlsManifestCache.get(vodCacheKey) : undefined;
    if (cachedVod) {
      runtimeMetrics.recordVodManifestHit();
      applyProxyCorsHeaders(res, reqId);
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Content-Length', String(Buffer.byteLength(cachedVod)));
      if (req.method === 'HEAD') {
        res.status(200).end();
        return;
      }
      res.send(cachedVod);
      return;
    }

    try {
      const domainProfile = resolveDomainHeaderProfile(
        targetUrl,
        referer ? { Referer: referer } : undefined
      );
      const headers = enforceRangePolicy(targetUrl, domainProfile.headers, {
        isManifest: true,
      });

      let baseUrl = targetUrl;
      let manifestText = '';
      const warmEntry = !forceAac && req.method !== 'HEAD' ? consumeWarmRawManifest(targetUrl,referer) : null;

      if (warmEntry) {
        baseUrl = warmEntry.baseUrl || targetUrl;
        manifestText = warmEntry.text;
      } else {
        const flightKey = manifestCacheKey(targetUrl, referer, '');
        let flight = inFlightRawManifestMap.get(flightKey);
        if (!flight || flight.abortCtrl.signal.aborted) {
          const sharedAbortCtrl = new AbortController();
          const sharedTimer = setTimeout(() => sharedAbortCtrl.abort(), 10_000);
          sharedTimer.unref?.();
          const promise = fetchUpstreamHlsManifestWithFallback(
            targetUrl,
            headers,
            sharedAbortCtrl.signal
          ).finally(() => {
            clearTimeout(sharedTimer);
            if (inFlightRawManifestMap.get(flightKey)?.abortCtrl === sharedAbortCtrl) inFlightRawManifestMap.delete(flightKey);
          });
          flight = { promise, abortCtrl: sharedAbortCtrl, waiters: 0 };
          inFlightRawManifestMap.set(flightKey, flight);
        }
        const activeFlight = flight;
        activeFlight.waiters += 1;
        let waiterReleased = false;
        const releaseWaiter = (wasAborted: boolean) => {
          if (waiterReleased) return;
          waiterReleased = true;
          activeFlight.waiters = Math.max(0, activeFlight.waiters - 1);
          if (wasAborted && activeFlight.waiters === 0 && !activeFlight.abortCtrl.signal.aborted) {
            activeFlight.abortCtrl.abort();
          }
        };
        const fetched = await new Promise<RawManifestFetchResult | null>((resolve, reject) => {
          if (requestAbortCtrl.signal.aborted) {
            releaseWaiter(true);
            resolve(null);
            return;
          }
          const onAbort = () => {
            releaseWaiter(true);
            resolve(null);
          };
          requestAbortCtrl.signal.addEventListener('abort', onAbort, { once: true });
          activeFlight.promise.then(
            (val) => {
              requestAbortCtrl.signal.removeEventListener('abort', onAbort);
              releaseWaiter(false);
              resolve(val);
            },
            (err) => {
              requestAbortCtrl.signal.removeEventListener('abort', onAbort);
              releaseWaiter(false);
              reject(err);
            }
          );
        });
        if (!fetched || requestAbortCtrl.signal.aborted || res.writableEnded) {
          return;
        }
        if (!fetched.ok) {
          const st = fetched.upstreamStatus ?? 0;
          if (
            st === 400 ||
            st === 403 ||
            st === 404 ||
            st === 410 ||
            st === 424 ||
            st === 503 ||
            fetched.diagnosticReason === 'timeout' ||
            fetched.diagnosticReason === 'nosignal_placeholder'
          ) {
            const shortCooldown =
              st === 503 ||
              st === 424 ||
              fetched.diagnosticReason === 'timeout' ||
              isCleanAacPublicCdnUrl(targetUrl) ||
              isDvbHeadendStream(targetUrl);
            hlsUrlFailureCooldown.set(
              targetUrl,
              {
                status: st || fetched.status,
                reason: fetched.diagnosticReason,
              },
              shortCooldown ? 2000 : 20_000
            );
          }
          const target = sanitizeUrlForDiagnosticLog(targetUrl);
          const hlsKey = `hls:${targetUrl}`;
          const prevHealthy = getStreamStabilitySnapshot(hlsKey);
          if (prevHealthy) {
            reportStreamInterruption(hlsKey, {
              cutReason: fetched.diagnosticReason,
              component: 'hls-proxy',
              level: 'error',
              message: 'hls_manifest_sudden_drop',
              requestId: reqId,
              url: targetUrl,
              httpStatus: fetched.upstreamStatus ?? 0,
              extraContext: { usedCurl: fetched.usedCurl, elapsedMs: fetched.elapsedMs },
            });
          } else {
            logger.warn(
              {
                component: 'hls-proxy',
                reqId,
                host: target.host,
                path: target.path,
                upstreamStatus: fetched.upstreamStatus ?? 0,
                reason: fetched.diagnosticReason,
                usedCurl: fetched.usedCurl,
                elapsedMs: fetched.elapsedMs,
                egressProxy: Boolean(getSpainProxyUrlForTarget(targetUrl)),
              },
              'hls_proxy_upstream_failed'
            );
          }
          applyProxyCorsHeaders(res, reqId);
          res.setHeader('X-Riffan-Failure-Reason', fetched.diagnosticReason);
          res.status(fetched.status).send(fetched.reason);
          return;
        }
        baseUrl = fetched.baseUrl;
        manifestText = fetched.manifestText;
      }

      // A response containing #EXTM3U alone is not necessarily a playable
      // HLS playlist. Do not rewrite or cache malformed upstream responses.
      const structure = inspectHlsPlaylistStructure(manifestText);
      if (!structure.valid) {
        logger.warn({ reqId, stage: 'original', bytes: Buffer.byteLength(manifestText), reason: structure.reason }, 'hls_playlist_invalid');
        applyProxyCorsHeaders(res, reqId);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Riffan-Failure-Reason', 'invalid_hls_playlist');
        res.status(424).send('Invalid upstream HLS playlist');
        return;
      }

      const effectiveReferer = referer || new URL(baseUrl).origin + '/';
      let easyBroadcastTokenQs = '';
      try {
        const parsedBase = new URL(baseUrl);
        if (
          /(\.|^)easybroadcast\.io$/i.test(parsedBase.hostname) &&
          parsedBase.searchParams.has('token')
        ) {
          easyBroadcastTokenQs = parsedBase.search;
        }
      } catch {
        // ignore
      }
      const appendEasyBroadcastToken = (raw: string): string => {
        if (!easyBroadcastTokenQs || /[?&]token=/i.test(raw)) return raw;
        return `${raw}${raw.includes('?') ? '&' : '?'}${easyBroadcastTokenQs.replace(/^\?/, '')}`;
      };

      const lines = manifestText.split(/\r?\n/);
      let nextLineIsVariantPlaylist = false;
      const discoveredTsUrls: string[] = [];

      const rewritten = lines.map((line) => {
        const trimmed = line.trim();
        if (!trimmed) return line;

        if (trimmed.startsWith('#')) {
          if (trimmed.startsWith('#EXT-X-STREAM-INF')) {
            nextLineIsVariantPlaylist = true;
          }
          if (trimmed.includes('URI="')) {
            return line.replace(/URI="([^"]+)"/g, (_match, uriVal) => {
              try {
                const absUri = new URL(uriVal, baseUrl).href;
                const unwrapped = unwrapRelaySegmentUrl(absUri, effectiveReferer);
                const resolvedUri = appendEasyBroadcastToken(unwrapped.url);
                if (trimmed.startsWith('#EXT-X-MEDIA') || resolvedUri.includes('.m3u8')) {
                  return `URI="${buildHlsProxyUrl(resolvedUri, unwrapped.referer, forceAac, originPrefix)}"`;
                }
                return `URI="${buildTsProxyUrl(resolvedUri, unwrapped.referer, forceAac, originPrefix)}"`;
              } catch {
                return _match;
              }
            });
          }
          return line;
        }

        try {
          const absUrl = new URL(trimmed, baseUrl).href;
          const unwrapped = unwrapRelaySegmentUrl(absUrl, effectiveReferer);
          const resolvedUrl = appendEasyBroadcastToken(unwrapped.url);
          const isPlaylist =
            nextLineIsVariantPlaylist ||
            (/\.m3u8(\?|$)/i.test(resolvedUrl) && !/relay\.videm\.buzz\/seg/i.test(absUrl)) ||
            resolvedUrl.includes('stream_tv=');
          nextLineIsVariantPlaylist = false;

          if (!isPlaylist) {
            discoveredTsUrls.push(resolvedUrl);
          }

          return isPlaylist
            ? buildHlsProxyUrl(resolvedUrl, unwrapped.referer, forceAac, originPrefix)
            : buildTsProxyUrl(resolvedUrl, unwrapped.referer, forceAac, originPrefix);
        } catch {
          nextLineIsVariantPlaylist = false;
          return line;
        }
      });

      let finalManifest = rewritten.join('\n');
      let usedRollingDvbWindow = false;
      if (forceAac && discoveredTsUrls.length > 0 && req.method !== 'HEAD') {
        // A rolling TS window cannot reconstruct encryption, initialization,
        // byte ranges, discontinuities or delta updates. Preserve these as-is.
        if (isDvbHeadendStream(targetUrl) && !/^#EXT-X-(?:STREAM-INF|MAP|KEY|BYTERANGE|DISCONTINUITY|PART|SKIP|GAP|ENDLIST|PLAYLIST-TYPE)/m.test(manifestText)) {
          const seqMatch = manifestText.match(/#EXT-X-MEDIA-SEQUENCE:(\d+)/i);
          if (seqMatch) {
            const baseSeq = parseInt(seqMatch[1], 10);
            const nowMs = Date.now();
            const currentSegs: RollingDvbSeg[] = [];
            let pendingExtinf = '';
            let segOffset = 0;
            for (const rawLine of lines) {
              const t = rawLine.trim();
              if (!t) continue;
              if (t.startsWith('#EXTINF:')) {
                pendingExtinf = t;
              } else if (!t.startsWith('#')) {
                try {
                  const abs = new URL(t, baseUrl).href;
                  currentSegs.push({
                    seq: baseSeq + segOffset,
                    extinf: pendingExtinf,
                    absUrl: abs,
                    proxiedUrl: buildTsProxyUrl(abs, effectiveReferer, true, originPrefix),
                    ts: nowMs,
                  });
                  segOffset++;
                } catch {
                  // ignore
                }
              }
            }

            if (currentSegs.length > 0) {
              const dvbCacheKey = useAbs ? `${originPrefix}|${targetUrl}` : targetUrl;
              const prevHistory = dvbRollingPlaylistMap.get(dvbCacheKey) || [];
              const bySeq = new Map<number, RollingDvbSeg>();
              for (const oldSeg of prevHistory) {
                if (nowMs - oldSeg.ts < 65_000 && dvbAacSegmentCache.has(oldSeg.absUrl)) {
                  bySeq.set(oldSeg.seq, oldSeg);
                }
              }
              for (const curSeg of currentSegs) {
                bySeq.set(curSeg.seq, curSeg);
              }

              const maxSeq = currentSegs[currentSegs.length - 1].seq;
              const contiguous: RollingDvbSeg[] = [];
              for (let s = maxSeq; s > maxSeq - 11; s--) {
                const found = bySeq.get(s);
                if (!found) break;
                contiguous.unshift(found);
              }
              dvbRollingPlaylistMap.set(dvbCacheKey, contiguous);

              if (contiguous.length > currentSegs.length) {
                const targetDurMatch = manifestText.match(/#EXT-X-TARGETDURATION:(\d+)/i);
                const targetDur = targetDurMatch?.[1];
                if (!targetDur) throw new Error('invalid_target_duration');
                const headerLines = [
                  '#EXTM3U',
                  '#EXT-X-VERSION:3',
                  `#EXT-X-MEDIA-SEQUENCE:${contiguous[0].seq}`,
                  '#EXT-X-ALLOW-CACHE:YES',
                  `#EXT-X-TARGETDURATION:${targetDur}`,
                ];
                for (const seg of contiguous) {
                  headerLines.push(seg.extinf);
                  headerLines.push(seg.proxiedUrl);
                }
                finalManifest = headerLines.join('\n') + '\n';
                usedRollingDvbWindow = true;
              }
            }
          }
        }
      }

      const isStaticVodManifest =
        manifestText.includes('#EXT-X-ENDLIST') ||
        /#EXT-X-PLAYLIST-TYPE:\s*VOD/i.test(manifestText) ||
        (!manifestText.includes('#EXT-X-MEDIA-SEQUENCE') && targetUrl.includes('ibra.lat'));
      if (isStaticVodManifest && discoveredTsUrls.length >= 2) {
        registerVodPlaylistSegments(discoveredTsUrls, referer);
      }
      if (!isStaticVodManifest && !usedRollingDvbWindow && req.method !== 'HEAD' && discoveredTsUrls.length > 0) {
        const stabilizedLines = stabilizeLivePlaylistSequence(
          `proxy:${targetUrl}`,
          rewritten,
          discoveredTsUrls.map((u) => normalizeLiveSegmentKey(u, u)),
          Date.now()
        );
        finalManifest = stabilizedLines.join('\n');
      }
      if (!isStaticVodManifest) {
        finalManifest = injectAdaptiveLiveHlsStart(finalManifest, 120);
      }

      const output = inspectHlsPlaylistStructure(finalManifest);
      if (!output.valid) {
        logger.warn({ reqId, stage: 'rewritten', reason: output.reason, bytes: Buffer.byteLength(finalManifest) }, 'hls_playlist_invalid');
        applyProxyCorsHeaders(res, reqId);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Riffan-Failure-Reason', 'invalid_hls_playlist');
        res.status(424).send('Invalid rewritten HLS playlist');
        return;
      }

      // Only the player knows which rendition and segments are in demand.
      // A playlist response is neither sustained playback nor a reason to
      // launch speculative remux/downloads on every refresh.
      const cacheTtl = !forceAac ? manifestCacheTtlMs(targetUrl, baseUrl, manifestText) : 0;
      if (cacheTtl && Buffer.byteLength(finalManifest) <= 128 * 1024) {
        vodHlsManifestCache.set(vodCacheKey, finalManifest, cacheTtl);
      }

      applyProxyCorsHeaders(res, reqId);
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Content-Length', String(Buffer.byteLength(finalManifest)));
      if (req.method === 'HEAD') {
        res.status(200).end();
        return;
      }
      res.send(finalManifest);
    } catch (err) {
      const target = sanitizeUrlForDiagnosticLog(targetUrl);
      const reason = classifyStreamErrorReason(err);
      const hlsKey = `hls:${targetUrl}`;
      const prevHealthy = getStreamStabilitySnapshot(hlsKey);
      if (prevHealthy) {
        reportStreamInterruption(hlsKey, {
          cutReason: reason,
          component: 'hls-proxy',
          level: 'error',
          message: 'hls_manifest_sudden_drop',
          requestId: reqId,
          url: targetUrl,
          extraContext: { err: err instanceof Error ? err.message : String(err) },
        });
      } else {
        logger.error(
          { reqId, host: target.host, path: target.path, reason, err: err instanceof Error ? err.message : String(err) },
          'hls_proxy_fetch_failed'
        );
      }
      applyProxyCorsHeaders(res, reqId);
      res.setHeader('X-Riffan-Failure-Reason', reason);
      res.status(424).send('HLS proxy fetch failed');
    }
  };
}
