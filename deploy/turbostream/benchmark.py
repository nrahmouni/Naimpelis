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
        data=first+r.read(cap)
        elapsed=time.monotonic()-t
        if not data:raise RuntimeError("Empty resource")
        if first==b"#" and len(data)>MAX_MANIFEST:raise RuntimeError("Manifest too large")
        return data,{"headers":round((head-t)*1000),"first":round((first_t-t)*1000),"read":round(elapsed*1000),"bytes":len(data),"route":r.headers.get("X-Riffan-Media-Route")=="turbostream","edge":r.headers.get("X-Riffan-Turbo-Edge")=="1"},r.geturl()

def playback(source,bypass):
    query={"url":source}
    if bypass:query["turbo_bypass"]="1"
    url=HOST+"/api/hls-proxy?"+urlencode(query)
    records=[]
    start=time.monotonic()
    for _ in range(5):
        body,stats,base=fetch(url)
        records.append(stats)
        if not body.startswith(b"#EXTM3U"):
            if len(records)<2:raise RuntimeError("Not HLS")
            if body[0]!=0x47 and body[4:8] not in (b"ftyp",b"styp",b"moof",b"sidx"):raise RuntimeError("Unrecognized video container")
            return {"total":round((time.monotonic()-start)*1000),"segment":stats["first"],"bytes":stats["bytes"],"edge":stats["edge"],"turbo":any(x["route"] for x in records),"requests":len(records)}
        lines=body.decode("utf-8").splitlines()
        next_path=next((x.strip() for x in lines if x.strip() and not x.startswith("#")),None)
        if not next_path:raise RuntimeError("No media URI")
        url=urljoin(base,next_path)
    raise RuntimeError("Too many playlist levels")

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--index",type=int,default=1,help="1-based index into the already authorized live-HLS routes")
    p.add_argument("--rounds",type=int,choices=(1,2,3),default=2)
    a=p.parse_args()
    ids=docker("ps","-q","--filter","label=com.docker.swarm.service.name="+SERVICE).decode().split()
    if len(ids)!=1:raise RuntimeError("Expected one running application task")
    app=ids[0]
    doc=json.loads(docker("exec",app,"cat","/app/data/turbostream-private.json"))
    routes=[r for r in doc["routes"] if r.get("kind")=="live-hls" and r.get("audience")=="public-authorized"]
    if not 1<=a.index<=len(routes):raise RuntimeError("Index outside approved HLS inventory")
    print("Approved HLS routes:",len(routes),"| test index:",a.index,flush=True)
    source=routes[a.index-1]["sourceUrl"]
    results={"legacy":[],"turbo":[]}
    for i in range(a.rounds):
        order=[("legacy",True),("turbo",False)] if i%2==0 else [("turbo",False),("legacy",True)]
        for label,bypass in order:
            try:
                result=playback(source,bypass)
                print(label,i+1,json.dumps(result),flush=True)
                if (bypass and result["turbo"]) or (not bypass and not result["turbo"]):
                    print("Route mismatch; excluded from comparison",flush=True)
                else:results[label].append(result["total"])
            except Exception as e:
                print(label,i+1,"failed",type(e).__name__,flush=True)
            time.sleep(2)
    for label,values in results.items():
        if values:print(label,"median download path ms:",round(statistics.median(values)), "valid trials:",len(values))
    if not all(results.values()):print("Comparison inconclusive: no successful matched trials for both routes.")
    print("Download timing only; excludes decoding, player buffer and first displayed frame.")
if __name__=="__main__":
    try:main()
    except Exception as e:
        print("Benchmark stopped:",type(e).__name__,file=sys.stderr)
        sys.exit(1)
