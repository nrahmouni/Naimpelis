import { execFile } from 'child_process';
import http2 from 'http2';
import { promisify } from 'util';
import zlib from 'zlib';
import { sanitizeRedirectHeaders, streamingFetch } from '../../utils/tlsFetch.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { getSpainProxyUrlForTarget } from '../../services/spainVpnGatewayService.ts';

const MAX_H2_RESPONSE_BYTES = 25 * 1024 * 1024;
const CURL_SAFE_PROTO_ARGS = ['--proto', '=http,https', '--proto-redir', '=http,https', '--max-redirs', '5'];

const gunzipAsync = promisify(zlib.gunzip);
const inflateAsync = promisify(zlib.inflate);
const brotliDecompressAsync = promisify(zlib.brotliDecompress);

export const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export const TDT_DVB_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36';

export const CN_IPTV_UA = 'okhttp/4.12.0';

export interface TrackRecord {
  id: string;
  label: string;
  lang: string;
  quality?: string;
  sourceUrl: string;
  pageUrl?: string;
  referer?: string;
  resolverType:
    | 'movidy_embed'
    | 'vidhide_hls'
    | 'vest_hls'
    | 'embed_sniff'
    | 'bingetrix_en'
    | 'sports_channel'
    | 'tdt_hls'
    | 'elahmad_live'
    | 'mediaset_live'
    | 'direct_hls'
    | 'direct_mp4'
    | 'youtube'
    | 'web_embed'
    | 'cloud_browser';
  resolvedStreamUrl?: string;
  health?: {
    status: 'up' | 'degraded' | 'down' | 'unknown';
    latencyMs?: number;
    failCount?: number;
    checkedAt?: number;
    statusCode?: number;
  };
}

export interface SubtitleTrackOutput {
  id: string;
  label: string;
  lang: string;
  url: string;
}

export interface ExtractedStreamResult {
  success: boolean;
  mode: 'hls' | 'direct' | 'youtube' | 'embed' | 'cloud';
  streamUrl: string;
  rawStreamUrl?: string;
  referer?: string;
  youtubeId?: string;
  title?: string;
  poster?: string;
  backdrop?: string;
  tracks?: TrackRecord[];
  tmdbId?: number;
  movidyUrl?: string;
  gnulaUrl?: string;
  subtitles?: SubtitleTrackOutput[];
  requestedLang?: string;
  resolvedLang?: string;
  resolvedLabel?: string;
  languageFallbackUsed?: boolean;
  availableLanguages?: string[];
  verification?: {
    signalVerified: boolean;
    signalReason?: string;
    signalLatencyMs: number;
    langVerified: boolean;
    requestedLang: string;
    resolvedLang: string;
    detectedAudioLangs: string[];
    languageFallbackUsed: boolean;
    epgVerified: boolean;
    epgMatched: boolean;
    epgChannelId: string | null;
    epgChannelName: string | null;
    epgCurrentProgram: string | null;
    epgNextProgram: string | null;
    epgTimeWindow: string | null;
    epgMismatchReason?: string;
    epgSuggestedChannelId?: string | null;
    epgSuggestedChannelName?: string | null;
  };
  requestId?: string;
  expiresAt: number;
}

const CLEAN_AAC_PUBLIC_CDN_RE =
  /(?:^|[./])(otteravision\.com|ottera\.tv|rtvelivestream\.rtve\.es|3catdirectes\.cat|eitb\.eus|rmtv\.akamaized\.net|lovetv\.es|samsung\.wurl\.tv|samsungtvplus|pluto\.tv|amagi\.tv|plex\.tv)(?:[/:?&#]|$)/i;

export function isDvbHeadendStream(urlStr: string): boolean {
  return urlStr.includes('90.163.85.113:8093');
}

export function isCleanAacPublicCdnUrl(urlStr: string): boolean {
  const raw = String(urlStr || '').trim();
  if (!raw) return false;
  let candidate = raw;
  if (raw.includes('/api/hls-proxy') || raw.includes('/api/ts-proxy')) {
    try {
      const parsed = new URL(raw, 'http://localhost');
      candidate = parsed.searchParams.get('url') || raw;
    } catch {
      // keep raw
    }
  }
  return !isDvbHeadendStream(candidate) && CLEAN_AAC_PUBLIC_CDN_RE.test(candidate);
}

export function isChineseIptvStream(urlStr: string): boolean {
  const lower = String(urlStr || '').toLowerCase();
  return (
    lower.includes('74.91.26.218') ||
    lower.includes('69.30.245.50') ||
    lower.includes('120.76.248.139') ||
    lower.includes('153.0.171.163') ||
    lower.includes('223.112.114.228') ||
    lower.includes('192.187.98.98') ||
    lower.includes('198.204.') ||
    lower.includes('204.12.') ||
    lower.includes('gmxw.7766.org') ||
    lower.includes('jdshipin.com') ||
    lower.includes('epg.pw/stream/') ||
    lower.includes('miguvideo.com') ||
    lower.includes('/gslb/dsdq') ||
    lower.includes('/gslb/zbdq') ||
    lower.includes('/live/bfgd/')
  );
}

export function getPreferredUpstreamUa(urlStr: string): string {
  if (isDvbHeadendStream(urlStr)) return TDT_DVB_UA;
  if (isChineseIptvStream(urlStr)) return CN_IPTV_UA;
  return CHROME_UA;
}

const easyBroadcastTokenCache = new LruTtlCache<string, string>(60, 25_000);

export async function maybeSignEasyBroadcastUrl(rawUrl: string): Promise<string> {
  const clean = String(rawUrl || '').trim();
  if (!/^https:\/\/cdn\.live\.easybroadcast\.io\/abr_corp\/73_/i.test(clean)) {
    return clean;
  }
  if (/[?&]token=/i.test(clean)) return clean;

  const baseUrl = clean.split('?')[0];
  const cachedQs = easyBroadcastTokenCache.get(baseUrl);
  if (cachedQs) {
    return `${baseUrl}?${cachedQs}`;
  }

  try {
    const tokenRes = await streamingFetch(
      `https://token.easybroadcast.io/all?url=${encodeURIComponent(baseUrl)}`,
      {
        headers: {
          'User-Agent': CHROME_UA,
          Origin: 'https://snrt.player.easybroadcast.io',
          Referer: 'https://snrt.player.easybroadcast.io/',
        },
        timeoutMs: 4500,
      }
    );
    if (tokenRes.ok) {
      const qs = (await tokenRes.text()).trim().replace(/^\?/, '');
      if (qs && qs.includes('token=')) {
        easyBroadcastTokenCache.set(baseUrl, qs);
        return `${baseUrl}?${qs}`;
      }
    }
  } catch {
    // fallback to unsigned URL if token service fails momentarily
  }
  return clean;
}

export function resolveKnownUpstreamReferer(urlStr: string, explicitReferer?: string): string {
  const cleanExplicit = String(explicitReferer || '').trim();
  if (/^https?:\/\//i.test(cleanExplicit)) return cleanExplicit;
  try {
    const u = new URL(urlStr);
    if (/(\.|^)stmify\.com$/i.test(u.hostname)) return 'https://stmify.com/';
    if (/(\.|^)footunder\.online$/i.test(u.hostname)) return 'https://footunder.online/';
    if (/(\.|^)easybroadcast\.io$/i.test(u.hostname)) return 'https://snrt.player.easybroadcast.io/';
    if (/(\.|^)akamaized\.net$/i.test(u.hostname) && /\/2m_monde\//i.test(u.pathname)) {
      return 'http://www.radio2m.ma/';
    }
    if (/(\.|^)usnlive\.com$/i.test(u.hostname)) return 'https://usnewson.com/';
    if (/(\.|^)(rousav\.tech|vidbolt\.(?:st|xyz)|johndoesdmc\.workers\.dev)$/i.test(u.hostname)) {
      return 'https://vidbolt.st/';
    }
    if (/(\.|^)(dailymotion\.com|dmcdn\.net|dai\.ly)$/i.test(u.hostname)) {
      return 'https://www.dailymotion.com/';
    }
    if (/(\.|^)(elahmad\.(?:ru|store)|glwiz\.com|mangomolo\.com)$/i.test(u.hostname)) {
      return 'https://www.elahmad.ru/';
    }
    if (/(\.|^)ibra\.lat$/i.test(u.hostname)) return 'https://nupload.me/';
    if (/(\.|^)vimeos\.net$/i.test(u.hostname)) return 'https://vimeos.net/';
    if (
      /^fhlsport\d+\./i.test(u.hostname) ||
      /(\.|^)(cdq805neth|c6v3rich82xy8wdiscussion|4kjwn7originaltyd4e7consist)\.xyz$/i.test(u.hostname) ||
      (u.searchParams.has('_ctump') && u.searchParams.has('_ctuph'))
    ) {
      return 'https://zac21.superabbit77hd.xyz/';
    }
  } catch {
    // ignore
  }
  return '';
}

export function buildHlsProxyUrl(
  rawM3u8Url: string,
  referer: string,
  transcodeAudio = false,
  originPrefix = ''
): string {
  const needsAac =
    isDvbHeadendStream(rawM3u8Url) ||
    (transcodeAudio && !isCleanAacPublicCdnUrl(rawM3u8Url));
  return `${originPrefix}/api/hls-proxy/stream.m3u8?url=${encodeURIComponent(rawM3u8Url)}&referer=${encodeURIComponent(referer)}${needsAac ? '&aac=1' : ''}${originPrefix ? '&abs=1' : ''}`;
}

export function buildTsProxyUrl(
  rawMediaUrl: string,
  referer: string,
  transcodeAudio = false,
  originPrefix = ''
): string {
  const isRbtvDisguisedTs =
    /\/cfall\/s\d+\//i.test(rawMediaUrl) ||
    /(?:^|\.|\/\/)(?:[a-z0-9-]+\.)?(?:cdq805neth|c6v3rich82xy8wdiscussion|4kjwn7originaltyd4e7consist)\.xyz/i.test(
      rawMediaUrl
    );
  const isMp4Segment =
    !isRbtvDisguisedTs &&
    (/\.(m4s|mp4|cmfv|cmfa)(\?|$)/i.test(rawMediaUrl) ||
      /\/segs\/[^/]+\/init\./i.test(rawMediaUrl));
  const ext = isMp4Segment ? 'segment.m4s' : 'segment.ts';
  const needsAac =
    !isMp4Segment &&
    (isDvbHeadendStream(rawMediaUrl) ||
      (transcodeAudio && !isCleanAacPublicCdnUrl(rawMediaUrl)));
  return `${originPrefix}/api/ts-proxy/${ext}?url=${encodeURIComponent(rawMediaUrl)}&referer=${encodeURIComponent(referer)}${needsAac ? '&aac=1' : ''}`;
}

const tlsFallbackHostsCache = new LruTtlCache<string, true>(500, 15 * 60 * 1000);
const tlsFallbackFailureCounts = new LruTtlCache<string, number>(500, 60 * 1000);
const TLS_FALLBACK_FAILURE_THRESHOLD = 2;

const NEVER_CURL_BYPASS_HOST_RE = /(?:^|\.)fastream\.[a-z]+$/i;

// Bound concurrent child_process.execFile('curl') spawns: forking a ~680MB Node process
// copies page tables synchronously in the Linux kernel (~80-150ms each), so unbounded
// concurrent curl forks freeze the event loop and trigger Docker HEALTHCHECK kills.
const MAX_CONCURRENT_CURL_SPAWNS = 3;
let activeCurlSpawns = 0;
const curlSpawnQueue: Array<() => void> = [];

async function withCurlSpawnSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeCurlSpawns >= MAX_CONCURRENT_CURL_SPAWNS) {
    await new Promise<void>((resolve) => curlSpawnQueue.push(resolve));
  }
  activeCurlSpawns += 1;
  try {
    return await fn();
  } finally {
    activeCurlSpawns = Math.max(0, activeCurlSpawns - 1);
    const next = curlSpawnQueue.shift();
    if (next) next();
  }
}

export function shouldBypassNodeFetch(urlStr: string): boolean {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    if (NEVER_CURL_BYPASS_HOST_RE.test(host)) return false;
    if (tlsFallbackHostsCache.has(host)) return true;
    // Only hosts verified to reject Node TLS fingerprint bypass directly;
    // Movidy (ibra.lat), GnulaHD, SeriesMetro, Vimeos, Byse, Vidara, VidHide work natively via streamingFetch!
    if (/(?:^|\.)embed69\.org$/i.test(host)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function clearHostCurlFallbackFailure(urlStr: string): void {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    if (host) {
      tlsFallbackFailureCounts.delete(host);
    }
  } catch {
    // ignore
  }
}

export function markHostNeedsCurlFallback(
  urlStr: string,
  options?: { immediate?: boolean }
): void {
  try {
    const u = new URL(urlStr);
    if (u.protocol !== 'https:') return;
    const host = u.hostname.toLowerCase();
    if (!host || NEVER_CURL_BYPASS_HOST_RE.test(host)) return;
    if (options?.immediate) {
      tlsFallbackFailureCounts.delete(host);
      tlsFallbackHostsCache.set(host, true);
      return;
    }
    const nextCount = (tlsFallbackFailureCounts.get(host) || 0) + 1;
    if (nextCount >= TLS_FALLBACK_FAILURE_THRESHOLD) {
      tlsFallbackFailureCounts.delete(host);
      tlsFallbackHostsCache.set(host, true);
    } else {
      tlsFallbackFailureCounts.set(host, nextCount);
    }
  } catch {
    // ignore
  }
}

export function h2GetRaw(
  targetUrl: string,
  headers: Record<string, string> = {},
  maxTimeSec = 6,
  redirectsLeft = 4,
  signal?: AbortSignal
): Promise<{ buf: Buffer; effectiveUrl: string; status: number }> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      return reject(new DOMException('The operation was aborted.', 'AbortError'));
    }

    let u: URL;
    try {
      u = new URL(targetUrl);
    } catch (err) {
      return reject(err);
    }

    if (u.protocol !== 'https:') {
      streamingFetch(targetUrl, {
        headers,
        timeoutMs: maxTimeSec * 1000,
        signal,
      })
        .then(async (r) => ({
          buf: Buffer.from(await r.arrayBuffer()),
          effectiveUrl: r.url || targetUrl,
          status: r.status,
        }))
        .then(resolve)
        .catch(reject);
      return;
    }

    const client = http2.connect(u.origin, { rejectUnauthorized: false });
    let settled = false;
    let overallTimer: ReturnType<typeof setTimeout> | null = null;
    const clearOverallTimer = () => {
      if (overallTimer) {
        clearTimeout(overallTimer);
        overallTimer = null;
      }
      if (signal && onAbort) {
        signal.removeEventListener('abort', onAbort);
      }
    };
    const finishErr = (err: Error) => {
      if (settled) return;
      settled = true;
      clearOverallTimer();
      try {
        client.destroy();
      } catch {
        // ignore
      }
      reject(err);
    };
    const onAbort = () => {
      finishErr(new DOMException('The operation was aborted.', 'AbortError') as unknown as Error);
    };
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    overallTimer = setTimeout(() => {
      finishErr(new Error(`HTTP/2 connect/request timeout after ${maxTimeSec}s`));
    }, maxTimeSec * 1000);
    overallTimer.unref?.();

    client.on('error', finishErr);

    const reqHeaders: Record<string, string> = {
      ':method': 'GET',
      ':path': u.pathname + u.search,
      ':scheme': 'https',
      ':authority': u.host,
      'user-agent': CHROME_UA,
      'accept-encoding': 'gzip, deflate, br',
    };
    for (const [k, v] of Object.entries(headers)) {
      if (v) reqHeaders[k.toLowerCase()] = v;
    }

    const req = client.request(reqHeaders);
    let status = 0;
    let locationHeader = '';
    let contentEncoding = '';
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on('response', (resHeaders) => {
      status = Number(resHeaders[':status'] || 0);
      locationHeader = String(resHeaders['location'] || '');
      contentEncoding = String(resHeaders['content-encoding'] || '').toLowerCase();
    });

    req.on('data', (chunk: Buffer) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > MAX_H2_RESPONSE_BYTES) {
        finishErr(new Error('HTTP/2 response exceeded maximum allowed buffer size'));
        return;
      }
      chunks.push(buf);
    });

    const finalize = () => {
      if (settled) return;
      settled = true;
      clearOverallTimer();
      try {
        client.close();
      } catch {
        // ignore
      }

      if ([301, 302, 303, 307, 308].includes(status) && locationHeader && redirectsLeft > 0) {
        let nextUrl: URL;
        try {
          nextUrl = new URL(locationHeader, targetUrl);
        } catch (err) {
          reject(err);
          return;
        }
        assertSafeProxyUrl(nextUrl.href)
          .then((safeNext) => {
            const safeHeaders = sanitizeRedirectHeaders(headers, u, safeNext) || {};
            return h2GetRaw(safeNext.href, safeHeaders, maxTimeSec, redirectsLeft - 1, signal);
          })
          .then(resolve)
          .catch(reject);
        return;
      }

      void (async () => {
        let rawBuf = Buffer.concat(chunks);
        try {
          if (contentEncoding.includes('br')) {
            rawBuf = await brotliDecompressAsync(rawBuf);
          } else if (contentEncoding.includes('gzip')) {
            rawBuf = await gunzipAsync(rawBuf);
          } else if (contentEncoding.includes('deflate')) {
            rawBuf = await inflateAsync(rawBuf);
          }
        } catch {
          // keep raw buffer if already decompressed
        }

        resolve({ buf: rawBuf, effectiveUrl: targetUrl, status });
      })();
    };

    req.on('end', finalize);
    req.on('error', (err) => {
      if (chunks.length > 0) finalize();
      else finishErr(err);
    });
    req.setTimeout(maxTimeSec * 1000, () => {
      try {
        req.close();
      } catch {
        // ignore
      }
      if (chunks.length > 0) finalize();
      else finishErr(new Error('HTTP/2 request timeout'));
    });
    req.end();
  });
}

export async function curlGetText(
  targetUrl: string,
  headers: Record<string, string> = {},
  maxTimeSec = 6,
  preferCurlCli = false,
  forceIpv4 = true,
  signal?: AbortSignal
): Promise<{ text: string; effectiveUrl: string }> {
  if (signal?.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError');
  }

  const spainProxy = getSpainProxyUrlForTarget(targetUrl);
  if (!preferCurlCli && !spainProxy) {
    try {
      const h2 = await h2GetRaw(targetUrl, headers, maxTimeSec, 4, signal);
      if (h2.buf.length > 0 && h2.status < 400) {
        return { text: h2.buf.toString('utf8'), effectiveUrl: h2.effectiveUrl };
      }
    } catch (err) {
      if (signal?.aborted || (err as { name?: string })?.name === 'AbortError') {
        throw err;
      }
      // fallback to curl if available
    }
  }

  return withCurlSpawnSlot(
    () =>
      new Promise((resolve, reject) => {
        if (signal?.aborted) {
          return reject(new DOMException('The operation was aborted.', 'AbortError'));
        }
        const args = [
          ...(forceIpv4 ? ['-4'] : []),
          '-sS',
          '-L',
          '-k',
          ...CURL_SAFE_PROTO_ARGS,
          '--compressed',
          '--connect-timeout',
          String(Math.min(3, Math.max(2, maxTimeSec))),
          '--max-time',
          String(maxTimeSec),
          ...(spainProxy ? ['--proxy', spainProxy] : []),
          '-w',
          '\n__FINAL_URL__:%{url_effective}',
        ];
        for (const [k, v] of Object.entries(headers)) {
          if (v) args.push('-H', `${k}: ${String(v).replace(/[\r\n\0]+/g, ' ')}`);
        }
        args.push('--', targetUrl);
        execFile(
          'curl',
          args,
          {
            maxBuffer: 45 * 1024 * 1024,
            signal,
            timeout: Math.max(4_000, maxTimeSec * 1000 + 2_000),
            killSignal: 'SIGKILL',
          },
          (err, stdout, stderr) => {
            if (signal?.aborted || (err as { name?: string })?.name === 'AbortError') {
              return reject(new DOMException('The operation was aborted.', 'AbortError'));
            }
            if (err && !stdout) {
              return reject(new Error(stderr || err.message));
            }
            const raw = String(stdout || '');
            const markerIdx = raw.lastIndexOf('\n__FINAL_URL__:');
            if (markerIdx !== -1) {
              return resolve({
                text: raw.slice(0, markerIdx),
                effectiveUrl: raw.slice(markerIdx + 15).trim() || targetUrl,
              });
            }
            resolve({ text: raw, effectiveUrl: targetUrl });
          }
        );
      })
  );
}

export async function curlGetBufferWithStatus(
  targetUrl: string,
  headers: Record<string, string> = {},
  maxTimeSec = 7,
  forceIpv4 = true
): Promise<{ buf: Buffer; status: number }> {
  const spainProxy = getSpainProxyUrlForTarget(targetUrl);
  if (!spainProxy) {
    try {
      const h2 = await h2GetRaw(targetUrl, headers, maxTimeSec);
      if (h2.buf.length > 0 && h2.status >= 200 && h2.status < 400) {
        return { buf: h2.buf, status: h2.status };
      }
    } catch {
      // fallback to curl if available
    }
  }

  const runCurl = (hdrs: Record<string, string>): Promise<{ buf: Buffer; status: number }> =>
    withCurlSpawnSlot(
      () =>
        new Promise((resolve, reject) => {
          const marker = Buffer.from('\n__HTTP_STATUS__:');
          const args = [
            ...(forceIpv4 ? ['-4'] : []),
            '-sS',
            '-L',
            '-k',
            ...CURL_SAFE_PROTO_ARGS,
            '--connect-timeout',
            String(Math.min(3, Math.max(2, maxTimeSec))),
            '--max-time',
            String(maxTimeSec),
            ...(spainProxy ? ['--proxy', spainProxy] : []),
            '-w',
            '\n__HTTP_STATUS__:%{http_code}',
          ];
          for (const [k, v] of Object.entries(hdrs)) {
            if (v) args.push('-H', `${k}: ${String(v).replace(/[\r\n\0]+/g, ' ')}`);
          }
          args.push('--', targetUrl);
          execFile(
            'curl',
            args,
            {
              encoding: 'buffer',
              maxBuffer: 25 * 1024 * 1024,
              timeout: Math.max(4_000, maxTimeSec * 1000 + 2_000),
              killSignal: 'SIGKILL',
            },
            (err, stdout, stderr) => {
              const outBuf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout || '');
              const idx = outBuf.lastIndexOf(marker);
              if (idx !== -1) {
                const codeStr = outBuf
                  .subarray(idx + marker.length)
                  .toString('utf8')
                  .trim();
                const status = parseInt(codeStr, 10) || 0;
                const body = outBuf.subarray(0, idx);
                if (status >= 200 && status < 400 && body.length > 0) {
                  return resolve({ buf: body, status });
                }
                return resolve({ buf: Buffer.alloc(0), status: status || 502 });
              }
              if (err && outBuf.length === 0) {
                return reject(new Error(stderr ? stderr.toString() : err.message));
              }
              resolve({ buf: outBuf, status: outBuf.length > 0 ? 200 : 502 });
            }
          );
        })
    );

  const first = await runCurl(headers).catch(() => ({ buf: Buffer.alloc(0), status: 0 }));
  if (first.buf.length > 0 && first.status >= 200 && first.status < 400) {
    return first;
  }
  if (first.status === 0 && forceIpv4) {
    const dual = await curlGetBufferWithStatus(targetUrl, headers, maxTimeSec, false).catch(() => ({
      buf: Buffer.alloc(0),
      status: 0,
    }));
    if (dual.buf.length > 0 && dual.status >= 200 && dual.status < 400) {
      return dual;
    }
  }

  if (first.status === 400 || first.status === 401 || first.status === 403 || first.status === 406) {
    const noOriginHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() !== 'origin') noOriginHeaders[k] = v;
    }
    const second = await runCurl(noOriginHeaders).catch(() => ({
      buf: Buffer.alloc(0),
      status: 502,
    }));
    if (second.buf.length > 0 && second.status >= 200 && second.status < 400) {
      return second;
    }
    const minimalHeaders: Record<string, string> = headers.Range ? { Range: headers.Range } : {};
    const third = await runCurl(minimalHeaders).catch(() => ({
      buf: Buffer.alloc(0),
      status: 502,
    }));
    if (third.buf.length > 0 && third.status >= 200 && third.status < 400) {
      return third;
    }
  } else if (first.status >= 500 || first.status === 429 || first.status === 0) {
    await new Promise((r) => setTimeout(r, 200));
    const retry = await runCurl(headers).catch(() => ({ buf: Buffer.alloc(0), status: 502 }));
    if (retry.buf.length > 0 && retry.status >= 200 && retry.status < 400) {
      return retry;
    }
  }

  return first;
}

export async function curlGetBuffer(
  targetUrl: string,
  headers: Record<string, string> = {},
  maxTimeSec = 7
): Promise<Buffer> {
  const res = await curlGetBufferWithStatus(targetUrl, headers, maxTimeSec);
  return res.buf;
}

export async function curlPostJsonText(
  url: string,
  payload: unknown,
  headers: Record<string, string>,
  maxTimeSec = 5
): Promise<string> {
  const spainProxy = getSpainProxyUrlForTarget(url);
  return withCurlSpawnSlot(
    () =>
      new Promise((resolve) => {
        const args = [
          '-4',
          '-sS',
          '-L',
          '-k',
          ...CURL_SAFE_PROTO_ARGS,
          '--compressed',
          '--connect-timeout',
          String(Math.min(3, Math.max(2, maxTimeSec))),
          '--max-time',
          String(maxTimeSec),
          ...(spainProxy ? ['--proxy', spainProxy] : []),
          '-X',
          'POST',
          '-H',
          'Content-Type: application/json',
        ];
        for (const [k, v] of Object.entries(headers)) {
          if (v && k.toLowerCase() !== 'content-type') {
            args.push('-H', `${k}: ${String(v).replace(/[\r\n\0]+/g, ' ')}`);
          }
        }
        args.push('-d', JSON.stringify(payload), '--', url);
        execFile(
          'curl',
          args,
          {
            maxBuffer: 4 * 1024 * 1024,
            timeout: Math.max(4_000, maxTimeSec * 1000 + 2_000),
            killSignal: 'SIGKILL',
          },
          (err, stdout) => {
            if (err && !stdout) return resolve('');
            resolve(String(stdout || ''));
          }
        );
      })
  );
}

export async function fetchTextWithStatusAndCurlFallback(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 3500
): Promise<{ text: string; status: number }> {
  if (!shouldBypassNodeFetch(url)) {
    try {
      const res = await streamingFetch(url, {
        headers,
        timeoutMs,
      });
      if (res.ok) {
        const txt = await res.text();
        return { text: txt || '', status: res.status || 200 };
      }
      void res.body?.cancel().catch(() => {});
      // Only escalate to HTTP/2 / curl on genuine 403/406 TLS-fingerprint blocks.
      // Never fork curl for 404/410/5xx/429 responses on dead or overloaded mirrors!
      if (res.status !== 403 && res.status !== 406) {
        return { text: '', status: res.status || 0 };
      }
      markHostNeedsCurlFallback(url);
    } catch (err) {
      const msg =
        err instanceof Error
          ? `${err.name} ${err.message} ${String((err as { code?: unknown }).code || '')}`
          : String(err || '');
      // Dead mirror / timeout / DNS failure / refused socket will also fail in curl — don't waste a fork!
      if (/TimeoutError|AbortError|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|EHOSTUNREACH|ERR_SSRF/i.test(msg)) {
        return { text: '', status: 0 };
      }
    }
  }
  const fb = await curlGetText(
    url,
    headers,
    Math.max(2, Math.ceil(timeoutMs / 1000)),
    false,
    false
  ).catch(() => ({ text: '' }));
  const txt = fb.text || '';
  return { text: txt, status: txt ? 200 : 0 };
}

export async function fetchTextWithCurlFallback(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 3500
): Promise<string> {
  const res = await fetchTextWithStatusAndCurlFallback(url, headers, timeoutMs);
  return res.text;
}

export async function probeHlsSegmentHealth(rawM3u8Url: string, origin: string): Promise<boolean> {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const reqHeaders: Record<string, string> = {
    'User-Agent': CHROME_UA,
    Referer: `${cleanOrigin}/`,
    Accept: '*/*',
  };

  try {
    const masterText = await fetchTextWithCurlFallback(rawM3u8Url, reqHeaders, 1800);
    if (!masterText.includes('#EXTM3U')) return false;

    let mediaPlaylistUrl = rawM3u8Url;
    let mediaText = masterText;

    if (masterText.includes('#EXT-X-STREAM-INF')) {
      const lines = masterText.split(/\r?\n/);
      let bestVariant = '';
      let bestBw = -1;
      let pendingBw = 0;
      let expectingUrl = false;
      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        if (line.startsWith('#EXT-X-STREAM-INF')) {
          const bwM = line.match(/BANDWIDTH=(\d+)/i);
          pendingBw = bwM ? parseInt(bwM[1], 10) || 0 : 0;
          expectingUrl = true;
          continue;
        }
        if (line.startsWith('#')) continue;
        if (expectingUrl) {
          expectingUrl = false;
          try {
            const absVar = new URL(line, rawM3u8Url).href;
            if (!bestVariant || pendingBw >= bestBw) {
              bestBw = pendingBw;
              bestVariant = absVar;
            }
          } catch {
            // ignore invalid variant URL
          }
        }
      }
      if (!bestVariant) return false;
      mediaPlaylistUrl = bestVariant;
      mediaText = await fetchTextWithCurlFallback(mediaPlaylistUrl, reqHeaders, 1800);
      if (!mediaText.includes('#EXTM3U')) return false;
    }

    const firstSegRel = mediaText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#'));
    if (!firstSegRel) return true;

    const firstSegUrl = new URL(firstSegRel, mediaPlaylistUrl).href;
    const segHeaders: Record<string, string> = {
      'User-Agent': CHROME_UA,
      Referer: `${cleanOrigin}/`,
      Range: 'bytes=0-65535',
    };

    const isLikelyHtml = (buf: Buffer): boolean => {
      const head = buf.subarray(0, 64).toString('utf8').trimStart().toLowerCase();
      return head.startsWith('<!doctype') || head.startsWith('<html');
    };

    if (!shouldBypassNodeFetch(firstSegUrl)) {
      try {
        const segResp = await streamingFetch(firstSegUrl, {
          headers: segHeaders,
          timeoutMs: 1800,
        });
        if (segResp.ok) {
          const chunks: Uint8Array[] = [];
          let totalBytes = 0;
          if (segResp.body) {
            const reader = segResp.body.getReader();
            try {
              while (totalBytes < 4096) {
                const { done, value } = await reader.read();
                if (done || !value) break;
                chunks.push(value);
                totalBytes += value.byteLength;
              }
            } finally {
              await reader.cancel().catch(() => {});
            }
          }
          const buf = Buffer.concat(chunks);
          if (buf.length >= 512 && !isLikelyHtml(buf)) {
            return true;
          }
          // Reject short stub responses (e.g. 70-byte placeholder segments) immediately
          // instead of wasting another 3s retrying with curl.
          return false;
        }
        void segResp.body?.cancel().catch(() => {});
        if (segResp.status === 404 || segResp.status === 410) {
          return false;
        }
      } catch {
        markHostNeedsCurlFallback(firstSegUrl);
      }
    }

    const curlSeg = await curlGetBufferWithStatus(firstSegUrl, segHeaders, 2).catch(() => ({
      buf: Buffer.alloc(0),
      status: 0,
    }));
    return (
      curlSeg.status >= 200 &&
      curlSeg.status < 400 &&
      curlSeg.buf.length >= 512 &&
      !isLikelyHtml(curlSeg.buf)
    );
  } catch {
    return false;
  }
}
