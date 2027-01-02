import dns from 'node:dns';
import { PassThrough } from 'node:stream';
import { gotScraping } from 'got-scraping';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// gotScraping viene del stub global (vitest.config.ts), que además provee
// gotScraping.stream para el probe empírico de timeouts más abajo.

import {
  clearStealthCachesForTest,
  getStealthHostProtocol,
  isHttp2ProtocolError,
  isRetryableTransportError,
  parseRetryAfterMs,
  shouldUseStealthChromeHeaders,
  stealthHttpFetch,
  type StealthGotRequestOptions,
  type StealthGotStreamLike,
  type StealthGotStreamResponseMeta,
  type StealthTelemetryEvent,
} from '../server/utils/stealthHttpClient.ts';
import { cachedDnsLookup, clearDnsLookupCacheForTest } from '../server/utils/tlsFetch.ts';
import {
  recordVodHostThroughput,
  resetVodHostCircuitBreakerForTest,
} from '../server/services/vodHostCircuitBreaker.ts';

function createMockStreamWithMeta(
  meta: StealthGotStreamResponseMeta,
  onEmit?: (stream: PassThrough, rawRes: StealthGotStreamResponseMeta) => void
): { stream: PassThrough; rawRes: StealthGotStreamResponseMeta } {
  const stream = new PassThrough();
  const rawRes: StealthGotStreamResponseMeta = {
    complete: true,
    destroyed: false,
    destroy: vi.fn(() => {
      rawRes.destroyed = true;
    }),
    ...meta,
  };
  queueMicrotask(() => {
    if (stream.destroyed) return;
    stream.emit('response', rawRes);
    onEmit?.(stream, rawRes);
  });
  return { stream, rawRes };
}

describe('stealthHttpClient zero-copy streaming, resilience & security invariants', () => {
  beforeEach(() => {
    clearStealthCachesForTest();
    clearDnsLookupCacheForTest();
    resetVodHostCircuitBreakerForTest();
  });

  it('resolves immediately on response headers (zero-copy streaming) and preserves 206 Range/Content-Length for MP4', async () => {
    const capturedOpts: StealthGotRequestOptions[] = [];
    let bodyStreamRef: PassThrough | null = null;

    const response = await stealthHttpFetch('https://cdn.example.com/movie.mp4', {
      headers: { Range: 'bytes=0-1048575' },
      gotStreamClient: (opts) => {
        capturedOpts.push(opts);
        const { stream } = createMockStreamWithMeta(
          {
            statusCode: 206,
            statusMessage: 'Partial Content',
            headers: {
              'content-type': 'video/mp4',
              'content-length': '1048576',
              'content-range': 'bytes 0-1048575/2147483648',
              'accept-ranges': 'bytes',
            },
            rawHeaders: [
              'Content-Type',
              'video/mp4',
              'Content-Length',
              '1048576',
              'Content-Range',
              'bytes 0-1048575/2147483648',
              'Accept-Ranges',
              'bytes',
            ],
          },
          (s) => {
            bodyStreamRef = s;
            // Push first chunk right away, leave stream open to prove response resolved before body EOF!
            s.write(Buffer.from('ftypmp42'));
          }
        );
        return stream as unknown as StealthGotStreamLike;
      },
    });

    // Resolved on TTFB while upstream body is STILL open (not buffered!)
    expect(response.status).toBe(206);
    expect(response.headers.get('content-length')).toBe('1048576');
    expect(response.headers.get('content-range')).toBe('bytes 0-1048575/2147483648');
    expect(response.headers.get('accept-ranges')).toBe('bytes');
    expect(Object.prototype.hasOwnProperty.call(capturedOpts[0].timeout, 'request')).toBe(true);
    expect(capturedOpts[0].timeout?.request).toBeUndefined();
    expect(capturedOpts[0].timeout?.response).toBeGreaterThan(0);

    // Verify empirically against got-scraping@4.2.2 defaults (which set timeout.request = 60000)
    const probeStream = gotScraping.stream('http://127.0.0.1:1/', {
      retry: { limit: 0 },
      timeout: capturedOpts[0].timeout,
    });
    probeStream.on('error', () => {});
    expect(probeStream.options.timeout.request).toBeUndefined();
    probeStream.destroy();
    expect(capturedOpts[0].headers?.Range).toBe('bytes=0-1048575');
    expect(bodyStreamRef).not.toBeNull();
    expect(bodyStreamRef!.writableEnded).toBe(false);

    const reader = response.body!.getReader();
    const first = await reader.read();
    expect(Buffer.from(first.value!).toString('utf8')).toBe('ftypmp42');

    bodyStreamRef!.end(Buffer.from('moovdata'));
    const second = await reader.read();
    expect(Buffer.from(second.value!).toString('utf8')).toBe('moovdata');
    const done = await reader.read();
    expect(done.done).toBe(true);
  });

  it('destroys upstream stream immediately on reader.cancel() and ignores late post-cancel errors', async () => {
    let upstreamRef: PassThrough | null = null;
    const response = await stealthHttpFetch('https://cdn.example.com/live/seg01.ts', {
      gotStreamClient: () => {
        const { stream } = createMockStreamWithMeta(
          {
            statusCode: 200,
            headers: { 'content-type': 'video/mp2t' },
          },
          (s) => {
            upstreamRef = s;
            s.write(Buffer.from([0x47, 0x00, 0x01, 0x02]));
          }
        );
        return stream as unknown as StealthGotStreamLike;
      },
    });

    const reader = response.body!.getReader();
    const first = await reader.read();
    expect(first.value?.byteLength).toBe(4);

    await reader.cancel();
    expect(upstreamRef!.destroyed).toBe(true);
    // Late errors/data after cancel must never crash Node with uncaught exception
    expect(() => {
      upstreamRef!.emit('error', new Error('late ECONNRESET after cancel'));
      upstreamRef!.emit('data', Buffer.from('late-chunk'));
    }).not.toThrow();
  });

  it('strips stale compressed Content-Length when got-scraping decompressed gzip/br response (fixDecompress hygiene)', async () => {
    // Reproduces got-scraping@4.2.2 fixDecompress behavior: deletes headers['content-encoding']
    // while leaving headers['content-length'] = compressed size AND rawHeaders still holding Content-Encoding.
    const response = await stealthHttpFetch('https://cdn.example.com/master.m3u8', {
      gotStreamClient: () => {
        const { stream } = createMockStreamWithMeta(
          {
            statusCode: 200,
            headers: {
              'content-type': 'application/vnd.apple.mpegurl',
              'content-length': '62', // stale compressed byte count!
            },
            rawHeaders: [
              'Content-Type',
              'application/vnd.apple.mpegurl',
              'Content-Encoding',
              'gzip',
              'Content-Length',
              '62',
            ],
          },
          (s) => {
            s.end(Buffer.from('#EXTM3U\n#EXT-X-VERSION:3\n' + 'segment.ts\n'.repeat(30)));
          }
        );
        return stream as unknown as StealthGotStreamLike;
      },
    });

    expect(response.headers.get('content-encoding')).toBeNull();
    expect(response.headers.get('content-length')).toBeNull();
    const text = await response.text();
    expect(text.length).toBeGreaterThan(200);
    expect(text).toContain('#EXTM3U');
  });

  it('aborts stalled mid-body stream via chunk-stall watchdog (bodyIdleTimeoutMs)', async () => {
    let upstreamRef: PassThrough | null = null;
    const response = await stealthHttpFetch('https://cdn.example.com/slow/seg02.ts', {
      bodyIdleTimeoutMs: 120,
      gotStreamClient: () => {
        const { stream } = createMockStreamWithMeta(
          {
            statusCode: 200,
            headers: { 'content-type': 'video/mp2t' },
          },
          (s) => {
            upstreamRef = s;
            s.write(Buffer.from([0x47, 0x40, 0x00, 0x10]));
            // Intentionally never send another chunk or EOF (simulate dead TCP socket)
          }
        );
        return stream as unknown as StealthGotStreamLike;
      },
    });

    const reader = response.body!.getReader();
    const first = await reader.read();
    expect(first.value?.byteLength).toBe(4);

    await expect(reader.read()).rejects.toThrow(/stall timeout/i);
    expect(upstreamRef!.destroyed).toBe(true);
  });

  it('suspends chunk-stall watchdog under consumer backpressure and resumes on pull() without false timeout', async () => {
    let upstreamRef: PassThrough | null = null;
    const response = await stealthHttpFetch('https://cdn.example.com/backpressure/movie.mp4', {
      bodyIdleTimeoutMs: 120,
      gotStreamClient: () => {
        const { stream } = createMockStreamWithMeta(
          {
            statusCode: 200,
            headers: { 'content-type': 'video/mp4' },
          },
          (s) => {
            upstreamRef = s;
            // Push enough chunks immediately to fill the default ReadableStream queue (desiredSize <= 0)
            s.write(Buffer.alloc(32 * 1024, 0xaa));
            s.write(Buffer.alloc(32 * 1024, 0xbb));
          }
        );
        return stream as unknown as StealthGotStreamLike;
      },
    });

    // Wait longer than bodyIdleTimeoutMs (180ms > 120ms) BEFORE reading while consumer is paused!
    await new Promise((r) => setTimeout(r, 180));
    expect(upstreamRef!.destroyed).toBe(false);

    const reader = response.body!.getReader();
    const c1 = await reader.read();
    expect(c1.done).toBe(false);
    expect(c1.value!.byteLength).toBeGreaterThan(0);

    upstreamRef!.end(Buffer.from('tail'));
    const rest: Buffer[] = [Buffer.from(c1.value!)];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) rest.push(Buffer.from(value));
    }
    expect(Buffer.concat(rest).byteLength).toBe(64 * 1024 + 4);
  });

  it('destroys discarded redirect streams cleanly and surfaces premature mid-stream socket close as error', async () => {
    let redirectStreamRef: PassThrough | null = null;
    let callIdx = 0;

    const res = await stealthHttpFetch('https://redir.cdn.example/start.ts', {
      gotStreamClient: () => {
        callIdx++;
        if (callIdx === 1) {
          const { stream } = createMockStreamWithMeta(
            {
              statusCode: 302,
              headers: { location: 'https://final.cdn.example/seg.ts' },
            },
            (s) => {
              redirectStreamRef = s;
            }
          );
          return stream as unknown as StealthGotStreamLike;
        }
        const { stream } = createMockStreamWithMeta(
          {
            statusCode: 200,
            headers: { 'content-type': 'video/mp2t' },
            complete: false,
          },
          (s, rawRes) => {
            s.write(Buffer.from([0x47, 0x01]));
            setTimeout(() => {
              rawRes.complete = false;
              s.destroy();
            }, 25);
          }
        );
        return stream as unknown as StealthGotStreamLike;
      },
    });

    expect(redirectStreamRef!.destroyed).toBe(true);
    const reader = res.body!.getReader();
    const first = await reader.read();
    expect(first.value?.byteLength).toBe(2);
    await expect(reader.read()).rejects.toThrow(/prematurely/i);
  });

  it('reuses per-host sessionToken and passes IPv4-first dnsLookup when direct, omitting dnsLookup when proxied', async () => {
    const calls: StealthGotRequestOptions[] = [];
    const mockClient = async (opts: StealthGotRequestOptions) => {
      calls.push(opts);
      return {
        statusCode: 200,
        headers: { 'content-type': 'video/mp2t' },
        body: Buffer.from('ok'),
      };
    };

    await stealthHttpFetch('https://edge1.cdn-a.example/seg1.ts', { gotClient: mockClient });
    await stealthHttpFetch('https://edge1.cdn-a.example/seg2.ts', { gotClient: mockClient });
    await stealthHttpFetch('https://edge2.cdn-b.example/seg1.ts', { gotClient: mockClient });
    await stealthHttpFetch('https://edge1.cdn-a.example/seg3.ts', {
      proxyUrl: 'http://127.0.0.1:8080',
      gotClient: mockClient,
    });

    expect(calls).toHaveLength(4);
    expect(calls[0].sessionToken).toBeDefined();
    expect(calls[1].sessionToken).toBe(calls[0].sessionToken);
    expect(calls[2].sessionToken).not.toBe(calls[0].sessionToken);
    expect(calls[0].dnsLookup).toBeTypeOf('function');
    expect(calls[0].dnsLookupIpVersion).toBe(4);
    // When proxyUrl is active, dnsLookup/agent must NOT override proxyHook
    expect(calls[3].proxyUrl).toBe('http://127.0.0.1:8080');
    expect(calls[3].dnsLookup).toBeUndefined();
    expect(calls[3].agent).toBeUndefined();
  });

  it('downgrades from HTTP/2 to HTTP/1.1 on GOAWAY/ERR_HTTP2_* and remembers host in protocol cache', async () => {
    const calls: StealthGotRequestOptions[] = [];
    let attempt = 0;

    const res = await stealthHttpFetch('https://h2flaky.cdn.example/seg1.ts', {
      gotClient: async (opts) => {
        calls.push(opts);
        attempt++;
        if (attempt === 1) {
          const err = new Error('Session closed with GOAWAY') as Error & { code?: string };
          err.code = 'ERR_HTTP2_GOAWAY_SESSION';
          throw err;
        }
        return {
          statusCode: 200,
          headers: { 'content-type': 'video/mp2t' },
          body: Buffer.from('ts-ok'),
        };
      },
    });

    expect(res.status).toBe(200);
    expect(calls).toHaveLength(2);
    expect(calls[0].http2).toBe(true);
    expect(calls[1].http2).toBe(false);
    // Session token was reset after H2 fatal error
    expect(calls[1].sessionToken).not.toBe(calls[0].sessionToken);
    expect(getStealthHostProtocol('https://h2flaky.cdn.example/seg2.ts')).toBe('http/1.1');

    // Next request to same host starts on HTTP/1.1 directly
    await stealthHttpFetch('https://h2flaky.cdn.example/seg2.ts', {
      gotClient: async (opts) => {
        calls.push(opts);
        return { statusCode: 200, headers: {}, body: Buffer.from('ok2') };
      },
    });
    expect(calls[2].http2).toBe(false);
  });

  it('automatically uses HTTP/1.1 parallel sockets when vodHostCircuitBreaker reports host is throttled', async () => {
    const target = 'https://s14.97bf1.com/hls/seg_001.ts';
    // Feed 2 slow throughput samples (<550 KB/s) so isVodHostThrottled() returns true
    recordVodHostThroughput(target, 200 * 1024, 1_000);
    recordVodHostThroughput(target, 200 * 1024, 1_000);

    const calls: StealthGotRequestOptions[] = [];
    const res = await stealthHttpFetch(target, {
      gotClient: async (opts) => {
        calls.push(opts);
        return { statusCode: 200, headers: {}, body: Buffer.from('ts-data') };
      },
    });

    expect(res.status).toBe(200);
    expect(calls[0].http2).toBe(false);
  });

  it('escalates to Chrome Desktop header generator on 403 while preserving domain Referer/Origin and memorizing host', async () => {
    const calls: StealthGotRequestOptions[] = [];
    const target = 'https://strict-waf.cdn.example/stream/seg1.ts';

    const res = await stealthHttpFetch(target, {
      headers: {
        Referer: 'https://player.example.org/watch',
        Origin: 'https://player.example.org',
      },
      gotClient: async (opts) => {
        calls.push(opts);
        if (!opts.useHeaderGenerator) {
          return { statusCode: 403, headers: {}, body: Buffer.from('Forbidden') };
        }
        return { statusCode: 200, headers: { 'content-type': 'video/mp2t' }, body: Buffer.from('ok') };
      },
    });

    expect(res.status).toBe(200);
    expect(calls).toHaveLength(2);
    expect(calls[0].useHeaderGenerator).toBe(false);
    expect(calls[1].useHeaderGenerator).toBe(true);
    expect(calls[1].headerGeneratorOptions).toBeDefined();
    expect(calls[1].headers?.Referer).toBe('https://player.example.org/watch');
    expect(calls[1].headers?.Origin).toBe('https://player.example.org');
    // Generic browser UA omitted so Chrome generator creates coherent UA + sec-ch-ua*
    expect(calls[1].headers?.['User-Agent']).toBeUndefined();
    expect(shouldUseStealthChromeHeaders(target)).toBe(true);

    // Subsequent request immediately uses Chrome headers without wasting a 403 roundtrip
    await stealthHttpFetch('https://strict-waf.cdn.example/stream/seg2.ts', {
      gotClient: async (opts) => {
        calls.push(opts);
        return { statusCode: 200, headers: {}, body: Buffer.from('ok2') };
      },
    });
    expect(calls[2].useHeaderGenerator).toBe(true);
  });

  it('retries pre-header transient 503 with Retry-After cap and emits telemetry, without retrying POST', async () => {
    const telemetry: StealthTelemetryEvent[] = [];
    let getCalls = 0;

    const getRes = await stealthHttpFetch('https://edge.retry.example/seg.ts', {
      timeoutMs: 8_000,
      onTelemetry: (ev) => telemetry.push(ev),
      gotClient: async () => {
        getCalls++;
        if (getCalls === 1) {
          return {
            statusCode: 503,
            headers: { 'retry-after': '0' },
            body: Buffer.from('Service Unavailable'),
          };
        }
        return { statusCode: 200, headers: {}, body: Buffer.from('recovered') };
      },
    });

    expect(getRes.status).toBe(200);
    expect(getCalls).toBe(2);
    expect(telemetry).toHaveLength(1);
    expect(telemetry[0].statusCode).toBe(200);
    expect(telemetry[0].retries).toBe(1);

    let postCalls = 0;
    const postRes = await stealthHttpFetch('https://edge.retry.example/api', {
      method: 'POST',
      body: 'payload',
      gotClient: async () => {
        postCalls++;
        return { statusCode: 503, headers: {}, body: Buffer.from('Busy') };
      },
    });
    expect(postRes.status).toBe(503);
    expect(postCalls).toBe(1);
  });

  it('enforces Range-unsafe host invariant (97bf1.com, vidaraa.*), strips proxy/hop-by-hop headers, and blocks SSRF & redirect loops', async () => {
    const seenHeaders: Array<Record<string, string> | undefined> = [];
    await stealthHttpFetch('https://s14-s1001604.97bf1.com/hls/seg1.ts', {
      headers: {
        Range: 'bytes=0-65535',
        Connection: 'keep-alive',
        'CF-Connecting-IP': '1.2.3.4',
        'X-Forwarded-For': '1.2.3.4',
        'Transfer-Encoding': 'chunked',
        Referer: 'https://vidara.to/',
      },
      gotClient: async (opts) => {
        seenHeaders.push(opts.headers);
        return { statusCode: 200, headers: {}, body: Buffer.from('ok') };
      },
    });
    expect(seenHeaders[0]?.Range).toBeUndefined();
    expect(seenHeaders[0]?.Connection).toBeUndefined();
    expect(seenHeaders[0]?.['CF-Connecting-IP']).toBeUndefined();
    expect(seenHeaders[0]?.['X-Forwarded-For']).toBeUndefined();
    expect(seenHeaders[0]?.['Transfer-Encoding']).toBeUndefined();
    expect(seenHeaders[0]?.Referer).toBe('https://vidara.to/');

    // Redirect to private IP must be blocked by SSRF guard
    await expect(
      stealthHttpFetch('https://public.cdn.example/start', {
        gotClient: async () => ({
          statusCode: 302,
          headers: { location: 'http://169.254.169.254/latest/meta-data/' },
          body: Buffer.alloc(0),
        }),
      })
    ).rejects.toThrow(/Forbidden private/i);

    // Redirect loop must be aborted immediately
    await expect(
      stealthHttpFetch('https://loop.cdn.example/a', {
        gotClient: async (opts) => ({
          statusCode: 302,
          headers: {
            location: opts.url.endsWith('/a')
              ? 'https://loop.cdn.example/b'
              : 'https://loop.cdn.example/a',
          },
          body: Buffer.alloc(0),
        }),
      })
    ).rejects.toThrow(/Redirect loop/i);

    // Cross-origin redirect strips Authorization/Cookie/Origin and enforces Range policy on Range-unsafe target
    const redirCalls: StealthGotRequestOptions[] = [];
    await stealthHttpFetch('https://origin-a.example/video.ts', {
      headers: {
        Authorization: 'Bearer secret',
        Cookie: 'sid=abc',
        Range: 'bytes=0-1000',
        Origin: 'https://origin-a.example',
      },
      gotClient: async (opts) => {
        redirCalls.push(opts);
        if (redirCalls.length === 1) {
          return {
            statusCode: 302,
            headers: { location: 'https://cdn.vidaraa.com/hls/seg.ts' },
            body: Buffer.alloc(0),
          };
        }
        return { statusCode: 200, headers: {}, body: Buffer.from('ok') };
      },
    });
    expect(redirCalls).toHaveLength(2);
    expect(redirCalls[1].headers?.Authorization).toBeUndefined();
    expect(redirCalls[1].headers?.Cookie).toBeUndefined();
    expect(redirCalls[1].headers?.Origin).toBeUndefined();
    expect(redirCalls[1].headers?.Range).toBeUndefined();
  });

  it('coalesces concurrent cold-host DNS lookups in tlsFetch cachedDnsLookup', async () => {
    const lookupSpy = vi.spyOn(dns, 'lookup').mockImplementation(((
      _host: string,
      _opts: unknown,
      cb: (err: NodeJS.ErrnoException | null, addresses: dns.LookupAddress[]) => void
    ) => {
      setTimeout(() => {
        cb(null, [{ address: '93.184.216.34', family: 4 }]);
      }, 20);
    }) as never);

    try {
      const results = await Promise.all([
        new Promise<string>((resolve, reject) =>
          cachedDnsLookup('coalesce-test.example', { family: 4 }, (err, addr) =>
            err ? reject(err) : resolve(String(addr))
          )
        ),
        new Promise<string>((resolve, reject) =>
          cachedDnsLookup('coalesce-test.example', { family: 4 }, (err, addr) =>
            err ? reject(err) : resolve(String(addr))
          )
        ),
        new Promise<dns.LookupAddress[]>((resolve, reject) =>
          cachedDnsLookup('coalesce-test.example', { family: 4, all: true }, (err, addr) =>
            err ? reject(err) : resolve(addr as dns.LookupAddress[])
          )
        ),
      ]);

      expect(lookupSpy).toHaveBeenCalledTimes(1);
      expect(results[0]).toBe('93.184.216.34');
      expect(results[1]).toBe('93.184.216.34');
      expect(results[2]).toEqual([{ address: '93.184.216.34', family: 4 }]);
    } finally {
      lookupSpy.mockRestore();
    }
  });

  it('parses Retry-After seconds/dates with streaming cap and classifies H2 & transient errors accurately', () => {
    expect(parseRetryAfterMs('1', 2_000)).toBe(1_000);
    expect(parseRetryAfterMs('30', 2_000)).toBe(2_000);
    expect(parseRetryAfterMs('0', 2_000)).toBe(50);
    expect(parseRetryAfterMs('invalid-date', 2_000)).toBeNull();

    const futureDate = new Date(Date.now() + 10_000).toUTCString();
    expect(parseRetryAfterMs(futureDate, 1_500)).toBe(1_500);

    expect(isHttp2ProtocolError(Object.assign(new Error('stream reset'), { code: 'ERR_HTTP2_STREAM_ERROR' }))).toBe(true);
    expect(isHttp2ProtocolError(new Error('Received GOAWAY frame'))).toBe(true);
    expect(isHttp2ProtocolError(new Error('HTTP 404 Not Found'))).toBe(false);

    expect(isRetryableTransportError(Object.assign(new Error('reset'), { code: 'ECONNRESET' }))).toBe(true);
    expect(isRetryableTransportError(new DOMException('aborted', 'AbortError'))).toBe(false);
    expect(isRetryableTransportError(Object.assign(new Error('SSRF'), { code: 'ERR_SSRF_PRIVATE_IP', statusCode: 403 }))).toBe(false);
  });

  it('prevents zstd corruption on Chrome escalation, preserves unsupported content-encoding, and respects explicit useHeaderGenerator: false', async () => {
    const calls: StealthGotRequestOptions[] = [];
    const res = await stealthHttpFetch('https://zstd-guard.cdn.example/master.m3u8', {
      headers: { 'Accept-Encoding': 'gzip, deflate, br, zstd' },
      gotClient: async (opts) => {
        calls.push(opts);
        if (!opts.useHeaderGenerator) {
          return { statusCode: 403, headers: {}, body: Buffer.from('Forbidden') };
        }
        return {
          statusCode: 200,
          headers: { 'content-type': 'application/vnd.apple.mpegurl' },
          body: Buffer.from('#EXTM3U\n'),
        };
      },
    });
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(2);
    expect(calls[1].headers?.['Accept-Encoding']).toBe('gzip, deflate, br');
    expect(calls[1].headers?.['Accept-Encoding']).not.toMatch(/zstd/i);

    // If upstream still replies with an unsupported encoding (e.g. zstd), preserve content-encoding & content-length
    const zstdRes = await stealthHttpFetch('https://raw-zstd.cdn.example/data.bin', {
      gotStreamClient: () => {
        const { stream } = createMockStreamWithMeta(
          {
            statusCode: 200,
            headers: {
              'content-type': 'application/octet-stream',
              'content-encoding': 'zstd',
              'content-length': '12',
            },
            rawHeaders: ['Content-Encoding', 'zstd', 'Content-Length', '12'],
          },
          (s) => s.end(Buffer.alloc(12, 0x28))
        );
        return stream as unknown as StealthGotStreamLike;
      },
    });
    expect(zstdRes.headers.get('content-encoding')).toBe('zstd');
    expect(zstdRes.headers.get('content-length')).toBe('12');
    await zstdRes.arrayBuffer();

    // Explicit useHeaderGenerator: false must NOT escalate to Chrome headers on 403
    const optOutCalls: StealthGotRequestOptions[] = [];
    const optOutRes = await stealthHttpFetch('https://optout.cdn.example/seg.ts', {
      useHeaderGenerator: false,
      gotClient: async (opts) => {
        optOutCalls.push(opts);
        return { statusCode: 403, headers: {}, body: Buffer.from('Denied') };
      },
    });
    expect(optOutRes.status).toBe(403);
    expect(optOutCalls).toHaveLength(1);
    expect(optOutCalls[0].useHeaderGenerator).toBe(false);
  });

  it('surfaces post-response microtask stream errors immediately instead of hanging until bodyIdleTimeoutMs', async () => {
    const started = Date.now();
    const res = await stealthHttpFetch('https://race.cdn.example/seg.ts', {
      bodyIdleTimeoutMs: 5_000,
      gotStreamClient: () => {
        const stream = new PassThrough();
        const rawRes: StealthGotStreamResponseMeta = {
          statusCode: 200,
          headers: { 'content-type': 'video/mp2t' },
          url: 'https://race-effective.cdn.example/seg.ts', // forces async validateHopUrl hop before Web stream wiring
          complete: false,
        };
        queueMicrotask(() => {
          stream.emit('response', rawRes);
          // Emit stream error immediately in the same turn BEFORE createStealthWebStream attaches!
          stream.destroy(new Error('immediate post-response ECONNRESET'));
        });
        return stream as unknown as StealthGotStreamLike;
      },
    });

    const reader = res.body!.getReader();
    await expect(reader.read()).rejects.toThrow(/immediate post-response ECONNRESET/i);
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it('isolates throwing waiter callbacks during coalesced DNS lookup so sibling callers still resolve', async () => {
    const lookupSpy = vi.spyOn(dns, 'lookup').mockImplementation(((
      _host: string,
      _opts: unknown,
      cb: (err: NodeJS.ErrnoException | null, addresses: dns.LookupAddress[]) => void
    ) => {
      setTimeout(() => {
        cb(null, [{ address: '93.184.216.34', family: 4 }]);
      }, 15);
    }) as never);

    try {
      const siblingPromise = new Promise<string>((resolve, reject) => {
        cachedDnsLookup('throwing-waiter.example', { family: 4 }, () => {
          throw new Error('first caller bug');
        });
        cachedDnsLookup('throwing-waiter.example', { family: 4 }, (err, addr) =>
          err ? reject(err) : resolve(String(addr))
        );
      });

      await expect(siblingPromise).resolves.toBe('93.184.216.34');
      expect(lookupSpy).toHaveBeenCalledTimes(1);
    } finally {
      lookupSpy.mockRestore();
    }
  });
});
