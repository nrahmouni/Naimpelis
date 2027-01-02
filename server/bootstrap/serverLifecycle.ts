import type http from 'http';
import type { WebSocketServer } from 'ws';
import { emitStructuredLog, logger } from '../utils/logger.ts';
import { createGracefulShutdownHandler } from '../utils/gracefulShutdown.ts';
import { closeAllActiveStreams } from '../utils/activeStreamRegistry.ts';
import type { WarmupSchedulerHandle } from './runtimeWarmup.ts';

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
      void import('./runtimeWarmup.ts')
        .then(({ startRuntimeWarmupAndSchedulers }) => {
          if (serverShuttingDown) return;
          const handle = startRuntimeWarmupAndSchedulers();
          if (serverShuttingDown) {
            handle.stop();
            return;
          }
          onStarted(handle);
        })
        .catch((err) => {
          logger.error({ err }, 'runtime_warmup_load_error');
        });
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
      },
    ],
    closeStreams: [
      () => {
        closeAllActiveStreams();
      },
    ],
    cleanupSessions: [
      async () => {
        const cleanupTasks: Array<() => Promise<unknown>> = [
          () =>
            import('../services/dvbLiveSessionStore.ts').then((m) => {
              m.shutdownDvbLiveSessions();
            }),
          () =>
            import('../services/liveGoalStreamService.ts').then((m) => {
              m.shutdownAllMatchEventWatchers();
            }),
          () =>
            import('../services/teamAutoGoalDvrService.ts').then((m) => {
              m.stopTeamAutoGoalDvrService();
            }),
          () =>
            import('../services/matchGoalVaultService.ts').then((m) => {
              m.shutdownAllGoalVaultWatchers();
            }),
        ];
        const results = await Promise.allSettled(cleanupTasks.map((run) => run()));
        for (const result of results) {
          if (result.status === 'rejected') {
            logger.warn({ err: result.reason }, 'graceful_shutdown_cleanup_task_error');
          }
        }
      },
      async () => {
        const { closeTelemetryStore } = await import('../services/telemetryStore.ts');
        await closeTelemetryStore();
      },
      // Improvement #28: after the telemetry queue is flushed, close the
      // underlying PG pool and Redis client so no socket is left dangling
      // when the process exits (each close is individually bounded above).
      async () => {
        const { closePostgres } = await import('../db/postgresClient.ts');
        await closePostgres();
      },
      async () => {
        const { closeRedis } = await import('../db/redisClient.ts');
        await closeRedis();
      },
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
