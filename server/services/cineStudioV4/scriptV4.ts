import {
  beatPurpose,
  inspectCineStudioV4Script,
  partArc,
  validateCineStudioV4Script,
  type CineStudioV4Script,
} from '../../../shared/cineStudioV4Schema.ts';
import { providers } from './sourcePriority.ts';
import type { Fact, Story } from './director.ts';
import type { Item, Job } from './job.ts';
import type { Input, PlotContext, Scene, SourceManifest } from './types.ts';

function clipSceneId(item: Item, facts: Fact[], scenes: Scene[]): string {
  const shot = item.shots?.[0];
  if (shot) {
    const scene = scenes.find((row) => shot.startMs >= row.startMs && shot.startMs < row.endMs);
    if (scene) return scene.id;
  }
  return facts[0]?.id || scenes[0]?.id || 's0';
}

export function buildCineStudioV4Script(options: {
  job: Job;
  input: Input;
  source: SourceManifest;
  facts: Fact[];
  scenes?: Scene[];
  plotContext?: PlotContext;
}): CineStudioV4Script {
  const { job, input, source, facts, plotContext } = options;
  const scenes = options.scenes ?? [];
  const parts = job.items
    .filter((item) => item.id.startsWith('part-') && item.story)
    .map((item) => {
      const part = Number(item.id.split('-')[1]);
      const story = item.story as Story;
      const beats = story.beats.map((beat, index) => ({
        ids: beat.ids,
        narration: beat.narration.length >= 12 ? beat.narration : beat.narration + ' Ahora.',
        purpose: beat.purpose || beatPurpose(index, story.beats.length),
        ...(beat.visual ? { visual: beat.visual } : {}),
      }));
      while (beats.length < 4) {
        const last = beats[beats.length - 1] || {
          ids: [facts[0]?.id || 's0'],
          narration: 'La historia sigue y el riesgo no baja en este punto.',
          purpose: 'conflict' as const,
        };
        beats.push({ ...last, purpose: 'cliffhanger' });
      }
      return {
        id: item.id,
        part,
        title: item.title,
        hook: item.hook || story.hook,
        copy: item.copy || story.copy,
        targetDurationSec: input.partDurationSec,
        ...(item.report?.durationMs ? { measuredDurationMs: item.report.durationMs } : {}),
        arc: partArc(part, input.partCount || 1),
        openLoop: story.openLoop || item.hook || story.hook,
        cliffhanger: story.cliffhanger || story.beats.at(-1)?.narration.slice(0, 180) || 'La historia aún no cierra.',
        ...(story.stakes ? { stakes: story.stakes } : {}),
        beats: beats.slice(0, 9),
      };
    });

  const clips = job.items
    .filter((item) => item.id.startsWith('clip-') && item.file)
    .map((item, index) => ({
      id: item.id,
      rank: index + 1,
      title: item.title,
      hook: item.hook || item.title,
      copy: item.copy || item.title,
      sceneId: clipSceneId(item, facts, scenes),
      targetDurationSec: input.clipDurationSec,
      ...(item.report?.durationMs ? { measuredDurationMs: item.report.durationMs } : {}),
      standalone: true as const,
      ...(item.summary ? { dialogue: item.summary.slice(0, 500) } : {}),
      ...(typeof item.score === 'number' ? { score: item.score } : {}),
    }));

  const firstHook = parts[0]?.hook || clips[0]?.hook || job.title;
  const draft: CineStudioV4Script = {
    schemaVersion: '4.0',
    engine: 'cinestudio-v4',
    movie: {
      title: input.title,
      ...(input.origTitle ? { originalTitle: input.origTitle } : {}),
      ...(input.year ? { year: input.year } : {}),
      mediaType: input.mediaType,
      ...(input.season ? { season: input.season } : {}),
      ...(input.episode ? { episode: input.episode } : {}),
      ...(plotContext?.genres?.length ? { genres: plotContext.genres.slice(0, 8) } : {}),
      ...(plotContext?.overview ? { overview: plotContext.overview.slice(0, 600) } : {}),
    },
    language: input.preferLang,
    spoilerFree: Boolean(input.spoilerFree),
    source: {
      provider: source.provider,
      language: source.language,
      durationMs: Math.max(1000, source.durationMs),
      fingerprint: source.fingerprint,
      allowedProviders: [...providers] as CineStudioV4Script['source']['allowedProviders'],
    },
    plan: {
      partCount: input.partCount,
      partDurationSec: input.partDurationSec,
      clipCount: input.clipCount,
      clipDurationSec: input.clipDurationSec,
      minDurationSec: 55,
      voiceId: input.voiceId,
      framing: input.framing,
      musicMood: input.musicMood,
    },
    narrativeThread: {
      centralQuestion: firstHook.length >= 8 ? firstHook : firstHook + ' ahora mismo',
      coldOpen: (parts[0]?.beats[0]?.narration || firstHook).slice(0, 180),
      promise: (parts.at(-1)?.cliffhanger || 'Cada parte deja una decisión abierta').slice(0, 180),
      ...(plotContext?.tagline ? { stakes: plotContext.tagline.slice(0, 180) } : {}),
    },
    facts: facts.slice(0, 80),
    parts,
    clips,
    quality: { ok: true, issues: [] },
  };

  const checked = validateCineStudioV4Script(draft, facts.map((fact) => fact.id));
  const issues = checked.ok ? [] : checked.issues.length ? checked.issues : inspectCineStudioV4Script(draft);
  return {
    ...draft,
    quality: {
      ok: issues.length === 0 && parts.length === input.partCount && clips.length === input.clipCount,
      issues,
    },
  };
}
