import http from 'http';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  clearRangeUnsupportedHostsForTest,
  fetchRangeAcceleratedBuffer,
  isHostMarkedRangeUnsupported,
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
});
