import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  inspectCineStudioV4Script,
  validateCineStudioV4Script,
  type CineStudioV4Script,
} from './cineStudioV4Schema.ts';

function sample(): CineStudioV4Script {
  const beats = (part: number) =>
    Array.from({ length: 5 }, (_, i) => ({
      ids: ['s' + part + i],
      narration: `En la parte ${part}, el bloque ${i + 1} cambia lo que el espectador cree, revela una consecuencia nueva y sube el riesgo real de la historia.`,
      purpose: (i === 0 ? 'hook' : i === 4 ? 'cliffhanger' : 'conflict') as 'hook' | 'cliffhanger' | 'conflict',
    }));
  return {
    schemaVersion: '4.0',
    engine: 'cinestudio-v4',
    movie: { title: 'Hope', mediaType: 'movie', year: 2026 },
    language: 'es',
    source: {
      provider: 'BingeTrix',
      language: 'ES',
      durationMs: 5400000,
      fingerprint: 'abc123',
      allowedProviders: ['BingeTrix', 'Movidy', 'GnulaHD', 'SeriesMetro', 'Belix'],
    },
    plan: {
      partCount: 5,
      partDurationSec: 55,
      clipCount: 1,
      clipDurationSec: 55,
      minDurationSec: 55,
    },
    narrativeThread: {
      centralQuestion: 'Quién mueve los hilos antes de que sea tarde',
      coldOpen: 'La puerta se cierra y ya no hay salida limpia',
      promise: 'Cada parte deja una decisión imposible abierta',
    },
    parts: Array.from({ length: 5 }, (_, i) => ({
      id: 'part-' + (i + 1),
      part: i + 1,
      title: 'La decisión ' + (i + 1),
      hook: 'Nadie sale limpio',
      copy: 'El riesgo sube y la salida se estrecha #cine #thriller',
      targetDurationSec: 55,
      measuredDurationMs: 56000,
      arc: i === 0 ? 'cold_open' : i === 4 ? 'resolution' : 'rise',
      openLoop: 'Todavía no sabemos quién traicionó al grupo',
      cliffhanger: 'La siguiente decisión puede costar una vida',
      beats: beats(i + 1),
    })),
    clips: [
      {
        id: 'clip-1',
        rank: 1,
        title: 'La puerta',
        hook: 'Ya no hay salida',
        copy: 'Un corte seco que se entiende solo #clip',
        sceneId: 's10',
        targetDurationSec: 55,
        measuredDurationMs: 56000,
        standalone: true,
        score: 88,
      },
    ],
    quality: { ok: true, issues: [] },
  };
}

test('V4 schema accepts a five-part recap with clips over 55 seconds', () => {
  const result = validateCineStudioV4Script(sample(), ['s10', 's11', 's12', 's13', 's14', 's20', 's21', 's22', 's23', 's24', 's30', 's31', 's32', 's33', 's34', 's40', 's41', 's42', 's43', 's44', 's50', 's51', 's52', 's53', 's54']);
  assert.equal(result.ok, true, result.issues.map((issue) => issue.message).join('; '));
});

test('V4 schema rejects short clips, generic openings, and unknown scenes', () => {
  const script = sample();
  script.clips[0].targetDurationSec = 30 as 40;
  script.parts[0].beats[0].narration = 'En esta película todo comienza cuando alguien llega tarde.';
  script.parts[1].beats[0].ids = ['missing'];
  const parsed = validateCineStudioV4Script(script, ['s10']);
  assert.equal(parsed.ok, false);
  const codes = inspectCineStudioV4Script(sample()).map((issue) => issue.code);
  assert.equal(codes.includes('CLIP_SHORT'), false);
  const broken = validateCineStudioV4Script({ ...sample(), schemaVersion: '3.0' });
  assert.equal(broken.ok, false);
});
