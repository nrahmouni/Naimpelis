import { describe, expect, it } from 'vitest';
import {
  buildFootballMatchChannels,
  doesScrapedEventMatchFixture,
  doesSingleTeamMatchCandidate,
} from './footballTeamMatcher.ts';
import { parseEspnSummaryFallback } from '../../services/footballHelpers/espnSummaryFallback.ts';

describe('footballTeamMatcher — team aliases and broadcaster guardrails', () => {
  it('matches ESPN short name Atlético with Atlético de Madrid without confusing rivals', () => {
    expect(doesSingleTeamMatchCandidate('Atlético', 'Atlético de Madrid')).toBe(true);
    expect(doesSingleTeamMatchCandidate('Atlético de Madrid', 'Atlético')).toBe(true);
    expect(doesSingleTeamMatchCandidate('Atlético', 'Real Madrid')).toBe(false);
    expect(doesSingleTeamMatchCandidate('Atlético', 'Athletic Club')).toBe(false);
    expect(doesSingleTeamMatchCandidate('Athletic', 'Athletic Club')).toBe(true);
    expect(doesSingleTeamMatchCandidate('Inter', 'Inter Milan')).toBe(true);
    expect(doesSingleTeamMatchCandidate('Inter', 'AC Milan')).toBe(false);
  });

  it('matches FutbolVivo fixture titles for Atlético vs Valencia', () => {
    expect(
      doesScrapedEventMatchFixture('Atlético', 'Valencia', {
        title: 'Atlético de Madrid vs Valencia',
        homeTeam: 'Atlético de Madrid',
        awayTeam: 'Valencia',
      })
    ).toBe(true);
    expect(
      doesScrapedEventMatchFixture('Atlético', 'Valencia', {
        title: 'Arsenal vs Bournemouth',
        homeTeam: 'Arsenal',
        awayTeam: 'Bournemouth',
      })
    ).toBe(false);
  });

  it.each(['esp.1', 'live.laliga'])('never assigns DAZN 1 Premier League streams to %s', (slug) => {
    const tracks = buildFootballMatchChannels({
      matchId: 'fb-401882776',
      homeTeam: 'Atlético',
      awayTeam: 'Valencia',
      statusState: 'live',
      league: {
        slug,
        leagueName: 'LaLiga EA Sports',
        regionName: 'España',
        regionFlagUrl: 'https://flagcdn.com/w40/es.png',
        priority: 1,
        broadcasterProfile: 'laliga',
      },
      scrapedMatches: [],
      verifiedSchedule: {
        checked: true,
        esBroadcasterNames: ['DAZN LaLiga'],
        enBroadcasterNames: [],
        hkBroadcasterNames: [],
        twBroadcasterNames: [],
        zhBroadcasterNames: [],
        epgMatches: [],
      },
    });

    for (const tr of tracks) {
      expect(tr.sourceUrl).not.toContain('vod-4k/397509');
      expect(tr.sourceUrl).not.toContain('shark-pro/729724');
      expect(/\bdazn\s*1\b/i.test(tr.label || '') && !/la\s*liga/i.test(tr.label || '')).toBe(false);
    }
  });

  it('attaches RBTV+ curated channels and StreamXHD live feeds while respecting Movistar/DAZN exclusivity', () => {
    const uclTracks = buildFootballMatchChannels({
      matchId: 'fb-ucl-test',
      homeTeam: 'Inter',
      awayTeam: 'Bayern',
      statusState: 'live',
      league: {
        slug: 'uefa.champions',
        leagueName: 'Champions League',
        regionName: 'Europa',
        regionFlagUrl: '',
        priority: 2,
        broadcasterProfile: 'uefa',
      },
      scrapedMatches: [
        {
          title: 'Inter vs Bayern',
          is247Channel: false,
          channels: [
            {
              label: 'ESPN',
              lang: 'ES',
              quality: '1080p',
              sourceUrl: 'https://streamxhd1.com/live1.php?stream=espn',
              resolverType: 'sports_channel',
            },
          ],
        },
      ],
      verifiedSchedule: {
        checked: true,
        esBroadcasterNames: ['M+ Liga de Campeones'],
        enBroadcasterNames: [],
        hkBroadcasterNames: [],
        twBroadcasterNames: [],
        zhBroadcasterNames: [],
        epgMatches: [],
      },
    });

    expect(uclTracks.some((tr) => tr.id.includes('-rbtv-') && tr.label.startsWith('RBTV+'))).toBe(true);
    expect(uclTracks.some((tr) => tr.sourceUrl.includes('streamxhd1.com/live1.php?stream=espn'))).toBe(true);

    const movistarOnlyTracks = buildFootballMatchChannels({
      matchId: 'fb-laliga-mov-only',
      homeTeam: 'Real Madrid',
      awayTeam: 'Osasuna',
      statusState: 'live',
      league: {
        slug: 'esp.1',
        leagueName: 'LaLiga EA Sports',
        regionName: 'España',
        regionFlagUrl: '',
        priority: 1,
        broadcasterProfile: 'laliga',
      },
      scrapedMatches: [],
      verifiedSchedule: {
        checked: true,
        esBroadcasterNames: ['M+ LaLiga'],
        enBroadcasterNames: [],
        hkBroadcasterNames: [],
        twBroadcasterNames: [],
        zhBroadcasterNames: [],
        epgMatches: [],
      },
    });

    expect(movistarOnlyTracks.some((tr) => tr.id.includes('-rbtv-'))).toBe(true);
    expect(movistarOnlyTracks.some((tr) => /\bdazn\b/i.test(tr.label || ''))).toBe(false);
  });
});

describe('parseEspnSummaryFallback — ratings, tactical coords, stats, and standings', () => {
  it('derives player ratings, team avgRating, formation layout coords, full stats, and standings', () => {
    const parsed = parseEspnSummaryFallback(
      {
        header: {
          league: { name: 'Spanish LALIGA' },
          competitions: [
            {
              status: { type: { state: 'in', name: 'STATUS_IN_PROGRESS' }, displayClock: "56'" },
              competitors: [
                { homeAway: 'home', score: '2', team: { id: '1068', shortDisplayName: 'Atlético' } },
                { homeAway: 'away', score: '2', team: { id: '94', shortDisplayName: 'Valencia' } },
              ],
            },
          ],
        },
        boxscore: {
          teams: [
            {
              team: { id: '1068' },
              statistics: [
                { name: 'possessionPct', displayValue: '58.4' },
                { name: 'totalShots', displayValue: '12' },
                { name: 'shotsOnTarget', displayValue: '5' },
                { name: 'passPct', displayValue: '87' },
                { name: 'interceptions', displayValue: '9' },
              ],
            },
            {
              team: { id: '94' },
              statistics: [
                { name: 'possessionPct', displayValue: '41.6' },
                { name: 'totalShots', displayValue: '8' },
                { name: 'shotsOnTarget', displayValue: '4' },
                { name: 'passPct', displayValue: '79' },
                { name: 'interceptions', displayValue: '6' },
              ],
            },
          ],
        },
        rosters: [
          {
            homeAway: 'home',
            formation: '4-4-2',
            team: { displayName: 'Atlético Madrid' },
            roster: Array.from({ length: 11 }, (_, idx) => ({
              starter: true,
              formationPlace: idx + 1,
              jersey: String(idx + 1),
              position: { abbreviation: idx === 0 ? 'G' : 'M' },
              athlete: { id: `h-${idx + 1}`, displayName: `Home Player ${idx + 1}` },
              stats: idx === 10 ? [{ name: 'totalGoals', value: 2 }] : [{ name: 'appearances', value: 1 }],
            })),
          },
          {
            homeAway: 'away',
            formation: '4-4-1-1',
            team: { displayName: 'Valencia' },
            roster: Array.from({ length: 11 }, (_, idx) => ({
              starter: true,
              formationPlace: idx + 1,
              jersey: String(idx + 1),
              position: { abbreviation: idx === 0 ? 'G' : 'M' },
              athlete: { id: `a-${idx + 1}`, displayName: `Away Player ${idx + 1}` },
              stats: [{ name: 'appearances', value: 1 }],
            })),
          },
        ],
        standings: {
          groups: [
            {
              header: 'Spanish LALIGA',
              standings: {
                entries: [
                  {
                    team: { id: '1068', displayName: 'Atlético Madrid', abbreviation: 'ATM' },
                    stats: [
                      { name: 'rank', value: 3 },
                      { name: 'gamesPlayed', value: 30 },
                      { name: 'wins', value: 18 },
                      { name: 'ties', value: 6 },
                      { name: 'losses', value: 6 },
                      { name: 'points', value: 60 },
                    ],
                  },
                ],
              },
            },
          ],
        },
      },
      '401882776'
    );

    expect(parsed.homeLineup?.avgRating).toBeDefined();
    expect(parsed.homeLineup?.starters.length).toBe(11);
    expect(parsed.homeLineup?.starters[0].layout).toEqual({ x: 0.5, y: 0.11 });
    expect(Number(parsed.homeLineup?.starters[10].rating)).toBeGreaterThan(8.0);
    expect(parsed.stats.some((s) => s.key === 'teamRating')).toBe(true);
    expect(parsed.stats.some((s) => s.key === 'passPct')).toBe(true);
    expect(parsed.standings?.groups[0].all[0].teamName).toBe('Atlético Madrid');
    expect(parsed.standings?.groups[0].all[0].isHomeTeam).toBe(true);
  });
});
