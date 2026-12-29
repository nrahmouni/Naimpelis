import {
  CINESTUDIO_V4_MIN_CLIP_SEC,
  beatPurpose,
  partArc,
  validateCineStudioV4Script,
  wordCount,
  type CineStudioV4Script,
} from '../../../shared/cineStudioV4Schema.ts';
import { providers } from './sourcePriority.ts';
import type { Fact, Story } from './director.ts';
import type { Item, Job } from './job.ts';
import type { Input, PlotContext, Scene, SourceManifest } from './types.ts';

function sceneWindow(ids: string[], scenes: Scene[]) {
  const matched = ids
    .map((id) => scenes.find((scene) => scene.id === id))
    .filter((scene): scene is Scene => Boolean(scene));
  if (!matched.length) return {};
  return {
    startMs: Math.min(...matched.map((scene) => scene.startMs)),
    endMs: Math.max(...matched.map((scene) => scene.endMs)),
    dialogue: matched
      .map((scene) => scene.text.trim())
      .filter(Boolean)
      .join(' ')
      .slice(0, 280),
  };
}

function clipScene(item: Item, facts: Fact[], scenes: Scene[]): Scene | undefined {
  const shot = item.shots?.[0];
  if (shot) {
    const scene = scenes.find((row) => shot.startMs >= row.startMs && shot.startMs < row.endMs);
    if (scene) return scene;
  }
  const fact = facts[0];
  return scenes.find((scene) => scene.id === fact?.id) || scenes[0];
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
  const sceneById = new Map(scenes.map((scene) => [scene.id, scene]));

  const parts = job.items
    .filter((item) => item.id.startsWith('part-') && item.story)
    .map((item) => {
      const part = Number(item.id.split('-')[1]);
      const story = item.story as Story;
      const beats = story.beats.map((beat, index) => {
        const window = sceneWindow(beat.ids, scenes);
        return {
          ids: beat.ids,
          narration: beat.narration,
          purpose: beat.purpose || beatPurpose(index, story.beats.length),
          wordCount: wordCount(beat.narration),
          ...(beat.visual ? { visual: beat.visual } : {}),
          ...(typeof window.startMs === 'number' ? { startMs: window.startMs } : {}),
          ...(typeof window.endMs === 'number' ? { endMs: window.endMs } : {}),
          ...(window.dialogue ? { dialogue: window.dialogue } : {}),
        };
      });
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
        wordCount: beats.reduce((sum, beat) => sum + (beat.wordCount || 0), 0),
        ...(item.shots?.length ? { shots: item.shots } : {}),
        beats,
      };
    });

  const clips = job.items
    .filter((item) => item.id.startsWith('clip-') && item.file)
    .map((item, index) => {
      const scene = clipScene(item, facts, scenes);
      const shot = item.shots?.[0];
      const dialogue = item.summary?.slice(0, 500);
      return {
        id: item.id,
        rank: index + 1,
        title: item.title,
        hook: item.hook || item.title,
        copy: item.copy || item.title,
        sceneId: scene?.id || facts[0]?.id || 's0',
        targetDurationSec: input.clipDurationSec,
        ...(item.report?.durationMs ? { measuredDurationMs: item.report.durationMs } : {}),
        standalone: true as const,
        ...(typeof shot?.startMs === 'number' ? { startMs: shot.startMs } : {}),
        ...(typeof shot?.durationMs === 'number' ? { durationMs: shot.durationMs } : {}),
        ...(dialogue ? { dialogue } : {}),
        ...(typeof item.score === 'number' ? { score: item.score } : {}),
        arc: {
          setup: (item.hook || item.title).slice(0, 180),
          escalation: (dialogue || scene?.text || item.title).slice(0, 180),
          payoff: (item.copy || item.title).slice(0, 180),
        },
      };
    });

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
      minClipDurationSec: CINESTUDIO_V4_MIN_CLIP_SEC,
      voiceId: input.voiceId,
      framing: input.framing,
      musicMood: input.musicMood,
    },
    narrativeThread: {
      centralQuestion: firstHook.length >= 8 ? firstHook : (parts[0]?.openLoop || firstHook),
      coldOpen: (parts[0]?.beats[0]?.narration || firstHook).slice(0, 180),
      promise: (parts.at(-1)?.cliffhanger || 'Cada parte deja una decisión abierta').slice(0, 180),
      ...(plotContext?.tagline || plotContext?.overview
        ? { stakes: (plotContext.tagline || plotContext.overview || '').slice(0, 180) }
        : {}),
      payoff: (parts.at(-1)?.beats.at(-1)?.narration || firstHook).slice(0, 180),
    },
    facts: facts.slice(0, 80).map((fact) => {
      const scene = sceneById.get(fact.id);
      return {
        ...fact,
        ...(scene ? { startMs: scene.startMs, endMs: scene.endMs } : {}),
      };
    }),
    parts,
    clips,
    quality: { ok: true, issues: [] },
  };

  const checked = validateCineStudioV4Script(draft, facts.map((fact) => fact.id));
  const issues = checked.issues;
  return {
    ...draft,
    quality: {
      ok: checked.ok && parts.length === input.partCount && clips.length === input.clipCount,
      issues,
      checks: checked.checks ?? {
        durations: false,
        grounding: false,
        hooks: false,
        continuity: false,
      },
    },
  };
}
