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

export interface World2CodeChapter {
  id: string;
  labelEs: string;
  labelCa: string;
  labelEn: string;
  frames: number;
  start: number;
}

export interface World2CodeTouchKey {
  code: string;
  labelEs: string;
  labelCa: string;
  labelEn: string;
  /** true = mantener pulsado (freno, derrape, movimiento); false = pulsación instantánea. */
  hold: boolean;
}

export type World2CodeTouchLayout = 'walk' | 'drive' | 'duel';

export interface World2CodeDemo {
  id: World2CodeDemoId;
  name: string;
  nameEs: string;
  nameCa: string;
  frames: number;
  durationSec: number;
  mode: 'takeover' | 'duel';
  comparisonUrl: string;
  controlsEs: string;
  controlsCa: string;
  controlsEn: string;
  chapters: World2CodeChapter[];
  defaultChapter: string | null;
  touchLayout: World2CodeTouchLayout;
  touchKeys: World2CodeTouchKey[];
  /** En wukong el duelo se inicia con un clic/tap dentro de la arena. */
  needsArenaClick?: boolean;
}

export const WORLD2CODE_DEMOS: World2CodeDemo[] = [
  {
    id: 'cafe',
    name: 'Garden café',
    nameEs: 'Café del jardín',
    nameCa: 'Cafè del jardí',
    frames: 1022,
    durationSec: 42.6,
    mode: 'takeover',
    comparisonUrl: 'https://kevinwang363.github.io/World2Code/media/garden-cafe.mp4?v=3',
    controlsEs: 'WASD mover · E puerta / sentarse · G silla · C pedir café · X salir',
    controlsCa: 'WASD moure · E porta / seure · G cadira · C demanar cafè · X sortir',
    controlsEn: 'WASD move · E door / sit · G chair · C order coffee · X leave',
    chapters: [
      { id: 'garden', labelEs: 'Mesa', labelCa: 'Taula', labelEn: 'Table', frames: 174, start: 0 },
      { id: 'street', labelEs: 'Cruce', labelCa: 'Cruïlla', labelEn: 'Crossing', frames: 288, start: 174 },
      { id: 'approach', labelEs: 'Llegada', labelCa: 'Arribada', labelEn: 'Approach', frames: 69, start: 462 },
      { id: 'entrance', labelEs: 'Entrada', labelCa: 'Entrada', labelEn: 'Entrance', frames: 97, start: 531 },
      { id: 'service', labelEs: 'Cafetería', labelCa: 'Cafeteria', labelEn: 'Café', frames: 394, start: 628 },
    ],
    defaultChapter: 'street',
    touchLayout: 'walk',
    touchKeys: [
      { code: 'KeyE', labelEs: 'Puerta', labelCa: 'Porta', labelEn: 'Door', hold: false },
      { code: 'KeyG', labelEs: 'Silla', labelCa: 'Cadira', labelEn: 'Chair', hold: false },
      { code: 'KeyC', labelEs: 'Café', labelCa: 'Cafè', labelEn: 'Coffee', hold: false },
      { code: 'KeyX', labelEs: 'Salir', labelCa: 'Sortir', labelEn: 'Leave', hold: false },
    ],
  },
  {
    id: 'rabbit-hole',
    name: 'Rabbit hole',
    nameEs: 'Madriguera',
    nameCa: 'Cau del conill',
    frames: 484,
    durationSec: 20.2,
    mode: 'takeover',
    comparisonUrl: 'https://kevinwang363.github.io/World2Code/media/rabbit-hole.mp4?v=3',
    controlsEs: 'WASD mover · E encoger / abrir nevera · X cerrar nevera',
    controlsCa: 'WASD moure · E encongir / obrir nevera · X tancar nevera',
    controlsEn: 'WASD move · E shrink / open fridge · X close fridge',
    chapters: [
      { id: 'forest', labelEs: 'Bosque', labelCa: 'Bosc', labelEn: 'Forest', frames: 214, start: 0 },
      { id: 'fridge', labelEs: 'Revelación', labelCa: 'Revelació', labelEn: 'Reveal', frames: 90, start: 214 },
      { id: 'shelf', labelEs: 'Estantería', labelCa: 'Prestatge', labelEn: 'Shelf', frames: 180, start: 304 },
    ],
    defaultChapter: 'forest',
    touchLayout: 'walk',
    touchKeys: [
      { code: 'KeyE', labelEs: 'Usar', labelCa: 'Usar', labelEn: 'Use', hold: false },
      { code: 'KeyX', labelEs: 'Cerrar', labelCa: 'Tancar', labelEn: 'Close', hold: false },
    ],
  },
  {
    id: 'bicycle',
    name: 'Bicycle',
    nameEs: 'Bicicleta',
    nameCa: 'Bicicleta',
    frames: 465,
    durationSec: 19.4,
    mode: 'takeover',
    comparisonUrl: 'https://kevinwang363.github.io/World2Code/media/park-triptych.mp4?v=5',
    controlsEs: 'WASD mover · E banco · G guiar bici · R montar · X bajar',
    controlsCa: 'WASD moure · E banc · G guiar bici · R pujar · X baixar',
    controlsEn: 'WASD move · E bench · G guide bicycle · R ride · X leave',
    chapters: [],
    defaultChapter: null,
    touchLayout: 'walk',
    touchKeys: [
      { code: 'KeyE', labelEs: 'Banco', labelCa: 'Banc', labelEn: 'Bench', hold: false },
      { code: 'KeyG', labelEs: 'Guiar', labelCa: 'Guiar', labelEn: 'Guide', hold: false },
      { code: 'KeyR', labelEs: 'Montar', labelCa: 'Pujar', labelEn: 'Ride', hold: false },
      { code: 'KeyX', labelEs: 'Bajar', labelCa: 'Baixar', labelEn: 'Leave', hold: false },
    ],
  },
  {
    id: 'museum',
    name: 'Museum',
    nameEs: 'Museo',
    nameCa: 'Museu',
    frames: 398,
    durationSec: 16.6,
    mode: 'takeover',
    comparisonUrl: 'https://kevinwang363.github.io/World2Code/media/hall-triptych.mp4?v=6',
    controlsEs: 'WASD mover · E trepar · X bajar',
    controlsCa: 'WASD moure · E enfilar · X baixar',
    controlsEn: 'WASD move · E climb · X descend',
    chapters: [],
    defaultChapter: null,
    touchLayout: 'walk',
    touchKeys: [
      { code: 'KeyE', labelEs: 'Trepar', labelCa: 'Enfilar', labelEn: 'Climb', hold: false },
      { code: 'KeyX', labelEs: 'Bajar', labelCa: 'Baixar', labelEn: 'Descend', hold: false },
    ],
  },
  {
    id: 'racing',
    name: 'Racing',
    nameEs: 'Carreras',
    nameCa: 'Curses',
    frames: 360,
    durationSec: 15.0,
    mode: 'takeover',
    comparisonUrl: 'https://kevinwang363.github.io/World2Code/media/track-triptych.mp4?v=15',
    controlsEs: 'W acelerar · S marcha atrás · A/D girar · Espacio freno · Shift derrape · E turbo · R recuperar',
    controlsCa: 'W accelerar · S marxa enrere · A/D girar · Espai fre · Shift derrapatge · E turbo · R recuperar',
    controlsEn: 'W throttle · S reverse · A/D steer · Space brake · Shift drift · E boost · R recover',
    chapters: [],
    defaultChapter: null,
    touchLayout: 'drive',
    touchKeys: [
      { code: 'Space', labelEs: 'Freno', labelCa: 'Fre', labelEn: 'Brake', hold: true },
      { code: 'ShiftLeft', labelEs: 'Derrape', labelCa: 'Derrapatge', labelEn: 'Drift', hold: true },
      { code: 'KeyE', labelEs: 'Turbo', labelCa: 'Turbo', labelEn: 'Boost', hold: false },
      { code: 'KeyR', labelEs: 'Recuperar', labelCa: 'Recuperar', labelEn: 'Recover', hold: false },
    ],
  },
  {
    id: 'wukong',
    name: 'Wukong · Staff duel',
    nameEs: 'Wukong · Duelo de bastones',
    nameCa: 'Wukong · Duel de bastons',
    frames: 240,
    durationSec: 10.0,
    mode: 'duel',
    comparisonUrl: 'https://kevinwang363.github.io/World2Code/media/duel-triptych.mp4?v=7',
    controlsEs: 'Clic en la arena · WASD mover · J atacar · K parar · T reiniciar',
    controlsCa: 'Clic a l’arena · WASD moure · J atacar · K parar · T reiniciar',
    controlsEn: 'Click the arena · WASD move · J attack · K parry · T reset',
    chapters: [],
    defaultChapter: null,
    touchLayout: 'duel',
    needsArenaClick: true,
    touchKeys: [
      { code: 'KeyJ', labelEs: 'Atacar', labelCa: 'Atacar', labelEn: 'Attack', hold: false },
      { code: 'KeyK', labelEs: 'Parar', labelCa: 'Parar', labelEn: 'Parry', hold: false },
      { code: 'KeyT', labelEs: 'Reiniciar', labelCa: 'Reiniciar', labelEn: 'Reset', hold: false },
    ],
  },
];

export const WORLD2CODE_DEMO_IDS = WORLD2CODE_DEMOS.map((demo) => demo.id);

export function isWorld2CodeDemoId(value: string): value is World2CodeDemoId {
  return (WORLD2CODE_DEMO_IDS as string[]).includes(value);
}

export function findWorld2CodeDemo(id: string): World2CodeDemo | null {
  return WORLD2CODE_DEMOS.find((demo) => demo.id === id) || null;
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

export function world2CodePlayerUrl(id: World2CodeDemoId, chapter?: string | null): string {
  const params = new URLSearchParams({ demo: id, embed: '1' });
  if (chapter) params.set('chapter', chapter);
  return `${WORLD2CODE_PLAYER_BASE}/index.html?${params.toString()}`;
}

function findHtmlDocumentStart(value: string): number {
  const lower = value.toLowerCase();
  const doctype = lower.indexOf('<!doctype html');
  const htmlTag = lower.indexOf('<html');
  const found = [doctype, htmlTag].filter((index) => index >= 0);
  return found.length ? Math.min(...found) : -1;
}

function collectFenceCandidates(raw: string): string[] {
  const out: string[] = [];
  const fenceRe = /```[a-zA-Z0-9_-]*[ \t]*\r?\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = fenceRe.exec(raw))) {
    const body = (match[1] || '').trim();
    if (body) out.push(body);
  }
  // Also handle a single-line fence such as "```html <!doctype html>..."
  const inlineFence = raw.match(/```(?:html|HTML)?[ \t]+([\s\S]*?)```/);
  if (inlineFence) {
    const body = (inlineFence[1] || '').trim();
    if (body && !out.includes(body)) out.push(body);
  }
  return out;
}

/**
 * Extracts a complete playable HTML document from a model reply.
 * Handles multiple code fences, prose around the document, partial documents
 * and bare Three.js snippets.
 */
export function extractPlayableWorldHtml(reply: string): string | null {
  const raw = String(reply || '').trim();
  if (!raw) return null;
  const candidates = collectFenceCandidates(raw);
  if (!candidates.length) candidates.push(raw);

  for (const candidate of candidates) {
    const start = findHtmlDocumentStart(candidate);
    if (start < 0) continue;
    const sliced = candidate.slice(start).trim();
    const lower = sliced.toLowerCase();
    const endIdx = lower.lastIndexOf('</html>');
    const html = endIdx >= 0 ? sliced.slice(0, endIdx + 7) : sliced;
    if (/<!doctype html|<html[\s>]/i.test(html)) return html.trim();
  }

  for (const candidate of candidates) {
    const looksLikeWorld =
      /<canvas[\s>]/i.test(candidate) ||
      /from\s+['"]three['"]/i.test(candidate) ||
      /THREE\./.test(candidate);
    if (looksLikeWorld) return wrapWorldSnippet(candidate);
  }
  return null;
}

/**
 * Ensures a generated document includes the postMessage -> KeyboardEvent bridge
 * used by the on-screen touch controls. Safe to call on any HTML string.
 */
export function injectWorldTouchBridge(html: string): string {
  const value = String(html || '');
  if (!value) return value;
  if (value.includes('__w2cBridgeInstalled')) return value;

  // Use the same real-document anchors as the CSP injector so tags appearing
  // inside JS strings or attributes with '>' never get corrupted.
  const anchors = scanDocumentAnchors(value);
  const body = anchors.body || findTagBeforeScripts(value, 'body');
  if (body) {
    return `${value.slice(0, body.end)}\n${WORLD2CODE_PREVIEW_BRIDGE_SCRIPT}${value.slice(body.end)}`;
  }
  const head = anchors.head || findTagBeforeScripts(value, 'head');
  if (head) {
    // Insert at the start of <head> so it runs before the world's own scripts.
    return `${value.slice(0, head.end)}\n${WORLD2CODE_PREVIEW_BRIDGE_SCRIPT}${value.slice(head.end)}`;
  }
  const htmlTag = anchors.html || findTagBeforeScripts(value, 'html');
  if (htmlTag) {
    return `${value.slice(0, htmlTag.end)}<head>${WORLD2CODE_PREVIEW_BRIDGE_SCRIPT}</head>${value.slice(htmlTag.end)}`;
  }
  return `<!doctype html><html><head>${WORLD2CODE_PREVIEW_BRIDGE_SCRIPT}</head><body>${value}</body></html>`;
}

/** Maximum size of a generated world document accepted by the studio and routes. */
export const MAX_WORLD_HTML_CHARS = 120_000;

/** A world document is usable only when it closes properly and contains code. */
export function isCompleteWorldHtml(html: string): boolean {
  const value = String(html || '');
  if (value.length < 200 || value.length > MAX_WORLD_HTML_CHARS) return false;
  if (!/<\/html>/i.test(value)) return false;
  if (!/<canvas[\s>]/i.test(value) && !/<script[\s>]/i.test(value)) return false;
  if (!/<\/body>/i.test(value) && !/<\/script>/i.test(value)) return false;
  return true;
}

/**
 * Classic (non-module) script that turns touch-control postMessages into real
 * KeyboardEvents so any generated world listening to keydown/keyup responds.
 * Injected into the studio preview document and every generated template.
 */
export const WORLD2CODE_PREVIEW_BRIDGE_SCRIPT = `<script>
(function(){
  if(window.__w2cBridgeInstalled)return;window.__w2cBridgeInstalled=true;
  var held={};
  function w2cKeyFor(code){
    if(typeof code!=='string'||!code)return code;
    if(code.length===4&&code.slice(0,3)==='Key'){var ch=code.charAt(3);if(ch>='A'&&ch<='Z')return ch.toLowerCase();}
    if(code.length===6&&code.slice(0,5)==='Digit'){var d=code.charAt(5);if(d>='0'&&d<='9')return d;}
    if(code==='Space')return ' ';
    if(code==='ShiftLeft'||code==='ShiftRight')return 'Shift';
    if(code==='ControlLeft'||code==='ControlRight')return 'Control';
    if(code==='AltLeft'||code==='AltRight')return 'Alt';
    if(code==='ArrowUp'||code==='ArrowDown'||code==='ArrowLeft'||code==='ArrowRight')return code;
    if(code==='Enter'||code==='Escape'||code==='Tab')return code;
    return code;
  }
  function fire(type,code,repeat){
    try{window.dispatchEvent(new KeyboardEvent(type,{code:code,key:w2cKeyFor(code),bubbles:true,repeat:!!repeat}));}catch(e){}
  }
  window.addEventListener('message',function(event){
    var msg=event.data&&event.data.w2cKey;
    if(!msg||typeof msg.code!=='string')return;
    if(msg.down){var repeat=!!held[msg.code]||!!msg.repeat;held[msg.code]=true;fire('keydown',msg.code,repeat);}
    else{delete held[msg.code];fire('keyup',msg.code,false);}
  });
  window.addEventListener('blur',function(){for(var code in held){fire('keyup',code,false);}held={};});
})();
</script>`;

const WORLD_TOUCH_BRIDGE = `const __w2cKeys=new Set(),__w2cTaps=new Set();
function __w2cDown(code,captureTap){if(!code)return;if(captureTap&&!__w2cKeys.has(code))__w2cTaps.add(code);__w2cKeys.add(code);}
function __w2cUp(code){if(code)__w2cKeys.delete(code);}
addEventListener('message',(event)=>{const msg=event.data&&event.data.w2cKey;if(!msg||typeof msg.code!=='string')return;if(msg.down)__w2cDown(msg.code,!msg.repeat);else __w2cUp(msg.code);});
addEventListener('keydown',(event)=>{if(event.repeat)return;__w2cDown(event.code,true);});
addEventListener('keyup',(event)=>__w2cUp(event.code));
addEventListener('blur',()=>{__w2cKeys.clear();__w2cTaps.clear();});`;

export function wrapWorldSnippet(snippet: string): string {
  const body = String(snippet || '').trim();
  const hasMarkup = /<(?:canvas|body|div|script|style|main)[\s>]/i.test(body);
  if (hasMarkup) {
    const hasHtmlTag = /<html[\s>]/i.test(body);
    const inner = hasHtmlTag
      ? body
      : `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Mundo 3D generado</title>
  <style>html,body{margin:0;height:100%;background:#07090d;overflow:hidden}canvas{display:block;width:100%;height:100%}</style>
</head>
<body>
${body}
</body>
</html>`;
    return inner;
  }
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
<canvas id="view"></canvas>
${script}
<script type="module">
${WORLD_TOUCH_BRIDGE}
const __w2cCanvas=document.getElementById('view');
const __w2cResize=()=>{if(!__w2cCanvas)return;const r=__w2cCanvas.getBoundingClientRect();if(r.width&&r.height){__w2cCanvas.width=r.width;__w2cCanvas.height=r.height;}};
addEventListener('resize',__w2cResize);
</script>
</body>
</html>`;
}

function sharedWorldStyles(sky: string): string {
  return `html,body{margin:0;height:100%;background:${sky};overflow:hidden;touch-action:none;-webkit-user-select:none;user-select:none}canvas{display:block;width:100%;height:100%}`;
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
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
  <title>${title}</title>
  <style>${sharedWorldStyles(sky)}</style>
  <script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js"}}</script>
</head>
<body>
<canvas id="view"></canvas>
<script type="module">
import * as THREE from 'three';
${WORLD_TOUCH_BRIDGE}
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
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
function tick() {
  const speed = 0.055;
  if (__w2cKeys.has('KeyW') || __w2cKeys.has('ArrowUp')) body.position.z -= speed;
  if (__w2cKeys.has('KeyS') || __w2cKeys.has('ArrowDown')) body.position.z += speed;
  if (__w2cKeys.has('KeyA') || __w2cKeys.has('ArrowLeft')) body.position.x -= speed;
  if (__w2cKeys.has('KeyD') || __w2cKeys.has('ArrowRight')) body.position.x += speed;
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
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
  <title>Mundo inicial</title>
  <style>${sharedWorldStyles('#081018')}</style>
  <script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js"}}</script>
</head>
<body>
<canvas id="view"></canvas>
<script type="module">
import * as THREE from 'three';
${WORLD_TOUCH_BRIDGE}
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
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
  if (__w2cKeys.has('KeyW') || __w2cKeys.has('ArrowUp')) body.position.z -= speed;
  if (__w2cKeys.has('KeyS') || __w2cKeys.has('ArrowDown')) body.position.z += speed;
  if (__w2cKeys.has('KeyA') || __w2cKeys.has('ArrowLeft')) body.position.x -= speed;
  if (__w2cKeys.has('KeyD') || __w2cKeys.has('ArrowRight')) body.position.x += speed;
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

const STUDIO_PREVIEW_CSP =
  "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; connect-src https://cdn.jsdelivr.net; font-src data:; base-uri 'none'; form-action 'none'";

const HTML_TAG_ATTRS = `(?:"[^"]*"|'[^']*'|[^'">])*`;
const META_TAG_RE = new RegExp(`(?:\\r?\\n[ \\t]*)?<meta\\b${HTML_TAG_ATTRS}>`, 'gi');
const CSP_HTTP_EQUIV_RE =
  /\bhttp-equiv\s*=\s*(?:"\s*Content-Security-Policy\s*"|'\s*Content-Security-Policy\s*'|Content-Security-Policy(?=[\s/>]|$))/i;

/** Removes any author-supplied CSP meta so it cannot relax the studio policy. */
function stripCspMetaTags(value: string): string {
  return value.replace(META_TAG_RE, (tag) => (CSP_HTTP_EQUIV_RE.test(tag) ? '' : tag));
}

interface DocumentAnchors {
  head: { index: number; end: number } | null;
  html: { index: number; end: number } | null;
  body: { index: number; end: number } | null;
}

/**
 * Scans only the document preamble (whitespace, comments, doctype, <html>,
 * <head>, <body>) so we never mistake a "<head>"/"<body>" string inside JS for
 * the real tag. Tag attributes accept quoted values containing '>'.
 */
function scanDocumentAnchors(value: string): DocumentAnchors {
  let index = 0;
  let html: { index: number; end: number } | null = null;
  let head: { index: number; end: number } | null = null;
  while (index < value.length) {
    const rest = value.slice(index);
    const ws = /^\s+/.exec(rest);
    if (ws) {
      index += ws[0].length;
      continue;
    }
    const comment = /^<!--[\s\S]*?-->/.exec(rest);
    if (comment) {
      index += comment[0].length;
      continue;
    }
    const doctype = /^<!doctype\b[^>]*>/i.exec(rest);
    if (doctype) {
      index += doctype[0].length;
      continue;
    }
    const processing = /^<\?[^>]*\?>/.exec(rest);
    if (processing) {
      index += processing[0].length;
      continue;
    }
    const htmlTag = new RegExp(`^<html\\b${HTML_TAG_ATTRS}>`, 'i').exec(rest);
    if (htmlTag && !html) {
      html = { index, end: index + htmlTag[0].length };
      index += htmlTag[0].length;
      continue;
    }
    const headTag = new RegExp(`^<head\\b${HTML_TAG_ATTRS}>`, 'i').exec(rest);
    if (headTag && !head) {
      head = { index, end: index + headTag[0].length };
      index += headTag[0].length;
      continue;
    }
    const bodyTag = new RegExp(`^<body\\b${HTML_TAG_ATTRS}>`, 'i').exec(rest);
    if (bodyTag) {
      return { head, html, body: { index, end: index + bodyTag[0].length } };
    }
    // Once real content starts (anything that is not head markup), stop looking
    // for the body tag: a "<body>" later in the file is almost certainly JS.
    if (!headTag) break;
  }
  return { head, html, body: null };
}

function findTagBeforeScripts(
  value: string,
  tag: 'head' | 'html' | 'body'
): { index: number; end: number } | null {
  const scriptMatch = /<script\b/i.exec(value);
  let cutoff = scriptMatch ? scriptMatch.index : value.length;
  if (tag === 'head') {
    const bodyMatch = /<body\b/i.exec(value);
    if (bodyMatch && bodyMatch.index < cutoff) cutoff = bodyMatch.index;
  }
  if (tag === 'body') {
    // A real <body> comes after </head>; only search from there when it exists.
    const headClose = /<\/head\s*>/i.exec(value);
    if (headClose) {
      const start = headClose.index + headClose[0].length;
      const re = new RegExp(`<body\\b${HTML_TAG_ATTRS}>`, 'i');
      const match = re.exec(value.slice(start));
      if (!match) return null;
      const index = start + match.index;
      return { index, end: index + match[0].length };
    }
  }
  const re = new RegExp(`<${tag}\\b${HTML_TAG_ATTRS}>`, 'i');
  const match = re.exec(value.slice(0, cutoff));
  if (!match || match.index === undefined) return null;
  return { index: match.index, end: match.index + match[0].length };
}

/**
 * Adds a restrictive CSP meta tag to a generated world document so that the
 * sandboxed studio preview can only load Three.js from jsDelivr. Any CSP meta
 * already present in the document is stripped first, so an author-supplied
 * policy can never weaken or bypass the studio policy.
 */
export function injectStudioPreviewCsp(html: string): string {
  const value = String(html || '');
  if (!value) return value;
  const stripped = stripCspMetaTags(value);
  const meta = `<meta http-equiv="Content-Security-Policy" content="${STUDIO_PREVIEW_CSP}">`;
  const anchors = scanDocumentAnchors(stripped);
  const head = anchors.head || findTagBeforeScripts(stripped, 'head');
  if (head) {
    return `${stripped.slice(0, head.end)}\n  ${meta}${stripped.slice(head.end)}`;
  }
  const htmlTag = anchors.html || findTagBeforeScripts(stripped, 'html');
  if (htmlTag) {
    return `${stripped.slice(0, htmlTag.end)}\n<head>\n  ${meta}\n</head>${stripped.slice(htmlTag.end)}`;
  }
  return `<head>\n  ${meta}\n</head>\n${stripped}`;
}

/** Full document prepared for the sandboxed studio preview iframe. */
export function buildStudioPreviewDocument(html: string): string {
  return injectWorldTouchBridge(injectStudioPreviewCsp(html));
}
