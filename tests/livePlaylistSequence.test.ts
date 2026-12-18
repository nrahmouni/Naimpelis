import { beforeEach, describe, expect, it } from 'vitest';
import {
  normalizeLiveSegmentKey,
  resetLiveSequenceTrackerForTests,
  stabilizeLivePlaylistSequence,
} from '../server/services/providers/livePlaylistSequence.ts';
import {
  clearBelixOpaqueCaches,
  rewritePlaylistWithOpaqueTokens,
} from '../server/services/belix/belixProxyHelpers.ts';
import { rewriteManifestForSamsungIptv } from '../server/routes/iptvHelpers/iptvMediaHelpers.ts';

function buildPlaylist(seq: number, segs: string[], extraTags: string[] = []) {
  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    `#EXT-X-MEDIA-SEQUENCE:${seq}`,
    '#EXT-X-TARGETDURATION:9',
    ...extraTags,
  ];
  for (const s of segs) {
    lines.push('#EXTINF:8.000000,');
    lines.push(`/api/providers/seg/${s}.ts`);
  }
  return lines;
}

describe('stabilizeLivePlaylistSequence', () => {
  beforeEach(() => {
    resetLiveSequenceTrackerForTests();
    clearBelixOpaqueCaches();
  });

  it('advances stuck EXT-X-MEDIA-SEQUENCE:0 across disjoint and sliding windows (Movistar LaLiga / Shark Pro pattern)', () => {
    const key = 'shark-pro:729724';
    const p1 = stabilizeLivePlaylistSequence(key, buildPlaylist(0, ['segA', 'segB', 'segC']), ['segA', 'segB', 'segC'], 1000);
    expect(p1).toContain('#EXT-X-MEDIA-SEQUENCE:0');

    // Disjoint window with stuck 0 -> jumps to 0 + 3 = 3
    const p2 = stabilizeLivePlaylistSequence(key, buildPlaylist(0, ['segX']), ['segX'], 6000);
    expect(p2).toContain('#EXT-X-MEDIA-SEQUENCE:3');

    // Same starting segment as window expands back -> stays 3
    const p3 = stabilizeLivePlaylistSequence(key, buildPlaylist(0, ['segX', 'segY', 'segZ']), ['segX', 'segY', 'segZ'], 12000);
    expect(p3).toContain('#EXT-X-MEDIA-SEQUENCE:3');

    // Sliding window -> advances to 3 + 1 = 4
    const p4 = stabilizeLivePlaylistSequence(key, buildPlaylist(0, ['segY', 'segZ', 'segW']), ['segY', 'segZ', 'segW'], 18000);
    expect(p4).toContain('#EXT-X-MEDIA-SEQUENCE:4');
  });

  it('never regresses sequence on stale edge prefix and leaves VOD/master playlists untouched', () => {
    const key = 'shark-pro:900';
    stabilizeLivePlaylistSequence(key, buildPlaylist(0, ['s1', 's2', 's3']), ['s1', 's2', 's3'], 1000);
    stabilizeLivePlaylistSequence(key, buildPlaylist(0, ['s2', 's3', 's4']), ['s2', 's3', 's4'], 5000);

    const stale = stabilizeLivePlaylistSequence(key, buildPlaylist(0, ['s1', 's2', 's3', 's4']), ['s1', 's2', 's3', 's4'], 8000);
    expect(stale).toContain('#EXT-X-MEDIA-SEQUENCE:1');

    const vodLines = buildPlaylist(0, ['v1', 'v2'], ['#EXT-X-ENDLIST']);
    expect(stabilizeLivePlaylistSequence(key, vodLines, ['v1', 'v2'], 9000)).toEqual(vodLines);
  });

  it('trusts upstream sequence when it advances past previous sequence and ignores query tokens in segment keys', () => {
    const k1 = normalizeLiveSegmentKey('https://edge1.example/live/u/p/729724_10.ts?token=abc', 'tok1');
    const k2 = normalizeLiveSegmentKey('https://edge2.example/live/u2/p2/729724_10.ts?token=xyz', 'tok2');
    expect(k1).toBe('729724_10.ts');
    expect(k2).toBe('729724_10.ts');

    const key = 'shark-pro:777';
    stabilizeLivePlaylistSequence(key, buildPlaylist(0, ['a', 'b']), ['a', 'b'], 1000);
    const jumped = stabilizeLivePlaylistSequence(key, buildPlaylist(42, ['c', 'd']), ['c', 'd'], 4000);
    expect(jumped).toContain('#EXT-X-MEDIA-SEQUENCE:42');
  });

  it('isolates multi-bitrate sub-playlist variants under separate sequence keys', () => {
    const key720 = 'shark-pro:729724:sub:tok720';
    const key1080 = 'shark-pro:729724:sub:tok1080';

    const p720a = stabilizeLivePlaylistSequence(key720, buildPlaylist(0, ['720_a', '720_b']), ['720_a', '720_b'], 1000);
    const p1080a = stabilizeLivePlaylistSequence(key1080, buildPlaylist(0, ['1080_a', '1080_b']), ['1080_a', '1080_b'], 1100);
    expect(p720a).toContain('#EXT-X-MEDIA-SEQUENCE:0');
    expect(p1080a).toContain('#EXT-X-MEDIA-SEQUENCE:0');

    const p720b = stabilizeLivePlaylistSequence(key720, buildPlaylist(0, ['720_b', '720_c']), ['720_b', '720_c'], 5000);
    const p1080b = stabilizeLivePlaylistSequence(key1080, buildPlaylist(0, ['1080_b', '1080_c']), ['1080_b', '1080_c'], 5100);
    expect(p720b).toContain('#EXT-X-MEDIA-SEQUENCE:1');
    expect(p1080b).toContain('#EXT-X-MEDIA-SEQUENCE:1');
  });

  it('stabilizes stuck live sequences in Belix and IPTV manifest rewriters', () => {
    const raw1 = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-MEDIA-SEQUENCE:0',
      '#EXT-X-TARGETDURATION:8',
      '#EXTINF:8.000,',
      'seg1.ts?token=a',
      '#EXTINF:8.000,',
      'seg2.ts?token=b',
    ].join('\n');
    const raw2 = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-MEDIA-SEQUENCE:0',
      '#EXT-X-TARGETDURATION:8',
      '#EXTINF:8.000,',
      'seg2.ts?token=c',
      '#EXTINF:8.000,',
      'seg3.ts?token=d',
    ].join('\n');

    const belix1 = rewritePlaylistWithOpaqueTokens(raw1, 'https://edge.example/live/ch/', 'https://edge.example/', '', 'belix:101');
    const belix2 = rewritePlaylistWithOpaqueTokens(raw2, 'https://edge.example/live/ch/', 'https://edge.example/', '', 'belix:101');
    expect(belix1).toContain('#EXT-X-MEDIA-SEQUENCE:0');
    expect(belix2).toContain('#EXT-X-MEDIA-SEQUENCE:1');

    const iptv1 = rewriteManifestForSamsungIptv(raw1, 'https://cdn.example/live/ch/index.m3u8', 'https://cdn.example/', false, false, '', 'iptv:mplus-test');
    const iptv2 = rewriteManifestForSamsungIptv(raw2, 'https://cdn.example/live/ch/index.m3u8', 'https://cdn.example/', false, false, '', 'iptv:mplus-test');
    expect(iptv1).toContain('#EXT-X-MEDIA-SEQUENCE:0');
    expect(iptv2).toContain('#EXT-X-MEDIA-SEQUENCE:1');
  });
});
