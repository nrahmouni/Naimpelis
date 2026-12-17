import { describe, expect, it } from 'vitest';
import { mergeMatchSnapshot } from '../shared/footballMatchSnapshot';
import type { FootballMatchDetails } from '../src/types';

describe('Football detail continuity across data sources', () => {
  const full = {
    eventId: 'espn-1', fotmobMatchId: 'fm-1', source: 'fotmob', homeTeam: 'Home', awayTeam: 'Away',
    stats: [{ key: 'shots', label: 'Shots', homeValue: '5', awayValue: '2' }],
    events: [{ id: 'goal-1' }], commentary: [{ id: 'comment-1' }], shotsMap: [{ id: 'shot-1' }],
    homeLineup: { starters: [{ name: 'Home player' }] },
    awayLineup: { starters: [{ name: 'Away player' }] },
    lineupsConfirmed: true, updatedAt: 100,
  } as unknown as FootballMatchDetails;
  it('keeps already published data when a score-only provider returns', () => {
    const partial: FootballMatchDetails = {
      eventId: 'espn-1', source: 'livescore', homeScore: '1', awayScore: '0',
      stats: [], events: [], commentary: [], shotsMap: [], updatedAt: 200,
    };
    const merged = mergeMatchSnapshot(full, partial);
    expect(merged.homeScore).toBe('1');
    expect(merged.stats).toEqual(full.stats);
    expect(merged.events).toEqual(full.events);
    expect(merged.commentary).toEqual(full.commentary);
    expect(merged.shotsMap).toEqual(full.shotsMap);
    expect(merged.homeLineup).toEqual(full.homeLineup);
    expect(merged.awayLineup).toEqual(full.awayLineup);
  });
  it('does not carry data to a different match', () => {
    const other: FootballMatchDetails = { eventId: 'espn-2', source: 'espn', stats: [], events: [] };
    expect(mergeMatchSnapshot(full, other)).toEqual(other);
  });
  it('does not replace available data with a provider outage', () => {
    expect(mergeMatchSnapshot(full, {eventId:'espn-1', source:'none', stats:[], events:[]})).toEqual(full);
  });
});
