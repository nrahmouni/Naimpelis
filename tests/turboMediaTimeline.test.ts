import { describe, expect, it } from 'vitest';
import { hasCompleteTurboMediaTimeline } from '../server/services/turboStreamRouting.ts';

describe('Turbo media timeline qualification', () => {
  it('accepts a complete live playlist', () => {
    expect(hasCompleteTurboMediaTimeline('#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:5.5,\nsegment1.ts\n#EXTINF:6,\nsegment2.ts\n')).toBe(true);
  });
  it('accepts a complete fragmented MP4 playlist with an init map', () => {
    expect(hasCompleteTurboMediaTimeline('#EXTM3U\r\n#EXT-X-MAP:URI="init.mp4"\r\n#EXTINF:4.000,\r\nseg.m4s\r\n#EXT-X-ENDLIST')).toBe(true);
  });
  it.each([
    '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=200000\nchild.m3u8',
    '#EXTM3U\n#EXTINF:6,\n',
    '#EXTM3U\n#EXTINF:6,\na.ts\nb.ts',
    '#EXTM3U\n#EXTINF:6,\n#EXTINF:5,\na.ts',
    '#EXTM3U\n#EXTINF:0,\na.ts',
    '#EXTM3U\n#EXTINF:bad,\na.ts',
    '#EXTM3U\n#EXT-X-PART:DURATION=0.5,URI="part.m4s"',
    '<html>error</html>',
  ])('rejects invalid or unsupported timeline %s', (body) => {
    expect(hasCompleteTurboMediaTimeline(body)).toBe(false);
  });
});
