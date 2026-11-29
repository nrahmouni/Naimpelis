import { describe, it } from 'node:test';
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
});
