// The commentator: one line of live commentary for each moment worth a word (shots, saves,
// tackles, tricks, acrobatics, goals, restarts, changes of plan), with the minute in front.
import { PITCH } from './config.js';
import { matchMinute } from './match-rules.js';

const pick = (world, list) => list[Math.floor(world.rng ? (world.time * 7.31) % list.length : 0)];

function metresOut(world, p) {
  const team = world.teams[p.team];
  return Math.round(Math.hypot(team.dir * PITCH.halfLength - p.x, p.z));
}

/** A line for this event, or null when the commentator lets it pass. */
export function commentaryFor(world, e) {
  const keeperOf = (team) => world.teams[team].players[0].name;
  switch (e.type) {
    case 'shot': {
      if (e.kind && e.kind !== 'shot' && e.kind !== 'finesse') return null;
      const d = metresOut(world, e.player);
      if (e.kind === 'finesse') return `${e.player.name} tries to curl one into the far corner from ${d} metres…`;
      return pick(world, [
        `${e.player.name} lets fly from ${d} metres!`,
        `${e.player.name} shoots from ${d} metres — ${keeperOf(1 - e.player.team)} at full stretch!`,
        `Strike from ${e.player.name}, ${d} metres out!`,
      ]);
    }
    case 'acrobatic':
      return {
        bicycle: `${e.player.name} goes for the bicycle kick!`,
        volley: `${e.player.name} meets it on the volley!`,
        header: `${e.player.name} throws himself at it — diving header!`,
      }[e.kind];
    case 'save':
      return e.parried ? `${e.player.name} tips it round the post!` : `Great save by ${e.player.name}!`;
    case 'tackle':
      return e.won ? (e.slide ? `Sliding tackle from ${e.player.name} — clean as you like.` : `${e.player.name} wins it back.`) : null;
    case 'skill':
      return e.kind === 'roulette' ? `${e.player.name} spins away with a roulette!` : `${e.player.name} flicks it over his marker!`;
    case 'goal': {
      const r = e.record;
      if (r.ownGoal) return `Own goal! ${r.name} turns it into his own net.`;
      const how = { bicycle: 'an overhead kick', volley: 'a thunderous volley', header: 'a diving header', finesse: 'a curler into the corner' }[r.kind];
      return `GOAL! ${r.name}${how ? ` with ${how}` : ''}${r.assist ? `, set up by ${r.assist}` : ''}!`;
    }
    case 'setpiece':
      return e.kind === 'corner' ? `Corner to ${world.teams[e.team].def.name}.` : null;
    case 'tactic':
      return `${world.teams[e.team].def.name} switch to ${['a deep block', 'a balanced shape', 'a high press'][e.tactic]}.`;
    case 'press':
      return `${world.teams[e.team].def.name} press the man on the ball.`;
    case 'halftime':
      return `Half time: ${world.teams[0].def.display} ${world.teams[0].score} – ${world.teams[1].score} ${world.teams[1].def.display}.`;
    case 'fulltime':
      return `Full time at the Harbour Cup.`;
    default:
      return null;
  }
}

/** The minute stamp for a commentary line: 80' (or 45+1'). */
export function commentaryMinute(world) {
  const m = Math.floor(matchMinute(world)) + 1;
  const cap = world.half * 45;
  return m > cap ? `${cap}+${m - cap}'` : `${m}'`;
}
