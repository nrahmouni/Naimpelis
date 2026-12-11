import express from 'express';
import { Readable } from 'stream';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import {
  CHROME_UA,
  curlGetBufferWithStatus,
  curlGetText,
  curlPostJsonText,
  rewriteVidsrcBuzzM3u8,
  sanitizeEmbedHtml,
  sanitizeEmbedScript,
} from '../../extractors/httpHelpers.ts';
import { applyProxyCorsHeaders, getOrCreateRequestId } from './proxyUtils.ts';
import { runtimeMetrics } from '../../services/runtimeMetricsCollector.ts';

const SAFE_IMAGE_CONTENT_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
  'image/x-icon',
  'image/vnd.microsoft.icon',
]);

const MAX_EMBED_HTML_BYTES = 2 * 1024 * 1024;
const MAX_EMBED_SCRIPT_BYTES = 2 * 1024 * 1024;
const MAX_EMBED_FETCH_BYTES = 4 * 1024 * 1024;

async function readBoundedResponseBuffer(response: Response, maxBytes: number): Promise<Buffer | null> {
  const contentLength = Number(response.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    void response.body?.cancel?.().catch(() => {});
    return null;
  }
  if (!response.body) {
    return Buffer.alloc(0);
  }
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          return null;
        }
        chunks.push(Buffer.from(value));
      }
    }
    return Buffer.concat(chunks, total);
  } catch {
    await reader.cancel().catch(() => {});
    return null;
  }
}

export function registerEmbedProxyRoutes(app: express.Express): void {
  app.get('/api/img-proxy', async (req, res) => {
    const rawUrl = String(req.query.url || '');
    const reqId = getOrCreateRequestId(req);
    if (!rawUrl) return res.status(400).end();

    const abortCtrl = new AbortController();
    const onReqClose = () => {
      if (!res.writableEnded) abortCtrl.abort();
    };
    req.once('close', onReqClose);
    res.once('finish', () => req.off('close', onReqClose));

    try {
      const fullUrl = rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl;
      await assertSafeProxyUrl(fullUrl);
      const parsedImg = new URL(fullUrl);
      const imgHeaders: Record<string, string> = {
        'User-Agent': CHROME_UA,
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5',
      };
      if (/(?:movidy|gnula|cuevana|pelis|repelis)/i.test(parsedImg.hostname)) {
        imgHeaders.Referer = 'https://movidy.work/';
      }
      const upstream = await streamingFetch(fullUrl, {
        headers: imgHeaders,
        timeoutMs: 6000,
        signal: abortCtrl.signal,
      });
      if (!upstream.ok || !upstream.body) {
        void upstream.body?.cancel?.().catch(() => {});
        return res.status(404).end();
      }

      const rawMime = String(upstream.headers.get('content-type') || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      // Reject active/scriptable content types (SVG, HTML, JS) to prevent same-origin XSS
      if (rawMime && !SAFE_IMAGE_CONTENT_TYPES.has(rawMime) && rawMime !== 'application/octet-stream') {
        void upstream.body.cancel().catch(() => {});
        return res.status(415).end();
      }
      const safeContentType =
        rawMime && SAFE_IMAGE_CONTENT_TYPES.has(rawMime) ? rawMime : 'image/webp';

      res.setHeader('X-Naim-Request-Id', reqId);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Content-Type', safeContentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      const imgStream = Readable.fromWeb(upstream.body as never);
      imgStream.on('error', () => {
        if (!res.headersSent) res.status(404);
        if (!res.writableEnded) res.end();
      });
      const onStreamAbort = () => {
        if (!res.writableEnded && !imgStream.destroyed) imgStream.destroy();
      };
      req.once('close', onStreamAbort);
      res.once('finish', () => req.off('close', onStreamAbort));
      imgStream.pipe(res);
    } catch {
      if (!res.headersSent) res.status(404).end();
    }
  });

  app.get('/api/embed-proxy', async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    const targetUrl = String(req.query.url || '').trim();
    const explicitReferer = String(req.query.referer || '').trim();
    if (!targetUrl) return res.status(400).send('Missing url');
    try {
      await assertSafeProxyUrl(targetUrl);
    } catch {
      return res.status(403).send('Forbidden target host');
    }
    runtimeMetrics.recordMediaRequest('embed');

    try {
      const parsedTarget = new URL(targetUrl);
      const defaultReferer = /(\.|^)videm\.buzz$/i.test(parsedTarget.hostname)
        ? 'https://vidsrc.buzz/'
        : parsedTarget.origin + '/';
      const headers: Record<string, string> = {
        'User-Agent': CHROME_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        Referer: explicitReferer || defaultReferer,
      };

      const isBinaryBuffer = (buf: Buffer): boolean => {
        if (!buf || buf.length === 0) return false;
        if (buf.length >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp') return true;
        if (buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
          return true;
        }
        const probeLen = Math.min(buf.length, 512);
        return buf.subarray(0, probeLen).includes(0);
      };

      const isNonHtmlContentType = (ct: string): boolean => {
        const low = ct.toLowerCase();
        if (!low) return false;
        return (
          low.startsWith('video/') ||
          low.startsWith('audio/') ||
          low.startsWith('image/') ||
          low.includes('application/octet-stream') ||
          low.includes('application/mp4') ||
          low.includes('mpegurl') ||
          low.includes('application/pdf') ||
          low.includes('application/zip')
        );
      };

      let html = '';
      let effectiveUrl = targetUrl;
      let rejectedAsBinary = false;
      try {
        const up = await streamingFetch(targetUrl, { headers, timeoutMs: 7000 });
        if (up.ok) {
          effectiveUrl = up.url || targetUrl;
          const upCt = String(up.headers.get('content-type') || '');
          if (
            isNonHtmlContentType(upCt) ||
            /\.(mp4|m4v|mkv|webm|avi|ts|m3u8)(\?|$)/i.test(effectiveUrl)
          ) {
            rejectedAsBinary = true;
            try {
              await up.body?.cancel?.();
            } catch {
              // ignore
            }
          } else {
            const rawBuf = await readBoundedResponseBuffer(up, MAX_EMBED_HTML_BYTES);
            if (!rawBuf || isBinaryBuffer(rawBuf)) {
              rejectedAsBinary = true;
            } else {
              html = rawBuf.toString('utf8');
            }
          }
        } else {
          void up.body?.cancel?.().catch(() => {});
        }
      } catch {
        // fallback to curl
      }

      if (rejectedAsBinary) {
        return res.status(415).send('Upstream returned binary media instead of HTML embed');
      }

      if (!html) {
        const fb = await curlGetText(targetUrl, headers, 8, true).catch(() => ({
          text: '',
          effectiveUrl: targetUrl,
        }));
        html = fb.text || '';
        effectiveUrl = fb.effectiveUrl || targetUrl;
      }

      if (!html) {
        return res.status(502).send('Upstream embed unavailable');
      }

      const headSample = html.slice(0, 512);
      if (
        /ftyp(?:isom|iso2|mp4|avc1)|[\x00-\x08\x0E-\x1F]/i.test(headSample) ||
        (!html.includes('<') && html.length > 0)
      ) {
        return res.status(415).send('Upstream returned non-HTML payload');
      }

      const cleanHtml = sanitizeEmbedHtml(html, effectiveUrl);
      applyProxyCorsHeaders(res, reqId);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.status(200).send(cleanHtml);
    } catch {
      return res.status(502).send('Embed proxy failed');
    }
  });

  app.get('/api/embed-script', async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    const targetUrl = String(req.query.url || '').trim();
    const explicitReferer = String(req.query.referer || '').trim();
    if (!targetUrl) return res.status(400).send('Missing url');
    try {
      await assertSafeProxyUrl(targetUrl);
    } catch {
      return res.status(403).send('Forbidden target host');
    }
    runtimeMetrics.recordMediaRequest('embed');

    try {
      const parsedTarget = new URL(targetUrl);
      const headers: Record<string, string> = {
        'User-Agent': CHROME_UA,
        Accept: '*/*',
        Referer: explicitReferer || `${parsedTarget.origin}/`,
      };
      let jsCode = '';
      let effectiveUrl = targetUrl;
      try {
        const up = await streamingFetch(targetUrl, { headers, timeoutMs: 6500 });
        if (up.ok) {
          effectiveUrl = up.url || targetUrl;
          const scriptBuf = await readBoundedResponseBuffer(up, MAX_EMBED_SCRIPT_BYTES);
          jsCode = scriptBuf ? scriptBuf.toString('utf8') : '';
        } else {
          void up.body?.cancel?.().catch(() => {});
        }
      } catch {
        // fallback to curl
      }
      if (!jsCode) {
        const fb = await curlGetText(targetUrl, headers, 7, true).catch(() => ({
          text: '',
          effectiveUrl: targetUrl,
        }));
        jsCode = fb.text || '';
        effectiveUrl = fb.effectiveUrl || targetUrl;
      }
      if (!jsCode) {
        return res.status(502).send('// Upstream script unavailable');
      }
      const cleanJs = sanitizeEmbedScript(jsCode, effectiveUrl);
      applyProxyCorsHeaders(res, reqId);
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=1800');
      return res.status(200).send(cleanJs);
    } catch {
      return res.status(502).send('// Embed script proxy failed');
    }
  });

  app.all(
    '/api/embed-fetch',
    express.raw({ type: '*/*', limit: '1mb' }),
    async (req, res) => {
      const reqId = getOrCreateRequestId(req);
      if (req.method === 'OPTIONS') {
        applyProxyCorsHeaders(res, reqId);
        return res.status(204).end();
      }

      const targetUrl = String(req.query.url || '').trim();
      const explicitReferer = String(req.query.referer || '').trim();
      if (!targetUrl) return res.status(400).send('Missing url');
      try {
        await assertSafeProxyUrl(targetUrl);
      } catch {
        return res.status(403).send('Forbidden target host');
      }
      runtimeMetrics.recordMediaRequest('embed');

      try {
        const parsedTarget = new URL(targetUrl);
        const refererHeader =
          explicitReferer ||
          (/(\.|^)videm\.buzz$/i.test(parsedTarget.hostname)
            ? 'https://vidsrc.buzz/'
            : parsedTarget.origin + '/');
        let originHeader = parsedTarget.origin;
        try {
          originHeader = new URL(refererHeader).origin;
        } catch {
          // keep parsedTarget.origin
        }

        const forwardedPlayerHeaders: Record<string, string> = {};
        for (const hName of ['x-requested-with', 'x-csrf-token', 'x-csrf', 'x-token']) {
          const val = req.headers[hName];
          if (typeof val === 'string' && val.trim()) {
            forwardedPlayerHeaders[hName] = val.trim();
          }
        }

        if (req.method === 'POST') {
          const rawBody = Buffer.isBuffer(req.body)
            ? req.body.toString('utf8')
            : typeof req.body === 'string'
              ? req.body
              : req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0
                ? JSON.stringify(req.body)
                : '';
          const postHeaders: Record<string, string> = {
            'User-Agent': CHROME_UA,
            Accept: 'application/json, text/plain, */*',
            Referer: refererHeader,
            Origin: originHeader,
            ...forwardedPlayerHeaders,
          };
          if (req.headers['content-type']) {
            postHeaders['Content-Type'] = String(req.headers['content-type']);
          }
          let status = 200;
          let respText = '';
          let respCt = 'application/json; charset=utf-8';
          try {
            const up = await streamingFetch(targetUrl, {
              method: 'POST',
              headers: postHeaders,
              body: rawBody || undefined,
              timeoutMs: 6500,
            });
            status = up.status;
            respCt = up.headers.get('content-type') || respCt;
            respText = await up.text();
          } catch {
            let parsedPayload: unknown = rawBody;
            try {
              parsedPayload = rawBody ? JSON.parse(rawBody) : {};
            } catch {
              // keep raw string if not JSON
            }
            respText = await curlPostJsonText(targetUrl, parsedPayload, postHeaders, 6).catch(
              () => ''
            );
            if (!respText) {
              status = 502;
            }
          }
          applyProxyCorsHeaders(res, reqId);
          res.setHeader('Content-Type', respCt);
          res.setHeader('Cache-Control', 'no-store');
          return res.status(status >= 200 && status < 500 ? status : 502).send(respText);
        }

        const getHeaders: Record<string, string> = {
          'User-Agent': CHROME_UA,
          Accept: '*/*',
          Referer: refererHeader,
        };

        let bodyBuf: Buffer = Buffer.alloc(0);
        let upstreamStatus = 0;
        let effectiveUrl = targetUrl;
        let upstreamCt = '';

        try {
          const up = await streamingFetch(targetUrl, {
            method: req.method === 'HEAD' ? 'HEAD' : 'GET',
            headers: getHeaders,
            timeoutMs: 6500,
          });
          upstreamStatus = up.status;
          effectiveUrl = up.url || targetUrl;
          upstreamCt = up.headers.get('content-type') || '';
          if (up.ok && req.method !== 'HEAD') {
            const bounded = await readBoundedResponseBuffer(up, MAX_EMBED_FETCH_BYTES);
            if (bounded) bodyBuf = bounded;
          } else {
            void up.body?.cancel?.().catch(() => {});
          }
        } catch {
          // fallback to curl below
        }

        if (req.method === 'HEAD' && upstreamStatus >= 200 && upstreamStatus < 400) {
          applyProxyCorsHeaders(res, reqId);
          if (upstreamCt) res.setHeader('Content-Type', upstreamCt);
          return res.status(upstreamStatus).end();
        }

        if (!bodyBuf.length && req.method !== 'HEAD') {
          const fb = await curlGetBufferWithStatus(targetUrl, getHeaders, 7).catch(() => ({
            buf: Buffer.alloc(0),
            status: 502,
          }));
          if (fb.buf.length > 0 && fb.status >= 200 && fb.status < 400) {
            bodyBuf = fb.buf;
            upstreamStatus = fb.status;
          } else {
            const txtFb = await curlGetText(targetUrl, getHeaders, 7, true).catch(() => ({
              text: '',
              effectiveUrl: targetUrl,
            }));
            if (txtFb.text) {
              bodyBuf = Buffer.from(txtFb.text, 'utf8');
              effectiveUrl = txtFb.effectiveUrl || targetUrl;
              upstreamStatus = 200;
            }
          }
        }

        if (!bodyBuf.length) {
          applyProxyCorsHeaders(res, reqId);
          return res.status(upstreamStatus >= 400 ? upstreamStatus : 502).send('Upstream error');
        }

        const headSnippet = bodyBuf.subarray(0, 512).toString('utf8');
        if (headSnippet.includes('#EXTM3U')) {
          const manifestText = bodyBuf.toString('utf8');
          const { rewritten } = rewriteVidsrcBuzzM3u8(
            manifestText,
            effectiveUrl,
            originHeader + '/'
          );
          applyProxyCorsHeaders(res, reqId);
          res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          return res.status(200).send(rewritten);
        }

        applyProxyCorsHeaders(res, reqId);
        const trimmedHead = headSnippet.trimStart();
        const inferredCt =
          upstreamCt ||
          (trimmedHead.startsWith('{') || trimmedHead.startsWith('[')
            ? 'application/json; charset=utf-8'
            : trimmedHead.startsWith('WEBVTT')
              ? 'text/vtt; charset=utf-8'
              : 'text/plain; charset=utf-8');
        res.setHeader('Content-Type', inferredCt);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).send(bodyBuf);
      } catch {
        return res.status(502).send('Embed fetch relay failed');
      }
    }
  );
}
