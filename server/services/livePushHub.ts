import express from 'express';
import type { Express, Request, Response } from 'express';
import { logger } from '../utils/logger.ts';
import { runtimeMetrics } from './runtimeMetricsCollector.ts';
import { registerActiveStreamResponse } from '../utils/activeStreamRegistry.ts';

export type PublicPushEventName =
  | 'connected'
  | 'scores:update'
  | 'football-board:update'
  | 'channels:health'
  | 'feature-flags:update'
  | 'auto_goal:saved'
  | 'auto_goal:var_cancelled'
  | 'match_recap:saved'
  | 'match:snapshot'
  | 'match:goal'
  | 'match:goal_disallowed'
  | 'heartbeat';

interface SseClient {
  id: string;
  res: Response;
  connectedAt: number;
}

type MatchCloseHook = (clientId: string, matchKey: string) => void;

class LivePushHub {
  private publicClients = new Map<string, SseClient>();
  private adminClients = new Map<string, SseClient>();
  private clientMatchSubscriptions = new Map<string, string>();
  private matchCloseHooks = new Set<MatchCloseHook>();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private adminTickerTimer: ReturnType<typeof setInterval> | null = null;
  private totalBroadcasts = 0;

  private adminSnapshotProvider: (() => Promise<unknown> | unknown) | null = null;

  setAdminSnapshotProvider(fn: () => Promise<unknown> | unknown): void {
    this.adminSnapshotProvider = fn;
  }

  onMatchSubscriptionClosed(hook: MatchCloseHook): () => void {
    this.matchCloseHooks.add(hook);
    return () => {
      this.matchCloseHooks.delete(hook);
    };
  }

  start(): void {
    if (!this.heartbeatTimer) {
      this.heartbeatTimer = setInterval(() => {
        runtimeMetrics.sampleSystemTick();
        this.broadcastPublic('heartbeat', { ts: Date.now() });
      }, 15_000);
      this.heartbeatTimer.unref?.();
    }

    if (!this.adminTickerTimer) {
      this.adminTickerTimer = setInterval(() => {
        if (this.adminClients.size === 0 || !this.adminSnapshotProvider) return;
        void Promise.resolve(this.adminSnapshotProvider())
          .then((snap) => {
            this.broadcastAdmin('admin:telemetry', snap);
          })
          .catch((err) => {
            logger.debug({ err }, 'admin_sse_snapshot_error');
          });
      }, 2500);
      this.adminTickerTimer.unref?.();
    }
  }

  stop(): void {
    import('./footballGoalPushService.ts')
      .then((m) => m.stopFootballGoalPushWatcher())
      .catch(() => {});
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.adminTickerTimer) {
      clearInterval(this.adminTickerTimer);
      this.adminTickerTimer = null;
    }
    for (const [id, matchKey] of this.clientMatchSubscriptions.entries()) {
      for (const hook of this.matchCloseHooks) {
        try {
          hook(id, matchKey);
        } catch {
          // ignore
        }
      }
    }
    this.clientMatchSubscriptions.clear();
    for (const c of this.publicClients.values()) {
      try {
        c.res.end();
      } catch {
        // ignore
      }
    }
    for (const c of this.adminClients.values()) {
      try {
        c.res.end();
      } catch {
        // ignore
      }
    }
    this.publicClients.clear();
    this.adminClients.clear();
  }

  private writeSse(res: Response, event: string, data: unknown): boolean {
    if (res.writableEnded || res.destroyed) return false;
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      return true;
    } catch {
      return false;
    }
  }

  attachPublicClient(req: Request, res: Response): void {
    const id = `sse-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    registerActiveStreamResponse(res);
    this.publicClients.set(id, { id, res, connectedAt: Date.now() });
    this.writeSse(res, 'connected', { id, ts: Date.now() });

    req.on('close', () => {
      this.publicClients.delete(id);
      const prevMatchKey = this.clientMatchSubscriptions.get(id);
      if (prevMatchKey) {
        this.clientMatchSubscriptions.delete(id);
        for (const hook of this.matchCloseHooks) {
          try {
            hook(id, prevMatchKey);
          } catch {
            // ignore
          }
        }
      }
    });
  }

  hasPublicClient(clientId: string): boolean {
    const client = this.publicClients.get(clientId);
    return Boolean(client && !client.res.writableEnded && !client.res.destroyed);
  }

  setPublicClientMatch(clientId: string, matchKey: string | null): string | null {
    const prev = this.clientMatchSubscriptions.get(clientId) || null;
    if (!matchKey) {
      this.clientMatchSubscriptions.delete(clientId);
      return prev;
    }
    if (!this.hasPublicClient(clientId)) return prev;
    this.clientMatchSubscriptions.set(clientId, matchKey);
    return prev;
  }

  sendToPublicClient(clientId: string, event: PublicPushEventName, payload: unknown): boolean {
    const client = this.publicClients.get(clientId);
    if (!client) return false;
    const ok = this.writeSse(client.res, event, payload);
    if (!ok) {
      this.publicClients.delete(clientId);
      this.clientMatchSubscriptions.delete(clientId);
    }
    return ok;
  }

  broadcastToMatchSubscribers(
    matchKey: string,
    event: PublicPushEventName,
    payload: unknown
  ): void {
    if (!matchKey || this.clientMatchSubscriptions.size === 0) return;
    for (const [clientId, subKey] of this.clientMatchSubscriptions.entries()) {
      if (subKey !== matchKey) continue;
      this.sendToPublicClient(clientId, event, payload);
    }
  }

  attachAdminClient(req: Request, res: Response): void {
    const id = `admin-sse-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    registerActiveStreamResponse(res);
    this.adminClients.set(id, { id, res, connectedAt: Date.now() });
    this.writeSse(res, 'connected', { id, ts: Date.now() });

    if (this.adminSnapshotProvider) {
      void Promise.resolve(this.adminSnapshotProvider())
        .then((snap) => this.writeSse(res, 'admin:telemetry', snap))
        .catch(() => {});
    }

    req.on('close', () => {
      this.adminClients.delete(id);
    });
  }

  broadcastPublic(event: PublicPushEventName, payload: unknown): void {
    if (this.publicClients.size === 0) return;
    this.totalBroadcasts += 1;
    for (const [id, client] of this.publicClients.entries()) {
      if (!this.writeSse(client.res, event, payload)) {
        this.publicClients.delete(id);
        this.clientMatchSubscriptions.delete(id);
      }
    }
  }

  broadcastAdmin(event: string, payload: unknown): void {
    if (this.adminClients.size === 0) return;
    this.totalBroadcasts += 1;
    for (const [id, client] of this.adminClients.entries()) {
      if (!this.writeSse(client.res, event, payload)) {
        this.adminClients.delete(id);
      }
    }
  }

  getStats() {
    return {
      publicSseClients: this.publicClients.size,
      adminSseClients: this.adminClients.size,
      matchSubscribedClients: this.clientMatchSubscriptions.size,
      totalBroadcasts: this.totalBroadcasts,
    };
  }
}

export const livePushHub = new LivePushHub();

export function registerLivePushRoutes(app: Express): void {
  app.get('/api/events/stream', (req, res) => {
    livePushHub.attachPublicClient(req, res);
  });

  app.post('/api/events/match-subscribe', express.json({ limit: '8kb' }), async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const clientId = typeof body.clientId === 'string' ? body.clientId.trim().slice(0, 64) : '';
    if (!clientId || !/^sse-[0-9]+-[a-z0-9]+$/i.test(clientId)) {
      return res.status(400).json({ ok: false, error: 'clientId inválido' });
    }
    if (!livePushHub.hasPublicClient(clientId)) {
      return res.status(404).json({ ok: false, error: 'Cliente SSE no activo' });
    }

    const { attachSharedSseMatchSubscriber, detachSharedSseMatchSubscriber } = await import(
      './liveGoalStreamService.ts'
    );

    if (body.clear === true) {
      detachSharedSseMatchSubscriber(clientId);
      return res.json({ ok: true, subscribed: false });
    }

    const cleanStr = (v: unknown, maxLen: number) =>
      typeof v === 'string' ? v.trim().slice(0, maxLen) : '';
    const params = {
      eventId: cleanStr(body.eventId, 64) || undefined,
      fotmobMatchId: cleanStr(body.fotmobMatchId, 32) || undefined,
      leagueSlug: cleanStr(body.leagueSlug, 64) || undefined,
      homeTeam: cleanStr(body.homeTeam, 80) || undefined,
      awayTeam: cleanStr(body.awayTeam, 80) || undefined,
      dateKey: cleanStr(body.dateKey, 24) || undefined,
    };

    if (!params.eventId && !params.fotmobMatchId && !params.homeTeam && !params.awayTeam) {
      detachSharedSseMatchSubscriber(clientId);
      return res.json({ ok: true, subscribed: false });
    }

    const matchKey = attachSharedSseMatchSubscriber(clientId, params);
    return res.json({ ok: true, subscribed: true, matchKey });
  });
}
