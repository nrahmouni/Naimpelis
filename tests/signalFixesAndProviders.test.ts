import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROVIDERS } from '../src/config/defaultProviders.ts';
import { DEFAULT_PROVIDER_SUMMARIES } from '../src/config/publicProviderSummaries.ts';
import { parseTrackQualityScore } from '../src/components/player/trackLabelUtils.ts';
import { rankVerifiedSignals } from '../server/services/signalQualityEngine.ts';
import {
  PROVIDER_RELIABILITY_SCORE,
  scorePriorityLiveTrack,
} from '../server/services/providers/xtreamSignalSelector.ts';

describe('401/404 provider cleanup & signal quality ranking fixes', () => {
  it('excludes all removed 401/404 providers and keeps only the 6 active providers', () => {
    const activeIds = DEFAULT_PROVIDERS.map((p) => p.id);
    assert.deepEqual(activeIds, [
      'shark-pro',
      'vod-4k',
      '24tv',
      'octopus-tv',
      'ultra-vip',
      'sult-vo',
    ]);
    assert.deepEqual(
      DEFAULT_PROVIDER_SUMMARIES.map((s) => s.id),
      activeIds
    );
    for (const deadId of ['2m2h', '2m2h-alt', 'dana-4k-pro', 'active-cdns', 'adtupac']) {
      assert.equal(activeIds.includes(deadId), false);
      assert.equal(Object.hasOwn(PROVIDER_RELIABILITY_SCORE, deadId), false);
    }

    const shark = DEFAULT_PROVIDERS.find((p) => p.id === 'shark-pro')!;
    assert.equal(
      shark.accounts.some((a) => a.username === '8996754342'),
      false,
      'Belix-reserved account must not appear in Shark Pro rotation'
    );
    const sultVo = DEFAULT_PROVIDERS.find((p) => p.id === 'sult-vo')!;
    assert.equal(
      sultVo.accounts.some((a) => a.username === '4453758394245202'),
      false,
      'Dead 404 Sult-Vo account must be removed'
    );
  });

  it('does not misclassify VOD 4K provider labels as 4K UHD when quality is 1080p, 720p, or HD', () => {
    assert.equal(parseTrackQualityScore('1080p', 'VOD 4K · 1080p FHD'), 300);
    assert.equal(parseTrackQualityScore('720p', 'VOD 4K · 720p HD'), 200);
    assert.equal(parseTrackQualityScore('HD', 'VOD 4K · HD'), 160);
    assert.equal(parseTrackQualityScore('1080p', 'Telecinco · VOD 4K · 1080p FHD'), 300);
    assert.equal(parseTrackQualityScore('4K', 'Ultra VIP · 4K UHD'), 400);
    assert.equal(parseTrackQualityScore(undefined, 'Canal · 4K UHD'), 400);
  });

  it('ranks browser MSE-compatible H.264+AAC signals strictly ahead of HEVC/10-bit/E-AC3 signals', () => {
    const ranked = rankVerifiedSignals([
      {
        id: 'ultra-vip-hevc-4k',
        langVerified: true,
        mseIncompatible: true,
        videoCodec: 'hevc',
        audioCodec: 'eac3',
        qualityScore: 216,
        height: 2160,
        macroblockErrors: 0,
        signalLatencyMs: 250,
      },
      {
        id: 'belix-h264-1080p',
        langVerified: true,
        mseIncompatible: false,
        videoCodec: 'h264',
        audioCodec: 'aac',
        qualityScore: 1080,
        height: 1080,
        macroblockErrors: 0,
        signalLatencyMs: 420,
      },
    ]);

    assert.equal(ranked[0].id, 'belix-h264-1080p');
    assert.equal(ranked[1].id, 'ultra-vip-hevc-4k');
  });

  it('penalizes HEVC/RAW Xtream channels below clean H.264 channels during injection', () => {
    const h264Score = scorePriorityLiveTrack({
      name: 'ES| ANTENA 3 FHD',
      categoryName: 'España HD',
      langTag: 'ES',
      qualityLabel: '1080p',
      providerScore: 200,
      freeSlots: 1,
    });
    const hevcScore = scorePriorityLiveTrack({
      name: 'ES: ANTENA 3 4K UHD HEVC',
      categoryName: 'España 4K',
      langTag: 'ES',
      qualityLabel: '4K',
      providerScore: 195,
      freeSlots: 1,
    });
    assert.ok(h264Score > hevcScore);
  });
});
