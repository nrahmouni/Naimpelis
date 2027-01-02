import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  buildUpstreamHeaders,
  inferMediaContentType,
  isRangeUnsafeHost,
  unwrapLegacyProxyUrl,
} from './urlSafety';

test('strips Range on manifests and Range-unsafe hosts (97bf1 / vidara)', () => {
  assert.equal(isRangeUnsafeHost('https://s14-s1001604.97bf1.com/seg.ts'), true);
  assert.equal(isRangeUnsafeHost('https://vidaraa.cc/v/index.m3u8'), true);
  assert.equal(isRangeUnsafeHost('https://cdn.example.com/movie.mp4'), false);

  const h1 = buildUpstreamHeaders(
    'https://s14-s1001604.97bf1.com/seg.ts',
    { referer: 'https://vidaraa.cc/' },
    { rangeHeader: 'bytes=0-524287' }
  );
  assert.equal(h1['Range'], undefined);
  assert.equal(h1['Referer'], 'https://vidaraa.cc/');
  assert.equal(h1['Origin'], 'https://vidaraa.cc');

  const h2 = buildUpstreamHeaders(
    'https://cdn.example.com/master.m3u8',
    {},
    { isManifest: true, rangeHeader: 'bytes=0-100' }
  );
  assert.equal(h2['Range'], undefined);

  const h3 = buildUpstreamHeaders(
    'https://cdn.example.com/movie.mp4',
    {},
    { isManifest: false, rangeHeader: 'bytes=0-1023' }
  );
  assert.equal(h3['Range'], 'bytes=0-1023');
});

test('strips internal app referers to avoid leaking local/domain origin', () => {
  const h = buildUpstreamHeaders('https://cdn.example.com/a.m3u8', {
    referer: 'https://riffantv.duckdns.org/player',
    origin: 'http://localhost:3000',
  });
  assert.equal(h['Referer'], undefined);
  assert.equal(h['Origin'], undefined);
});

test('unwraps legacy proxy paths cleanly to prevent double-proxying', () => {
  const unwrapped = unwrapLegacyProxyUrl(
    '/api/hls-proxy/master.m3u8?url=https%3A%2F%2Fedge.example.com%2Fv.m3u8&referer=https%3A%2F%2Fembed.example.com%2F'
  );
  assert.deepEqual(unwrapped, {
    url: 'https://edge.example.com/v.m3u8',
    referer: 'https://embed.example.com/',
  });

  assert.equal(unwrapLegacyProxyUrl('/api/hls-proxy?url=javascript%3Aalert(1)'), null);
});

test('infers safe media content-types even when disguise CDNs reply text/html or image/png', () => {
  assert.equal(inferMediaContentType('https://cdn.example/a.ts', 'text/html'), 'video/mp2t');
  assert.equal(inferMediaContentType('https://cdn.example/seg.jpg', 'image/png'), 'application/octet-stream');
  assert.equal(inferMediaContentType('https://cdn.example/init.mp4', 'text/plain'), 'video/mp4');
  assert.equal(inferMediaContentType('https://cdn.example/a.m3u8', 'text/plain'), 'application/vnd.apple.mpegurl; charset=utf-8');
});
