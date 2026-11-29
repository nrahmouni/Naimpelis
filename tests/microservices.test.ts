import { EventEmitter } from 'events';
import { describe, expect, it } from 'vitest';
import {
  mapPathToServiceId,
  serviceMesh,
  serviceMeshGatewayMiddleware,
} from '../server/gateway/serviceMesh';
import {
  EXPANDED_GENRES,
  FAST_THEMATIC_CHANNELS,
} from '../server/services/catalogDiscoveryService';
import { sniffStreamViaHttp } from '../server/services/streamSnifferService';

describe('Microservice Gateway & Service Mesh', () => {
  it('routes API paths to dedicated microservice nodes', () => {
    expect(mapPathToServiceId('/api/catalog/collections')).toBe('catalog-discovery');
    expect(mapPathToServiceId('/api/catalog/discover')).toBe('catalog-discovery');
    expect(mapPathToServiceId('/api/extract/stream')).toBe('stream-extractor');
    expect(mapPathToServiceId('/api/hls-proxy')).toBe('stream-extractor');
    expect(mapPathToServiceId('/api/providers/live/ultra-vip/736389.m3u8')).toBe('stream-extractor');
    expect(mapPathToServiceId('/api/providers/vod/ultra-vip/123.mp4')).toBe('stream-extractor');
    expect(mapPathToServiceId('/api/dvb-live/abc/index.m3u8')).toBe('stream-extractor');
    expect(mapPathToServiceId('/api/providers/browse')).toBe('live-media-epg');
    expect(mapPathToServiceId('/api/epg/now')).toBe('live-media-epg');
    expect(mapPathToServiceId('/api/sports/live')).toBe('football-matchboard');
    expect(mapPathToServiceId('/api/tv/pair/create')).toBe('smart-tv-pairing');
    expect(mapPathToServiceId('/api/metrics/qoe')).toBe('qoe-telemetry');
    expect(mapPathToServiceId('/api/health')).toBe('api-gateway');
  });

  it('tracks microservice health and latency metrics', () => {
    serviceMesh.recordSuccess('catalog-discovery', 24);
    serviceMesh.recordSuccess('catalog-discovery', 36);
    const statuses = serviceMesh.getAllStatuses();
    expect(statuses.length).toBe(8);
    const catalogNode = statuses.find((s) => s.id === 'catalog-discovery');
    expect(catalogNode).toBeDefined();
    expect(catalogNode?.status).toBe('healthy');
    expect(catalogNode?.requestsTotal).toBeGreaterThanOrEqual(2);
    expect(catalogNode?.avgLatencyMs).toBeGreaterThan(0);
  });

  it('exempts external IPTV provider 502 pass-throughs from error accounting and circuit breakers', () => {
    serviceMesh.resetCircuit();
    const beforeGateway = serviceMesh.getAllStatuses().find((s) => s.id === 'api-gateway')!;
    const beforeExtractor = serviceMesh.getAllStatuses().find((s) => s.id === 'stream-extractor')!;
    const initialGatewayErrors = beforeGateway.errorsTotal;
    const initialExtractorErrors = beforeExtractor.errorsTotal;

    for (let i = 0; i < 6; i++) {
      const headers: Record<string, string> = {};
      const res = new EventEmitter() as EventEmitter & {
        statusCode: number;
        setHeader: (k: string, v: string) => void;
        getHeader: (k: string) => string | undefined;
        status: (code: number) => typeof res;
        json: () => void;
      };
      res.statusCode = 502;
      res.setHeader = (k, v) => {
        headers[k.toLowerCase()] = v;
      };
      res.getHeader = (k) => headers[k.toLowerCase()];
      res.status = (code) => {
        res.statusCode = code;
        return res;
      };
      res.json = () => {};

      const req = {
        headers: {},
        originalUrl: '/api/providers/live/ultra-vip/736389.m3u8',
        path: '/api/providers/live/ultra-vip/736389.m3u8',
      };

      let nextCalled = false;
      serviceMeshGatewayMiddleware(req as never, res as never, () => {
        nextCalled = true;
      });
      expect(nextCalled).toBe(true);
      expect(headers['x-service-node']).toBe('stream-extractor');
      res.emit('finish');
    }

    const afterGateway = serviceMesh.getAllStatuses().find((s) => s.id === 'api-gateway')!;
    const afterExtractor = serviceMesh.getAllStatuses().find((s) => s.id === 'stream-extractor')!;
    expect(afterGateway.errorsTotal).toBe(initialGatewayErrors);
    expect(afterExtractor.errorsTotal).toBe(initialExtractorErrors);
    expect(afterExtractor.status).toBe('healthy');
    expect(afterGateway.status).toBe('healthy');
  });
});

describe('Expanded Catalog & FAST Channels Microservice', () => {
  it('provides 14 localized genres with valid TMDB IDs', () => {
    expect(EXPANDED_GENRES.length).toBe(14);
    const ids = new Set(EXPANDED_GENRES.map((g) => g.id));
    expect(ids.size).toBe(14);
    for (const genre of EXPANDED_GENRES) {
      expect(genre.es.length).toBeGreaterThan(0);
      expect(genre.ca.length).toBeGreaterThan(0);
      expect(genre.en.length).toBeGreaterThan(0);
    }
  });

  it('provides verified 24/7 thematic FAST channels with unique IDs', () => {
    expect(FAST_THEMATIC_CHANNELS.length).toBeGreaterThanOrEqual(8);
    const ids = new Set(FAST_THEMATIC_CHANNELS.map((c) => c.id));
    expect(ids.size).toBe(FAST_THEMATIC_CHANNELS.length);
    for (const ch of FAST_THEMATIC_CHANNELS) {
      expect(ch.streamUrl.startsWith('https://')).toBe(true);
      expect(['hls', 'youtube']).toContain(ch.mode);
    }
  });
});

describe('Puppeteer-free HTTP Stream Sniffer', () => {
  it('recognizes direct HLS & MP4 streams without spawning headless browsers', async () => {
    const hls = await sniffStreamViaHttp('https://cdn.example.com/live/master.m3u8');
    expect(hls).toEqual({
      streamUrl: 'https://cdn.example.com/live/master.m3u8',
      referer: 'https://cdn.example.com/live/master.m3u8',
      isDirectMp4: false,
    });

    const mp4 = await sniffStreamViaHttp('https://cdn.example.com/vod/movie.mp4?token=123');
    expect(mp4).toEqual({
      streamUrl: 'https://cdn.example.com/vod/movie.mp4?token=123',
      referer: 'https://cdn.example.com/vod/movie.mp4?token=123',
      isDirectMp4: true,
    });
  });

  it('blocks known ad-network domains immediately', async () => {
    const blocked = await sniffStreamViaHttp('https://ads.doubleclick.net/pixel.m3u8');
    expect(blocked).toBeNull();
  });
});
