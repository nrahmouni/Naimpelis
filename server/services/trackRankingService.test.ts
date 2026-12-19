import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import type { TrackRecord } from '../extractors/httpHelpers.ts';
import { rankCandidateTracks } from './trackRankingService.ts';

describe('trackRankingService Movidy & HLS priority', () => {
  it('places Movidy Castellano ahead of Xtream 4K MP4 and sinks web embeds below native tracks', () => {
    const candidates: TrackRecord[] = [
      {
        id: 'embed-1',
        label: 'VidRock 1080p',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://vidrock.net/embed/1',
        resolverType: 'web_embed',
      },
      {
        id: 'provider-shark-4k',
        label: 'Shark Pro · 4K UHD',
        lang: 'ES',
        quality: '4K UHD',
        sourceUrl: '/api/providers/vod/shark-pro/555.mp4',
        resolverType: 'direct_mp4',
      },
      {
        id: 'movidy-1',
        label: 'Movidy · Castellano · HD',
        lang: 'ES',
        quality: '720p',
        sourceUrl: 'https://movidy.example/hls/master.m3u8',
        resolverType: 'direct_hls',
      },
      {
        id: 'gnula-1',
        label: 'Gnula · Castellano · HD',
        lang: 'ES',
        quality: '720p',
        sourceUrl: 'https://gnula.example/hls/master.m3u8',
        resolverType: 'direct_hls',
      },
    ];

    const { orderedTracks } = rankCandidateTracks({
      allDiscovered: candidates,
      preferLang: 'ES',
      isVestLink: false,
      hasExplicitMovidyUrl: false,
      hasExplicitGnulaUrl: false,
      healthMap: {},
    });

    assert.deepEqual(
      orderedTracks.map((t) => t.id),
      ['movidy-1', 'gnula-1', 'provider-shark-4k', 'embed-1']
    );
  });

  it('prefers direct MP4 over MKV remux containers when both come from providers', () => {
    const candidates: TrackRecord[] = [
      {
        id: 'provider-mkv',
        label: 'Shark Pro · 4K MKV',
        lang: 'ES',
        quality: '4K UHD',
        sourceUrl: '/api/providers/vod/shark-pro/101.mkv',
        resolverType: 'direct_mp4',
      },
      {
        id: 'provider-mp4',
        label: 'Octopus · 1080p MP4',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/vod/octopus/102.mp4',
        resolverType: 'direct_mp4',
      },
    ];

    const { orderedTracks } = rankCandidateTracks({
      allDiscovered: candidates,
      preferLang: 'ES',
      isVestLink: false,
      hasExplicitMovidyUrl: false,
      hasExplicitGnulaUrl: false,
      healthMap: {},
    });

    assert.equal(orderedTracks[0].id, 'provider-mp4');
    assert.equal(orderedTracks[1].id, 'provider-mkv');
  });

  it('strictly prioritizes SeriesMetro, Movidy, Gnula, and Bingetrix ahead of clicked/warm Xtream providers', () => {
    const candidates: TrackRecord[] = [
      {
        id: 'provider-clicked-es',
        label: 'Servidor Directo · Castellano',
        lang: 'ES',
        quality: '1080p FHD',
        sourceUrl: '/api/providers/series-stream/belix/999.mp4',
        resolvedStreamUrl: '/api/providers/series-stream/belix/999.mp4',
        resolverType: 'direct_mp4',
      },
      {
        id: 'provider-belix-mkv',
        label: 'Belix TV · HD · MKV · 1x07',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/series-stream/belix/1000.mkv',
        resolvedStreamUrl: '/api/providers/series-stream/belix/1000.mkv',
        resolverType: 'direct_mp4',
      },
      {
        id: 'bingetrix-hls-1',
        label: 'Bingetrix · Castellano 1080p',
        lang: 'ES',
        quality: '1080p HLS',
        sourceUrl: 'https://bingetrix.sc/watch/tv/1/1/7',
        resolvedStreamUrl: '/api/hls-proxy?url=https%3A%2F%2Fcdn.example%2Fb.m3u8',
        resolverType: 'direct_hls',
      },
      {
        id: 'gnula-1',
        label: 'GnulaHD · Castellano · 1080p',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://gnula.example/embed/1',
        resolvedStreamUrl: '/api/hls-proxy?url=https%3A%2F%2Fcdn.example%2Fg.m3u8',
        resolverType: 'direct_hls',
      },
      {
        id: 'movidy-1',
        label: 'Movidy · Castellano · 1080p',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://movidy.work/ver/nocturno',
        resolverType: 'movidy_embed',
      },
      {
        id: 'seriesmetro-1',
        label: 'SeriesMetro · Castellano · Fastream',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://fastream.example/e/1',
        resolverType: 'vidhide_hls',
      },
    ];

    const { orderedTracks } = rankCandidateTracks({
      allDiscovered: candidates,
      preferLang: 'ES',
      isVestLink: false,
      hasExplicitMovidyUrl: false,
      hasExplicitGnulaUrl: false,
      healthMap: {},
    });

    const ids = orderedTracks.map((t) => t.id);
    assert.deepEqual(ids.slice(0, 4), ['movidy-1', 'seriesmetro-1', 'gnula-1', 'bingetrix-hls-1']);
    assert.equal(ids[4], 'provider-clicked-es');
    assert.equal(ids[5], 'provider-belix-mkv');
  });

  it('ranks foreign/unknown OTHER provider tracks strictly below EN and ES', () => {
    const candidates: TrackRecord[] = [
      {
        id: 'provider-other-4k',
        label: 'VOD 4K · AR/FR',
        lang: 'OTHER',
        quality: '4K UHD',
        sourceUrl: '/api/providers/series-stream/vod-4k/888.mp4',
        resolverType: 'direct_mp4',
      },
      {
        id: 'provider-en-hd',
        label: 'Shark Pro · English',
        lang: 'EN',
        quality: '1080p',
        sourceUrl: '/api/providers/series-stream/shark-pro/889.mp4',
        resolverType: 'direct_mp4',
      },
      {
        id: 'provider-es-hd',
        label: 'Belix · Castellano',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/series-stream/belix/890.mp4',
        resolverType: 'direct_mp4',
      },
    ];

    const { orderedTracks } = rankCandidateTracks({
      allDiscovered: candidates,
      preferLang: 'ES',
      isVestLink: false,
      hasExplicitMovidyUrl: false,
      hasExplicitGnulaUrl: false,
      healthMap: {},
    });

    assert.deepEqual(
      orderedTracks.map((t) => t.id),
      ['provider-es-hd', 'provider-en-hd', 'provider-other-4k']
    );
  });
});
