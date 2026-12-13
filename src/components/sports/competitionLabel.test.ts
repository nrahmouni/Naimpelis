import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatLocalizedCompetitionTitle } from './competitionLabel';

describe('formatLocalizedCompetitionTitle', () => {
  it('strips raw country and confederation prefixes into clean competition names', () => {
    assert.equal(formatLocalizedCompetitionTitle('IT: Serie A', 'es'), 'Serie A');
    assert.equal(formatLocalizedCompetitionTitle('EN: Premier League', 'es'), 'Premier League');
    assert.equal(formatLocalizedCompetitionTitle('ES: LaLiga', 'es'), 'LaLiga EA Sports');
    assert.equal(formatLocalizedCompetitionTitle('España: LaLiga EA Sports', 'es'), 'LaLiga EA Sports');
    assert.equal(formatLocalizedCompetitionTitle('EU: UEFA: Champions League', 'es'), 'UEFA Champions League');
  });

  it('strips noisy trailing parenthetical country codes', () => {
    assert.equal(formatLocalizedCompetitionTitle('Serie A (IT)', 'es'), 'Serie A');
    assert.equal(formatLocalizedCompetitionTitle('Bundesliga [GER]', 'es'), 'Bundesliga');
  });

  it('localizes cup and international competition names by language', () => {
    assert.equal(formatLocalizedCompetitionTitle('Coppa Italia', 'es'), 'Copa de Italia');
    assert.equal(formatLocalizedCompetitionTitle('Coppa Italia', 'en'), 'Coppa Italia');
    assert.equal(formatLocalizedCompetitionTitle('Copa del Rey', 'ca'), 'Copa del Rei');
  });

  it('returns localized fallback for empty titles and preserves unknown leagues cleanly', () => {
    assert.equal(formatLocalizedCompetitionTitle('', 'es'), 'Competición');
    assert.equal(formatLocalizedCompetitionTitle('   ', 'en'), 'Competition');
    assert.equal(formatLocalizedCompetitionTitle('BRA: Brasileirao Serie A', 'es'), 'Brasileirao Serie A');
  });
});
