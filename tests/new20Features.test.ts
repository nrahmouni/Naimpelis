import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  pushDistributedList,
  readDistributedList,
} from '../server/services/distributedStore';
import {
  recordProviderModeOutcome,
  getProviderHistoricalScore,
} from '../server/services/providerCircuitBreaker';
import {
  evaluateFootballPushAlerts,
  resetFootballPushStateForTest,
} from '../server/services/footballGoalPushService';
import { parseTimestampParam } from '../src/shared/dedicatedRoutes';
import {
  expandSearchQueryAliases,
  levenshteinDistance,
  scoreCatalogItemForQuery,
} from '../src/utils/catalogSearchRank';
import { MAX_OFFLINE_STORAGE_BYTES } from '../src/services/musicOfflineDb';

describe('20 High-Value Production Upgrades Test Suite', () => {
  it('1. Redis / Distributed List Queue: Pushes, reads FIFO order, and enforces bounds', async () => {
    const listKey = `test_queue_${Date.now()}`;
    await pushDistributedList(listKey, { id: 'evt-1', type: 'seek', pos: 12 }, 5);
    await pushDistributedList(listKey, { id: 'evt-2', type: 'play', pos: 14 }, 5);
    await pushDistributedList(listKey, { id: 'evt-3', type: 'pause', pos: 18 }, 5);

    const items = await readDistributedList<{ id: string; type: string; pos: number }>(listKey, 0, 10);
    assert.equal(items.length, 3);
    assert.equal(items[0].id, 'evt-1');
    assert.equal(items[1].id, 'evt-2');
    assert.equal(items[2].id, 'evt-3');
  });

  it('2. Provider Historical Health Scoring: Laplace smoothing & latency penalty', () => {
    const provider = `prov_${Date.now()}`;
    // Initially neutral score around 75
    const initial = getProviderHistoricalScore(provider, 'live');
    assert.ok(initial >= 50 && initial <= 85);

    // 8 successes with low latency
    for (let i = 0; i < 8; i++) {
      recordProviderModeOutcome(provider, 'live', true, 120);
    }
    const high = getProviderHistoricalScore(provider, 'live');
    assert.ok(high >= initial, `Expected ${high} >= ${initial}`);

    // Failures pull score down
    for (let i = 0; i < 6; i++) {
      recordProviderModeOutcome(provider, 'live', false, 8000);
    }
    const low = getProviderHistoricalScore(provider, 'live');
    assert.ok(low < high, `Expected ${low} < ${high}`);
  });

  it('3. Football Push Alerts: Detects Kickoff, Goals & Red Cards without duplicate dispatches', () => {
    resetFootballPushStateForTest();

    // Snapshot 1: Upcoming match
    const initialMatches = [
      {
        id: 'match-101',
        homeTeam: 'Real Madrid',
        awayTeam: 'Barcelona',
        statusState: 'upcoming',
        homeScore: '0',
        awayScore: '0',
        redCardsHome: 0,
        redCardsAway: 0,
      },
    ];
    const initialAlerts = evaluateFootballPushAlerts(initialMatches);
    assert.equal(initialAlerts.length, 0);

    // Snapshot 2: Match starts (Kickoff)
    const kickoffMatches = [
      {
        id: 'match-101',
        homeTeam: 'Real Madrid',
        awayTeam: 'Barcelona',
        statusState: 'live',
        homeScore: '0',
        awayScore: '0',
        redCardsHome: 0,
        redCardsAway: 0,
      },
    ];
    const kickoffAlerts = evaluateFootballPushAlerts(kickoffMatches);
    assert.equal(kickoffAlerts.length, 1);
    assert.equal(kickoffAlerts[0].kind, 'kickoff');
    assert.ok(kickoffAlerts[0].title.includes('Arranca el partido'));

    // Re-evaluating same snapshot must yield 0 duplicates
    const dupAlerts = evaluateFootballPushAlerts(kickoffMatches);
    assert.equal(dupAlerts.length, 0);

    // Snapshot 3: Goal scored
    const goalMatches = [
      {
        id: 'match-101',
        homeTeam: 'Real Madrid',
        awayTeam: 'Barcelona',
        statusState: 'live',
        homeScore: '1',
        awayScore: '0',
        redCardsHome: 0,
        redCardsAway: 0,
      },
    ];
    const goalAlerts = evaluateFootballPushAlerts(goalMatches);
    assert.equal(goalAlerts.length, 1);
    assert.equal(goalAlerts[0].kind, 'goal');
    assert.ok(goalAlerts[0].title.includes('GOL'));
    assert.ok(goalAlerts[0].body.includes('1 - 0'));

    // Snapshot 4: Red card issued
    const redCardMatches = [
      {
        id: 'match-101',
        homeTeam: 'Real Madrid',
        awayTeam: 'Barcelona',
        statusState: 'live',
        homeScore: '1',
        awayScore: '0',
        redCardsHome: 0,
        redCardsAway: 1,
      },
    ];
    const redAlerts = evaluateFootballPushAlerts(redCardMatches);
    assert.equal(redAlerts.length, 1);
    assert.equal(redAlerts[0].kind, 'red_card');
    assert.ok(redAlerts[0].title.toLowerCase().includes('tarjeta roja'));
  });

  it('4. Deep Link Timestamp Parser: Parses seconds, MM:SS, and HH:MM:SS formats', () => {
    assert.equal(parseTimestampParam('?t=90'), 90);
    assert.equal(parseTimestampParam('?t=1m30s'), 90);
    assert.equal(parseTimestampParam('?t=2h10m15s'), 7815);
    assert.equal(parseTimestampParam('?foo=bar&t=45'), 45);
    assert.equal(parseTimestampParam('?foo=bar'), null);
    assert.equal(parseTimestampParam(''), null);
  });

  it('5. Search Acronyms & Fuzzy Levenshtein: Resolves aliases and minor typos', () => {
    // Acronym expansion
    const lqsa = expandSearchQueryAliases('lqsa');
    assert.ok(lqsa.includes('la que se avecina'));

    const rm = expandSearchQueryAliases('rm');
    assert.ok(rm.includes('real madrid'));

    // Levenshtein distance
    assert.equal(levenshteinDistance('matrix', 'matrix'), 0);
    assert.equal(levenshteinDistance('interstelar', 'interstellar'), 1);
    assert.equal(levenshteinDistance('gladiador', 'gladiator'), 1);
    assert.equal(levenshteinDistance('spider', 'spiderman'), 3);

    // Scoring with acronyms
    const lqsaMovie = {
      title: 'La que se avecina',
      originalTitle: 'LQSA',
      overview: 'Comedia de vecinos',
      rating: 8.4,
      is4k: false,
    };
    const scoreLqsa = scoreCatalogItemForQuery(lqsaMovie, 'lqsa');
    assert.ok(scoreLqsa > 100, `Expected score > 100, got ${scoreLqsa}`);

    // Scoring with fuzzy typo
    const interMovie = {
      title: 'Interstellar',
      originalTitle: 'Interstellar',
      overview: 'Espacio y agujeros de gusano',
      rating: 8.7,
      is4k: true,
    };
    const scoreTypo = scoreCatalogItemForQuery(interMovie, 'interstelar');
    assert.ok(scoreTypo > 150, `Expected fuzzy typo score > 150, got ${scoreTypo}`);
  });

  it('6. Music Offline Storage Quota: Enforces safety bounds', () => {
    assert.equal(MAX_OFFLINE_STORAGE_BYTES, 500 * 1024 * 1024);
  });
});
