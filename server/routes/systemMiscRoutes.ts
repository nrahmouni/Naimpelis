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
        "importScripts('/sw-push.js');",
        "self.addEventListener('install', () => { self.skipWaiting(); });",
        "self.addEventListener('activate', (e) => {",
        '  e.waitUntil((async () => {',
        "    if (typeof caches !== 'undefined') {",
        '      const keys = await caches.keys();',
        '      await Promise.all(keys.map((k) => caches.delete(k).catch(() => false)));',
        '    }',
        '    await self.clients.claim();',
        '  })());',
        '});',
        "self.addEventListener('message', (e) => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });",
      ].join('\n')
    );
  });
}
