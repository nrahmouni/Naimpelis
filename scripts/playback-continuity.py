"""Offline Chromium smoke test. Requires FFmpeg, Python Playwright and npm ci."""
import asyncio
import os
from pathlib import Path
import subprocess
import tempfile
import time
from playwright.async_api import async_playwright

# Exercise the exact presentation decision alongside the production hooks,
# without loading the signed-in catalogue or contacting third parties.
src = Path('src/components/player/PlayerViewportContent.tsx').read_text()
section = src[src.index('  const isNativePlayable ='):src.index('  const liveTitle =')]
fixture = """
import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {useLivePresentationGate} from './src/components/player/useLivePresentationGate';
import {useHlsPlaybackEngine} from './src/components/player/useHlsPlaybackEngine';
import {usePlayerVideoCallbacks} from './src/components/player/usePlayerVideoCallbacks';
const noop=()=>{};
window.historyLog=[];
function App(){
 const videoRef=useRef(null), hlsRef=useRef(null);
 const [wait,set]=useState(false), [error,setError]=useState(null);
 const [title,rename]=useState('fixture');
 const p={videoRef,hlsRef,lang:'es',userMuted:true,playbackSpeed:1,syncOffsetMs:0,activeSubId:'off',
 videoState:{mode:location.search.includes('direct')?'direct':'hls',
 url:location.search.includes('direct')?'/api/providers/vod/fixture.mp4':'/movie.m3u8',title,isLive:location.search.includes('live'),isPlaying:true,
 seriesMeta:location.search.includes('episode')?{episode:8,season:1}:undefined,tracks:[],activeTrackIndex:0},
 isExtracting:false,isBuffering:wait,streamError:error,
 streamLoadStartRef:useRef(0),rebufferCountRef:useRef(0),qoeStartupSentForUrlRef:useRef(''),
 isApplyingRemoteRef:useRef(false),smoothDriftTimerRef:useRef(null),bufferingDelayTimerRef:useRef(null),
 controlsTimeoutRef:useRef(null),lastProgressEmitRef:useRef(0),showControlsRef:useRef(false),
 autoNextTriggeredUrlRef:useRef(''),latestCurrentTimeRef:useRef(0),
 setStreamError:setError,setIsBuffering:set,clearBufferingIndicator:()=>set(false),
 setQualityLevels:noop,setSelectedQuality:noop,setStreamRefreshPhase:noop,setAutoActiveHeight:noop,
 setHlsAudioTracks:noop,setSelectedHlsAudioTrack:noop,setActiveHudMenu:noop,setIsMuted:noop,setVolume:noop,
 setShowControls:noop,setLocalPlaying:noop,scheduleHideControls:noop,showTransientToast:noop,setDuration:noop,setCurrentTime:noop};
 useHlsPlaybackEngine(p);
 const {onLoadedMetadata,onWaiting,onStalled,onPlaying,onEnded,onPause,onTimeUpdate}=usePlayerVideoCallbacks(p);
"""+section+"""
 window.signal=set;window.rename=rename;window.engine=hlsRef;
 useEffect(()=>{window.historyLog.push([liveConnecting,error,videoRef.current.currentTime])},[liveConnecting,error]);
 return <video {...{onLoadedMetadata,onWaiting,onStalled,onPlaying,onEnded,onPause,onTimeUpdate}}
 data-loading={String(liveConnecting)} ref={videoRef} muted playsInline/>;
}
window.started=performance.now();
createRoot(document.querySelector('main')).render(<App/>);
"""

async def run(root):
    live_seconds = max(7, int(os.getenv('LIVE_SECONDS', '7')))
    subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','testsrc2=size=320x180:rate=24',
                    '-t','16','-c:v','libx264','-preset','ultrafast','-g','48','-sc_threshold','0',
                    '-hls_time','2','-hls_list_size','0',str(root/'movie.m3u8')],check=True)
    subprocess.run(['ffmpeg','-loglevel','error','-i',str(root/'movie.m3u8'),'-c','copy',
                    '-movflags','+faststart',str(root/'fixture.mp4')],check=True)
    if live_seconds > 7:
        subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','testsrc2=size=160x90:rate=12',
                        '-t',str(live_seconds + 20),'-c:v','libx264','-preset','ultrafast','-g','24','-sc_threshold','0',
                        '-hls_time','2','-hls_list_size','0',str(root/'live.m3u8')],check=True)
    subprocess.run(['node_modules/.bin/esbuild','--loader=tsx','--bundle','--platform=browser',
                    '--define:process.env.NODE_ENV="production"','--define:import.meta.env={}',
                    '--outfile='+str(root/'fixture.js')],input=fixture,text=True,check=True)
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
                                         args=['--autoplay-policy=no-user-gesture-required'])
        async def check(kind,mobile):
            pg=await browser.new_page(is_mobile=mobile,viewport={'width':390 if mobile else 1440,'height':844 if mobile else 900})
            errors=[]
            pg.on('pageerror',lambda e: errors.append(str(e)[:150]))
            requests=[]
            start=time.monotonic()
            async def route(r):
                path=r.request.url.split('?')[0].removeprefix('http://localhost/')
                if path=='': return await r.fulfill(body='<main></main><script src="/fixture.js"></script>',content_type='text/html')
                if path=='fixture.js': return await r.fulfill(path=root/path,content_type='text/javascript')
                if path=='api/providers/vod/fixture.mp4':
                    requests.append(r.request.url)
                    content=(root/'fixture.mp4').read_bytes()
                    offset=int(r.request.headers.get('range','bytes=0-').split('=')[1].split('-')[0])
                    return await r.fulfill(status=206,body=content[offset:],content_type='video/mp4',
                        headers={'Accept-Ranges':'bytes','Content-Range':f'bytes {offset}-{len(content)-1}/{len(content)}'})
                if path=='movie.m3u8':
                    requests.append(path)
                    if kind=='offline': return await r.fulfill(status=404)
                    if kind in ('startup','live-startup') and requests.count(path)<=(3 if kind=='startup' else 2):
                        return await r.fulfill(status=503)
                    body=(root/path).read_text()
                    if kind=='live-startup': body=body.replace('#EXT-X-ENDLIST','')
                    if kind=='live':
                        if requests.count(path)==2: return await r.fulfill(status=503)
                        if live_seconds > 7:
                            first=int((time.monotonic()-start)//2)
                            lines=(root/'live.m3u8').read_text().splitlines()
                            body='\n'.join(lines[:3]+['#EXT-X-MEDIA-SEQUENCE:'+str(first)]+lines[4+2*first:20+2*first])+'\n'
                        else:
                            body=body.replace('#EXT-X-ENDLIST','')
                    return await r.fulfill(body=body,content_type='application/vnd.apple.mpegurl')
                if path.startswith(('movie','live')) and path.endswith('.ts') and Path(path).name==path:
                    requests.append(path)
                    if kind=='episode' and path=='movie4.ts' and requests.count(path)==1:
                        return await r.fulfill(status=503)
                    return await r.fulfill(path=root/path,content_type='video/mp2t')
                return await r.fulfill(status=204)
            await pg.route('**/*',route)
            await pg.goto('http://localhost/?'+kind)
            result=await pg.evaluate("""async ([kind,seconds])=>{
              const delay=ms=>new Promise(r=>setTimeout(r,ms));
              while(!document.querySelector('video') && performance.now()-started<2500) await delay(50);
              const v=document.querySelector('video'); if(!v)return {missing:true};
              let ttff=null,waiting=0,stalledMs=0,resumeError=null;
              v.addEventListener('waiting',()=>{if(ttff&&!v.seeking&&!waiting)waiting=performance.now()});
              v.addEventListener('playing',()=>{if(waiting)stalledMs+=performance.now()-waiting;waiting=0});
              v.requestVideoFrameCallback(()=>ttff=performance.now()-started);
              if(kind.endsWith('startup')){
                while(!ttff && performance.now()-started<7500) await delay(50);
                await delay(1000);
              } else await delay(3000);
              const h=engine.current,before=v.currentTime,index=historyLog.length;
              window.rename('score updated');window.signal(true);v.dispatchEvent(new Event('stalled'));
              await delay(600);const after=v.currentTime;window.signal(false);
              if(kind==='direct'){
                v.currentTime=8;
                await delay(700);
                const at=v.currentTime;
                v.dispatchEvent(new Event('error'));
                await delay(700);
                return {ttff,at,offset:new URL(v.src).searchParams.get('t'),advancing:v.currentTime>0};
              }
              if(kind==='live'){
                const at=v.currentTime;
                Object.defineProperty(v,'buffered',{configurable:true,value:{length:2,start:i=>i?at+2:0,end:i=>at+(i?4:1)}});
                h.trigger('hlsError',{type:'mediaError',details:'bufferStalledError',fatal:false,error:new Error('fixture')});
                delete v.buffered;
                if(Math.abs(v.currentTime-at)>0.1) throw Error('Skipped playable media');
              }
              if(kind==='episode'){
                v.pause();await delay(400);v.currentTime=6.125;await delay(500);await Promise.race([v.play(),delay(2000)]);
              }
              if(kind==='recovery'){
                const at=v.currentTime;
                h.trigger('hlsError',{type:'mediaError',details:'bufferAppendError',fatal:true,error:new Error('fixture')});
                await delay(1200);resumeError=Math.abs(v.currentTime-at);
              }
              while(['episode','movie','recovery'].includes(kind) && !v.ended && performance.now()-started<23000)await delay(250);
              if(kind==='live')await delay(seconds*1000-3600);
              return {ttff,stalledMs,resumeError,before,after,end:v.currentTime,ended:v.ended,same:!!h&&engine.current===h,
                history:historyLog,reset:historyLog.slice(index).some(([loading,error])=>loading||error)}
            }""",[kind,live_seconds])
            print(kind,mobile,result,errors,len(requests),flush=True)
            await pg.close()
            if kind=='direct':
                assert not errors and result['ttff'] and result['advancing'] and result['offset']
                assert abs(float(result['offset'])-result['at']) < 1
                return
            if kind=='offline':
                assert not errors and requests==['movie.m3u8'] and any(row[1] for row in result['history'])
                return
            assert not errors and result.get('ttff') and result['same'] and not result['reset']
            assert 0.3 < result['after']-result['before'] < 1.1
            if kind=='live': assert requests.count('movie.m3u8')>=3 and result['end']>result['after']+live_seconds-5
            elif kind=='live-startup': assert requests.count('movie.m3u8')>=3
            elif kind=='startup': assert requests.count('movie.m3u8')==4
            else: assert result['ended'] and requests.count('movie.m3u8')==1
            if kind=='recovery': assert result['resumeError']<2
            if kind=='episode': assert requests.count('movie4.ts')>=2
        results=await asyncio.gather(*(check(k,m) for k in ['live','movie','episode','recovery','startup','live-startup','offline','direct'] for m in [True,False]),return_exceptions=True)
        await browser.close()
        for result in results:
            if isinstance(result,Exception): raise result

with tempfile.TemporaryDirectory() as directory:
    asyncio.run(run(Path(directory)))
