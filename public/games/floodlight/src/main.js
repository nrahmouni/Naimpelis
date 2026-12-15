// Floodlight Derby — start-up and the game loop. The match simulates at a fixed 60 steps a
// second; the 3D view and the broadcast graphics redraw every animation frame. ?shot=<scene>
// instead plays a seeded match forward to a fixed moment for a repeatable screenshot.
import { createCup, humanOpponent, recordHumanResult, tieVerdict, ROUND_NAMES } from './cup-bracket.js';
import { createWorld, stepWorld } from './match-engine.js';
import { DIFFICULTY, MATCH, STEP, PITCH } from './config.js';
import { createRenderer, buildMatchScene, renderMatch, reactToEvents, resizeView } from './scene-renderer.js';
import { createInput, readIntent } from './input.js';
import { buildHud, updateHud, bannerForEvents } from './hud.js';
import { showTitle, showPause, showFullTime, showCupBracket, LENGTHS } from './screens.js';
import { createRandom } from './random.js';
import { CAMERA_MODES, CAMERA_LABELS } from './camera-director.js';
import { createSound, unlockSound, setMuted, playWhistle, playKick, playPost, playNet, updateCrowdSound } from './sound-effects.js';
import { buildShotScene } from './shot-scenes.js';
import { showBanner } from './hud.js';
import { loadModelLibrary } from './model-library.js';
import { createReplay, recordFrame, startReplay, stepReplay, stopReplay, replayFraming } from './replay-director.js';
import * as THREE from 'three';

const canvas = document.getElementById('stage');
const hudRoot = document.getElementById('hud');
const screens = document.getElementById('screens');
const params = new URLSearchParams(location.search);
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const sound = createSound();
/** The title screen's choices; formation null means the club's usual one. */
const options = { mode: 0, team: 0, rival: 1, formation: null, difficulty: 2, length: 1 };
/** The Harbour Cup in progress (mode 1), with its own random source for the other ties. */
let cup = null;
let cupRandom = null;

let world = null;
let view = null;
let hud = null;
let paused = false;
let acc = 0;
let last = performance.now();
let clock = 0;
let lastIntent = null;
let replay = null;
let replayAt = 0;
let wasWoodwork = 0;

function fit() {
  if (!view) return;
  resizeView(view, window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', fit);

function startMatch(world0) {
  world = world0;
  if (view) view.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  view = buildMatchScene(renderer, world);
  hud = buildHud(hudRoot, world);
  replay = createReplay(world);
  replayAt = 0;
  fit();
  paused = false;
  acc = 0;
}

function newMatch() {
  MATCH.realSecondsPerHalf = LENGTHS[options.length].seconds;
  const diff = Object.keys(DIFFICULTY)[options.difficulty];
  const inCup = cup !== null;
  const opponent = inCup ? humanOpponent(cup) : options.rival;
  const w = createWorld({ seed: (Math.random() * 1e9) | 0, humanTeam: 0, clubs: [options.team, opponent], formations: [options.formation, null], difficulty: diff, cupRound: inCup ? ROUND_NAMES[cup.round] : null });
  startMatch(w);
  screens.innerHTML = '';
  hudRoot.style.visibility = '';
  playWhistle(sound, 1);
}

/** Draw a new Harbour Cup for your club and show its bracket. */
function startCup() {
  cupRandom = createRandom((Math.random() * 1e9) | 0);
  cup = createCup(options.team, cupRandom);
  showBracket();
}

function showBracket() {
  hudRoot.style.visibility = 'hidden';
  showCupBracket(screens, cup, () => newMatch(), () => { cup = null; menu(); });
}

/** Full time: in the cup the result settles your tie and the round, then the bracket shows. */
function fullTime(ended) {
  // Only the match you are playing ends on this screen, and only once.
  if (ended !== world || world.autopilot || world.resultShown) return;
  world.resultShown = true;
  hudRoot.style.visibility = 'hidden';
  const round = cup ? cup.round : 0;
  const tie = cup ? recordHumanResult(cup, world.teams[0].score, world.teams[1].score, cupRandom) : null;
  if (tie) {
    showFullTime(screens, world, { label: 'CONTINUE ▶', onNext: showBracket }, () => { cup = null; menu(); }, tieVerdict(cup, tie, round), cup);
  } else if (cup) {
    showBracket();
  } else {
    showFullTime(screens, world, { label: 'REMATCH', onNext: newMatch }, () => menu());
  }
}

function soundForEvents(events) {
  for (const e of events) {
    if (e.type === 'pass') playKick(sound, e.lofted ? 0.6 : 0.3);
    else if (e.type === 'shot') playKick(sound, 0.7 + e.power * 0.3);
    else if (e.type === 'goal') { playNet(sound); setTimeout(() => playWhistle(sound, 1), 900); }
    else if (e.type === 'setpiece' || e.type === 'kickoff') playWhistle(sound, 1);
    else if (e.type === 'halftime') playWhistle(sound, 2);
    else if (e.type === 'fulltime') playWhistle(sound, 3);
  }
  if (world.ball.hitWoodwork > 0.55 && wasWoodwork <= 0.55) playPost(sound);
  wasWoodwork = world.ball.hitWoodwork;
}

/**
 * Adaptive quality: if the machine cannot hold a smooth frame rate, step down the render
 * resolution, then the shadow detail, then the crowd's waving arms, one step every few seconds.
 */
const quality = { samples: 0, total: 0, level: 0 };
function adaptQuality(dt) {
  if (!view || quality.level >= 3) return;
  quality.samples += 1;
  quality.total += dt;
  if (quality.samples < 150) return;
  const average = quality.total / quality.samples;
  quality.samples = 0; quality.total = 0;
  // Below about 28 frames a second (a display locked to 30 Hz stays above this) step down.
  if (average < 1 / 28) return;
  quality.level += 1;
  if (quality.level === 1) renderer.setPixelRatio(1);
  if (quality.level === 2) {
    renderer.shadowMap.type = THREE.PCFShadowMap;
    view.scene.traverse((o) => { if (o.isDirectionalLight && o.shadow.map) { o.shadow.mapSize.set(2048, 2048); o.shadow.map.dispose(); o.shadow.map = null; } });
  }
  if (quality.level === 3) view.crowd.arms.visible = false;
  fit();
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  clock += dt;
  adaptQuality(dt);
  if (world && view) {
    {
      const intent = readIntent(input, view.camera, STEP);
      if (intent.pause && world.phase !== 'fulltime') togglePause();
      if (intent.mute) setMuted(sound, !sound.muted);
      if (intent.camera) {
        const i = CAMERA_MODES.indexOf(view.director.mode);
        view.director.mode = CAMERA_MODES[(i + 1) % CAMERA_MODES.length];
        showBanner(hud, clock, CAMERA_LABELS[view.director.mode].toUpperCase(), 'Camera', '', 1.0);
      }
      lastIntent = intent;
      // An instant replay a moment after a goal; any action key skips it.
      if (replayAt && clock >= replayAt && world.phase === 'goal') {
        replayAt = 0;
        if (startReplay(replay, world, 4.2)) {
          Object.assign(replay.ghost, { half: world.half, halfClock: world.halfClock });
          view.director.override = () => replayFraming(replay);
          view.director.snap = true;
          hud.replay.style.display = '';
          hud.bannerUntil = 0;
          hud.banner.innerHTML = '';
        }
      }
      if (replay && replay.playing && (intent.pass || intent.tackle || intent.loft || intent.switch || intent.shootDown)) stopReplay(replay);
      const ghost = replay && replay.playing ? stepReplay(replay, dt) : null;
      if (replay && !replay.playing && hud.replay.style.display === '') {
        hud.replay.style.display = 'none';
        view.director.override = null;
        view.director.snap = true;
      }
      if (ghost) {
        renderMatch(view, ghost, clock, dt, null);
        updateHud(hud, world, clock);
        requestAnimationFrame(frame);
        return;
      }
      if (!paused) {
        acc += dt;
        let first = true;
        while (acc >= STEP) {
          stepWorld(world, STEP, first ? intent : { ...intent, pass: false, loft: false, slide: false, tackle: false, press: false, switch: false, skill: false, flick: false, shootUp: false, tactic: null });
          first = false;
          acc -= STEP;
          recordFrame(replay, world);
          const events = world.events.splice(0);
          if (events.some((e) => e.type === 'goal')) replayAt = clock + 1.3;
          reactToEvents(view, world, events);
          bannerForEvents(hud, world, events, clock);
          soundForEvents(events);
          if (events.some((e) => e.type === 'fulltime')) {
            { const ended = world; setTimeout(() => fullTime(ended), 2200); }
          }
        }
      }
    }
    renderMatch(view, world, clock, dt, lastIntent);
    updateHud(hud, world, clock);
    const roar = view.goalFlash > 0 ? Math.min(1, view.goalFlash / 2) : 0;
    updateCrowdSound(sound, Math.max(view.crowd.excite[0], view.crowd.excite[1]), roar);
  }
  requestAnimationFrame(frame);
}

function togglePause() {
  paused = !paused;
  if (paused) showPause(screens, () => togglePause(), () => { paused = false; menu(); });
  else screens.innerHTML = '';
}

/** Title screen over a live computer-vs-computer match in the background. */
function menu() {
  cup = null;
  MATCH.realSecondsPerHalf = 150;
  const demo = createWorld({ seed: 7, humanTeam: 0 });
  demo.autopilot = true;
  startMatch(demo);
  hudRoot.innerHTML = '';
  hud = buildHud(hudRoot, demo);
  hudRoot.style.visibility = 'hidden';
  showTitle(screens, options, () => {
    if (options.mode === 1) startCup();
    else { cup = null; newMatch(); }
  });
}

/** A read-only handle for play-testing from the browser console. */
window.floodlightDerby = { world: () => world, view: () => view };

window.addEventListener('pointerdown', () => unlockSound(sound));
window.addEventListener('keydown', () => unlockSound(sound));

/** A screenshot scene: build the moment, render it a few frames, then signal ready. */
function startShot(name) {
  const seed = Number(params.get('seed') || 1);
  const scene = buildShotScene(name, seed, params);
  startMatch(scene.world);
  const cam = params.get('cam');
  if (cam) view.director.mode = cam;
  view.director.holdCentre = params.get('centre') === '1';
  view.director.goalView = params.get('goalview') || 'goal';
  view.director.actionDistance = Number(params.get('adist') || 5.5);
  view.director.actionHeight = Number(params.get('aheight') || 2.6);
  if (params.get('eye')) {
    // A fixed camera for a composed shot: eye and look-at points, and a field of view.
    const [ex, ey, ez] = params.get('eye').split(',').map(Number);
    const [lx, ly, lz] = (params.get('look') || '0,0,0').split(',').map(Number);
    const fov = Number(params.get('fov') || 40);
    view.director.override = () => ({ eye: new THREE.Vector3(ex, ey, ez), focus: new THREE.Vector3(lx, ly, lz), fov });
  }
  reactToEvents(view, world, scene.events);
  bannerForEvents(hud, world, scene.events, 0);
  let intent = null;
  if (name === 'press' && !cam) view.director.mode = 'player';
  if (name === 'shot') {
    const c = world.controlled;
    const gx = world.teams[0].dir * PITCH.halfLength;
    world.charge = Number(params.get('charge') || 0.78);
    intent = { aim: { x: gx, z: c.z > 0 ? -2.6 : 2.6 } };
    c.facing = Math.atan2(intent.aim.z - c.z, intent.aim.x - c.x);
    if (params.get('mentality')) world.teams[0].tactic = Number(params.get('mentality'));
    world.teams[0].pressCall = 0;
    view.director.mode = cam || 'player';
  }
  const warm = Number(params.get('warm') || 40);
  // The last `live` warm-up frames also advance the match, so trails and effects have a past.
  const live = Number(params.get('live') || 0);
  let t = 0;
  for (let i = 0; i < warm; i++) {
    t += STEP;
    if (i >= warm - live) {
      stepWorld(world, STEP, null);
      const events = world.events.splice(0);
      reactToEvents(view, world, events);
      bannerForEvents(hud, world, events, t);
    }
    view.director.snap = true;
    renderMatch(view, world, t, STEP, intent);
  }
  // The press is assigned on the step after the ball changes hands: wait for it.
  for (let i = 0; name === 'press' && world.teams[0].pressers.size === 0 && i < 30; i++) {
    t += STEP;
    stepWorld(world, STEP, null);
    world.events.length = 0;
    renderMatch(view, world, t, STEP, intent);
  }
  updateHud(hud, world, t);
  if (name === 'fulltime') { hudRoot.style.visibility = 'hidden'; showFullTime(screens, world, { label: scene.cupLine ? 'CONTINUE ▶' : 'REMATCH', onNext: () => {} }, () => {}, scene.cupLine, scene.cup); }
  if (name === 'bracket') { hudRoot.style.visibility = 'hidden'; showCupBracket(screens, scene.cup, () => {}, () => {}); }
  document.body.classList.add('shot');
  if (params.get('hint') === '0') hud.hint.style.display = 'none';
  if (params.get('card') === '0') hud.card.style.visibility = 'hidden';
  if (params.get('radar') === '0') hudRoot.querySelector('.radar').style.display = 'none';
  requestAnimationFrame(() => requestAnimationFrame(() => { window.__shotReady = true; }));
}

async function bootFloodlight(){
await loadModelLibrary();
if (params.get('shot')) startShot(params.get('shot'));
else {
  // ?mode=1 opens the title screen on the Harbour Cup (for its screenshot).
  if (params.get('mode')) options.mode = Number(params.get('mode'));
  menu();
  if (params.get('autoplay')) { screens.innerHTML = ''; hudRoot.style.visibility = ''; newMatch(); }
  // Let the screenshot tool know the title screen has drawn.
  setTimeout(() => { window.__shotReady = true; }, 2500);
  requestAnimationFrame(frame);
}

document.body.setAttribute('data-game-ready','true');
}
bootFloodlight().catch(error=>{console.error(error);screens.innerHTML='<div class="screen"><div class="panel">No se ha podido iniciar el fútbol 3D. Se necesita WebGL 2.</div></div>';});
