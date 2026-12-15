// The screens around a match: the title menu (mode, club, opponent, formation, difficulty, match
// length), the Harbour Cup bracket, pause, and the full-time result with the scorers, the match statistics and the player of the match.
import { CLUBS, defaultRival, styleOf, uiColor } from './clubs.js';
import { ROUND_NAMES, cupRun, humanOpponent, humanTie } from './cup-bracket.js';
import { FORMATIONS, FORMATION_KEYS } from './formations.js';
import { DIFFICULTY } from './config.js';

export const LENGTHS = [
  { label: '3 min', seconds: 90 },
  { label: '5 min', seconds: 150 },
  { label: '8 min', seconds: 240 },
];

const KEYS = /[?&]platform=tv\b/.test(location.search) ? [['↑ ↓ ← →','Mover jugador'],['OK corto','Pase / presión'],['OK mantenido','Cargar disparo / entrada'],['Atrás','Volver a Riffan Games']] : [
  ['WASD / Arrows', 'move — Shift to sprint (watch your stamina)'],
  ['Mouse', 'aim passes and shots'],
  ['Hold Left Click', 'charge a shot — release to strike (power lifts it); with Shift: a finesse curler'],
  ['Right Click', 'pass to the highlighted team-mate'],
  ['Space', 'lofted through ball · without the ball: slide tackle'],
  ['Left Click (no ball)', 'tackle · Right Click: call a press'],
  ['Q · F', 'roulette spin · rainbow flick over a defender'],
  ['E', 'switch player · 1-3 mentality · C camera · P pause'],
];

/** A club button: the shirt colours and the club's short name. */
function clubButton(club, i, key, on) {
  return `<button class="btn club ${on ? 'on' : ''}" data-${key}="${i}"><i style="background:linear-gradient(90deg, ${club.shirt} 62%, ${club.shirtTrim} 62%)"></i>${club.display}</button>`;
}

/** A small pitch with the formation's seven players on it, your own goal on the left. */
function formationBoard(formation, colour) {
  const dots = formation.slots.map((s, i) => `<b style="left:${(s.x / 50) * 100}%;top:${50 + (s.z / 21) * 44}%;background:${i === 0 ? '#ffd23f' : colour}">${formation.numbers[i]}</b>`).join('');
  return `<div class="board"><i class="half"></i><i class="box"></i><i class="circle"></i>${dots}</div>`;
}

export function showTitle(root, options, onStart) {
  const pick = (list, key, current) => list.map((v, i) => `<button class="btn ${i === current ? 'on' : ''}" data-${key}="${i}">${v}</button>`).join('');
  const render = () => {
    const cup = options.mode === 1;
    if (options.rival === options.team) options.rival = defaultRival(options.team);
    const mine = CLUBS[options.team];
    const rival = CLUBS[options.rival];
    const shapeKey = options.formation ?? mine.formation;
    const shape = FORMATIONS[shapeKey];
    root.innerHTML = `
      <div class="screen"><div class="panel title-panel">
        <div class="title">FLOODLIGHT <span>DERBY</span></div>
        <div class="subtitle">SEVEN-A-SIDE NIGHT FOOTBALL · 16 CLUBS · 4 FORMATIONS · THE HARBOUR CUP</div>
        <div class="title-cols"><div class="title-left">
          <div class="row"><div class="lbl">MODE</div>${pick(['Friendly', 'Harbour Cup · 16-club knockout'], 'mode', options.mode)}</div>
          <div class="row top"><div class="lbl">YOUR CLUB</div><div class="clubs">${CLUBS.map((c, i) => clubButton(c, i, 'team', i === options.team)).join('')}</div></div>
          <div class="row blurb"><div class="lbl"></div><span>${mine.name} · ${styleOf(mine).label} · plays ${mine.formation} · rated ${mine.rating}</span></div>
          ${cup ? `<div class="row blurb cupnote"><div class="lbl">CUP</div><span>Four knockout rounds from the last sixteen to the final; a level tie goes to penalties.</span></div>
        <div class="row"><div class="lbl"></div><div class="cup-path">${ROUND_NAMES.map((n) => `<span>${n}</span>`).join('<i>›</i>')}<i>›</i><b>🏆</b></div></div>`
    : `<div class="row"><div class="lbl">OPPONENT</div><button class="btn" data-rival-step="-1">◀</button><div class="rival"><i style="background:linear-gradient(90deg, ${rival.shirt} 62%, ${rival.shirtTrim} 62%)"></i><b>${rival.name}</b><small>${styleOf(rival).label} · ${rival.formation} · rated ${rival.rating}</small></div><button class="btn" data-rival-step="1">▶</button></div>`}
        </div><div class="title-right">
          <div class="row"><div class="lbl">FORMATION</div>${pick(FORMATION_KEYS.map((k) => (k === mine.formation ? `${k}<sup>club</sup>` : k)), 'shape', FORMATION_KEYS.indexOf(shapeKey))}</div>
          <div class="row top"><div class="lbl"></div>${formationBoard(shape, uiColor(mine))}<span class="shape-blurb">${shape.blurb}</span></div>
          <div class="row"><div class="lbl">DIFFICULTY</div>${pick(Object.values(DIFFICULTY).map((d) => d.label), 'diff', options.difficulty)}</div>
          <div class="row blurb"><div class="lbl"></div><span>${Object.values(DIFFICULTY)[options.difficulty].blurb}</span></div>
          <div class="row"><div class="lbl">MATCH</div>${pick(LENGTHS.map((l) => l.label), 'len', options.length)}</div>
          <button class="btn primary" data-go>${cup ? 'ENTER THE CUP ▶' : 'KICK OFF ▶'}</button>
        </div></div>
        <div class="keys">${KEYS.map(([k, v]) => `<div><b>${k}</b><span>${v}</span></div>`).join('')}</div>
      </div></div>`;
    const bind = (key, field, after) => root.querySelectorAll(`[data-${key}]`).forEach((b) => b.addEventListener('click', () => { options[field] = +b.dataset[key]; after?.(); render(); }));
    bind('mode', 'mode');
    // A new club plays its own formation until you pick another.
    bind('team', 'team', () => { options.formation = null; });
    bind('diff', 'difficulty'); bind('len', 'length');
    root.querySelectorAll('[data-shape]').forEach((b) => b.addEventListener('click', () => { options.formation = FORMATION_KEYS[+b.dataset.shape]; render(); }));
    root.querySelectorAll('[data-rival-step]').forEach((b) => b.addEventListener('click', () => {
      const n = CLUBS.length;
      do options.rival = (options.rival + Number(b.dataset.rivalStep) + n) % n; while (options.rival === options.team);
      render();
    }));
    root.querySelector('[data-go]').addEventListener('click', () => { root.innerHTML = ''; onStart(options); });
  };
  render();
}

/** The cup bracket: three columns of ties, your club picked out, the next tie and its button. */
export function showCupBracket(root, cup, onPlay, onMenu) {
  const chip = (club, goals, won, pens) => {
    const c = CLUBS[club];
    const me = club === cup.human ? ' me' : '';
    return `<div class="bteam${won ? ' won' : ''}${me}"><i style="background:linear-gradient(135deg, ${c.shirt} 55%, ${c.shirtTrim} 55%)"></i><span>${c.display}</span><b>${goals ?? ''}${pens !== undefined && pens !== null ? `<sup>(${pens})</sup>` : ''}</b></div>`;
  };
  const tieHtml = (t) => `<div class="btie">${chip(t.a, t.ga, t.winner === t.a, t.pens?.[0])}${chip(t.b, t.gb, t.winner === t.b, t.pens?.[1])}</div>`;
  const columns = ROUND_NAMES.map((name, r) => {
    const ties = cup.rounds[r] ?? Array.from({ length: (CLUBS.length / 2) >> r }, () => null);
    return `<div class="bcol"><h4>${name}</h4>${ties.map((t) => (t ? tieHtml(t) : '<div class="btie empty"><div class="bteam">—</div><div class="bteam">—</div></div>')).join('')}</div>`;
  }).join('');
  const champ = cup.champion === null ? '<div class="bcup">🏆<span>?</span></div>'
    : `<div class="bcup won">🏆<span style="color:${uiColor(CLUBS[cup.champion])}">${CLUBS[cup.champion].display}</span><small>CUP WINNERS</small></div>`;
  const next = humanTie(cup);
  const headline = next ? `YOUR ${ROUND_NAMES[cup.round]}: ${CLUBS[cup.human].display} v ${CLUBS[humanOpponent(cup)].display}`
    : cup.champion === cup.human ? `${CLUBS[cup.human].display} ARE HARBOUR CUP CHAMPIONS!` : `${CLUBS[cup.human].display} ARE OUT · ${CLUBS[cup.champion].display} WIN THE CUP`;
  root.innerHTML = `<div class="screen"><div class="panel bracket">
    <div class="ft">HARBOUR CUP</div>
    <div class="bhead">16 CLUBS · ${headline}</div>
    <div class="bgrid">${columns}<div class="bcol"><h4>WINNERS</h4>${champ}</div></div>
    <div class="row" style="justify-content:center">${next ? `<button class="btn primary" data-play>PLAY ${ROUND_NAMES[cup.round]} ▶</button>` : ''}<button class="btn primary" style="background:rgba(255,255,255,0.12);color:#fff" data-menu>MAIN MENU</button></div>
  </div></div>`;
  root.querySelector('[data-play]')?.addEventListener('click', onPlay);
  root.querySelector('[data-menu]').addEventListener('click', onMenu);
}

export function showPause(root, onResume, onQuit) {
  root.innerHTML = `<div class="screen"><div class="panel" style="text-align:center">
    <div class="pause-title">PAUSED</div>
    <div class="row" style="justify-content:center;margin-top:18px"><button class="btn primary" data-r>RESUME</button><button class="btn primary" style="background:rgba(255,255,255,0.12);color:#fff" data-q>QUIT TO MENU</button></div>
    <div class="keys" style="text-align:left">${KEYS.map(([k, v]) => `<b>${k}</b><span>${v}</span>`).join('')}</div>
  </div></div>`;
  root.querySelector('[data-r]').addEventListener('click', onResume);
  root.querySelector('[data-q]').addEventListener('click', onQuit);
}

/** The best performer: goals, then assists by completed passes, saves and tackles. */
export function playerOfTheMatch(world) {
  let best = null, bv = -1;
  const [a, b] = world.teams;
  const winner = a.score === b.score ? -1 : a.score > b.score ? 0 : 1;
  for (const p of world.players) {
    const s = p.stats;
    const v = s.goals * 10 + s.passesDone * 0.5 + s.saves * 2.5 + s.tackles * 0.5 + s.shots * 0.6 + (p.team === winner ? 15 : 0);
    if (v > bv) { bv = v; best = p; }
  }
  return best;
}

export function matchStats(world) {
  const [a, b] = world.teams;
  const passes = (t) => t.players.reduce((n, p) => n + p.stats.passes, 0);
  const done = (t) => t.players.reduce((n, p) => n + p.stats.passesDone, 0);
  const pa = a.stats.possession, pb = b.stats.possession;
  const share = pa + pb > 0 ? Math.round((pa / (pa + pb)) * 100) : 50;
  return [
    ['POSSESSION', `${share}%`, `${100 - share}%`, share, 100 - share],
    ['SHOTS', a.stats.shots, b.stats.shots],
    ['ON TARGET', a.stats.onTarget, b.stats.onTarget],
    ['PASSES COMPLETED', `${done(a)}/${passes(a)}`, `${done(b)}/${passes(b)}`, done(a), done(b)],
    ['TACKLES WON', a.stats.tackles, b.stats.tackles],
    ['SAVES', a.stats.saves, b.stats.saves],
    ['CORNERS', a.stats.corners, b.stats.corners],
  ];
}

/**
 * The full-time screen. next: { label, onNext } for the main button (REMATCH, or CONTINUE in the
 * cup); cupLine: how your cup tie went, shown under the score; cup: the cup, for your run in it.
 */
export function showFullTime(root, world, next, onMenu, cupLine = '', cup = null) {
  const [a, b] = world.teams;
  const how = { bicycle: 'bicycle kick', volley: 'volley', header: 'diving header', finesse: 'curler' };
  const goalsOf = (i) => world.goals.filter((g) => g.team === i).map((g) => `⚽ ${g.name}${g.ownGoal ? ' (OG)' : ''} ${g.minute}'${how[g.kind] ? ` <i style="color:#7dfcff">${how[g.kind]}</i>` : ''}`).join('<br>');
  const stats = matchStats(world).map(([name, va, vb, na, nb]) => {
    const x = na ?? va, y = nb ?? vb;
    const total = (x + y) || 1;
    return `<div class="stat"><span>${va}</span><div><div class="name">${name}</div><div class="bars"><div style="width:${(x / total) * 100}%;background:${uiColor(a.def)}"></div><div style="flex:1;background:${uiColor(b.def)}"></div></div></div><span class="v2">${vb}</span></div>`;
  }).join('');
  const motm = playerOfTheMatch(world);
  const winner = a.score === b.score ? (cupLine ? 'LEVEL AT FULL TIME · DECIDED ON PENALTIES' : 'HONOURS EVEN') : `${(a.score > b.score ? a : b).def.name.toUpperCase()} WIN`;
  const run = cup ? cupRun(cup).map((r) => `<span class="${r.won ? 'won' : 'lost'}">${r.round} <b>${r.mine}–${r.theirs}${r.pens ? ` (${r.pens[0]}–${r.pens[1]} p)` : ''}</b> v ${CLUBS[r.opponent].display} ${r.won ? '✓' : '✗'}</span>`).join('') : '';
  const trophy = cup && cup.champion === cup.human ? '<div class="ft-trophy">🏆</div>' : '';
  root.innerHTML = `<div class="screen" style="background:radial-gradient(ellipse at center, rgba(8,12,30,0.15), rgba(4,6,16,0.45))"><div class="panel result">
    ${trophy}<div class="ft">FULL TIME</div>
    <div class="final">
      <div class="fteam"><i style="background:${uiColor(a.def)}"></i>${a.def.display}</div>
      <div class="fscore">${a.score} – ${b.score}</div>
      <div class="fteam"><i style="background:${uiColor(b.def)}"></i>${b.def.display}</div>
    </div>
    ${world.cupRound !== null ? `<div class="cupline">HARBOUR CUP ${world.cupRound}${cupLine ? ` · ${cupLine}` : ''}</div>` : ''}
    <div style="text-align:center;color:#9fb3d9;letter-spacing:3px;font-weight:800;margin-bottom:8px">${winner}</div>
    <div class="goals"><div>${goalsOf(0)}</div><div>${goalsOf(1)}</div></div>
    ${run ? `<div class="cuprun">CUP RUN ${run}</div>` : ''}
    ${stats}
    <div class="motm">PLAYER OF THE MATCH · <b>${motm.name.toUpperCase()}</b> (${world.teams[motm.team].def.display}) — ${motm.isKeeper ? `${motm.stats.saves} saves` : `${motm.stats.goals} goals, ${motm.stats.shots} shots, ${motm.stats.passesDone} passes completed`}</div>
    <div class="row" style="justify-content:center"><button class="btn primary" data-re>${next.label}</button><button class="btn primary" style="background:rgba(255,255,255,0.12);color:#fff" data-menu>MAIN MENU</button></div>
  </div></div>`;
  root.querySelector('[data-re]').addEventListener('click', next.onNext);
  root.querySelector('[data-menu]').addEventListener('click', onMenu);
}
