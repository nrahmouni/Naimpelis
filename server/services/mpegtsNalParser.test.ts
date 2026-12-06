import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TS_PACKET_SIZE,
  TS_SYNC_BYTE,
  MonotonicPtsRebaser,
  applyIdrGateToTsBuffer,
  codecFingerprintStore,
  decode33BitTimestamp,
  encode33BitTimestamp,
  inspectMpegTsBuffer,
  parsePesPts,
} from './mpegtsNalParser.ts';

function makeTsPacket(
  pid: number,
  payload: Buffer,
  opts?: { pusi?: boolean; cc?: number }
): Buffer {
  const pkt = Buffer.alloc(TS_PACKET_SIZE, 0xff);
  pkt[0] = TS_SYNC_BYTE;
  pkt[1] = (opts?.pusi ? 0x40 : 0x00) | ((pid >> 8) & 0x1f);
  pkt[2] = pid & 0xff;
  pkt[3] = 0x10 | ((opts?.cc ?? 0) & 0x0f);
  payload.copy(pkt, 4, 0, Math.min(payload.length, TS_PACKET_SIZE - 4));
  return pkt;
}

function makePatPacket(pmtPid = 0x1000): Buffer {
  // pointer=0, table_id=0x00, section_length=13, tsid=1, ver=0, sec=0, last=0, prog1->pmtPid, crc32
  const payload = Buffer.from([
    0x00, // pointer field
    0x00, // table_id PAT
    0xb0,
    0x0d, // section_length = 13
    0x00,
    0x01, // transport_stream_id
    0xc1,
    0x00,
    0x00,
    0x00,
    0x01, // program_number = 1
    0xe0 | ((pmtPid >> 8) & 0x1f),
    pmtPid & 0xff,
    0x00,
    0x00,
    0x00,
    0x00,
  ]);
  return makeTsPacket(0x0000, payload, { pusi: true });
}

function makePmtPacket(pmtPid = 0x1000, videoPid = 0x0100, audioPid = 0x0101): Buffer {
  // table_id=0x02, section_length=23 (9 header + 2 streams*5 + 4 crc)
  const payload = Buffer.from([
    0x00, // pointer
    0x02, // PMT
    0xb0,
    0x17, // section_length = 23
    0x00,
    0x01, // program_number
    0xc1,
    0x00,
    0x00,
    0xe0 | ((videoPid >> 8) & 0x1f),
    videoPid & 0xff, // PCR PID
    0xf0,
    0x00, // program_info_length = 0
    // Stream 1: H.264 (0x1b)
    0x1b,
    0xe0 | ((videoPid >> 8) & 0x1f),
    videoPid & 0xff,
    0xf0,
    0x00,
    // Stream 2: AAC (0x0f)
    0x0f,
    0xe0 | ((audioPid >> 8) & 0x1f),
    audioPid & 0xff,
    0xf0,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
  ]);
  return makeTsPacket(pmtPid, payload, { pusi: true });
}

function makeVideoPesPacket(
  videoPid: number,
  pts: number,
  nalBytes: number[],
  cc = 0
): Buffer {
  const pesHeader = Buffer.alloc(14);
  pesHeader[0] = 0x00;
  pesHeader[1] = 0x00;
  pesHeader[2] = 0x01;
  pesHeader[3] = 0xe0; // video stream
  pesHeader[6] = 0x80;
  pesHeader[7] = 0x80; // PTS only
  pesHeader[8] = 0x05;
  encode33BitTimestamp(pesHeader, 9, pts, 0x02);
  const payload = Buffer.concat([pesHeader, Buffer.from(nalBytes)]);
  return makeTsPacket(videoPid, payload, { pusi: true, cc });
}

function makeAudioPesPacket(audioPid: number, pts: number, cc = 0): Buffer {
  const pesHeader = Buffer.alloc(14);
  pesHeader[0] = 0x00;
  pesHeader[1] = 0x00;
  pesHeader[2] = 0x01;
  pesHeader[3] = 0xc0; // audio stream
  pesHeader[6] = 0x80;
  pesHeader[7] = 0x80;
  pesHeader[8] = 0x05;
  encode33BitTimestamp(pesHeader, 9, pts, 0x02);
  const adts = Buffer.from([0xff, 0xf1, 0x50, 0x80, 0x02, 0x00, 0xfc]);
  return makeTsPacket(audioPid, Buffer.concat([pesHeader, adts]), { pusi: true, cc });
}

describe('mpegtsNalParser & IDR-Gate', () => {
  it('detects PAT, PMT, H.264/AAC codecs and strips leading orphan P-frames with IDR-Gate', () => {
    const pat = makePatPacket(0x1000);
    const pmt = makePmtPacket(0x1000, 0x0100, 0x0101);
    // Orphan P-slice (NAL type 1) BEFORE IDR
    const orphanP1 = makeVideoPesPacket(0x0100, 90_000, [0x00, 0x00, 0x00, 0x01, 0x41, 0x9a], 1);
    const orphanP2 = makeVideoPesPacket(0x0100, 93_600, [0x00, 0x00, 0x00, 0x01, 0x41, 0x9b], 2);
    // Clean IDR keyframe (SPS=7, PPS=8, IDR=5)
    const idrFrame = makeVideoPesPacket(
      0x0100,
      97_200,
      [
        0x00, 0x00, 0x00, 0x01, 0x67, 0x64, 0x00, 0x28,
        0x00, 0x00, 0x00, 0x01, 0x68, 0xee, 0x3c, 0x80,
        0x00, 0x00, 0x00, 0x01, 0x65, 0x88, 0x84, 0x21,
      ],
      3
    );
    const audioPkt = makeAudioPesPacket(0x0101, 97_200, 0);
    const rawSeg = Buffer.concat([pat, pmt, orphanP1, orphanP2, idrFrame, audioPkt]);

    const gate = applyIdrGateToTsBuffer(rawSeg, { stripLeadingOrphans: true });
    assert.equal(gate.inspection.validTs, true);
    assert.equal(gate.inspection.videoCodec, 'h264');
    assert.equal(gate.inspection.audioCodec, 'aac');
    assert.equal(gate.inspection.mseCompatible, true);
    assert.equal(gate.inspection.hasSps, true);
    assert.equal(gate.inspection.hasPps, true);
    assert.equal(gate.hadIdr, true);
    assert.equal(gate.didTrimOrphans, true);
    assert.equal(gate.strippedPackets, 2);
    // Gated segment must contain PAT + PMT + IDR + Audio = 4 packets (752 bytes)
    assert.equal(gate.gatedBuffer.length, TS_PACKET_SIZE * 4);

    const recheck = inspectMpegTsBuffer(gate.gatedBuffer);
    assert.equal(recheck.hasPat, true);
    assert.equal(recheck.hasPmt, true);
    assert.equal(recheck.hasIdr, true);
    assert.equal(recheck.leadingOrphanVideoPackets, 0);
  });

  it('rebases 33-bit PTS monotonically across Origin A -> Origin B hot-swaps', () => {
    const rebaser = new MonotonicPtsRebaser();
    const segOriginA = Buffer.concat([
      makePatPacket(),
      makePmtPacket(),
      makeVideoPesPacket(0x0100, 9_000_000, [0x00, 0x00, 0x00, 0x01, 0x65, 0x88]),
    ]);
    const outA = rebaser.rebaseTsBuffer(segOriginA);
    assert.equal(rebaser.getLastOutPts(), 9_000_000);
    assert.ok(outA.length === segOriginA.length);

    // Hot-swap to Origin B whose encoder restarted clock at 90_000 (1 second)
    rebaser.onOriginDiscontinuity();
    const segOriginB = Buffer.concat([
      makePatPacket(),
      makePmtPacket(),
      makeVideoPesPacket(0x0100, 90_000, [0x00, 0x00, 0x00, 0x01, 0x65, 0x88]),
      makeAudioPesPacket(0x0101, 93_600),
    ]);
    const outB = rebaser.rebaseTsBuffer(segOriginB);

    // Extract video PES PTS from 3rd packet (offset 2*188 + 4)
    const videoPayload = outB.subarray(TS_PACKET_SIZE * 2 + 4);
    const audioPayload = outB.subarray(TS_PACKET_SIZE * 3 + 4);
    const rebasedVideoPes = parsePesPts(videoPayload);
    const rebasedAudioPes = parsePesPts(audioPayload);

    assert.equal(rebasedVideoPes.pts, 9_003_600);
    assert.equal(rebasedAudioPes.pts, 9_007_200);
    // Double check raw 33-bit encode/decode consistency
    assert.equal(decode33BitTimestamp(videoPayload, 9), 9_003_600);
  });

  it('caches and returns codec fingerprints in RAM', () => {
    codecFingerprintStore.clear();
    codecFingerprintStore.set('https://origin.example/live/ch1.m3u8', {
      videoCodec: 'h264',
      audioCodec: 'aac',
      needsAacRemux: false,
      needsVideoNormalize: false,
      mseCompatible: true,
    });
    const fp = codecFingerprintStore.get('https://origin.example/live/ch1.m3u8');
    assert.ok(fp);
    assert.equal(fp.videoCodec, 'h264');
    assert.equal(fp.mseCompatible, true);
  });
});
