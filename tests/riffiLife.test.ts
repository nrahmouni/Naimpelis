import {describe,it,expect} from 'vitest';
import {newLife,advanceLife,reactLife,decideLife,finishLife,lifeMood} from '../src/components/riffi/riffiLife';

describe('Riffi autonomous life',()=>{
  it('advances biological needs using elapsed time and caps offline drift',()=>{
    const initial=newLife(0);
    const next=advanceLife(initial,600000);
    expect(next.hunger).toBe(52);
    expect(next.energy).toBe(63);
    expect(advanceLife(initial,86400000).hunger).toBe(100);
    expect(advanceLife(next,1).hunger).toBe(next.hunger);
  });
  it('prioritizes urgent needs instead of random entertainment',()=>{
    const initial=newLife(0);
    expect(decideLife({...initial,bladder:90},.99)).toBe('bathroom');
    expect(decideLife({...initial,energy:10},.99)).toBe('sleep');
    expect(decideLife({...initial,hunger:90},.99)).toBe('eat');
  });
  it('remembers care and chases and changes the emotional state',()=>{
    let state=newLife(0);
    for(let i=0;i<3;i++)state=reactLife(state,'broom');
    expect(state.chases).toBe(3);
    expect(lifeMood(state)).toBe('angry');
    state=reactLife(state,'pet');
    expect(state.care).toBe(1);
    expect(state.anger).toBeLessThan(83);
    expect(state.lastEvent).toBe('pet');
  });
  it('satisfies needs after activities and avoids repeated nonurgent actions',()=>{
    const state=finishLife({...newLife(0),hunger:80},'eat');
    expect(state.hunger).toBe(36);
    expect(state.lastAction).toBe('eat');
    expect(decideLife(state,0)).not.toBe('eat');
    expect(finishLife({...state,energy:20},'sleep').energy).toBe(78);
    expect(finishLife({...state,bladder:90},'bathroom').bladder).toBe(18);
  });
  it('keeps bounded state after repeated interactions',()=>{
    let state=newLife(0);
    for(let i=0;i<100;i++)state=reactLife(state,'feed');
    expect(state.hunger).toBe(0);
    expect(state.affection).toBe(100);
    expect(state.bladder).toBe(100);
  });
});
