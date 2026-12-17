import type { FootballMatchDetails } from '../src/types.ts';

export function mergeMatchSnapshot(previous: FootballMatchDetails | null, incoming: FootballMatchDetails): FootballMatchDetails {
  if (!previous) return incoming;
  if (incoming.source === 'none') return previous;
  const sameMatch = (Boolean(previous.eventId && incoming.eventId && previous.eventId === incoming.eventId) ||
    Boolean(previous.fotmobMatchId && incoming.fotmobMatchId && previous.fotmobMatchId === incoming.fotmobMatchId) ||
    Boolean(previous.homeTeam && previous.awayTeam && previous.homeTeam === incoming.homeTeam && previous.awayTeam === incoming.awayTeam));
  if (!sameMatch) return incoming;
  if (previous.updatedAt && incoming.updatedAt && incoming.updatedAt < previous.updatedAt) return previous;
  return {
    ...previous, ...incoming,
    homeLineup: incoming.homeLineup?.starters?.length ? incoming.homeLineup : previous.homeLineup,
    awayLineup: incoming.awayLineup?.starters?.length ? incoming.awayLineup : previous.awayLineup,
    lineupsConfirmed: incoming.lineupsConfirmed || previous.lineupsConfirmed,
    stats: incoming.stats?.length ? incoming.stats : previous.stats,
    events: incoming.events?.length ? incoming.events : previous.events,
    commentary: incoming.commentary?.length ? incoming.commentary : previous.commentary,
    shotsMap: incoming.shotsMap?.length ? incoming.shotsMap : previous.shotsMap,
    momentum: incoming.momentum?.length ? incoming.momentum : previous.momentum,
    standings: incoming.standings?.groups?.length ? incoming.standings : previous.standings,
    statsByPeriod: incoming.statsByPeriod ? {
      all: incoming.statsByPeriod.all?.length ? incoming.statsByPeriod.all : previous.statsByPeriod?.all || [],
      firstHalf: incoming.statsByPeriod.firstHalf?.length ? incoming.statsByPeriod.firstHalf : previous.statsByPeriod?.firstHalf || [],
      secondHalf: incoming.statsByPeriod.secondHalf?.length ? incoming.statsByPeriod.secondHalf : previous.statsByPeriod?.secondHalf || [],
    } : previous.statsByPeriod,
    lastGoalSignal: incoming.lastGoalSignal || previous.lastGoalSignal,
    lastDisallowedSignal: incoming.lastDisallowedSignal || previous.lastDisallowedSignal,
  };
}
