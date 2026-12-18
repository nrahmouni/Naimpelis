import express from 'express';
import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { registerExternalCatalogExportRoutes } from '../server/routes/externalCatalogExportRoutes.ts';
import type { SpanishTdtChannelDef } from '../server/data/tdtTypes.ts';

const MOCK_CHANNELS: SpanishTdtChannelDef[] = [
  {
    id: 'mplus-laliga',
    dial: 54,
    name: 'M+ LaLiga TV',
    shortMark: 'ML',
    brandTone: '#00a8e8',
    network: 'Movistar Plus+',
    category: 'movistar',
    quality: '1080p FHD',
    description: 'Fútbol LaLiga',
    countryCode: 'ES',
    channels: [
      {
        id: 'secret-track-1',
        label: 'Main',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'http://secret-provider.example/user/pass/12345.m3u8',
        resolverType: 'direct_hls',
      },
    ],
  },
  {
    id: 'la-1',
    dial: 1,
    name: 'La 1',
    shortMark: '1',
    brandTone: '#0055aa',
    network: 'RTVE',
    category: 'generalistas',
    quality: '1080p FHD',
    description: 'Generalista nacional',
    countryCode: 'ES',
    channels: [],
  },
];

let server: http.Server | null = null;

async function startTestApp(apiKey = ''): Promise<string> {
  const app = express();
  app.use(express.json());
  registerExternalCatalogExportRoutes(app, {
    getPublicOrigin: () => 'https://riffantv.duckdns.org',
    getApiKey: () => apiKey,
    getChannels: () => MOCK_CHANNELS,
  });
  return new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server?.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve(`http://127.0.0.1:${port}`);
    });
  });
}

afterEach(async () => {
  if (!server) return;
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  server = null;
});

describe('externalCatalogExportRoutes', () => {
  it('returns dynamic catalog on empty POST /api/channel/get_list without leaking raw track credentials', async () => {
    const baseUrl = await startTestApp('');
    const res = await fetch(`${baseUrl}/api/channel/get_list`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: '',
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.server).toBe('https://riffantv.duckdns.org');
    expect(body.counts.channels).toBe(2);
    expect(body.channels[0].streamUrl).toBe('https://riffantv.duckdns.org/api/iptv/live/mplus-laliga');
    expect(body.channels[0].tracksCount).toBe(1);
    expect(JSON.stringify(body)).not.toContain('secret-provider.example');
    expect(JSON.stringify(body)).not.toContain('user/pass');
  });

  it('filters channels with form-urlencoded POST body and rejects invalid params', async () => {
    const baseUrl = await startTestApp('');
    const res = await fetch(`${baseUrl}/api/catalog/get_list`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'type=channels&category=movistar&limit=5',
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.channels).toHaveLength(1);
    expect(body.channels[0].id).toBe('mplus-laliga');

    const bad = await fetch(`${baseUrl}/api/channel/get_list`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'invalid_type' }),
    });
    expect(bad.status).toBe(400);
  });

  it('enforces x-api-key or Bearer auth when EXTERNAL_CATALOG_API_KEY is configured', async () => {
    const baseUrl = await startTestApp('my-secret-export-key');

    const missing = await fetch(`${baseUrl}/api/channel/get_list`, { method: 'POST', body: '' });
    expect(missing.status).toBe(401);

    const wrong = await fetch(`${baseUrl}/api/channel/get_list`, {
      method: 'POST',
      headers: { 'x-api-key': 'wrong-key' },
      body: '',
    });
    expect(wrong.status).toBe(401);

    const okHeader = await fetch(`${baseUrl}/api/channel/get_list`, {
      method: 'POST',
      headers: { 'x-api-key': 'my-secret-export-key' },
      body: '',
    });
    expect(okHeader.status).toBe(200);

    const okBearer = await fetch(`${baseUrl}/api/channel/get_list`, {
      method: 'POST',
      headers: { Authorization: 'Bearer my-secret-export-key' },
      body: '',
    });
    expect(okBearer.status).toBe(200);
  });
});
