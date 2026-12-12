import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  buildFormattedFootballSignals,
  formatFootballSignalInfo,
  getSignalLangTabs,
} from './footballSignalFormatter';
import type { StreamTrack } from '../../types';

test('formatFootballSignalInfo cleans noisy prefixes and extracts quality + server metadata', () => {
  const res = formatFootballSignalInfo(
    { label: 'DZ| DAZN LALIGA F (ES) · Ultra VIP', lang: 'ES', quality: '1080p' },
    'es'
  );
  assert.equal(res.title, 'DAZN LALIGA');
  assert.equal(res.meta, 'ES · 1080p · Ultra VIP');
  assert.equal(res.badgeText, 'ES · 1080p');
  assert.equal(res.filterGroup, 'ES');
});

test('buildFormattedFootballSignals differentiates duplicate Hong Kong feeds cleanly', () => {
  const tracks: Array<{ ch: StreamTrack; idx: number }> = [
    {
      idx: 0,
      ch: {
        id: 'hk-1',
        label: 'beIN SPORTS Hong Kong · 4K U',
        lang: 'HK',
        quality: '4K',
        sourceUrl: 'http://example.com/1',
        resolverType: 'tdt_hls',
      },
    },
    {
      idx: 1,
      ch: {
        id: 'hk-2',
        label: 'beIN SPORTS Hong Kong · 4K U',
        lang: 'HK',
        quality: '4K',
        sourceUrl: 'http://example.com/2',
        resolverType: 'tdt_hls',
      },
    },
  ];
  const formatted = buildFormattedFootballSignals(tracks, 'es');
  assert.equal(formatted[0].displayTitle, 'beIN SPORTS Hong Kong #1');
  assert.equal(formatted[1].displayTitle, 'beIN SPORTS Hong Kong #2');
  assert.equal(formatted[0].info.filterGroup, 'HK_TW');
});

test('getSignalLangTabs returns distinct languages in canonical order', () => {
  const tracks: Array<{ ch: StreamTrack; idx: number }> = [
    { idx: 0, ch: { id: '1', label: '中文直播 · CCTV-5', lang: 'ZH', sourceUrl: 'a', resolverType: 'tdt_hls' } },
    { idx: 1, ch: { id: '2', label: 'US| ESPN 4K', lang: 'EN', sourceUrl: 'b', resolverType: 'tdt_hls' } },
    { idx: 2, ch: { id: '3', label: 'DAZN LaLiga Directo', lang: 'ES', sourceUrl: 'c', resolverType: 'tdt_hls' } },
    { idx: 3, ch: { id: '4', label: 'beIN SPORTS CONNECT Hong Kong', lang: 'HK', sourceUrl: 'd', resolverType: 'tdt_hls' } },
  ];
  const formatted = buildFormattedFootballSignals(tracks, 'es');
  assert.deepEqual(getSignalLangTabs(formatted), ['ES', 'EN', 'HK_TW', 'ZH']);
});
