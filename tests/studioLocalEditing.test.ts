import { expect, it, vi } from 'vitest';
import {
  analyzeMovieWithGeminiVisionAndScript,
  applyAiCopilotEditToProject,
} from '../server/services/cineStudioEngine';
import type { CineStudioProject, CineStudioSceneCandidate } from '../shared/cineStudioTypes';

it('applies editing commands locally without sending footage or prompts over the network', async () => {
  const request = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected request'));
  try {
    const project = { scenes: [{ id: 'clip', originalVolume: 0.3 }] } as CineStudioProject;
    const { updatedProject } = await applyAiCopilotEditToProject({ project, instruction: 'Vertical sin narrador' });
    expect(updatedProject.aspectRatio).toBe('9:16');
    expect(updatedProject.scenes[0].originalVolume).toBe(1);
    expect(project.scenes[0].originalVolume).toBe(0.3);
    expect(updatedProject.aiEngineMeta?.engine).toBe('deterministic');
    expect(request).not.toHaveBeenCalled();
  } finally {
    request.mockRestore();
  }
});

it('builds grounded deterministic narration without AI in editorial guided and hybrid modes', async () => {
  const prevMode = process.env.STUDIO_AI_MODE;
  process.env.STUDIO_AI_MODE = 'browser_manual';
  const request = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected request'));
  const candidates: CineStudioSceneCandidate[] = Array.from({ length: 8 }, (_, idx) => ({
    id: `c_${idx + 1}`,
    startSec: 30 + idx * 45,
    durationSec: 16,
    partHint: Math.floor(idx / 4),
    audioPeakScore: idx % 2 === 0 ? 0.78 : 0.45,
    motionScore: 0.55,
    focalPanRatio: 0.5,
    sceneTag: idx % 2 === 0 ? 'climax_action' : 'story_beat',
    isDarkOrStatic: false,
    thumbnailDataUrl: 'data:image/jpeg;base64,AAAA',
  }));
  try {
    const guided = await analyzeMovieWithGeminiVisionAndScript({
      title: 'Demo Film',
      tmdbOverview: 'Un detective sigue una pista inesperada en la ciudad nocturna. Cada decisión cambia el rumbo del caso.',
      partCount: 2,
      targetDurationMin: 4,
      narrativeStyle: 'viral_fast',
      spoilerFree: true,
      preferLang: 'ES',
      editorialEvidence: true,
      viralAudioMode: 'guided_narration',
      candidates,
      dialogueCues: [],
    });
    expect(guided.acts.length).toBe(6);
    expect(guided.acts.every((a) => !a.keepOriginalDialogue && a.narrationText.trim().length > 0)).toBe(true);
    expect(guided.aiEngineMeta?.engine).toBe('deterministic');
    expect(guided.aiEngineMeta?.model).toBe('deterministic-nle');
    expect(guided.aiEngineMeta?.fallbackUsed).toBe(false);

    const hybrid = await analyzeMovieWithGeminiVisionAndScript({
      title: 'Demo Film',
      partCount: 2,
      targetDurationMin: 4,
      narrativeStyle: 'viral_fast',
      spoilerFree: true,
      preferLang: 'ES',
      editorialEvidence: true,
      viralAudioMode: 'interleaved_hybrid',
      candidates,
      dialogueCues: [{ startSec: 76, endSec: 80, text: 'No podemos volver atrás.' }],
    });
    expect(hybrid.acts.some((a) => a.keepOriginalDialogue)).toBe(true);
    expect(hybrid.acts.some((a) => !a.keepOriginalDialogue && a.narrationText.trim().length > 0)).toBe(true);
    expect(hybrid.aiEngineMeta?.model).toBe('deterministic-nle');
    expect(request).not.toHaveBeenCalled();
  } finally {
    request.mockRestore();
    if (prevMode === undefined) {
      delete process.env.STUDIO_AI_MODE;
    } else {
      process.env.STUDIO_AI_MODE = prevMode;
    }
  }
});
