// The ground around the pitch: four raked stands under a roof, LED advertising boards that flash
// on a goal, dugouts, four floodlight pylons and an evening sky.
import * as THREE from 'three';
import { PITCH } from './config.js';

const STAND_GAP = PITCH.runoff + 3.2;
/** The benches sit under the broadcast camera, where they only block the near touchline. */
const BUILD_DUGOUTS = false;

function skyDome(scene) {
  const geo = new THREE.SphereGeometry(400, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {},
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vDir;
      float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
      void main(){
        float h = clamp(vDir.y, -0.1, 1.0);
        vec3 horizon = vec3(0.98, 0.52, 0.30);
        vec3 mid = vec3(0.32, 0.22, 0.48);
        vec3 top = vec3(0.04, 0.07, 0.18);
        vec3 c = mix(horizon, mid, smoothstep(0.0, 0.16, h));
        c = mix(c, top, smoothstep(0.14, 0.6, h));
        vec3 cell = floor(vDir * 260.0);
        float star = step(0.9965, hash(cell)) * smoothstep(0.25, 0.6, h);
        c += vec3(star) * 0.8;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(geo, mat));
}

/** A raked stand along one side: a sloped bowl section with a back wall and a roof lip. */
function buildStand(group, length, depth, rise, rotationY, offset, concrete, seatMat, roofed = true) {
  const stand = new THREE.Group();
  const rows = 12;
  for (let r = 0; r < rows; r++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(length, rise / rows, depth / rows + 0.02), r % 2 ? seatMat : concrete);
    step.position.set(0, (r + 0.5) * (rise / rows), (r + 0.5) * (depth / rows));
    step.receiveShadow = true;
    stand.add(step);
  }
  const back = new THREE.Mesh(new THREE.BoxGeometry(length, rise + (roofed ? 6 : 1), 1), concrete);
  back.position.set(0, (rise + (roofed ? 6 : 1)) / 2, depth + 0.5);
  stand.add(back);
  if (!roofed) {
    stand.rotation.y = rotationY;
    stand.position.copy(offset);
    group.add(stand);
    return stand;
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(length + 2, 0.6, depth * 0.75), new THREE.MeshStandardMaterial({ color: 0x1a2030, roughness: 0.7, metalness: 0.4 }));
  roof.position.set(0, rise + 6, depth * 0.62);
  roof.rotation.x = -0.08;
  stand.add(roof);
  // Hospitality boxes: a row of lit glass along the back wall, above the last row of seats.
  const glass = new THREE.Mesh(new THREE.BoxGeometry(length - 4, 2.2, 0.1), new THREE.MeshStandardMaterial({ color: 0x1b2333, emissive: 0xffd9a0, emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.6 }));
  glass.position.set(0, rise + 2.4, depth - 0.02);
  stand.add(glass);
  for (let x = -length / 2 + 4; x < length / 2 - 3; x += 4) {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.4, 0.2), concrete);
    mullion.position.set(x, rise + 2.4, depth - 0.05);
    stand.add(mullion);
  }
  // A strip of lamps under the roof lip.
  const strip = new THREE.Mesh(new THREE.BoxGeometry(length, 0.25, 0.25), new THREE.MeshBasicMaterial({ color: 0xfff4d6 }));
  strip.position.set(0, rise + 5.6, depth * 0.27);
  stand.add(strip);
  stand.rotation.y = rotationY;
  stand.position.copy(offset);
  group.add(stand);
  return stand;
}

function boardTexture(teams, flash) {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, '#0b1020'); grad.addColorStop(1, '#151d38');
  g.fillStyle = grad;
  g.fillRect(0, 0, 2048, 64);
  g.font = 'bold 40px "Trebuchet MS", Arial, sans-serif';
  g.textBaseline = 'middle';
  const words = flash
    ? ['GOAL', 'GOAL', 'GOAL', 'GOAL']
    : ['FLOODLIGHT DERBY', teams[0].name.toUpperCase(), 'HARBOUR CUP', teams[1].name.toUpperCase()];
  let x = 24;
  let i = 0;
  while (x < 2048) {
    const w = words[i % words.length];
    g.fillStyle = flash ? (i % 2 ? '#ffffff' : '#ffd23f') : i % 4 === 1 ? teams[0].shirt : i % 4 === 3 ? teams[1].shirt : '#f4f1e6';
    g.fillText(w, x, 34);
    x += g.measureText(w).width + 46;
    g.fillStyle = '#ffd23f';
    g.fillRect(x - 30, 28, 12, 12);
    i++;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

function buildBoards(scene, teams) {
  const normal = boardTexture(teams, false);
  const flash = boardTexture(teams, true);
  const mat = new THREE.MeshBasicMaterial({ map: normal });
  const boards = [];
  const h = 0.9;
  const sides = [
    { len: PITCH.length + 6, x: 0, z: -(PITCH.halfWidth + 3.2), ry: 0, rep: 3 },
    { len: PITCH.length + 6, x: 0, z: PITCH.halfWidth + 3.2, ry: Math.PI, rep: 3 },
    { len: PITCH.width + 4, x: -(PITCH.halfLength + 3.6), z: 0, ry: Math.PI / 2, rep: 2 },
    { len: PITCH.width + 4, x: PITCH.halfLength + 3.6, z: 0, ry: -Math.PI / 2, rep: 2 },
  ];
  for (const s of sides) {
    const m = mat.clone();
    m.map = normal.clone(); m.map.needsUpdate = true; m.map.repeat.set(s.rep, 1);
    const board = new THREE.Mesh(new THREE.BoxGeometry(s.len, h, 0.15), m);
    board.position.set(s.x, h / 2, s.z);
    board.rotation.y = s.ry;
    scene.add(board);
    boards.push(board);
  }
  return { boards, normal, flash };
}

function buildFloodlights(scene) {
  const pylons = [];
  const steel = new THREE.MeshStandardMaterial({ color: 0x8a93a6, roughness: 0.5, metalness: 0.6 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfffbe8 });
  const glowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,250,230,1)');
    grad.addColorStop(0.25, 'rgba(255,236,190,0.55)');
    grad.addColorStop(1, 'rgba(255,220,160,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (PITCH.halfLength + 16), z = sz * (PITCH.halfWidth + 20);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.8, 38, 8), steel);
    mast.position.set(x, 19, z);
    scene.add(mast);
    const head = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(7, 4, 0.6), steel);
    head.add(frame);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.0, 0.2), lampMat);
      lamp.position.set(-2.4 + i * 1.6, -1.2 + j * 1.2, -0.4);
      head.add(lamp);
    }
    head.position.set(x, 39, z);
    head.lookAt(0, 0, 0);
    scene.add(head);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffeccc, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.set(18, 18, 1);
    glow.position.set(x * 0.985, 38.6, z * 0.985);
    scene.add(glow);
    pylons.push({ head, glow });
  }
  return pylons;
}

function buildDugouts(scene, teams) {
  for (const t of [-1, 1]) {
    const frame = new THREE.MeshStandardMaterial({ color: 0x2b3142, roughness: 0.6, metalness: 0.3 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(7, 2.1, 0.2), frame);
    back.position.set(t * 9, 1.05, PITCH.halfWidth + 6.2);
    scene.add(back);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(7, 0.12, 1.8), new THREE.MeshStandardMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.45, roughness: 0.1 }));
    roof.position.set(t * 9, 2.1, PITCH.halfWidth + 5.4);
    scene.add(roof);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.5, 0.8), new THREE.MeshStandardMaterial({ color: new THREE.Color(teams[t < 0 ? 0 : 1].shirt), roughness: 0.6 }));
    bench.position.set(t * 9, 0.4, PITCH.halfWidth + 5.6);
    scene.add(bench);
  }
}

/** Builds the whole stadium; returns where the crowd sits and the parts that react to goals. */
export function buildStadium(scene, teams) {
  skyDome(scene);
  const group = new THREE.Group();
  const concrete = new THREE.MeshStandardMaterial({ color: 0x2b3142, roughness: 0.95 });
  const seatsA = new THREE.MeshStandardMaterial({ color: 0x24324f, roughness: 0.8 });
  const longLen = PITCH.length + STAND_GAP * 2 + 10;
  const endLen = PITCH.width + STAND_GAP * 2;
  const depth = 20, rise = 13;
  const stands = [
    { len: longLen, ry: 0, pos: new THREE.Vector3(0, 0, PITCH.halfWidth + STAND_GAP), axis: 'south', rise: 7, depth: 11, roofed: false },
    { len: longLen, ry: Math.PI, pos: new THREE.Vector3(0, 0, -(PITCH.halfWidth + STAND_GAP)), axis: 'north' },
    { len: endLen, ry: Math.PI / 2, pos: new THREE.Vector3(PITCH.halfLength + STAND_GAP, 0, 0), axis: 'east' },
    { len: endLen, ry: -Math.PI / 2, pos: new THREE.Vector3(-(PITCH.halfLength + STAND_GAP), 0, 0), axis: 'west' },
  ];
  const seatsOut = [];
  for (const s of stands) {
    const d = s.depth || depth, r = s.rise || rise;
    const stand = buildStand(group, s.len, d, r, s.ry, s.pos, concrete, seatsA, s.roofed !== false);
    seatsOut.push({ stand, length: s.len, depth: d, rise: r, axis: s.axis });
  }
  scene.add(group);
  const boards = buildBoards(scene, teams);
  const lights = buildFloodlights(scene);
  if (BUILD_DUGOUTS) buildDugouts(scene, teams);
  return { group, seats: seatsOut, boards, lights };
}

/** The big screen on the east stand's roof: the score and the clock, as the crowd sees them. */
export function buildBigScreen(scene, teams) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 224;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const group = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(14.6, 6.6, 0.6), new THREE.MeshStandardMaterial({ color: 0x151a26, roughness: 0.5, metalness: 0.5 }));
  group.add(frame);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(14, 6.1), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  face.position.z = 0.31;
  group.add(face);
  for (const t of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6, 0.4), new THREE.MeshStandardMaterial({ color: 0x8a93a6, metalness: 0.6, roughness: 0.4 }));
    leg.position.set(t * 5, -5.5, -0.3);
    group.add(leg);
  }
  // Above the east stand, toward its north end where the broadcast graphics leave it in view.
  group.position.set(PITCH.halfLength + STAND_GAP + 14, 26, -20);
  group.rotation.y = -Math.PI / 2;
  scene.add(group);
  return { canvas, texture, teams, key: '' };
}

export function updateBigScreen(screen, score, clock, flash) {
  const key = `${score[0]}-${score[1]} ${clock} ${flash ? 1 : 0}`;
  if (key === screen.key) return;
  screen.key = key;
  const g = screen.canvas.getContext('2d');
  const [a, b] = screen.teams;
  g.fillStyle = flash ? '#ffd23f' : '#0a0f1e';
  g.fillRect(0, 0, 512, 224);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (flash) {
    g.fillStyle = '#0c1226';
    g.font = 'italic 900 120px "Arial Black", Arial, sans-serif';
    g.fillText('GOAL!', 256, 118);
  } else {
    g.fillStyle = a.shirt; g.fillRect(0, 0, 256, 14);
    g.fillStyle = b.shirt; g.fillRect(256, 0, 256, 14);
    g.font = 'bold 40px "Trebuchet MS", Arial, sans-serif';
    g.fillStyle = '#ffffff';
    g.fillText(a.display, 128, 52);
    g.fillText(b.display, 384, 52);
    g.font = 'bold 96px "Arial Black", Arial, sans-serif';
    g.fillText(`${score[0]} - ${score[1]}`, 256, 130);
    g.font = 'bold 34px "Trebuchet MS", Arial, sans-serif';
    g.fillStyle = '#ffd23f';
    g.fillText(clock, 256, 196);
  }
  screen.texture.needsUpdate = true;
}

/** LED boards: scroll gently, and flash GOAL in the scorers' colours for a few seconds. */
export function updateBoards(boards, time, goalFlash) {
  for (const b of boards.boards) {
    const map = b.material.map;
    map.offset.x = (time * 0.03) % 1;
  }
  const want = goalFlash > 0 && Math.floor(goalFlash * 5) % 2 === 0 ? 'flash' : 'normal';
  if (boards.state !== want) {
    boards.state = want;
    for (const b of boards.boards) {
      const rep = b.material.map.repeat.x;
      const src = want === 'flash' ? boards.flash : boards.normal;
      const m = src.clone(); m.needsUpdate = true; m.repeat.set(rep, 1); m.wrapS = THREE.RepeatWrapping;
      b.material.map = m;
    }
  }
}
