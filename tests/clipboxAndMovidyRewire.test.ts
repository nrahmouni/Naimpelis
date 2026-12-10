import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PROVIDERS } from '../server/config/defaultProviders.ts';
import { DEFAULT_PROVIDER_SUMMARIES } from '../src/config/defaultProviders';
import { extractMovidyTracksFromHtml } from '../server/extractors/bingetrixHelpers/movidyScraper.ts';

const clipboxMocks = vi.hoisted(() => ({
  extractClipboxDirectStreams: vi.fn(),
  extractVidRockHlsTracks: vi.fn(),
  findMovidyUrlByTitle: vi.fn(),
  extractMovidyPageTracks: vi.fn(),
  resolveMovidyEmbedTrack: vi.fn(),
  findBestWarmProviderStreams: vi.fn(),
  searchAggregatedSubtitles: vi.fn(),
  fetchTmdbJson: vi.fn(),
  streamingFetch: vi.fn(),
}));

vi.mock('../server/extractors/clipboxDirectExtractor.ts', () => ({
  extractClipboxDirectStreams: clipboxMocks.extractClipboxDirectStreams,
}));

vi.mock('../server/extractors/bingetrixMovidy.ts', () => ({
  extractVidRockHlsTracks: clipboxMocks.extractVidRockHlsTracks,
  findMovidyUrlByTitle: clipboxMocks.findMovidyUrlByTitle,
  extractMovidyPageTracks: clipboxMocks.extractMovidyPageTracks,
  resolveMovidyEmbedTrack: clipboxMocks.resolveMovidyEmbedTrack,
}));

vi.mock('../server/services/providers/xtreamMultiProviderService.ts', () => ({
  findBestWarmProviderStreams: clipboxMocks.findBestWarmProviderStreams,
}));

vi.mock('../server/services/subtitleAggregator.ts', () => ({
  buildSubtitleProxyUrl: (u: string) => `/api/subtitles/proxy?url=${encodeURIComponent(u)}`,
  searchAggregatedSubtitles: clipboxMocks.searchAggregatedSubtitles,
}));

vi.mock('../server/services/tmdbService.ts', () => ({
  buildTmdbImageUrl: (p: string) => `https://image.tmdb.org/t/p/w500${p}`,
  fetchTmdbJson: clipboxMocks.fetchTmdbJson,
}));

vi.mock('../server/utils/tlsFetch.ts', () => ({
  streamingFetch: clipboxMocks.streamingFetch,
}));

import { resolveClipboxTitleStreams } from '../server/services/clipbox/clipboxCatalogService.ts';

describe('ClipBox & Movidy Rewire Verification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clipboxMocks.streamingFetch.mockResolvedValue({ ok: false, status: 404, json: async () => null });
    clipboxMocks.searchAggregatedSubtitles.mockResolvedValue([]);
    clipboxMocks.extractVidRockHlsTracks.mockResolvedValue([]);
  });

  it('isolates Movidy season & episode HTML so wrong episodes never leak across seasons', () => {
    const html = `
      <div id="eps">
        <ul data-temp="1">
          <li data-num="1">
            <span>1x01 Piloto</span>
            <li class="play-url" data-url="https://nupload.my/v/s1e1-lat"><span>Latino</span></li>
          </li>
          <li data-num="3">
            <span>1x03 T1E3</span>
            <li class="play-url" data-url="https://nupload.my/v/s1e3-es"><span>Castellano</span></li>
          </li>
        </ul>
        <ul data-temp="2">
          <li data-num="1">
            <span>2x01 Regreso</span>
            <li class="play-url" data-url="https://nupload.my/v/s2e1-lat"><span>Latino</span></li>
          </li>
          <li data-num="3">
            <span>2x03 El Desenlace</span>
            <li class="play-url" data-url="https://nupload.my/v/s2e3-vose"><span>Subtitulado VOSE</span></li>
            <li class="play-url" data-url="https://nupload.my/v/s2e3-lat"><span>Latino</span></li>
            <li class="play-url" data-url="https://nupload.my/v/s2e3-es"><span>Castellano</span></li>
          </li>
        </ul>
      </div>
    `;

    const tracks = extractMovidyTracksFromHtml(html, 'mi-serie', { season: 2, episode: 3 });
    expect(tracks).toHaveLength(3);
    expect(tracks.map((t) => t.sourceUrl)).toEqual([
      'https://nupload.my/v/s2e3-es',
      'https://nupload.my/v/s2e3-lat',
      'https://nupload.my/v/s2e3-vose',
    ]);
    // Ordered ES -> LAT -> VOSE and strictly excludes S1 or S2E1 URLs
    expect(tracks.map((t) => t.lang)).toEqual(['ES', 'LAT', 'VOSE']);
    expect(tracks.some((t) => t.sourceUrl.includes('s1e'))).toBe(false);
    expect(tracks.some((t) => t.sourceUrl.includes('s2e1'))).toBe(false);
  });

  it('prioritizes Castellano (ES) and 4K VIP tracks ahead of English/VOSE in resolveClipboxTitleStreams', async () => {
    clipboxMocks.extractClipboxDirectStreams.mockResolvedValue({
      tracks: [
        {
          id: 'vidlink-en-4k',
          label: 'ClipBox Direct English 4K',
          lang: 'EN',
          quality: '4K UHD',
          resolverType: 'direct_hls',
          resolvedStreamUrl: '/api/proxy/hls?url=en4k',
        },
      ],
      subtitles: [],
    });
    clipboxMocks.findBestWarmProviderStreams.mockResolvedValue([
      {
        id: 'vip-lat-1080',
        label: 'Latino 1080p · Shark Pro',
        lang: 'LAT',
        quality: '1080p',
        resolverType: 'direct_mp4',
        resolvedStreamUrl: '/api/providers/vod/shark-pro/100.mp4',
      },
      {
        id: 'vip-es-4k',
        label: 'Castellano 4K UHD · VOD 4K',
        lang: 'ES',
        quality: '4K UHD',
        resolverType: 'direct_mp4',
        resolvedStreamUrl: '/api/providers/vod/vod-4k/200.mp4',
      },
    ]);
    clipboxMocks.findMovidyUrlByTitle.mockResolvedValue('https://movidy.work/ver/prueba/');
    clipboxMocks.extractMovidyPageTracks.mockResolvedValue([
      {
        id: 'mv-es-1080',
        label: 'Castellano HD · Movidy',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://nupload.my/v/demo-es',
        resolverType: 'movidy_embed',
      },
    ]);
    clipboxMocks.resolveMovidyEmbedTrack.mockResolvedValue({
      mode: 'hls',
      rawM3u8: 'https://cdn.example/master.m3u8',
      proxyUrl: '/api/proxy/hls?url=demo-es',
    });

    const result = await resolveClipboxTitleStreams({
      title: 'Prueba Rewire',
      mediaType: 'movie',
      tmdbId: 550,
    });

    expect(result.tracks.length).toBeGreaterThanOrEqual(4);
    const ids = result.tracks.map((t) => t.id);
    expect(ids[0]).toBe('vip-es-4k');
    expect(result.tracks[0].lang).toBe('ES');
    expect(result.tracks[0].quality).toBe('4K UHD');
    expect(ids.indexOf('mv-es-1080')).toBeLessThan(ids.indexOf('vip-lat-1080'));
    expect(ids.indexOf('vip-lat-1080')).toBeLessThan(ids.indexOf('vidlink-en-4k'));
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('17518770');
    expect(serialized).not.toContain('vod4k.cc');
  });

  it('never leaks Xtream credentials or upstream hostnames in public provider summaries', () => {
    const serialized = JSON.stringify(DEFAULT_PROVIDER_SUMMARIES);
    for (const provider of DEFAULT_PROVIDERS) {
      expect(serialized).not.toContain(provider.baseUrl);
      const host = new URL(provider.baseUrl).hostname;
      expect(serialized).not.toContain(host);
      for (const acc of provider.accounts) {
        expect(serialized).not.toContain(acc.username);
        expect(serialized).not.toContain(acc.password);
      }
    }
  });
});
