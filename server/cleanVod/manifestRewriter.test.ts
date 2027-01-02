import { test } from 'vitest';
import assert from 'node:assert/strict';
import { convertSrtToWebVtt, rewriteHlsManifest } from './manifestRewriter';

test('rewrites master playlist variants, audio, and subtitles without altering tags', () => {
  const registered: Array<{ url: string; kind: string }> = [];
  const master = [
    '#EXTM3U',
    '#EXT-X-VERSION:4',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="Español",URI="audio/es.m3u8"',
    '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="sub",NAME="ES",URI="subs/es.vtt"',
    '#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1920x960,CODECS="avc1.640028,mp4a.40.2"',
    '1080p/index.m3u8?token=abc',
  ].join('\n');

  const res = rewriteHlsManifest({
    manifestText: master,
    baseUrl: 'https://cdn.example.com/vod/master.m3u8',
    registerUrl: (abs, kind) => {
      registered.push({ url: abs, kind });
      return `/api/clean-vod/${kind}?t=${registered.length}`;
    },
  });

  assert.equal(res.isMaster, true);
  assert.equal(res.isVod, false);
  assert.equal(res.variantCount, 1);
  assert.equal(res.segmentCount, 0);
  assert.ok(res.rewritten.includes('URI="/api/clean-vod/m3u8?t=1"'));
  assert.ok(res.rewritten.includes('URI="/api/clean-vod/sub?t=2"'));
  assert.ok(res.rewritten.includes('\n/api/clean-vod/m3u8?t=3'));
  assert.ok(res.rewritten.includes('#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1920x960'));
  assert.deepEqual(registered[0], {
    url: 'https://cdn.example.com/vod/audio/es.m3u8',
    kind: 'm3u8',
  });
});

test('rewrites VOD media playlist segments, keys, maps, and disguised extensions', () => {
  const media = [
    '#EXTM3U',
    '#EXT-X-TARGETDURATION:4',
    '#EXT-X-PLAYLIST-TYPE:VOD',
    '#EXT-X-KEY:METHOD=AES-128,URI="/keys/k1.key"',
    '#EXT-X-MAP:URI="init.mp4"',
    '#EXTINF:4.000,',
    'seg-001.jpg?exp=123',
    '#EXTINF:4.000,',
    'https://edge.other.org/seg-002.ts',
    '#EXT-X-ENDLIST',
  ].join('\n');

  const seen: string[] = [];
  const res = rewriteHlsManifest({
    manifestText: media,
    baseUrl: 'https://cdn.example.com/stream/playlist.m3u8',
    registerUrl: (abs, kind) => {
      seen.push(`${kind}:${abs}`);
      return `/api/clean-vod/${kind}?t=${seen.length}`;
    },
  });

  assert.equal(res.isMaster, false);
  assert.equal(res.isVod, true);
  assert.equal(res.segmentCount, 2);
  assert.deepEqual(seen, [
    'seg:https://cdn.example.com/keys/k1.key',
    'seg:https://cdn.example.com/stream/init.mp4',
    'seg:https://cdn.example.com/stream/seg-001.jpg?exp=123',
    'seg:https://edge.other.org/seg-002.ts',
  ]);
  assert.ok(res.rewritten.includes('#EXT-X-ENDLIST'));
});

test('marks tag URIs separately so direct-segment mode keeps keys and maps proxied', () => {
  const media = [
    '#EXTM3U',
    '#EXT-X-TARGETDURATION:4',
    '#EXT-X-PLAYLIST-TYPE:VOD',
    '#EXT-X-KEY:METHOD=AES-128,URI="/keys/k1.key"',
    '#EXT-X-MAP:URI="init.mp4"',
    '#EXTINF:4.000,',
    'seg-001.ts',
    '#EXT-X-ENDLIST',
  ].join('\n');

  const res = rewriteHlsManifest({
    manifestText: media,
    baseUrl: 'https://cdn.example.com/stream/playlist.m3u8',
    registerUrl: (abs, kind, meta) => {
      if (kind === 'seg' && !meta?.isTagUri) return abs;
      return `/api/clean-vod/${kind}?proxied=1`;
    },
  });

  assert.ok(res.rewritten.includes('URI="/api/clean-vod/seg?proxied=1"'));
  assert.ok(res.rewritten.includes('\nhttps://cdn.example.com/stream/seg-001.ts'));
});

test('convertSrtToWebVtt converts timestamps and leaves WebVTT untouched', () => {
  const srt = '1\n00:00:01,250 --> 00:00:04,500\nHola mundo\n';
  const vtt = convertSrtToWebVtt(srt);
  assert.ok(vtt.startsWith('WEBVTT\n\n'));
  assert.ok(vtt.includes('00:00:01.250 --> 00:00:04.500'));

  const already = 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nOK\n';
  assert.equal(convertSrtToWebVtt(already), already);
});
