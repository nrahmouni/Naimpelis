import type http from 'http';
import type { WebSocketServer } from 'ws';
import { emitStructuredLog, logger } from '../utils/logger.ts';
import { createGracefulShutdownHandler } from '../utils/gracefulShutdown.ts';
import { serverMetricsCollector } from '../services/serverMetricsService.ts';
import { channelHealthMonitor } from '../services/channelHealthMonitor.ts';
import { stopCatalogRefreshScheduler } from '../services/catalogRefreshService.ts';
import { livePushHub } from '../services/livePushHub.ts';
import { workerBridge } from '../services/workerBridge.ts';
import { roomPubSubBridge } from '../services/roomPubSubBridge.ts';
import { destroyAllLiveDvbSessions } from '../routes/proxies/dvbTranscoder.ts';
import { shutdownAllMatchEventWatchers } from '../services/liveGoalStreamService.ts';
import { stopTeamAutoGoalDvrService } from '../services/teamAutoGoalDvrService.ts';
import { shutdownAllGoalVaultWatchers } from '../services/matchGoalVaultService.ts';
import { closeTelemetryStore } from '../services/telemetryStore.ts';
import { closeAllActiveStreams } from '../utils/activeStreamRegistry.ts';
import {
  startRuntimeWarmupAndSchedulers,
  type WarmupSchedulerHandle,
} from './runtimeWarmup.ts';

let serverShuttingDown = false;

export function isServerShuttingDown(): boolean {
  return serverShuttingDown;
}

export function bindHttpServerWithRetry(params: {
  httpServer: http.Server;
  port: number;
  nodeEnv: string;
  onStarted: (warmup: WarmupSchedulerHandle) => void;
}): void {
  const { httpServer, port, nodeEnv, onStarted } = params;
  let listenAttempts = 0;
  const maxListenAttempts = 10;

  function bindHttpServer() {
    httpServer.listen(port, '0.0.0.0', () => {
      logger.info({ port, env: nodeEnv }, 'naim_cine_engine_started');
      onStarted(startRuntimeWarmupAndSchedulers());
    });
  }

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE' && listenAttempts < maxListenAttempts) {
      listenAttempts += 1;
      logger.warn({ port, attempt: listenAttempts }, 'port_in_use_retrying_listen');
      setTimeout(() => {
        try {
          httpServer.close();
        } catch {
          // ignore close race
        }
        bindHttpServer();
      }, 350);
      return;
    }
    logger.error({ err, port }, 'http_server_listen_error');
    process.exit(1);
  });

  bindHttpServer();
}

export function installServerProcessLifecycle(params: {
  httpServer: http.Server;
  wss: WebSocketServer;
  getWarmupHandle: () => WarmupSchedulerHandle | null;
  clearWarmupHandle: () => void;
}): void {
  const { httpServer, wss, getWarmupHandle, clearWarmupHandle } = params;
  const rejectionWindowMs = 60_000;
  const maxRejectionsInWindow = 5;
  const recentRejectionTs: number[] = [];

  const shutdownHandler = createGracefulShutdownHandler({
    httpServer,
    wss,
    stopTimers: [
      () => {
        serverShuttingDown = true;
        getWarmupHandle()?.stop();
        clearWarmupHandle();
        serverMetricsCollector.stop();
      },
      () => channelHealthMonitor.stopScheduler(),
      () => stopCatalogRefreshScheduler(),
      () => livePushHub.stop(),
      () => workerBridge.stop(),
      () => roomPubSubBridge.stopSyncLoop(),
    ],
    closeStreams: [
      () => {
        closeAllActiveStreams();
      },
    ],
    cleanupSessions: [
      () => {
        destroyAllLiveDvbSessions();
        shutdownAllMatchEventWatchers();
        stopTeamAutoGoalDvrService();
        shutdownAllGoalVaultWatchers();
      },
      () => closeTelemetryStore(),
    ],
  });

  process.on('uncaughtException', (err) => {
    const alreadyShuttingDown = serverShuttingDown;
    serverShuttingDown = true;
    emitStructuredLog({
      level: 'error',
      component: 'http',
      message: `uncaught_exception: ${err instanceof Error ? err.message : String(err)}`,
      context: {
        stack: err instanceof Error ? err.stack?.slice(0, 600) : undefined,
        alreadyShuttingDown,
      },
    });
    if (alreadyShuttingDown) {
      process.exit(1);
    }
    void shutdownHandler('uncaughtException', 1);
  });

  process.on('unhandledRejection', (reason) => {
    const now = Date.now();
    recentRejectionTs.push(now);
    while (recentRejectionTs.length > 0 && now - recentRejectionTs[0] > rejectionWindowMs) {
      recentRejectionTs.shift();
    }
    const stormDetected = recentRejectionTs.length >= maxRejectionsInWindow;
    emitStructuredLog({
      level: 'error',
      component: 'http',
      message: `unhandled_rejection: ${reason instanceof Error ? reason.message : String(reason)}`,
      context: {
        stack: reason instanceof Error ? reason.stack?.slice(0, 600) : undefined,
        recentRejectionsInWindow: recentRejectionTs.length,
        stormDetected,
      },
    });
    if (stormDetected && !serverShuttingDown) {
      serverShuttingDown = true;
      void shutdownHandler('unhandledRejection_storm', 1);
    }
  });

  process.on('SIGTERM', () => {
    serverShuttingDown = true;
    void shutdownHandler('SIGTERM', 0);
  });
  process.on('SIGINT', () => {
    serverShuttingDown = true;
    void shutdownHandler('SIGINT', 0);
  });
}
