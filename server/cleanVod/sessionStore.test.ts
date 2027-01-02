import { test } from 'vitest';
import assert from 'node:assert/strict';
import { CleanVodSessionStore } from './sessionStore';

test('isolates tokens strictly per session and rejects cross-session lookup', () => {
  const store = new CleanVodSessionStore({ maxSessions: 10, sessionTtlMs: 60_000 });
  const s1 = store.createSession({ referer: 'https://a.example/' });
  const s2 = store.createSession({ referer: 'https://b.example/' });

  const tok = store.registerResource(s1.id, 'https://cdn.example/video.m3u8', 'm3u8');
  assert.ok(tok);

  assert.equal(store.resolveResource(s1.id, tok, 'm3u8')?.url, 'https://cdn.example/video.m3u8');
  assert.equal(store.resolveResource(s1.id, tok, 'seg'), null);
  assert.equal(store.resolveResource(s2.id, tok, 'm3u8'), null);
});

test('deduplicates repeated URL registrations and rejects non-HTTP schemes', () => {
  const store = new CleanVodSessionStore();
  const s = store.createSession();

  const t1 = store.registerResource(s.id, 'https://cdn.example/seg1.ts', 'seg');
  const t2 = store.registerResource(s.id, 'https://cdn.example/seg1.ts', 'seg');
  assert.equal(t1, t2);

  assert.equal(store.registerResource(s.id, 'javascript:alert(1)', 'seg'), null);
  assert.equal(store.registerResource(s.id, 'file:///etc/passwd', 'seg'), null);
});

test('evicts oldest session under maxSessions cap', () => {
  const store = new CleanVodSessionStore({ maxSessions: 2 });
  const s1 = store.createSession();
  const s2 = store.createSession();
  const s3 = store.createSession();

  assert.equal(store.getSession(s1.id), null);
  assert.ok(store.getSession(s2.id));
  assert.ok(store.getSession(s3.id));
});

test('tracks ordered VOD segment tokens and returns bounded next lookahead tokens', () => {
  const store = new CleanVodSessionStore();
  const s = store.createSession();
  const t0 = store.registerResource(s.id, 'https://cdn.example/0.ts', 'seg')!;
  const t1 = store.registerResource(s.id, 'https://cdn.example/1.ts', 'seg')!;
  const t2 = store.registerResource(s.id, 'https://cdn.example/2.ts', 'seg')!;

  store.recordPlaylistSequence(s.id, 'media-playlist', [t0, t1, t2]);
  assert.deepEqual(store.getNextTokens(s.id, t0, 1), [t1]);
  assert.deepEqual(store.getNextTokens(s.id, t0, 2), [t1, t2]);
  assert.deepEqual(store.getNextTokens(s.id, t1, 5), [t2]);
  assert.deepEqual(store.getNextTokens(s.id, t2, 2), []);
});

test('getTrackUrlsByHosts returns only playlist/media URLs and sourceUrl matching excluded hosts', () => {
  const store = new CleanVodSessionStore();
  const s = store.createSession();
  store.registerResource(
    s.id,
    'https://s14.97bf1.com/master.m3u8',
    'm3u8',
    {},
    'https://vidaraa.cc/e/abc123'
  );
  store.registerResource(s.id, 'https://s14.97bf1.com/seg0.ts', 'seg');
  store.registerResource(s.id, 'https://img1.fcxmb.com/video.m3u8', 'm3u8');
  store.registerResource(s.id, 'https://cdn.example/movie.mp4', 'mp4');

  assert.deepEqual(store.getTrackUrlsByHosts(s.id, ['S14.97BF1.COM']), [
    'https://s14.97bf1.com/master.m3u8',
    'https://vidaraa.cc/e/abc123',
  ]);
  assert.deepEqual(store.getTrackUrlsByHosts(s.id, ['missing.example']), []);
});
