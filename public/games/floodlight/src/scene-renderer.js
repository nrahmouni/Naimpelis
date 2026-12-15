// Puts the match on screen: the WebGL renderer, floodlight lighting and shadows, and every frame
// copies the simulation (players, ball, nets, crowd, boards, markers) into the 3D scene.
import * as THREE from 'three';
import { PITCH } from './config.js';
import { inOwnPenaltyArea } from './pitch-math.js';
import { buildPitch, updateGoalNets } from './pitch-builder.js';
import { buildStadium, updateBoards, buildBigScreen, updateBigScreen } from './stadium-builder.js';
import { clockText } from './match-rules.js';
import { buildCrowd, updateCrowd } from './crowd.js';
import { buildTerraceFlags, updateTerraceFlags } from './terrace-flags.js';
import { buildCheerSquads, updateCheerSquads } from './cheer-squad.js';
import { buildPitchEffects, triggerPitchEffects, updatePitchEffects } from './pitch-effects.js';
import { buildPlayerModel, posePlayer } from './player-model.js';
import { buildBallModel, updateBallModel } from './ball-model.js';
import { buildFieldMarkers, updateFieldMarkers } from './field-markers.js';
import { buildGoalEffects, launchGoalEffects, updateGoalEffects } from './goal-effects.js';
import { createCameraDirector, updateCamera } from './camera-director.js';
import { createRandom } from './random.js';

export function createRenderer(canvas) {
  const tv=/[?&]platform=tv\b/.test(location.search);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, tv?1:1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  return renderer;
}

function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0xbcd4ff, 0x2a3d22, 0.85));
  const key = new THREE.DirectionalLight(0xfff1dc, 2.4);
  key.position.set(-30, 55, 35);
  key.castShadow = true;
  const shadowSize=/[?&]platform=tv\b/.test(location.search)?1024:2048;
  key.shadow.mapSize.set(shadowSize,shadowSize);
  const sc = key.shadow.camera;
  sc.left = -46; sc.right = 46; sc.top = 34; sc.bottom = -34; sc.near = 10; sc.far = 140;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xc8dcff, 0.7);
  fill.position.set(35, 40, -30);
  scene.add(fill);
  // Warm floodlight spill on each corner of the pitch.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const spot = new THREE.PointLight(0xffe2b0, 180, 90, 1.6);
    spot.position.set(sx * (PITCH.halfLength + 12), 30, sz * (PITCH.halfWidth + 14));
    scene.add(spot);
  }
}

export function buildMatchScene(renderer, world) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x1a1630, 140, 380);
  const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.5, 900);
  addLights(scene);
  const random = createRandom(4242);
  const pitch = buildPitch(scene, renderer);
  const defs = world.teams.map((t) => t.def);
  const stadium = buildStadium(scene, defs);
  stadium.screen = buildBigScreen(scene, defs);
  const crowd = buildCrowd(scene, stadium, defs, random);
  const players = world.players.map((p) => {
    const model = buildPlayerModel(p, world.teams[p.team].def, random);
    // Drawn a touch larger than life so the kits read from the broadcast gantry.
    model.scale.setScalar(1.15);
    scene.add(model);
    return model;
  });
  const ball = buildBallModel(scene);
  const markers = buildFieldMarkers(scene, world);
  const fx = buildGoalEffects(scene);
  const flags = buildTerraceFlags(scene, stadium, crowd, defs, random);
  const squads = buildCheerSquads(scene, world, random);
  const turf = buildPitchEffects(scene);
  const director = createCameraDirector(camera);
  return { renderer, scene, camera, pitch, stadium, crowd, flags, squads, turf, players, ball, markers, fx, director, random, goalFlash: 0, crowdTarget: [0.05, 0.05] };
}

/** React to what happened in the match this frame (goals, near misses, saves). */
export function reactToEvents(view, world, events) {
  triggerPitchEffects(view.turf, world, events, view.random);
  for (const e of events) {
    if (e.type === 'goal') {
      const side = Math.sign(world.ball.x) || 1;
      const def = world.teams[e.team].def;
      launchGoalEffects(view.fx, side, [def.shirt, def.shirtTrim, '#ffffff', def.fans[2]], view.random);
      view.goalFlash = 4.5;
      view.crowdTarget[e.team] = 1;
      view.director.shake = 1.4;
    }
    if (e.type === 'shot') {
      view.director.shake = Math.max(view.director.shake, e.power * 0.5);
      view.crowdTarget[e.player.team] = Math.max(view.crowdTarget[e.player.team], 0.45);
    }
    if (e.type === 'save') view.crowdTarget[e.player.team] = Math.max(view.crowdTarget[e.player.team], 0.5);
    if (e.type === 'fulltime') {
      if (e.winner >= 0) {
        const def = world.teams[e.winner].def;
        launchGoalEffects(view.fx, world.teams[e.winner].dir > 0 ? -1 : 1, [def.shirt, def.shirtTrim, '#ffffff'], view.random);
        view.goalFlash = 3;
      }
      const a = world.teams[0].score, b = world.teams[1].score;
      view.crowdTarget[0] = a >= b ? 0.9 : 0.1;
      view.crowdTarget[1] = b >= a ? 0.9 : 0.1;
    }
  }
}

/**
 * Whether the man on the ball has it in his hands, as drawn: a keeper in his own box hugs it to
 * his chest, a throw-in is held above the head. (The simulation keeps the ball at his feet.)
 */
function ballInHands(world) {
  const p = world.ball.owner;
  if (!p) return null;
  const sp = world.setPiece;
  const restart = world.phase === 'setpiece' && sp && sp.taker === p ? sp.kind : null;
  if (restart === 'throw') return 'throw';
  if (p.isKeeper && restart !== 'goalkick' && inOwnPenaltyArea(world.teams[p.team].dir, p.x, p.z)) return 'chest';
  return null;
}

function heldBall(ball, holding) {
  const p = ball.owner;
  const reach = holding === 'throw' ? 0.08 : 0.4;
  return { ...ball, x: p.x + Math.cos(p.facing) * reach, z: p.z + Math.sin(p.facing) * reach, y: holding === 'throw' ? 2.6 : 1.3, vx: 0, vy: 0, vz: 0 };
}

export function renderMatch(view, world, time, dt, intent) {
  const ball = world.ball;
  const holding = ballInHands(world);
  for (let i = 0; i < world.players.length; i++) {
    const p = world.players[i];
    posePlayer(view.players[i], p, time, ball.owner === p ? holding : null, dt);
  }
  updateBallModel(view.ball, holding ? heldBall(ball, holding) : ball, view.camera, dt);
  updateGoalNets(view.pitch.goals, world.ball);
  updateFieldMarkers(view.markers, world, time, intent);
  updateGoalEffects(view.fx, dt);
  if (view.goalFlash > 0) view.goalFlash -= dt;
  updateBoards(view.stadium.boards, time, view.goalFlash);
  const minuteClock = clockText(world).split(':')[0] + "'";
  updateBigScreen(view.stadium.screen, [world.teams[0].score, world.teams[1].score], minuteClock, view.goalFlash > 0 && Math.floor(view.goalFlash * 2) % 2 === 0);
  for (let t = 0; t < 2; t++) {
    if (world.phase !== 'goal' && world.phase !== 'fulltime') view.crowdTarget[t] += (0.06 - view.crowdTarget[t]) * Math.min(1, dt * 0.8);
  }
  // A ripple of anticipation when the ball nears a goal.
  if (world.phase === 'play' && Math.abs(ball.x) > PITCH.halfLength - 16) {
    const attackers = world.teams.find((t) => Math.sign(ball.x) === t.dir);
    if (attackers) view.crowdTarget[attackers.index] = Math.max(view.crowdTarget[attackers.index], 0.22);
  }
  updateCrowd(view.crowd, time, dt, view.crowdTarget);
  updateTerraceFlags(view.flags, time, view.crowd.excite, dt);
  updateCheerSquads(view.squads, time, view.crowd.excite, dt);
  updatePitchEffects(view.turf, world, dt, view.random);
  view.turf.points.material.uniforms.uScale.value = view.renderer.domElement.height / (2 * Math.tan((view.camera.fov * Math.PI) / 360));
  for (const flag of view.pitch.flags) flag.rotation.y = Math.sin(time * 3 + flag.position.x) * 0.3;
  updateCamera(view.director, world, time, dt);
  view.renderer.render(view.scene, view.camera);
}

export function resizeView(view, width, height) {
  view.renderer.setSize(width, height, false);
  view.camera.aspect = width / height;
  view.camera.updateProjectionMatrix();
}
