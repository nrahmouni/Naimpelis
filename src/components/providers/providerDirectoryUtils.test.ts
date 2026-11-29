import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SpanishTdtChannel } from '../../types.ts';
import {
  filterChinaSportChannels,
  getChinaSportRegionLabel,
  sortByQualityOrCastellano,
} from './providerDirectoryUtils.ts';

describe('providerDirectoryUtils pure helpers', () => {
  const sampleChannels: SpanishTdtChannel[] = [
    {
      id: 'live-hk-now-sports',
      dial: 870,
      name: 'Now TV (Now Sports)',
      shortMark: 'NOWSP',
      brandTone: '#EA580C',
      network: 'Hong Kong · FHD',
      category: 'hk_tw_sports',
      quality: '1080p FHD',
      description: 'LaLiga y Champions League HK',
      countryCode: 'HK',
      channels: [],
    },
    {
      id: 'live-tw-elta-1',
      dial: 871,
      name: 'ELTA Sports 1',
      shortMark: 'ELTA1',
      brandTone: '#0284C7',
      network: 'Taiwán · 1080p',
      category: 'hk_tw_sports',
      quality: '1080p FHD',
      description: 'LaLiga y Champions League TW',
      countryCode: 'TW',
      channels: [],
    },
    {
      id: 'cn-cctv5',
      dial: 872,
      name: 'CCTV-5 体育',
      shortMark: 'CCTV5',
      brandTone: '#DC2626',
      network: 'China · HD',
      category: 'china_football',
      quality: 'HD',
      description: 'Deportes China',
      countryCode: 'CN',
      channels: [],
    },
  ];

  it('filters CHINA SPORT channels by region and search query cleanly', () => {
    assert.equal(filterChinaSportChannels(sampleChannels, 'ALL', '').length, 3);
    assert.deepEqual(
      filterChinaSportChannels(sampleChannels, 'HK', '').map((c) => c.id),
      ['live-hk-now-sports']
    );
    assert.deepEqual(
      filterChinaSportChannels(sampleChannels, 'TW', 'elta').map((c) => c.id),
      ['live-tw-elta-1']
    );
    assert.deepEqual(
      filterChinaSportChannels(sampleChannels, 'CN', 'cctv').map((c) => c.id),
      ['cn-cctv5']
    );
  });

  it('formats China Sport region badges in Spanish', () => {
    assert.equal(getChinaSportRegionLabel('HK'), 'Hong Kong');
    assert.equal(getChinaSportRegionLabel('TW'), 'Taiwán');
    assert.equal(getChinaSportRegionLabel('CN'), 'China (中文)');
  });

  it('sorts provider items by Castellano priority or 4K/1080p quality', () => {
    const items = [
      { name: 'Dune Latino 4K UHD', categoryName: 'LAT | Cine 4K' },
      { name: 'Dune Castellano HD', categoryName: 'ES | Cine Castellano' },
      { name: 'Dune Castellano 1080p', categoryName: 'ES | Cine Castellano' },
    ];
    const byCastellano = sortByQualityOrCastellano(items, 'castellano');
    assert.equal(byCastellano[0].name, 'Dune Castellano 1080p');
    assert.equal(byCastellano[1].name, 'Dune Castellano HD');
    assert.equal(byCastellano[2].name, 'Dune Latino 4K UHD');

    const byQuality = sortByQualityOrCastellano(items, 'quality');
    assert.equal(byQuality[0].name, 'Dune Latino 4K UHD');
  });
});
