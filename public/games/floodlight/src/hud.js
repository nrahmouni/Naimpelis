// The broadcast graphics: scoreboard with clock and half, goal scorers, the team's mentality and
// possession, your player's card with stamina and shot power, a radar of the whole pitch, the
// controls strip and the big captions (GOAL!, SAVE!, CORNER, HALF TIME).
import { uiColor } from './clubs.js';
import { PITCH, TACTICS } from './config.js';
import { clockText } from './match-rules.js';
import { commentaryFor, commentaryMinute } from './commentary.js';

const FINISH_NAMES = { bicycle: 'BICYCLE KICK', volley: 'VOLLEY', header: 'DIVING HEADER', finesse: 'CURLER' };
const ROLE_NAMES = { GK: 'GOALKEEPER', LB: 'LEFT BACK', RB: 'RIGHT BACK', CB: 'CENTRE BACK', LM: 'LEFT MIDFIELD', CM: 'CENTRE MIDFIELD', RM: 'RIGHT MIDFIELD', ST: 'STRIKER' };

export function buildHud(root, world) {
  const [home, away] = world.teams.map((t) => t.def);
  root.innerHTML = `
    <div class="scoreboard">
      <div class="sb-team"><div class="sb-chip" style="background:${uiColor(home)}"></div><span>${home.display}</span></div>
      <div class="sb-score"><span data-s="0">0</span><span class="dash">–</span><span data-s="1">0</span></div>
      <div class="sb-team"><span>${away.display}</span><div class="sb-chip" style="background:${uiColor(away)}"></div></div>
      <div class="sb-clock"><div class="time">00:00</div><div class="half">1ST HALF</div></div>
    </div>
    ${world.cupRound ? `<div class="sb-comp">🏆 HARBOUR CUP · ${world.cupRound}</div>` : ''}
    <div class="scorers"></div>
    <div class="tactics">
      <h4>MENTALITY · ${home.display} · ${world.teams[0].formation.label}</h4>
      <div class="mentality">${TACTICS.map((t, i) => `<div data-t="${i}"><b>${i + 1}</b>${t.label}</div>`).join('')}</div>
      <div class="poss"><span class="pa">50%</span><span style="color:#9fb3d9">POSSESSION</span><span class="pb">50%</span></div>
      <div class="poss-bar"><div class="pba" style="background:${uiColor(home)};width:50%"></div><div class="pbb" style="background:${uiColor(away)};flex:1"></div></div>
      <div class="press-call"></div>
    </div>
    <div class="player-card">
      <div class="pc-top"><div class="pc-num" style="background:${uiColor(home)}">7</div><div><div class="pc-name">—</div><div class="pc-role">—</div></div></div>
      <div class="meter"><label><span>STAMINA</span><span class="st-v">100</span></label><div class="bar"><div class="fill st" style="width:100%;background:#5dff8a"></div></div></div>
      <div class="meter"><label><span>SHOT POWER</span><span class="pw-v">HOLD CLICK</span></label><div class="bar"><div class="fill pw" style="width:0%;background:linear-gradient(90deg,#ffd23f,#ff5a1f)"></div></div></div>
    </div>
    <div class="radar"><canvas width="228" height="148"></canvas></div>
    <div class="controls-hint"><b>WASD</b> move · <b>SHIFT</b> sprint · <b>HOLD L-CLICK</b> shoot (+SHIFT curl) · <b>R-CLICK</b> pass · <b>SPACE</b> through ball / slide · <b>Q F</b> skills · <b>E</b> switch · <b>1-3</b> tactics · <b>C</b> camera</div>
    <div class="banner"></div>
    <div class="restart-hint"></div>
    <div class="commentary" style="opacity:0"><b class="cm-min"></b><span class="cm-text"></span></div>
    <div class="replay-badge" style="display:none">● REPLAY <span>any key to skip</span></div>`;
  const q = (s) => root.querySelector(s);
  return {
    root,
    score: [q('[data-s="0"]'), q('[data-s="1"]')],
    time: q('.sb-clock .time'), half: q('.sb-clock .half'),
    scorers: q('.scorers'),
    mentality: [...root.querySelectorAll('.mentality div')],
    pa: q('.pa'), pb: q('.pb'), pba: q('.pba'),
    press: q('.press-call'),
    card: q('.player-card'), num: q('.pc-num'), name: q('.pc-name'), role: q('.pc-role'),
    st: q('.st'), stV: q('.st-v'), pw: q('.pw'), pwV: q('.pw-v'),
    radar: q('.radar canvas'),
    hint: q('.controls-hint'),
    tactics: q('.tactics'),
    banner: q('.banner'),
    restart: q('.restart-hint'),
    replay: q('.replay-badge'),
    commentary: q('.commentary'), cmMin: q('.cm-min'), cmText: q('.cm-text'),
    commentaryUntil: 0,
    bannerUntil: 0,
    bannerKey: '',
    last: {},
  };
}

function set(hud, key, el, value, prop = 'textContent') {
  if (hud.last[key] === value) return;
  hud.last[key] = value;
  el[prop] = value;
}

/** Show a big caption for a while (GOAL!, SAVE!, CORNER...). */
export function showBanner(hud, time, big, small = '', kind = '', seconds = 2.2) {
  hud.banner.className = `banner ${kind}`;
  hud.banner.innerHTML = `<div class="big">${big}</div>${small ? `<div class="small">${small}</div>` : ''}`;
  hud.bannerUntil = time + seconds;
}

export function updateHud(hud, world, time) {
  const [a, b] = world.teams;
  set(hud, 's0', hud.score[0], String(a.score));
  set(hud, 's1', hud.score[1], String(b.score));
  set(hud, 'time', hud.time, clockText(world));
  const half = world.phase === 'fulltime' ? 'FULL TIME' : world.phase === 'halftime' ? 'HALF TIME' : world.half === 1 ? '1ST HALF' : '2ND HALF';
  set(hud, 'half', hud.half, half);
  const scorers = world.goals.map((g) => `<span style="border-left:4px solid ${uiColor(world.teams[g.team].def)}">⚽ ${g.name}${g.ownGoal ? ' (OG)' : ''} ${g.minute}'</span>`).join('');
  set(hud, 'scorers', hud.scorers, scorers, 'innerHTML');

  const human = world.humanTeam >= 0 ? world.teams[world.humanTeam] : a;
  hud.mentality.forEach((el, i) => el.classList.toggle('on', i === human.tactic));
  const pa = a.stats.possession, pb = b.stats.possession;
  const share = pa + pb > 0 ? Math.round((pa / (pa + pb)) * 100) : 50;
  set(hud, 'pa', hud.pa, `${share}%`);
  set(hud, 'pb', hud.pb, `${100 - share}%`);
  set(hud, 'pba', hud.pba.style, `${share}%`, 'width');
  set(hud, 'press', hud.press, human.pressCall > 0 ? '▶ PRESSING THE BALL!' : '');

  const c = world.controlled;
  hud.card.style.display = c ? '' : 'none';
  if (c) {
    set(hud, 'num', hud.num, String(c.number));
    set(hud, 'name', hud.name, c.name.toUpperCase());
    set(hud, 'role', hud.role, ROLE_NAMES[c.role]);
    const st = Math.round(c.stamina);
    set(hud, 'stV', hud.stV, String(st));
    set(hud, 'st', hud.st.style, `${st}%`, 'width');
    set(hud, 'stc', hud.st.style, st > 50 ? '#5dff8a' : st > 28 ? '#ffd23f' : '#ff5a4a', 'background');
    const pw = Math.round((world.charge || 0) * 100);
    set(hud, 'pw', hud.pw.style, `${pw}%`, 'width');
    set(hud, 'pwV', hud.pwV, pw > 0 ? `${pw}%` : world.ball.owner === c ? 'HOLD CLICK' : '—');
  }
  if (time > hud.commentaryUntil && hud.commentary.style.opacity !== '0') hud.commentary.style.opacity = '0';
  if (time > hud.bannerUntil && hud.banner.innerHTML) { hud.banner.innerHTML = ''; hud.banner.className = 'banner'; }
  // Your restart: say how to take it.
  const sp = world.setPiece;
  const yours = !world.autopilot && world.phase !== 'play' && sp && sp.taker === world.controlled && (world.phase === 'kickoff' || world.phase === 'setpiece');
  const label = yours ? { kickoff: 'KICK-OFF', throw: 'THROW-IN', corner: 'CORNER', goalkick: 'GOAL KICK' }[sp.kind] : '';
  set(hud, 'restart', hud.restart, yours ? `YOUR ${label} · aim with the mouse · <b>R-CLICK</b> pass · <b>SPACE</b> lofted ball · <b>HOLD L-CLICK</b> shoot` : '', 'innerHTML');
  hud.restart.style.display = yours ? '' : 'none';
  drawRadar(hud.radar, world);
}

function drawRadar(canvas, world) {
  const g = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const sx = (x) => ((x + PITCH.halfLength) / PITCH.length) * (W - 8) + 4;
  const sz = (z) => ((z + PITCH.halfWidth) / PITCH.width) * (H - 8) + 4;
  g.fillStyle = '#1f6b2b';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,0.6)';
  g.lineWidth = 1.2;
  g.strokeRect(4, 4, W - 8, H - 8);
  g.beginPath(); g.moveTo(W / 2, 4); g.lineTo(W / 2, H - 4); g.stroke();
  g.beginPath(); g.arc(W / 2, H / 2, (PITCH.centreRadius / PITCH.length) * (W - 8), 0, Math.PI * 2); g.stroke();
  const boxW = (PITCH.penaltyDepth / PITCH.length) * (W - 8), boxH = (PITCH.penaltyWidth / PITCH.width) * (H - 8);
  g.strokeRect(4, H / 2 - boxH / 2, boxW, boxH);
  g.strokeRect(W - 4 - boxW, H / 2 - boxH / 2, boxW, boxH);
  for (const p of world.players) {
    const def = world.teams[p.team].def;
    g.fillStyle = p.isKeeper ? def.keeper : uiColor(def);
    g.beginPath(); g.arc(sx(p.x), sz(p.z), p === world.controlled ? 5.5 : 4, 0, Math.PI * 2); g.fill();
    if (p === world.controlled) { g.strokeStyle = '#fff15a'; g.lineWidth = 2; g.stroke(); }
  }
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(sx(world.ball.x), sz(world.ball.z), 3, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#000'; g.lineWidth = 1; g.stroke();
}

/** Turn match events into captions. */
export function bannerForEvents(hud, world, events, time) {
  for (const e of events) {
    const line = commentaryFor(world, e);
    if (line && (e.type === 'goal' || e.type === 'acrobatic' || time > hud.commentaryUntil - 2.6)) {
      hud.cmMin.textContent = commentaryMinute(world);
      hud.cmText.textContent = line;
      hud.commentary.style.opacity = '1';
      hud.commentaryUntil = time + 4.5;
    }
    if (e.type === 'goal') {
      const r = e.record;
      const who = r.ownGoal ? `${r.name} (own goal)` : r.name;
      const assist = r.assist && !r.ownGoal ? ` · assist ${r.assist}` : '';
      const how = FINISH_NAMES[r.kind] ? `${FINISH_NAMES[r.kind]}! ` : '';
      showBanner(hud, time, 'GOAL!', `${how}${who} ${r.minute}'${assist}`, 'goal', 3.8);
    } else if (e.type === 'acrobatic') {
      showBanner(hud, time, `${FINISH_NAMES[e.kind]}!`, e.player.name, 'skill', 1.2);
    } else if (e.type === 'skill' && hud.bannerUntil < time) {
      showBanner(hud, time, e.kind === 'roulette' ? 'ROULETTE!' : 'RAINBOW FLICK!', e.player.name, 'skill', 1.0);
    } else if (e.type === 'save' && hud.bannerUntil < time) {
      showBanner(hud, time, 'SAVE!', `${e.player.name} ${e.parried ? 'tips it away' : 'holds on'}`, '', 1.6);
    } else if (e.type === 'setpiece') {
      const label = { corner: 'CORNER', throw: 'THROW-IN', goalkick: 'GOAL KICK' }[e.kind];
      if (hud.bannerUntil < time || e.kind === 'corner') showBanner(hud, time, label, world.teams[e.team].def.name, '', 1.3);
    } else if (e.type === 'halftime') {
      showBanner(hud, time, 'HALF TIME', `${world.teams[0].def.display} ${world.teams[0].score} – ${world.teams[1].score} ${world.teams[1].def.display}`, '', 4);
    } else if (e.type === 'kickoff' && world.half === 2 && world.halfClock < 0.1 && world.goals.length === world.teams[0].score + world.teams[1].score && world.phaseTime < 0.1 && hud.lastKickoffHalf !== 2) {
      hud.lastKickoffHalf = 2;
      showBanner(hud, time, 'SECOND HALF', 'Ends switched', '', 1.8);
    } else if (e.type === 'tactic') {
      showBanner(hud, time, TACTICS[e.tactic].label.toUpperCase(), 'Team mentality changed', '', 1.2);
    } else if (e.type === 'press') {
      if (hud.bannerUntil < time) showBanner(hud, time, 'PRESS!', 'Nearest team-mate hunts the ball', '', 1.0);
    }
  }
}
