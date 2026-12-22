import { it, expect } from 'vitest';
import { scheduledFixture } from '../shared/footballFixtureIdentity';
import { parseSingleMatch } from '../server/services/rbtv/rbtvProtoDecoder';

const now = Date.parse('2026-12-22T10:00:00Z');
const match = { statusState: 'live', statusLabel: 'LIVE', homeScore: '2', awayScore: '0' };
it.each([now + 1, now + 600000, now + 86400000, now / 1000 + 1])('rejects future live flags at %s', kickoffMs => {
  const cached = { ...match, kickoffMs };
  expect(scheduledFixture(cached, now)).toMatchObject({ statusState: 'upcoming', homeScore: '-', awayScore: '-', isLive: false });
  expect(cached.statusState).toBe('live');
});
it('respects UTC offsets and does not promote matches by clock alone', () => {
  expect(scheduledFixture({ ...match, kickoffIso: '2026-12-22T11:01:00+01:00' }, now).statusState).toBe('upcoming');
  for (const statusState of ['live','finished','upcoming']) {
    expect(scheduledFixture({ statusState, kickoffMs: now - 1 }, now).statusState).toBe(statusState);
  }
});
it.each([now + 1000, now / 1000 + 1])('normalizes future RBTV fixtures at %s', start => {
  const bytes = [8, 1, 16, 1, 24];
  let n = start;
  while (n >= 128) {
    bytes.push((n % 128) + 128);
    n = Math.floor(n / 128);
  }
  const input = Buffer.from([...bytes,n,32,1]);
  expect(parseSingleMatch(input,new Map(),now)).toMatchObject({phase:'upcoming',minuteText:'',kickoffMs:now+1000});
  expect(parseSingleMatch(input,new Map(),now+2000)?.phase).toBe('live');
});
