// Keyboard and mouse, turned into one "intent" per simulation step: a move direction relative to
// the camera, sprint, the point on the grass under the mouse, and the presses of this step.
//   WASD / arrows move · Shift sprint · mouse aims
//   Left click (hold) / J: shoot, charge for power · Right click / K: pass to the highlighted mate
//   Space / L: lofted through ball (with the ball) or slide tackle (without)
//   Left click / J without the ball: tackle · Right click / K without: call a press
//   Q: roulette spin · F: rainbow flick · E: switch player · 1-3: mentality · C: camera
//   P / Esc: pause · M: mute · a ball dropping in the air is volleyed, headed or bicycle-kicked
//   when the shoot button is down
import { groundPointUnderMouse } from './camera-director.js';

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const state = { keys, pressed, mouse: { x: 0, y: 0, inside: false }, buttons: new Set(), clicked: new Set(), released: new Set(), idle: 0, lastActivity: 0 };
  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    if (!keys.has(e.code)) pressed.add(e.code);
    keys.add(e.code);
    state.idle = 0;
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'KeyJ') state.released.add(0);
  });
  window.addEventListener('blur', () => keys.clear());
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    state.mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    state.mouse.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    state.mouse.inside = true;
  });
  canvas.addEventListener('mouseleave', () => { state.mouse.inside = false; });
  canvas.addEventListener('mousedown', (e) => { state.buttons.add(e.button); state.clicked.add(e.button); state.idle = 0; });
  window.addEventListener('mouseup', (e) => { if (state.buttons.delete(e.button)) state.released.add(e.button); });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  return state;
}

/** Read the devices once for this step; the one-shot presses are consumed. */
export function readIntent(input, camera, dt) {
  const k = input.keys;
  const up = k.has('KeyW') || k.has('ArrowUp');
  const down = k.has('KeyS') || k.has('ArrowDown');
  const left = k.has('KeyA') || k.has('ArrowLeft');
  const right = k.has('KeyD') || k.has('ArrowRight');
  const fwd = (up ? 1 : 0) - (down ? 1 : 0);
  const side = (right ? 1 : 0) - (left ? 1 : 0);
  // Screen-relative: "up" is away from the camera across the grass.
  let fx = 0, fz = -1;
  if (camera) {
    const d = { x: 0, y: 0, z: 0 };
    const e = camera.matrixWorld.elements;
    d.x = -e[8]; d.z = -e[10];
    const len = Math.hypot(d.x, d.z) || 1;
    fx = d.x / len; fz = d.z / len;
  }
  const rx = -fz, rz = fx;
  let moveX = fx * fwd + rx * side;
  let moveZ = fz * fwd + rz * side;
  const len = Math.hypot(moveX, moveZ);
  if (len > 1) { moveX /= len; moveZ /= len; }
  if (len > 0) input.idle = 0; else input.idle += dt;
  const take = (code) => { const had = input.pressed.has(code); input.pressed.delete(code); return had; };
  const click = (b) => { const had = input.clicked.has(b); input.clicked.delete(b); return had; };
  const release = (b) => { const had = input.released.has(b); input.released.delete(b); return had; };
  const leftClick = click(0);
  const rightClick = click(2);
  const jPressed = take('KeyJ');
  const kPressed = take('KeyK');
  let tactic = null;
  if (take('Digit1')) tactic = 0;
  if (take('Digit2')) tactic = 1;
  if (take('Digit3')) tactic = 2;
  const spacePressed = take('Space') || take('KeyL');
  return {
    moveX, moveZ,
    sprint: k.has('ShiftLeft') || k.has('ShiftRight'),
    aim: input.mouse.inside && camera ? groundPointUnderMouse(camera, input.mouse.x, input.mouse.y) : null,
    shootDown: input.buttons.has(0) || k.has('KeyJ'),
    shootUp: release(0),
    pass: rightClick || kPressed,
    loft: spacePressed,
    slide: spacePressed,
    tackle: leftClick || jPressed,
    press: rightClick || kPressed,
    switch: take('KeyE'),
    skill: take('KeyQ'),
    flick: take('KeyF'),
    tactic,
    idle: input.idle,
    camera: take('KeyC'),
    pause: take('KeyP') || take('Escape'),
    mute: take('KeyM'),
  };
}
