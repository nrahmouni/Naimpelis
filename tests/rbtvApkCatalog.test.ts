import { describe, it, expect } from 'vitest';
import { findApkWebFixture, normalizeApkCatalog } from '../shared/rbtvApkCatalog.ts';

const now = Date.parse('2026-12-21T20:25:00Z');
const kickoffMs = Date.parse('2026-12-21T19:30:00Z');
const raw = { id: 'apk-1', league: 'Spain: Spanish Primera Division', home: 'Athletic Bilbao',
  away: 'Real Betis Balompie', time: '19:30', minute: '50', homeScore: 0, awayScore: '1' };
const fixture = { matchId: 123, sportType: 1, kickoffMs, phase: 'live', hasStream: true, streamCount: 4,
  competitionName: 'La Liga', countryName: 'Spain', homeTeam: { name: 'Athletic Club' }, awayTeam: { name: 'Betis' } };
const catalog = (events: unknown[] = [raw], extra: Record<string, unknown> = {}) =>
  normalizeApkCatalog({ events, capturedAt: new Date(now - 10000).toISOString(), ...extra }, now);
const find = (events = catalog(), matches = [fixture], zone = 'UTC') => findApkWebFixture(events, 'apk-1', matches, zone, now);

describe('RBTVAPK catalog and web fixture matching', () => {
  it('sanitizes rows, retains zero scores, deduplicates and omits unrelated properties', () => {
    const d = catalog([null, { ...raw, secret: 'private' }, raw, { id: 'bad' }]);
    expect(d.events).toHaveLength(1);
    expect(d.events[0].homeScore).toBe('0');
    expect(d.events[0]).not.toHaveProperty('secret');
    expect(d.ageSeconds).toBe(10);
    expect(d.coverage).toBe('partial');
  });
  it('classifies sport and phase only from supported fields or clear league hints', () => {
    const d = catalog([raw, { ...raw, id: 'b', league: 'USA: NBA', minute: null },
      { ...raw, id: 'c', league: 'USA: National Collegiate Athletic Association', minute: null },
      { ...raw, id: 'd', sport: 'tennis', phase: 'finished' }]);
    expect(d.events[0].sport).toBe('football');
    expect(d.events[0].phase).toBe('live');
    expect(d.events[1].sport).toBe('basketball');
    expect(d.events[1].phase).toBe('unknown');
    expect(d.events[2].sport).toBe('unknown');
    expect(d.events[3].sport).toBe('tennis');
    expect(d.events[3].phase).toBe('finished');
  });
  it('does not trust unknown, future or stale captures', () => {
    expect(normalizeApkCatalog({ events: [raw] }, now).stale).toBe(true);
    expect(catalog([raw], { capturedAt: new Date(now + 60000).toISOString() }).stale).toBe(true);
    expect(catalog([raw], { ageSeconds: 181 }).stale).toBe(true);
    expect(find(catalog([raw], { stale: true }))).toBeUndefined();
  });
  it('matches exact fixture with known football aliases', () => expect(find()?.matchId).toBe(123));
  it('supports an explicit time zone', () => {
    expect(find(catalog([{ ...raw, time: '20:30' }]), [fixture], 'Europe/Brussels')?.matchId).toBe(123);
    expect(find(catalog(), [fixture], 'Not/AZone')).toBeUndefined();
  });
  it('rejects different teams, competitions and squad qualifiers', () => {
    expect(find(catalog([{ ...raw, home: 'Athletic Bilbao B' }]))).toBeUndefined();
    expect(find(catalog([{ ...raw, league: 'La Liga 2' }]))).toBeUndefined();
    expect(find(catalog([{ ...raw, away: 'Barcelona' }]))).toBeUndefined();
  });
  it('rejects different kickoff, old and non-live fixtures', () => {
    expect(find(catalog([{ ...raw, time: '21:00' }]))).toBeUndefined();
    expect(find(catalog(), [{ ...fixture, kickoffMs: kickoffMs - 86400000 }])).toBeUndefined();
    expect(find(catalog(), [{ ...fixture, phase: 'finished' }])).toBeUndefined();
    expect(find(catalog(), [{ ...fixture, hasStream: false }])).toBeUndefined();
  });
  it('does not choose between ambiguous web fixtures or APK rows', () => {
    expect(find(catalog(), [fixture, { ...fixture, matchId: 124 }])).toBeUndefined();
    expect(find(catalog(), [fixture, { ...fixture, sportType: 2 }])).toBeUndefined();
    expect(find(catalog([raw, { ...raw, id: 'apk-2' }]))).toBeUndefined();
  });
  it('supports midnight crossing', () => {
    const localNow = Date.parse('2026-12-22T00:12:00Z');
    const d = normalizeApkCatalog({ events: [{...raw,time:'00:05'}], ageSeconds: 5 }, localNow);
    expect(findApkWebFixture(d, 'apk-1', [{ ...fixture, kickoffMs: Date.parse('2026-12-21T23:59:00Z') }], 'UTC', localNow)?.matchId).toBe(123);
  });
  it('uses only strict matching for other sports', () => {
    const game = { ...fixture, sportType: 2, competitionName: 'NBA', countryName: 'USA',
      homeTeam: { name: 'Miami Heat' }, awayTeam: { name: 'Chicago Bulls' } };
    expect(find(catalog([{ ...raw, league: 'USA: NBA', home: 'Miami Heat', away: 'Chicago Bulls' }]), [game])?.matchId).toBe(123);
    expect(find(catalog([{ ...raw, league: 'USA: NBA', home: 'Miami', away: 'Chicago Bulls' }]), [game])).toBeUndefined();
  });
  it('rejects description-only events and missing time', () => {
    expect(find(catalog([{...raw, home:null, away:null, description:'Event'}]))).toBeUndefined();
    expect(find(catalog([{ ...raw, time: null }]))).toBeUndefined();
  });
});
