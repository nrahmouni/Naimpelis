// @vitest-environment jsdom
import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import {stealRiffiButton,RIFFI_RETURN_MS} from '../src/components/riffi/riffiButtonPrank';
describe('Riffi real button prank',()=>{
  let source:HTMLButtonElement;
  let original:PropertyDescriptor|undefined;
  beforeEach(()=>{
    vi.useFakeTimers();
    source=document.createElement('button');source.textContent='Like';
    source.setAttribute('data-riffi-stealable','true');
    source.style.cssText='visibility:visible;display:flex;opacity:1';
    document.body.append(source);
    vi.spyOn(source,'getBoundingClientRect').mockReturnValue(new DOMRect(30,120,48,44));
    original=Object.getOwnPropertyDescriptor(document,'elementFromPoint');
    Object.defineProperty(document,'elementFromPoint',{configurable:true,value:()=>source});
  });
  afterEach(()=>{
    vi.runOnlyPendingTimers();vi.useRealTimers();vi.restoreAllMocks();
    source.remove();document.querySelectorAll('.riffi-button-bite').forEach(n=>n.remove());
    if(original)Object.defineProperty(document,'elementFromPoint',original);
    else Reflect.deleteProperty(document,'elementFromPoint');
  });
  it('hides the same source, bites and restores it at ten seconds',()=>{
    const bite=vi.fn(),restore=vi.fn(),click=vi.fn();source.addEventListener('click',click);
    expect(stealRiffiButton({x:200,y:220},bite,restore)).toBeTypeOf('function');
    expect(source.hasAttribute('data-riffi-stolen')).toBe(true);
    expect(document.querySelector('.riffi-button-bite')?.textContent).toBe('Like');
    vi.advanceTimersByTime(1500);expect(bite).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(RIFFI_RETURN_MS-1501);expect(source.hasAttribute('data-riffi-stolen')).toBe(true);
    vi.advanceTimersByTime(1);expect(source.hasAttribute('data-riffi-stolen')).toBe(false);
    expect(restore).toHaveBeenCalledOnce();expect(source.isConnected).toBe(true);source.click();expect(click).toHaveBeenCalledOnce();
  });
  it('immediately restores when canceled, including repeated cleanup',()=>{
    const done=vi.fn();const stop=stealRiffiButton({x:200,y:220},vi.fn(),done);
    stop?.();stop?.();vi.advanceTimersByTime(RIFFI_RETURN_MS);
    expect(source.hasAttribute('data-riffi-stolen')).toBe(false);expect(done).toHaveBeenCalledOnce();
  });
  it('protects non-opted-in and focused buttons',()=>{
    source.removeAttribute('data-riffi-stealable');expect(stealRiffiButton({x:200,y:220},vi.fn(),vi.fn())).toBeNull();
    source.setAttribute('data-riffi-stealable','true');source.focus();
    expect(stealRiffiButton({x:200,y:220},vi.fn(),vi.fn())).toBeNull();
  });
});
