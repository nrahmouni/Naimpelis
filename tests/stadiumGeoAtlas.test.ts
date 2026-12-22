import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeDistanceKm,
  computeStadiumLocalTime,
  DEFAULT_ORIGIN_HUB,
  formatFlightTime,
  resolveMatchStadium,
} from '../src/components/sports/stadiumGeoAtlas';
import { buildCanonicalRoute, parseAppRoute } from '../src/shared/dedicatedRoutes';

describe('stadiumGeoAtlas', () => {
  it('resolves exact stadiums for iconic clubs across regions', () => {
    const madrid = resolveMatchStadium({
      id: 'm1',
      homeTeam: 'Real Madrid',
      awayTeam: 'Getafe',
      leagueName: 'LaLiga',
    });
    expect(madrid.precision).toBe('stadium');
    expect(madrid.stadium).toBe('Santiago Bernabéu');
    expect(madrid.region).toBe('spain');

    const barca = resolveMatchStadium({
      id: 'm2',
      homeTeam: 'FC Barcelona',
      awayTeam: 'Sevilla',
    });
    expect(barca.precision).toBe('stadium');
    expect(barca.city).toBe('Barcelona');

    const arsenal = resolveMatchStadium({
      id: 'm3',
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
    });
    expect(arsenal.precision).toBe('stadium');
    expect(arsenal.stadium).toBe('Emirates Stadium');
    expect(arsenal.region).toBe('europe');

    const boca = resolveMatchStadium({
      id: 'm4',
      homeTeam: 'Boca Juniors',
      awayTeam: 'River Plate',
    });
    expect(boca.precision).toBe('stadium');
    expect(boca.stadium).toBe('La Bombonera');
    expect(boca.region).toBe('americas');

    const alNassr = resolveMatchStadium({
      id: 'm5',
      homeTeam: 'Al-Nassr',
      awayTeam: 'Al-Hilal',
    });
    expect(alNassr.precision).toBe('stadium');
    expect(alNassr.city).toBe('Riyadh');
    expect(alNassr.region).toBe('world');
  });

  it('falls back to away club stadium when home club is unknown', () => {
    const res = resolveMatchStadium({
      id: 'away-1',
      homeTeam: 'Unknown Local XI',
      awayTeam: 'AC Milan',
    });
    expect(res.precision).toBe('stadium');
    expect(res.stadium).toBe('San Siro');
    expect(res.city).toBe('Milano');
  });

  it('uses country centroid with deterministic non-overlapping jitter', () => {
    const a = resolveMatchStadium({
      id: 'br-1',
      homeTeam: 'Clube Fictício A',
      awayTeam: 'Clube Fictício B',
      countryName: 'Brazil',
    });
    const b = resolveMatchStadium({
      id: 'br-2',
      homeTeam: 'Clube Fictício C',
      awayTeam: 'Clube Fictício D',
      countryName: 'Brazil',
    });

    expect(a.precision).toBe('country');
    expect(b.precision).toBe('country');
    expect(a.region).toBe('americas');
    expect(a.lat !== b.lat || a.lng !== b.lng).toBe(true);

    const aRepeat = resolveMatchStadium({
      id: 'br-1',
      homeTeam: 'Clube Fictício A',
      awayTeam: 'Clube Fictício B',
      countryName: 'Brazil',
    });
    expect(aRepeat.lat).toBe(a.lat);
    expect(aRepeat.lng).toBe(a.lng);
  });

  it('falls back to league centroid when country is omitted', () => {
    const uefa = resolveMatchStadium({
      id: 'uefa-1',
      homeTeam: 'Mystery FC',
      awayTeam: 'Hidden Utd',
      leagueName: 'UEFA Champions League',
    });
    expect(uefa.precision).toBe('league');
    expect(uefa.region).toBe('europe');
  });

  it('computes accurate great-circle Haversine distances and flight times', () => {
    const london = { lat: 51.5549, lng: -0.1084 };
    const madridToLondon = computeDistanceKm(DEFAULT_ORIGIN_HUB, london);
    expect(madridToLondon).toBeGreaterThan(1230);
    expect(madridToLondon).toBeLessThan(1310);

    const buenosAires = { lat: -34.6356, lng: -58.3648 };
    const madridToBa = computeDistanceKm(DEFAULT_ORIGIN_HUB, buenosAires);
    expect(madridToBa).toBeGreaterThan(9900);
    expect(madridToBa).toBeLessThan(10200);

    expect(formatFlightTime(80)).toMatch(/min$/);
    expect(formatFlightTime(1265)).toMatch(/h/);
  });

  it('formats stadium local time cleanly', () => {
    const fixedMs = Date.UTC(2026, 5, 10, 18, 30, 0);
    expect(computeStadiumLocalTime(0, 1, fixedMs)).toBe('19:30 (UTC+1)');
    expect(computeStadiumLocalTime(-58, -3, fixedMs)).toBe('15:30 (UTC-3)');
  });
});

describe('globe route and WebGL hygiene', () => {
  it('parses and builds /deportes/globo route', () => {
    const parsed = parseAppRoute('/deportes/globo');
    expect(parsed.kind).toBe('world');
    if (parsed.kind === 'world') {
      expect(parsed.world).toBe('futbol');
      expect(parsed.futbolTab).toBe('globe');
    }

    expect(
      buildCanonicalRoute({ kind: 'world', world: 'futbol', futbolTab: 'globe' })
    ).toBe('/deportes/globo');
  });

  it('keeps FootballGlobeView free of backdrop-blur and disposes globe properly', () => {
    const filePath = resolve(process.cwd(), 'src/components/sports/FootballGlobeView.tsx');
    const source = readFileSync(filePath, 'utf8');
    expect(source).toContain('._destructor()');
    expect(source).toContain('resizeObserver.disconnect()');
    expect(source).toContain('document.hidden');
    expect(source).not.toMatch(/backdrop-blur|backdrop-filter/);
  });
});
