import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { videoTranscodeGuard } from './videoTranscodeGuard.ts';

describe('videoTranscodeGuard', () => {
  it('acquires, deduplicates, and evicts oldest slot when max concurrent slots are exceeded', () => {
    const evicted: string[] = [];
    const ids = ['tx-test-1', 'tx-test-2', 'tx-test-3', 'tx-test-4', 'tx-test-5'];

    for (const id of ids) {
      videoTranscodeGuard.releaseSlot(id);
    }

    assert.equal(videoTranscodeGuard.acquireSlot('tx-test-1', () => evicted.push('tx-test-1')).granted, true);
    assert.equal(videoTranscodeGuard.acquireSlot('tx-test-2', () => evicted.push('tx-test-2')).granted, true);
    assert.equal(videoTranscodeGuard.acquireSlot('tx-test-3', () => evicted.push('tx-test-3')).granted, true);
    assert.equal(videoTranscodeGuard.acquireSlot('tx-test-4', () => evicted.push('tx-test-4')).granted, true);
    assert.equal(videoTranscodeGuard.getActiveCount(), 4);

    // Updating an existing slot must keep count at 4
    videoTranscodeGuard.touchSlot('tx-test-1', Date.now() + 50);
    assert.equal(videoTranscodeGuard.acquireSlot('tx-test-5', () => evicted.push('tx-test-5')).granted, true);
    assert.equal(videoTranscodeGuard.getActiveCount(), 4);
    assert.equal(evicted.length, 1);
    assert.equal(evicted[0], 'tx-test-2');

    for (const id of ids) {
      videoTranscodeGuard.releaseSlot(id);
    }
    assert.equal(videoTranscodeGuard.getActiveCount(), 0);
  });

  it('evicts stale inactive slots during sweepStale', () => {
    const killed: string[] = [];
    videoTranscodeGuard.acquireSlot('live-stale-1', () => killed.push('live-stale-1'));
    const futureNow = Date.now() + 120_000;
    videoTranscodeGuard.sweepStale(futureNow);
    assert.deepEqual(killed, ['live-stale-1']);
    assert.equal(videoTranscodeGuard.getActiveCount(), 0);
  });
});
