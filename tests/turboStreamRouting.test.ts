import { describe, expect, it } from 'vitest';
import { parseTurboRoutes, safeTurboPath, sealTurboTicket, openTurboTicket, rewriteTurboManifest, inspectTurboMediaPlaylist, isTurboHls } from '../server/services/turboStreamRouting';

const source='https://media.example.com/authorized.m3u8';
const gateway='/m3u-stream/live/test/placeholder/12.m3u8';
const sample={sourceUrl:source,gatewayPath:gateway,kind:'live-hls',audience:'public-authorized'};
const key=Buffer.alloc(32,7);
describe('TurboStream approved media routing',()=>{
  it('uses exact authorized source identities, all four supported formats, and no default route',()=>{
    const entries=[sample,...['vod-hls','vod-mp4','live-ts'].map((kind,i)=>({...sample,sourceUrl:'https://media.example.com/'+i,kind}))];
    const routes=parseTurboRoutes(JSON.stringify(entries));
    expect(routes.size).toBe(4);
    expect(isTurboHls(routes.get(source)!)).toBe(true);
    expect(isTurboHls(routes.get('https://media.example.com/1')!)).toBe(false);
    expect(routes.get(source+'?different=1')).toBeUndefined();
    expect(parseTurboRoutes('').size).toBe(0);
    expect(parseTurboRoutes(JSON.stringify([{...sample,audience:'private'}])).size).toBe(0);
  });
  it('never forwards administrative, external or ambiguous encoded paths',()=>{
    for(const bad of ['http://example.com/hls/a','//example.com/hls/a','/api/v1/config','/get.php?token=x','/hls/a%2fb','/hls/a%5cb','/hls/%00','/cvs/a%2fb','http://user:pass@riffan-turbostream:8901/hls/a']){
      expect(safeTurboPath(bad)).toBeNull();
    }
    expect(safeTurboPath('/hls/shared/live/example/index.m3u8')).not.toBeNull();
    expect(safeTurboPath('http://riffan-turbostream:8901/cvs/tok/live/seg1.ts')).toBe('/cvs/tok/live/seg1.ts');
    expect(parseTurboRoutes(JSON.stringify([{...sample,gatewayPath:'/api/v1/config'}])).size).toBe(0);
    expect(parseTurboRoutes(JSON.stringify([{...sample,gatewayPath:'/hls/transient/index.m3u8'}])).size).toBe(0);
    expect(parseTurboRoutes(JSON.stringify([{...sample,gatewayPath:'/cvs/transient/seg1.ts'}])).size).toBe(0);
  });
  it('keeps gateway paths confidential, rejects forged and expired tickets',()=>{
    const route=parseTurboRoutes(JSON.stringify([sample])).get(source)!;
    const raw=sealTurboTicket(key,route,gateway,1000);
    expect(raw).not.toContain('placeholder');
    expect(openTurboTicket(key,raw,2000)?.path).toBe(gateway);
    const tampered=(raw[0]==='A'?'B':'A')+raw.slice(1);
    expect(openTurboTicket(key,tampered,2000)).toBeNull();
    expect(openTurboTicket(Buffer.alloc(32,1),raw,2000)).toBeNull();
    expect(openTurboTicket(key,raw,1000+8*60*60_000)).toBeNull();
  });
  it('authenticates the entry handoff flag independently of child media tickets',()=>{
    const route=parseTurboRoutes(JSON.stringify([sample])).get(source)!;
    expect(openTurboTicket(key,sealTurboTicket(key,route,gateway,1000,true),2000)?.initial).toBe(true);
    expect(openTurboTicket(key,sealTurboTicket(key,route,gateway,1000),2000)?.initial).toBe(false);
  });
  it('rewrites nested manifests and URI attributes without leaking private gateway URLs',()=>{
    const text='#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,URI="/hls/a/audio.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=200000\nhttp://riffan-turbostream:8901/hls/a/index.m3u8\n';
    const paths:string[]=[];
    const result=rewriteTurboManifest(text,gateway,path=>{paths.push(path);return '/api/turbostream/media/ticket'+paths.length});
    expect(paths).toEqual(['/hls/a/audio.m3u8','/hls/a/index.m3u8']);
    expect(result).not.toContain('riffan-turbostream');
    expect(result).toContain('URI="/api/turbostream/media/ticket1"');
    expect(result).toContain('/api/turbostream/media/ticket2');
  });
  it('validates and rewrites Tuliprox /cvs/ HLS media segments without leaking gateway URLs',()=>{
    const childPath='/hls/shared/token/index.m3u8';
    const media='#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:6\n#EXTINF:6.0,\nhttp://riffan-turbostream:8901/cvs/tok/a/b/seg1.ts\n#EXTINF:6.0,\nhttp://riffan-turbostream:8901/cvs/tok/a/b/seg2.ts\n';
    const summary=inspectTurboMediaPlaylist(media,childPath);
    expect(summary.valid).toBe(true);
    expect(summary.segmentCount).toBe(2);
    expect(summary.firstSegmentPath).toBe('/cvs/tok/a/b/seg1.ts');
    const paths:string[]=[];
    const rewritten=rewriteTurboManifest(media,childPath,p=>{paths.push(p);return '/api/turbostream/media/seg'+paths.length;});
    expect(paths).toEqual(['/cvs/tok/a/b/seg1.ts','/cvs/tok/a/b/seg2.ts']);
    expect(rewritten).not.toContain('riffan-turbostream');
    expect(rewritten).not.toContain('/cvs/');
  });
  it('rejects unsupported encrypted streams and external resources',()=>{
    for(const text of ['#EXTM3U\nhttps://other.example/stream.ts','#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="/hls/a/key"','#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="/hls/a/key"','#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,URI=/hls/a/stream.m3u8','#EXTM3U\n#EXT-X-CONTENT-STEERING:SERVER-URI="/hls/a/steering"']){
      expect(()=>rewriteTurboManifest(text,gateway,p=>p)).toThrow();
    }
  });
});