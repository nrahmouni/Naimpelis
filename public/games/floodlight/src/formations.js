// Seven-a-side formations. Each slot is where a player stands in a team attacking +x, in metres
// from its own goal line (x up the pitch, z across it), with the role that sets how he moves off
// the ball (team-shape.js): LB, RB and CB hold the back line, LM, RM and CM shuttle and arrive late
// in the box, ST leads the line. Slot 0 is the keeper, slot 4 the kick-off partner and slot 6 the
// kick-off taker; numbers are the shirt numbers by slot.

const GK = { role: 'GK', x: 1.8, z: 0 };

export const FORMATIONS = {
  '2-3-1': {
    label: '2-3-1',
    blurb: 'Two at the back, a midfield three and a lone striker: the balanced shape.',
    numbers: [1, 3, 2, 7, 8, 11, 9],
    slots: [GK, { role: 'LB', x: 15, z: -10 }, { role: 'RB', x: 15, z: 10 }, { role: 'LM', x: 30, z: -14 },
      { role: 'CM', x: 27, z: 0 }, { role: 'RM', x: 30, z: 14 }, { role: 'ST', x: 44, z: 0 }],
  },
  '3-2-1': {
    label: '3-2-1',
    blurb: 'A back three behind two wide shuttlers: hard to break down, quick to spring.',
    numbers: [1, 3, 2, 7, 5, 11, 9],
    slots: [GK, { role: 'LB', x: 13, z: -12 }, { role: 'RB', x: 13, z: 12 }, { role: 'LM', x: 29, z: -10 },
      { role: 'CB', x: 10, z: 0 }, { role: 'RM', x: 29, z: 10 }, { role: 'ST', x: 44, z: 0 }],
  },
  '2-2-2': {
    label: '2-2-2',
    blurb: 'Two strikers to press their back line and attack every cross.',
    numbers: [1, 3, 2, 7, 10, 11, 9],
    slots: [GK, { role: 'LB', x: 15, z: -9 }, { role: 'RB', x: 15, z: 9 }, { role: 'LM', x: 29, z: -13 },
      { role: 'ST', x: 41, z: -5 }, { role: 'RM', x: 29, z: 13 }, { role: 'ST', x: 43, z: 5 }],
  },
  '3-1-2': {
    label: '3-1-2',
    blurb: 'A back three, one holding midfielder and a strike pair through the middle.',
    numbers: [1, 3, 2, 5, 8, 10, 9],
    slots: [GK, { role: 'LB', x: 13, z: -12 }, { role: 'RB', x: 13, z: 12 }, { role: 'CB', x: 10, z: 0 },
      { role: 'CM', x: 27, z: 0 }, { role: 'ST', x: 42, z: -6 }, { role: 'ST', x: 42, z: 6 }],
  },
};

export const FORMATION_KEYS = Object.keys(FORMATIONS);

/** The back line: these roles hold their line behind the ball. */
export const isDefender = (role) => role === 'LB' || role === 'RB' || role === 'CB';
