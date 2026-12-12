import { describe, expect, it } from 'vitest';
import { parseGnulaCardsFromHtml } from '../server/extractors/gnulaHelpers/gnulaMirrorsAndParser.ts';
import { parseSeriesMetroCardsFromHtml } from '../server/services/catalogRefreshHelpers/catalogSourceScrapers.ts';
import { ENV } from '../server/config/env.ts';
import { ollamaService } from '../server/services/ollamaService.ts';

describe('Catalog HTML parsers & Ollama config defaults', () => {
  it('parses GnulaHD cards with multi-class gnrd-card anchors, attribute order variations, and CAST badge', () => {
    const html = `
      <div class="gnrd-grid">
        <a class="gnrd-card gnrd-ta" href="https://ww3.gnulahd.nu/ver/virtuous-women/" title="Virtuous Women">
          <span class="gnrd-card-title">Virtuous Women</span>
          <div class="gnrd-card-art">
            <img loading="lazy" src="https://ww3.gnulahd.nu/wp-content/uploads/2026/12/poster.webp" alt="Virtuous Women">
            <span class="gnrd-rating">★ 7.0</span>
            <div class="gnrd-langs">
              <span class="gnrd-lang">LAT</span>
              <span class="gnrd-lang">SUB</span>
              <span class="gnrd-lang">CAST</span>
            </div>
            <div class="gnrd-card-hover">
              <div class="gnrd-card-metaline">
                <span class="gnrd-cm-rating">★ 7.0</span>
                <span>2026</span>
              </div>
              <div class="gnrd-card-genres">Drama · Suspense</div>
            </div>
          </div>
        </a>
        <a href="/ver/viene-y-va/" class="extra gnrd-card gnrd-ta" title="Viene y va">
          <div class="gnrd-card-art">
            <img src="/uploads/viene.webp" alt="Viene y va">
          </div>
        </a>
      </div>
    `;

    const cards = parseGnulaCardsFromHtml(html, 'https://ww3.gnulahd.nu');
    expect(cards).toHaveLength(2);
    expect(cards[0]).toMatchObject({
      id: 'gnula-virtuous-women',
      title: 'Virtuous Women',
      year: '2026',
      rating: '7.0',
      languages: ['Latino', 'VOSE', 'Castellano'],
      genres: ['Drama', 'Suspense'],
      gnulaUrl: 'https://ww3.gnulahd.nu/ver/virtuous-women/',
    });
    expect(cards[1]).toMatchObject({
      id: 'gnula-viene-y-va',
      title: 'Viene y va',
      gnulaUrl: 'https://ww3.gnulahd.nu/ver/viene-y-va/',
    });
  });

  it('parses SeriesMetro article cards from /cartelera-series/ and falls back to legacy anchor cards', () => {
    const articleHtml = `
      <article class="post dfx fcl movies">
        <header class="entry-header">
          <h2 class="entry-title">Campus Drivers</h2>
          <div class="entry-meta"><span class="vote"><span>TMDB</span> 7.582</span></div>
        </header>
        <div class="post-thumbnail or-1">
          <figure>
            <img loading="lazy" src="//image.tmdb.org/t/p/w500/poster1.jpg" alt="Image Campus Drivers">
          </figure>
          <span class="year">2026</span>
        </div>
        <a href="https://www3.seriesmetro.net/serie/campus-drivers/" class="lnk-blk"></a>
      </article>
    `;

    const cards = parseSeriesMetroCardsFromHtml(articleHtml, 'https://www3.seriesmetro.net');
    expect(cards).toHaveLength(1);
    expect(cards[0]).toEqual({
      slug: 'campus-drivers',
      href: 'https://www3.seriesmetro.net/serie/campus-drivers/',
      title: 'Campus Drivers',
      poster: 'https://image.tmdb.org/t/p/w500/poster1.jpg',
      year: '2026',
      rating: '7.6',
    });

    const legacyHtml = `
      <a href="https://www3.seriesmetro.net/serie/legacy-show/">
        <img data-src="/img/legacy.jpg" alt="Legacy Show" />
        <h3>Legacy Show</h3>
      </a>
    `;
    const legacyCards = parseSeriesMetroCardsFromHtml(legacyHtml, 'https://www3.seriesmetro.net');
    expect(legacyCards).toHaveLength(1);
    expect(legacyCards[0]).toMatchObject({
      slug: 'legacy-show',
      title: 'Legacy Show',
      poster: 'https://www3.seriesmetro.net/img/legacy.jpg',
    });
  });

  it('treats Ollama as unconfigured when OLLAMA_BASE_URL is not set in environment', () => {
    if (!process.env.OLLAMA_BASE_URL) {
      expect(ENV.ollamaBaseUrl).toBe('');
      expect(ollamaService.isConfigured()).toBe(false);
    } else {
      expect(ENV.ollamaBaseUrl).toBeTruthy();
    }
  });
});
