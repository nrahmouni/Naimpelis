import { describe, expect, it } from 'vitest';
import { inspectHlsPlaylistStructure } from '../server/routes/proxies/hlsPlaylistValidation';

describe('HLS playlist structural validation', () => {
  const header = '#EXTM3U\n#EXT-X-TARGETDURATION:6\n';
  it('accepts a normal media playlist', () => {
    expect(inspectHlsPlaylistStructure(header + '#EXTINF:5.8,\nsegment.ts').valid).toBe(true);
  });
  it('accepts a master and LL-HLS parts', () => {
    expect(inspectHlsPlaylistStructure('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000\nvariant.m3u8').valid).toBe(true);
    expect(inspectHlsPlaylistStructure(header + '#EXT-X-PART:DURATION=0.5,URI="part.m4s"').valid).toBe(true);
  });
  it.each(['#EXTM3U', header, header + '#EXTINF:6,', header + '#EXTINF:NaN,\nseg.ts', '#EXTM3U\n<html>error</html>'])('rejects malformed or incomplete playlists: %s', body => {
    expect(inspectHlsPlaylistStructure(body).valid).toBe(false);
  });
});
