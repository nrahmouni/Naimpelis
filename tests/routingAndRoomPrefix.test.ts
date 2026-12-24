import { describe, expect, it } from 'vitest';
import express from 'express';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  buildCanonicalRoute,
  buildCanonicalShareUrl,
  isDedicatedAppPath,
  isExternalReservedPath,
  parseAppRoute,
  VALID_APP_ROUTE_PATTERNS,
} from '../src/shared/dedicatedRoutes.ts';
import {
  buildGameInviteUrl,
  buildShortInviteUrl,
  extractRoomCodeFromInput,
} from '../src/utils/shortLink.ts';
import { buildWhatsAppShareUrl } from '../src/utils/inviteShare.ts';
import {
  mountSpaFrontend,
  sendExternalReservedNotFoundIfMatched,
} from '../server/routes/spaFrontendMount.ts';
import {
  resolveDeepLinkTarget,
  shouldInjectDeepLinkOg,
} from '../server/routes/deepLinkResolver.ts';

describe('SPA & Watch Together Prefixed Routing', () => {
  it('accepts explicit prefixed room routes /room/:code and /watch/:code', () => {
    expect(parseAppRoute('/room/k8x4')).toMatchObject({
      kind: 'room',
      roomId: 'k8x4',
      isTvMode: false,
    });
    expect(parseAppRoute('/watch/ab12', '?tv=1')).toMatchObject({
      kind: 'room',
      roomId: 'ab12',
      isTvMode: true,
    });
    expect(parseAppRoute('/en/room/team-room', '?game=chess')).toMatchObject({
      kind: 'room',
      roomId: 'team-room',
      gameType: 'chess',
    });
    expect(parseAppRoute('/room', '?room=k8x4')).toMatchObject({
      kind: 'room',
      roomId: 'k8x4',
    });
  });

  it('never interprets unknown top-level slugs or legacy unprefixed/short prefixes as rooms', () => {
    const nonRoomPaths = [
      '/postiz',
      '/postiz/dashboard',
      '/hsksls',
      '/auth',
      '/auth/callback',
      '/_next/static/chunk.js',
      '/api/missing',
      '/s/k8x4',
      '/r/k8x4',
      '/sala/k8x4',
      '/room',
      '/watch',
      '/room/a/b',
      '/no-existe/mas',
    ];

    for (const p of nonRoomPaths) {
      const parsed = parseAppRoute(p);
      expect(parsed.kind).toBe('notFound');
      expect(isDedicatedAppPath(p)).toBe(false);
    }

    // Query ?room= attached to an unknown/reserved route must NOT turn it into a room
    expect(parseAppRoute('/hsksls', '?room=k8x4').kind).toBe('notFound');
    expect(parseAppRoute('/postiz', '?room=k8x4').kind).toBe('notFound');
  });

  it('detects external reserved prefixes while keeping /auth-bridge intact', () => {
    expect(isExternalReservedPath('/postiz')).toBe(true);
    expect(isExternalReservedPath('/postiz/settings')).toBe(true);
    expect(isExternalReservedPath('/en/postiz')).toBe(true);
    expect(isExternalReservedPath('/api')).toBe(true);
    expect(isExternalReservedPath('/api/v1/rooms')).toBe(true);
    expect(isExternalReservedPath('/auth')).toBe(true);
    expect(isExternalReservedPath('/auth/google')).toBe(true);
    expect(isExternalReservedPath('/_next')).toBe(true);
    expect(isExternalReservedPath('/_next/static/main.js')).toBe(true);

    expect(isExternalReservedPath('/auth-bridge')).toBe(false);
    expect(parseAppRoute('/auth-bridge')).toMatchObject({
      kind: 'system',
      systemType: 'auth-bridge',
    });

    expect(parseAppRoute('/postiz')).toMatchObject({
      kind: 'notFound',
      reason: 'external_reserved',
    });
    expect(parseAppRoute('/hsksls')).toMatchObject({
      kind: 'notFound',
      reason: 'unknown_route',
    });
  });

  it('preserves valid app routes including /, /cine, /cinema, /tv, /television, /deportes, /sports, /pelicula/:slug', () => {
    expect(VALID_APP_ROUTE_PATTERNS).toContain('/room/:code');
    expect(parseAppRoute('/').kind).toBe('home');
    expect(parseAppRoute('/cine')).toMatchObject({ kind: 'world', world: 'cine' });
    expect(parseAppRoute('/cinema')).toMatchObject({ kind: 'world', world: 'cine' });
    expect(parseAppRoute('/television')).toMatchObject({ kind: 'world', world: 'tv' });
    expect(parseAppRoute('/tv')).toMatchObject({ kind: 'system', systemType: 'tv' });
    expect(parseAppRoute('/deportes')).toMatchObject({ kind: 'world', world: 'futbol' });
    expect(parseAppRoute('/sports')).toMatchObject({ kind: 'world', world: 'futbol' });
    expect(parseAppRoute('/pelicula/603-the-matrix')).toMatchObject({
      kind: 'movie',
      tmdbId: 603,
    });
  });

  it('generates /room/:code for canonical links, share URLs, WhatsApp invites, and game invites', () => {
    expect(buildCanonicalRoute({ kind: 'room', roomId: 'a8f2' })).toBe('/room/a8f2');
    expect(buildCanonicalRoute({ kind: 'room', roomId: 'a8f2', tvMode: true })).toBe(
      '/room/a8f2?tv=1'
    );
    expect(buildCanonicalShareUrl({ kind: 'room', roomId: 'a8f2' })).toMatch(
      /\/room\/a8f2$/
    );

    const inviteUrl = buildShortInviteUrl('k8x4');
    expect(inviteUrl).toMatch(/\/room\/k8x4$/);

    const gameInviteUrl = buildGameInviteUrl('k8x4', 'chess');
    expect(gameInviteUrl).toContain('/room/k8x4?game=chess');

    const waUrl = buildWhatsAppShareUrl({
      lang: 'es',
      roomName: 'Sala K8X4',
      inviteUrl,
    });
    expect(decodeURIComponent(waUrl)).toContain('/room/k8x4');
  });

  it('extracts room codes from /room/:code and /watch/:code links while rejecting unknown/reserved URLs', () => {
    expect(extractRoomCodeFromInput('k8x4')).toBe('k8x4');
    expect(extractRoomCodeFromInput('#ab12')).toBe('ab12');
    expect(extractRoomCodeFromInput('/room/k8x4')).toBe('k8x4');
    expect(extractRoomCodeFromInput('/watch/ab12')).toBe('ab12');
    expect(extractRoomCodeFromInput('https://riffantv.duckdns.org/room/k8x4')).toBe('k8x4');
    expect(extractRoomCodeFromInput('https://riffantv.duckdns.org/watch/ab12?tv=1')).toBe('ab12');
    expect(extractRoomCodeFromInput('https://riffantv.duckdns.org/pelicula/603-matrix?room=k8x4')).toBe('k8x4');

    expect(extractRoomCodeFromInput('/postiz')).toBe('');
    expect(extractRoomCodeFromInput('https://riffantv.duckdns.org/postiz')).toBe('');
    expect(extractRoomCodeFromInput('https://riffantv.duckdns.org/postiz?room=k8x4')).toBe('');
    expect(extractRoomCodeFromInput('https://riffantv.duckdns.org/hsksls')).toBe('');
    expect(extractRoomCodeFromInput('postiz')).toBe('');
    expect(extractRoomCodeFromInput('auth')).toBe('');
  });
});

describe('Server Fallback & External Reserved Prefix Isolation', () => {
  it('blocks SSR OG injection and room resolution for unknown & external reserved paths', async () => {
    expect(shouldInjectDeepLinkOg('/postiz')).toBe(false);
    expect(shouldInjectDeepLinkOg('/auth/login')).toBe(false);
    expect(shouldInjectDeepLinkOg('/_next/static/chunk.js')).toBe(false);
    expect(shouldInjectDeepLinkOg('/hsksls')).toBe(false);
    expect(shouldInjectDeepLinkOg('/cine')).toBe(true);

    const postizResolved = await resolveDeepLinkTarget('/postiz');
    expect(postizResolved.found).toBe(false);
    expect(postizResolved.kind).toBe('home');

    const unknownResolved = await resolveDeepLinkTarget('/hsksls');
    expect(unknownResolved.found).toBe(false);
    expect(unknownResolved.kind).toBe('home');
  });

  it('returns HTTP 404 without SPA HTML for /postiz, /api, /auth, /_next in mountSpaFrontend', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'riffan-spa-mount-'));
    const distDir = path.join(tmpRoot, 'dist');
    fs.mkdirSync(distDir, { recursive: true });
    fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><html><body>SPA_INDEX</body></html>');

    const app = express();
    const server = http.createServer(app);
    mountSpaFrontend(app, {
      rootDir: tmpRoot,
      isProd: true,
      httpServer: server,
      getPublicOrigin: () => 'http://localhost',
      sendSmartTvReceiverHtml: (res) => {
        res.status(200).send('TV_RECEIVER');
      },
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      for (const reserved of ['/postiz', '/postiz/foo', '/api', '/api/missing', '/auth', '/auth/login', '/_next', '/_next/static/a.js']) {
        const res = await fetch(`http://127.0.0.1:${port}${reserved}`);
        const text = await res.text();
        expect(res.status, `expected 404 for ${reserved}`).toBe(404);
        expect(text).not.toContain('SPA_INDEX');
      }

      for (const spaPath of ['/', '/cine', '/room/k8x4', '/hsksls']) {
        const res = await fetch(`http://127.0.0.1:${port}${spaPath}`);
        const text = await res.text();
        expect(res.status, `expected 200 HTML for ${spaPath}`).toBe(200);
        expect(text).toContain('SPA_INDEX');
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }

    expect(typeof sendExternalReservedNotFoundIfMatched).toBe('function');
  });
});
