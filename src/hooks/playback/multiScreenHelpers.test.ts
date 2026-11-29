import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DESKTOP_MAX_MULTI_SCREENS,
  MOBILE_MAX_MULTI_SCREENS,
  getMaxSecondaryStreams,
  getPlatformMaxMultiScreens,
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
  it('enforces 2x screens on mobile and 4x screens on desktop', () => {
    assert.equal(getPlatformMaxMultiScreens(390, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)'), MOBILE_MAX_MULTI_SCREENS);
    assert.equal(getPlatformMaxMultiScreens(1440, 'Mozilla/5.0 (Macintosh; Intel Mac OS X)'), DESKTOP_MAX_MULTI_SCREENS);
    assert.equal(getMaxSecondaryStreams(2), 1);
    assert.equal(getMaxSecondaryStreams(4), 3);
  });

  it('caps secondary slots at 1 on mobile (2 total screens) and 3 on desktop (4 total screens)', () => {
    let mobileList: SecondaryStreamState[] = [];
    mobileList = upsertSecondaryStreamList(mobileList, makeSecondary('s1'), { maxTotalScreens: 2 }).list;
    assert.equal(mobileList.length, 1);
    mobileList = upsertSecondaryStreamList(mobileList, makeSecondary('s2'), { maxTotalScreens: 2 }).list;
    assert.equal(mobileList.length, 1);
    assert.equal(mobileList[0].id, 's2');

    let desktopList: SecondaryStreamState[] = [];
    desktopList = upsertSecondaryStreamList(desktopList, makeSecondary('d1'), { maxTotalScreens: 4 }).list;
    desktopList = upsertSecondaryStreamList(desktopList, makeSecondary('d2'), { maxTotalScreens: 4 }).list;
    desktopList = upsertSecondaryStreamList(desktopList, makeSecondary('d3'), { maxTotalScreens: 4 }).list;
    assert.equal(desktopList.length, 3);
    desktopList = upsertSecondaryStreamList(desktopList, makeSecondary('d4'), { maxTotalScreens: 4 }).list;
    assert.equal(desktopList.length, 3);
    assert.equal(desktopList[2].id, 'd4');
  });
});
