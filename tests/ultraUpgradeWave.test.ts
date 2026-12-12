import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import { z } from 'zod';
import {
  createSlidingWindowRateLimiter,
  validateBody,
  validateQuery,
} from '../server/middleware/errorHandler.ts';
import { LruTtlCache } from '../src/shared/lruCache.ts';
import {
  canAttemptProvider,
  clearProviderCircuits,
  getProviderEwmaLatency,
  isProviderCircuitOpen,
  recordProviderOutcome,
} from '../server/services/providerCircuitBreaker.ts';
import {
  isDisallowedHostnameSyntax,
  isPrivateIpAddress,
  resolveSafePublicOrigin,
} from '../server/utils/ssrfGuard.ts';
import {
  isAllowedPushEndpoint,
  normalizePushPrefs,
  validateWebPushSubscription,
} from '../server/services/pushNotificationService.ts';
import * as clientDefaultProviders from '../src/config/defaultProviders';
import { DEFAULT_PROVIDER_SUMMARIES } from '../src/config/defaultProviders';

test('client defaultProviders exposes public summaries with zero credentials or server URLs', () => {
  assert.equal((clientDefaultProviders as Record<string, unknown>).DEFAULT_PROVIDERS, undefined);
  assert.equal(DEFAULT_PROVIDER_SUMMARIES.length, 8);
  for (const summary of DEFAULT_PROVIDER_SUMMARIES) {
    const raw = summary as unknown as Record<string, unknown>;
    assert.equal(raw.accounts, undefined);
    assert.equal(raw.baseUrl, undefined);
    assert.equal(raw.username, undefined);
    assert.equal(raw.password, undefined);
    assert.ok(typeof summary.id === 'string' && summary.id.length > 0);
  }
});

test('validateBody and validateQuery parse valid inputs and reject invalid payloads with 400', () => {
  const schema = z.object({
    roomId: z.string().min(2).max(24),
    limit: z.coerce.number().int().min(1).max(50).default(10),
  });

  let statusCode = 200;
  let jsonBody: unknown = null;
  let nextCalled = 0;

  const makeRes = () => {
    statusCode = 200;
    jsonBody = null;
    return {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(payload: unknown) {
        jsonBody = payload;
        return this;
      },
    } as unknown as express.Response;
  };

  const bodyMiddleware = validateBody(schema);
  const validReq = { body: { roomId: 'sala-vip', limit: '25' } } as unknown as express.Request;
  bodyMiddleware(validReq, makeRes(), () => {
    nextCalled += 1;
  });
  assert.equal(nextCalled, 1);
  assert.deepEqual(validReq.body, { roomId: 'sala-vip', limit: 25 });

  const badReq = { body: { roomId: 'x', limit: 999 } } as unknown as express.Request;
  bodyMiddleware(badReq, makeRes(), () => {
    nextCalled += 1;
  });
  assert.equal(nextCalled, 1);
  assert.equal(statusCode, 400);
  assert.equal((jsonBody as { success?: boolean }).success, false);
  assert.ok(Array.isArray((jsonBody as { issues?: unknown[] }).issues));

  const queryMiddleware = validateQuery(schema);
  const validQueryReq = { query: { roomId: 'cine-01' } } as unknown as express.Request;
  queryMiddleware(validQueryReq, makeRes(), () => {
    nextCalled += 1;
  });
  assert.equal(nextCalled, 2);
  assert.deepEqual(validQueryReq.query, { roomId: 'cine-01', limit: 10 });
});

test('createSlidingWindowRateLimiter trusts resolved req.ip over spoofable X-Forwarded-For', () => {
  const limiter = createSlidingWindowRateLimiter({
    maxRequests: 1,
    windowMs: 30_000,
    keyPrefix: 'ip-check',
  });

  let nextCount = 0;
  let lastStatus = 200;
  const headers: Record<string, string> = {};
  const makeRes = () => {
    lastStatus = 200;
    return {
      setHeader(k: string, v: string) {
        headers[k] = v;
      },
      status(code: number) {
        lastStatus = code;
        return this;
      },
      json() {
        return this;
      },
    } as unknown as express.Response;
  };

  // Same resolved req.ip with rotating spoofed XFF header should still share bucket
  const req1 = { ip: '198.51.100.5', headers: { 'x-forwarded-for': '1.2.3.4' } } as unknown as express.Request;
  const req2 = { ip: '198.51.100.5', headers: { 'x-forwarded-for': '5.6.7.8' } } as unknown as express.Request;

  limiter(req1, makeRes(), () => {
    nextCount += 1;
  });
  assert.equal(nextCount, 1);

  limiter(req2, makeRes(), () => {
    nextCount += 1;
  });
  assert.equal(nextCount, 1);
  assert.equal(lastStatus, 429);
  assert.ok(Number(headers['Retry-After']) >= 1);
});

test('LruTtlCache tracks hits/misses, prunes expired entries, and preserves hot entries on capacity', () => {
  const cache = new LruTtlCache<string, number>(2, 5_000);
  cache.set('a', 1, 1);
  cache.set('b', 2, 60_000);

  const removed = cache.pruneExpired(Date.now() + 50);
  assert.equal(removed, 1);
  assert.equal(cache.size, 1);

  assert.equal(cache.get('b'), 2);
  assert.equal(cache.get('missing'), undefined);

  const stats = cache.getStats();
  assert.equal(stats.hits, 1);
  assert.equal(stats.misses, 1);
  assert.equal(stats.hitRate, 0.5);

  // Adding 2 more entries evicts oldest cleanly
  cache.set('c', 3, 60_000);
  cache.set('d', 4, 60_000);
  assert.equal(cache.size, 2);
  assert.equal(cache.get('b'), undefined);
  assert.equal(cache.get('c'), 3);
  assert.equal(cache.get('d'), 4);
});

test('providerCircuitBreaker opens after 3 failures, allows single half-open probe after cooldown, and resets on success', () => {
  clearProviderCircuits();
  const base = 1_000_000;
  const bucket = 'probe:upstream.test';

  assert.equal(canAttemptProvider(bucket, base), true);
  recordProviderOutcome(bucket, false, 900, 'timeout', base + 10);
  recordProviderOutcome(bucket, false, 900, 'timeout', base + 20);
  assert.equal(isProviderCircuitOpen(bucket, base + 25), false);

  recordProviderOutcome(bucket, false, 900, 'timeout', base + 30);
  assert.equal(isProviderCircuitOpen(bucket, base + 31), true);
  assert.equal(canAttemptProvider(bucket, base + 1000), false);

  // After 5m cooldown, allows exactly one half-open probe
  const afterCooldown = base + 30 + 5 * 60 * 1000 + 1;
  assert.equal(canAttemptProvider(bucket, afterCooldown), true);
  assert.equal(canAttemptProvider(bucket, afterCooldown + 1), false);

  recordProviderOutcome(bucket, true, 80, undefined, afterCooldown + 50);
  assert.equal(isProviderCircuitOpen(bucket, afterCooldown + 60), false);
  assert.ok(getProviderEwmaLatency(bucket) < 120);
});

test('ssrfGuard blocks private/metadata IPs and untrusted hostnames while permitting public ones', () => {
  assert.equal(isPrivateIpAddress('127.0.0.1'), true);
  assert.equal(isPrivateIpAddress('100.64.0.1'), true);
  assert.equal(isPrivateIpAddress('169.254.169.254'), true);
  assert.equal(isPrivateIpAddress('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateIpAddress('fd12:3456:789a::1'), true);
  assert.equal(isPrivateIpAddress('1.1.1.1'), false);

  assert.equal(isDisallowedHostnameSyntax('metadata.google.internal'), true);
  assert.equal(isDisallowedHostnameSyntax('cdn.example.com'), false);

  const safeOrigin = resolveSafePublicOrigin({
    queryOrigin: 'https://evil.example.net',
    hostHeader: 'riffantv.ai.studio',
  });
  assert.equal(safeOrigin, 'https://riffantv.ai.studio');
});

test('pushNotificationService validates browser push endpoints and normalizes category preferences', () => {
  assert.equal(
    isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/abc123'),
    true
  );
  assert.equal(
    isAllowedPushEndpoint('https://web.push.apple.com/QAbCdEf123'),
    true
  );
  assert.equal(isAllowedPushEndpoint('http://127.0.0.1:8080/push'), false);
  assert.equal(isAllowedPushEndpoint('https://evil.local/hook'), false);

  const validSub = validateWebPushSubscription({
    endpoint: 'https://fcm.googleapis.com/fcm/send/token_xyz',
    keys: {
      p256dh: 'B'.repeat(48),
      auth: 'A'.repeat(16),
    },
  });
  assert.ok(validSub);
  assert.equal(
    validateWebPushSubscription({
      endpoint: 'https://169.254.169.254/latest',
      keys: { p256dh: 'B'.repeat(48), auth: 'A'.repeat(16) },
    }),
    null
  );

  assert.deepEqual(normalizePushPrefs({ football: false }), {
    invites: true,
    football: false,
    series: true,
    updates: true,
  });
});

test('index.html gates Cast SDK for iOS and vite.config.ts configures modulePreload exclusions', () => {
  const html = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
  assert.ok(html.includes('isAppleMobile'));
  assert.ok(html.includes('cast_sender.js'));

  const viteCfg = fs.readFileSync(path.join(process.cwd(), 'vite.config.ts'), 'utf8');
  assert.ok(viteCfg.includes('modulePreload'));
  assert.ok(viteCfg.includes('three-vendor'));

  const css = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf8');
  const tokensCss = fs.readFileSync(path.join(process.cwd(), 'src/design-system/tokens.css'), 'utf8');
  assert.ok(tokensCss.includes('--color-text-muted:'));
  assert.ok(css.includes('.rtv-cv-auto'));
});
