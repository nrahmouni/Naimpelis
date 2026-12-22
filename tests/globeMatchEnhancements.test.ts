import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computePartidazoIndex,
  createLowPolyStadiumMesh,
  disposeObject3D,
} from '../src/components/sports/globeMatchEnhancements';

describe('computePartidazoIndex', () => {
  it('scores an iconic derby in Champions League with goals and red card as fire tier', () => {
    const heat = computePartidazoIndex({
      homeTeam: 'Real Madrid',
      awayTeam: 'FC Barcelona',
      leagueName: 'UEFA Champions League',
      statusState: 'live',
      homeScore: '3',
      awayScore: '2',
      homeRedCards: 1,
      awayRedCards: 0,
    });

    expect(heat.tier).toBe('fire');
    expect(heat.score).toBe(100);
    expect(heat.pillarColor).toBe('#ff4d6d');
    expect(heat.pillarAltitudeBoost).toBeGreaterThan(0.1);
    expect(heat.reasons).toEqual(
      expect.arrayContaining(['derby', 'champions', 'goals', 'red_card'])
    );
  });

  it('scores an upcoming derby match as derby tier with amber glow', () => {
    const heat = computePartidazoIndex({
      homeTeam: 'Arsenal',
      awayTeam: 'Tottenham Hotspur',
      leagueName: 'Premier League',
      statusState: 'upcoming',
    });

    expect(heat.tier).toBe('derby');
    expect(heat.pillarColor).toBe('#fbbf24');
    expect(heat.reasons).toContain('derby');
  });

  it('boosts finals and knockout ties', () => {
    const heat = computePartidazoIndex({
      homeTeam: 'Team Alpha',
      awayTeam: 'Team Beta',
      leagueName: 'Copa Final',
      statusState: 'upcoming',
    });

    expect(heat.reasons).toContain('final');
    expect(heat.score).toBeGreaterThanOrEqual(36);
  });

  it('keeps quiet upcoming fixture as normal tier', () => {
    const heat = computePartidazoIndex({
      homeTeam: 'Club A',
      awayTeam: 'Club B',
      leagueName: 'Friendly',
      statusState: 'upcoming',
    });

    expect(heat.tier).toBe('normal');
    expect(heat.pillarAltitudeBoost).toBe(0);
    expect(heat.reasons).toHaveLength(0);
  });
});

describe('createLowPolyStadiumMesh', () => {
  it('builds a valid illuminated low-poly stadium group and disposes cleanly', () => {
    const mesh = createLowPolyStadiumMesh({
      accentColor: '#ff4d6d',
      isLive: true,
      isSelected: true,
      heatTier: 'fire',
    });

    expect(mesh.children.length).toBeGreaterThanOrEqual(12);
    expect(() => disposeObject3D(mesh)).not.toThrow();
  });

  it('wires all 3 requested enhancements cleanly in FootballGlobeView', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/components/sports/FootballGlobeView.tsx'),
      'utf8'
    );
    expect(source).toContain('computePartidazoIndex');
    expect(source).toContain('createLowPolyStadiumMesh');
    expect(source).toContain('disposeObject3D');
    expect(source).toContain('.objectsData(stadiumEntries)');
    expect(source).toContain('.objectFacesSurface(true)');
    expect(source).toContain('entry.homeLogo');
    expect(source).toContain('#10b981');
  });
});
