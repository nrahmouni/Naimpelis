// All sound is synthesised on the fly with WebAudio: no files, no network.
// The context is created on the first key press, as browsers require, and every
// cue is a short envelope over an oscillator or a burst of filtered noise.

export function createAudio() {
  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.32;
    master.connect(ctx.destination);

    const seconds = 0.5;
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return ctx;
  }

  function tone({ type = 'sine', from = 440, to = from, dur = 0.14, gain = 0.5, delay = 0, detune = 0 }) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.detune.value = detune;
    osc.frequency.setValueAtTime(from, t0);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise({ dur = 0.18, gain = 0.4, cutoff = 1200, q = 0.8, type = 'bandpass', delay = 0 }) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(cutoff, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, cutoff * 0.35), t0 + dur);
    filter.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, t0);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(env).connect(master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  return {
    unlock() {
      const c = ensure();
      if (c && c.state === 'suspended') c.resume();
    },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.32;
      return muted;
    },
    shoot() {
      tone({ type: 'square', from: 880, to: 340, dur: 0.09, gain: 0.16 });
      noise({ dur: 0.05, gain: 0.1, cutoff: 2600, type: 'highpass' });
    },
    bounce() {
      tone({ type: 'sine', from: 1500, to: 2100, dur: 0.08, gain: 0.11 });
    },
    hit() {
      noise({ dur: 0.07, gain: 0.22, cutoff: 1800 });
    },
    kill() {
      tone({ type: 'triangle', from: 420, to: 90, dur: 0.22, gain: 0.3 });
      noise({ dur: 0.16, gain: 0.2, cutoff: 900 });
    },
    hurt() {
      tone({ type: 'sawtooth', from: 200, to: 60, dur: 0.32, gain: 0.35 });
      noise({ dur: 0.24, gain: 0.3, cutoff: 500, type: 'lowpass' });
    },
    dash() {
      noise({ dur: 0.18, gain: 0.22, cutoff: 3000, type: 'highpass' });
      tone({ type: 'sine', from: 300, to: 900, dur: 0.14, gain: 0.12 });
    },
    waveStart() {
      tone({ type: 'triangle', from: 300, to: 600, dur: 0.3, gain: 0.22 });
      tone({ type: 'triangle', from: 450, to: 900, dur: 0.34, gain: 0.16, delay: 0.1 });
    },
    waveClear() {
      const notes = [523, 659, 784, 1046];
      notes.forEach((f, i) => tone({ type: 'triangle', from: f, to: f, dur: 0.26, gain: 0.2, delay: i * 0.075 }));
    },
    upgrade() {
      const notes = [392, 587, 880];
      notes.forEach((f, i) => tone({ type: 'sine', from: f, to: f * 1.02, dur: 0.3, gain: 0.22, delay: i * 0.06 }));
    },
    ui() {
      tone({ type: 'square', from: 620, to: 660, dur: 0.05, gain: 0.08 });
    },
    gameOver() {
      const notes = [392, 330, 262, 196];
      notes.forEach((f, i) => tone({ type: 'triangle', from: f, to: f * 0.96, dur: 0.5, gain: 0.26, delay: i * 0.16 }));
      noise({ dur: 1.2, gain: 0.14, cutoff: 400, type: 'lowpass' });
    },
  };
}
