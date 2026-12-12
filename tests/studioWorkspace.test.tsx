// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StudioWorkspaceHeader } from '../src/components/cinestudio/StudioWorkspaceHeader';
import type { CineStudioProject } from '../shared/cineStudioTypes';
const project = {id:'p1',title:'Demo',partCount:3} as CineStudioProject;
describe('Creator Studio workspace',()=>{
  let host:HTMLDivElement;
  let root:ReturnType<typeof createRoot>;
  beforeEach(()=>{
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
    host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);
  });
  afterEach(()=>{act(()=>root.unmount());host.remove();});
  const button=(name:string)=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent?.includes(name))!;
  it('disables review and editing until a project exists',()=>{
    act(()=>root.render(<StudioWorkspaceHeader projects={[]} project={null} step="create" onStep={()=>{}} onProject={()=>{}} onDelete={()=>{}} dirty={false}/>));
    expect(button('Revisar').disabled).toBe(true);
    expect(button('Editar').disabled).toBe(true);
    expect(button('Crear').getAttribute('aria-current')).toBe('step');
  });
  it('requires explicit deletion confirmation and keeps the selected workflow actionable',()=>{
    const onDelete=vi.fn(),onStep=vi.fn();
    act(()=>root.render(<StudioWorkspaceHeader projects={[project]} project={project} step="parts" onStep={onStep} onProject={()=>{}} onDelete={onDelete} dirty/>));
    act(()=>button('Editar').click());expect(onStep).toHaveBeenCalledWith('edit');
    act(()=>host.querySelector<HTMLButtonElement>('[aria-label="Eliminar proyecto"]')!.click());
    expect(onDelete).not.toHaveBeenCalled();
    act(()=>button('Cancelar').click());expect(onDelete).not.toHaveBeenCalled();
    act(()=>host.querySelector<HTMLButtonElement>('[aria-label="Eliminar proyecto"]')!.click());
    act(()=>button('Eliminar').click());expect(onDelete).toHaveBeenCalledWith('p1');
    expect(host.textContent).toContain('cambios sin renderizar');
  });
});
