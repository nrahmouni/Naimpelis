import type express from 'express';
import { registerOperationalRoutes } from '../../routes/health.ts';
import { livePushHub, registerLivePushRoutes } from '../../services/livePushHub.ts';
import { registerAuthRoutes } from '../../routes/authRoutes.ts';
import { registerAdminRoutes } from '../../routes/adminRoutes.ts';
import { registerMasterCatalogPublicRoutes } from '../../routes/masterCatalogPublicRoutes.ts';
import { registerExternalCatalogExportRoutes } from '../../routes/externalCatalogExportRoutes.ts';
import { registerUniversalSearchRoutes } from '../../routes/universalSearchRoutes.ts';
import { registerRiffanDiscoveryRoutes } from '../../routes/riffanDiscoveryRoutes.ts';
import { registerExpandedCatalogRoutes } from '../../routes/expandedCatalog.ts';
import { registerReleaseAlertsRoutes } from '../../routes/releaseAlertsRoutes.ts';
import { SPANISH_TDT_CHANNELS } from '../../data/tdtChannels.ts';
import { CATALA_LIVE_CHANNELS } from '../../data/catalaRegistry.ts';
import {
  getCachedSportsMatches,
  getPermanent247SportsMatches,
} from '../../routes/sports.ts';
import { channelHealthMonitor } from '../../services/channelHealthMonitor.ts';
import { workerBridge } from '../../services/workerBridge.ts';
import { getActiveDvbSessionCount } from '../../services/dvbLiveSessionStore.ts';
import { createSlidingWindowRateLimiter } from '../../middleware/errorHandler.ts';
import { isServerShuttingDown } from '../serverLifecycle.ts';

export interface ControlPlaneRouteDeps {
  getPublicOrigin: (req: express.Request) => string;
  getRoomStats: () => { roomsCount: number; connectedClientsCount: number };
}

export function registerControlPlaneRoutes(
  app: express.Express,
  deps: ControlPlaneRouteDeps
): void {
  const { getPublicOrigin, getRoomStats } = deps;
  const adminRateLimit = createSlidingWindowRateLimiter({
    maxRequests: 90,
    windowMs: 60_000,
    keyPrefix: 'admin-api',
  });
  app.use('/api/admin', adminRateLimit);

  registerOperationalRoutes(app, {
    getStats: () => ({
      ...getRoomStats(),
      uptimeSec: Math.round(process.uptime()),
      activeDvbSessions: getActiveDvbSessionCount(),
    }),
    getPublicOrigin,
    isShuttingDown: isServerShuttingDown,
    refreshChannelHealth: async (force = true) => {
      const t0 = Date.now();
      const channels = [
        ...SPANISH_TDT_CHANNELS,
        ...CATALA_LIVE_CHANNELS,
        ...getPermanent247SportsMatches(),
        ...getCachedSportsMatches(),
      ];
      await channelHealthMonitor.runSweep(channels, { force });
      workerBridge.recordSweepCycle(Date.now() - t0);
      livePushHub.broadcastPublic('channels:health', {
        summary: channelHealthMonitor.getSummary(),
        ts: Date.now(),
      });
    },
  });

  registerLivePushRoutes(app);
  registerAuthRoutes(app);
  registerAdminRoutes(app, { getRoomStats, getPublicOrigin });
  registerMasterCatalogPublicRoutes(app);
  registerExternalCatalogExportRoutes(app, { getPublicOrigin });
  registerUniversalSearchRoutes(app);
  registerRiffanDiscoveryRoutes(app);
  registerExpandedCatalogRoutes(app);
  registerReleaseAlertsRoutes(app);
}
