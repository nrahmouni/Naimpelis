import { expect, it, vi } from 'vitest';
import { applyAiCopilotEditToProject } from '../server/services/cineStudioEngine';
import type { CineStudioProject } from '../shared/cineStudioTypes';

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
