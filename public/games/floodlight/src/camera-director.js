// Where the camera looks: a broadcast gantry that tracks the ball along the touchline, a wide
// tactical view of the whole pitch, a low player cam, a goal cam for celebrations and a slow
// orbit at full time. It eases between them and shakes on thunderous strikes.
import * as THREE from 'three';
import { PITCH } from './config.js';
import { clamp, lerp } from './pitch-math.js';

export const CAMERA_MODES = ['broadcast', 'wide', 'player'];
export const CAMERA_LABELS = { broadcast: 'Broadcast', wide: 'Tactical Wide', player: 'Player Cam' };

export function createCameraDirector(camera) {
  return {
    camera,
    mode: 'broadcast',
    focus: new THREE.Vector3(),
    eye: new THREE.Vector3(0, 30, 60),
    shake: 0,
    fov: 34,
    snap: true,
    override: null,
  };
}

/** The eye and focus a mode wants this frame. */
function framing(dir, world, time) {
  const ball = world.ball;
  const lead = 0.35;
  const bx = ball.x + ball.vx * lead, bz = ball.z + ball.vz * lead;
  if (dir.override) return dir.override(world, time);
  if (world.phase === 'goal' && dir.goalView === 'action' && world.lastShot) {
    // Action cam: side-on to the line from the scorer to the goal, both in frame.
    const s = world.lastShot.player;
    const gx = Math.sign(ball.x || 1) * PITCH.halfLength;
    const vx = gx - s.x, vz = -s.z;
    const len = Math.hypot(vx, vz) || 1;
    let nx = -vz / len, nz = vx / len;
    if (nz < 0) { nx = -nx; nz = -nz; }
    const dist = len * 0.75 + (dir.actionDistance || 5.5);
    const mx = s.x + vx * 0.45, mz = s.z + vz * 0.45;
    return {
      eye: new THREE.Vector3(mx + nx * dist - (vx / len) * 2.5, dir.actionHeight || 2.6, mz + nz * dist - (vz / len) * 2.5),
      focus: new THREE.Vector3(mx, 1.3, mz),
      fov: 50,
    };
  }
  if (world.phase === 'goal') {
    // Goal cam: in front of the goal and to one side, looking into the bulging net.
    const side = Math.sign(ball.x) || 1;
    const t = world.phaseTime;
    const across = -(Math.sign(ball.z) || 1);
    const push = Math.min(1, t / 3.5);
    return {
      eye: new THREE.Vector3(side * (PITCH.halfLength - 15 + push * 3), 4.2 + push * 0.8, across * (8.5 - push * 1.5)),
      focus: new THREE.Vector3(side * (PITCH.halfLength - 1), 1.3, ball.z * 0.25),
      fov: 44,
    };
  }
  if (world.phase === 'fulltime' || world.phase === 'halftime') {
    // A slow circle low over the pitch, round the players at the final whistle.
    let cx = 0, cz = 0;
    for (const p of world.players) { cx += p.x; cz += p.z; }
    cx /= world.players.length; cz /= world.players.length;
    const a = time * 0.06 + 0.4;
    return { eye: new THREE.Vector3(cx + Math.sin(a) * 30, 13, cz + Math.cos(a) * 26), focus: new THREE.Vector3(cx, 1.5, cz), fov: 46 };
  }
  if (dir.mode === 'wide') {
    // The whole pitch, both goals in view; it drifts a little with play unless held centred.
    const drift = dir.holdCentre ? 0 : 1;
    return {
      eye: new THREE.Vector3(clamp(bx * 0.2, -5, 5) * drift, 40, PITCH.halfWidth + 40),
      focus: new THREE.Vector3(clamp(bx * 0.22, -6, 6) * drift, 0, 1.5),
      fov: 40,
    };
  }
  if (dir.mode === 'player') {
    const c = world.controlled || ball.owner || world.players[6];
    const team = world.teams[c.team];
    return {
      eye: new THREE.Vector3(c.x - team.dir * 13, 7.5, c.z + 7),
      focus: new THREE.Vector3(c.x + team.dir * 9, 0.8, c.z * 0.85),
      fov: 46,
    };
  }
  return {
    eye: new THREE.Vector3(clamp(bx * 0.82, -PITCH.halfLength + 6, PITCH.halfLength - 6), 23, PITCH.halfWidth + 27),
    focus: new THREE.Vector3(clamp(bx * 0.9, -PITCH.halfLength + 4, PITCH.halfLength - 4), 0, clamp(bz * 0.4, -6, 6) + 1),
    fov: 36,
  };
}

export function updateCamera(dir, world, time, dt) {
  const want = framing(dir, world, time);
  const k = dir.snap ? 1 : 1 - Math.exp(-dt * (world.phase === 'play' ? 3.2 : 1.6));
  dir.snap = false;
  dir.eye.lerp(want.eye, k);
  dir.focus.lerp(want.focus, k);
  dir.fov = lerp(dir.fov, want.fov, k);
  const cam = dir.camera;
  cam.position.copy(dir.eye);
  if (dir.shake > 0) {
    const s = dir.shake * 0.25;
    cam.position.x += Math.sin(time * 61) * s;
    cam.position.y += Math.sin(time * 47) * s;
    dir.shake = Math.max(0, dir.shake - dt * 2.5);
  }
  cam.lookAt(dir.focus);
  if (Math.abs(cam.fov - dir.fov) > 0.01) { cam.fov = dir.fov; cam.updateProjectionMatrix(); }
}

/** Where on the grass the mouse points, for aiming. */
export function groundPointUnderMouse(camera, ndcX, ndcY) {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
  const t = -ray.ray.origin.y / ray.ray.direction.y;
  if (!(t > 0)) return null;
  const p = ray.ray.origin.clone().addScaledVector(ray.ray.direction, t);
  return { x: p.x, z: p.z };
}
