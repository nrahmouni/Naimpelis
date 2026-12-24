import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import type http from 'node:http';
import type express from 'express';

import { ProcessBudgetGuard } from '../server/services/processBudgetGuard.ts';
import {
  getRedisMemoryCacheStats,
  redisGetJson,
  redisSetJson,
  resetRedisForTest,
} from '../server/db/redisClient.ts';
import {
  getQoeWriteQueueSize,
  persistQoeSample,
} from '../server/services/telemetryStore.ts';
import {
  isNonRetryablePostgresInitError,
  resolvePostgresConfig,
} from '../server/db/postgresClient.ts';
import {
  buildContentSecurityPolicy,
  createSlidingWindowRateLimiter,
  resolveApiRouteDeadlineMs,
  securityHeadersMiddleware,
} from '../server/middleware/errorHandler.ts';
import { createGracefulShutdownHandler } from '../server/utils/gracefulShutdown.ts';
import { isServerUnderMediaLoad } from '../server/services/backgroundLoadGuard.ts';
import {
  registerActiveStreamResponse,
  closeAllActiveStreams,
  getActiveStreamResponseCount,
} from '../server/utils/activeStreamRegistry.ts';
import { shouldReportClientErrorWithTtl } from '../src/utils/clientTelemetry.ts';
import { SocketTransport } from '../src/services/socketTransport.ts';

test('ProcessBudgetGuard prioritizes live tasks over background and enforces concurrency caps', async () => {
  const guard = new ProcessBudgetGuard({ ffmpeg: 1, ffprobe: 1, curl: 1 });
  const events: string[] = [];

  const releaseFirst = await guard.acquireSlot('ffmpeg', { priority: 'live', label: 'slot1' });
  events.push('slot1_acquired');

  const bgPromise = guard
    .acquireSlot('ffmpeg', { priority: 'background', label: 'bg', timeoutMs: 2000 })
    .then((releaseBg) => {
      events.push('bg_acquired');
      releaseBg();
    });

  const livePromise = guard
    .acquireSlot('ffmpeg', { priority: 'live', label: 'live2', timeoutMs: 2000 })
    .then((releaseLive) => {
      events.push('live2_acquired');
      releaseLive();
    });

  // Idempotent release should only release once and wake the live waiter before background
  releaseFirst();
  releaseFirst();

  await Promise.all([bgPromise, livePromise]);
  assert.deepEqual(events, ['slot1_acquired', 'live2_acquired', 'bg_acquired']);
});

test('ProcessBudgetGuard rejects background tasks immediately under RSS pressure', async () => {
  const guard = new ProcessBudgetGuard({ ffmpeg: 2, ffprobe: 2, curl: 2 }, 1);
  await assert.rejects(
    () => guard.acquireSlot('ffmpeg', { priority: 'background', label: 'heavy-bg' }),
    /Background subprocess rejected/
  );
  // Live priority still proceeds despite low background RSS cap
  const releaseLive = await guard.acquireSlot('ffmpeg', { priority: 'live', label: 'urgent-live' });
  releaseLive();
});

test('redisClient in-memory fallback enforces byte cap via LRU eviction', async () => {
  await resetRedisForTest();
  const payloadChunk = 'x'.repeat(400 * 1024); // ~400 KB per entry (under MAX_REDIS_JSON_BYTES)
  for (let i = 0; i < 140; i += 1) {
    const ok = await redisSetJson(`test:memcap:${i}`, { idx: i, data: payloadChunk }, 120);
    assert.equal(ok, true);
  }
  const stats = getRedisMemoryCacheStats();
  assert.ok(stats.totalBytes > 0 && stats.totalBytes <= stats.maxBytes, `Expected 0 < ${stats.totalBytes} <= ${stats.maxBytes}`);
  // Oldest item should have been evicted while newest item remains present
  const oldest = await redisGetJson(`test:memcap:0`);
  const newest = await redisGetJson(`test:memcap:139`);
  assert.equal(oldest, null);
  assert.ok(newest !== null);
  await resetRedisForTest();
});

test('telemetryStore retains QoE samples in bounded queue when PostgreSQL is unavailable', async () => {
  const before = getQoeWriteQueueSize();
  await persistQoeSample({
    id: `qoe-test-${Date.now()}`,
    ts: Date.now(),
    platform: 'smart-tv',
    startupMs: 420,
    rebufferCount: 0,
    rebufferMs: 0,
  });
  const after = getQoeWriteQueueSize();
  assert.ok(after >= before);
});

test('postgresClient distinguishes non-retryable auth/db errors from transient startup errors', () => {
  const cfg = resolvePostgresConfig({} as NodeJS.ProcessEnv);
  assert.equal(isNonRetryablePostgresInitError({ code: '28P01' }, cfg), true);
  assert.equal(isNonRetryablePostgresInitError({ code: '3D000' }, cfg), true);
  assert.equal(isNonRetryablePostgresInitError({ code: 'EACCES' }, cfg), true);
  assert.equal(isNonRetryablePostgresInitError({ code: 'ECONNREFUSED' }, cfg), false);
  assert.equal(
    isNonRetryablePostgresInitError({ message: 'Connection terminated unexpectedly' }, cfg),
    false
  );
});

test('CSP omits unsafe-eval in production unless explicitly enabled, and route deadlines classify endpoints', () => {
  const prodCsp = buildContentSecurityPolicy({ isProd: true, allowUnsafeEval: false });
  assert.equal(prodCsp.includes("'unsafe-eval'"), false);
  assert.ok(prodCsp.includes("object-src 'none'"));
  assert.ok(prodCsp.includes("script-src 'self'"));

  const devCsp = buildContentSecurityPolicy({ isProd: false, allowUnsafeEval: true });
  assert.equal(devCsp.includes("'unsafe-eval'"), true);

  assert.equal(resolveApiRouteDeadlineMs('/api/hls-proxy/stream.m3u8'), null);
  assert.equal(resolveApiRouteDeadlineMs('/api/events/stream'), null);
  assert.equal(resolveApiRouteDeadlineMs('/api/ai/recommend'), 90_000);
  assert.equal(resolveApiRouteDeadlineMs('/api/epg/live'), 30_000);
});

test('only the Micro Racer document allows WebAssembly compilation', () => {
  const policyFor = (path: string) => {
    const headers: Record<string, string> = {};
    securityHeadersMiddleware(
      { path, headers: {} } as never,
      { setHeader: (name: string, value: string) => { headers[name] = value; } } as never,
      () => undefined,
    );
    return headers['Content-Security-Policy'];
  };
  assert.ok(policyFor('/games/kids/arcade-microRacer/index.html').includes("'wasm-unsafe-eval'"));
  assert.equal(policyFor('/games/kids/arcade-skyhop/index.html').includes("'wasm-unsafe-eval'"), false);
  assert.equal(policyFor('/tv').includes("'wasm-unsafe-eval'"), false);
  assert.equal(buildContentSecurityPolicy({ allowUnsafeEval: false, allowWasmEval: true }).includes("'unsafe-eval'"), false);
});

test('createSlidingWindowRateLimiter stays synchronous when Redis offline and returns 429 cleanly', () => {
  const limiter = createSlidingWindowRateLimiter({
    maxRequests: 2,
    windowMs: 60_000,
    keyPrefix: 'unit-test-rl',
  });

  const makeReq = () =>
    ({
      ip: '127.0.0.99',
      socket: { remoteAddress: '127.0.0.99' },
      headers: {},
    }) as unknown as express.Request;

  const makeRes = () => {
    const out = {
      statusCode: 200,
      headers: {} as Record<string, string>,
      body: null as unknown,
      setHeader(k: string, v: string) {
        this.headers[k.toLowerCase()] = String(v);
      },
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(payload: unknown) {
        this.body = payload;
        return this;
      },
    };
    return out;
  };

  let nextCalls = 0;
  const r1 = makeRes();
  limiter(makeReq(), r1 as unknown as express.Response, () => {
    nextCalls += 1;
  });
  const r2 = makeRes();
  limiter(makeReq(), r2 as unknown as express.Response, () => {
    nextCalls += 1;
  });
  const r3 = makeRes();
  limiter(makeReq(), r3 as unknown as express.Response, () => {
    nextCalls += 1;
  });

  assert.equal(nextCalls, 2);
  assert.equal(r3.statusCode, 429);
  assert.equal((r3.body as { success?: boolean })?.success, false);
});

test('activeStreamRegistry and gracefulShutdown drain streams before closing httpServer', async () => {
  const order: string[] = [];
  let exitedWith: number | null = null;
  let streamEnded = false;

  const fakeStreamRes = {
    writableEnded: false,
    destroyed: false,
    listeners: new Map<string, () => void>(),
    once(ev: string, cb: () => void) {
      this.listeners.set(ev, cb);
      return this;
    },
    end() {
      streamEnded = true;
      this.writableEnded = true;
      order.push('stream_ended');
      this.listeners.get('close')?.();
    },
  };

  registerActiveStreamResponse(fakeStreamRes as unknown as express.Response);
  assert.ok(getActiveStreamResponseCount() >= 1);

  const fakeServer = {
    close(cb?: (err?: Error) => void) {
      order.push('http_closed');
      cb?.();
    },
    closeIdleConnections() {
      order.push('idle_closed');
    },
  } as unknown as http.Server;

  const handler = createGracefulShutdownHandler({
    httpServer: fakeServer,
    stopTimers: [() => order.push('timers_stopped')],
    closeStreams: [() => closeAllActiveStreams()],
    cleanupSessions: [async () => { order.push('sessions_cleaned'); }],
    timeoutMs: 1000,
    exitFn: (code) => {
      exitedWith = code;
    },
  });

  await handler('uncaughtException', 1);

  assert.equal(streamEnded, true);
  assert.equal(exitedWith, 1);
  assert.equal(getActiveStreamResponseCount(), 0);
  assert.ok(order.indexOf('timers_stopped') < order.indexOf('stream_ended'));
  assert.ok(order.indexOf('stream_ended') < order.indexOf('http_closed'));
  assert.ok(order.indexOf('http_closed') < order.indexOf('sessions_cleaned'));
});

test('backgroundLoadGuard yields when RSS threshold is exceeded', () => {
  assert.equal(isServerUnderMediaLoad(9999, 1), true);
});

test('clientTelemetry TTL deduplication expires after TTL window', () => {
  const map = new Map<string, number>();
  assert.equal(shouldReportClientErrorWithTtl(map, 'TypeError: x', 'app.ts:1', 1000, 5000), true);
  assert.equal(shouldReportClientErrorWithTtl(map, 'TypeError: x', 'app.ts:1', 3000, 5000), false);
  assert.equal(shouldReportClientErrorWithTtl(map, 'TypeError: x', 'app.ts:1', 6100, 5000), true);
});

test('SocketTransport respects bufferedAmount backpressure and supports clean destroy()', () => {
  class TestTransport extends SocketTransport {
    public attachMockWs(mock: WebSocket) {
      this.ws = mock;
    }
    public enqueueViaSend(type: string, payload: unknown) {
      this.send(type, payload);
    }
    public triggerFlush() {
      (this as unknown as { flushPendingMessages: () => void }).flushPendingMessages();
    }
  }

  const transport = new TestTransport();
  const sentFrames: string[] = [];
  const mockWs = {
    readyState: 1,
    bufferedAmount: 1024 * 1024, // > 512 KB backpressure
    send(data: string) {
      sentFrames.push(data);
    },
    close() {},
  } as unknown as WebSocket;

  (globalThis as Record<string, unknown>).WebSocket = { OPEN: 1, CONNECTING: 0 };
  transport.attachMockWs(mockWs);
  transport.enqueueViaSend('SEND_CHAT', { text: 'hola' });
  assert.equal(sentFrames.length, 0);
  assert.equal(transport.getDiagnostics().queuedCount, 1);

  (mockWs as unknown as { bufferedAmount: number }).bufferedAmount = 0;
  transport.triggerFlush();
  assert.equal(sentFrames.length, 1);
  assert.equal(transport.getDiagnostics().queuedCount, 0);

  transport.destroy();
  assert.equal(transport.isConnected(), false);
});

test('Smart TV ES5 scripts (tv-state.js, tv-player-core.js) remain syntactically valid without ES6 declarations', () => {
  for (const rel of ['public/tv/tv-state.js', 'public/tv/tv-player-core.js']) {
    const abs = path.resolve(process.cwd(), rel);
    const code = fs.readFileSync(abs, 'utf8');
    // Verify valid JS syntax parse
    new vm.Script(code, { filename: rel });
    assert.equal(/\bconst\s+[a-zA-Z_$]/.test(code), false, `${rel} must not declare const`);
    assert.equal(/\blet\s+[a-zA-Z_$]/.test(code), false, `${rel} must not declare let`);
    assert.equal(/=>/.test(code), false, `${rel} must not use arrow functions`);
  }
});
