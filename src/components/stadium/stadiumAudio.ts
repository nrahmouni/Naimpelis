import type { StadiumReactionType } from '../../shared/stadiumMode';

export interface StadiumSpatialAudioHandle {
  unlock: () => void;
  setAmbientVolume: (vol01: number) => void;
  setMuted: (muted: boolean) => void;
  setExcitement: (level01: number) => void;
  triggerReaction: (kind: StadiumReactionType, panX?: number) => void;
  dispose: () => void;
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const len = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, len, sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const out = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      // Pink-ish filtering for warm crowd bed
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      out[i] = (b0 + b1 + b2 + white * 0.04) * 0.55;
    }
  }
  return buffer;
}

/**
 * Procedural Web Audio spatial stadium ambience engine with independent volume
 * control from match audio. Zero external MP3 files required.
 */
export function createStadiumSpatialAudio(initialVolume = 0.35): StadiumSpatialAudioHandle {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let crowdBedGain: GainNode | null = null;
  let crowdFilter: BiquadFilterNode | null = null;
  let bedSource: AudioBufferSourceNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  let lfoOsc: OscillatorNode | null = null;
  let lfoGain: GainNode | null = null;
  let disposed = false;

  let volume = Math.max(0, Math.min(1, initialVolume));
  let muted = false;
  let excitement = 0.15;

  const ensureStarted = () => {
    if (disposed || typeof window === 'undefined') return;
    if (!ctx) {
      const CtxCtor =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!CtxCtor) return;
      try {
        ctx = new CtxCtor();
        masterGain = ctx.createGain();
        masterGain.gain.value = muted ? 0 : volume;
        masterGain.connect(ctx.destination);

        noiseBuffer = createNoiseBuffer(ctx, 4.0);

        // Continuous stereo crowd murmur bed
        bedSource = ctx.createBufferSource();
        bedSource.buffer = noiseBuffer;
        bedSource.loop = true;

        crowdFilter = ctx.createBiquadFilter();
        crowdFilter.type = 'bandpass';
        crowdFilter.frequency.value = 540;
        crowdFilter.Q.value = 0.65;

        crowdBedGain = ctx.createGain();
        crowdBedGain.gain.value = 0.18 + excitement * 0.28;

        // Subtle wave modulation LFO so crowd breathes organically
        lfoOsc = ctx.createOscillator();
        lfoOsc.type = 'sine';
        lfoOsc.frequency.value = 0.18;
        lfoGain = ctx.createGain();
        lfoGain.gain.value = 110;
        lfoOsc.connect(lfoGain);
        lfoGain.connect(crowdFilter.frequency);
        lfoOsc.start();

        bedSource.connect(crowdFilter);
        crowdFilter.connect(crowdBedGain);
        crowdBedGain.connect(masterGain);
        bedSource.start();
      } catch {
        // Ignore audio restrictions on headless browsers
        return;
      }
    }
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  };

  const applyGain = () => {
    if (!ctx || !masterGain) return;
    const target = muted ? 0 : volume;
    masterGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
  };

  const triggerReaction = (kind: StadiumReactionType, panX = 0) => {
    if (disposed || muted || volume <= 0.01) return;
    ensureStarted();
    if (!ctx || !masterGain || !noiseBuffer) return;

    const now = ctx.currentTime;
    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = Math.max(-0.85, Math.min(0.85, panX));
      panner.connect(masterGain);
    }
    const dest: AudioNode = panner ?? masterGain;

    if (kind === 'goal') {
      // Big stadium roar swell
      const roar = ctx.createBufferSource();
      roar.buffer = noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420, now);
      bp.frequency.exponentialRampToValueAtTime(980, now + 0.55);
      bp.frequency.exponentialRampToValueAtTime(520, now + 3.8);
      bp.Q.value = 0.55;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.85, now + 0.25);
      g.gain.exponentialRampToValueAtTime(0.001, now + 4.4);
      roar.connect(bp);
      bp.connect(g);
      g.connect(dest);
      roar.start(now);
      roar.stop(now + 4.5);

      // Subtle stadium horn chord
      const horn = ctx.createOscillator();
      horn.type = 'sawtooth';
      horn.frequency.value = 220;
      const hlp = ctx.createBiquadFilter();
      hlp.type = 'lowpass';
      hlp.frequency.value = 620;
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.001, now);
      hg.gain.linearRampToValueAtTime(0.11, now + 0.12);
      hg.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
      horn.connect(hlp);
      hlp.connect(hg);
      hg.connect(dest);
      horn.start(now);
      horn.stop(now + 1.2);
      return;
    }

    if (kind === 'applause') {
      for (let i = 0; i < 6; i += 1) {
        const t = now + i * 0.17 + Math.random() * 0.04;
        const clap = ctx.createBufferSource();
        clap.buffer = noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.value = 1400 + Math.random() * 600;
        hp.Q.value = 1.4;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.42, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        clap.connect(hp);
        hp.connect(g);
        g.connect(dest);
        clap.start(t);
        clap.stop(t + 0.16);
      }
      return;
    }

    if (kind === 'whistle') {
      // Crisp referee whistle with fast pea trill
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2860, now);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 34;
      const lg = ctx.createGain();
      lg.gain.value = 95;
      lfo.connect(lg);
      lg.connect(osc.frequency);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.025);
      g.gain.setValueAtTime(0.14, now + 0.34);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.56);
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      lfo.start(now);
      osc.stop(now + 0.58);
      lfo.stop(now + 0.58);
    }
  };

  return {
    unlock: () => ensureStarted(),
    setAmbientVolume: (vol01: number) => {
      volume = Math.max(0, Math.min(1, vol01));
      applyGain();
    },
    setMuted: (nextMuted: boolean) => {
      muted = nextMuted;
      applyGain();
    },
    setExcitement: (level01: number) => {
      excitement = Math.max(0, Math.min(1, level01));
      if (ctx && crowdBedGain && crowdFilter) {
        crowdBedGain.gain.setTargetAtTime(0.16 + excitement * 0.42, ctx.currentTime, 0.25);
        crowdFilter.frequency.setTargetAtTime(480 + excitement * 420, ctx.currentTime, 0.35);
      }
    },
    triggerReaction,
    dispose: () => {
      disposed = true;
      try {
        bedSource?.stop();
        lfoOsc?.stop();
      } catch {
        // ignore already stopped
      }
      if (ctx) {
        void ctx.close().catch(() => {});
        ctx = null;
      }
    },
  };
}
