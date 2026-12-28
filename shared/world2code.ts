export const WORLD2CODE_UPSTREAM_SHA = 'c2f7df82aabba8cc709b1e59dbdff40bb5605a01';
export const WORLD2CODE_GITHUB_URL = 'https://github.com/Westlake-AGI-Lab/World2Code';
export const WORLD2CODE_PROJECT_URL = 'https://kevinwang363.github.io/World2Code/';
export const WORLD2CODE_PAPER_URL = 'https://arxiv.org/abs/2612.41084';
export const WORLD2CODE_RAW_BASE = `https://raw.githubusercontent.com/Westlake-AGI-Lab/World2Code/${WORLD2CODE_UPSTREAM_SHA}`;
export const WORLD2CODE_PLAYER_BASE = '/vendor/world2code';

export type World2CodeDemoId =
  | 'cafe'
  | 'rabbit-hole'
  | 'bicycle'
  | 'museum'
  | 'racing'
  | 'wukong';

export interface World2CodeDemo {
  id: World2CodeDemoId;
  name: string;
  nameEs: string;
  frames: number;
  durationSec: number;
  mode: 'takeover' | 'duel';
  comparisonUrl: string;
  controlsEs: string;
  controlsEn: string;
}

export const WORLD2CODE_DEMOS: World2CodeDemo[] = [
  {
    id: 'cafe',
    name: 'Garden café',
    nameEs: 'Café del jardín',
    frames: 1022,
    durationSec: 42.6,
    mode: 'takeover',
    comparisonUrl: 'https://kevinwang363.github.io/World2Code/media/garden-cafe.mp4?v=3',
    controlsEs: 'WASD mover · E puerta / sentarse · G silla · C pedir café · X salir',
    controlsEn: 'WASD move · E door / sit · G chair · C order coffee · X leave',
  },
  {
    id: 'rabbit-hole',
    name: 'Rabbit hole',
    nameEs: 'Madriguera',
    frames: 484,
    durationSec: 20.2,
    mode: 'takeover',
    comparisonUrl: 'https://kevinwang363.github.io/World2Code/media/rabbit-hole.mp4?v=3',
    controlsEs: 'Replay por capítulos · Take over para simulación en vivo',
    controlsEn: 'Chapter replay · Take over for live simulation',
  },
  {
    id: 'bicycle',
    name: 'Bicycle',
    nameEs: 'Bicicleta',
    frames: 465,
    durationSec: 19.4,
    mode: 'takeover',
    comparisonUrl: 'https://kevinwang363.github.io/World2Code/media/park-triptych.mp4?v=5',
    controlsEs: 'WASD mover · E banco · G guiar bici · R montar · X bajar',
    controlsEn: 'WASD move · E bench · G guide bicycle · R ride · X leave',
  },
  {
    id: 'museum',
    name: 'Museum',
    nameEs: 'Museo',
    frames: 398,
    durationSec: 16.6,
    mode: 'takeover',
    comparisonUrl: 'https://kevinwang363.github.io/World2Code/media/hall-triptych.mp4?v=6',
    controlsEs: 'WASD mover · E trepar · X bajar',
    controlsEn: 'WASD move · E climb · X descend',
  },
  {
    id: 'racing',
    name: 'Racing',
    nameEs: 'Carreras',
    frames: 360,
    durationSec: 15.0,
    mode: 'takeover',
    comparisonUrl: 'https://kevinwang363.github.io/World2Code/media/track-triptych.mp4?v=15',
    controlsEs: 'W acelerar · S marcha atrás · A/D girar · Espacio freno · Shift derrape · E turbo · R recuperar',
    controlsEn: 'W throttle · S reverse · A/D steer · Space brake · Shift drift · E boost · R recover',
  },
  {
    id: 'wukong',
    name: 'Wukong · Staff duel',
    nameEs: 'Wukong · Duelo de bastones',
    frames: 240,
    durationSec: 10.0,
    mode: 'duel',
    comparisonUrl: 'https://kevinwang363.github.io/World2Code/media/duel-triptych.mp4?v=7',
    controlsEs: 'Clic en la arena · WASD mover · J atacar · K parar · T reiniciar',
    controlsEn: 'Click the arena · WASD move · J attack · K parry · T reset',
  },
];

export const WORLD2CODE_DEMO_IDS = WORLD2CODE_DEMOS.map((demo) => demo.id);

export function isWorld2CodeDemoId(value: string): value is World2CodeDemoId {
  return (WORLD2CODE_DEMO_IDS as string[]).includes(value);
}

export function world2CodePreviewUrl(id: World2CodeDemoId): string {
  return `${WORLD2CODE_PLAYER_BASE}/demos/${id}/preview.jpg`;
}

export function world2CodeFirstFrameUrl(id: World2CodeDemoId): string {
  return `${WORLD2CODE_RAW_BASE}/demos/${id}/render/first.png`;
}

export function world2CodeProxyVideoUrl(id: World2CodeDemoId): string {
  return `${WORLD2CODE_RAW_BASE}/demos/${id}/proxy.mp4`;
}

export function world2CodePlayerUrl(id: World2CodeDemoId, chapter?: string): string {
  const params = new URLSearchParams({ demo: id, embed: '1' });
  if (chapter) params.set('chapter', chapter);
  return `${WORLD2CODE_PLAYER_BASE}/index.html?${params.toString()}`;
}

export function extractPlayableWorldHtml(reply: string): string | null {
  const raw = String(reply || '').trim();
  if (!raw) return null;
  const fenced = raw.match(/```(?:html|HTML)?\s*([\s\S]*?)```/);
  const candidate = (fenced?.[1] || raw)
    .replace(/^```(?:html|HTML)?\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  if (!candidate) return null;
  if (/<html[\s>]/i.test(candidate) || /<!doctype html>/i.test(candidate)) {
    return candidate;
  }
  if (/<canvas[\s>]/i.test(candidate) || /from\s+['"]three['"]/i.test(candidate) || /THREE\./.test(candidate)) {
    return wrapWorldSnippet(candidate);
  }
  return null;
}

export function wrapWorldSnippet(snippet: string): string {
  const body = String(snippet || '').trim();
  const looksLikeModule = /(?:^|\n)\s*import\s/.test(body) || /export\s+/.test(body);
  const script = looksLikeModule
    ? `<script type="module">\n${body}\n</script>`
    : `<script type="module">\nimport * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js';\n${body}\n</script>`;
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Mundo 3D generado</title>
  <style>html,body{margin:0;height:100%;background:#07090d;overflow:hidden}canvas{display:block;width:100%;height:100%}</style>
</head>
<body>
${/<canvas/i.test(body) ? '' : '<canvas id="view"></canvas>'}
${script}
</body>
</html>`;
}

export function buildLocalFallbackWorldHtml(prompt: string): string {
  const text = String(prompt || '').toLowerCase();
  const night = /noche|night|nocturn/.test(text);
  const character = /rojo|red/.test(text) ? '#f87171' : /verde|green/.test(text) ? '#4ade80' : '#38bdf8';
  const ground = /desierto|desert|arena/.test(text) ? '#a16207' : /nieve|snow/.test(text) ? '#e2e8f0' : '#166534';
  const sky = night ? '#020617' : '#082f49';
  const title = String(prompt || 'Mundo local').slice(0, 80).replace(/[<>&]/g, '');
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <style>html,body{margin:0;height:100%;background:${sky};overflow:hidden}canvas{display:block}</style>
  <script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js"}}</script>
</head>
<body>
<canvas id="view"></canvas>
<script type="module">
import * as THREE from 'three';
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
const scene = new THREE.Scene();
scene.background = new THREE.Color('${sky}');
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
camera.position.set(3.4, 2.3, 4.6);
scene.add(new THREE.HemisphereLight('${night ? '#93c5fd' : '#dbeafe'}', '#1e293b', ${night ? '0.7' : '1.15'}));
const sun = new THREE.DirectionalLight('${night ? '#c7d2fe' : '#fff7ed'}', ${night ? '0.55' : '1.35'});
sun.position.set(4, 6, 2);
scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(7, 48), new THREE.MeshStandardMaterial({ color: '${ground}' }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.85, 6, 12), new THREE.MeshStandardMaterial({ color: '${character}' }));
body.position.y = 0.88;
scene.add(body);
const keys = new Set();
addEventListener('keydown', (e) => keys.add(e.code));
addEventListener('keyup', (e) => keys.delete(e.code));
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
function tick() {
  const speed = 0.055;
  if (keys.has('KeyW') || keys.has('ArrowUp')) body.position.z -= speed;
  if (keys.has('KeyS') || keys.has('ArrowDown')) body.position.z += speed;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) body.position.x -= speed;
  if (keys.has('KeyD') || keys.has('ArrowRight')) body.position.x += speed;
  camera.position.x += (body.position.x + 3.4 - camera.position.x) * 0.08;
  camera.position.z += (body.position.z + 4.6 - camera.position.z) * 0.08;
  camera.lookAt(body.position.x, 0.7, body.position.z);
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
tick();
</script>
</body>
</html>`;
}

export const WORLD2CODE_STARTER_HTML = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Mundo inicial</title>
  <style>html,body{margin:0;height:100%;background:#081018;overflow:hidden}canvas{display:block}</style>
  <script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js"}}</script>
</head>
<body>
<canvas id="view"></canvas>
<script type="module">
import * as THREE from 'three';
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
const scene = new THREE.Scene();
scene.background = new THREE.Color('#081018');
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
camera.position.set(3.2, 2.2, 4.4);
camera.lookAt(0, 0.6, 0);
scene.add(new THREE.HemisphereLight('#dbeafe', '#1e293b', 1.2));
const sun = new THREE.DirectionalLight('#fff7ed', 1.4);
sun.position.set(4, 6, 2);
scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(6, 48), new THREE.MeshStandardMaterial({ color: '#14532d' }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.8, 6, 12), new THREE.MeshStandardMaterial({ color: '#38bdf8' }));
body.position.y = 0.85;
scene.add(body);
const keys = new Set();
addEventListener('keydown', (e) => keys.add(e.code));
addEventListener('keyup', (e) => keys.delete(e.code));
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
function tick() {
  const speed = 0.05;
  if (keys.has('KeyW')) body.position.z -= speed;
  if (keys.has('KeyS')) body.position.z += speed;
  if (keys.has('KeyA')) body.position.x -= speed;
  if (keys.has('KeyD')) body.position.x += speed;
  camera.position.x += (body.position.x + 3.2 - camera.position.x) * 0.08;
  camera.position.z += (body.position.z + 4.4 - camera.position.z) * 0.08;
  camera.lookAt(body.position.x, 0.7, body.position.z);
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
tick();
</script>
</body>
</html>`;
