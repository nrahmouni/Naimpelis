import { afterEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

vi.mock('../server/routes/proxies/proxyUtils.ts',()=>({
  getOrCreateRequestId:()=> 'synthetic-test',
  applyProxyCorsHeaders:()=>{},
}));

const source='https://media.example.com/test.m3u8';
const entry='/m3u-stream/live/test/placeholder/12.m3u8';
const child='/hls/shared/live/test/lease/manifest.m3u8';
const segment='/hls/shared/live/test/lease/segment.ts';
const master='#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=200000\n'+child+'\n';
const media='#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2,\n'+segment+'\n';
const bad='#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2,\n/error/fallback.ts\n';
const packet=Buffer.alloc(188,0);packet[0]=0x47;
const realFetch=globalThis.fetch;
let server:Server|undefined;

async function harness(timeline:string, kind:'live-hls'|'live-ts'|'vod-mp4'='live-hls'){
  const format=kind==='live-hls'?'hls':'binary';
  const entryPath=kind==='live-hls'?entry:kind==='vod-mp4'?'/movie/test/placeholder/12.mp4':'/live/test/placeholder/12.ts';
  vi.resetModules();
  vi.stubEnv('TURBOSTREAM_MODE','on');
  vi.stubEnv('TURBOSTREAM_EDGE_ENABLED','1');
  vi.stubEnv('TURBOSTREAM_TICKET_KEY','07'.repeat(32));
  vi.stubEnv('TURBOSTREAM_ROUTES_JSON',JSON.stringify([{sourceUrl:source,gatewayPath:entryPath,kind,audience:'public-authorized'}]));
  vi.stubEnv('PUBLIC_BASE_URL','');
  const upstream=vi.fn(async (input:string|URL|Request,init?:RequestInit)=>{
    const u=new URL(String(input));
    if(u.origin!=='http://riffan-turbostream:8901')throw new Error('Unexpected origin');
    if(u.pathname===entryPath){
      if(kind==='live-hls')return new Response(master,{headers:{'content-type':'application/vnd.apple.mpegurl'}});
      if(kind==='live-ts')return new Response(new Uint8Array(packet),{headers:{'content-type':'video/mp2t'}});
      const bytes=new Uint8Array([0,0,0,16,102,116,121,112,0,1,2,3,4,5,6,7]);
      const range=new Headers(init?.headers).get('range');
      if(range==='bytes=4-7')return new Response(bytes.slice(4,8),{status:206,headers:{'content-type':'video/mp4','content-range':'bytes 4-7/16','content-length':'4','accept-ranges':'bytes'}});
      return new Response(bytes,{headers:{'content-type':'video/mp4','content-length':'16','accept-ranges':'bytes'}});
    }
    if(u.pathname===child)return new Response(timeline,{headers:{'content-type':'application/vnd.apple.mpegurl'}});
    if(u.pathname===segment)return new Response(new Uint8Array(packet),{headers:{'content-type':'video/mp2t'}});
    return new Response('',{status:404});
  });
  vi.stubGlobal('fetch',upstream);
  const {tryTurboStream,handleTurboMedia}=await import('../server/routes/proxies/turboStreamProxy.ts');
  const app=express();
  app.get(['/api/hls-proxy','/api/ts-proxy/segment.m4s','/api/ts-proxy/segment.ts'],async(req,res)=>{
    if(!await tryTurboStream(req,res,String(req.query.url),format,false)){
      res.setHeader('X-Test-Legacy','1');res.send('legacy');
    }
  });
  app.get('/api/turbostream/media/:ticket',handleTurboMedia);
  app.head('/api/turbostream/media/:ticket',handleTurboMedia);
  server=await new Promise<Server>(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
  const base='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  const startUrl=base+(format==='hls'?'/api/hls-proxy':'/api/ts-proxy/segment.m4s')+'?'+new URLSearchParams({url:source});
  return {base,upstream,start:(init?:RequestInit)=>realFetch(startUrl,init),manual:()=>realFetch(startUrl,{redirect:'manual'})};
}
afterEach(async()=>{
  if(server){server.closeAllConnections();await new Promise<void>(resolve=>server!.close(()=>resolve()));server=undefined;}
  vi.unstubAllGlobals();vi.unstubAllEnvs();
});

describe('TurboStream isolated HTTP integration (synthetic licensed fixtures)',()=>{
  it('delivers master, media playlist and real TS bytes using sealed URLs',async()=>{
    const h=await harness(media);
    const r=await h.start();
    expect(r.status).toBe(200);
    expect(r.headers.get('x-riffan-media-route')).toBe('turbostream');
    const masterBody=await r.text();
    expect(masterBody).not.toContain('placeholder');
    const next=masterBody.split('\n').find(l=>l.trim()&&!l.startsWith('#'))!;
    const m=await realFetch(new URL(next,h.base));
    expect(m.status).toBe(200);
    const nextSegment=(await m.text()).split('\n').find(l=>l.trim()&&!l.startsWith('#'))!;
    const s=await realFetch(new URL(nextSegment,h.base));
    expect(s.status).toBe(200);
    expect(Buffer.from(await s.arrayBuffer())).toEqual(packet);
    expect(h.upstream.mock.calls.length).toBeGreaterThanOrEqual(4);
  });
  it('accepts Range: bytes=0- and HEAD on ticketed HLS manifests without falling back to legacy',async()=>{
    const h=await harness(media);
    const r=await h.start({headers:{Range:'bytes=0-'}});
    expect(r.status).toBe(200);
    expect(r.headers.get('x-riffan-media-route')).toBe('turbostream');
    expect(r.headers.get('accept-ranges')).toBe('none');
    const masterBody=await r.text();
    expect(masterBody).toContain('#EXTM3U');

    const manual=await h.manual();
    expect(manual.status).toBe(307);
    const ticketUrl=new URL(manual.headers.get('location')!,h.base);
    const headMaster=await realFetch(ticketUrl,{method:'HEAD'});
    expect(headMaster.status).toBe(200);
    expect(headMaster.headers.get('x-riffan-media-route')).toBe('turbostream');
    expect(headMaster.headers.get('x-riffan-turbo-cache')).toBe('hit');
    expect(Number(headMaster.headers.get('content-length'))).toBeGreaterThan(0);

    const next=masterBody.split('\n').find(l=>l.trim()&&!l.startsWith('#'))!;
    const childRange=await realFetch(new URL(next,h.base),{headers:{Range:'bytes=0-'}});
    expect(childRange.status).toBe(200);
    expect(childRange.headers.get('x-riffan-media-route')).toBe('turbostream');

    const midRange=await realFetch(new URL(next,h.base),{headers:{Range:'bytes=500-'}});
    expect(midRange.status).toBe(502);
  });
  it('falls back before sending a master if the child has an unsupported resource',async()=>{
    const h=await harness(bad);
    const r=await h.start();
    expect(r.status).toBe(200);
    expect(r.headers.get('x-test-legacy')).toBe('1');
    expect(await r.text()).toBe('legacy');
    expect(h.upstream.mock.calls.some(([u])=>String(u).includes('/error/'))).toBe(false);
  });
  it('streams MPEG-TS bytes without treating binary media as a manifest',async()=>{
    const h=await harness('', 'live-ts');
    const r=await h.start();
    expect(r.status).toBe(200);
    expect(r.headers.get('x-riffan-media-route')).toBe('turbostream');
    expect(Buffer.from(await r.arrayBuffer())).toEqual(packet);
  });
  it('preserves MP4 single-range requests and the partial response metadata',async()=>{
    const h=await harness('', 'vod-mp4');
    const r=await h.start({headers:{Range:'bytes=4-7'}});
    expect(r.status).toBe(206);
    expect(r.headers.get('x-riffan-media-route')).toBe('turbostream');
    expect(r.headers.get('content-range')).toBe('bytes 4-7/16');
    expect(r.headers.get('accept-ranges')).toBe('bytes');
    expect(Buffer.from(await r.arrayBuffer()).toString('ascii')).toBe('ftyp');
  });
  it('refuses a multi-range request instead of issuing an unsupported gateway request',async()=>{
    const h=await harness('', 'vod-mp4');
    const r=await h.start({headers:{Range:'bytes=0-1,4-7'}});
    expect(r.headers.get('x-test-legacy')).toBe('1');
    expect(h.upstream).not.toHaveBeenCalled();
  });
  it('does not contact upstream for a forged media ticket',async()=>{
    const h=await harness(media);
    const r=await realFetch(h.base+'/api/turbostream/media/invalid-ticket');
    expect(r.status).toBe(404);
    expect(h.upstream).not.toHaveBeenCalled();
  });
  it('routes preferDirect HLS manifests directly and handles Range: bytes=0- and HEAD cleanly',async()=>{
    vi.resetModules();
    vi.stubEnv('TURBOSTREAM_MODE','on');
    vi.stubEnv('TURBOSTREAM_EDGE_ENABLED','1');
    vi.stubEnv('TURBOSTREAM_DIRECT_EDGE_ENABLED','1');
    vi.stubEnv('TURBOSTREAM_TICKET_KEY','07'.repeat(32));
    const directMasterUrl='https://93.184.216.34/direct-live.m3u8';
    const directChildUrl='https://93.184.216.34/direct-child.m3u8';
    vi.stubEnv('TURBOSTREAM_ROUTES_JSON',JSON.stringify([
      {sourceUrl:directMasterUrl,gatewayPath:'/m3u-stream/live/u/p/direct.m3u8',kind:'live-hls',audience:'public-authorized',preferDirect:true}
    ]));
    vi.stubEnv('PUBLIC_BASE_URL','');
    const directUpstream=vi.fn(async(input:string|URL|Request)=>{
      const u=new URL(String(input));
      if(u.origin==='http://riffan-turbostream:8901')throw new Error('Should not hit Tuliprox when preferDirect=true');
      if(u.href===directMasterUrl){
        return new Response('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=900000\n'+directChildUrl+'\n',{headers:{'content-type':'application/vnd.apple.mpegurl'}});
      }
      if(u.href===directChildUrl){
        return new Response('#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4,\nhttps://93.184.216.34/seg0.ts\n',{headers:{'content-type':'application/vnd.apple.mpegurl'}});
      }
      return new Response(new Uint8Array(packet),{headers:{'content-type':'video/mp2t'}});
    });
    vi.stubGlobal('fetch',directUpstream);
    const {tryTurboStream,handleTurboMedia}=await import('../server/routes/proxies/turboStreamProxy.ts');
    const app=express();
    app.get('/api/hls-proxy',async(req,res)=>{
      if(!await tryTurboStream(req,res,String(req.query.url),'hls',false)){
        res.setHeader('X-Test-Legacy','1');res.send('legacy');
      }
    });
    app.get('/api/turbostream/media/:ticket',handleTurboMedia);
    app.head('/api/turbostream/media/:ticket',handleTurboMedia);
    server=await new Promise<Server>(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
    const base='http://127.0.0.1:'+(server.address() as AddressInfo).port;
    const startUrl=base+'/api/hls-proxy?'+new URLSearchParams({url:directMasterUrl});

    const r=await realFetch(startUrl,{headers:{Range:'bytes=0-'}});
    expect(r.status).toBe(200);
    expect(r.headers.get('x-riffan-media-route')).toBe('turbostream-direct');
    expect(r.headers.get('accept-ranges')).toBe('none');
    const masterBody=await r.text();
    expect(masterBody).toContain('#EXTM3U');

    const childUrl=new URL(masterBody.split('\n').find(l=>l.trim()&&!l.startsWith('#'))!,base);
    const childHead=await realFetch(childUrl,{method:'HEAD'});
    expect(childHead.status).toBe(200);
    expect(childHead.headers.get('x-riffan-media-route')).toBe('turbostream-direct');
    expect(Number(childHead.headers.get('content-length'))).toBeGreaterThan(0);

    const childRange=await realFetch(childUrl,{headers:{Range:'bytes=0-'}});
    expect(childRange.status).toBe(200);
    expect(childRange.headers.get('x-riffan-turbo-cache')).toBe('hit');
    expect(await childRange.text()).toContain('#EXTM3U');
  });
});
