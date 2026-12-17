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

describe('HLS continuity boundaries', () => {
  const head = '#EXTM3U\n#EXT-X-TARGETDURATION:6\n';
  it.each([
    '#EXT-X-MAP:URI="init.mp4"\n#EXT-X-DISCONTINUITY\n#EXTINF:5,\n#EXT-X-BYTERANGE:4000@0\na.mp4',
    '#EXT-X-MEDIA-SEQUENCE:45\n#EXT-X-SKIP:SKIPPED-SEGMENTS=3\n#EXT-X-PART:DURATION=0.3,URI="f.m4s"',
    '#EXT-X-KEY:METHOD=AES-128,URI="key"\n#EXTINF:6,\ns.ts\n#EXT-X-ENDLIST',
  ])('preserves legal media tags %s', part => {
    expect(inspectHlsPlaylistStructure(head + part)).toEqual({ valid: true });
  });
  it.each([
    ['#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000\na.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=5000', 'missing_variant'],
    [head + '#EXT-X-TARGETDURATION:7\n#EXTINF:5,\na.ts', 'duplicate_targetduration'],
    [head + '#EXT-X-MEDIA-SEQUENCE:1\n#EXT-X-MEDIA-SEQUENCE:1\n#EXTINF:5,\na.ts', 'duplicate_media-sequence'],
    [head + '#EXT-X-MAP:BYTERANGE="1@0"\n#EXTINF:4,\ns.mp4', 'missing_resource_uri'],
  ])('classifies invalid response %s', (body, reason) => {
    expect(inspectHlsPlaylistStructure(body)).toEqual({ valid: false, reason });
  });
});
