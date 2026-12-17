#!/usr/bin/env python3
"""Exercise the currently deployed image in a temporary private container.

No Traefik changes, no published ports, no changes to the route map or gateway.
Only operator-approved routes, sequentially, with bounded reads. Not a decoder test.
"""
import argparse
import json
import re
import secrets
import subprocess
import sys

APP = "riffan-riffan-8hyrnl"
NETWORK = "dokploy-network"
WORKER = r"""
const {spawn}=require('node:child_process');
const {randomBytes,createHash,createCipheriv}=require('node:crypto');
const fs=require('node:fs');
const {setTimeout:sleep}=require('node:timers/promises');
const ROOT='http://127.0.0.1:3002';
const PREFIX='/api/turbostream/media/';
const key=randomBytes(32);
const input=JSON.parse(fs.readFileSync(0,'utf8'));
const env={...process.env,TURBOSTREAM_MODE:'on',TURBOSTREAM_EDGE_ENABLED:'0',
  TURBOSTREAM_TICKET_KEY:key.toString('hex'),TURBOSTREAM_ROUTES_JSON:JSON.stringify(input.routes),
  PUBLIC_BASE_URL:'',NODE_OPTIONS:'--max-old-space-size=192'};
delete env.TURBOSTREAM_PRIVATE_FILE;
function ticket(route){
  const path=route.gatewayPath;
  const id=createHash('sha256').update(route.sourceUrl+'\0'+path+'\0'+route.kind).digest('hex').slice(0,32);
  const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce);
  const body=Buffer.concat([cipher.update(JSON.stringify({id,path,exp:Date.now()+60_000,initial:true}),'utf8'),cipher.final()]);
  return Buffer.concat([nonce,cipher.getAuthTag(),body]).toString('base64url');
}
function local(ref,base=ROOT){
  const url=new URL(ref,base);
  if(url.origin!==ROOT||!url.pathname.startsWith(PREFIX)||url.username||url.password||url.hash)throw Error('non_ticket_resource');
  return url.href;
}
async function bounded(response,limit,manifest){
  const reader=response.body?.getReader();
  if(!reader)throw Error('empty_body');
  const chunks=[];let total=0;
  try{
    while(total<limit){
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.length;
      if(manifest&&total>limit)throw Error('manifest_too_large');
      chunks.push(Buffer.from(value.subarray(0,Math.max(0,limit-(total-value.length)))));
    }
    return Buffer.concat(chunks);
  }finally{await reader.cancel().catch(()=>{});}
}
async function check(route,index){
  const started=Date.now();
  let url=local(PREFIX+ticket(route));
  const hops=[];
  for(let stage=1;stage<=5;stage++){
    const t=Date.now();
    const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(12000),headers:{'Accept-Encoding':'identity'}});
    const ct=response.headers.get('content-type')||'';
    const routeHeader=(response.headers.get('x-riffan-media-route')||'').toLowerCase();
    const accelerated=routeHeader==='turbostream'||routeHeader==='turbostream-direct';
    const edge=response.headers.get('x-riffan-turbo-edge')==='1';
    const cache=response.headers.get('x-riffan-turbo-cache')||'none';
    const integrity=response.headers.get('x-riffan-turbo-integrity')||'none';
    const hop={stage,http:response.status,header_ms:Date.now()-t,route_mode:routeHeader||'legacy',accelerated,edge,cache,integrity};
    hops.push(hop);
    if(response.status===307){
      await response.body?.cancel();
      return {index,kind:route.kind,result:'legacy_fallback',hops};
    }
    if(!response.ok||!accelerated||!edge){
      await response.body?.cancel();
      return {index,kind:route.kind,result:'transport_failure',hops};
    }
    if(/mpegurl/i.test(ct)){
      const body=await bounded(response,512*1024+1,true);
      if(body.length>512*1024)throw Error('manifest_too_large');
      const text=body.toString('utf8');
      if(!text.startsWith('#EXTM3U'))throw Error('invalid_manifest');
      const next=text.split(/\r?\n/).find(l=>l.trim()&&!l.startsWith('#'));
      if(!next)throw Error('empty_playlist');
      url=local(next.trim(),url);
    }else{
      const data=await bounded(response,64*1024,false);
      hop.bytes=data.length;
      const isTs=data.length>=188&&data[0]===0x47&&(data.length<376||data[188]===0x47);
      const isMp4=data.length>=8&&['ftyp','styp','moof','sidx'].includes(data.subarray(4,8).toString('ascii'));
      const valid=route.kind==='vod-mp4'?isMp4:isTs||isMp4;
      return {index,kind:route.kind,result:valid?'media_bytes_ok':'unrecognized_media',elapsed_ms:Date.now()-started,hops};
    }
  }
  return {index,kind:route.kind,result:'too_many_levels',hops};
}
(async()=>{
  const entry=['/app/dist-server/server/turboEdgeServer.mjs','/app/dist-server/turboEdgeServer.mjs'].find(p=>fs.existsSync(p));
  if(!entry)throw Error('bundle_missing');
  const child=spawn(process.execPath,[entry],{env,stdio:['ignore','ignore','pipe']});
  let pendingLog='', reasons=[];
  const safeReason=/^\[TurboStream\] (Gateway HTTP [1-5][0-9]{2}|Gateway deadline|Gateway unavailable|Unsupported range|Unsupported manifest request|Unsupported master layout|Invalid HLS|Foreign HLS resource|Unsupported HLS variable|Unsupported encrypted or dynamic HLS|Unsupported URI attribute|Non-media gateway response|Corrupt media segment|Unexpected compression|Invalid range response|Truncated media transfer|Range not satisfiable|Missing media body|Empty manifest|Oversize manifest|Not MP4|Closed|Gateway transport failure) count \d+$/;
  child.stderr.setEncoding('utf8');
  child.stderr.on('data',chunk=>{
    pendingLog+=chunk;
    const lines=pendingLog.split(/\r?\n/);pendingLog=lines.pop().slice(-1024);
    for(const line of lines){const match=safeReason.exec(line);if(match&&reasons.length<32)reasons.push(match[1]);}
  });
  try{
    let ready=false;
    for(let i=0;i<30;i++){
      if(child.exitCode!==null)break;
      try{const r=await fetch(ROOT+'/health',{signal:AbortSignal.timeout(1000)});ready=r.ok;await r.body?.cancel();if(ready)break;}catch{}
      await sleep(250);
    }
    if(!ready)throw Error('edge_not_ready');
    const invalid=await fetch(ROOT+PREFIX+'invalid-test-ticket',{signal:AbortSignal.timeout(3000)});
    if(invalid.status!==404)throw Error('invalid_ticket_not_rejected');
    await invalid.body?.cancel();
    let passed=0;
    for(let i=0;i<input.routes.length;i++){
      try{
        reasons=[];
        const result=await check(input.routes[i],input.indexes[i]);
        await sleep(100);
        result.diagnostics=[...new Set(reasons)];
        console.log(JSON.stringify(result));
        if(result.result==='media_bytes_ok')passed++;
      }catch(e){console.log(JSON.stringify({index:input.indexes[i],result:'probe_error',type:e?.name||'Error'}));}
      await sleep(1000);
    }
    console.log(JSON.stringify({tested:input.routes.length,media_bytes_ok:passed,production_router_changed:false}));
    process.exitCode=passed===input.routes.length?0:2;
  }finally{child.kill('SIGTERM');}
})().catch(e=>{console.log(JSON.stringify({result:'preflight_failed',type:e?.name||'Error'}));process.exitCode=1;});
"""

def docker(*args):
    p = subprocess.run(["docker", *args], capture_output=True, timeout=15)
    if p.returncode:
        raise RuntimeError("Docker inspection failed")
    return p.stdout

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--indexes", default="1", help="1-based indexes in the private approved route map; 1 to 4 distinct indexes")
    args = parser.parse_args()
    indexes = list(dict.fromkeys(int(x.strip()) for x in args.indexes.split(",")))
    if not 1 <= len(indexes) <= 4 or min(indexes) < 1:
        raise ValueError("Choose 1 to 4 approved route indexes")
    ids = docker("ps", "-q", "--filter", "label=com.docker.swarm.service.name="+APP).decode().split()
    if len(ids) != 1:
        raise RuntimeError("Expected one running main application task")
    image = docker("inspect", "--format", "{{.Image}}", ids[0]).decode().strip()
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", image):
        raise RuntimeError("Unexpected image ID")
    doc = json.loads(docker("exec", ids[0], "cat", "/app/data/turbostream-private.json"))
    routes = doc["routes"]
    chosen = []
    for index in indexes:
        if index > len(routes):
            raise ValueError("Index outside approved map")
        route = routes[index-1]
        if route.get("audience") != "public-authorized" or route.get("kind") not in {"live-hls","vod-hls","live-ts","vod-mp4"}:
            raise ValueError("Unapproved or unsupported route")
        if not isinstance(route.get("gatewayPath"), str) or not route["gatewayPath"].startswith("/"):
            raise ValueError("Expected relative private gateway path")
        chosen.append(route)
    name = "riffan-turbo-preflight-"+secrets.token_hex(6)
    payload = json.dumps({"routes":chosen,"indexes":indexes}).encode()
    print("Private preflight using deployed image; approved indexes:", indexes, flush=True)
    try:
        # The private route map travels on stdin, not command line or Docker env.
        # No host volumes or exposed ports are needed.
        p = subprocess.run(["docker","run","--rm","-i","--name",name,"--network",NETWORK,
            "--memory","384m","--cpus","0.5","--pids-limit","64","--cap-drop","ALL",
            "--security-opt","no-new-privileges","--entrypoint","node",image,"-e",WORKER],
            input=payload,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=300)
        # Allowlist result fields; never echo unexpected process output.
        for line in p.stdout.splitlines():
            try:
                result=json.loads(line)
                if isinstance(result,dict) and ("result" in result or "tested" in result):
                    print(json.dumps(result),flush=True)
            except (ValueError,TypeError):
                continue
        return p.returncode
    finally:
        subprocess.run(["docker","rm","-f",name],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=15)

if __name__=="__main__":
    try:
        sys.exit(main())
    except Exception as e:
        print("Preflight stopped:",type(e).__name__,file=sys.stderr)
        sys.exit(1)
