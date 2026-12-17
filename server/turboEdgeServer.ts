import express from 'express';
import {
  handleTurboMedia,
  getTurboStreamSnapshot,
  closeTurboGatewayPool,
} from './routes/proxies/turboStreamProxy.ts';
import { closeTurboDirectPool } from './services/turboDirectEngine.ts';
import { applyProxyCorsHeaders, getOrCreateRequestId } from './routes/proxies/proxyUtils.ts';
import { closeRedis, initializeRedis, isRedisConfigured } from './db/redisClient.ts';

const app = express();
app.disable('x-powered-by');

// Optionally connect to Redis in the background so cooldowns are shared across
// riffan-riffan-8hyrnl and riffan-turbo-edge. Never blocks edge startup if Redis is absent.
if (isRedisConfigured()) {
  void initializeRedis().catch(() => undefined);
}

app.use('/api/turbostream/media', (_req, res, next) => {
  res.setHeader('X-Riffan-Turbo-Edge', '1');
  next();
});

app.get('/health', (_req, res) => {
  const snap = getTurboStreamSnapshot();
  const ok = snap.enabled && (snap.approvedRoutes > 0 || Boolean(snap.featureFlags.directEdgeEnabled));
  res.status(ok ? 200 : 503).json({
    ok,
    role: 'riffan-turbo-edge',
    approvedRoutes: snap.approvedRoutes,
    active: snap.active,
    coolingRoutes: snap.coolingRoutes,
    directPreferredRoutes: snap.directPreferredRoutes,
    directPromotions: snap.directPromotions,
    directDelivered: snap.directDelivered,
    redisBreakerSyncReady: snap.redisBreakerSyncReady,
    cacheHitRatioPct: snap.cache.hitRatioPct,
    verifiedMediaSegments: snap.performance.mediaDelivery.verifiedMediaSegments,
    verifiedMediaBytes: snap.performance.mediaDelivery.verifiedMediaBytes,
    partialRangeSegments: snap.performance.mediaDelivery.partialRangeSegments,
    skippedRedundantProbes: snap.performance.mediaDelivery.skippedRedundantProbes,
    abortedOrphanLoads: snap.cache.abortedOrphanLoads,
    prewarmStarted: snap.prewarm.started,
    prewarmSucceeded: snap.prewarm.succeeded,
    featureFlags: snap.featureFlags,
  });
});

app.get('/metrics', (_req, res) => {
  const snap = getTurboStreamSnapshot();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    role: 'riffan-turbo-edge',
    ...snap,
  });
});

app.options('/api/turbostream/media/:ticket', (req, res) => {
  applyProxyCorsHeaders(res, getOrCreateRequestId(req));
  res.status(204).end();
});

app.get('/api/turbostream/media/:ticket', handleTurboMedia);
app.head('/api/turbostream/media/:ticket', handleTurboMedia);
app.use((_req, res) => {
  res.status(404).end();
});

const port = Math.max(1024, Math.min(65535, Number(process.env.TURBO_EDGE_PORT) || 3002));
const server = app.listen(port, '0.0.0.0');

let shuttingDown = false;
function shutdown(): void {
  if (shuttingDown) return;
  shuttingDown = true;
  server.close(() => {
    void Promise.allSettled([closeTurboGatewayPool(), closeTurboDirectPool(), closeRedis()]).finally(() => {
      process.exit(0);
    });
  });
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 10_000).unref();
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
