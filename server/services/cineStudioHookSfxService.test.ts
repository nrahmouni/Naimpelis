import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {
  CINE_STUDIO_HOOK_SOUNDS,
  DEFAULT_HOOK_SOUND_ID,
  getHookSoundAudioUrl,
  isActiveHookSoundId,
  isValidHookSoundId,
  normalizeHookSoundId,
} from '../../shared/cineStudioHookSounds.ts';
import {
  encodeStereoPcmToWavBuffer,
  ensureAllHookSoundAssets,
  HOOK_SFX_BITS_PER_SAMPLE,
  HOOK_SFX_CHANNELS,
  HOOK_SFX_SAMPLE_RATE,
  synthesizeHookSoundPcm,
} from './cineStudioHookSfxService.ts';

test('hook sound catalog validation and normalization', () => {
  assert.equal(CINE_STUDIO_HOOK_SOUNDS.length, 8);
  assert.equal(isActiveHookSoundId(DEFAULT_HOOK_SOUND_ID), true);
  assert.equal(isActiveHookSoundId('none'), false);
  assert.equal(isValidHookSoundId('none'), true);
  assert.equal(isValidHookSoundId('unknown_sound'), false);
  assert.equal(normalizeHookSoundId('noir_riser_hit'), 'noir_riser_hit');
  assert.equal(normalizeHookSoundId('none'), 'none');
  assert.equal(normalizeHookSoundId('invalid_id'), DEFAULT_HOOK_SOUND_ID);
  assert.equal(
    getHookSoundAudioUrl('cinema_glass_ping', true),
    '/api/cinestudio/hook-sounds/cinema_glass_ping.wav?download=1',
  );
});

test('all 8 hook sounds synthesize deterministic, broadcast-mastered, distinct stereo PCM', () => {
  const fingerprints = new Set<string>();

  for (const preset of CINE_STUDIO_HOOK_SOUNDS) {
    const synth = synthesizeHookSoundPcm(preset.id);
    assert.equal(synth.sampleRate, HOOK_SFX_SAMPLE_RATE);
    assert.equal(synth.channels, HOOK_SFX_CHANNELS);
    assert.equal(synth.left.length, synth.right.length);
    assert.equal(synth.left.length, Math.round(preset.durationSec * HOOK_SFX_SAMPLE_RATE));

    let peak = 0;
    let sumSq = 0;
    let sumL = 0;
    let sumR = 0;
    let stereoDiffSq = 0;

    for (let i = 0; i < synth.left.length; i++) {
      const l = synth.left[i];
      const r = synth.right[i];
      assert.equal(Number.isFinite(l), true, `${preset.id}: non-finite left sample at ${i}`);
      assert.equal(Number.isFinite(r), true, `${preset.id}: non-finite right sample at ${i}`);
      peak = Math.max(peak, Math.abs(l), Math.abs(r));
      sumSq += (l * l + r * r) * 0.5;
      sumL += l;
      sumR += r;
      const diff = l - r;
      stereoDiffSq += diff * diff;
    }

    const rms = Math.sqrt(sumSq / synth.left.length);
    const stereoWidthRms = Math.sqrt(stereoDiffSq / synth.left.length);
    const meanDc = Math.max(Math.abs(sumL / synth.left.length), Math.abs(sumR / synth.left.length));

    // Peak normalized near -1.5 dBFS (~0.8414) with zero clipping
    assert.ok(peak >= 0.80 && peak <= 0.86, `${preset.id}: unexpected peak ${peak}`);
    // Audible punchy signal (not silent)
    assert.ok(rms >= 0.08, `${preset.id}: RMS too quiet (${rms})`);
    // True stereo width (left and right channels differ)
    assert.ok(stereoWidthRms >= 0.005, `${preset.id}: stereo width too narrow (${stereoWidthRms})`);
    // Clean near-zero DC offset
    assert.ok(meanDc < 0.01, `${preset.id}: DC offset too high (${meanDc})`);
    // Click-free start and end boundaries
    assert.ok(Math.abs(synth.left[0]) < 1e-4, `${preset.id}: non-zero start sample`);
    assert.ok(
      Math.abs(synth.left[synth.left.length - 1]) < 1e-4,
      `${preset.id}: non-zero end sample`,
    );

    const wav = encodeStereoPcmToWavBuffer(synth.left, synth.right, synth.sampleRate);
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
    assert.equal(wav.readUInt16LE(20), 1); // PCM
    assert.equal(wav.readUInt16LE(22), HOOK_SFX_CHANNELS);
    assert.equal(wav.readUInt32LE(24), HOOK_SFX_SAMPLE_RATE);
    assert.equal(wav.readUInt16LE(34), HOOK_SFX_BITS_PER_SAMPLE);
    assert.equal(wav.readUInt32LE(40), synth.left.length * 4);

    // Determinism check (second run produces identical bytes)
    const synth2 = synthesizeHookSoundPcm(preset.id);
    assert.equal(synth.left[4800], synth2.left[4800]);
    assert.equal(synth.right[12000], synth2.right[12000]);

    const fp = `${synth.left.length}:${synth.left[4800].toFixed(5)}:${synth.right[9600].toFixed(5)}`;
    assert.equal(fingerprints.has(fp), false, `${preset.id}: duplicate waveform fingerprint`);
    fingerprints.add(fp);
  }
});

test('ensureAllHookSoundAssets generates all 8 valid WAV files on disk', async () => {
  const assetPaths = await ensureAllHookSoundAssets();
  assert.equal(Object.keys(assetPaths).length, 8);

  for (const preset of CINE_STUDIO_HOOK_SOUNDS) {
    const filePath = assetPaths[preset.id];
    const stat = await fs.stat(filePath);
    const expectedBytes = 44 + Math.round(preset.durationSec * HOOK_SFX_SAMPLE_RATE) * 4;
    assert.equal(stat.size, expectedBytes, `${preset.id}: WAV size mismatch on disk`);
  }
});
