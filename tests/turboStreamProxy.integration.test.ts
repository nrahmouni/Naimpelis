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

async function harness(timeline:string){
  vi.resetModules();
  vi.stubEnv('TURBOSTREAM_MODE','on');
  vi.stubEnv('TURBOSTREAM_EDGE_ENABLED','1');
  vi.stubEnv('TURBOSTREAM_TICKET_KEY','07'.repeat(32));
  vi.stubEnv('TURBOSTREAM_ROUTES_JSON',JSON.stringify([{sourceUrl:source,gatewayPath:entry,kind:'live-hls',audience:'public-authorized'}]));
  vi.stubEnv('PUBLIC_BASE_URL','');
  const upstream=vi.fn(async (input:string|URL|Request)=>{
    const u=new URL(String(input));
    if(u.origin!=='http://riffan-turbostream:8901')throw new Error('Unexpected origin');
    if(u.pathname===entry)return new Response(master,{headers:{'content-type':'application/vnd.apple.mpegurl'}});
    if(u.pathname===child)return new Response(timeline,{headers:{'content-type':'application/vnd.apple.mpegurl'}});
    if(u.pathname===segment)return new Response(new Uint8Array(packet),{headers:{'content-type':'video/mp2t'}});
    return new Response('',{status:404});
  });
  vi.stubGlobal('fetch',upstream);
  const {tryTurboStream,handleTurboMedia}=await import('../server/routes/proxies/turboStreamProxy.ts');
  const app=express();
  app.get('/api/hls-proxy',async(req,res)=>{
    if(!await tryTurboStream(req,res,String(req.query.url),'hls',false)){
      res.setHeader('X-Test-Legacy','1');res.send('legacy');
    }
  });
  app.get('/api/turbostream/media/:ticket',handleTurboMedia);
  server=await new Promise<Server>(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
  const base='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  return {base,upstream,start:()=>realFetch(base+'/api/hls-proxy?'+new URLSearchParams({url:source})),manual:()=>realFetch(base+'/api/hls-proxy?'+new URLSearchParams({url:source}),{redirect:'manual'})};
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
  it('falls back before sending a master if the child has an unsupported resource',async()=>{
    const h=await harness(bad);
    const r=await h.start();
    expect(r.status).toBe(200);
    expect(r.headers.get('x-test-legacy')).toBe('1');
    expect(await r.text()).toBe('legacy');
    expect(h.upstream.mock.calls.some(([u])=>String(u).includes('/error/'))).toBe(false);
  });
  it('does not contact upstream for a forged media ticket',async()=>{
    const h=await harness(media);
    const r=await realFetch(h.base+'/api/turbostream/media/invalid-ticket');
    expect(r.status).toBe(404);
    expect(h.upstream).not.toHaveBeenCalled();
  });
});
