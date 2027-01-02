import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  selectBestImdbSuggestionMatch,
  shouldSkipExternalSportsFallback,
  type ImdbSuggestionEntry,
} from './crossLanguageTitleResolver.ts';
import { parseGnulaHtmlMetadata } from '../extractors/gnulaHelpers/gnulaMirrorsAndParser.ts';

test('selectBestImdbSuggestionMatch resolves localized Spanish movie with exact year (Vértigo 2022 -> Fall)', () => {
  const hits: ImdbSuggestionEntry[] = [
    { id: 'tt15325794', l: 'Fall', qid: 'movie', y: 2022 },
    { id: 'tt31192372', l: 'Fall 2: Deadpoint', qid: 'movie', y: 2026 },
  ];
  const match = selectBestImdbSuggestionMatch(hits, {
    queryTitle: 'Vértigo',
    expectedYear: '2022',
    mediaType: 'movie',
  });
  assert.deepEqual(match, {
    originalTitle: 'Fall',
    imdbId: 'tt15325794',
    year: '2022',
  });
});

test('selectBestImdbSuggestionMatch rejects wrong decade movies and wrong media types', () => {
  const hits: ImdbSuggestionEntry[] = [
    { id: 'tt0052357', l: 'Vertigo', qid: 'movie', y: 1958 },
    { id: 'tt9999999', l: 'Fall TV', qid: 'tvSeries', y: 2022 },
  ];
  const match = selectBestImdbSuggestionMatch(hits, {
    queryTitle: 'Vértigo',
    expectedYear: '2022',
    mediaType: 'movie',
  });
  assert.equal(match, null);
});

test('selectBestImdbSuggestionMatch refuses cross-language guesswork when year is missing', () => {
  const hits: ImdbSuggestionEntry[] = [
    { id: 'tt15325794', l: 'Fall', qid: 'movie', y: 2022 },
  ];
  const match = selectBestImdbSuggestionMatch(hits, {
    queryTitle: 'Vértigo',
    mediaType: 'movie',
  });
  assert.equal(match, null);
});

test('selectBestImdbSuggestionMatch allows exact title match without year to capture imdbId', () => {
  const hits: ImdbSuggestionEntry[] = [
    { id: 'tt0052357', l: 'Vertigo', qid: 'movie', y: 1958 },
  ];
  const match = selectBestImdbSuggestionMatch(hits, {
    queryTitle: 'Vértigo',
    mediaType: 'movie',
  });
  assert.deepEqual(match, {
    originalTitle: 'Vertigo',
    imdbId: 'tt0052357',
    year: '1958',
  });
});

test('shouldSkipExternalSportsFallback blocks VOD catalog & Gnula/Movidy URLs from falling into sports sniffer', () => {
  assert.equal(
    shouldSkipExternalSportsFallback({
      mediaTypeParam: 'movie',
      rawInput: 'https://gnulahd.bid/ver/vertigo-2/',
    }),
    true
  );
  assert.equal(
    shouldSkipExternalSportsFallback({
      mediaTypeParam: '',
      rawInput: 'https://ww3.gnulahd.nu/ver/vertigo-2/',
    }),
    true
  );
  assert.equal(
    shouldSkipExternalSportsFallback({
      mediaTypeParam: '',
      gnulaUrlParam: 'https://gnulahd.bid/ver/vertigo-2/',
    }),
    true
  );
  assert.equal(
    shouldSkipExternalSportsFallback({
      mediaTypeParam: '',
      rawInput: 'https://www3.seriesmetro.net/episodio/true-detective-1x1/',
    }),
    true
  );
  assert.equal(
    shouldSkipExternalSportsFallback({
      mediaTypeParam: '',
      resolverType: 'sports_channel',
      rawInput: 'https://sports-mirror.example/match/123',
    }),
    false
  );
  assert.equal(
    shouldSkipExternalSportsFallback({
      mediaTypeParam: '',
      rawInput: 'https://sports-mirror.example/live/channel-1',
    }),
    false
  );
});

test('parseGnulaHtmlMetadata extracts origTitle from gnrd-fi-orig and gnrd-info-row fallback', () => {
  const html1 = `
    <title>Vértigo (2022) Película Completa | Gnula</title>
    <span class="gnrd-eyebrow">Pelicula · 2022</span>
    <div class="gnrd-fi-orig">Fall</div>
    <h1 class="gnrd-fi-title">Vértigo</h1>
  `;
  const m1 = parseGnulaHtmlMetadata(html1, 'https://ww3.gnulahd.nu/ver/vertigo-2/');
  assert.equal(m1.cleanTitle, 'Vértigo');
  assert.equal(m1.origTitle, 'Fall');
  assert.equal(m1.year, '2022');

  const html2 = `
    <title>Vértigo (2022) | Gnula</title>
    <div class="gnrd-info-row"><span class="gnrd-info-k">Título original</span><span class="gnrd-info-v">Fall</span></div>
  `;
  const m2 = parseGnulaHtmlMetadata(html2, 'https://ww3.gnulahd.nu/ver/vertigo-2/');
  assert.equal(m2.origTitle, 'Fall');
});

test('buildMovidySlugCandidates puts bare slugs for both localized and original titles before year-suffixed slugs', async () => {
  const { buildMovidySlugCandidates } = await import('../extractors/bingetrixHelpers/movidyScraper.ts');
  const slugs = buildMovidySlugCandidates(['Vértigo', 'Vertigo', 'Fall'], '2022');
  assert.deepEqual(slugs.slice(0, 2), ['vertigo', 'fall']);
  assert.ok(slugs.includes('fall-2022'));
});
