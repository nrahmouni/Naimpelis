import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ActiveCineStudioHookSoundId,
  CINE_STUDIO_HOOK_SOUNDS,
  DEFAULT_HOOK_SOUND_ID,
  getHookSoundPreset,
  isActiveHookSoundId,
} from '../../shared/cineStudioHookSounds.ts';

export const HOOK_SFX_SAMPLE_RATE = 48_000;
export const HOOK_SFX_CHANNELS = 2;
export const HOOK_SFX_BITS_PER_SAMPLE = 16;
export const HOOK_SFX_ASSET_VERSION = 'v1';

const TWO_PI = Math.PI * 2;
const TARGET_PEAK_LINEAR = Math.pow(10, -1.5 / 20); // -1.5 dBFS cinema headroom

export interface SynthesizedHookSound {
  id: ActiveCineStudioHookSoundId;
  sampleRate: number;
  channels: number;
  durationSec: number;
  left: Float32Array;
  right: Float32Array;
}

/**
 * Deterministic xorshift32 PRNG so every hook sound renders identically
 * across server restarts and machines with zero runtime variance.
 */
function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  if (state === 0) state = 0x9e3779b9;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) / 0xffffffff) * 2 - 1;
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Attack-decay exponential envelope with smooth attack ramp to guarantee click-free transients.
 */
function adEnvelope(t: number, startSec: number, attackSec: number, decaySec: number): number {
  const local = t - startSec;
  if (local < 0) return 0;
  const attack = attackSec <= 0 ? 1 : smoothstep(0, attackSec, local);
  const decay = Math.exp(-Math.max(0, local - attackSec * 0.4) / Math.max(0.002, decaySec));
  return attack * decay;
}

/**
 * Smooth reverse swell envelope peaking sharply at peakSec, then releasing cleanly.
 */
function reverseSwellEnvelope(
  t: number,
  startSec: number,
  peakSec: number,
  releaseSec: number,
  curve = 2.6,
): number {
  if (t < startSec) return 0;
  if (t <= peakSec) {
    const progress = clamp((t - startSec) / Math.max(0.005, peakSec - startSec), 0, 1);
    return Math.pow(progress, curve);
  }
  const tail = t - peakSec;
  return Math.exp(-tail / Math.max(0.004, releaseSec));
}

/**
 * Soft-knee harmonic warmth saturation for analog cinema cohesion.
 */
function softSaturate(sample: number, drive: number): number {
  if (drive <= 0) return sample;
  const norm = Math.tanh(drive);
  return norm > 1e-6 ? Math.tanh(sample * drive) / norm : sample;
}

/**
 * Simple one-pole state-variable bandpass/lowpass/highpass processor for sculpted air & noise.
 */
interface SvfFilter {
  low: number;
  band: number;
  process(input: number, cutoffHz: number, q: number, sampleRate: number): {
    low: number;
    band: number;
    high: number;
  };
}

function createSvfFilter(): SvfFilter {
  return {
    low: 0,
    band: 0,
    process(input: number, cutoffHz: number, q: number, sampleRate: number) {
      const safeCutoff = clamp(cutoffHz, 25, sampleRate * 0.42);
      const f = 2 * Math.sin((Math.PI * safeCutoff) / sampleRate);
      const damp = clamp(1 / Math.max(0.5, q), 0.05, 1.9);
      const high = input - this.low - damp * this.band;
      this.band += f * high;
      this.low += f * this.band;
      return { low: this.low, band: this.band, high };
    },
  };
}

/**
 * Adds a pitch-swept sine/triangle cinema sub-drop with exact phase integration (zero clicks).
 */
function addPitchDrop(
  left: Float32Array,
  right: Float32Array,
  opts: {
    startSec: number;
    startHz: number;
    endHz: number;
    pitchDecaySec: number;
    attackSec: number;
    ampDecaySec: number;
    gain: number;
    secondHarmonic?: number;
    pan?: number;
  },
): void {
  const sr = HOOK_SFX_SAMPLE_RATE;
  const startIdx = Math.max(0, Math.floor(opts.startSec * sr));
  const len = left.length;
  const pan = clamp(opts.pan ?? 0, -1, 1);
  const gainL = opts.gain * Math.cos(((pan + 1) * Math.PI) / 4);
  const gainR = opts.gain * Math.sin(((pan + 1) * Math.PI) / 4);
  const harmonic2 = opts.secondHarmonic ?? 0.08;

  let phase = 0;
  for (let i = startIdx; i < len; i++) {
    const local = (i - startIdx) / sr;
    const env = adEnvelope(local, 0, opts.attackSec, opts.ampDecaySec);
    if (env < 1e-5 && local > opts.attackSec + 0.05) break;

    const freq = opts.endHz + (opts.startHz - opts.endHz) * Math.exp(-local / Math.max(0.008, opts.pitchDecaySec));
    phase += (TWO_PI * freq) / sr;
    const raw = Math.sin(phase) + harmonic2 * Math.sin(phase * 2) * Math.exp(-local / 0.08);
    const val = raw * env;
    left[i] += val * gainL;
    right[i] += val * gainR;
  }
}

/**
 * Adds a lush stereo harmonic shimmer/bell voice with subtle FM sparkle and L/R micro-detuning.
 */
function addCrystalVoice(
  left: Float32Array,
  right: Float32Array,
  opts: {
    startSec: number;
    freqHz: number;
    attackSec: number;
    decaySec: number;
    gain: number;
    fmRatio?: number;
    fmIndex?: number;
    fmDecaySec?: number;
    detuneCents?: number;
    pan?: number;
  },
): void {
  const sr = HOOK_SFX_SAMPLE_RATE;
  const startIdx = Math.max(0, Math.floor(opts.startSec * sr));
  const len = left.length;
  const pan = clamp(opts.pan ?? 0, -1, 1);
  const gainL = opts.gain * Math.cos(((pan + 1) * Math.PI) / 4);
  const gainR = opts.gain * Math.sin(((pan + 1) * Math.PI) / 4);

  const detuneRatio = Math.pow(2, (opts.detuneCents ?? 4.5) / 1200);
  const freqL = opts.freqHz / Math.sqrt(detuneRatio);
  const freqR = opts.freqHz * Math.sqrt(detuneRatio);
  const fmRatio = opts.fmRatio ?? 2.0;
  const fmIndex = opts.fmIndex ?? 0.65;
  const fmDecay = opts.fmDecaySec ?? 0.09;

  let phaseL = 0;
  let phaseR = 0;
  let modPhaseL = 0;
  let modPhaseR = 0;

  for (let i = startIdx; i < len; i++) {
    const local = (i - startIdx) / sr;
    const env = adEnvelope(local, 0, opts.attackSec, opts.decaySec);
    if (env < 1e-5 && local > opts.attackSec + 0.05) break;

    const modAmt = fmIndex * Math.exp(-local / Math.max(0.008, fmDecay));
    phaseL += (TWO_PI * freqL) / sr;
    phaseR += (TWO_PI * freqR) / sr;
    modPhaseL += (TWO_PI * freqL * fmRatio) / sr;
    modPhaseR += (TWO_PI * freqR * fmRatio) / sr;

    const sigL = Math.sin(phaseL + modAmt * Math.sin(modPhaseL)) + 0.14 * Math.sin(phaseL * 2);
    const sigR = Math.sin(phaseR + modAmt * Math.sin(modPhaseR)) + 0.14 * Math.sin(phaseR * 2);

    left[i] += sigL * env * gainL;
    right[i] += sigR * env * gainR;
  }
}

/**
 * Adds a sculpted stereo silk/air sweep using dual independent SVF bandpass filters.
 */
function addFilteredAirSweep(
  left: Float32Array,
  right: Float32Array,
  opts: {
    seed: number;
    startSec: number;
    peakSec: number;
    releaseSec: number;
    startFreqHz: number;
    endFreqHz: number;
    q: number;
    gain: number;
    curve?: number;
    panStart?: number;
    panEnd?: number;
    mode?: 'band' | 'high' | 'low';
  },
): void {
  const sr = HOOK_SFX_SAMPLE_RATE;
  const startIdx = Math.max(0, Math.floor(opts.startSec * sr));
  const len = left.length;
  const rngL = createPrng(opts.seed);
  const rngR = createPrng(opts.seed ^ 0x5bd1e995);
  const svfL = createSvfFilter();
  const svfR = createSvfFilter();
  const span = Math.max(0.01, opts.peakSec - opts.startSec);
  const panStart = opts.panStart ?? -0.45;
  const panEnd = opts.panEnd ?? 0.45;
  const mode = opts.mode ?? 'band';

  for (let i = startIdx; i < len; i++) {
    const t = i / sr;
    const env = reverseSwellEnvelope(t, opts.startSec, opts.peakSec, opts.releaseSec, opts.curve ?? 2.3);
    if (env < 1e-5 && t > opts.peakSec + 0.05) break;

    const p = clamp((t - opts.startSec) / span, 0, 1);
    const cutoff = opts.startFreqHz * Math.pow(opts.endFreqHz / Math.max(20, opts.startFreqHz), p);
    const resL = svfL.process(rngL(), cutoff, opts.q, sr);
    const resR = svfR.process(rngR(), cutoff * 1.03, opts.q, sr);
    const sampleL = mode === 'high' ? resL.high : mode === 'low' ? resL.low : resL.band;
    const sampleR = mode === 'high' ? resR.high : mode === 'low' ? resR.low : resR.band;

    const pan = panStart + (panEnd - panStart) * p;
    const panL = Math.cos(((clamp(pan, -1, 1) + 1) * Math.PI) / 4);
    const panR = Math.sin(((clamp(pan, -1, 1) + 1) * Math.PI) / 4);

    left[i] += sampleL * env * opts.gain * panL;
    right[i] += sampleR * env * opts.gain * panR;
  }
}

/**
 * Adds a crisp, organic tactile transient (glass tap / shutter click / wooden snap).
 */
function addTactileClick(
  left: Float32Array,
  right: Float32Array,
  opts: {
    seed: number;
    atSec: number;
    centerHz: number;
    q: number;
    decaySec: number;
    gain: number;
    pan?: number;
  },
): void {
  const sr = HOOK_SFX_SAMPLE_RATE;
  const startIdx = Math.max(0, Math.floor(opts.atSec * sr));
  const len = Math.min(left.length, startIdx + Math.floor((opts.decaySec * 8 + 0.03) * sr));
  const rng = createPrng(opts.seed);
  const svf = createSvfFilter();
  const pan = clamp(opts.pan ?? 0, -1, 1);
  const gainL = opts.gain * Math.cos(((pan + 1) * Math.PI) / 4);
  const gainR = opts.gain * Math.sin(((pan + 1) * Math.PI) / 4);

  let phase = 0;
  for (let i = startIdx; i < len; i++) {
    const local = (i - startIdx) / sr;
    const env = adEnvelope(local, 0, 0.0012, opts.decaySec);
    const filteredNoise = svf.process(rng(), opts.centerHz, opts.q, sr).band;
    phase += (TWO_PI * opts.centerHz * 0.72) / sr;
    const body = Math.sin(phase) * Math.exp(-local / Math.max(0.002, opts.decaySec * 0.7));
    const sig = (filteredNoise * 0.75 + body * 0.45) * env;
    left[i] += sig * gainL;
    right[i] += sig * gainR;
  }
}

/**
 * Short, studio-grade stereo plate/hall ambience tail with HF damping so sounds sit
 * like real cinema sound design instead of dry synths.
 */
function applyStudioReverbTail(
  left: Float32Array,
  right: Float32Array,
  wetMix: number,
  decayScale: number,
): void {
  if (wetMix <= 0.001) return;
  const sr = HOOK_SFX_SAMPLE_RATE;
  const len = left.length;
  const wetL = new Float32Array(len);
  const wetR = new Float32Array(len);

  const taps: ReadonlyArray<{ delayMs: number; gainL: number; gainR: number; lp: number }> = [
    { delayMs: 19.3, gainL: 0.42, gainR: 0.24, lp: 0.55 },
    { delayMs: 31.7, gainL: 0.22, gainR: 0.39, lp: 0.48 },
    { delayMs: 47.9, gainL: 0.31, gainR: 0.26, lp: 0.42 },
    { delayMs: 67.3, gainL: 0.21, gainR: 0.29, lp: 0.36 },
    { delayMs: 93.1, gainL: 0.19, gainR: 0.16, lp: 0.30 },
    { delayMs: 127.7, gainL: 0.13, gainR: 0.15, lp: 0.24 },
    { delayMs: 169.9, gainL: 0.09, gainR: 0.11, lp: 0.18 },
  ];

  for (const tap of taps) {
    const delaySamples = Math.round((tap.delayMs / 1000) * sr);
    const scale = Math.pow(decayScale, tap.delayMs / 80);
    let lpL = 0;
    let lpR = 0;
    for (let i = delaySamples; i < len; i++) {
      const srcIdx = i - delaySamples;
      // Cross-coupled stereo diffusion
      const inL = left[srcIdx] * 0.72 + right[srcIdx] * 0.28;
      const inR = right[srcIdx] * 0.72 + left[srcIdx] * 0.28;
      lpL += tap.lp * (inL - lpL);
      lpR += tap.lp * (inR - lpR);
      wetL[i] += lpL * tap.gainL * scale;
      wetR[i] += lpR * tap.gainR * scale;
    }
  }

  for (let i = 0; i < len; i++) {
    left[i] = left[i] * (1 - wetMix * 0.28) + wetL[i] * wetMix;
    right[i] = right[i] * (1 - wetMix * 0.28) + wetR[i] * wetMix;
  }
}

/**
 * Removes DC offset, applies subtle analog glue saturation, smooth start/end micro-fades,
 * and normalizes exact peak to -1.5 dBFS.
 */
function masterStereoHook(left: Float32Array, right: Float32Array, warmthDrive = 1.15): void {
  const sr = HOOK_SFX_SAMPLE_RATE;
  const len = left.length;
  if (len === 0) return;

  // 1. Remove DC offset via gentle 22 Hz high-pass / mean subtraction
  let meanL = 0;
  let meanR = 0;
  for (let i = 0; i < len; i++) {
    meanL += left[i];
    meanR += right[i];
  }
  meanL /= len;
  meanR /= len;

  for (let i = 0; i < len; i++) {
    left[i] = softSaturate(left[i] - meanL, warmthDrive);
    right[i] = softSaturate(right[i] - meanR, warmthDrive);
  }

  // 2. Micro fade-in (2.5ms) and smooth tail fade-out (38ms) to guarantee zero clicks
  const fadeInSamples = Math.min(len, Math.round(0.0025 * sr));
  for (let i = 0; i < fadeInSamples; i++) {
    const g = smoothstep(0, fadeInSamples, i);
    left[i] *= g;
    right[i] *= g;
  }

  const fadeOutSamples = Math.min(len, Math.round(0.038 * sr));
  const fadeOutStart = len - fadeOutSamples;
  for (let i = fadeOutStart; i < len; i++) {
    const progress = (len - 1 - i) / Math.max(1, fadeOutSamples);
    const g = progress * progress;
    left[i] *= g;
    right[i] *= g;
  }

  // 3. Peak normalize to -1.5 dBFS
  let peak = 0;
  for (let i = 0; i < len; i++) {
    const aL = Math.abs(left[i]);
    const aR = Math.abs(right[i]);
    if (aL > peak) peak = aL;
    if (aR > peak) peak = aR;
  }

  if (peak > 1e-6) {
    const scale = TARGET_PEAK_LINEAR / peak;
    for (let i = 0; i < len; i++) {
      left[i] = clamp(left[i] * scale, -0.98, 0.98);
      right[i] = clamp(right[i] * scale, -0.98, 0.98);
    }
  }
}

/**
 * Pure deterministic synthesizer for all 8 CineStudio Pro curated intro hook sounds.
 */
export function synthesizeHookSoundPcm(id: ActiveCineStudioHookSoundId): SynthesizedHookSound {
  const preset = getHookSoundPreset(id) ?? getHookSoundPreset(DEFAULT_HOOK_SOUND_ID);
  const durationSec = preset ? preset.durationSec : 0.95;
  const totalSamples = Math.max(1, Math.round(durationSec * HOOK_SFX_SAMPLE_RATE));
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  switch (id) {
    case 'velvet_sub_shimmer': {
      // 1. Satin reverse-air breath pulling attention into the hit at 0.095s
      addFilteredAirSweep(left, right, {
        seed: 1011,
        startSec: 0.0,
        peakSec: 0.095,
        releaseSec: 0.14,
        startFreqHz: 520,
        endFreqHz: 4600,
        q: 1.8,
        gain: 0.34,
        curve: 2.2,
        panStart: -0.35,
        panEnd: 0.35,
      });
      // 2. Immediate velvet cinema sub impact at 0.088s (D1/E1 warmth)
      addPitchDrop(left, right, {
        startSec: 0.088,
        startHz: 104,
        endHz: 42,
        pitchDecaySec: 0.075,
        attackSec: 0.006,
        ampDecaySec: 0.34,
        gain: 0.88,
        secondHarmonic: 0.14,
      });
      // 3. Soft tactile transient anchor right on the hit
      addTactileClick(left, right, {
        seed: 1019,
        atSec: 0.088,
        centerHz: 2450,
        q: 2.6,
        decaySec: 0.016,
        gain: 0.32,
      });
      // 4. Wide stereo Dm9 glass harmonic bloom (D5, A5, E6)
      addCrystalVoice(left, right, {
        startSec: 0.09,
        freqHz: 587.33,
        attackSec: 0.007,
        decaySec: 0.38,
        gain: 0.28,
        fmRatio: 2.0,
        fmIndex: 0.7,
        fmDecaySec: 0.07,
        detuneCents: 6,
        pan: -0.22,
      });
      addCrystalVoice(left, right, {
        startSec: 0.094,
        freqHz: 880.0,
        attackSec: 0.008,
        decaySec: 0.34,
        gain: 0.22,
        fmRatio: 3.0,
        fmIndex: 0.5,
        fmDecaySec: 0.06,
        detuneCents: 7,
        pan: 0.26,
      });
      addCrystalVoice(left, right, {
        startSec: 0.105,
        freqHz: 1318.51,
        attackSec: 0.012,
        decaySec: 0.30,
        gain: 0.15,
        fmRatio: 2.0,
        fmIndex: 0.35,
        fmDecaySec: 0.05,
        detuneCents: 8,
        pan: 0.0,
      });
      applyStudioReverbTail(left, right, 0.34, 0.78);
      masterStereoHook(left, right, 1.25);
      break;
    }

    case 'cinema_glass_ping': {
      // Frosted-glass micro transient + crisp F#m9 crystalline bell triad
      addTactileClick(left, right, {
        seed: 2021,
        atSec: 0.008,
        centerHz: 3900,
        q: 3.4,
        decaySec: 0.014,
        gain: 0.42,
      });
      addPitchDrop(left, right, {
        startSec: 0.01,
        startHz: 195,
        endHz: 92.5,
        pitchDecaySec: 0.055,
        attackSec: 0.004,
        ampDecaySec: 0.24,
        gain: 0.46,
        secondHarmonic: 0.08,
      });
      // F#5, C#6, G#6 luxury glass chime
      addCrystalVoice(left, right, {
        startSec: 0.01,
        freqHz: 739.99,
        attackSec: 0.003,
        decaySec: 0.36,
        gain: 0.38,
        fmRatio: 2.0,
        fmIndex: 1.05,
        fmDecaySec: 0.055,
        detuneCents: 5,
        pan: -0.18,
      });
      addCrystalVoice(left, right, {
        startSec: 0.016,
        freqHz: 1108.73,
        attackSec: 0.004,
        decaySec: 0.32,
        gain: 0.27,
        fmRatio: 2.0,
        fmIndex: 0.8,
        fmDecaySec: 0.045,
        detuneCents: 6,
        pan: 0.24,
      });
      addCrystalVoice(left, right, {
        startSec: 0.025,
        freqHz: 1661.22,
        attackSec: 0.008,
        decaySec: 0.28,
        gain: 0.16,
        fmRatio: 3.0,
        fmIndex: 0.45,
        fmDecaySec: 0.04,
        detuneCents: 9,
        pan: -0.3,
      });
      addFilteredAirSweep(left, right, {
        seed: 2029,
        startSec: 0.005,
        peakSec: 0.045,
        releaseSec: 0.22,
        startFreqHz: 2400,
        endFreqHz: 6800,
        q: 1.5,
        gain: 0.22,
        curve: 1.6,
        panStart: 0.2,
        panEnd: -0.2,
      });
      applyStudioReverbTail(left, right, 0.38, 0.76);
      masterStereoHook(left, right, 1.05);
      break;
    }

    case 'noir_riser_hit': {
      // 300ms tight dark tension riser slamming into a controlled noir thud
      addFilteredAirSweep(left, right, {
        seed: 3031,
        startSec: 0.0,
        peakSec: 0.30,
        releaseSec: 0.09,
        startFreqHz: 260,
        endFreqHz: 3400,
        q: 2.4,
        gain: 0.48,
        curve: 2.9,
        panStart: -0.5,
        panEnd: 0.0,
      });
      // Rising tension string/metal undertone
      const sr = HOOK_SFX_SAMPLE_RATE;
      const riserEnd = Math.floor(0.31 * sr);
      let phaseL = 0;
      let phaseR = 0;
      for (let i = 0; i < riserEnd && i < totalSamples; i++) {
        const t = i / sr;
        const p = t / 0.31;
        const env = Math.pow(p, 2.4) * smoothstep(0, 0.03, t);
        const fL = 146.83 * Math.pow(1.5, p);
        const fR = 155.56 * Math.pow(1.48, p); // dark minor-second rub
        phaseL += (TWO_PI * fL) / sr;
        phaseR += (TWO_PI * fR) / sr;
        left[i] += (Math.sin(phaseL) + 0.3 * Math.sin(phaseL * 2)) * env * 0.24;
        right[i] += (Math.sin(phaseR) + 0.3 * Math.sin(phaseR * 2)) * env * 0.24;
      }
      // Controlled noir low-end slam at 0.305s
      addPitchDrop(left, right, {
        startSec: 0.305,
        startHz: 94,
        endHz: 36,
        pitchDecaySec: 0.09,
        attackSec: 0.004,
        ampDecaySec: 0.36,
        gain: 0.96,
        secondHarmonic: 0.18,
      });
      addTactileClick(left, right, {
        seed: 3039,
        atSec: 0.305,
        centerHz: 1480,
        q: 2.2,
        decaySec: 0.022,
        gain: 0.44,
      });
      // Subtle dark metallic sheen (D5 + Eb5 whisper)
      addCrystalVoice(left, right, {
        startSec: 0.308,
        freqHz: 587.33,
        attackSec: 0.006,
        decaySec: 0.32,
        gain: 0.18,
        fmRatio: 2.41,
        fmIndex: 0.95,
        fmDecaySec: 0.08,
        detuneCents: 10,
        pan: -0.35,
      });
      addCrystalVoice(left, right, {
        startSec: 0.312,
        freqHz: 622.25,
        attackSec: 0.01,
        decaySec: 0.26,
        gain: 0.12,
        fmRatio: 2.41,
        fmIndex: 0.75,
        fmDecaySec: 0.07,
        detuneCents: 11,
        pan: 0.35,
      });
      applyStudioReverbTail(left, right, 0.32, 0.80);
      masterStereoHook(left, right, 1.38);
      break;
    }

    case 'silk_whoosh_drop': {
      // Sculpted L->R silk whoosh landing into a mahogany sub pulse + Rhodes fifth
      addFilteredAirSweep(left, right, {
        seed: 4041,
        startSec: 0.0,
        peakSec: 0.165,
        releaseSec: 0.16,
        startFreqHz: 380,
        endFreqHz: 5200,
        q: 1.65,
        gain: 0.56,
        curve: 2.1,
        panStart: -0.72,
        panEnd: 0.65,
      });
      addPitchDrop(left, right, {
        startSec: 0.158,
        startHz: 86,
        endHz: 44,
        pitchDecaySec: 0.07,
        attackSec: 0.006,
        ampDecaySec: 0.28,
        gain: 0.82,
        secondHarmonic: 0.12,
      });
      // Warm Rhodes-like fifth (A4 + E5)
      addCrystalVoice(left, right, {
        startSec: 0.162,
        freqHz: 440.0,
        attackSec: 0.008,
        decaySec: 0.30,
        gain: 0.28,
        fmRatio: 1.0,
        fmIndex: 0.45,
        fmDecaySec: 0.09,
        detuneCents: 5,
        pan: -0.25,
      });
      addCrystalVoice(left, right, {
        startSec: 0.168,
        freqHz: 659.25,
        attackSec: 0.009,
        decaySec: 0.28,
        gain: 0.22,
        fmRatio: 2.0,
        fmIndex: 0.40,
        fmDecaySec: 0.07,
        detuneCents: 6,
        pan: 0.28,
      });
      applyStudioReverbTail(left, right, 0.30, 0.72);
      masterStereoHook(left, right, 1.18);
      break;
    }

    case 'golden_chord_swell': {
      // Tactile muted tap + lush warm C#m9 cinema swell that clears quickly for speech
      addTactileClick(left, right, {
        seed: 5051,
        atSec: 0.012,
        centerHz: 1950,
        q: 2.4,
        decaySec: 0.018,
        gain: 0.28,
      });
      addPitchDrop(left, right, {
        startSec: 0.015,
        startHz: 138.59,
        endHz: 69.3, // C#2 warm anchor
        pitchDecaySec: 0.06,
        attackSec: 0.018,
        ampDecaySec: 0.44,
        gain: 0.64,
        secondHarmonic: 0.10,
      });
      // Warm C#m9 voicings: C#4, G#4, B4, D#5, E5
      const chord: ReadonlyArray<{ f: number; delay: number; gain: number; pan: number }> = [
        { f: 277.18, delay: 0.018, gain: 0.26, pan: -0.35 },
        { f: 415.3, delay: 0.028, gain: 0.24, pan: 0.32 },
        { f: 493.88, delay: 0.04, gain: 0.20, pan: -0.18 },
        { f: 622.25, delay: 0.052, gain: 0.18, pan: 0.22 },
        { f: 659.25, delay: 0.062, gain: 0.14, pan: 0.0 },
      ];
      for (const note of chord) {
        addCrystalVoice(left, right, {
          startSec: note.delay,
          freqHz: note.f,
          attackSec: 0.055,
          decaySec: 0.42,
          gain: note.gain,
          fmRatio: 2.0,
          fmIndex: 0.32,
          fmDecaySec: 0.12,
          detuneCents: 8.5,
          pan: note.pan,
        });
      }
      addFilteredAirSweep(left, right, {
        seed: 5059,
        startSec: 0.0,
        peakSec: 0.14,
        releaseSec: 0.26,
        startFreqHz: 900,
        endFreqHz: 4200,
        q: 1.4,
        gain: 0.18,
        curve: 1.9,
        panStart: -0.3,
        panEnd: 0.3,
      });
      applyStudioReverbTail(left, right, 0.42, 0.82);
      masterStereoHook(left, right, 1.12);
      break;
    }

    case 'tactile_reel_snap': {
      // Editorial double-transient: film-gate micro-click at 0.012s + percussive snap at 0.112s
      addTactileClick(left, right, {
        seed: 6061,
        atSec: 0.012,
        centerHz: 3200,
        q: 3.1,
        decaySec: 0.011,
        gain: 0.45,
        pan: -0.22,
      });
      addFilteredAirSweep(left, right, {
        seed: 6063,
        startSec: 0.02,
        peakSec: 0.112,
        releaseSec: 0.075,
        startFreqHz: 1100,
        endFreqHz: 5400,
        q: 2.0,
        gain: 0.32,
        curve: 2.4,
        panStart: -0.25,
        panEnd: 0.25,
      });
      // Main snap + tight sub punch
      addTactileClick(left, right, {
        seed: 6067,
        atSec: 0.112,
        centerHz: 2150,
        q: 2.2,
        decaySec: 0.019,
        gain: 0.68,
        pan: 0.12,
      });
      addPitchDrop(left, right, {
        startSec: 0.112,
        startHz: 122,
        endHz: 58,
        pitchDecaySec: 0.042,
        attackSec: 0.0025,
        ampDecaySec: 0.18,
        gain: 0.84,
        secondHarmonic: 0.16,
      });
      addCrystalVoice(left, right, {
        startSec: 0.114,
        freqHz: 1046.5,
        attackSec: 0.002,
        decaySec: 0.16,
        gain: 0.18,
        fmRatio: 2.5,
        fmIndex: 0.6,
        fmDecaySec: 0.035,
        detuneCents: 4,
        pan: 0.0,
      });
      applyStudioReverbTail(left, right, 0.22, 0.65);
      masterStereoHook(left, right, 1.32);
      break;
    }

    case 'obsidian_pulse': {
      // Reverse metallic air inhale -> saturated obsidian sub hit -> E4+E5+B5 ring
      addFilteredAirSweep(left, right, {
        seed: 7071,
        startSec: 0.0,
        peakSec: 0.125,
        releaseSec: 0.11,
        startFreqHz: 620,
        endFreqHz: 6200,
        q: 2.5,
        gain: 0.42,
        curve: 2.7,
        panStart: 0.45,
        panEnd: -0.45,
      });
      addPitchDrop(left, right, {
        startSec: 0.12,
        startHz: 112,
        endHz: 41.2, // E1
        pitchDecaySec: 0.08,
        attackSec: 0.004,
        ampDecaySec: 0.36,
        gain: 0.94,
        secondHarmonic: 0.22,
      });
      addTactileClick(left, right, {
        seed: 7079,
        atSec: 0.12,
        centerHz: 2850,
        q: 2.8,
        decaySec: 0.017,
        gain: 0.40,
      });
      // Bold octave + fifth obsidian resonance (E4, E5, B5)
      addCrystalVoice(left, right, {
        startSec: 0.122,
        freqHz: 329.63,
        attackSec: 0.005,
        decaySec: 0.34,
        gain: 0.28,
        fmRatio: 2.0,
        fmIndex: 0.85,
        fmDecaySec: 0.075,
        detuneCents: 7,
        pan: -0.26,
      });
      addCrystalVoice(left, right, {
        startSec: 0.124,
        freqHz: 659.25,
        attackSec: 0.006,
        decaySec: 0.31,
        gain: 0.22,
        fmRatio: 3.0,
        fmIndex: 0.65,
        fmDecaySec: 0.06,
        detuneCents: 8,
        pan: 0.26,
      });
      addCrystalVoice(left, right, {
        startSec: 0.129,
        freqHz: 987.77,
        attackSec: 0.009,
        decaySec: 0.28,
        gain: 0.15,
        fmRatio: 2.0,
        fmIndex: 0.45,
        fmDecaySec: 0.05,
        detuneCents: 9,
        pan: 0.0,
      });
      applyStudioReverbTail(left, right, 0.33, 0.78);
      masterStereoHook(left, right, 1.42);
      break;
    }

    case 'prism_chime_reveal': {
      // 3-note ascending warm celesta/prism cascade (A5 -> E6 -> B6) over soft sub breath
      addPitchDrop(left, right, {
        startSec: 0.012,
        startHz: 110,
        endHz: 55,
        pitchDecaySec: 0.075,
        attackSec: 0.014,
        ampDecaySec: 0.34,
        gain: 0.56,
        secondHarmonic: 0.08,
      });
      const cascade: ReadonlyArray<{ at: number; freq: number; gain: number; pan: number }> = [
        { at: 0.012, freq: 880.0, gain: 0.34, pan: -0.34 },
        { at: 0.068, freq: 1318.51, gain: 0.30, pan: 0.04 },
        { at: 0.124, freq: 1975.53, gain: 0.25, pan: 0.36 },
      ];
      for (let idx = 0; idx < cascade.length; idx++) {
        const note = cascade[idx];
        addTactileClick(left, right, {
          seed: 8081 + idx * 17,
          atSec: note.at,
          centerHz: 3600 + idx * 550,
          q: 3.5,
          decaySec: 0.01,
          gain: 0.22,
          pan: note.pan,
        });
        addCrystalVoice(left, right, {
          startSec: note.at,
          freqHz: note.freq,
          attackSec: 0.003,
          decaySec: 0.32,
          gain: note.gain,
          fmRatio: 2.0,
          fmIndex: 0.85,
          fmDecaySec: 0.045,
          detuneCents: 5.5,
          pan: note.pan,
        });
      }
      addFilteredAirSweep(left, right, {
        seed: 8099,
        startSec: 0.0,
        peakSec: 0.13,
        releaseSec: 0.22,
        startFreqHz: 1800,
        endFreqHz: 7200,
        q: 1.5,
        gain: 0.19,
        curve: 1.8,
        panStart: -0.4,
        panEnd: 0.4,
      });
      applyStudioReverbTail(left, right, 0.40, 0.78);
      masterStereoHook(left, right, 1.08);
      break;
    }
  }

  return {
    id,
    sampleRate: HOOK_SFX_SAMPLE_RATE,
    channels: HOOK_SFX_CHANNELS,
    durationSec,
    left,
    right,
  };
}

/**
 * Encodes stereo Float32 PCM buffers into a standard RIFF/WAVE 16-bit PCM Buffer.
 */
export function encodeStereoPcmToWavBuffer(
  left: Float32Array,
  right: Float32Array,
  sampleRate = HOOK_SFX_SAMPLE_RATE,
): Buffer {
  const frameCount = Math.min(left.length, right.length);
  const bytesPerSample = HOOK_SFX_BITS_PER_SAMPLE / 8;
  const blockAlign = HOOK_SFX_CHANNELS * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = frameCount * blockAlign;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8, 'ascii');

  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16); // PCM fmt chunk size
  buffer.writeUInt16LE(1, 20); // PCM format = 1
  buffer.writeUInt16LE(HOOK_SFX_CHANNELS, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(HOOK_SFX_BITS_PER_SAMPLE, 34);

  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < frameCount; i++) {
    const sL = clamp(left[i], -1, 1);
    const sR = clamp(right[i], -1, 1);
    buffer.writeInt16LE(Math.round(sL * 32767), offset);
    offset += 2;
    buffer.writeInt16LE(Math.round(sR * 32767), offset);
    offset += 2;
  }

  return buffer;
}

export function getHookSfxDir(): string {
  return path.join(process.cwd(), 'assets', 'sfx', 'hooks');
}

export function getHookSoundWavPath(id: ActiveCineStudioHookSoundId): string {
  return path.join(getHookSfxDir(), `${id}_${HOOK_SFX_ASSET_VERSION}.wav`);
}

const inFlightHookWrites = new Map<ActiveCineStudioHookSoundId, Promise<string>>();

/**
 * Ensures the requested hook sound WAV exists on disk (idempotent & concurrency-safe)
 * and returns its absolute file path.
 */
export async function ensureHookSoundWavFile(
  rawId: string | ActiveCineStudioHookSoundId,
): Promise<string> {
  const id: ActiveCineStudioHookSoundId = isActiveHookSoundId(rawId)
    ? rawId
    : DEFAULT_HOOK_SOUND_ID;
  const targetPath = getHookSoundWavPath(id);

  try {
    const stat = await fs.stat(targetPath);
    if (stat.isFile() && stat.size > 4096) {
      return targetPath;
    }
  } catch {
    // Generate below
  }

  const pending = inFlightHookWrites.get(id);
  if (pending) return pending;

  const task = (async () => {
    await fs.mkdir(getHookSfxDir(), { recursive: true });
    const synth = synthesizeHookSoundPcm(id);
    const wavBuffer = encodeStereoPcmToWavBuffer(synth.left, synth.right, synth.sampleRate);
    const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, wavBuffer);
    await fs.rename(tmpPath, targetPath);
    return targetPath;
  })();

  inFlightHookWrites.set(id, task);
  try {
    return await task;
  } finally {
    inFlightHookWrites.delete(id);
  }
}

/**
 * Pre-generates all 8 hook sound WAV assets on disk.
 */
export async function ensureAllHookSoundAssets(): Promise<
  Record<ActiveCineStudioHookSoundId, string>
> {
  const entries = await Promise.all(
    CINE_STUDIO_HOOK_SOUNDS.map(async (preset) => {
      const filePath = await ensureHookSoundWavFile(preset.id);
      return [preset.id, filePath] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<ActiveCineStudioHookSoundId, string>;
}
