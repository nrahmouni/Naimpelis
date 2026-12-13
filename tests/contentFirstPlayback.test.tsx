// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import {LiveTvChannelRow} from '../src/components/catalog/LiveTvChannelRow';
import {PlayerTransportBar} from '../src/components/player/PlayerTransportBar';
import type {SpanishTdtChannel,ChannelLiveEpg} from '../src/types';
vi.mock('../src/utils/haptics',()=>({triggerHaptic:vi.fn()}));
vi.mock('../src/utils/streamPrewarm',()=>({prewarmStreamHead:vi.fn()}));
vi.mock('../src/components/ui/ChannelLogoBadge',()=>({ChannelLogoBadge:()=>null}));
describe('content-first TV and playback controls',()=>{
  let host:HTMLDivElement;let root:ReturnType<typeof createRoot>;
  beforeEach(()=>{(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);});
  afterEach(()=>{act(()=>root.unmount());host.remove();});
  const click=(label:string)=>act(()=>{const button=host.querySelector<HTMLButtonElement>('button[aria-label="'+label+'"]');expect(button, `Missing accessible button: ${label}`).not.toBeNull();button!.click();});
  it('keeps play, guide and favourite independent, without provider counts',()=>{
    const ch={id:'demo',name:'Canal Demo',shortMark:'DEMO',dial:54,network:'Demo',category:'generalistas',channels:[{id:'one',sourceUrl:'/demo.m3u8'},{id:'two',sourceUrl:'/second.m3u8'}]} as SpanishTdtChannel;
    const epg={now:{title:'Programa actual',startLabel:'10:00',stopLabel:'11:00'},progressPct:25} as ChannelLiveEpg;
    const play=vi.fn(),guide=vi.fn(),fav=vi.fn();
    act(()=>root.render(<LiveTvChannelRow channel={ch} lang="es" chEpg={epg} activeVideoRawUrl="" isChannelFavorited={()=>false} onToggleChannelFavorite={fav} onPlayChannel={play} onOpenEpgModal={guide}/>));
    expect(host.textContent).toContain('Programa actual');
    expect(host.textContent).not.toContain('2 señ.');
    expect(host.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')).toBe('25');
    click('Programación de Canal Demo');expect(guide).toHaveBeenCalledWith(ch);expect(play).not.toHaveBeenCalled();
    click('Favorito: Canal Demo');expect(fav).toHaveBeenCalledTimes(1);expect(play).not.toHaveBeenCalled();
    click('Ver Canal Demo');expect(play).toHaveBeenCalledWith(ch,'Programa actual');
  });
  it('labels mute state accurately and retains playback and fullscreen actions',()=>{
    const toggle=vi.fn(),full=vi.fn(),noop=()=>{};
    const props:React.ComponentProps<typeof PlayerTransportBar>={lang:'es',mode:'direct',duration:120,currentTime:30,shouldRotate90:false,showControls:true,localPlaying:true,isMuted:true,volume:0,hlsAudioTracks:[],selectedHlsAudioTrack:-1,qualityLevels:[],selectedQuality:-1,autoActiveHeight:null,activeHudMenu:null,setActiveHudMenu:noop,canUseNativePiPOrCast:false,isInPiP:false,isFullscreen:false,isHorizontalFullscreen:false,forceLandscapeRotation:false,revealControls:noop,onScrub:noop,onTogglePlay:noop,onToggleMute:toggle,onVolumeSlider:noop,onSelectHlsAudioTrack:noop,onChangeQuality:noop,onTogglePiP:noop,onToggleLandscapeRotation:noop,onToggleFullscreen:full};
    act(()=>root.render(<PlayerTransportBar {...props}/>));
    click('Activar sonido');expect(toggle).toHaveBeenCalledTimes(1);
    click('Pantalla completa');expect(full).toHaveBeenCalledTimes(1);
    expect(host.querySelector('input[type=range]')?.getAttribute('aria-label')).toBe('Línea de tiempo');
    act(()=>root.render(<PlayerTransportBar {...props} showControls={false}/>));
    expect(host.querySelector('[data-player-transport-bar]')?.getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector('input[type=range]')?.tabIndex).toBe(-1);
  });
});
