import type express from 'express';
import {
  buildHlsProxyUrl,
  buildTsProxyUrl,
  type ExtractedStreamResult,
} from '../../extractors/httpHelpers.ts';
import {
  extractLiveSportsHlsDirect,
  fetchSportsHtmlHop,
  sniffStreamWithHeadless,
  verifyM3u8HasCleanVideoFrame,
} from '../../extractors/sportsExtractor.ts';
import { channelHealthMonitor } from '../../services/channelHealthMonitor.ts';
import {
  getProviderDiversityKey,
  providerCircuitRegistry,
} from '../../services/liveSignalOrchestrator.ts';

export function formatExtractResponseForClient(
  req: express.Request,
  payload: ExtractedStreamResult,
  getPublicOrigin: (r: express.Request) => string
): ExtractedStreamResult & { requestId?: string } {
  const headerReqId =
    typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'] : '';
  const requestId =
    (payload as { requestId?: string }).requestId ||
    headerReqId ||
    `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  if (String(req.query.abs || '') !== '1') {
    return { ...payload, requestId };
  }
  const publicOrigin = getPublicOrigin(req);
  const absProxyUrl = (u?: string): string | undefined => {
    if (!u) return u;
    if (u.startsWith('/api/hls-proxy/') || u.startsWith('/api/vod-manifest/')) {
      const full = `${publicOrigin}${u}`;
      return full.includes('abs=1') ? full : `${full}${full.includes('?') ? '&' : '?'}abs=1`;
    }
    if (
      u.startsWith('/api/ts-proxy/') ||
      u.startsWith('/api/embed-proxy') ||
      u.startsWith('/api/dvb-live/')
    ) {
      return `${publicOrigin}${u}`;
    }
    return u;
  };
  return {
    ...payload,
    requestId,
    streamUrl: absProxyUrl(payload.streamUrl) || payload.streamUrl,
    tracks: Array.isArray(payload.tracks)
      ? payload.tracks.map((tr) => ({
          ...tr,
          resolvedStreamUrl: absProxyUrl(tr.resolvedStreamUrl),
        }))
      : payload.tracks,
  };
}

type SniffedExtractResult = NonNullable<Awaited<ReturnType<typeof extractLiveSportsHlsDirect>>>;
const inFlightExternalExtracts = new Map<string, Promise<SniffedExtractResult | null>>();

export async function handleExternalSportsExtract(params: {
  rawInput: string;
  resolverType: string;
  preferLang: string;
  titleHint: string;
  cacheKey: string;
  setCache: (key: string, val: ExtractedStreamResult) => void;
  sendOk: (payload: ExtractedStreamResult) => express.Response;
  sendJsonStatus: (status: number, body: Record<string, any>) => express.Response;
}): Promise<express.Response> {
  const {
    rawInput,
    resolverType,
    cacheKey,
    setCache,
    sendOk,
    sendJsonStatus,
  } = params;

  const fullTargetUrl = /^https?:\/\//i.test(rawInput) ? rawInput : `https://${rawInput}`;
  const knownHealth = channelHealthMonitor.getTrackHealth(fullTargetUrl);
  if (
    knownHealth &&
    knownHealth.statusCode === 422 &&
    knownHealth.checkedAt &&
    Date.now() - knownHealth.checkedAt < 90_000
  ) {
    return sendJsonStatus(422, {
      success: false,
      brokenGreenFeed: true,
      canUseCloudBrowser: false,
      error:
        'Señal previamente descartada por trama verde/corrupta; cambiando automáticamente a señal estable.',
    });
  }

  const dedupKey = `${resolverType}:${fullTargetUrl}`;
  let inflight = inFlightExternalExtracts.get(dedupKey);
  if (!inflight) {
    inflight = (async (): Promise<SniffedExtractResult | null> => {
      const directSports = await extractLiveSportsHlsDirect(fullTargetUrl).catch(() => null);
      if (directSports) return directSports;
      const isKnownDirectMirror = /footunder\.online|tilinhd\.|streamxhd\./i.test(fullTargetUrl);
      if (resolverType === 'sports_channel' && isKnownDirectMirror) {
        return null;
      }
      return (await sniffStreamWithHeadless(fullTargetUrl)) as SniffedExtractResult | null;
    })().finally(() => {
      if (inFlightExternalExtracts.get(dedupKey) === inflight) {
        inFlightExternalExtracts.delete(dedupKey);
      }
    });
    inFlightExternalExtracts.set(dedupKey, inflight);
  }

  const resolvedSniff = await inflight;

  if (resolvedSniff?.isBrokenGreenFeed) {
    channelHealthMonitor.setTrackHealth(fullTargetUrl, {
      status: 'down',
      statusCode: 422,
      failCount: 3,
      checkedAt: Date.now(),
      qoeFailures: 3,
    });
    providerCircuitRegistry.recordFailure(
      getProviderDiversityKey({ sourceUrl: fullTargetUrl }),
      'green_screen_h264'
    );
    return sendJsonStatus(422, {
      success: false,
      brokenGreenFeed: true,
      canUseCloudBrowser: false,
      error:
        'Trama H.264 corrupta o pantalla verde (#005200) descartada; cambiando automáticamente a pista satélite 1080p verificada.',
    });
  }

  const sniffed = resolvedSniff;

  if (sniffed && sniffed.streamUrl) {
    const alreadyVerified = Boolean(sniffed.verifiedClean);
    if (
      !alreadyVerified &&
      !sniffed.isDirectMp4 &&
      (resolverType === 'sports_channel' || /\.m3u8(\?|$)/i.test(sniffed.streamUrl))
    ) {
      const checkM3u = await fetchSportsHtmlHop(sniffed.streamUrl, sniffed.referer).catch(() => '');
      if (checkM3u.includes('#EXTM3U')) {
        const clean = await verifyM3u8HasCleanVideoFrame(
          checkM3u,
          sniffed.streamUrl,
          sniffed.referer
        );
        if (!clean) {
          channelHealthMonitor.setTrackHealth(fullTargetUrl, {
            status: 'down',
            statusCode: 422,
            failCount: 3,
            checkedAt: Date.now(),
            qoeFailures: 3,
          });
          providerCircuitRegistry.recordFailure(
            getProviderDiversityKey({ sourceUrl: fullTargetUrl }),
            'corrupt_video_frame'
          );
          return sendJsonStatus(422, {
            success: false,
            brokenGreenFeed: true,
            canUseCloudBrowser: false,
            error:
              'Señal con interferencias H.264 descartada automáticamente; saltando a pista satélite 1080p limpia.',
          });
        }
      }
    }

    channelHealthMonitor.recordPlaybackFeedback(fullTargetUrl, { startupMs: 120 });

    const proxiedUrl = sniffed.isDirectMp4
      ? buildTsProxyUrl(sniffed.streamUrl, sniffed.referer)
      : buildHlsProxyUrl(sniffed.streamUrl, sniffed.referer);

    const result: ExtractedStreamResult = {
      success: true,
      mode: sniffed.isDirectMp4 ? 'direct' : 'hls',
      streamUrl: proxiedUrl,
      rawStreamUrl: sniffed.streamUrl,
      referer: sniffed.referer,
      expiresAt: Date.now() + 3 * 60 * 1000,
    };
    setCache(cacheKey, result);
    return sendOk(result);
  }

  channelHealthMonitor.recordPlaybackFeedback(fullTargetUrl, { failed: true });
  return sendJsonStatus(404, {
    success: false,
    canUseCloudBrowser: false,
    error:
      'Señal sin flujo HLS/MP4 directo compatible (fuentes embed/vidrock desactivadas para garantizar calidad).',
  });
}
