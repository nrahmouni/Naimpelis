// Every sound is synthesised with Web Audio, no files: the crowd's bed of noise that swells with
// the play and roars for a goal, the referee's whistle, the thud of a strike, the clang of the
// woodwork and a swish of net.
export function createSound() {
  const s = { ctx: null, muted: false, crowdGain: null, roarGain: null, master: null };
  return s;
}

function noiseBuffer(ctx, seconds) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < len; i++) {
    b = 0.97 * b + 0.03 * (Math.random() * 2 - 1);
    d[i] = b * 6 + (Math.random() * 2 - 1) * 0.08;
  }
  return buf;
}

/** Audio may only start after a click or key press; call this from one. */
export function unlockSound(s) {
  if (s.ctx) { if (s.ctx.state === 'suspended') s.ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const ctx = new AC();
  s.ctx = ctx;
  s.master = ctx.createGain();
  s.master.gain.value = s.muted ? 0 : 0.8;
  s.master.connect(ctx.destination);
  const buf = noiseBuffer(ctx, 3);
  const bed = ctx.createBufferSource();
  bed.buffer = buf; bed.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass'; band.frequency.value = 520; band.Q.value = 0.6;
  s.crowdGain = ctx.createGain();
  s.crowdGain.gain.value = 0.12;
  bed.connect(band).connect(s.crowdGain).connect(s.master);
  bed.start();
  const roar = ctx.createBufferSource();
  roar.buffer = buf; roar.loop = true; roar.playbackRate.value = 1.3;
  const roarBand = ctx.createBiquadFilter();
  roarBand.type = 'bandpass'; roarBand.frequency.value = 900; roarBand.Q.value = 0.5;
  s.roarGain = ctx.createGain();
  s.roarGain.gain.value = 0;
  roar.connect(roarBand).connect(s.roarGain).connect(s.master);
  roar.start();
}

export function setMuted(s, muted) {
  s.muted = muted;
  if (s.master) s.master.gain.value = muted ? 0 : 0.8;
}

function tone(s, freq, start, dur, type = 'sine', gain = 0.2, slide = 0) {
  const ctx = s.ctx;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(gain, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(s.master);
  o.start(start);
  o.stop(start + dur + 0.05);
}

export function playWhistle(s, blasts = 1) {
  if (!s.ctx) return;
  const t = s.ctx.currentTime;
  for (let i = 0; i < blasts; i++) {
    const st = t + i * 0.42;
    const len = i === blasts - 1 && blasts > 1 ? 0.7 : 0.32;
    const o = s.ctx.createOscillator();
    const lfo = s.ctx.createOscillator();
    const lg = s.ctx.createGain();
    const g = s.ctx.createGain();
    o.frequency.value = 2650;
    lfo.frequency.value = 42; lg.gain.value = 140;
    lfo.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, st);
    g.gain.exponentialRampToValueAtTime(0.12, st + 0.02);
    g.gain.setValueAtTime(0.12, st + len - 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, st + len);
    o.connect(g).connect(s.master);
    o.start(st); lfo.start(st); o.stop(st + len + 0.05); lfo.stop(st + len + 0.05);
  }
}

export function playKick(s, power = 0.5) {
  if (!s.ctx) return;
  const t = s.ctx.currentTime;
  tone(s, 140 + power * 60, t, 0.12, 'sine', 0.35 + power * 0.3, -90);
  tone(s, 900, t, 0.03, 'square', 0.04 * (0.5 + power));
}

export function playPost(s) {
  if (!s.ctx) return;
  const t = s.ctx.currentTime;
  tone(s, 1180, t, 0.6, 'triangle', 0.2);
  tone(s, 1770, t, 0.4, 'sine', 0.1);
}

export function playNet(s) {
  if (!s.ctx) return;
  const ctx = s.ctx;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, 0.4);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass'; hp.frequency.value = 2500;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.5, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
  src.connect(hp).connect(g).connect(s.master);
  src.start();
}

/** Crowd volume follows excitement (0..1); a goal adds a roar that swells and fades. */
export function updateCrowdSound(s, excitement, roar) {
  if (!s.ctx) return;
  const now = s.ctx.currentTime;
  s.crowdGain.gain.setTargetAtTime(0.08 + excitement * 0.35, now, 0.3);
  s.roarGain.gain.setTargetAtTime(roar * 0.55, now, roar > 0.5 ? 0.08 : 0.8);
}
