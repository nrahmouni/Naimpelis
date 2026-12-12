import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const source=readFileSync(new URL('../public/tv/tv-player-core.js', import.meta.url),'utf8');
const loader=source.slice(source.indexOf('var ytApiCallbacksQueue'),source.indexOf('var tvNativeHlsAttemptActive'));
function fixture(){
  const loads:string[]=[], errors:string[]=[],timers=new Map<number,()=>void>();let next=0, playerOptions:any, script:any;
  const player={loadVideoById:(v:{videoId:string})=>loads.push(v.videoId),pauseVideo(){},stopVideo(){},setVolume(){}};
  const context:any={window:{},document:{getElementById:()=>script,createElement:()=>({}),head:{appendChild:(tag:any)=>{script=tag;tag.parentNode={removeChild(){script=null;}};}}},setTimeout:(fn:()=>void)=>{timers.set(++next,fn);return next;},clearTimeout:(id:number)=>timers.delete(id),currentMode:'youtube',currentUrl:'A',currentVolume:1,ytPlayer:null,ytReady:false,standbyOverlay:{style:{}},hudTitle:{textContent:'Title'},tvT:(x:string)=>x,showStandbyError:()=>errors.push('standby'),triggerPlaybackFailover:()=>errors.push('failover')};
  runInNewContext(loader,context);
  const apiReady=()=>{context.window.YT={Player:function(_id:string,options:any){playerOptions=options;return player;}};context.window.onYouTubeIframeAPIReady();};
  return {context,loads,errors,timers,apiReady,ready:()=>playerOptions.events.onReady({target:player})};
}
describe('TV asynchronous playback transitions',()=>{
  it('only loads the latest request when the API becomes ready',()=>{
    const f=fixture();f.context.loadYouTubeVideo('A',0,true);
    f.context.currentUrl='B';f.context.loadYouTubeVideo('B',20,true);f.apiReady();f.ready();
    expect(f.loads).toEqual(['B']);expect(f.errors).toEqual([]);
  });
  it('does not start a pending YouTube player after switching to direct playback',()=>{
    const f=fixture();f.context.loadYouTubeVideo('A',0,true);f.context.currentMode='direct';f.apiReady();
    expect(f.loads).toEqual([]);expect(f.errors).toEqual([]);
  });
  it('reports an API timeout only for the current video',()=>{
    const f=fixture();f.context.loadYouTubeVideo('A',0,true);
    const cb=[...f.timers.values()][0];cb();
    expect(f.errors).toEqual(['standby']);
  });
});
