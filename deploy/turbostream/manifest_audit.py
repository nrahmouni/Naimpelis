#!/usr/bin/env python3
"""Read-only comparison of playlist structure on the existing and private gateway paths.

No credentials or raw playlist content are printed. Only approved route indexes.
No external redirects, no public configuration changes. Run at low viewer usage.
"""
import argparse
import json
import subprocess
import sys

APP = "riffan-riffan-8hyrnl"
WORKER = r"""
const fs=require('node:fs');
const gateway='http://riffan-turbostream:8901';
const legacy='http://127.0.0.1:3000';
const map=JSON.parse(fs.readFileSync('/app/data/turbostream-private.json','utf8'));
const indexes=JSON.parse(process.argv[2]);
const safeMedia=/^\/(?:m3u-stream|live|movie|series|video|hls)\//;
const safeLegacy=/^\/api\/(?:hls-proxy|ts-proxy)(?:\/|$)/;
function classify(text){
  const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  let master=0,segments=0,unpaired=0,variants=0,uriCount=0,pending='';
  const resources=[];
  for(const line of lines){
    if(line.startsWith('#EXT-X-STREAM-INF:')){master++;pending='variant';}
    else if(line.startsWith('#EXTINF:')){segments++;pending='segment';}
    else if(!line.startsWith('#')){
      uriCount++;
      if(pending==='variant')variants++;
      else if(pending!=='segment')unpaired++;
      resources.push({value:line,type:pending||'unknown'});
      pending='';
    }
  }
  return {summary:{hls:lines[0]==='#EXTM3U',master_tags:master,variant_uris:variants,extinf_tags:segments,uri_count:uriCount,unpaired_uris:unpaired,dangling_tag:Boolean(pending),encrypted:lines.some(l=>/^#EXT-X-(?:SESSION-KEY|KEY):/.test(l)&&!/(?:^|[:,])METHOD=NONE(?:,|$)/i.test(l))},resources};
}
function destination(value,base,mode){
  try{
    const u=new URL(value,base);
    if(u.username||u.password||u.hash)return {type:'unsafe'};
    if(mode==='gateway'){
      if(u.origin!==gateway)return {type:'external'};
      if(/^\/cvs\//.test(u.pathname))return {type:'tuliprox_custom_error_video'};
      if(!safeMedia.test(u.pathname))return {type:'private_non_media_path'};
      if(/%(?:2f|5c|00|2e)/i.test(u.pathname))return {type:'encoded_path'};
      return {type:'allowed_gateway',url:u.href};
    }
    // Existing proxy can emit its public origin; remap only the known site.
    if(![legacy,'https://riffantv.duckdns.org'].includes(u.origin)||!safeLegacy.test(u.pathname))return {type:'non_legacy_path'};
    return {type:'allowed_legacy',url:legacy+u.pathname+u.search};
  }catch{return {type:'invalid_url'};}
}
async function inspect(url,mode){
  const started=Date.now();
  const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(9000),headers:{'Accept-Encoding':'identity'}});
  const result={http:response.status,header_ms:Date.now()-started};
  if(!response.ok){await response.body?.cancel();return {result};}
  const reader=response.body?.getReader();
  if(!reader)return {result:{...result,empty:true}};
  const chunks=[];let total=0;
  try{
    while(total<=524288){
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.length;
      if(total>524288)return {result:{...result,oversize:true}};
      chunks.push(Buffer.from(value));
    }
  }finally{await reader.cancel().catch(()=>{});}
  const parsed=classify(Buffer.concat(chunks).toString('utf8'));
  const types={};
  let next;
  for(const ref of parsed.resources){
    const dest=destination(ref.value,url,mode);
    types[dest.type]=(types[dest.type]||0)+1;
    if(!next&&ref.type==='variant'&&dest.url)next=dest.url;
  }
  return {result:{...result,...parsed.summary,resource_types:types},next};
}
(async()=>{
  for(const index of indexes){
    const route=map.routes[index-1];
    if(!route||route.audience!=='public-authorized'||!['live-hls','vod-hls'].includes(route.kind)){
      console.log(JSON.stringify({index,result:'not_approved_hls'}));continue;
    }
    const u=destination(route.gatewayPath,gateway,'gateway');
    if(!u.url){console.log(JSON.stringify({index,result:'invalid_gateway_entry'}));continue;}
    const source=legacy+'/api/hls-proxy?'+new URLSearchParams({url:route.sourceUrl,turbo_bypass:'1'});
    const output={index};
    for(const [mode,start] of [['legacy',source],['gateway',u.url]]){
      try{
        const entry=await inspect(start,mode);
        output[mode+'_entry']=entry.result;
        if(entry.next){
          const child=await inspect(entry.next,mode);
          output[mode+'_child']=child.result;
        }
      }catch(e){output[mode+'_error']=e.name;}
    }
    console.log(JSON.stringify(output));
  }
})().catch(e=>{console.log(JSON.stringify({result:'audit_failed',type:e.name}));process.exitCode=1;});
"""

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--indexes", default="1", help="1-based route indexes, maximum four")
    args = parser.parse_args()
    indexes = list(dict.fromkeys(int(s.strip()) for s in args.indexes.split(",")))
    if not 1 <= len(indexes) <= 4 or min(indexes) < 1:
        raise ValueError("Choose one to four route indexes")
    ids = subprocess.check_output(["docker","ps","-q","--filter","label=com.docker.swarm.service.name="+APP],timeout=10).decode().split()
    if len(ids) != 1:
        raise RuntimeError("Expected one main application task")
    p = subprocess.run(["docker","exec","-i",ids[0],"node","-",json.dumps(indexes)],
                       input=WORKER.encode(),stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=180)
    for line in p.stdout.splitlines():
        try:
            row=json.loads(line)
            if isinstance(row,dict) and ("index" in row or "result" in row):
                print(json.dumps(row),flush=True)
        except (ValueError,TypeError):
            continue
    return p.returncode

if __name__=="__main__":
    try:
        sys.exit(main())
    except Exception as e:
        print("Audit stopped:",type(e).__name__,file=sys.stderr)
        sys.exit(1)
