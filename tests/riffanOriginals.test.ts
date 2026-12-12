import {readFileSync} from 'node:fs';import {runInNewContext} from 'node:vm';import {describe,it,expect} from 'vitest';
const moduleBox={exports:{} as {catalog:{id:string}[];create:(id:string,seed:number)=>{state:any;step:(dt:number,k:Record<string,boolean>)=>void}}};
runInNewContext(readFileSync(new URL('../public/tv/riffan-originals.js',import.meta.url),'utf8'),{module:moduleBox});
const api=moduleBox.exports;
describe('Riffan Originals shared simulation',()=>{it('has five distinct playable simulations',()=>{expect(new Set(api.catalog.map(g=>g.id)).size).toBe(5);for(const g of api.catalog){const m=api.create(g.id,42);for(let i=0;i<600;i++)m.step(1/60,{right:true,action:true});expect(Number.isFinite(m.state.score)).toBe(true);expect(m.state.time).toBeGreaterThan(0);}});it('charges and releases an actual golf shot',()=>{const m=api.create('precisiongolf',42);for(let i=0;i<60;i++)m.step(1/60,{action:true});m.step(1/60,{});expect(m.state.strokes).toBe(1);expect(Math.abs(m.state.player.vx)).toBeGreaterThan(100);});it('fires actual projectiles in orbit defender',()=>{const m=api.create('orbitdefender',42);m.step(1/60,{action:true});expect(m.state.shots.length).toBe(1);});it('ends rally when a player reaches seven',()=>{const m=api.create('neonrally',42);m.state.score=6;m.state.ball.x=970;m.step(1/60,{});expect(m.state.won).toBe(true);expect(m.state.over).toBe(true);});});

describe('Riffan Originals lifecycle', () => {
  it('does not simulate or render continuously while paused, and removes listeners on destroy', () => {
    const source=readFileSync(new URL('../public/tv/riffan-originals.js',import.meta.url),'utf8');
    const nodes=new Map<string,any>();
    const ctx=new Proxy({}, {get:(_,key)=>key==='createLinearGradient'?()=>({addColorStop(){}}):()=>{},set:()=>true});
    function node(selector:string):any {
      if(!nodes.has(selector))nodes.set(selector,{style:{},textContent:'',focus(){},getContext:()=>ctx,querySelector:node,querySelectorAll:()=>[],addEventListener(){},removeEventListener(){}});
      return nodes.get(selector);
    }
    const events=new Set<string>(), frames=new Map<number,(time:number)=>void>();let id=0;
    const doc={hidden:false,addEventListener:(name:string)=>events.add(name),removeEventListener:(name:string)=>events.delete(name)};
    const win={document:doc,localStorage:{getItem:()=>null,setItem(){}},addEventListener:(name:string)=>events.add(name),removeEventListener:(name:string)=>events.delete(name),requestAnimationFrame:(f:(t:number)=>void)=>{frames.set(++id,f);return id;},cancelAnimationFrame:(n:number)=>frames.delete(n)};
    runInNewContext(source,{window:win});
    const runtime=(win as any).RiffanOriginals;
    const host={innerHTML:'',querySelector:node,querySelectorAll:()=>[]};
    const handle=runtime.mount(host,'velocityrush',()=>{});
    expect(frames.size).toBe(0);
    node('[data-ro="start"]').onclick();
    expect(frames.size).toBe(1);
    node('[data-ro="pause"]').onclick();
    expect(frames.size).toBe(0);
    node('[data-ro="start"]').onclick();
    handle.destroy();
    expect(frames.size).toBe(0);
    expect(events.size).toBe(0);
    expect(host.innerHTML).toBe('');
  });
});

describe('Originals progression',()=>{
  it('has six distinct golf courses and scores each hole independently',()=>{
    const m=api.create('precisiongolf',42);
    const layouts=new Set<string>();
    for(let i=0;i<6;i++){
      layouts.add(JSON.stringify(m.state.walls));
      m.state.player.x=m.state.hole.x;m.state.player.y=m.state.hole.y;
      m.state.holeStrokes=1;m.state.strokes=i+1;
      m.step(1/60,{});
    }
    expect(layouts.size).toBe(6);
    expect(m.state.score).toBe(6*560);
    expect(m.state.won).toBe(true);
  });
  it('increases maze complexity while keeping crystals outside walls',()=>{
    const m=api.create('crystalheist',42);
    for(let i=0;i<5;i++){
      expect(m.state.walls.length).toBe(i+3);
      expect(m.state.items.length).toBe(i+4);
      for(const gem of m.state.items){
        expect(m.state.walls.some((w:any)=>gem.x>=w.x&&gem.x<=w.x+w.w&&gem.y>=w.y&&gem.y<=w.y+w.h)).toBe(false);
      }
      m.state.items=[];m.step(1/60,{});
    }
    expect(m.state.won).toBe(true);
  });
  it('prevents a single racing collision cluster from removing multiple lives',()=>{
    const m=api.create('velocityrush',42);
    m.state.items=[{x:480,y:420,kind:'car'},{x:480,y:420,kind:'car'}];
    m.step(1/60,{});
    expect(m.state.lives).toBe(2);
    expect(m.state.invulnerable).toBeGreaterThan(0);
  });
});
