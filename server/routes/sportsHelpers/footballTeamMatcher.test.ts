import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildFootballMatchChannels } from './footballTeamMatcher.ts';
import { detectSportKind } from './sportsAgendaScraper.ts';

describe('footballTeamMatcher & sportsAgendaScraper league-scoping guards', () => {
  it('classifies NHL, NFL, MLB, NBA, Tennis, and F1 separately from soccer', () => {
    assert.equal(detectSportKind('NHL Ice Hockey'), 'other');
    assert.equal(detectSportKind('NFL American Football'), 'other');
    assert.equal(detectSportKind('MLB Baseball'), 'other');
    assert.equal(detectSportKind('NBA Basketball'), 'basketball');
    assert.equal(detectSportKind('ATP Tennis'), 'tennis');
    assert.equal(detectSportKind('Formula 1 GP'), 'motor');
    assert.equal(detectSportKind('LaLiga EA Sports'), 'soccer');
  });

  it('never injects RBTV+ M+ LaLiga or beIN SPORTS N into NHL or non-Spanish unrelated fixtures', () => {
    const nhlChannels = buildFootballMatchChannels({
      matchId: 'fb-sxhd-38-st_louis',
      homeTeam: 'St. Louis Blues',
      awayTeam: 'Pittsburgh Penguins',
      statusState: 'live',
      league: {
        slug: 'live.nhl',
        regionName: 'NHL',
        leagueName: 'NHL',
        regionFlagUrl: 'https://flagcdn.com/w40/un.png',
        priority: 22,
        broadcasterProfile: 'europe',
      },
      scrapedMatches: [],
      verifiedSchedule: {
        esBroadcasterNames: [],
        enBroadcasterNames: [],
        hkBroadcasterNames: [],
        twBroadcasterNames: [],
        zhBroadcasterNames: [],
        epgMatches: [],
      } as any,
    });

    for (const tr of nhlChannels) {
      assert.equal(/mlaliga|daznlaliga|bein|campeones/i.test(`${tr.label} ${tr.sourceUrl}`), false, `Unexpected leak track: ${tr.label}`);
    }

    const krakenWithLiveScraped = buildFootballMatchChannels({
      matchId: 'fb-sxhd-41-seattle',
      homeTeam: 'Seattle Kraken',
      awayTeam: 'Dallas Stars',
      statusState: 'live',
      league: {
        slug: 'live.nhl',
        regionName: 'NHL',
        leagueName: 'NHL',
        regionFlagUrl: 'https://flagcdn.com/w40/un.png',
        priority: 22,
        broadcasterProfile: 'europe',
      },
      scrapedMatches: [
        {
          is247Channel: false,
          title: 'Seattle Kraken vs Dallas Stars',
          homeTeam: 'Seattle Kraken',
          awayTeam: 'Dallas Stars',
          channels: [
            {
              id: 's1',
              label: 'Disney+ 5',
              lang: 'EN',
              quality: '1080p',
              sourceUrl: 'https://streamxhd1.com/live1.php?stream=disney5',
              resolverType: 'sports_channel',
            },
          ],
        },
      ],
      verifiedSchedule: {
        esBroadcasterNames: [],
        enBroadcasterNames: [],
        hkBroadcasterNames: [],
        twBroadcasterNames: [],
        zhBroadcasterNames: [],
        epgMatches: [],
      } as any,
    });

    assert.equal(krakenWithLiveScraped.some((tr) => /mlaliga|daznlaliga|bein/i.test(tr.label)), false);
  });

  it('never leaks M+ LaLiga or DAZN LaLiga onto Chilean Primera Division fallback tracks', () => {
    const chileChannels = buildFootballMatchChannels({
      matchId: 'fb-chile-1',
      homeTeam: 'Coquimbo',
      awayTeam: 'U de Chile',
      statusState: 'live',
      league: {
        slug: 'chi.1',
        regionName: 'Chile',
        leagueName: 'Primera División',
        regionFlagUrl: 'https://flagcdn.com/w40/cl.png',
        priority: 25,
        broadcasterProfile: 'americas',
      },
      scrapedMatches: [
        {
          is247Channel: false,
          title: 'Coquimbo vs U de Chile',
          homeTeam: 'Coquimbo',
          awayTeam: 'U de Chile',
          channels: [
            {
              id: 'tnt-cl',
              label: 'TNT Sports Chile',
              lang: 'ES',
              quality: '1080p',
              sourceUrl: 'https://streamxhd1.com/live1.php?stream=tntsportschile',
              resolverType: 'sports_channel',
            },
          ],
        },
      ],
      verifiedSchedule: {
        esBroadcasterNames: [],
        enBroadcasterNames: [],
        hkBroadcasterNames: [],
        twBroadcasterNames: [],
        zhBroadcasterNames: [],
        epgMatches: [],
      } as any,
    });

    assert.equal(chileChannels.some((tr) => /mlaliga|dazn\s*laliga/i.test(tr.label)), false);
  });
});
