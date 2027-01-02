import type express from 'express';
import type http from 'http';
import { resolveOfficialChannelLogoUrl } from '../../../src/shared/channelLogos.ts';
import { registerProxyRoutes } from '../../routes/proxies.ts';
import { registerCleanVodRoutes } from '../../cleanVod/routes.ts';
import {
  getLiveVoiceMatches,
  registerSportsRoutes,
} from '../../routes/sports.ts';
import { registerDeepLinkRoutes } from '../../routes/deepLinkResolver.ts';
import {
  getLiveVoiceChannels,
  registerIptvAndTdtRoutes,
} from '../../routes/iptv.ts';
import { registerOttPlaybackRoutes } from '../../routes/ottPlaybackRoutes.ts';
import { registerWorldTvRoutes } from '../../routes/worldTvRoutes.ts';
import { registerEpgRoutes } from '../../services/epgService.ts';
import { registerCastellanoCatalogRoutes } from '../../routes/castellanoCatalog.ts';
import { registerCatalaCatalogRoutes } from '../../routes/catalaCatalog.ts';
import { registerYouTubeCatalogRoutes } from '../../routes/youtubeCatalog.ts';
import { registerClipboxRoutes } from '../../routes/clipboxRoutes.ts';
import { registerRbtvRoutes } from '../../routes/rbtvRoutes.ts';
import { registerRbtvApkRoutes } from '../../routes/rbtvApkRoutes.ts';
import { registerBelixRoutes } from '../../routes/belixRoutes.ts';
import { registerFutbolVivoRoutes } from '../../routes/futbolVivoRoutes.ts';
import { registerProvidersRoutes } from '../../routes/providersRoutes.ts';
import { registerAtresplayerRoutes } from '../../routes/atresplayerRoutes.ts';
import { registerMovistarDaznRoutes } from '../../routes/movistarDaznRoutes.ts';
import { registerVpnGatewayRoutes } from '../../routes/vpnGatewayRoutes.ts';
import { registerPushRoutes } from '../../routes/pushRoutes.ts';
import { registerClipsRoutes } from '../../routes/clipsRoutes.ts';
import { registerGoalVaultRoutes } from '../../routes/goalVaultRoutes.ts';
import { registerAiHubRoutes } from '../../routes/aiHubRoutes.ts';
import { registerReelsStudioRoutes } from '../../routes/reelsStudioRoutes.ts';
import { registerMarketingRoutes } from '../../routes/marketingRoutes.ts';
import { registerDriveStreamRoutes } from '../../routes/driveStreamRoutes.ts';
import { registerVoiceAssistantRoutes } from '../../routes/voiceAssistant.ts';
import { registerAiMediaRoutes } from '../../routes/aiStudio/aiMediaRoutes.ts';
import { setupGeminiLiveWebSocket } from '../../routes/geminiLive.ts';
import { createSlidingWindowRateLimiter } from '../../middleware/errorHandler.ts';

export interface MediaRouteDeps {
  httpServer: http.Server;
  getPublicOrigin: (req: express.Request) => string;
}

export function registerMediaRoutes(
  app: express.Express,
  deps: MediaRouteDeps
): ReturnType<typeof setupGeminiLiveWebSocket> {
  const { httpServer, getPublicOrigin } = deps;

  const extractStreamRateLimit = createSlidingWindowRateLimiter({
    maxRequests: 60,
    windowMs: 60_000,
    keyPrefix: 'extract-stream',
  });
  const hlsProxyRateLimit = createSlidingWindowRateLimiter({
    maxRequests: 240,
    windowMs: 60_000,
    keyPrefix: 'hls-proxy',
  });
  const embedAndImgProxyRateLimit = createSlidingWindowRateLimiter({
    maxRequests: 180,
    windowMs: 60_000,
    keyPrefix: 'embed-img-proxy',
  });
  const youtubeCatalogRateLimit = createSlidingWindowRateLimiter({
    maxRequests: 30,
    windowMs: 60_000,
    keyPrefix: 'youtube-catalog',
  });
  const providerLiveRateLimit = createSlidingWindowRateLimiter({
    maxRequests: 90,
    windowMs: 60_000,
    keyPrefix: 'provider-live',
  });
  const providerSegRateLimit = createSlidingWindowRateLimiter({
    maxRequests: 240,
    windowMs: 60_000,
    keyPrefix: 'provider-seg',
  });

  app.use('/api/extract/stream', extractStreamRateLimit);
  app.use('/api/hls-proxy', hlsProxyRateLimit);
  app.use('/api/providers/live', providerLiveRateLimit);
  app.use(['/api/providers/seg', '/api/belix/stream', '/api/belix/seg'], providerSegRateLimit);
  app.use(
    ['/api/img-proxy', '/api/embed-proxy', '/api/embed-script', '/api/embed-fetch'],
    embedAndImgProxyRateLimit
  );
  // Búsqueda de YouTube: evita amplificación DoS con queries únicas (cache LRU
  // de 150 entradas se llena y cada query nueva fuerza fetch real a YouTube).
  app.use('/api/catalog/youtube', youtubeCatalogRateLimit);

  registerProxyRoutes(app, { getPublicOrigin });
  app.use('/api/clean-vod/session', extractStreamRateLimit);
  registerCleanVodRoutes(app);
  registerSportsRoutes(app);
  registerDeepLinkRoutes(app, { getPublicOrigin });
  registerIptvAndTdtRoutes(app, { getPublicOrigin });
  registerOttPlaybackRoutes(app, { getPublicOrigin });
  registerWorldTvRoutes(app);
  registerEpgRoutes(app);
  registerCastellanoCatalogRoutes(app);
  registerCatalaCatalogRoutes(app);
  registerYouTubeCatalogRoutes(app);
  registerClipboxRoutes(app);
  registerRbtvRoutes(app);
  registerRbtvApkRoutes(app);

  // The simulator has its own origin and authentication; never expose its token here.
  app.get(/^\/seccion\/rbtv\+apk\/?$/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const target = new URL(process.env.RBTV_APKSIM_URL || '');
      if (
        target.protocol !== 'https:' ||
        target.username ||
        target.password ||
        target.search ||
        target.hash
      ) {
        throw new Error('Invalid simulator URL');
      }
      res.redirect(302, target.href);
    } catch {
      res
        .status(503)
        .type('text/plain')
        .send('RBTV+ APK: simulator HTTPS endpoint not configured.');
    }
  });

  registerBelixRoutes(app, { getPublicOrigin });
  registerFutbolVivoRoutes(app, { getPublicOrigin });
  registerProvidersRoutes(app, { getPublicOrigin });
  registerAtresplayerRoutes(app);
  registerMovistarDaznRoutes(app);
  registerVpnGatewayRoutes(app);
  registerPushRoutes(app);
  registerClipsRoutes(app);
  registerGoalVaultRoutes(app);
  registerAiHubRoutes(app);
  registerReelsStudioRoutes(app);
  registerMarketingRoutes(app);
  registerDriveStreamRoutes(app);
  registerVoiceAssistantRoutes(app, {
    getChannels: getLiveVoiceChannels,
    resolveLogoUrl: resolveOfficialChannelLogoUrl,
    getSportsMatches: getLiveVoiceMatches,
  });
  registerAiMediaRoutes(app);

  return setupGeminiLiveWebSocket(httpServer, {
    getChannels: getLiveVoiceChannels,
    getSportsMatches: getLiveVoiceMatches,
  });
}
