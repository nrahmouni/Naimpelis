// Boot: build the stage, the parts, and the run, then step the world at a fixed
// rate from requestAnimationFrame. This file holds no rules and no drawing code.

import { createStage } from './stage.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createParticles } from './particles.js';
import { Hud } from './hud.js';
import { Game } from './game.js';

const STEP = 1 / 60;
const canvas = document.getElementById('stage');

const stage = createStage(canvas);
const input = createInput(canvas);
const audio = createAudio();
const particles = createParticles(stage);

let game = null;
const hud = new Hud((index) => game.pickCard(index));
game = new Game({ stage, hud, input, audio, particles });
for(const [id,action] of [['title-prompt',()=>game.startRun()],['glass-resume',()=>game.resume()],['glass-retry-paused',()=>game.startRun()],['glass-retry',()=>game.startRun()],['glass-menu',()=>game.toTitle()]])document.getElementById(id).addEventListener('click',()=>{audio.unlock();action();});
if(input.assisted)document.body.classList.add('assisted-controls');
document.body.setAttribute('data-game-ready','true');

function layout() {
  stage.resize();
  particles.setScale(window.innerHeight);
}

window.addEventListener('resize', layout);
layout();

// Browsers only start an audio context inside a gesture, so unlock on the first
// key or click rather than from the animation frame.
const unlock = () => audio.unlock();
window.addEventListener('keydown', unlock);
window.addEventListener('pointerdown', unlock);

// A click on the dome itself starts the run from the title screen.
canvas.addEventListener('pointerdown', () => {
  if (game.state === 'title') game.startRun();
});

let last = performance.now();
let accumulator = 0;

function frame(now) {
  const raw = (now - last) / 1000;
  last = now;
  accumulator += Math.min(raw, 0.1);

  let steps = 0;
  while (accumulator >= STEP && steps < 5) {
    game.update(STEP);
    accumulator -= STEP;
    steps += 1;
  }
  if (steps === 0) {
    // A slow display still needs the particles and the camera to move.
    game.updateParticlesOnly(Math.min(raw, 0.05));
  }

  stage.update(Math.min(raw, 0.05));
  stage.render();
  hud.tick(raw);
  input.endFrame();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

// A small handle for tooling: it can start a run, hurt the keeper, or read the
// state without knowing anything about the internals.
if(new URLSearchParams(location.search).has('test'))window.__glasswake = {
  game,
  start: () => game.startRun(),
  hurt: (amount) => game.hurtPlayer(amount),
  killPlayer: () => game.hurtPlayer(9999),
  state: () => game.state,
  addScore: (n) => game.addScore(n),
  choose: (i) => game.pickCard(i),
  /** Tooling only: start a run at a given wave and drip its whole budget at once,
   *  so a screenshot can be framed on a busy arena without waiting for the drip. */
  jump: (wave) => {
    game.startRun();
    game.wave = wave;
    game.beginWave(wave);
    for (let i = 0; i < 40; i += 1) game.waves.update(1);
    return game.enemies.length;
  },
};
