// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import {ClipboxBottomNav} from '../src/components/AppClipboxNav';
import {DesktopNavigationRail} from '../src/components/DesktopNavigationRail';
vi.mock('../src/utils/haptics',()=>({triggerHaptic:vi.fn()}));
describe('content-first navigation',()=>{
  let host:HTMLDivElement;let root:ReturnType<typeof createRoot>;
  beforeEach(()=>{(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);});
  afterEach(()=>{act(()=>root.unmount());host.remove();});
  it('offers five distinct mobile destinations, with only saved titles selected',()=>{
    const select=vi.fn();
    act(()=>root.render(<ClipboxBottomNav lang="es" activeTab="mi_lista" onSelectTab={select}/>));
    const buttons=Array.from(host.querySelectorAll('button'));
    expect(buttons.map(b=>b.textContent)).toEqual(['Inicio','Cine','TV','Deportes','Mi lista']);
    expect(host.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(host.querySelector('[aria-current="page"]')?.textContent).toBe('Mi lista');
    act(()=>buttons[1].click());expect(select).toHaveBeenCalledWith('peliculas');
  });
  it('keeps desktop music and games reachable without another search control',()=>{
    const select=vi.fn();
    act(()=>root.render(<DesktopNavigationRail lang="es" activeTab="series" onSelectTab={select} onSearch={()=>{}} onParty={()=>{}}/>));
    expect(host.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(host.querySelector('[aria-current="page"]')?.textContent).toBe('Cine y series');
    const buttons=Array.from(host.querySelectorAll('button'));
    expect(buttons.some(b=>b.textContent==='Buscar')).toBe(false);
    act(()=>buttons.find(b=>b.textContent==='Música')!.click());
    expect(select).toHaveBeenCalledWith('music');
  });
});
