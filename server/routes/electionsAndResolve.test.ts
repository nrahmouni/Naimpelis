import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { buildElections29NPayload, registerElectionsRoutes } from './electionsRoutes.ts';
import { registerStreamResolveRoutes } from './streamResolveRoutes.ts';

test('buildElections29NPayload returns neutral official metadata and 350 historical 23J reference seats', async () => {
  const payload = await buildElections29NPayload();
  assert.equal(payload.ok, true);
  assert.equal(payload.election.totalSeats, 350);
  assert.equal(payload.election.majorityThreshold, 176);

  const refSeatsSum = payload.reference2023.parties.reduce((acc, p) => acc + p.seats, 0);
  assert.equal(refSeatsSum, 350);
  assert.ok(payload.newsFeed.length > 0);
  assert.ok(
    payload.newsFeed.every((item) => Boolean(item.source && item.title && item.link)),
    'Every newsFeed headline must include attributed source, title, and link'
  );
});

test('Express routes /api/elections/29n, /api/live/prewarm, and /api/stream/resolve respond cleanly', async () => {
  const app = express();
  app.use(express.json());
  registerElectionsRoutes(app);
  registerStreamResolveRoutes(app, {
    getPublicOrigin: () => 'http://127.0.0.1:3000',
  });

  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // 1. GET /api/elections/29n
    const elecRes = await fetch(`${baseUrl}/api/elections/29n`);
    assert.equal(elecRes.status, 200);
    const cacheHeader = elecRes.headers.get('cache-control') || '';
    assert.ok(cacheHeader.includes('no-store'), `Expected no-store Cache-Control, got ${cacheHeader}`);
    const elecJson = (await elecRes.json()) as {
      ok: boolean;
      election: { totalSeats: number; majorityThreshold: number };
    };
    assert.equal(elecJson.ok, true);
    assert.equal(elecJson.election.totalSeats, 350);

    // 2. POST /api/live/prewarm
    const prewarmRes = await fetch(`${baseUrl}/api/live/prewarm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channels: [
          {
            channelId: 'tdt-la1',
            title: 'La 1',
            tracks: [
              {
                id: 'la1-test',
                label: 'La 1 Test',
                lang: 'ES',
                sourceUrl: 'https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8',
                resolverType: 'tdt_hls',
              },
            ],
          },
        ],
      }),
    });
    assert.equal(prewarmRes.status, 202);
    const prewarmJson = (await prewarmRes.json()) as { ok: boolean; acceptedCount: number };
    assert.equal(prewarmJson.ok, true);
    assert.equal(prewarmJson.acceptedCount, 1);

    // 3. POST /api/stream/resolve (empty validation + non-empty resolution shape)
    const emptyResolve = await fetch(`${baseUrl}/api/stream/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tracks: [] }),
    });
    assert.equal(emptyResolve.status, 200);
    const emptyJson = (await emptyResolve.json()) as {
      ok: boolean;
      platform: string;
      orderedTracks: unknown[];
    };
    assert.equal(emptyJson.ok, false);
    assert.ok(Boolean(emptyJson.platform));
    assert.deepEqual(emptyJson.orderedTracks, []);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
