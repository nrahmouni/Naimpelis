import type http from 'http';
import type { WebSocketServer } from 'ws';
import { logger } from './logger.ts';

export interface GracefulShutdownDeps {
  httpServer: http.Server;
  wss?: WebSocketServer;
  stopTimers?: Array<() => void>;
  closeStreams?: Array<() => void>;
  cleanupSessions?: Array<() => void | Promise<void>>;
  timeoutMs?: number;
  exitFn?: (code: number) => void;
}

function withTimeout(promise: Promise<unknown>, ms: number): Promise<boolean> {
  const safeMs = Math.max(1, Math.floor(ms));
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(false);
      }
    }, safeMs);
    timer.unref?.();

    promise
      .then(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(true);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(true);
        }
      });
  });
}

export function createGracefulShutdownHandler(deps: GracefulShutdownDeps) {
  let shuttingDown = false;
  let exited = false;
  const timeoutMs = deps.timeoutMs ?? 8000;
  const exitFn = deps.exitFn ?? ((code: number) => process.exit(code));

  const safeExit = (code: number): void => {
    if (exited) return;
    exited = true;
    exitFn(code);
  };

  return async function handleShutdown(signal: string, exitCode = 0): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;

    logger.info({ signal, exitCode }, 'graceful_shutdown_started');

    const forceTimer = setTimeout(() => {
      logger.warn({ signal, exitCode, timeoutMs }, 'graceful_shutdown_forced_exit');
      safeExit(exitCode);
    }, timeoutMs);
    forceTimer.unref?.();

    // 1. Stop background timers/schedulers first
    for (const stop of deps.stopTimers || []) {
      try {
        stop();
      } catch (err) {
        logger.warn({ err }, 'graceful_shutdown_timer_stop_error');
      }
    }

    // 2. Explicitly end active SSE / streaming responses so httpServer.close() drains cleanly
    for (const closeStream of deps.closeStreams || []) {
      try {
        closeStream();
      } catch (err) {
        logger.warn({ err }, 'graceful_shutdown_stream_close_error');
      }
    }

    // 3. Stop accepting new HTTP connections and close idle keep-alive sockets
    const httpServerWithExtras = deps.httpServer as http.Server & {
      closeIdleConnections?: () => void;
      closeAllConnections?: () => void;
    };
    let httpClosed = false;
    const httpClosePromise = new Promise<void>((resolve) => {
      try {
        deps.httpServer.close((err) => {
          httpClosed = true;
          if (err) {
            logger.warn({ err }, 'graceful_shutdown_http_close_warning');
          }
          resolve();
        });
      } catch (err) {
        httpClosed = true;
        logger.warn({ err }, 'graceful_shutdown_http_close_warning');
        resolve();
      }
    });
    if (typeof httpServerWithExtras.closeIdleConnections === 'function') {
      try {
        httpServerWithExtras.closeIdleConnections();
      } catch {
        // ignore
      }
    }

    // 4. Notify and close WebSocket clients (code 1001) + bounded wss.close()
    if (deps.wss) {
      try {
        for (const client of deps.wss.clients) {
          try {
            if (client.readyState === client.OPEN || client.readyState === client.CONNECTING) {
              client.close(1001, 'Server restarting');
            }
          } catch {
            // ignore closed socket
          }
        }
        const wssClosed = await withTimeout(
          new Promise<void>((resolve) => {
            deps.wss?.close(() => resolve());
          }),
          1500
        );
        if (!wssClosed) {
          logger.warn({ signal }, 'graceful_shutdown_wss_close_timeout');
        }
      } catch (err) {
        logger.warn({ err }, 'graceful_shutdown_wss_close_error');
      }
    }

    // 5. Wait for active HTTP requests to drain before force-closing remaining sockets
    const httpDrainTimeoutMs = Math.max(100, Math.min(4000, Math.floor(timeoutMs * 0.5)));
    const drained = await withTimeout(httpClosePromise, httpDrainTimeoutMs);
    if (!drained && !httpClosed) {
      logger.warn({ signal, httpDrainTimeoutMs }, 'graceful_shutdown_http_drain_timeout');
      if (typeof httpServerWithExtras.closeAllConnections === 'function') {
        try {
          httpServerWithExtras.closeAllConnections();
        } catch {
          // ignore
        }
      }
    }

    // 6. Cleanup DVB sessions and persistence stores (PG/Redis) with individual timeouts
    for (const cleanup of deps.cleanupSessions || []) {
      const completed = await withTimeout(
        Promise.resolve()
          .then(() => cleanup())
          .catch((err) => {
            logger.warn({ err }, 'graceful_shutdown_session_cleanup_error');
          }),
        2500
      );
      if (!completed) {
        logger.warn({ signal }, 'graceful_shutdown_session_cleanup_timeout');
      }
    }

    clearTimeout(forceTimer);
    logger.info({ signal, exitCode }, 'graceful_shutdown_complete');
    safeExit(exitCode);
  };
}
