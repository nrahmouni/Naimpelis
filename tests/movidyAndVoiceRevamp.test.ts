import { describe, expect, it } from 'vitest';
import {
  extractMovidyTracksFromHtml,
  verifyMovidyMetaMatch,
} from '../server/extractors/bingetrixMovidy.ts';
import { unpackByseToHls } from '../server/extractors/vidhideEmbed69.ts';

describe('Movidy TV show support & Byse integration', () => {
  it('allows TV shows in verifyMovidyMetaMatch without demanding single director match', () => {
    const tvMeta = {
      isTvShow: true,
      cleanTitle: 'Juego de tronos',
      year: '2011',
      durationText: '55min',
      director: 'Vince Gilligan', // mismatched placeholder director on Movidy
    };
    const check = verifyMovidyMetaMatch(tvMeta, {
      titleHints: ['Juego de tronos', 'Game of Thrones'],
      expectedYear: '2011',
      expectedDirector: 'David Benioff',
      expectedMediaType: 'tv',
    });
    expect(check.ok).toBe(true);
  });

  it('filters out data-url="Array" cleanly in extractMovidyTracksFromHtml', () => {
    const htmlSnippet = `
      <div class="ep-players">
        <span class="open play-url" data-url="Array">Latino</span>
        <span class="open play-url" data-url="Array">Castellano</span>
        <span class="open play-url" data-url="aHR0cHM6Ly9leGFtcGxlLmNvbS9lbWJlZC90ZXN0">Castellano</span>
      </div>
    `;
    const tracks = extractMovidyTracksFromHtml(htmlSnippet, 'got');
    expect(tracks.length).toBe(1);
    expect(tracks[0].sourceUrl).toBe('aHR0cHM6Ly9leGFtcGxlLmNvbS9lbWJlZC90ZXN0');
    expect(tracks[0].lang).toBe('ES');
  });

  it('exports unpackByseToHls and validates invalid input safely', async () => {
    expect(typeof unpackByseToHls).toBe('function');
    const result = await unpackByseToHls('https://invalid.byse/e/none');
    expect(result).toBeNull();
  });
});
