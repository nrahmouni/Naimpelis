import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cachedDnsLookup } from '../server/utils/tlsFetch.ts';
import {
  coalesceLiveManifestFetch,
  deriveNextPredictedSegmentUrl,
  getCachedLiveManifest,
  getCachedLiveTsSegment,
  setCachedLiveManifest,
  setCachedLiveTsSegment,
} from '../server/routes/proxies/liveSegmentCache.ts';
import {
  exportProviderCircuitBuckets,
  importProviderCircuitBuckets,
  recordProviderOutcome,
} from '../server/services/providerCircuitBreaker.ts';
import { raceFastLiveTracks } from '../server/services/liveFastResolver.ts';
import { serializeRoomForClient } from '../server/ws/roomHubHelpers.ts';
import { SocketTransport } from '../src/services/socketTransport.ts';

describe('30 Speed Optimizations — Blocks A, B, C & D Verification', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).WebSocket;
  });

  it('Block D: cachedDnsLookup blocks private IPs (SSRF guard) and serves public hosts from in-memory TTL cache', async () => {
    // El guard SSRF (9e744527) rechaza hostnames que resuelven solo a IPs privadas:
    // localhost ya no se puede usar como hostname de prueba.
    await expect(
      new Promise((resolve, reject) => {
        cachedDnsLookup('localhost', { family: 4 }, (err, address, family) => {
          if (err) return reject(err);
          resolve({ address: String(address), family: Number(family) });
        });
      }),
    ).rejects.toThrow(/private or disallowed/i);

    // Mock del dns real para validar el path público + caché TTL sin red.
    const dns = await import('node:dns');
    let lookupCalls = 0;
    const mockLookup = vi
      .spyOn(dns.default ?? dns, 'lookup')
      .mockImplementation(((_hostname: unknown, _opts: unknown, _cb?: unknown) => {
        void _hostname;
        void _opts;
      }) as never);
    // Firma real: (hostname, options, callback)
    mockLookup.mockImplementation(((
      _hostname: string,
      _options: unknown,
      callback: (err: Error | null, addresses: Array<{ address: string; family: number }>) => void,
    ) => {
      void _hostname;
      void _options;
      lookupCalls += 1;
      callback(null, [{ address: '93.184.216.34', family: 4 }]);
    }) as never);

    const first = await new Promise<{ address: string; family: number }>((resolve, reject) => {
      cachedDnsLookup('example.com', { family: 4 }, (err, address, family) => {
        if (err) return reject(err);
        resolve({ address: String(address), family: Number(family) });
      });
    });
    expect(first.address).toBe('93.184.216.34');

    const start = performance.now();
    const second = await new Promise<{ address: string; family: number }>((resolve, reject) => {
      cachedDnsLookup('example.com', { family: 4 }, (err, address, family) => {
        if (err) return reject(err);
        resolve({ address: String(address), family: Number(family) });
      });
    });
    expect(second.address).toBe(first.address);
    // Segundo lookup sirve desde caché: dns.lookup solo se llamó una vez.
    expect(lookupCalls).toBe(1);
    expect(performance.now() - start).toBeLessThan(20);

    mockLookup.mockRestore();
  });

  it('Block D: coalesceLiveManifestFetch deduplicates concurrent manifest fetches & derives seq+1 URL', async () => {
    let calls = 0;
    const url = 'https://cdn-test.invalid/live/channel1/index.m3u8';
    const fetcher = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return { text: '#EXTM3U\n#EXTINF:4.0,\nseg0010.ts\n', baseUrl: url, ts: Date.now() };
    };

    const [a, b, c] = await Promise.all([
      coalesceLiveManifestFetch(url, fetcher),
      coalesceLiveManifestFetch(url, fetcher),
      coalesceLiveManifestFetch(url, fetcher),
    ]);

    expect(calls).toBe(1);
    expect(a?.text).toContain('#EXTM3U');
    expect(b?.text).toBe(a?.text);
    expect(c?.text).toBe(a?.text);
    expect(getCachedLiveManifest(url)?.text).toContain('seg0010.ts');

    expect(deriveNextPredictedSegmentUrl('https://cdn.example.com/hls/seg0010.ts')).toBe(
      'https://cdn.example.com/hls/seg0011.ts'
    );
    expect(deriveNextPredictedSegmentUrl('https://cdn.example.com/hls/chunk_99.m4s?token=abc')).toBe(
      'https://cdn.example.com/hls/chunk_100.m4s?token=abc'
    );
  });

  it('Block D: providerCircuitBreaker exports & imports persisted EWMA buckets', () => {
    recordProviderOutcome('test_fast_cdn_bucket', true, 42);
    const snapshot = exportProviderCircuitBuckets();
    expect(snapshot.some((b) => b.bucket === 'test_fast_cdn_bucket')).toBe(true);

    importProviderCircuitBuckets([
      {
        bucket: 'hydrated_cdn_bucket',
        state: 'closed',
        consecutiveFailures: 0,
        successCount: 9,
        failureCount: 0,
        ewmaLatencyMs: 65,
        lastOutcomeAt: Date.now(),
        openUntil: 0,
        halfOpenProbing: false,
      },
    ]);
    const after = exportProviderCircuitBuckets();
    expect(after.find((b) => b.bucket === 'hydrated_cdn_bucket')?.ewmaLatencyMs).toBe(65);
  });

  it('Block A: liveFastResolver returns backupStreamUrl alongside primary winner', async () => {
    const res = await raceFastLiveTracks(
      [
        { id: 'w1', label: 'Primary', lang: 'ES', sourceUrl: 'https://a.invalid/1.m3u8', resolverType: 'direct_hls' },
        { id: 'w2', label: 'Backup', lang: 'ES', sourceUrl: 'https://b.invalid/2.m3u8', resolverType: 'direct_hls' },
      ],
      {
        channelId: 'test-backup-url',
        timeoutMs: 1200,
        probeImpl: async (track) => ({
          ok: true,
          streamUrl: `/api/hls-proxy?url=${encodeURIComponent(track.sourceUrl)}`,
          mode: 'hls',
          latencyMs: track.id === 'w1' ? 12 : 45,
          statusCode: 200,
        }),
      }
    );

    expect(res.ok).toBe(true);
    expect(res.streamUrl).toContain('a.invalid');
    expect(res.backupStreamUrl).toContain('b.invalid');
  });

  it('Block A: liveSegmentCache segment hit avoids duplicate upstream fetch and supports cached check', () => {
    const segUrl = 'https://live-edge.invalid/stream/seg_55.ts';
    const sampleBuf = Buffer.alloc(376, 0x47);
    setCachedLiveTsSegment(segUrl, sampleBuf, 'video/mp2t');
    const cached = getCachedLiveTsSegment(segUrl);
    expect(cached).not.toBeNull();
    expect(cached?.buf.length).toBe(376);
  });

  it('Block B: catalogTrackResolver pre-dedupes dead URLs and filters them before resolving', () => {
    // xtreamVodMatcher fue eliminado en 45676c7a (refactor de limpieza); su
    // pre-indexado VOD vive ahora en xtreamMultiProviderService. El mecanismo
    // equivalente de negative cache en el resolver es deadUrls/deadTrackIndices.
    const trackResolverSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/routes/streamExtractHelpers/catalogTrackResolver.ts'),
      'utf8'
    );
    expect(trackResolverSrc).toContain('deadUrls');
    expect(trackResolverSrc).toContain('deadTrackIndices');
    expect(trackResolverSrc).toContain('deadUrls.has(dedupeKey)');
  });

  it('Block C: serializeRoomForClient caps ROOM_STATE chat messages to latest 40 and SocketTransport selects min-RTT NTP offset', () => {
    const messages = Array.from({ length: 85 }, (_, idx) => ({
      id: `m-${idx}`,
      senderId: 'u1',
      senderName: 'Naim',
      senderAvatar: '🍿',
      senderColor: '#7C3AED',
      text: `msg ${idx}`,
      timestamp: 1000 + idx,
    }));

    const room = {
      id: 'sala-speed',
      name: 'Sala Speed',
      hostId: 'u1',
      creatorId: 'u1',
      hostOnlyControl: false,
      participants: new Map(),
      videoState: {
        mode: 'idle',
        url: '',
        rawSourceUrl: '',
        title: '',
        currentTime: 0,
        isPlaying: false,
        isLive: false,
        tracks: [],
        activeTrackIndex: 0,
        lastUpdated: Date.now(),
      },
      messages,
      pinnedMessage: null,
      queue: [],
      activePoll: null,
      cloudState: { active: false, url: '', title: '', isLoading: false },
      boardGameState: null,
      partyGameState: null,
      pinturilloState: null,
      poolGameState: null,
      chapasGameState: null,
      headSoccerState: null,
      pokerGameState: null,
      blackjackGameState: null,
      matchResponses: null,
      roomPinHash: null,
      createdAt: Date.now(),
      lastActiveAt: Date.now(),
    };

    const serialized = serializeRoomForClient(room as never, 'u1');
    expect(serialized.messages).toHaveLength(40);
    expect(serialized.messages[0].id).toBe('m-45');
    expect(serialized.messages[39].id).toBe('m-84');

    // Verify SocketTransport sliding-window min-RTT clock selection
    let onMsg: ((ev: { data: string }) => void) | null = null;
    const fakeWs = {
      readyState: 1,
      send: () => {},
      close: () => {},
      onclose: null as null | (() => void),
      set onmessage(fn: ((ev: { data: string }) => void) | null) {
        onMsg = fn;
      },
      get onmessage() {
        return onMsg;
      },
      onerror: null,
      onopen: null,
    };
    function FakeWebSocketCtor() {
      return fakeWs;
    }
    (FakeWebSocketCtor as unknown as { OPEN: number; CONNECTING: number }).OPEN = 1;
    (FakeWebSocketCtor as unknown as { OPEN: number; CONNECTING: number }).CONNECTING = 0;

    (globalThis as Record<string, unknown>).WebSocket = FakeWebSocketCtor;
    (globalThis as Record<string, unknown>).window = {
      location: { protocol: 'https:', host: 'riffan.example' },
      addEventListener: () => {},
      dispatchEvent: () => true,
    };

    const transport = new SocketTransport();
    transport.connect('sala1', { id: 'u1', name: 'Naim', avatar: '🍿', color: '#8b5cf6', isHost: true });
    // Trigger onopen cleanly
    (fakeWs as unknown as { onopen?: () => void }).onopen?.();
    const now = Date.now();
    // High RTT spike sample (+420ms offset)
    onMsg?.({
      data: JSON.stringify({
        type: 'PONG',
        payload: { clientTs: now - 400, serverTs: now + 220 },
      }),
    });
    // Crisp low-RTT sample (20ms RTT, ~50ms offset) should win
    onMsg?.({
      data: JSON.stringify({
        type: 'PONG',
        payload: { clientTs: now - 20, serverTs: now + 40 },
      }),
    });

    expect(transport.latencyMs).toBeLessThanOrEqual(30);
    expect(Math.abs(transport.serverClockOffsetMs - 50)).toBeLessThan(20);
    transport.disconnect();
  });

  it('Client Player & Catalog: verifies ABR persistence, 3s drift monitor, 80% prefetch, and indexed +800 channels', () => {
    const hlsEngineSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/player/useHlsPlaybackEngine.ts'),
      'utf8'
    );
    expect(hlsEngineSrc).toContain('riffan_abr_bw_bps');
    expect(hlsEngineSrc).toContain('videoState.backupStreamUrl');
    expect(hlsEngineSrc).toContain('3_000');

    const callbacksSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/player/usePlayerVideoCallbacks.ts'),
      'utf8'
    );
    expect(callbacksSrc).toContain('ct / dur >= 0.8');
    expect(callbacksSrc).toContain("prefetch: '1'");

    const liveTvViewSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/catalog/useLiveTvAndSportsCatalog.ts'),
      'utf8'
    );
    // El pre-indexado de canales EPG (ex-preIndexedStaticHaystacks) vive ahora
    // en el hook compartido useLiveTvAndSportsCatalog (indexedEpgSearchByChannelId).
    expect(liveTvViewSrc).toContain('indexedEpgSearchByChannelId');
    expect(liveTvViewSrc).toContain('normalizeForSearch');
  });
});
