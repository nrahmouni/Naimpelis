import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatCanonicalKickoffTime,
  resolveCanonicalMatchState,
  sanitizeMatchScoreValue,
} from '../shared/sportsMatchState';
import { classifyMatchPhase } from '../server/services/rbtv/rbtvProtoDecoder';
import { isDeadRbtvCrestUrl } from '../server/services/rbtv/rbtvTeamCrestResolver';

describe('Centralized sports match state (Phase 2)', () => {
  it('never marks a future fixture as live even when rawState is live or signals exist', () => {
    const now = Date.parse('2026-12-22T12:00:00.000Z');
    const futureKickoff = now + 45 * 60 * 1000;
    const res = resolveCanonicalMatchState({
      rawState: 'live',
      isLiveFlag: true,
      kickoffMs: futureKickoff,
      nowMs: now,
    });
    expect(res.statusState).toBe('upcoming');
    expect(res.isLive).toBe(false);
  });

  it('always neutralizes scores for upcoming fixtures', () => {
    expect(sanitizeMatchScoreValue('0', 'upcoming')).toBe('-');
    expect(sanitizeMatchScoreValue(0, 'upcoming')).toBe('-');
    expect(sanitizeMatchScoreValue('2', 'live')).toBe('2');
    expect(sanitizeMatchScoreValue('•', 'finished')).toBe('-');
  });

  it('prevents stale unverified fixtures from staying live >2h20m after kickoff', () => {
    const now = Date.parse('2026-12-22T22:00:00.000Z');
    const oldKickoff = now - 160 * 60 * 1000;
    const unverified = resolveCanonicalMatchState({
      rawState: 'live',
      kickoffMs: oldKickoff,
      nowMs: now,
      authoritativeLive: false,
    });
    expect(unverified.statusState).toBe('finished');
    expect(unverified.isLive).toBe(false);

    const verifiedExtraTime = resolveCanonicalMatchState({
      rawState: 'live',
      kickoffMs: oldKickoff,
      nowMs: now,
      authoritativeLive: true,
    });
    expect(verifiedExtraTime.statusState).toBe('live');
  });

  it('formats kickoff timestamps accurately in Europe/Madrid timezone', () => {
    const utcMs = Date.parse('2026-12-22T20:00:00.000Z');
    expect(formatCanonicalKickoffTime(utcMs, 'Europe/Madrid')).toBe('21:00');
    expect(formatCanonicalKickoffTime(utcMs, 'UTC')).toBe('20:00');
  });
});

describe('RBTV+ football normalization & UI contracts (Phases 2 & 3)', () => {
  it('RBTV+ classifyMatchPhase never classifies future matches as live', () => {
    const now = Date.parse('2026-12-22T12:00:00.000Z');
    expect(classifyMatchPhase(101, now + 30 * 60 * 1000, now)).toBe('upcoming');
    expect(classifyMatchPhase(101, now - 20 * 60 * 1000, now)).toBe('live');
    expect(classifyMatchPhase(10000, now - 120 * 60 * 1000, now)).toBe('finished');
  });

  it('strips unresolvable RBTV CDN crest domains while preserving ESPN/FotMob crests', () => {
    expect(
      isDeadRbtvCrestUrl('https://logos1.tcrbg61levl.cfd/aelogo/football/team/abc.png!w80')
    ).toBe(true);
    expect(
      isDeadRbtvCrestUrl('https://a.espncdn.com/i/teamlogos/soccer/500/83.png')
    ).toBe(false);
    expect(
      isDeadRbtvCrestUrl('https://images.fotmob.com/image_resources/logo/teamlogo/8634.png')
    ).toBe(false);
  });

  it('Sports tabs place En directo (RBTV) first and move Partidos to the very end without DIAL 54 banner', () => {
    const sportsView = fs.readFileSync(
      path.resolve('src/components/catalog/FootballWorldView.tsx'),
      'utf8'
    );
    const idxRbtv = sportsView.indexOf("id: 'rbtv'");
    const idxGlobe = sportsView.indexOf("id: 'globe'");
    const idxStandings = sportsView.indexOf("id: 'standings'");
    const idxUefa = sportsView.indexOf("id: 'uefa'");
    const idxChannels = sportsView.indexOf("id: 'channels'");
    const idxMatches = sportsView.indexOf("id: 'matches'");
    expect(idxRbtv).toBeGreaterThan(-1);
    expect(sportsView).toContain("id: 'rbtv', label: pickLang(lang, { es: 'En directo'");
    expect(idxGlobe).toBeGreaterThan(idxRbtv);
    expect(idxStandings).toBeGreaterThan(idxGlobe);
    expect(idxUefa).toBeGreaterThan(idxStandings);
    expect(idxChannels).toBeGreaterThan(idxUefa);
    expect(idxMatches).toBeGreaterThan(idxChannels);
    expect(sportsView).not.toContain('DIAL 54');

    const tvSportsJs = fs.readFileSync(path.resolve('public/tv/tv-futbol.js'), 'utf8');
    expect(tvSportsJs).not.toContain('btn-fut-dial54-shortcut');
    expect(tvSportsJs).not.toContain('btn-fut-empty-dial54');
  });

  it('RBTV+ view hides Fuentes/Herramientas tabs and Sports keeps Abrir APK inside compact sections menu', () => {
    const rbtvView = fs.readFileSync(
      path.resolve('src/components/rbtv/RbtvWorldView.tsx'),
      'utf8'
    );
    const sportsView = fs.readFileSync(
      path.resolve('src/components/catalog/FootballWorldView.tsx'),
      'utf8'
    );
    expect(rbtvView).not.toContain('RbtvHostsVaultTab');
    expect(rbtvView).not.toContain('RbtvDecoderTab');
    expect(rbtvView).not.toContain('UEFA Champions');
    expect(rbtvView).not.toContain('<header');
    expect(sportsView).toContain('role="menu"');
    expect(sportsView).toContain('/seccion/rbtv+apk');
  });
});
