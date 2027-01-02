import fs from 'fs';
import path from 'path';
import type express from 'express';
import { ENV } from '../config/env.ts';
import { getTvBuildSignature } from '../utils/tvBuildSignature.ts';
import { applyPublicCacheHeaders } from '../middleware/errorHandler.ts';
import { readGeneratedAssetSafe } from '../services/dataAssetsService.ts';
import { getImprovementsSummary } from '../services/improvementsRegistry.ts';
import { getLatestActiveGyroRoom } from '../ws/handlers/racingGyroHandlers.ts';
import { sendApkPackageResponse } from './vodCatalogRoutes.ts';

export interface SystemMiscRouteDeps {
  rootDir: string;
  getPublicOrigin: (req: express.Request) => string;
}

export function registerSystemMiscRoutes(app: express.Express, deps: SystemMiscRouteDeps): void {
  const { rootDir, getPublicOrigin } = deps;

  app.get('/api/assets/generated/:filename', async (req, res) => {
    const asset = await readGeneratedAssetSafe(String(req.params.filename || ''));
    if (!asset) {
      res.status(404).json({ ok: false, error: 'Asset not found' });
      return;
    }
    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('Content-Length', String(asset.sizeBytes));
    applyPublicCacheHeaders(res, 3600, 86400);
    res.sendFile(asset.fullPath);
  });

  // Serve ES5 UMD Hls.js locally for Samsung Tizen / LG webOS Smart TVs
  app.get('/vendor/hls.min.js', (_req, res) => {
    const bundledPath = path.resolve(rootDir, 'public/vendor/hls.min.js');
    const hlsPath = fs.existsSync(bundledPath) ? bundledPath : path.resolve(rootDir, 'node_modules/hls.js/dist/hls.min.js');
    if (fs.existsSync(hlsPath)) {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      applyPublicCacheHeaders(res, 86400, 86400);
      return res.sendFile(hlsPath);
    }
    return res.redirect(302, 'https://cdn.jsdelivr.net/npm/hls.js@1.7.4/dist/hls.min.js');
  });

  // ============================================================================
  // SIGNED ANDROID APK DOWNLOAD ROUTES
  // ============================================================================
  app.get(
    ['/RIFFAN-TV-TV.apk', '/riffantv-tv.apk', '/NAIM-CINE-TV.apk', '/tv.apk', '/googletv.apk', '/api/download/apk-tv'],
    (req, res) =>
      sendApkPackageResponse(req, res, {
        rootDir,
        variant: 'tv',
        filename: 'RIFFAN-TV-TV.apk',
        candidateFilenames: ['RIFFAN-TV-TV.apk', 'NAIM-CINE-TV.apk'],
        errorMessage: 'Unable to build Google TV APK package',
        logKey: 'tv_apk_build_failed',
        getPublicOrigin,
      })
  );

  app.get(
    ['/RIFFAN-TV.apk', '/riffantv.apk', '/NAIM-CINE.apk', '/naimcine.apk', '/movil.apk', '/api/download/apk'],
    (req, res) =>
      sendApkPackageResponse(req, res, {
        rootDir,
        variant: 'mobile',
        filename: 'RIFFAN-TV.apk',
        candidateFilenames: ['RIFFAN-TV.apk', 'NAIM-CINE.apk'],
        errorMessage: 'Unable to build Mobile APK package',
        logKey: 'mobile_apk_build_failed',
        getPublicOrigin,
      })
  );

  app.get(
    ['/RIFFAN-MUSIC.apk', '/riffan-music.apk', '/riffanmusic.apk', '/music.apk', '/api/download/apk-music'],
    (req, res) =>
      sendApkPackageResponse(req, res, {
        rootDir,
        variant: 'music',
        filename: 'RIFFAN-MUSIC.apk',
        candidateFilenames: ['RIFFAN-MUSIC.apk'],
        errorMessage: 'Unable to build Riffan Music APK package',
        logKey: 'music_apk_build_failed',
        getPublicOrigin,
      })
  );

  app.get('/manifest.webmanifest', (_req, res) => {
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    const publicPath = path.resolve(rootDir, 'public', 'manifest.webmanifest');
    const distPath = path.resolve(rootDir, 'dist', 'manifest.webmanifest');
    const target = fs.existsSync(publicPath) ? publicPath : distPath;
    if (fs.existsSync(target)) {
      return res.sendFile(target);
    }
    return res.status(404).json({ error: 'App manifest not found' });
  });

  app.get('/music-manifest.webmanifest', (_req, res) => {
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    const publicPath = path.resolve(rootDir, 'public', 'music-manifest.webmanifest');
    const distPath = path.resolve(rootDir, 'dist', 'music-manifest.webmanifest');
    const target = fs.existsSync(publicPath) ? publicPath : distPath;
    if (fs.existsSync(target)) {
      return res.sendFile(target);
    }
    return res.status(404).json({ error: 'Music manifest not found' });
  });

  // ============================================================================
  // DOWNLOADABLE 100-POINT & 100-IMPROVEMENTS AUDIT REPORTS
  // ============================================================================
  app.get('/api/audit/100-points', (_req, res) => {
    const auditPath = path.resolve(rootDir, 'auditoria-riffantv-100-puntos.md');
    if (!fs.existsSync(auditPath)) {
      return res.status(404).json({ error: 'Audit report not found' });
    }
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="auditoria-riffantv-100-puntos.md"');
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(auditPath);
  });

  app.get('/api/audit/100-improvements', (_req, res) => {
    const auditPath = path.resolve(rootDir, 'auditoria-100-mejoras-f1-f11.md');
    if (!fs.existsSync(auditPath)) {
      return res.status(404).json({ error: '100 improvements report not found' });
    }
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="auditoria-100-mejoras-f1-f11.md"');
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(auditPath);
  });

  app.get('/api/audit/improvements-summary', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    return res.json({ ok: true, ...getImprovementsSummary() });
  });

  app.get('/api/gyro/active-room', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.json({ ok: true, active: getLatestActiveGyroRoom() });
  });

  // ============================================================================
  // SEO (mejora 84, oleada 9): robots.txt y sitemap.xml para crawlers.
  // Se sirve aquí (antes del catch-all SPA) con caché de 1h.
  // ============================================================================
  const SEO_SITEMAP_URLS = [
    '/',
    '/cine',
    '/series',
    '/directo',
    '/deportes',
    '/juegos',
    '/musica',
    '/youtube',
    '/trailers',
  ];
  app.get('/robots.txt', (_req, res) => {
    const origin = getPublicOrigin(_req) || 'https://riffantv.duckdns.org';
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nDisallow: /ws\n\nSitemap: ${origin}/sitemap.xml\n`
    );
  });
  app.get('/sitemap.xml', (_req, res) => {
    const origin = getPublicOrigin(_req) || 'https://riffantv.duckdns.org';
    const today = new Date().toISOString().slice(0, 10);
    const urls = SEO_SITEMAP_URLS.map(
      (p) =>
        `  <url><loc>${origin}${p}</loc><lastmod>${today}</lastmod>` +
        `<changefreq>${p === '/' ? 'hourly' : 'daily'}</changefreq>` +
        `<priority>${p === '/' ? '1.0' : '0.8'}</priority></url>`
    ).join('\n');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('application/xml').send(
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        urls +
        '\n</urlset>\n'
    );
  });

  // ============================================================================
  // PWA SERVICE WORKER: SERVE PRODUCTION DIST SW.JS OR PUSH-CAPABLE SW IN DEV
  // ============================================================================
  app.get('/sw-push.js', (_req, res) => {
    const publicPushSw = path.resolve(rootDir, 'public', 'sw-push.js');
    const distPushSw = path.resolve(rootDir, 'dist', 'sw-push.js');
    const target = fs.existsSync(publicPushSw) ? publicPushSw : distPushSw;
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    if (fs.existsSync(target)) {
      return res.sendFile(target);
    }
    return res.status(404).type('text/plain').send('// sw-push.js not found');
  });

  app.get(['/sw.js', '/service-worker.js'], (_req, res) => {
    const distSw = path.resolve(rootDir, 'dist', 'sw.js');
    if (ENV.isProd && fs.existsSync(distSw)) {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      return res.sendFile(distSw);
    }
    const buildSig = getTvBuildSignature(rootDir);
    const swVersion = String(ENV.appVersionName || '1.0.0').replace(/[^0-9A-Za-z._-]/g, '');
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.send(
      [
        `/* Riffan TV Service Worker v${swVersion} (${buildSig}) */`,
        `const SW_APP_VERSION = '${swVersion}';`,
        `const SW_BUILD_SIG = '${buildSig}';`,
        // Mejoras 83/90 (oleada 9): caché de app-shell + offline fallback.
        // El push vive en /sw-push.js (importScripts); aquí solo navegación/estáticos.
        "importScripts('/sw-push.js');",
        "const SW_SHELL_CACHE = 'rtv-shell-v' + SW_APP_VERSION;",
        "const SW_SHELL_URLS = ['/', '/offline.html', '/manifest.webmanifest', '/icon.svg'];",
        "self.addEventListener('install', () => {",
        '  self.skipWaiting();',
        '});',
        "self.addEventListener('activate', (e) => {",
        '  e.waitUntil((async () => {',
        "    if (typeof caches !== 'undefined') {",
        '      const keys = await caches.keys();',
        '      await Promise.all(',
        '        keys',
        "          .filter((k) => k !== SW_SHELL_CACHE && !k.startsWith('rtv-shell-'))",
        '          .map((k) => caches.delete(k).catch(() => false))',
        '      );',
        '      try {',
        '        const cache = await caches.open(SW_SHELL_CACHE);',
        '        await cache.addAll(SW_SHELL_URLS);',
        '      } catch (err) { /* app-shell opcional */ }',
        '    }',
        '    await self.clients.claim();',
        '  })());',
        '});',
        "self.addEventListener('fetch', (event) => {",
        '  const req = event.request;',
        "  if (req.method !== 'GET') return;",
        '  const url = new URL(req.url);',
        "  if (url.origin !== self.location.origin) return;",
        // Navegaciones: red primero, fallback cache de shell, y si no, /offline.html.
        "  if (req.mode === 'navigate') {",
        '    event.respondWith((async () => {',
        '      try {',
        '        const fresh = await fetch(req);',
        '        const cache = await caches.open(SW_SHELL_CACHE);',
        '        cache.put("/", fresh.clone()).catch(() => {});',
        '        return fresh;',
        '      } catch (err) {',
        '        const cache = await caches.open(SW_SHELL_CACHE);',
        '        const cached = (await cache.match("/")) || (await cache.match("/offline.html"));',
        '        if (cached) return cached;',
        '        return new Response("Sin conexión", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });',
        '      }',
        '    })());',
        '    return;',
        '  }',
        // Estáticos hasheados: cache-first (el hash cambia con cada deploy).
        "  if (url.pathname.startsWith('/assets/')) {",
        '    event.respondWith((async () => {',
        '      const cache = await caches.open(SW_SHELL_CACHE);',
        '      const cached = await cache.match(req);',
        '      if (cached) return cached;',
        '      const fresh = await fetch(req);',
        '      if (fresh && fresh.ok) cache.put(req, fresh.clone()).catch(() => {});',
        '      return fresh;',
        '    })());',
        '    return;',
        '  }',
        '});',
        "self.addEventListener('message', (e) => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });",
      ].join('\n')
    );
  });
}
