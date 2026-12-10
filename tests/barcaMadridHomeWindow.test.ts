import { describe, expect, it } from 'vitest';
import type { SportsMatch } from '../src/types';
import {
  BARCA_MADRID_PRE_KICKOFF_WINDOW_MS,
  getBarcaMadridBannerDisplayMeta,
  getBarcaMadridHomeMatches,
  getPreferredBarcaMadridChannelIndex,
  isBarcaOrMadridHomeReadyMatch,
  isBlocked1001TrackLabel,
  isFirstTeamBarcelonaOrRealMadridName,
  pickTodaySpecialMatch,
} from '../src/components/home/barcaMadridHomeHelper';
import { sortTracksWithDaznPriority } from '../server/routes/sportsHelpers/footballTeamMatcher';
import {
  areFootballFixtureCategoriesCompatible,
  doFootballTeamNamesMatch,
} from '../server/services/footballHelpers/teamMatchingAndFotmobDay';
import {
  findLiveScoreMatchInPool,
  parseLiveScoreEsdToMs,
  type LiveScoreFixtureHit,
} from '../server/services/footballHelpers/liveScoreFallback';

function makeMatch(overrides: Partial<SportsMatch> & {
  homeTeam?: string;
  awayTeam?: string;
  statusState?: 'live' | 'upcoming' | 'finished';
  statusLabel?: string;
  kickoffMs?: number;
  kickoffTime?: string;
  leagueSlug?: string;
  leagueName?: string;
}): SportsMatch {
  const homeTeam = overrides.homeTeam ?? 'Real Madrid';
  const awayTeam = overrides.awayTeam ?? 'Celta Vigo';
  return {
    id: overrides.id ?? 'fb-test-1',
    title: `${homeTeam} vs ${awayTeam}`,
    competition: overrides.competition ?? 'España: LaLiga EA Sports',
    sport: overrides.sport ?? 'soccer',
    time: overrides.time ?? (overrides.kickoffTime || '21:00'),
    isLive: overrides.isLive ?? overrides.statusState === 'live',
    is247Channel: overrides.is247Channel ?? false,
    channels: overrides.channels ?? [
      {
        id: 'ch-en',
        label: 'Sky Sports UK (EN)',
        lang: 'EN',
        quality: '1080p',
        sourceUrl: 'https://example.com/en.m3u8',
        resolverType: 'sports_channel',
      },
      {
        id: 'ch-es',
        label: 'DAZN LaLiga HD (Oficial · Guía TV)',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://example.com/es.m3u8',
        resolverType: 'sports_channel',
      },
    ],
    matchMeta: {
      eventId: '100',
      leagueSlug: overrides.leagueSlug ?? 'esp.1',
      leagueName: overrides.leagueName ?? 'LaLiga EA Sports',
      homeTeam,
      awayTeam,
      homeShort: homeTeam.slice(0, 3).toUpperCase(),
      awayShort: awayTeam.slice(0, 3).toUpperCase(),
      homeScore: overrides.matchMeta?.homeScore ?? '-',
      awayScore: overrides.matchMeta?.awayScore ?? '-',
      statusState: overrides.statusState ?? 'upcoming',
      statusLabel: overrides.statusLabel ?? 'Por empezar',
      kickoffMs: overrides.kickoffMs,
      kickoffTime: overrides.kickoffTime ?? '21:00',
    },
  };
}

describe('Barcelona / Real Madrid Home 30-minute direct playback window', () => {
  const baseNow = 1_800_000_000_000;

  it('matches only first-team FC Barcelona and Real Madrid clubs', () => {
    expect(isFirstTeamBarcelonaOrRealMadridName('Barcelona')).toBe(true);
    expect(isFirstTeamBarcelonaOrRealMadridName('FC Barcelona')).toBe(true);
    expect(isFirstTeamBarcelonaOrRealMadridName('Barça')).toBe(true);
    expect(isFirstTeamBarcelonaOrRealMadridName('Real Madrid')).toBe(true);
    expect(isFirstTeamBarcelonaOrRealMadridName('Real Madrid CF')).toBe(true);

    expect(isFirstTeamBarcelonaOrRealMadridName('Real Madrid C')).toBe(false);
    expect(isFirstTeamBarcelonaOrRealMadridName('Real Madrid Castilla')).toBe(false);
    expect(isFirstTeamBarcelonaOrRealMadridName('Barcelona SC')).toBe(false);
    expect(isFirstTeamBarcelonaOrRealMadridName('Barcelona Atlètic')).toBe(false);
    expect(isFirstTeamBarcelonaOrRealMadridName('FC Barcelona Femení')).toBe(false);
    expect(isFirstTeamBarcelonaOrRealMadridName('Atlético Madrid')).toBe(true);
    expect(isFirstTeamBarcelonaOrRealMadridName('Sevilla FC')).toBe(false);
  });

  it('hides match at 30m01s before kickoff and shows it at exact 30m00s before kickoff', () => {
    expect(BARCA_MADRID_PRE_KICKOFF_WINDOW_MS).toBe(30 * 60 * 1000);
    const tooEarly = makeMatch({
      homeTeam: 'FC Barcelona',
      awayTeam: 'Sevilla',
      statusState: 'upcoming',
      kickoffMs: baseNow + BARCA_MADRID_PRE_KICKOFF_WINDOW_MS + 1000,
    });
    const exact30Min = makeMatch({
      homeTeam: 'FC Barcelona',
      awayTeam: 'Sevilla',
      statusState: 'upcoming',
      kickoffMs: baseNow + BARCA_MADRID_PRE_KICKOFF_WINDOW_MS,
    });
    const fifteenMinLeft = makeMatch({
      homeTeam: 'Real Madrid',
      awayTeam: 'Celta Vigo',
      statusState: 'upcoming',
      kickoffMs: baseNow + 15 * 60 * 1000,
    });

    expect(isBarcaOrMadridHomeReadyMatch(tooEarly, baseNow)).toBe(false);
    expect(isBarcaOrMadridHomeReadyMatch(exact30Min, baseNow)).toBe(true);
    expect(isBarcaOrMadridHomeReadyMatch(fifteenMinLeft, baseNow)).toBe(true);
  });

  it('shows live match with score and removes finished, other-club, or channelless matches', () => {
    const liveMatch = makeMatch({
      id: 'live-barca',
      homeTeam: 'Barcelona',
      awayTeam: 'Atlético Madrid',
      statusState: 'live',
      statusLabel: "67'",
      isLive: true,
      kickoffMs: baseNow - 70 * 60 * 1000,
    });
    liveMatch.matchMeta!.homeScore = '2';
    liveMatch.matchMeta!.awayScore = '1';

    const finishedMadrid = makeMatch({
      id: 'fin-madrid',
      homeTeam: 'Real Madrid',
      awayTeam: 'Valencia',
      statusState: 'finished',
      statusLabel: 'Final',
      isLive: false,
      kickoffMs: baseNow - 130 * 60 * 1000,
    });

    const finishedPenalties = makeMatch({
      id: 'fin-pen',
      homeTeam: 'Real Madrid',
      awayTeam: 'Getafe',
      statusState: 'upcoming',
      statusLabel: 'FT-PEN',
      isLive: false,
      kickoffMs: baseNow - 125 * 60 * 1000,
    });

    const otherClubLive = makeMatch({
      id: 'other-club',
      homeTeam: 'Betis',
      awayTeam: 'Sevilla',
      statusState: 'live',
      isLive: true,
      kickoffMs: baseNow - 30 * 60 * 1000,
    });

    const reserveMadridC = makeMatch({
      id: 'rm-c',
      homeTeam: 'Real Madrid C',
      awayTeam: 'Numancia',
      statusState: 'live',
      isLive: true,
      kickoffMs: baseNow - 40 * 60 * 1000,
    });

    const noChannelsBarca = makeMatch({
      id: 'no-ch',
      homeTeam: 'Barcelona',
      awayTeam: 'Betis',
      statusState: 'live',
      isLive: true,
      kickoffMs: baseNow - 20 * 60 * 1000,
      channels: [],
    });

    const womenMatch = makeMatch({
      id: 'fem',
      homeTeam: 'FC Barcelona',
      awayTeam: 'Chelsea',
      leagueSlug: 'uefa.wchampions',
      leagueName: 'UEFA Women Champions League',
      statusState: 'live',
      isLive: true,
      kickoffMs: baseNow - 20 * 60 * 1000,
    });

    const basketMatch = makeMatch({
      id: 'basket',
      homeTeam: 'Real Madrid',
      awayTeam: 'Barcelona',
      leagueSlug: 'esp.acb',
      leagueName: 'Liga Endesa Baloncesto',
      statusState: 'live',
      isLive: true,
      kickoffMs: baseNow - 20 * 60 * 1000,
    });

    const visible = getBarcaMadridHomeMatches(
      [
        finishedMadrid,
        finishedPenalties,
        otherClubLive,
        reserveMadridC,
        noChannelsBarca,
        womenMatch,
        basketMatch,
        liveMatch,
      ],
      baseNow
    );

    expect(visible.map((m) => m.id)).toEqual(['live-barca']);

    const meta = getBarcaMadridBannerDisplayMeta(liveMatch, baseNow, 'es');
    expect(meta.isLiveNow).toBe(true);
    expect(meta.hasScore).toBe(true);
    expect(meta.statusHeadline).toContain('EN DIRECTO');
    expect(meta.statusHeadline).toContain("67'");
  });

  it('picks preferred language channel index automatically', () => {
    const match = makeMatch({
      statusState: 'upcoming',
      kickoffMs: baseNow + 3 * 60 * 1000,
    });
    expect(getPreferredBarcaMadridChannelIndex(match, 'es')).toBe(1);
    expect(getPreferredBarcaMadridChannelIndex(match, 'en')).toBe(0);
  });

  it('rejects a future match (>30m away) even if erroneously tagged live upstream', () => {
    const prematureLive = makeMatch({
      id: 'fb-401915285',
      homeTeam: 'Barcelona',
      awayTeam: 'Man City',
      leagueSlug: 'uefa.champions',
      leagueName: 'Champions League',
      statusState: 'live',
      statusLabel: 'Descanso',
      isLive: true,
      kickoffMs: baseNow + 8 * 60 * 60 * 1000,
    });
    prematureLive.matchMeta!.homeScore = '1';
    prematureLive.matchMeta!.awayScore = '3';

    expect(isBarcaOrMadridHomeReadyMatch(prematureLive, baseNow)).toBe(false);
    const meta = getBarcaMadridBannerDisplayMeta(prematureLive, baseNow, 'es');
    expect(meta.isLiveNow).toBe(false);
    expect(meta.hasScore).toBe(false);
  });
});

describe('Football live score anti-contamination (Youth U19 / Women / Kickoff drift)', () => {
  it('never matches senior clubs with U19 / reserve squads', () => {
    expect(doFootballTeamNamesMatch('Barcelona', 'Barcelona U19')).toBe(false);
    expect(doFootballTeamNamesMatch('Man City', 'Manchester City U19')).toBe(false);
    expect(doFootballTeamNamesMatch('Real Madrid', 'Real Madrid Castilla')).toBe(false);
    expect(doFootballTeamNamesMatch('Barcelona', 'Barcelona B')).toBe(false);
    expect(doFootballTeamNamesMatch('Barcelona U19', 'FC Barcelona U19')).toBe(true);
    expect(doFootballTeamNamesMatch('Barcelona', 'FC Barcelona')).toBe(true);
    expect(doFootballTeamNamesMatch('Man City', 'Manchester City')).toBe(true);
  });

  it('prevents UEFA Youth League live halftime score from overwriting evening Champions League fixture', () => {
    const youthKickoffMs = parseLiveScoreEsdToMs('20261208110000');
    const seniorKickoffMs = Date.UTC(2026, 11, 8, 20, 0, 0);
    const middayNowMs = Date.UTC(2026, 11, 8, 11, 53, 0);

    expect(youthKickoffMs).toBe(Date.UTC(2026, 11, 8, 11, 0, 0));
    expect(
      areFootballFixtureCategoriesCompatible(
        'uefa.champions Champions League Barcelona Man City',
        'UEFA Youth League · Champions League Path Barcelona U19 Manchester City U19'
      )
    ).toBe(false);

    const pool: LiveScoreFixtureHit[] = [
      {
        source: 'livescore',
        liveScoreId: 'youth-1',
        tournamentName: 'UEFA Youth League · Champions League Path',
        homeTeam: 'Barcelona U19',
        awayTeam: 'Manchester City U19',
        homeScore: '1',
        awayScore: '3',
        statusState: 'live',
        statusLabel: 'Descanso',
        kickoffMs: youthKickoffMs,
      },
      {
        source: 'livescore',
        liveScoreId: 'senior-1',
        tournamentName: 'Champions League · League Phase',
        homeTeam: 'Barcelona',
        awayTeam: 'Manchester City',
        homeScore: '2',
        awayScore: '1',
        statusState: 'live',
        statusLabel: "62'",
        kickoffMs: seniorKickoffMs,
      },
    ];

    // At 11:53 UTC, senior 20:00Z match must NOT match Youth U19 OR any live fixture 8h ahead
    const middayHit = findLiveScoreMatchInPool(pool, 'Barcelona', 'Man City', {
      kickoffMs: seniorKickoffMs,
      competitionContext: 'uefa.champions Champions League',
      nowMs: middayNowMs,
    });
    expect(middayHit).toBeNull();

    // At 21:05 UTC (during the real senior match), it DOES match the real senior fixture
    const realLiveHit = findLiveScoreMatchInPool(pool, 'Barcelona', 'Man City', {
      kickoffMs: seniorKickoffMs,
      competitionContext: 'uefa.champions Champions League',
      nowMs: seniorKickoffMs + 65 * 60 * 1000,
    });
    expect(realLiveHit?.liveScoreId).toBe('senior-1');
    expect(realLiveHit?.homeScore).toBe('2');
    expect(realLiveHit?.awayScore).toBe('1');
  });

  it('picks Barcelona vs Man City as today special match all day and rejects 1001 channels + prioritizes M+ Liga de Campeones', () => {
    const nowMs = Date.UTC(2026, 11, 8, 13, 0, 0);
    const barcaCity = makeMatch({
      id: 'fb-401915285',
      homeTeam: 'Barcelona',
      awayTeam: 'Man City',
      leagueSlug: 'uefa.champions',
      leagueName: 'Champions League',
      statusState: 'upcoming',
      kickoffMs: Date.UTC(2026, 11, 8, 20, 0, 0),
    });
    const youthBarca = makeMatch({
      id: 'fb-youth',
      homeTeam: 'Barcelona U19',
      awayTeam: 'Man City U19',
      leagueSlug: 'uefa.youth',
      leagueName: 'UEFA Youth League',
      statusState: 'live',
      isLive: true,
      kickoffMs: Date.UTC(2026, 11, 8, 11, 0, 0),
    });
    const atleti = makeMatch({
      id: 'fb-atleti',
      homeTeam: 'Atlético Madrid',
      awayTeam: 'Sevilla',
      leagueSlug: 'esp.1',
      leagueName: 'LaLiga EA Sports',
      statusState: 'upcoming',
      kickoffMs: Date.UTC(2026, 11, 8, 18, 0, 0),
    });

    expect(pickTodaySpecialMatch([youthBarca, atleti, barcaCity], nowMs)?.id).toBe('fb-401915285');

    expect(isBlocked1001TrackLabel('1001 La liga 1 FHD')).toBe(true);
    expect(isBlocked1001TrackLabel('1001 La liga 2 FHD')).toBe(true);
    expect(isBlocked1001TrackLabel('AR:1001 Sport')).toBe(true);
    expect(isBlocked1001TrackLabel('M+ Liga de Campeones FHD · Octopus TV')).toBe(false);

    const orderedUcl = sortTracksWithDaznPriority(
      [
        { id: 'dazn-1', label: 'ES: Dazn 1 FHD · VOD 4K', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/vod-4k/1.m3u8', resolverType: 'tdt_hls' },
        { id: 'mplus', label: 'ES| M+ PLUS FHD · Shark Pro', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/shark-pro/2.m3u8', resolverType: 'tdt_hls' },
        { id: 'mucl', label: 'ES| M+ Liga de Campeones FHD · Octopus TV', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/octopus-tv/3.m3u8', resolverType: 'tdt_hls' },
      ],
      'uefa.champions',
      'ES'
    );
    expect(orderedUcl.map((t) => t.id)).toEqual(['mucl', 'mplus', 'dazn-1']);
  });
});
