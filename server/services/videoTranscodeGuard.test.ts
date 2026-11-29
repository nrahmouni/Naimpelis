import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CONCURRENT_VIDEO_TRANSCODES,
  TRANSCODE_INACTIVITY_TTL_MS,
  VideoTranscodeGuardRegistry,
} from './videoTranscodeGuard.ts';

describe('videoTranscodeGuard', () => {
  it('enforces max 2 concurrent full video transcode sessions globally', () => {
    const guard = new VideoTranscodeGuardRegistry();
    assert.equal(MAX_CONCURRENT_VIDEO_TRANSCODES, 2);

    const kills: string[] = [];
    const s1 = guard.acquireSlot('tx-1', () => kills.push('tx-1'), { now: 1_000 });
    const s2 = guard.acquireSlot('tx-2', () => kills.push('tx-2'), { now: 1_100 });
    const s3 = guard.acquireSlot('tx-3', () => kills.push('tx-3'), { now: 1_200 });

    assert.equal(s1.granted, true);
    assert.equal(s2.granted, true);
    assert.equal(s3.granted, false);
    assert.equal(guard.getActiveCount(), 2);

    guard.releaseSlot('tx-1');
    const s3AfterRelease = guard.acquireSlot('tx-3', () => kills.push('tx-3'), { now: 1_300 });
    assert.equal(s3AfterRelease.granted, true);
    assert.equal(guard.getActiveCount(), 2);
  });

  it('auto-kills inactive full video transcodes after 20s inactivity TTL', () => {
    const guard = new VideoTranscodeGuardRegistry();
    assert.equal(TRANSCODE_INACTIVITY_TTL_MS, 20_000);

    const killed: string[] = [];
    guard.acquireSlot('live-1', () => killed.push('live-1'), { now: 10_000 });
    guard.acquireSlot('live-2', () => killed.push('live-2'), { now: 10_000 });

    // Keep live-2 active at t=22s
    assert.equal(guard.touchSlot('live-2', 22_000), true);

    // At t=30.5s: live-1 has 20.5s inactivity -> killed; live-2 has 8.5s -> kept
    const swept = guard.sweepStale(30_500);
    assert.deepEqual(swept, ['live-1']);
    assert.deepEqual(killed, ['live-1']);
    assert.equal(guard.getActiveCount(), 1);
    assert.equal(guard.hasSlot('live-2'), true);

    // New transcode can now acquire freed slot cleanly
    const s3 = guard.acquireSlot('live-3', () => killed.push('live-3'), { now: 31_000 });
    assert.equal(s3.granted, true);
    assert.equal(guard.getActiveCount(), 2);
  });
});
