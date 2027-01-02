import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import * as acorn from 'acorn';
import {
  isBarcaOrRealMadridMatch,
  matchesFootballSearchFilter,
  resolveActiveCalendarScope,
} from '../src/components/sports/FootballMatchboardHelpers';
import { REDIS_V1_KEYS, REDIS_V1_TTL_SECONDS } from '../server/services/redisCatalogCache';
import { POSTGRES_MIGRATIONS } from '../server/db/postgresClient';

describe('Sports Filters, Aliases & Calendar Scope Resolution', () => {
  it('recognizes all FC Barcelona and Real Madrid team name aliases including accents and abbreviations', () => {
    const positiveCases: Array<[string, string]> = [
      ['FC Barcelona', 'Sevilla FC'],
      ['Barça', 'Valencia CF'],
      ['Barcelona', 'Getafe'],
      ['Real Madrid', 'Girona FC'],
      ['R. Madrid', 'Real Betis'],
      ['Athletic Club', 'Real Madrid CF'],
      ['Villarreal', 'F.C. Barcelona'],
      ['Osasuna', 'FCB'],
      ['RMA', 'PSG'],
    ];

    for (const [home, away] of positiveCases) {
      expect(
        isBarcaOrRealMadridMatch(home, away),
        `Expected Barca/Madrid match for ${home} vs ${away}`
      ).toBe(true);
    }

    const negativeCases: Array<[string, string]> = [
      ['Real Sociedad', 'Real Betis'],
      ['Sevilla FC', 'Valencia CF'],
      ['Arsenal', 'Bayern Munich'],
      ['Barcelona SC', 'LDU Quito'],
      ['Real Madrid Castilla', 'Murcia'],
    ];

    for (const [home, away] of negativeCases) {
      expect(
        isBarcaOrRealMadridMatch(home, away),
        `Expected non-Barca/Madrid match for ${home} vs ${away}`
      ).toBe(false);
    }
  });

  it('resolves calendarScope for Barça y Madrid, LaLiga (with or without space), and Champions', () => {
    expect(resolveActiveCalendarScope('barca_madrid', '')).toBe('barca_madrid');
    expect(resolveActiveCalendarScope('laliga', '')).toBe('laliga');
    expect(resolveActiveCalendarScope('champions', '')).toBe('champions');
    expect(resolveActiveCalendarScope('all', 'LaLiga EA Sports')).toBe('laliga');
    expect(resolveActiveCalendarScope('all', 'La Liga')).toBe('laliga');
    expect(resolveActiveCalendarScope('all', 'UEFA Champions League')).toBe('champions');
    expect(resolveActiveCalendarScope('all', 'Premier League')).toBe('premier');
    expect(resolveActiveCalendarScope('all', '')).toBeNull();
  });

  it('matches accent-insensitive searches for Barça and Real Madrid cleanly', () => {
    const sample = {
      homeTeam: 'FC Barcelona',
      awayTeam: 'Real Madrid',
      groupTitle: 'LaLiga EA Sports',
      leagueName: 'LaLiga EA Sports',
      leagueSlug: 'esp.1',
      regionName: 'España',
    };
    expect(matchesFootballSearchFilter(sample, 'barca')).toBe(true);
    expect(matchesFootballSearchFilter(sample, 'Barça')).toBe(true);
    expect(matchesFootballSearchFilter(sample, 'barca madrid')).toBe(true);
    expect(matchesFootballSearchFilter(sample, 'laliga')).toBe(true);
    expect(
      matchesFootballSearchFilter(
        {
          homeTeam: 'España',
          awayTeam: 'Francia',
          groupTitle: 'UEFA Nations League',
          leagueName: 'UEFA Nations League',
          leagueSlug: 'uefa.nations',
          regionName: 'Europa',
        },
        'espana'
      )
    ).toBe(true);
  });
});

describe('Sports Editorial Persistence, Redis Keys & Stuck-Loading Guards', () => {
  it('registers migration 011_sports_editorial_standings_and_insights with standings, news and insights tables', () => {
    const mig = POSTGRES_MIGRATIONS.find((m) => m.id === '011_sports_editorial_standings_and_insights');
    expect(mig).toBeDefined();
    const sqlText = mig?.sql || '';
    expect(sqlText).toContain('CREATE TABLE IF NOT EXISTS sports_standings');
    expect(sqlText).toContain('CREATE TABLE IF NOT EXISTS sports_news');
    expect(sqlText).toContain('CREATE TABLE IF NOT EXISTS sports_match_insights');
  });

  it('defines riffantv:v1:sports:* Redis keys with appropriate TTLs', () => {
    expect(REDIS_V1_KEYS.sportsBoard('laliga', '2026-12-14', 'es')).toBe(
      'riffantv:v1:sports:board:laliga:2026-12-14:es'
    );
    expect(REDIS_V1_KEYS.sportsStandings('esp.1')).toBe('riffantv:v1:sports:standings:esp.1');
    expect(REDIS_V1_KEYS.sportsNews('es')).toBe('riffantv:v1:sports:news:es');
    expect(REDIS_V1_KEYS.sportsInsights('7001')).toBe('riffantv:v1:sports:insights:7001');
    expect(REDIS_V1_TTL_SECONDS.sportsLiveMatches).toBe(15);
    expect(REDIS_V1_TTL_SECONDS.sportsStandings).toBe(300);
    expect(REDIS_V1_TTL_SECONDS.sportsNews).toBe(300);
  });

  it('prevents stuck skeletons and keeps permanent Movistar LaLiga TV DIAL 54 access reachable', () => {
    const boardSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/FootballMatchboard.tsx'),
      'utf8'
    );
    expect(boardSrc).toContain('AbortController');
    expect(boardSrc).toContain('dayOffset !== 0');

    const worldSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/catalog/FootballWorldView.tsx'),
      'utf8'
    );
    expect(worldSrc).toContain("id: 'standings'");
    expect(worldSrc).toContain("id: 'news'");
    expect(worldSrc).toContain("id: 'movistar'");

    // El acceso permanente "Movistar LaLiga TV · DIAL 54" se movió del mundo de
    // fútbol al TV en vivo (LiveTvWorldView) y al overlay de zapping rápido;
    // ambos puntos de entrada deben seguir ofreciéndolo.
    const liveTvSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/catalog/LiveTvWorldView.tsx'),
      'utf8'
    );
    expect(liveTvSrc).toContain('Movistar LaLiga TV');
    expect(liveTvSrc).toContain('DIAL 54');

    const zappingSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/player/QuickZappingOverlay.tsx'),
      'utf8'
    );
    expect(zappingSrc).toContain('DIAL 54');
  });

  it('keeps all Smart TV receiver scripts in public/tv/*.js strictly ES5-compatible', () => {
    const tvDir = path.resolve(process.cwd(), 'public/tv');
    const files = fs.readdirSync(tvDir).filter((f) => f.endsWith('.js'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const code = fs.readFileSync(path.join(tvDir, file), 'utf8');
      expect(() => {
        acorn.parse(code, { ecmaVersion: 5, sourceType: 'script' });
      }, `ES5 parse failed for public/tv/${file}`).not.toThrow();
    }
  });
});
