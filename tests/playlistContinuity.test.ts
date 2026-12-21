import { expect, it, vi } from 'vitest';
import { playlistTtlMs, ProviderPlaylistWindow } from '../server/services/providers/playlistWindow';
import { inspectHlsPlaylistStructure, normalizeProviderPlaylist } from '../server/routes/proxies/hlsPlaylistValidation';
import { playlistRecoveryAction } from '../src/components/player/playbackRecoveryPolicy';

const header = '#EXTM3U\n#EXT-X-TARGETDURATION:2\n';
const media = '#EXTINF:2,\na.ts\n';
const playlist = header + media;

it('expires before the next refresh and respects partial segments and VOD', () => {
  expect(playlistTtlMs(playlist)).toBe(1000);
  expect(playlistTtlMs(header + '#EXT-X-PART-INF:PART-TARGET=0.4\n' + media)).toBe(200);
  expect(playlistTtlMs(playlist + '#EXT-X-ENDLIST')).toBe(5500);
});

it('shares a burst only for the same variant and retries failures immediately', async () => {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(10000);
  try {
    const window = new ProviderPlaylistWindow();
    const load = vi.fn(async () => playlist);
    await Promise.all(Array.from({ length: 30 }, () => window.read('a', load)));
    await window.read('a', load);
    expect(load).toHaveBeenCalledTimes(1);
    await window.read('b', load);
    clock.mockReturnValue(11001);
    expect(await window.read('a', async () => null)).toBeNull();
    expect(await window.read('a', load)).toBe(playlist);
    expect(load).toHaveBeenCalledTimes(3);
  } finally { clock.mockRestore(); }
});

it('repairs identical headers without collapsing repeated segments', () => {
  expect(normalizeProviderPlaylist(header + '#EXT-X-TARGETDURATION:2\n' + media + media)).toBe(playlist + media);
  for (const bad of [playlist + playlist, header + '#EXT-X-TARGETDURATION:8\n' + media, playlist + '#EXT-X-MEDIA-SEQUENCE:4']) {
    expect(inspectHlsPlaylistStructure(normalizeProviderPlaylist(bad)).valid).toBe(false);
  }
});

const running = { details: 'levelParsingError', fatal: false, started: true, buffered: 2.2, pausedOrSeeking: false, sinceRetryMs: Infinity };
it('does not switch during a buffered parse error or a seek', () => {
  expect(playlistRecoveryAction(running)).toBe('keep');
  expect(playlistRecoveryAction({...running, buffered: 0, pausedOrSeeking: true})).toBe('keep');
  expect(playlistRecoveryAction({...running, buffered: 0})).toBe('normal');
});
it.each(['levelParsingError', 'manifestLoadTimeOut', 'levelLoadError'])('bounds retries for %s', details => {
  const failure = {...running, details, fatal: true, status: 424};
  expect(playlistRecoveryAction(failure)).toBe('resume');
  for (const change of [{status:403}, {buffered:0}, {started:false}, {sinceRetryMs:400}]) {
    expect(playlistRecoveryAction({...failure, ...change})).toBe('normal');
  }
});
