import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { channelRingBuffer } from './channelRingBuffer.ts';
import {
  TS_PACKET_SIZE,
  TS_SYNC_BYTE,
  encode33BitTimestamp,
  inspectMpegTsBuffer,
} from './mpegtsNalParser.ts';

function buildTestTsSegment(opts: {
  includeOrphan?: boolean;
  includeIdr: boolean;
  pts: number;
}): Buffer {
  const mkPkt = (pid: number, payload: Buffer, pusi = true) => {
    const pkt = Buffer.alloc(TS_PACKET_SIZE, 0xff);
    pkt[0] = TS_SYNC_BYTE;
    pkt[1] = (pusi ? 0x40 : 0x00) | ((pid >> 8) & 0x1f);
    pkt[2] = pid & 0xff;
    pkt[3] = 0x10;
    payload.copy(pkt, 4, 0, Math.min(payload.length, TS_PACKET_SIZE - 4));
    return pkt;
  };
  const pat = mkPkt(
    0x0000,
    Buffer.from([0x00, 0x00, 0xb0, 0x0d, 0x00, 0x01, 0xc1, 0x00, 0x00, 0x00, 0x01, 0xf0, 0x00, 0, 0, 0, 0])
  );
  const pmt = mkPkt(
    0x1000,
    Buffer.from([
      0x00, 0x02, 0xb0, 0x17, 0x00, 0x01, 0xc1, 0x00, 0x00,
      0xe1, 0x00, 0xf0, 0x00,
      0x1b, 0xe1, 0x00, 0xf0, 0x00,
      0x0f, 0xe1, 0x01, 0xf0, 0x00,
      0, 0, 0, 0,
    ])
  );
  const mkVideo = (ptsVal: number, nal: number[]) => {
    const h = Buffer.alloc(14);
    h[0] = 0; h[1] = 0; h[2] = 1; h[3] = 0xe0; h[6] = 0x80; h[7] = 0x80; h[8] = 5;
    encode33BitTimestamp(h, 9, ptsVal, 0x02);
    return mkPkt(0x0100, Buffer.concat([h, Buffer.from(nal)]));
  };

  const chunks: Buffer[] = [pat, pmt];
  if (opts.includeOrphan) {
    chunks.push(mkVideo(opts.pts - 3600, [0x00, 0x00, 0x00, 0x01, 0x41, 0x9a]));
  }
  if (opts.includeIdr) {
    chunks.push(mkVideo(opts.pts, [0x00, 0x00, 0x00, 0x01, 0x67, 0x64, 0, 0x28, 0, 0, 0, 1, 0x65, 0x88]));
  } else {
    chunks.push(mkVideo(opts.pts, [0x00, 0x00, 0x00, 0x01, 0x41, 0x9b, 0x22]));
  }
  return Buffer.concat(chunks);
}

describe('channelRingBuffer', () => {
  beforeEach(() => {
    channelRingBuffer.clearAll();
  });

  it('guarantees playlists start on an IDR-gated segment and inserts EXT-X-DISCONTINUITY on origin swap', () => {
    // Seg 1: IDR + leading orphan stripped
    const seg1 = channelRingBuffer.pushSegment('tdt-la1', buildTestTsSegment({ includeOrphan: true, includeIdr: true, pts: 90_000 }), {
      originKey: 'origin-a',
      durationSec: 2.0,
    });
    assert.ok(seg1);
    assert.equal(seg1.hasIdr, true);

    // Seg 2: non-IDR segment
    const seg2 = channelRingBuffer.pushSegment('tdt-la1', buildTestTsSegment({ includeIdr: false, pts: 270_000 }), {
      originKey: 'origin-a',
      durationSec: 2.0,
    });
    assert.ok(seg2);
    assert.equal(seg2.hasIdr, false);

    // Hot-swap to Origin B with reset PTS (45_000) and non-IDR vs IDR check
    const seg3 = channelRingBuffer.pushSegment('tdt-la1', buildTestTsSegment({ includeIdr: true, pts: 45_000 }), {
      originKey: 'origin-b',
      durationSec: 2.0,
    });
    assert.ok(seg3);
    assert.equal(seg3.discontinuity, true);

    // Window size 2 normally starts at index 1 (seg2, non-IDR); Ring Buffer must slide back to seg1 (IDR)!
    const playlist = channelRingBuffer.getPlaylistM3u8('tdt-la1', { windowSize: 2 });
    assert.ok(playlist);
    assert.match(playlist, /^#EXTM3U/);
    assert.match(playlist, /#EXT-X-MEDIA-SEQUENCE:1\b/);
    assert.match(playlist, /#EXT-X-DISCONTINUITY/);
    assert.match(playlist, /\/api\/live\/ring\/tdt-la1\/1\.ts/);
    assert.match(playlist, /\/api\/live\/ring\/tdt-la1\/3\.ts/);

    const fetchedSeg = channelRingBuffer.getSegment('tdt-la1', 3);
    assert.ok(fetchedSeg);
    const inspected3 = inspectMpegTsBuffer(fetchedSeg.buffer);
    // PTS after Origin A Seg 2 (270_000) -> rebased to 273_600 cleanly
    assert.equal(inspected3.firstPts, 273_600);

    const metrics = channelRingBuffer.getMetrics();
    assert.equal(metrics.warmChannels, 1);
    assert.ok(metrics.idrGateTrims >= 1);
    assert.equal(metrics.originHotSwaps, 1);
    assert.equal(metrics.ptsRebases, 1);
  });

  it('tracks client green-screen blocked count and respects warm staleness', () => {
    assert.equal(channelRingBuffer.hasWarmBuffer('mplus-laliga'), false);
    channelRingBuffer.pushSegment('mplus-laliga', buildTestTsSegment({ includeIdr: true, pts: 180_000 }), {
      originKey: 'origin-1',
    });
    assert.equal(channelRingBuffer.hasWarmBuffer('mplus-laliga'), true);

    channelRingBuffer.recordClientGreenFrameBlocked();
    channelRingBuffer.recordClientGreenFrameBlocked();
    assert.equal(channelRingBuffer.getMetrics().greenFramesBlockedClient, 2);
  });
});
