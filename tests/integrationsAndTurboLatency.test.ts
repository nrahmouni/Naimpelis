import { describe, expect, it } from 'vitest';
import { parseMovidyCardsFromHtml } from '../server/extractors/bingetrixHelpers/movidyScraper.ts';
import { parseSeriesMetroEpisodeOptions } from '../server/extractors/spanishSeriesExtractor.ts';
import { extractValidTmdbId } from '../src/shared/universalSearch.ts';
import { extractDistinguishingTrackName } from '../src/components/player/trackLabelUtils.ts';
import { IntelligentStreamingRouter } from '../server/services/turboTransportRouter.ts';
import type { TurboRoute } from '../server/services/turboStreamRouting.ts';

describe('VOD integration recovery & Turbo latency routing', () => {
  it('parses Movidy search cards when item-title wraps span with whitespace/newlines', () => {
    const html = `
      <div class="item">
        <a href="/ver/in-time-2011/">
          <img src="/uploads/in-time.jpg" alt="In Time" />
          <h3 class="item-title">
            <span>In Time (El precio del mañana)</span>
          </h3>
          <span class="year">2011</span>
        </a>
      </div>
    `;
    const cards = parseMovidyCardsFromHtml(html, 'https://movidy.work');
    expect(cards.length).toBeGreaterThan(0);
    expect(cards[0].title).toContain('In Time');
    expect(cards[0].movidyUrl).toBe('https://movidy.work/ver/in-time-2011/');
    expect(cards[0].year).toBe('2011');
  });

  it('parses SeriesMetro episode options across aa-tbs-video and TPlayerNv templates', () => {
    const html = `
      <ul class="aa-tbs-video">
        <li><a href="#options-1">Castellano - StreamWish</a></li>
        <li><a href="#options-2">Latino - VidHide</a></li>
      </ul>
      <div id="options-1"><iframe data-src="https://www3.seriesmetro.net/?trembed=0&trid=123&trtype=2"></iframe></div>
      <div id="options-2"><iframe src="https://vidhidevip.com/e/abc123"></iframe></div>
    `;
    const opts = parseSeriesMetroEpisodeOptions(html);
    expect(opts).toHaveLength(2);
    expect(opts[0].lang).toBe('ES');
    expect(opts[1].lang).toBe('LAT');
  });

  it('extractValidTmdbId accepts genuine TMDB IDs and rejects provider/Movidy/Gnula IDs', () => {
    expect(extractValidTmdbId({ tmdbId: 49530, id: 'movidy-in-time-2011' })).toBe(49530);
    expect(extractValidTmdbId({ id: 'tv-1396' })).toBe(1396);
    expect(extractValidTmdbId({ id: 'es-all-movie-49530' })).toBe(49530);
    expect(extractValidTmdbId({ id: '49530' })).toBe(49530);
    expect(extractValidTmdbId({ id: 'prov-tv-vod-4k-12345' })).toBe(0);
    expect(extractValidTmdbId({ id: 'movidy-in-time-2011' })).toBe(0);
    expect(extractValidTmdbId({ id: 'gnula-23757' })).toBe(0);
  });

  it('preserves recognizable integration and server names in VodSignalSwitcher labels', () => {
    expect(
      extractDistinguishingTrackName(
        { label: 'Movidy · StreamWish (Castellano)', host: 'streamwish' },
        0
      )
    ).toContain('Movidy');
    expect(
      extractDistinguishingTrackName(
        { label: 'GnulaHD · VidHide (Latino)', host: 'vidhide' },
        1
      )
    ).toContain('GnulaHD');
    expect(
      extractDistinguishingTrackName(
        { label: 'SeriesMetro · FileLions (Castellano)', host: 'filelions' },
        2
      )
    ).toContain('SeriesMetro');
    expect(
      extractDistinguishingTrackName(
        { label: 'BingeTrix · VidBuzz (English)', host: 'vidbuzz' },
        3
      )
    ).toContain('BingeTrix');
  });

  it('auto-demotes slow Turbo routes (EWMA > 2800ms) back to node-legacy while keeping fast routes on Turbo', () => {
    const router = new IntelligentStreamingRouter();
    const slowRoute: TurboRoute = {
      id: 'route-slow-36',
      kind: 'live-hls',
      sourceUrl: 'https://cdn.example.com/slow/master.m3u8',
      gatewayPath: '/m3u-stream/live/u/p/36.m3u8',
      audience: 'public-authorized',
    };
    const fastRoute: TurboRoute = {
      id: 'route-fast-1',
      kind: 'live-hls',
      sourceUrl: 'https://cdn.example.com/fast/master.m3u8',
      gatewayPath: '/m3u-stream/live/u/p/1.m3u8',
      audience: 'public-authorized',
    };

    const now = Date.now();
    for (let i = 0; i < 3; i++) {
      router.recordOutcome(slowRoute.id, true, 6100, now + i * 100);
      router.recordOutcome(fastRoute.id, true, 480, now + i * 100);
    }

    const slowDecision = router.evaluate(
      {
        enabled: true,
        edgeEnabled: true,
        format: 'hls',
        method: 'GET',
        excluded: false,
        requiresLegacy: false,
        rangeHeader: '',
        userAgent: 'Mozilla/5.0',
        route: slowRoute,
        isCooling: false,
        activeInFlight: 0,
        maxInFlight: 20,
        sourceUrl: slowRoute.sourceUrl,
      },
      now + 500
    );
    expect(slowDecision.target).toBe('node-legacy');
    expect(slowDecision.reason).toBe('degradedRoute');

    const fastDecision = router.evaluate(
      {
        enabled: true,
        edgeEnabled: true,
        format: 'hls',
        method: 'GET',
        excluded: false,
        requiresLegacy: false,
        rangeHeader: '',
        userAgent: 'Mozilla/5.0',
        route: fastRoute,
        isCooling: false,
        activeInFlight: 0,
        maxInFlight: 20,
        sourceUrl: fastRoute.sourceUrl,
      },
      now + 500
    );
    expect(fastDecision.target).toBe('turbo-edge');
    expect(fastDecision.reason).toBe('approved');
  });
});
