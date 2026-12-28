// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import {ClipboxBottomNav} from '../src/components/AppClipboxNav';
import {DesktopNavigationRail} from '../src/components/DesktopNavigationRail';
vi.mock('../src/utils/haptics',()=>({triggerHaptic:vi.fn()}));
const access=vi.hoisted(()=>({owner:true}));
vi.mock('../src/hooks/useOwnerAccess',()=>({useIsOwnerFullAccess:()=>access.owner}));
describe('content-first navigation',()=>{
  let host:HTMLDivElement;let root:ReturnType<typeof createRoot>;
  beforeEach(()=>{access.owner=true;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);});
  afterEach(()=>{act(()=>root.unmount());host.remove();});
  it('offers direct mobile destinations, with only saved titles selected',async ()=>{
    const select=vi.fn();
    act(()=>root.render(<ClipboxBottomNav lang="es" activeTab="mi_lista" onSelectTab={select}/>));
    const buttons=Array.from(host.querySelectorAll('nav a,nav button')) as HTMLElement[];
    expect(buttons.map(b=>b.textContent)).toEqual(['Inicio','Cine','TV','Deportes','CineStudio','Más']);
    act(()=>buttons[5].click());
    expect(buttons[5].getAttribute('aria-expanded')).toBe('true');
    const saved=host.querySelector<HTMLButtonElement>('[role="dialog"] [aria-current="page"]')!;
    expect(host.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(saved.textContent).toMatch(/^Mi lista/);
    act(()=>saved.click());
    expect(select).toHaveBeenCalledWith('mi_lista');
    await vi.waitFor(()=>expect(host.querySelector('[role="dialog"]')).toBeNull());
    act(()=>buttons[1].click());expect(select).toHaveBeenCalledWith('peliculas');
  });
  it('keeps desktop music and games reachable without another search control',()=>{
    const select=vi.fn();
    act(()=>root.render(<DesktopNavigationRail lang="es" activeTab="series" onSelectTab={select} onSearch={()=>{}} onParty={()=>{}}/>));
    expect(host.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(host.querySelector('[aria-current="page"]')?.textContent).toBe('Cine');
    const buttons=Array.from(host.querySelectorAll<HTMLElement>('button,a'));
    expect(buttons.some(b=>b.textContent==='Buscar')).toBe(false);
    expect(host.querySelector('a[href="/musica"]')).not.toBeNull();
    expect(host.querySelector('a[href="/juegos"]')).not.toBeNull();
    const toggle=host.querySelector<HTMLButtonElement>('.rtv-rail-toggle')!;
    const before=toggle.getAttribute('aria-expanded');act(()=>toggle.click());expect(toggle.getAttribute('aria-expanded')).not.toBe(before);
    act(()=>buttons.find(b=>b.textContent==='Música')!.click());
    expect(select).toHaveBeenCalledWith('music');
  });
  it('opens CineStudio directly and marks only CineStudio as active',()=>{
    const select=vi.fn();
    act(()=>root.render(<ClipboxBottomNav lang="es" activeTab="cinestudio" onSelectTab={select}/>));
    const active=host.querySelectorAll('nav [aria-current="page"]');
    expect(active).toHaveLength(1);
    expect(active[0].textContent).toBe('CineStudio');
    expect(active[0].getAttribute('href')).toBe('/cinestudio');
    act(()=>(active[0] as HTMLElement).click());
    expect(select).toHaveBeenCalledWith('cinestudio');

    act(()=>root.render(<DesktopNavigationRail lang="es" activeTab="cinestudio" onSelectTab={select} onSearch={()=>{}} onParty={()=>{}}/>));
    expect(host.querySelector('aside [aria-current="page"]')?.textContent).toBe('CineStudio');
    expect(host.querySelector('a[href="/reelsstudio"]')?.textContent).toBe('ReelsStudio');
    expect(host.querySelector('a[href="/cinetic"]')?.textContent).toBe('Cinetic');
    expect(host.querySelector('a[href="/aichat"]')?.textContent).toBe('AICHAT');
  });
  it('keeps owner-only CineStudio shortcuts hidden from other users',()=>{
    access.owner=false;
    act(()=>root.render(<ClipboxBottomNav lang="es" activeTab="inicio" onSelectTab={vi.fn()}/>));
    expect(Array.from(host.querySelectorAll('nav a,nav button')).map(b=>b.textContent)).toEqual(['Inicio','Cine','TV','Deportes','Música']);
    expect(host.querySelector('a[href="/cinestudio"]')).toBeNull();
  });
});
