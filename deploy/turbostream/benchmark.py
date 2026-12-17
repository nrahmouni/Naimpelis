#!/usr/bin/env python3
"""Compare authorized HLS playback through Riffan's existing and accelerated routes.
Runs on the VPS, no mutations, no secrets/URLs printed. Not a decoder/TTFF benchmark.
"""
import argparse
import json
import re
import statistics
import subprocess
import sys
import time
from urllib.parse import urljoin, urlsplit, urlencode
from urllib.error import HTTPError
from urllib.request import build_opener, ProxyHandler, HTTPRedirectHandler, Request

HOST="https://riffantv.duckdns.org"
SERVICE="riffan-riffan-8hyrnl"
MAX_MANIFEST=512*1024
MAX_VIDEO=4*1024*1024

def docker(*args):
    p=subprocess.run(["docker",*args],capture_output=True,check=False)
    if p.returncode:raise RuntimeError("Docker read failed")
    return p.stdout

def same_origin(url):
    p=urlsplit(url)
    return p.scheme=="https" and p.netloc==urlsplit(HOST).netloc and not p.fragment

class LocalRedirect(HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        if not same_origin(newurl):raise RuntimeError("External redirect refused")
        return super().redirect_request(req,fp,code,msg,headers,newurl)

opener=build_opener(ProxyHandler({}),LocalRedirect())

def fetch(url):
    if not same_origin(url):raise RuntimeError("Non-Riffan resource")
    t=time.monotonic()
    with opener.open(Request(url,headers={"Accept-Encoding":"identity","User-Agent":"Riffan-Authorized-Benchmark/1"}),timeout=10) as r:
        head=time.monotonic()
        first=r.read(1)
        first_t=time.monotonic()
        cap=MAX_MANIFEST if first==b"#" else MAX_VIDEO
        data=first+r.read(cap-1 if first!=b"#" else cap)
        elapsed=time.monotonic()-t
        if not data:raise RuntimeError("Empty resource")
        if first==b"#" and len(data)>MAX_MANIFEST:raise RuntimeError("Manifest too large")
        route_hdr=(r.headers.get("X-Riffan-Media-Route") or "").lower()
        return data,{"headers":round((head-t)*1000),"first":round((first_t-t)*1000),"read":round(elapsed*1000),"bytes":len(data),"route_mode":route_hdr or "legacy","route":route_hdr in ("turbostream","turbostream-direct"),"edge":r.headers.get("X-Riffan-Turbo-Edge")=="1","cache":r.headers.get("X-Riffan-Turbo-Cache") or "none","integrity":r.headers.get("X-Riffan-Turbo-Integrity") or "none"},r.geturl()

def playback(source,bypass):
    query={"url":source}
    if bypass:query["turbo_bypass"]="1"
    url=HOST+"/api/hls-proxy?"+urlencode(query)
    records=[]
    start=time.monotonic()
    for _ in range(5):
        try:
            body,stats,base=fetch(url)
        except HTTPError as e:
            # Never include the request URL, response body or exception text.
            err_route=(e.headers.get("X-Riffan-Media-Route") or "").lower()
            detail={"http":e.code,"request":len(records)+1,
                    "edge":e.headers.get("X-Riffan-Turbo-Edge")=="1",
                    "route_mode":err_route or "legacy",
                    "turbo":err_route in ("turbostream","turbostream-direct")}
            e.close()
            return {"error":detail}
        records.append(stats)
        if not body.startswith(b"#EXTM3U"):
            if len(records)<2:raise RuntimeError("Not HLS")
            if body[0]!=0x47 and body[4:8] not in (b"ftyp",b"styp",b"moof",b"sidx"):raise RuntimeError("Unrecognized video container")
            return {"total":round((time.monotonic()-start)*1000),"segment":stats["first"],"bytes":stats["bytes"],"route_mode":stats["route_mode"],"edge":stats["edge"],"turbo":all(x["route"] for x in records),"any_turbo":any(x["route"] for x in records),"all_edge":all(x["edge"] for x in records),"integrity":stats["integrity"],"cache_hits":sum(x["cache"] in ("hit","coalesced") for x in records),"requests":len(records)}
        lines=body.decode("utf-8").splitlines()
        next_path=next((x.strip() for x in lines if x.strip() and not x.startswith("#")),None)
        if not next_path:raise RuntimeError("No media URI")
        url=urljoin(base,next_path)
    raise RuntimeError("Too many playlist levels")

def pct(values,q):
    if not values:return None
    s=sorted(values)
    idx=min(len(s)-1,max(0,int(-(-len(s)*q//1))-1))
    return round(s[idx])

def compare(index,source,rounds):
    results={"legacy":[],"turbo":[]}
    counts={"legacy_errors":0,"turbo_errors":0,"fallback_or_mixed":0,"edge_complete":0}
    paired=[]
    for i in range(rounds):
        pair={}
        order=[("legacy",True),("turbo",False)] if i%2==0 else [("turbo",False),("legacy",True)]
        for label,bypass in order:
            try:
                result=playback(source,bypass)
                print("Index",index,label,i+1,json.dumps(result),flush=True)
                if "error" in result:
                    counts[label+"_errors"]+=1
                elif (bypass and result["any_turbo"]) or (not bypass and not result["turbo"]):
                    counts["fallback_or_mixed"]+=1
                    print("Route mismatch or fallback; excluded from speed comparison",flush=True)
                else:
                    results[label].append(result["total"])
                    pair[label]=result["total"]
                    if not bypass and result["all_edge"]:counts["edge_complete"]+=1
            except Exception as e:
                counts[label+"_errors"]+=1
                print("Index",index,label,i+1,"failed",type(e).__name__,flush=True)
            time.sleep(2)
        if "legacy" in pair and "turbo" in pair and pair["legacy"]>0:
            paired.append(100*(pair["legacy"]-pair["turbo"])/pair["legacy"])
    summary={"index":index,**counts,"legacy_valid":len(results["legacy"]),"turbo_valid":len(results["turbo"]),"pairs":len(paired)}
    for label,values in results.items():
        if values:
            summary[label+"_p50_ms"]=pct(values,0.50)
            summary[label+"_p95_ms"]=pct(values,0.95)
            summary[label+"_p99_ms"]=pct(values,0.99)
            summary[label+"_cold_ms"]=round(values[0])
            if len(values)>1:
                summary[label+"_warm_p50_ms"]=pct(values[1:],0.50)
    if paired:summary["median_paired_improvement_pct"]=round(statistics.median(paired),1)
    print("SUMMARY",json.dumps(summary),flush=True)
    return summary

def main():
    p=argparse.ArgumentParser()
    group=p.add_mutually_exclusive_group()
    group.add_argument("--index",type=int,default=1,help="1-based index into approved live-HLS routes")
    group.add_argument("--indexes",help="Comma-separated approved indexes, maximum 8 distinct routes")
    p.add_argument("--rounds",type=int,choices=(1,2,3,4,5),default=3)
    a=p.parse_args()
    indexes=list(dict.fromkeys(int(s.strip()) for s in a.indexes.split(","))) if a.indexes else [a.index]
    if not 1<=len(indexes)<=8:raise RuntimeError("Choose 1 to 8 distinct routes per run")
    ids=docker("ps","-q","--filter","label=com.docker.swarm.service.name="+SERVICE).decode().split()
    if len(ids)!=1:raise RuntimeError("Expected one running application task")
    doc=json.loads(docker("exec",ids[0],"cat","/app/data/turbostream-private.json"))
    routes=[r for r in doc["routes"] if r.get("kind")=="live-hls" and r.get("audience")=="public-authorized"]
    if any(not 1<=i<=len(routes) for i in indexes):raise RuntimeError("Index outside approved HLS inventory")
    print("Approved HLS routes:",len(routes),"| test indexes:",indexes,flush=True)
    summaries=[compare(i,routes[i-1]["sourceUrl"],a.rounds) for i in indexes]
    print("BATCH",json.dumps({"routes_tested":len(summaries),
          "routes_all_turbo_trials_ok":sum(s["turbo_valid"]==a.rounds for s in summaries),
          "routes_all_edge_trials_ok":sum(s["edge_complete"]==a.rounds for s in summaries),
          "routes_with_paired_results":sum(s["pairs"]>0 for s in summaries)}),flush=True)
    print("Download timing only; excludes decoding, player buffer and first displayed frame.")
if __name__=="__main__":
    try:main()
    except Exception as e:
        print("Benchmark stopped:",type(e).__name__,file=sys.stderr)
        sys.exit(1)
