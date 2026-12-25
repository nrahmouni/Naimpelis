import http from 'http';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  clearRangeUnsupportedHostsForTest,
  fetchRangeAcceleratedBuffer,
  isHostMarkedRangeUnsupported,
  streamRangeAccelerated,
} from './rangeAcceleratedFetch.ts';

describe('fetchRangeAcceleratedBuffer (IDM-style multi-range accelerator)', () => {
  let server: http.Server | null = null;

  beforeEach(() => {
    clearRangeUnsupportedHostsForTest();
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
  });

  it('downloads and reassembles a 206 multi-range payload byte-for-byte and beats a stalled chunk via hedged retry', async () => {
    // 1.5 MB synthetic MPEG-TS-aligned buffer (8000 packets * 188 bytes)
    const payload = Buffer.alloc(8000 * 188);
    for (let i = 0; i < payload.length; i += 188) {
      payload[i] = 0x47;
      payload[i + 1] = (i / 188) & 0xff;
    }

    let range2Calls = 0;
    server = http.createServer((req, res) => {
      const range = String(req.headers.range || '');
      const m = range.match(/^bytes=(\d+)-(\d+)$/);
      if (!m) {
        res.writeHead(200, { 'Content-Length': String(payload.length) });
        res.end(payload);
        return;
      }
      const start = parseInt(m[1], 10);
      const end = Math.min(payload.length - 1, parseInt(m[2], 10));
      const slice = payload.subarray(start, end + 1);
      // Stall the first attempt of the second chunk so hedged retry wins
      if (start > 0 && start <= 600 * 1024 && range2Calls === 0) {
        range2Calls += 1;
        setTimeout(() => {
          if (!res.destroyed) {
            res.writeHead(206, {
              'Content-Type': 'video/mp2t',
              'Content-Range': `bytes ${start}-${end}/${payload.length}`,
              'Content-Length': String(slice.length),
            });
            res.end(slice);
          }
        }, 1200);
        return;
      }
      res.writeHead(206, {
        'Content-Type': 'video/mp2t',
        'Content-Range': `bytes ${start}-${end}/${payload.length}`,
        'Content-Length': String(slice.length),
      });
      res.end(slice);
    });

    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    const url = `http://127.0.0.1:${addr.port}/seg_001.css`;

    const res = await fetchRangeAcceleratedBuffer(
      url,
      { 'User-Agent': 'test' },
      { firstChunkBytes: 512 * 1024, additionalParts: 3, hedgeDelayMs: 80, chunkTimeoutMs: 4000 }
    );

    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    expect(res!.partsUsed).toBeGreaterThanOrEqual(3);
    expect(res!.buffer.equals(payload)).toBe(true);
    expect(res!.elapsedMs).toBeLessThan(900);
  });

  it('marks hosts that ignore Range (200 OK) as range-unsupported while still returning the body', async () => {
    const payload = Buffer.alloc(1000 * 188, 0x47);
    server = http.createServer((_req, res) => {
      res.writeHead(200, {
        'Content-Type': 'video/mp2t',
        'Content-Length': String(payload.length),
      });
      res.end(payload);
    });

    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    const url = `http://127.0.0.1:${addr.port}/no_range.ts`;

    const res = await fetchRangeAcceleratedBuffer(url, {});
    expect(res).not.toBeNull();
    expect(res!.buffer.equals(payload)).toBe(true);
    expect(isHostMarkedRangeUnsupported(url)).toBe(true);

    // Subsequent call immediately returns null so caller uses normal streaming
    const res2 = await fetchRangeAcceleratedBuffer(url, {});
    expect(res2).toBeNull();
  });

  it('streams chunk 0 progressively before slow trailing parts finish on a verified host', async () => {
    const payload = Buffer.alloc(6000 * 188);
    for (let i = 0; i < payload.length; i += 188) {
      payload[i] = 0x47;
      payload[i + 2] = (i / 188) & 0xff;
    }

    let delayTrailingParts = false;
    server = http.createServer((req, res) => {
      const m = String(req.headers.range || '').match(/^bytes=(\d+)-(\d+)$/);
      if (!m) {
        res.writeHead(200, { 'Content-Length': String(payload.length) });
        res.end(payload);
        return;
      }
      const start = parseInt(m[1], 10);
      const end = Math.min(payload.length - 1, parseInt(m[2], 10));
      const slice = payload.subarray(start, end + 1);
      const send = () => {
        if (res.destroyed) return;
        res.writeHead(206, {
          'Content-Type': 'video/mp2t',
          'Content-Range': `bytes ${start}-${end}/${payload.length}`,
          'Content-Length': String(slice.length),
        });
        res.end(slice);
      };
      if (delayTrailingParts && start > 0) {
        setTimeout(send, 240);
      } else {
        send();
      }
    });

    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    const url = `http://127.0.0.1:${addr.port}/seg_prog.ts`;

    // First segment proves the host honors non-zero ranges
    const warmup = await fetchRangeAcceleratedBuffer(url, {}, { firstChunkBytes: 192 * 1024, additionalParts: 2 });
    expect(warmup?.buffer.equals(payload)).toBe(true);

    // Second segment must emit onHeaders with chunk 0 BEFORE slow trailing parts complete
    delayTrailingParts = true;
    const t0 = Date.now();
    let headersElapsedMs = -1;
    const received: Buffer[] = [];
    const streamed = await streamRangeAccelerated(
      url,
      {},
      {
        onHeaders: (info) => {
          headersElapsedMs = Date.now() - t0;
          received.push(info.firstChunk);
          return true;
        },
        onPart: (buf) => {
          received.push(buf);
          return true;
        },
      },
      { firstChunkBytes: 192 * 1024, additionalParts: 2, hedgeDelayMs: 1000, chunkTimeoutMs: 4000 }
    );

    expect(streamed).not.toBeNull();
    expect(streamed!.completed).toBe(true);
    expect(headersElapsedMs).toBeGreaterThanOrEqual(0);
    expect(headersElapsedMs).toBeLessThan(150);
    expect(Buffer.concat(received).equals(payload)).toBe(true);
  });

  it('rejects broken non-Vary Range CDNs before calling onHeaders and marks host unsupported', async () => {
    const payload = Buffer.alloc(4000 * 188, 0x47);
    const cachedChunk0 = payload.subarray(0, 192 * 1024);

    // Simulate Vidara/non-Vary edge cache that always serves bytes 0-196607 regardless of requested Range
    server = http.createServer((_req, res) => {
      res.writeHead(206, {
        'Content-Type': 'video/mp2t',
        'Content-Range': `bytes 0-${cachedChunk0.length - 1}/${payload.length}`,
        'Content-Length': String(cachedChunk0.length),
      });
      res.end(cachedChunk0);
    });

    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    const url = `http://127.0.0.1:${addr.port}/broken_cdn_seg.css`;

    let headersCalled = false;
    const result = await streamRangeAccelerated(
      url,
      {},
      {
        onHeaders: () => {
          headersCalled = true;
          return true;
        },
        onPart: () => true,
      },
      { firstChunkBytes: 192 * 1024, additionalParts: 2, hedgeDelayMs: 500, chunkTimeoutMs: 2000 }
    );

    expect(result).toBeNull();
    expect(headersCalled).toBe(false);
    expect(isHostMarkedRangeUnsupported(url)).toBe(true);
  });
});
