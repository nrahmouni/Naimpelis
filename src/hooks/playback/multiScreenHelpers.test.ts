import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SECONDARY_STREAMS,
  getPlatformMaxMultiScreens,
  removeSecondaryStreamAt,
  upsertSecondaryStreamList,
} from './multiScreenHelpers.ts';
import type { SecondaryStreamState } from '../../types.ts';

function makeSecondary(id: string): SecondaryStreamState {
  return {
    id,
    url: `https://cdn.example/${id}.m3u8`,
    rawSourceUrl: `https://cdn.example/${id}.m3u8`,
    title: `Match ${id}`,
    mode: 'hls',
    layout: 'split',
    status: 'ready',
  };
}

describe('multiScreenHelpers', () => {
  it('exposes max secondary streams (3 secondary = 4 total) and computes platform limit cleanly', () => {
    assert.equal(MAX_SECONDARY_STREAMS, 3);
    assert.equal(getPlatformMaxMultiScreens(), 4);
  });

  it('upserts secondary screens up to MAX_SECONDARY_STREAMS, deduplicates, and removes cleanly', () => {
    let list: SecondaryStreamState[] = [];
    const r1 = upsertSecondaryStreamList(list, makeSecondary('s1'));
    list = r1.list;
    assert.equal(list.length, 1);
    assert.equal(r1.assignedSlot, 1);
    assert.equal(r1.duplicateFound, false);

    const dup = upsertSecondaryStreamList(list, makeSecondary('s1'));
    list = dup.list;
    assert.equal(list.length, 1);
    assert.equal(dup.duplicateFound, true);

    list = upsertSecondaryStreamList(list, makeSecondary('s2')).list;
    list = upsertSecondaryStreamList(list, makeSecondary('s3')).list;
    assert.equal(list.length, 3);
    assert.ok(list.every((item) => item.layout === 'split'));

    list = upsertSecondaryStreamList(list, makeSecondary('s4')).list;
    assert.equal(list.length, 3);
    assert.equal(list[2].id, 's4');

    const removed = removeSecondaryStreamAt(list, 0, 2);
    assert.equal(removed.list.length, 2);
    assert.equal(removed.nextAudioSlot, 1);
  });
});
