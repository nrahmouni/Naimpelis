// The cheer squads: a troupe in each club's colours on the track behind each goal, with skirts
// and pom-poms, dancing a routine that turns into high kicks and leaps when their side scores.
import { PITCH } from './config.js';
import { buildPlayerModel } from './player-model.js';

const PER_SIDE = 6;

export function buildCheerSquads(scene, world, random) {
  const dancers = [];
  for (const team of world.teams) {
    // A side's squad stands behind the goal it attacks in the first half, in front of its own fans.
    const end = Math.sign(team.dir) || 1;
    for (let i = 0; i < PER_SIDE; i++) {
      const flank = i < PER_SIDE / 2 ? -1 : 1;
      const k = i % (PER_SIDE / 2);
      const z = flank * (PITCH.goalWidth / 2 + 2.2 + k * 1.5);
      const x = end * (PITCH.halfLength + 2.9 - k * 0.15);
      const model = buildPlayerModel({ isKeeper: false, number: 0 }, team.def, random, { cheer: true });
      model.position.set(x, 0, z);
      model.rotation.y = end > 0 ? -Math.PI / 2 : Math.PI / 2;
      model.scale.setScalar(0.92);
      scene.add(model);
      dancers.push({ model, team: team.index, offset: k * 0.35 + (flank > 0 ? 0.15 : 0), x });
    }
  }
  // Each squad keeps its own beat and mood, advanced a frame at a time (see updateCheerSquads).
  return { dancers, beat: [0, 0], mood: [0, 0] };
}

const ease = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
/** 0 below a, 1 above b, eased between: moves blend in as the mood rises instead of switching on. */
const blendIn = (v, a, b) => ease((v - a) / (b - a));

/**
 * The routine: arms punched up and down on the beat, then high kicks, leaps and turns when their
 * side scores. The beat is advanced by dt at the mood's tempo, so a goal speeds the dance up over
 * a second instead of jumping every dancer to a new place in the routine, and each move eases
 * between its two positions instead of snapping.
 */
export function updateCheerSquads(squads, time, excite, dt) {
  const step = Math.min(0.1, Math.max(0, dt));
  for (let t = 0; t < 2; t++) {
    squads.mood[t] += (excite[t] - squads.mood[t]) * Math.min(1, step * 2.5);
    squads.beat[t] += step * (2.2 + squads.mood[t] * 0.9);
  }
  for (const d of squads.dancers) {
    const rig = d.model.userData.rig;
    const e = squads.mood[d.team];
    const t = squads.beat[d.team] + d.offset * 2;
    const beat = Math.sin(t * Math.PI);
    // Arms go up through the first half of each beat and down through the second, eased.
    const up = ease(beat + 0.5);
    const kicks = blendIn(e, 0.25, 0.5);
    rig.body.position.set(0, Math.max(0, Math.sin(t * Math.PI * 2)) * (0.05 + e * 0.22), 0);
    rig.body.rotation.set(0, Math.sin(t * 0.8) * 0.6 * blendIn(e, 0.4, 0.7), 0);
    rig.torso.rotation.set(0, beat * 0.15, 0);
    for (const arm of rig.arms) {
      const s = arm.side;
      const low = 0.9 + e;
      const high = low + (2.7 - low) * up;
      arm.shoulder.rotation.set(-0.2 + (1 - up) * 0.5 * (s > 0 ? 1 : 0), 0, s * (high + Math.sin(t * 2) * 0.08));
      arm.elbow.rotation.set(-0.15, 0, 0);
    }
    const kick = Math.max(0, Math.sin(t * Math.PI + rig.legs[0].side)) * kicks;
    rig.legs[0].hip.rotation.set(-kick * 1.5, 0, -0.05);
    rig.legs[1].hip.rotation.set(-Math.max(0, -beat) * 1.5 * (0.15 + 0.85 * kicks), 0, 0.05);
    rig.legs[0].knee.rotation.set(0.05, 0, 0);
    rig.legs[1].knee.rotation.set(0.3 - 0.25 * up, 0, 0);
  }
}
