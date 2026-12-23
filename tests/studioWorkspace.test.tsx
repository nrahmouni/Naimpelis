// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StudioWorkspaceHeader } from '../src/components/cinestudio/StudioWorkspaceHeader';
import { CineStudioReferencePackV3Panel } from '../src/components/cinestudio/CineStudioV3Panels';
import { CineStudioProWorldView } from '../src/components/cinestudio/CineStudioProWorldView';
import type { CineStudioProject } from '../shared/cineStudioTypes';

const project = {
  id: 'p1',
  title: 'Demo',
  partCount: 3,
  scenes: [],
  outputs: { parts: [] },
} as unknown as CineStudioProject;

describe('Creator Studio workspace', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ projects: [] }),
    })) as unknown as typeof fetch;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });
  const button = (name: string) =>
    Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes(name))!;

  it('renders the 4-step workflow and disables step 4 until a project exists', () => {
    act(() =>
      root.render(
        <StudioWorkspaceHeader
          projects={[]}
          project={null}
          step="create"
          onStep={() => {}}
          onProject={() => {}}
          onDelete={() => {}}
          dirty={false}
        />
      )
    );
    expect(button('Película y SRT').getAttribute('aria-current')).toBe('step');
    expect(button('Paquete ligero IA').disabled).toBe(false);
    expect(button('Importar guion').disabled).toBe(false);
    expect(button('Revisar y renderizar').disabled).toBe(true);
  });

  it('requires explicit deletion confirmation and keeps the selected workflow actionable', () => {
    const onDelete = vi.fn(),
      onStep = vi.fn();
    act(() =>
      root.render(
        <StudioWorkspaceHeader
          projects={[project]}
          project={project}
          step="parts"
          onStep={onStep}
          onProject={() => {}}
          onDelete={onDelete}
          dirty
        />
      )
    );
    act(() => button('Importar guion').click());
    expect(onStep).toHaveBeenCalledWith('import');
    act(() => host.querySelector<HTMLButtonElement>('[aria-label="Eliminar proyecto"]')!.click());
    expect(onDelete).not.toHaveBeenCalled();
    act(() => button('Cancelar').click());
    expect(onDelete).not.toHaveBeenCalled();
    act(() => host.querySelector<HTMLButtonElement>('[aria-label="Eliminar proyecto"]')!.click());
    act(() => button('Eliminar').click());
    expect(onDelete).toHaveBeenCalledWith('p1');
    expect(host.textContent).toContain('cambios sin renderizar');
  });

  it('renders CineStudioReferencePackV3Panel with compact/balanced/detailed profiles and refineStepSec input', () => {
    act(() =>
      root.render(
        <CineStudioReferencePackV3Panel
          project={project}
          notify={() => {}}
          onVerifiedDownload={async () => {}}
          downloadingKey={null}
        />
      )
    );
    expect(host.querySelector<HTMLSelectElement>('#refpack-profile')?.value).toBe('balanced');
    expect(host.querySelector('#refpack-budget')).toBeTruthy();
    expect(host.querySelector('#refpack-refine-start')).toBeTruthy();
    expect(host.querySelector('#refpack-refine-end')).toBeTruthy();
    expect(host.querySelector('#refpack-refine-step')).toBeTruthy();
    expect(host.textContent).toContain('Generar paquete para IA externa');
  });

  it('renders CineStudioProWorldView Step 1 with targetFps and maxPartSizeMb controls', () => {
    act(() => {
      root.render(<CineStudioProWorldView lang="es" onPlayVideo={() => {}} />);
    });
    expect(host.querySelector('#cinestudio-target-fps')).toBeTruthy();
    expect(host.querySelector('#cinestudio-max-part-mb')).toBeTruthy();
    expect(host.textContent).toContain('Cero IA interna');
  });
});

