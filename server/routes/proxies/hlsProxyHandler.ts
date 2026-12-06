import type express from 'express';
import { logger } from '../../utils/logger.ts';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import {
  buildHlsProxyUrl,
  buildTsProxyUrl,
  getPreferredUpstreamUa,
  isDvbHeadendStream,
  resolveKnownUpstreamReferer,
  unwrapRelaySegmentUrl,
} from '../../extractors/httpHelpers.ts';
import { applyProxyCorsHeaders, getOrCreateRequestId } from './proxyUtils.ts';
import {
  dvbAacSegmentCache,
  dvbRollingPlaylistMap,
  ensureLiveDvbCleanHlsSession,
  getActiveDvbSessionPath,
  isDvbUpstreamCoolingDown,
  readLiveDvbPlaylistForIptv,
  remuxDvbTsToAac,
  type RollingDvbSeg,
} from './dvbTranscoder.ts';
import { vodHlsManifestCache } from './vodManifestManager.ts';
import { runtimeMetrics } from '../../services/runtimeMetricsCollector.ts';
import { evaluateDirectPlayEligibility } from '../../services/mediaPlaneRouter.ts';
import {
  consumeWarmRawManifest,
  prefetchSegmentToWarmCache,
  setWarmRawManifest,
} from './liveManifestWarmCache.ts';
import { verifyMediaProxyRequest } from '../../services/mediaTokenService.ts';
import { providerCircuitRegistry } from '../../services/liveSignalOrchestrator.ts';
import { deriveNextPredictedSegmentUrl } from './liveSegmentCache.ts';

type RawManifestFetchResult =
  | { ok: true; baseUrl: string; manifestText: string }
  | { ok: false; status: number; reason: string; failover?: boolean };

const MANIFEST_ORIGIN_BUDGET_MS = Math.max(
  900,
  Number(process.env.HLS_MANIFEST_TIMEOUT_MS || 1_500)
);
const DVB_FAST_WAIT_BUDGET_MS = 1_800;

const inFlightRawManifestMap = new Map<string, Promise<RawManifestFetchResult>>();

function getHostCircuitKey(targetUrl: string): string {
  try {
    return `origin:${new URL(targetUrl).hostname.toLowerCase()}`;
  } catch {
    return 'origin:unknown';
  }
}

/**
 * Single persistent HTTP keep-alive fetch with strict fail-fast 1500ms budget.
 * Eliminates OS `curl` subprocess spawning and 18.8s serialized timeout waterfalls.
 */
async function fetchUpstreamHlsManifestFailFast(
  targetUrl: string,
  headers: Record<string, string>
): Promise<RawManifestFetchResult> {
  const hostKey = getHostCircuitKey(targetUrl);
  if (!providerCircuitRegistry.canAttempt(hostKey)) {
    return {
      ok: false,
      status: 503,
      reason: 'Origin circuit open - failover immediately',
      failover: true,
    };
  }

  try {
    let upstream = await streamingFetch(targetUrl, {
      headers,
      signal: AbortSignal.timeout(MANIFEST_ORIGIN_BUDGET_MS),
      timeoutMs: MANIFEST_ORIGIN_BUDGET_MS,
    });

    if (
      (upstream.status === 400 || upstream.status === 401 || upstream.status === 403) &&
      headers['Origin']
    ) {
      void upstream.body?.cancel?.().catch(() => {});
      const noOriginHeaders: Record<string, string> = { ...headers };
      delete noOriginHeaders['Origin'];
      const retryBudgetMs = Math.min(950, MANIFEST_ORIGIN_BUDGET_MS);
      upstream = await streamingFetch(targetUrl, {
        headers: noOriginHeaders,
        signal: AbortSignal.timeout(retryBudgetMs),
        timeoutMs: retryBudgetMs,
      });
    }

    if (!upstream.ok) {
      void upstream.body?.cancel?.().catch(() => {});
      if (upstream.status >= 500 || upstream.status === 404 || upstream.status === 403) {
        providerCircuitRegistry.recordFailure(hostKey, `http_${upstream.status}`);
      }
      return {
        ok: false,
        status: 503,
        reason: `Upstream HLS HTTP ${upstream.status}`,
        failover: true,
      };
    }

    const baseUrl = upstream.url || targetUrl;
    const manifestText = await upstream.text();
    if (!manifestText.includes('#EXTM3U') || /nosignal/i.test(manifestText)) {
      providerCircuitRegistry.recordFailure(hostKey, 'invalid_or_nosignal_m3u8');
      return {
        ok: false,
        status: 503,
        reason: 'Upstream signal offline or invalid playlist',
        failover: true,
      };
    }

    providerCircuitRegistry.recordSuccess(hostKey);
    runtimeMetrics.recordUpstreamTransport(false, Buffer.byteLength(manifestText));
    return { ok: true, baseUrl, manifestText };
  } catch (err) {
    const reason = err instanceof Error ? err.name || err.message : 'timeout';
    providerCircuitRegistry.recordFailure(hostKey, reason);
    return {
      ok: false,
      status: 503,
      reason: 'Upstream HLS timeout - rotate source',
      failover: true,
    };
  }
}

function applyManifestCacheHeaders(
  res: express.Response,
  isStaticVod: boolean
): void {
  if (isStaticVod) {
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600, immutable');
    res.setHeader('CDN-Cache-Control', 'public, s-maxage=600, immutable');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=1, s-maxage=1, stale-while-revalidate=2');
    res.setHeader('CDN-Cache-Control', 'public, s-maxage=1, stale-while-revalidate=2');
  }
}

export function createHlsProxyHandler(getPublicOrigin: (req: express.Request) => string) {
  return async (req: express.Request, res: express.Response): Promise<void> => {
    const reqId = getOrCreateRequestId(req);
    const auth = verifyMediaProxyRequest(req);
    if (!auth.allowed) {
      res.status(403).send(auth.reason || 'Forbidden');
      return;
    }

    const targetUrl = String(req.query.url || '');
    const referer = resolveKnownUpstreamReferer(targetUrl, String(req.query.referer || ''));
    const forceAac = req.query.aac === '1' || isDvbHeadendStream(targetUrl);
    const useAbs = req.query.abs === '1';
    const originPrefix = useAbs ? getPublicOrigin(req) : '';
    const vodCacheKey = useAbs ? `${originPrefix}|${targetUrl}` : targetUrl;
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

    if (isDvbHeadendStream(targetUrl) && isDvbUpstreamCoolingDown(targetUrl)) {
      res.setHeader('X-Signal-Failover', '1');
      res.status(503).send('DVB upstream headend cooling down');
      return;
    }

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
      const profile: 'hd' | 'fast' =
        /profile=fast/i.test(targetUrl) || req.query.profile === 'fast' ? 'fast' : 'hd';
      // Serve immediately if shared DVB origin packager is already warm; otherwise bound wait to 1.8s
      const existingDvbPath = getActiveDvbSessionPath(targetUrl, profile, true);
      const dvbPath =
        existingDvbPath ||
        (await Promise.race([
          ensureLiveDvbCleanHlsSession(targetUrl, profile, referer).catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), DVB_FAST_WAIT_BUDGET_MS)),
        ]));
      if (dvbPath) {
        const cleanPlaylist = readLiveDvbPlaylistForIptv(dvbPath, originPrefix);
        if (cleanPlaylist) {
          applyProxyCorsHeaders(res, reqId, req);
          res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
          applyManifestCacheHeaders(res, false);
          res.setHeader('Content-Length', String(Buffer.byteLength(cleanPlaylist)));
          res.send(cleanPlaylist);
          return;
        }
      }
    }

    const cachedVod = !forceAac ? vodHlsManifestCache.get(vodCacheKey) : undefined;
    if (cachedVod) {
      runtimeMetrics.recordVodManifestHit();
      applyProxyCorsHeaders(res, reqId, req);
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      applyManifestCacheHeaders(res, true);
      res.setHeader('Content-Length', String(Buffer.byteLength(cachedVod)));
      if (req.method === 'HEAD') {
        res.status(200).end();
        return;
      }
      res.send(cachedVod);
      return;
    }

    try {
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

      let baseUrl = targetUrl;
      let manifestText = '';
      const warmEntry = !forceAac && req.method !== 'HEAD' ? consumeWarmRawManifest(targetUrl) : null;

      if (warmEntry) {
        baseUrl = warmEntry.baseUrl || targetUrl;
        manifestText = warmEntry.text;
      } else {
        const flightKey = `${targetUrl}|${referer}`;
        let pending = inFlightRawManifestMap.get(flightKey);
        if (!pending) {
          pending = fetchUpstreamHlsManifestFailFast(targetUrl, headers).finally(() => {
            inFlightRawManifestMap.delete(flightKey);
          });
          inFlightRawManifestMap.set(flightKey, pending);
        }
        const fetched = await pending;
        if (!fetched.ok) {
          applyProxyCorsHeaders(res, reqId, req);
          if (fetched.failover) {
            res.setHeader('X-Signal-Failover', '1');
          }
          res.status(fetched.status).send(fetched.reason);
          return;
        }
        baseUrl = fetched.baseUrl;
        manifestText = fetched.manifestText;
        // Store in shared micro-cache so concurrent viewers within 1.5s reuse it
        setWarmRawManifest(targetUrl, { text: manifestText, baseUrl, referer });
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
      if (forceAac && discoveredTsUrls.length > 0 && req.method !== 'HEAD') {
        for (const segUrl of discoveredTsUrls.slice(-2)) {
          remuxDvbTsToAac(segUrl, effectiveReferer, false).catch(() => {});
        }

        if (isDvbHeadendStream(targetUrl) && !manifestText.includes('#EXT-X-STREAM-INF')) {
          const seqMatch = manifestText.match(/#EXT-X-MEDIA-SEQUENCE:(\d+)/i);
          if (seqMatch) {
            const baseSeq = parseInt(seqMatch[1], 10);
            const nowMs = Date.now();
            const currentSegs: RollingDvbSeg[] = [];
            let pendingExtinf = '#EXTINF:2.500000,';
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
                const targetDur = targetDurMatch ? targetDurMatch[1] : '4';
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
              }
            }
          }
        }
      }

      const isStaticVodManifest =
        manifestText.includes('#EXT-X-ENDLIST') ||
        (!manifestText.includes('#EXT-X-MEDIA-SEQUENCE') && targetUrl.includes('ibra.lat'));
      if (!forceAac && isStaticVodManifest) {
        vodHlsManifestCache.set(vodCacheKey, finalManifest);
      } else if (
        !forceAac &&
        !isStaticVodManifest &&
        discoveredTsUrls.length > 0 &&
        req.method !== 'HEAD'
      ) {
        const latestSeg = discoveredTsUrls[discoveredTsUrls.length - 1];
        if (latestSeg) {
          prefetchSegmentToWarmCache(latestSeg, effectiveReferer).catch(() => {});
          const predictedNextSeg = deriveNextPredictedSegmentUrl(latestSeg);
          if (predictedNextSeg) {
            prefetchSegmentToWarmCache(predictedNextSeg, effectiveReferer).catch(() => {});
          }
        }
      }

      applyProxyCorsHeaders(res, reqId, req);
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      applyManifestCacheHeaders(res, isStaticVodManifest);
      res.setHeader('Content-Length', String(Buffer.byteLength(finalManifest)));
      if (req.method === 'HEAD') {
        res.status(200).end();
        return;
      }
      res.send(finalManifest);
    } catch (err) {
      logger.error({ err, reqId, targetUrl }, 'hls_proxy_fetch_failed');
      applyProxyCorsHeaders(res, reqId, req);
      res.setHeader('X-Signal-Failover', '1');
      res.status(503).send('HLS proxy fetch failed');
    }
  };
}
