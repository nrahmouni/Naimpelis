import fs from 'fs';
import path from 'path';
import type http from 'http';
import express from 'express';
import { logger } from '../utils/logger.ts';
import { isExternalReservedPath } from '../../src/shared/dedicatedRoutes.ts';
import {
  injectDynamicOgMeta,
  injectMusicPwaMeta,
  isMusicAppPath,
  resolveOpenGraphMetaForRequest,
  shouldInjectDeepLinkOg,
} from './deepLinkResolver.ts';

export function sendExternalReservedNotFoundIfMatched(
  req: express.Request,
  res: express.Response
): boolean {
  if (!isExternalReservedPath(req.path)) return false;
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  const lower = String(req.path || '/').toLowerCase();
  if (lower === '/api' || lower.startsWith('/api/')) {
    res.status(404).json({ success: false, error: 'Endpoint API no encontrado' });
    return true;
  }
  res.status(404).type('text/plain').send('Not Found');
  return true;
}

export interface SpaFrontendMountDeps {
  rootDir: string;
  isProd: boolean;
  httpServer: http.Server;
  getPublicOrigin: (req: express.Request) => string;
  sendSmartTvReceiverHtml: (res: express.Response) => void;
}

export function mountSpaFrontend(app: express.Express, deps: SpaFrontendMountDeps): void {
  const { rootDir, isProd, httpServer, getPublicOrigin, sendSmartTvReceiverHtml } = deps;
  const distDir = path.resolve(rootDir, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const serveBuiltDist =
    isProd ||
    (process.env.DISABLE_HMR === 'true' &&
      process.env.FORCE_VITE_DEV !== '1' &&
      fs.existsSync(distIndex));

  if (!serveBuiltDist) {
    let viteMiddleware: express.RequestHandler | null = null;
    let viteInstance: {
      transformIndexHtml: (url: string, html: string) => Promise<string>;
    } | null = null;
    let viteInitError: unknown = null;

    const viteReady = (async () => {
      const { createServer: createViteServer } = await import('vite');
      const hmrEnabled = process.env.DISABLE_HMR !== 'true';
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          allowedHosts: true,
          ws: hmrEnabled ? { server: httpServer } : false,
          hmr: hmrEnabled,
          watch: hmrEnabled ? {} : null,
        },
        appType: 'spa',
      });
      viteInstance = vite;
      viteMiddleware = vite.middlewares;
    })().catch((err) => {
      viteInitError = err;
      logger.error({ err }, 'vite_dev_server_init_failed');
    });

    app.use(async (req, res, next) => {
      if (sendExternalReservedNotFoundIfMatched(req, res)) {
        return;
      }
      if (!viteMiddleware && !viteInitError) {
        await viteReady;
      }
      if (viteInitError || !viteMiddleware) {
        res.status(503).json({
          ok: false,
          error: 'Dev frontend compiler unavailable',
        });
        return;
      }
      const isMusicReq = isMusicAppPath(req.path);
      if (req.method === 'GET' && viteInstance && (isMusicReq || shouldInjectDeepLinkOg(req.path))) {
        try {
          const indexHtmlPath = path.resolve(rootDir, 'index.html');
          const [rawHtml, ogMeta] = await Promise.all([
            fs.promises.readFile(indexHtmlPath, 'utf8'),
            shouldInjectDeepLinkOg(req.path)
              ? resolveOpenGraphMetaForRequest(req.originalUrl, getPublicOrigin(req))
              : Promise.resolve(null),
          ]);
          const transformed = await viteInstance.transformIndexHtml(req.originalUrl, rawHtml);
          let finalHtml = ogMeta ? injectDynamicOgMeta(transformed, ogMeta) : transformed;
          if (isMusicReq) {
            finalHtml = injectMusicPwaMeta(finalHtml, getPublicOrigin(req));
          }
          res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
          res.end(finalHtml);
          return;
        } catch {
          // Fall back gracefully to standard Vite SPA middleware
        }
      }
      const isHtmlNav =
        req.method === 'GET' &&
        (req.path === '/' ||
          req.path === '/index.html' ||
          (!path.extname(req.path) && String(req.headers.accept || '').includes('text/html')));
      if (isHtmlNav) {
        const noStoreValue = 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0';
        const origSetHeader = res.setHeader.bind(res);
        res.setHeader = ((name: string, value: number | string | readonly string[]) => {
          if (String(name).toLowerCase() === 'cache-control') {
            return origSetHeader(name, noStoreValue);
          }
          return origSetHeader(name, value);
        }) as typeof res.setHeader;
        origSetHeader('Cache-Control', noStoreValue);
        origSetHeader('Pragma', 'no-cache');
        origSetHeader('Expires', '0');
      }
      return viteMiddleware(req, res, next);
    });
    return;
  }

  let cachedDistIndexHtml: string | null = null;
  let cachedDistIndexMtimeMs = 0;
  let cachedDistIndexEtag = '';
  let cachedAssetsMap: Map<string, string> | null = null;
  let cachedAssetsMapAt = 0;
  const ASSETS_MAP_TTL_MS = 30_000;
  const publicDir = path.resolve(rootDir, 'public');

  const getDistIndexHtml = async (): Promise<{ html: string; etag: string } | null> => {
    try {
      const st = await fs.promises.stat(distIndex);
      if (cachedDistIndexHtml === null || st.mtimeMs !== cachedDistIndexMtimeMs) {
        cachedDistIndexHtml = await fs.promises.readFile(distIndex, 'utf8');
        cachedDistIndexMtimeMs = st.mtimeMs;
        cachedDistIndexEtag = `W/"${st.size}-${Math.floor(st.mtimeMs)}"`;
      }
      return { html: cachedDistIndexHtml, etag: cachedDistIndexEtag };
    } catch {
      return null;
    }
  };

  const resolveHashedAssetCandidate = async (
    stem: string,
    ext: string
  ): Promise<string | null> => {
    const assetsDir = path.join(distDir, 'assets');
    const now = Date.now();
    if (!cachedAssetsMap || now - cachedAssetsMapAt > ASSETS_MAP_TTL_MS) {
      try {
        const files = await fs.promises.readdir(assetsDir);
        const nextMap = new Map<string, string>();
        for (const f of files) {
          const m = f.match(/^([A-Za-z0-9_]+)-[A-Za-z0-9_-]{6,12}\.(js|css)$/);
          if (m) {
            nextMap.set(`${m[1]}.${m[2]}`, path.join(assetsDir, f));
          }
        }
        cachedAssetsMap = nextMap;
        cachedAssetsMapAt = now;
      } catch {
        return null;
      }
    }
    return cachedAssetsMap.get(`${stem}.${ext}`) ?? null;
  };

  const staticCacheOptions: Parameters<typeof express.static>[1] = {
    maxAge: '30d',
    etag: true,
    lastModified: true,
    setHeaders: (res, filePath) => {
      if (
        filePath.endsWith('.html') ||
        filePath.endsWith('sw.js') ||
        filePath.endsWith('manifest.webmanifest') ||
        filePath.includes(`${path.sep}tv${path.sep}`)
      ) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
        return;
      }
      if (filePath.includes(`${path.sep}games${path.sep}`)) {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      }
      if (/\.(?:js|css|svg|json|html)$/i.test(filePath)) {
        res.setHeader('Vary', 'Accept-Encoding');
      }
      if (
        (filePath.includes(`${path.sep}assets${path.sep}`) &&
          /\.[a-zA-Z0-9_-]{6,}\.(js|css|woff2|svg|png|webp|jpg|wasm)$/i.test(filePath)) ||
        filePath.includes(`${path.sep}draco${path.sep}`)
      ) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        return;
      }
      if (filePath.includes(`${path.sep}assets${path.sep}games${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=2592000, stale-while-revalidate=86400');
      }
    },
  };

  if (!isProd && fs.existsSync(publicDir)) {
    app.use(express.static(publicDir, staticCacheOptions));
  }

  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir, staticCacheOptions));
  } else {
    logger.warn({ distDir }, 'production_dist_directory_missing');
  }

  if (isProd && fs.existsSync(publicDir)) {
    app.use(express.static(publicDir, staticCacheOptions));
  }

  app.use((req, res, next) => {
    if (sendExternalReservedNotFoundIfMatched(req, res)) {
      return;
    }
    next();
  });

  app.get('*', async (req, res) => {
    if (sendExternalReservedNotFoundIfMatched(req, res)) {
      return;
    }
    if (
      req.path === '/tv' ||
      req.path === '/tv/' ||
      req.path === '/tv-receiver' ||
      req.path === '/tv-receiver.html' ||
      req.path === '/receptor-tv' ||
      req.path === '/tvlg' ||
      req.path === '/tvlg/' ||
      req.path === '/lgtv' ||
      req.path === '/lgtv/'
    ) {
      return sendSmartTvReceiverHtml(res);
    }
    // If a live browser tab requests an older hashed chunk `/assets/Foo-OLDHASH.js` right after a rebuild,
    // transparently resolve the current `dist/assets/Foo-NEWHASH.js` from the cached asset stem map.
    if (req.path.startsWith('/assets/')) {
      const requestedBase = path.basename(req.path);
      const hashMatch = requestedBase.match(/^([A-Za-z0-9_]+)-[A-Za-z0-9_-]{6,12}\.(js|css)$/);
      if (hashMatch) {
        const [, stem, ext] = hashMatch;
        const candidatePath = await resolveHashedAssetCandidate(stem, ext);
        if (candidatePath) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
          return res.sendFile(candidatePath);
        }
      }
    }
    if (
      req.path.startsWith('/assets/') ||
      req.path.startsWith('/src/') ||
      /\.(?:js|mjs|cjs|css|ts|tsx|map|wasm|json|png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(
        req.path
      )
    ) {
      return res
        .status(404)
        .setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        .type('text/plain')
        .send('Asset not found');
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    const cachedIndex = await getDistIndexHtml();
    if (cachedIndex) {
      const isMusicReq = isMusicAppPath(req.path);
      if (isMusicReq || shouldInjectDeepLinkOg(req.path)) {
        try {
          const ogMeta = shouldInjectDeepLinkOg(req.path)
            ? await resolveOpenGraphMetaForRequest(req.originalUrl, getPublicOrigin(req))
            : null;
          let finalHtml = ogMeta ? injectDynamicOgMeta(cachedIndex.html, ogMeta) : cachedIndex.html;
          if (isMusicReq) {
            finalHtml = injectMusicPwaMeta(finalHtml, getPublicOrigin(req));
          }
          if (isMusicReq || ogMeta) {
            return res.type('html').send(finalHtml);
          }
        } catch {
          // Fall through cleanly to RAM-cached dist/index.html
        }
      }
      res.setHeader('ETag', cachedIndex.etag);
      return res.type('html').send(cachedIndex.html);
    }
    return res
      .status(503)
      .type('text/plain')
      .send('RiffanTV engine is running; frontend build (dist/index.html) not found.');
  });
}
