// Keyboard and mouse, normalised for the simulation: a movement axis, the aim
// point in normalised device coordinates, and single-frame "pressed" edges for
// menu keys. No gameplay code reads a raw event.

const MOVE_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

const BLOCK_DEFAULT = new Set([...MOVE_KEYS, 'Space', 'Enter', 'Escape', 'Tab']);

export function createInput(canvas) {
  const assisted = /[?&]platform=tv\b/.test(location.search) || navigator.maxTouchPoints>0;
  const down = new Set();
  const pressed = new Set();
  const aim = { x: 0, y: 0, active: false };
  let firing = false;
  let pointerX = 0;
  let pointerY = 0;

  function onKeyDown(event) {
    if (event.repeat) {
      if (BLOCK_DEFAULT.has(event.code)) event.preventDefault();
      return;
    }
    if (BLOCK_DEFAULT.has(event.code)) event.preventDefault();
    down.add(event.code);
    pressed.add(event.code);
  }

  function onKeyUp(event) {
    down.delete(event.code);
  }

  function updatePointer(event) {
    const rect = canvas.getBoundingClientRect();
    pointerX = event.clientX - rect.left;
    pointerY = event.clientY - rect.top;
    aim.x = (pointerX / rect.width) * 2 - 1;
    aim.y = -(pointerY / rect.height) * 2 + 1;
    aim.active = true;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => { down.clear(); firing = false; });
  canvas.addEventListener('mousemove', updatePointer);
  canvas.addEventListener('mousedown', (event) => {
    if (event.button === 0) firing = true;
    updatePointer(event);
  });
  window.addEventListener('mouseup', (event) => {
    if (event.button === 0) firing = false;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    aim, assisted,
    get firing() { return assisted || firing; },
    get pointerX() { return pointerX; },
    get pointerY() { return pointerY; },
    isDown: (code) => down.has(code),
    /** True once per physical press, and consumed by the caller. */
    consume(code) {
      if (!pressed.has(code)) return false;
      pressed.delete(code);
      return true;
    },
    /** -1..1 on each axis, with diagonals normalised. */
    axis() {
      let x = 0;
      let z = 0;
      if (down.has('KeyA') || down.has('ArrowLeft')) x -= 1;
      if (down.has('KeyD') || down.has('ArrowRight')) x += 1;
      if (down.has('KeyW') || down.has('ArrowUp')) z -= 1;
      if (down.has('KeyS') || down.has('ArrowDown')) z += 1;
      if (x !== 0 || z !== 0) {
        const len = Math.hypot(x, z) || 1;
        x /= len;
        z /= len;
      }
      return { x, z };
    },
    endFrame() {
      pressed.clear();
    },
  };
}
