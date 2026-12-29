import { z } from 'zod';

export const CINESTUDIO_V4_SCHEMA_VERSION = '4.0' as const;
export const CINESTUDIO_V4_MIN_DURATION_SEC = 55;
export const CINESTUDIO_V4_MIN_CLIP_SEC = 15;

const sceneId = z.string().min(1).max(64);
const hookText = z.string().trim().min(2).max(80);

export const cineStudioV4BeatSchema = z.object({
  ids: z.array(sceneId).min(1).max(5),
  narration: z.string().trim().min(12).max(650),
  purpose: z.enum(['hook', 'cause', 'conflict', 'turn', 'payoff', 'cliffhanger']),
  visual: z.string().trim().max(180).optional(),
  startMs: z.number().int().nonnegative().optional(),
  endMs: z.number().int().positive().optional(),
  wordCount: z.number().int().nonnegative().optional(),
  dialogue: z.string().trim().max(280).optional(),
});

export const cineStudioV4PartSchema = z.object({
  id: z.string().regex(/^part-[1-5]$/),
  part: z.number().int().min(1).max(5),
  title: z.string().trim().min(2).max(180),
  hook: hookText,
  copy: z.string().trim().min(5).max(500),
  targetDurationSec: z.number().int().min(55).max(90),
  measuredDurationMs: z.number().int().nonnegative().optional(),
  arc: z.enum(['cold_open', 'rise', 'turn', 'climax', 'resolution']),
  openLoop: z.string().trim().min(4).max(180),
  cliffhanger: z.string().trim().min(4).max(180),
  stakes: z.string().trim().max(180).optional(),
  wordCount: z.number().int().nonnegative().optional(),
  shots: z
    .array(z.object({ startMs: z.number().int().nonnegative(), durationMs: z.number().int().positive() }))
    .max(40)
    .optional(),
  beats: z.array(cineStudioV4BeatSchema).min(4).max(9),
});

export const cineStudioV4ClipSchema = z.object({
  id: z.string().regex(/^clip-[1-5]$/),
  rank: z.number().int().min(1).max(5),
  title: z.string().trim().min(2).max(180),
  hook: hookText,
  copy: z.string().trim().min(5).max(500),
  sceneId,
  targetDurationSec: z.number().int().min(15).max(90),
  measuredDurationMs: z.number().int().nonnegative().optional(),
  standalone: z.literal(true),
  startMs: z.number().int().nonnegative().optional(),
  durationMs: z.number().int().positive().optional(),
  dialogue: z.string().trim().max(500).optional(),
  score: z.number().min(0).max(100).optional(),
  arc: z
    .object({
      setup: z.string().trim().min(4).max(180),
      escalation: z.string().trim().min(4).max(180),
      payoff: z.string().trim().min(4).max(180),
    })
    .optional(),
});

export const cineStudioV4ScriptSchema = z.object({
  schemaVersion: z.literal(CINESTUDIO_V4_SCHEMA_VERSION),
  engine: z.literal('cinestudio-v4'),
  movie: z.object({
    title: z.string().trim().min(1).max(240),
    originalTitle: z.string().trim().max(240).optional(),
    year: z.number().int().min(1880).max(2200).optional(),
    mediaType: z.enum(['movie', 'tv']),
    season: z.number().int().positive().optional(),
    episode: z.number().int().positive().optional(),
    genres: z.array(z.string().max(40)).max(8).optional(),
    overview: z.string().max(600).optional(),
  }),
  language: z.enum(['es', 'lat', 'en', 'vose']),
  spoilerFree: z.boolean().optional(),
  source: z.object({
    provider: z.string().min(1).max(80),
    language: z.string().min(1).max(16),
    durationMs: z.number().int().min(1000),
    fingerprint: z.string().min(1).max(128),
    allowedProviders: z.array(z.enum(['BingeTrix', 'Movidy', 'GnulaHD', 'SeriesMetro', 'Belix'])).optional(),
  }),
  plan: z.object({
    partCount: z.number().int().min(0).max(5),
    partDurationSec: z.number().int().min(55).max(90),
    clipCount: z.number().int().min(0).max(5),
    clipDurationSec: z.number().int().min(15).max(90),
    minDurationSec: z.literal(55),
    minClipDurationSec: z.number().int().min(CINESTUDIO_V4_MIN_CLIP_SEC).max(90).optional(),
    voiceId: z.string().max(90).optional(),
    framing: z.enum(['cinema', 'smart']).optional(),
    musicMood: z.enum(['auto', 'dark_thriller', 'emotional_drama', 'epic_tension', 'none']).optional(),
  }),
  narrativeThread: z
    .object({
      centralQuestion: z.string().trim().min(8).max(180),
      coldOpen: z.string().trim().min(8).max(180),
      promise: z.string().trim().min(8).max(180),
      stakes: z.string().trim().max(180).optional(),
      payoff: z.string().trim().max(180).optional(),
    })
    .optional(),
  facts: z
    .array(
      z.object({
        id: sceneId,
        fact: z.string().trim().min(2).max(180),
        importance: z.number().min(0).max(10),
        startMs: z.number().int().nonnegative().optional(),
        endMs: z.number().int().positive().optional(),
      }),
    )
    .max(80)
    .optional(),
  parts: z.array(cineStudioV4PartSchema).max(5),
  clips: z.array(cineStudioV4ClipSchema).max(5),
  quality: z.object({
    ok: z.boolean(),
    issues: z.array(
      z.object({
        code: z.string().max(64),
        itemId: z.string().max(32).optional(),
        message: z.string().max(240),
      }),
    ),
    checks: z
      .object({
        durations: z.boolean(),
        grounding: z.boolean(),
        hooks: z.boolean(),
        continuity: z.boolean(),
      })
      .optional(),
  }),
});

export type CineStudioV4Script = z.infer<typeof cineStudioV4ScriptSchema>;
export type CineStudioV4Part = z.infer<typeof cineStudioV4PartSchema>;
export type CineStudioV4Clip = z.infer<typeof cineStudioV4ClipSchema>;

export const GENERIC_OPENERS =
  /^(en esta pel[ií]cula|hoy te cuento|todo comienza|imagina que|sab[ií]as que|en la parte anterior|no vas a creer|deja que te cuente|nuestra historia empieza|el protagonista es|resulta que|y es que)\b/i;

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function partArc(part: number, total: number): CineStudioV4Part['arc'] {
  if (part <= 1) return 'cold_open';
  if (part >= total) return total === 1 ? 'resolution' : 'resolution';
  if (part === total - 1) return 'climax';
  if (part === 2) return 'rise';
  return 'turn';
}

export function beatPurpose(index: number, total: number): CineStudioV4Part['beats'][number]['purpose'] {
  if (index === 0) return 'hook';
  if (index === total - 1) return 'cliffhanger';
  if (index === 1) return 'cause';
  if (index >= total - 2) return 'turn';
  return 'conflict';
}

export interface V4QualityIssue {
  code: string;
  itemId?: string;
  message: string;
}

export function inspectCineStudioV4Script(
  script: CineStudioV4Script,
  knownSceneIds?: Iterable<string>,
): V4QualityIssue[] {
  const issues: V4QualityIssue[] = [];
  const known = knownSceneIds ? new Set(knownSceneIds) : null;
  if (script.plan.partCount + script.plan.clipCount < 1) {
    issues.push({ code: 'EMPTY_PLAN', message: 'El plan V4 necesita al menos una parte o un clip.' });
  }
  if (script.parts.length !== script.plan.partCount) {
    issues.push({
      code: 'PART_COUNT',
      message: `Se pidieron ${script.plan.partCount} partes y el guion trae ${script.parts.length}.`,
    });
  }
  if (script.clips.length !== script.plan.clipCount) {
    issues.push({
      code: 'CLIP_COUNT',
      message: `Se pidieron ${script.plan.clipCount} clips y el guion trae ${script.clips.length}.`,
    });
  }

  const seenNarration = new Set<string>();
  const seenHooks = new Set<string>();
  for (const part of script.parts) {
    if (wordCount(part.hook) > 7) {
      issues.push({ code: 'HOOK_LONG', itemId: part.id, message: 'El gancho supera 7 palabras.' });
    }
    if (GENERIC_OPENERS.test(part.beats[0]?.narration || '')) {
      issues.push({
        code: 'GENERIC_OPEN',
        itemId: part.id,
        message: 'La parte abre con una fórmula genérica en vez de entrar en la acción.',
      });
    }
    const normHook = part.hook.trim().toLowerCase();
    if (seenHooks.has(normHook)) {
      issues.push({ code: 'REPEAT_HOOK', itemId: part.id, message: 'El gancho de la parte se repite en otra parte.' });
    }
    seenHooks.add(normHook);
    if (part.targetDurationSec < CINESTUDIO_V4_MIN_DURATION_SEC) {
      issues.push({ code: 'PART_SHORT', itemId: part.id, message: 'La parte dura menos de 55 segundos.' });
    }
    if (typeof part.measuredDurationMs === 'number' && part.measuredDurationMs < part.targetDurationSec * 1000) {
      issues.push({
        code: 'PART_RENDER_SHORT',
        itemId: part.id,
        message: 'El MP4 de la parte no alcanza la duración pedida.',
      });
    }
    const words = part.beats.reduce((sum, beat) => sum + wordCount(beat.narration), 0);
    const minWords = Math.round((part.targetDurationSec - 8) * 2.2);
    if (words < minWords) {
      issues.push({
        code: 'PART_THIN',
        itemId: part.id,
        message: `La narración tiene ${words} palabras y necesita al menos ${minWords} para sostener ${part.targetDurationSec}s.`,
      });
    }
    for (const beat of part.beats) {
      const key = beat.narration.toLocaleLowerCase();
      if (seenNarration.has(key)) {
        issues.push({ code: 'REPEAT_BEAT', itemId: part.id, message: 'Hay una narración repetida.' });
      }
      seenNarration.add(key);
      if (known && beat.ids.some((id) => !known.has(id))) {
        issues.push({
          code: 'UNKNOWN_SCENE',
          itemId: part.id,
          message: 'Un bloque cita una escena que no existe en la película.',
        });
      }
      if (typeof beat.startMs === 'number' && typeof beat.endMs === 'number' && beat.endMs <= beat.startMs) {
        issues.push({
          code: 'BEAT_TIME',
          itemId: part.id,
          message: 'Un bloque tiene un final anterior o igual al inicio.',
        });
      }
      const bw = wordCount(beat.narration);
      if (bw > 18) {
        issues.push({ code: 'LONG_SENTENCE', itemId: part.id, message: `Un bloque supera 18 palabras (${bw}).` });
      }
      if (bw < 8) {
        issues.push({ code: 'THIN_BEAT', itemId: part.id, message: `Un bloque tiene menos de 8 palabras (${bw}).` });
      }
    }
  }

  const seenScenes = new Set<string>();
  for (const clip of script.clips) {
    if (wordCount(clip.hook) > 7) {
      issues.push({ code: 'CLIP_HOOK_LONG', itemId: clip.id, message: 'El gancho del clip supera 7 palabras.' });
    }
    if (clip.targetDurationSec < CINESTUDIO_V4_MIN_CLIP_SEC) {
      issues.push({ code: 'CLIP_SHORT', itemId: clip.id, message: `El clip viral dura menos de ${CINESTUDIO_V4_MIN_CLIP_SEC} segundos.` });
    }
    if (typeof clip.measuredDurationMs === 'number' && clip.measuredDurationMs < clip.targetDurationSec * 1000) {
      issues.push({
        code: 'CLIP_RENDER_SHORT',
        itemId: clip.id,
        message: 'El MP4 del clip no alcanza la duración pedida.',
      });
    }
    if (known && !known.has(clip.sceneId)) {
      issues.push({
        code: 'UNKNOWN_CLIP_SCENE',
        itemId: clip.id,
        message: 'El clip apunta a una escena inexistente.',
      });
    }
    if (seenScenes.has(clip.sceneId)) {
      issues.push({ code: 'CLIP_REPEAT', itemId: clip.id, message: 'Dos clips virales repiten la misma escena.' });
    }
    seenScenes.add(clip.sceneId);
  }
  return issues;
}

export function validateCineStudioV4Script(raw: unknown, knownSceneIds?: Iterable<string>) {
  const parsed = cineStudioV4ScriptSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false as const,
      script: null,
      issues: parsed.error.issues.slice(0, 8).map((issue) => ({
        code: 'SCHEMA',
        message: issue.path.join('.') + ': ' + issue.message,
      })),
    };
  }
  const issues = inspectCineStudioV4Script(parsed.data, knownSceneIds);
  return {
    ok: issues.length === 0,
    script: parsed.data,
    issues,
    checks: {
      durations: !issues.some((issue) => /SHORT|THIN|DURATION/.test(issue.code)),
      grounding: !issues.some((issue) => /SCENE|TIME/.test(issue.code)),
      hooks: !issues.some((issue) => /HOOK|GENERIC/.test(issue.code)),
      continuity: !issues.some((issue) => /REPEAT|COUNT/.test(issue.code)),
    },
  };
}
