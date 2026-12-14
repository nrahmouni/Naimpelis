import { expect, it } from 'vitest';
import { encodeInitialPlayback, parseInitialPlayback } from '../src/shared/initialPlayback';

const path = '/partido/uno?token=private';
const navigation = 'https://example.test' + path;
const match = { isLive: true, channels: [{ label: '</script><img>&$&' }] };
const payload = encodeInitialPlayback(path, { kind: 'match', found: true, match })!;

it('preserves signal labels without letting them close the script or leaking query parameters', () => {
  expect(payload).not.toMatch(/<|>|private/);
  expect(parseInitialPlayback(payload, navigation, path, 'match', 10).match).toEqual(match);
});
it('falls back to the resolver on stale data, route changes and broken HTML', () => {
  expect(parseInitialPlayback(payload, navigation, path, 'match', 31_000)).toBeNull();
  expect(parseInitialPlayback(payload, navigation, path + '2', 'match', 1)).toBeNull();
  expect(parseInitialPlayback(payload, navigation, path, 'channel', 1)).toBeNull();
  expect(parseInitialPlayback('{', navigation, path, 'match', 1)).toBeNull();
});
it('skips missing signals and oversized responses', () => {
  expect(encodeInitialPlayback(path, { kind: 'match', found: true, match: { isLive: true } })).toBeUndefined();
  expect(encodeInitialPlayback(path, { kind: 'movie', found: true, movie: 'x'.repeat(50000) })).toBeUndefined();
});
it.each(['series', 'movie', 'channel'])('preserves the selected %s and episode', kind => {
  const item = { id: 123 };
  const encoded = encodeInitialPlayback(path, { kind, found: true, [kind]: item, requestedSeason: 2, requestedEpisode: 7 })!;
  expect(parseInitialPlayback(encoded, navigation, path, kind, 50)).toMatchObject({
    [kind]: item, requestedSeason: 2, requestedEpisode: 7,
  });
});
