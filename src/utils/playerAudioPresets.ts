/**
 * @module src/utils/playerAudioPresets
 * @description Native Web Audio API EQ and spatial audio preset engine for the OTT Pro Player.
 * Safely attaches once per HTMLMediaElement via WeakMap and cleans up resources on dispose.
 */

import type { AppLanguage } from '../types';
import { pickLang } from './i18n';

export type PlayerAudioPresetId = 'flat' | 'cinema' | 'stadium' | 'vocal' | 'spatial3d';

export interface AudioPresetDefinition {
  id: PlayerAudioPresetId;
  label: string;
  lowGainDb: number;
  midGainDb: number;
  highGainDb: number;
  compressorThresholdDb: number;
  spatialDelayMs: number;
}

export const PLAYER_AUDIO_PRESETS: ReadonlyArray<AudioPresetDefinition> = [
  {
    id: 'flat',
    label: 'Estándar',
    lowGainDb: 0,
    midGainDb: 0,
    highGainDb: 0,
    compressorThresholdDb: -12,
    spatialDelayMs: 0,
  },
  {
    id: 'cinema',
    label: 'Cine OLED',
    lowGainDb: 4.5,
    midGainDb: 1.0,
    highGainDb: 2.5,
    compressorThresholdDb: -18,
    spatialDelayMs: 6,
  },
  {
    id: 'stadium',
    label: 'Estadio Fútbol',
    lowGainDb: 3.0,
    midGainDb: 3.5,
    highGainDb: 2.0,
    compressorThresholdDb: -20,
    spatialDelayMs: 11,
  },
  {
    id: 'vocal',
    label: 'Voz Clara',
    lowGainDb: -3.0,
    midGainDb: 5.5,
    highGainDb: 1.5,
    compressorThresholdDb: -22,
    spatialDelayMs: 0,
  },
  {
    id: 'spatial3d',
    label: 'Espacial 3D',
    lowGainDb: 3.5,
    midGainDb: 1.5,
    highGainDb: 3.5,
    compressorThresholdDb: -16,
    spatialDelayMs: 14,
  },
];

interface AttachedAudioGraph {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  lowFilter: BiquadFilterNode;
  midFilter: BiquadFilterNode;
  highFilter: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
  delayNode: DelayNode;
  wetGain: GainNode;
  dryGain: GainNode;
  currentPreset: PlayerAudioPresetId;
}

const attachedGraphs = new WeakMap<HTMLMediaElement, AttachedAudioGraph>();

export function getAudioPresetDefinition(presetId: PlayerAudioPresetId): AudioPresetDefinition {
  return PLAYER_AUDIO_PRESETS.find((p) => p.id === presetId) ?? PLAYER_AUDIO_PRESETS[0];
}

export function getAudioPresetLabel(presetId: PlayerAudioPresetId, lang: AppLanguage): string {
  switch (presetId) {
    case 'flat':
      return pickLang(lang, { es: 'Estándar', ca: 'Estàndard', en: 'Standard' });
    case 'cinema':
      return pickLang(lang, { es: 'Cine OLED', ca: 'Cinema OLED', en: 'OLED Cinema' });
    case 'stadium':
      return pickLang(lang, { es: 'Estadio Fútbol', ca: 'Estadi Futbol', en: 'Stadium Sports' });
    case 'vocal':
      return pickLang(lang, { es: 'Voz Clara', ca: 'Veu Clara', en: 'Clear Voice' });
    case 'spatial3d':
      return pickLang(lang, { es: 'Espacial 3D', ca: 'Espacial 3D', en: '3D Spatial' });
  }
}

function createAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

/**
 * Applies a Web Audio API EQ/spatial preset to an `<video>` or `<audio>` element.
 * Returns true if the audio graph is active and updated cleanly.
 */
export function applyPlayerAudioPreset(
  mediaEl: HTMLMediaElement | null | undefined,
  presetId: PlayerAudioPresetId
): boolean {
  if (!mediaEl || typeof window === 'undefined') return false;
  const def = getAudioPresetDefinition(presetId);

  let graph = attachedGraphs.get(mediaEl);
  if (!graph) {
    // Only spin up AudioContext when user activates a non-flat preset so autoplay policies are respected
    if (presetId === 'flat') return true;
    const ctx = createAudioContext();
    if (!ctx) return false;

    try {
      const source = ctx.createMediaElementSource(mediaEl);
      const lowFilter = ctx.createBiquadFilter();
      lowFilter.type = 'lowshelf';
      lowFilter.frequency.value = 110;

      const midFilter = ctx.createBiquadFilter();
      midFilter.type = 'peaking';
      midFilter.frequency.value = 1600;
      midFilter.Q.value = 1.1;

      const highFilter = ctx.createBiquadFilter();
      highFilter.type = 'highshelf';
      highFilter.frequency.value = 6500;

      const compressor = ctx.createDynamicsCompressor();
      compressor.knee.value = 18;
      compressor.ratio.value = 3.5;

      const delayNode = ctx.createDelay(0.05);
      const wetGain = ctx.createGain();
      const dryGain = ctx.createGain();

      source.connect(lowFilter);
      lowFilter.connect(midFilter);
      midFilter.connect(highFilter);
      highFilter.connect(compressor);

      compressor.connect(dryGain);
      dryGain.connect(ctx.destination);

      compressor.connect(delayNode);
      delayNode.connect(wetGain);
      wetGain.connect(ctx.destination);

      graph = {
        ctx,
        source,
        lowFilter,
        midFilter,
        highFilter,
        compressor,
        delayNode,
        wetGain,
        dryGain,
        currentPreset: 'flat',
      };
      attachedGraphs.set(mediaEl, graph);
    } catch {
      void ctx.close().catch(() => {});
      return false;
    }
  }

  try {
    if (graph.ctx.state === 'suspended') {
      void graph.ctx.resume().catch(() => {});
    }
    const now = graph.ctx.currentTime;
    graph.lowFilter.gain.setTargetAtTime(def.lowGainDb, now, 0.04);
    graph.midFilter.gain.setTargetAtTime(def.midGainDb, now, 0.04);
    graph.highFilter.gain.setTargetAtTime(def.highGainDb, now, 0.04);
    graph.compressor.threshold.setTargetAtTime(def.compressorThresholdDb, now, 0.04);
    graph.delayNode.delayTime.setTargetAtTime(def.spatialDelayMs / 1000, now, 0.04);
    const wetLevel = def.spatialDelayMs > 0 ? 0.22 : 0;
    graph.wetGain.gain.setTargetAtTime(wetLevel, now, 0.04);
    graph.dryGain.gain.setTargetAtTime(1 - wetLevel * 0.2, now, 0.04);
    graph.currentPreset = def.id;
    return true;
  } catch {
    return false;
  }
}

export function disposePlayerAudioPreset(mediaEl: HTMLMediaElement | null | undefined): void {
  if (!mediaEl) return;
  const graph = attachedGraphs.get(mediaEl);
  if (!graph) return;
  attachedGraphs.delete(mediaEl);
  try {
    graph.source.disconnect();
    graph.lowFilter.disconnect();
    graph.midFilter.disconnect();
    graph.highFilter.disconnect();
    graph.compressor.disconnect();
    graph.delayNode.disconnect();
    graph.wetGain.disconnect();
    graph.dryGain.disconnect();
  } catch {
    // ignore disconnect errors
  }
  void graph.ctx.close().catch(() => {});
}
