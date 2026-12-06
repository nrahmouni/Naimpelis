import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearWrongChannelQuarantine,
  createCanonicalChannelSeal,
  enforceStrictChannelSelection,
  getWrongChannelQuarantineCount,
  isTrackMatchingChannelSeal,
  quarantineWrongChannelSource,
} from './canonicalChannelSeal.ts';

describe('CanonicalChannelSeal & WrongChannelQuarantine', () => {
  beforeEach(() => {
    clearWrongChannelQuarantine();
  });

  it('strictly isolates multiplex numbers (LaLiga 1 vs LaLiga 2, DAZN 1 vs DAZN 2) and blocks Latam/foreign variants', () => {
    const laliga1Seal = createCanonicalChannelSeal({
      channelId: 'mplus-laliga',
      channelName: 'M+ LaLiga',
    });

    assert.equal(
      isTrackMatchingChannelSeal(laliga1Seal, { label: 'M+ LaLiga FHD', lang: 'ES', sourceUrl: 'https://cdn.es/laliga.m3u8' }),
      true
    );
    assert.equal(
      isTrackMatchingChannelSeal(laliga1Seal, { label: 'Servidor 1', lang: 'ES', sourceUrl: 'https://cdn.es/s1.m3u8' }),
      true
    );
    // Reject wrong multiplex number
    assert.equal(
      isTrackMatchingChannelSeal(laliga1Seal, { label: 'M+ LaLiga 2 HD', lang: 'ES', sourceUrl: 'https://cdn.es/laliga2.m3u8' }),
      false
    );
    assert.equal(
      isTrackMatchingChannelSeal(laliga1Seal, { label: 'M+ LaLiga 3 HD', lang: 'ES', sourceUrl: 'https://cdn.es/laliga3.m3u8' }),
      false
    );
    // Reject different brand
    assert.equal(
      isTrackMatchingChannelSeal(laliga1Seal, { label: 'DAZN LaLiga HD', lang: 'ES', sourceUrl: 'https://cdn.es/dazn.m3u8' }),
      false
    );
    // Reject foreign / Latam variant
    assert.equal(
      isTrackMatchingChannelSeal(laliga1Seal, { label: 'M+ LaLiga LATAM', lang: 'LAT', sourceUrl: 'https://cdn.mx/laliga.m3u8' }),
      false
    );

    const laliga2Seal = createCanonicalChannelSeal({
      channelId: 'mplus-laliga2',
      channelName: 'M+ LaLiga 2',
    });
    assert.equal(
      isTrackMatchingChannelSeal(laliga2Seal, { label: 'Movistar LaLiga 2 FHD', lang: 'ES', sourceUrl: 'https://cdn.es/l2.m3u8' }),
      true
    );
    assert.equal(
      isTrackMatchingChannelSeal(laliga2Seal, { label: 'M+ LaLiga FHD', lang: 'ES', sourceUrl: 'https://cdn.es/l1.m3u8' }),
      false
    );

    const dazn1Seal = createCanonicalChannelSeal({
      channelId: 'dazn-1',
      channelName: 'DAZN 1',
    });
    assert.equal(isTrackMatchingChannelSeal(dazn1Seal, { label: 'DAZN 1 HD', lang: 'ES' }), true);
    assert.equal(isTrackMatchingChannelSeal(dazn1Seal, { label: 'DAZN 2 HD', lang: 'ES' }), false);
    assert.equal(isTrackMatchingChannelSeal(dazn1Seal, { label: 'DAZN F1 HD', lang: 'ES' }), false);
  });

  it('quarantines cross-wired or slate-locked upstreams and enforces strict filtering', () => {
    const seal = createCanonicalChannelSeal({
      channelId: 'dazn-f1',
      channelName: 'DAZN F1',
    });

    const badUrl = 'https://bad-origin.example/live/999.m3u8';
    const goodUrl = 'https://good-origin.example/live/f1.m3u8';

    quarantineWrongChannelSource(seal.canonicalSlug, badUrl, 'slate_waiting');
    assert.equal(getWrongChannelQuarantineCount(), 1);

    const res = enforceStrictChannelSelection(seal, [
      { id: 't-bad', label: 'DAZN F1 Mirror 1', lang: 'ES', sourceUrl: badUrl },
      { id: 't-wrong', label: 'M+ Champions 2', lang: 'ES', sourceUrl: 'https://other.example/ch2.m3u8' },
      { id: 't-good', label: 'DAZN F1 FHD', lang: 'ES', sourceUrl: goodUrl },
    ]);

    assert.equal(res.accepted.length, 1);
    assert.equal(res.accepted[0].id, 't-good');
    assert.equal(res.rejected.length, 2);
    assert.deepEqual(
      res.rejected.map((r) => r.reason),
      ['wrong_channel_quarantined', 'canonical_channel_seal_mismatch']
    );
  });
});
