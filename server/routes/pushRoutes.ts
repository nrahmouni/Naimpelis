import type { Express } from 'express';
import { z } from 'zod';
import { createSlidingWindowRateLimiter, validateBody } from '../middleware/errorHandler.ts';
import {
  type PushPlatform,
  getOrInitVapidKeys,
  removePushSubscriptionByEndpoint,
  sendTestPushToEndpoint,
  updatePushSubscriptionPrefs,
  upsertPushSubscription,
  validateWebPushSubscription,
} from '../services/pushNotificationService.ts';

function normalizePlatform(raw: unknown): PushPlatform {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'android' || val === 'ios' || val === 'desktop') return val;
  return 'unknown';
}

const pushPrefsSchema = z.record(z.string(), z.unknown()).optional();

const pushSubscribeSchema = z.object({
  subscription: z.unknown(),
  userId: z.string().max(128).optional(),
  friendCode: z.string().max(32).optional(),
  platform: z.string().max(32).optional(),
  standalone: z.boolean().optional(),
  lang: z.string().max(10).optional(),
  prefs: pushPrefsSchema,
});

const pushEndpointSchema = z.object({
  endpoint: z.string().trim().min(1).max(2048),
  prefs: pushPrefsSchema,
  lang: z.string().max(10).optional(),
});

export function registerPushRoutes(app: Express): void {
  const subscribeRateLimit = createSlidingWindowRateLimiter({
    maxRequests: 30,
    windowMs: 60_000,
    keyPrefix: 'push-subscribe',
  });

  const testPushRateLimit = createSlidingWindowRateLimiter({
    maxRequests: 10,
    windowMs: 60_000,
    keyPrefix: 'push-test',
  });

  app.get('/api/push/vapid-public-key', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const keys = getOrInitVapidKeys();
    return res.json({
      ok: true,
      publicKey: keys.publicKey,
    });
  });

  app.post('/api/push/subscribe', subscribeRateLimit, validateBody(pushSubscribeSchema), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const sub = validateWebPushSubscription(req.body?.subscription);
    if (!sub) {
      return res.status(400).json({
        ok: false,
        error: 'Suscripción Web Push no válida o dominio no permitido.',
      });
    }

    const stored = upsertPushSubscription({
      subscription: sub,
      userId: typeof req.body?.userId === 'string' ? req.body.userId : undefined,
      friendCode: typeof req.body?.friendCode === 'string' ? req.body.friendCode : undefined,
      platform: normalizePlatform(req.body?.platform),
      standalone: Boolean(req.body?.standalone),
      lang: typeof req.body?.lang === 'string' ? req.body.lang : 'es',
      prefs: req.body?.prefs,
    });

    return res.status(201).json({
      ok: true,
      subscriptionId: stored.id,
      platform: stored.platform,
    });
  });

  app.post('/api/push/unsubscribe', subscribeRateLimit, validateBody(pushEndpointSchema), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const endpoint = String(req.body.endpoint || '').trim();
    const removed = removePushSubscriptionByEndpoint(endpoint);
    return res.json({ ok: true, removed });
  });

  app.post('/api/push/preferences', subscribeRateLimit, validateBody(pushEndpointSchema), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const endpoint = String(req.body.endpoint || '').trim();
    const updated = updatePushSubscriptionPrefs(endpoint, req.body?.prefs);
    return res.json({ ok: true, updated });
  });

  app.post('/api/push/test', testPushRateLimit, validateBody(pushEndpointSchema), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const endpoint = String(req.body.endpoint || '').trim();
    const lang = typeof req.body?.lang === 'string' ? req.body.lang.slice(0, 5) : 'es';
    const result = await sendTestPushToEndpoint(endpoint, lang);
    return res.json(result);
  });
}
