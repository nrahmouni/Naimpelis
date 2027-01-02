// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { LocalMediaDock } from './LocalMediaDock';
import { setAndroidPipPresentation } from '../player/androidPipPresentation';

it('keeps the original iframe when entering and leaving Android PiP', () => {
  const iframe = document.createElement('iframe');
  document.body.appendChild(iframe);
  try {
    setAndroidPipPresentation(iframe,true);
    expect(document.querySelector('[data-riffan-pip-video]')).toBe(iframe);
    setAndroidPipPresentation(iframe,false);
    expect(iframe.hasAttribute('data-riffan-pip-video')).toBe(false);
    expect(iframe.isConnected).toBe(true);
  } finally {setAndroidPipPresentation(null,false);iframe.remove();}
});

it('keeps local audio mounted across navigation and releases it on stop',async()=>{
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  const el=document.createElement('div');
  const root=createRoot(el);
  const revoke=vi.fn();
  vi.stubGlobal('URL', {createObjectURL:()=> 'blob:demo',revokeObjectURL:revoke});
  const play=vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue(undefined);
  const pause=vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});
  vi.spyOn(HTMLMediaElement.prototype,'load').mockImplementation(()=>{});
  const view=(page:string)=><><main key={page}/><LocalMediaDock/></>;
  try {
    await act(async()=>root.render(view('music')));
    act(()=>{window.dispatchEvent(new CustomEvent('bloodytube:file',{detail:new File(['test'],'test.mp3',{type:'audio/mpeg'})}));});
    const media=el.querySelector('video');
    expect(media).toBeTruthy();
    act(()=>root.render(view('home')));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(el.querySelector('video')).toBe(media);
    expect(play).toHaveBeenCalledOnce();
    expect(pause).not.toHaveBeenCalled();
    act(()=>{window.dispatchEvent(new Event('bloodytube:stop'));});
    expect(revoke).toHaveBeenCalledWith('blob:demo');
    expect(el.querySelector('video')).toBeNull();
  } finally {
    act(()=>root.unmount());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
