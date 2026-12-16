#!/usr/bin/env python3
"""Try a single clear, stable HLS variant in a disposable Tuliprox instance.

Only explicit approved routes, same-origin HTTPS variants, no redirects outside
that origin, no DRM, no production volumes or changes to the existing gateway.
One viewer; run only when the provider has spare connection capacity.
"""
import argparse
import ipaddress
import json
import re
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.parse import urlsplit, urljoin, urlencode
from urllib.error import HTTPError
from urllib.request import build_opener, ProxyHandler, HTTPRedirectHandler, Request

APP = "riffan-riffan-8hyrnl"
GATEWAY = "riffan-turbostream"
MAX_MANIFEST = 512 * 1024

def docker(*args, timeout=30):
    p = subprocess.run(["docker", *args], capture_output=True, timeout=timeout)
    if p.returncode:
        raise RuntimeError("Docker operation failed")
    return p.stdout

def public_origin(url):
    u = urlsplit(url)
    if u.scheme != "https" or not u.hostname or u.username or u.password or u.fragment or u.port not in (443,None):
        raise ValueError("Unsupported source origin")
    ips = {row[4][0] for row in socket.getaddrinfo(u.hostname,443,type=socket.SOCK_STREAM)}
    if not ips or not all(ipaddress.ip_address(ip).is_global for ip in ips):
        raise ValueError("Nonpublic source origin")
    return u.hostname.lower()

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

opener=build_opener(ProxyHandler({}),NoRedirect())

def read(url, limit, timeout=10):
    with opener.open(Request(url,headers={"Accept-Encoding":"identity","User-Agent":"Riffan-Authorized-Pilot/1"}),timeout=timeout) as response:
        return response.read(limit)

def manifest(url):
    raw=read(url,MAX_MANIFEST+1)
    if len(raw)>MAX_MANIFEST:raise ValueError("Oversize manifest")
    lines=[x.strip() for x in raw.decode("utf-8-sig").splitlines() if x.strip()]
    if not lines or lines[0]!="#EXTM3U":raise ValueError("Not HLS")
    if any(re.match(r"^#EXT-X-(?:SESSION-KEY|KEY|DEFINE|CONTENT-STEERING):",x,re.I)
           and not re.search(r"(?:^|[:,])METHOD=NONE(?:,|$)",x,re.I) for x in lines):
        raise ValueError("Encrypted or dynamic playlist")
    return lines

def choose(source):
    host=public_origin(source)
    if urlsplit(source).query:raise ValueError("Dynamic source URL")
    try:
        lines=manifest(source)
    except HTTPError as e:
        print(json.dumps({"stage":"origin_entry","http":e.code,"redirect_refused":300<=e.code<400}),flush=True)
        raise
    candidates=[]
    for i,line in enumerate(lines[:-1]):
        if not line.startswith("#EXT-X-STREAM-INF:"):continue
        # Avoid selecting variants that need independently delivered tracks.
        if re.search(r"(?:^|[:,])(?:AUDIO|VIDEO|SUBTITLES)=",line):continue
        if lines[i+1].startswith("#"):continue
        target=urljoin(source,lines[i+1])
        try:
            u=urlsplit(target)
            if u.hostname!=host or u.query or not u.path.lower().endswith(".m3u8") or public_origin(target)!=host:continue
            if re.search(r"[\x00-\x20\\]",target):continue
        except (ValueError,OSError):continue
        m=re.search(r"(?:^|[:,])BANDWIDTH=(\d+)",line)
        candidates.append((int(m.group(1)) if m else 0,target))
    if not candidates:
        if any(x.startswith("#EXT-X-STREAM-INF:") for x in lines):
            raise ValueError("No stable self-contained same-origin variant")
        target=source
    else:
        # A low-bandwidth variant is sufficient for a transport experiment.
        # This is not a permanent quality policy.
        target=min(candidates,key=lambda x:x[0])[1]
        try:
            lines=manifest(target)
        except HTTPError as e:
            print(json.dumps({"stage":"origin_variant","http":e.code,"redirect_refused":300<=e.code<400}),flush=True)
            raise
    paired=0
    pending=False
    for line in lines:
        if line.startswith("#EXT-X-STREAM-INF:"):raise ValueError("Nested master")
        if line.startswith("#EXTINF:"):
            if pending:raise ValueError("Missing segment URI")
            pending=True
        elif not line.startswith("#"):
            if not pending:raise ValueError("Unpaired media URI")
            pending=False
            paired+=1
    if pending or not paired:raise ValueError("No valid media timeline")
    print(json.dumps({"origin_master_variants":len(candidates),"selected_media_segments":paired}),flush=True)
    return target

def write(root,name,doc):
    (root/name).write_text(json.dumps(doc) if not isinstance(doc,str) else doc,encoding="utf-8")
    (root/name).chmod(0o600)

def local_url(ref,base,port):
    u=urlsplit(urljoin(base,ref))
    if u.scheme!="http" or u.hostname!="127.0.0.1" or u.port not in (8901,port) or u.username or u.password or u.fragment:
        raise ValueError("Foreign pilot resource")
    if not re.match(r"^/(?:m3u-stream|live|hls|cvs)/",u.path) or re.search(r"%(?:2f|5c|00|2e)",u.path,re.I):
        raise ValueError("Non-media pilot resource")
    return "http://127.0.0.1:"+str(port)+u.path+("?" + u.query if u.query else "")

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--index",type=int,default=1)
    a=parser.parse_args()
    ids=docker("ps","-q","--filter","label=com.docker.swarm.service.name="+APP).decode().split()
    if len(ids)!=1:raise RuntimeError("Expected one main application task")
    routes=json.loads(docker("exec",ids[0],"cat","/app/data/turbostream-private.json"))["routes"]
    if not 1<=a.index<=len(routes):raise ValueError("Index outside approved map")
    route=routes[a.index-1]
    if route.get("audience")!="public-authorized" or route.get("kind")!="live-hls":
        raise ValueError("Expected approved live HLS")
    chosen=choose(route["sourceUrl"])
    image=docker("inspect","--format","{{.Image}}",GATEWAY).decode().strip()
    if not re.fullmatch(r"sha256:[0-9a-f]{64}",image):raise RuntimeError("Invalid gateway image")
    name="riffan-variant-pilot-"+secrets.token_hex(6)
    token=secrets.token_hex(16)
    with tempfile.TemporaryDirectory(prefix="riffan-variant-") as directory:
        root=Path(directory)
        for sub in ("web","storage","backup","cache"):
            (root/sub).mkdir(mode=0o700)
        write(root,"origin.m3u",'#EXTM3U\n#EXTINF:-1 tvg-type="live" group-title="live",VariantPilot\n'+chosen+'\n')
        write(root,"config.yml",{"api":{"host":"0.0.0.0","port":8901,"web_root":"/pilot/web"},"working_dir":"/pilot/storage","backup_dir":"/pilot/backup","update_on_boot":True,"web_ui":{"enabled":False},"reverse_proxy":{"rewrite_secret":secrets.token_hex(16),"stream":{"hls_session_ttl_secs":60},"hls_cache":{"cache_path":"/pilot/cache"}}})
        write(root,"source.yml",{"inputs":[{"name":"variant","type":"m3u","url":"file:///pilot/origin.m3u","max_connections":1}],"sources":[{"inputs":["variant"],"targets":[{"name":"variant","filter":'Title ~ ".*"',"output":[{"type":"m3u"}],"options":{"share_live_streams":{"hls":True,"mpeg_ts":False}}}]}]})
        write(root,"api-proxy.yml",{"server":[{"name":"local","protocol":"http","host":"127.0.0.1","port":"8901","timezone":"UTC","message":"Private variant test"}],"user":[{"target":"variant","credentials":[{"username":"pilot","password":secrets.token_hex(24),"token":token,"proxy":"reverse","server":"local","status":"Active","max_connections":1}]}]})
        try:
            docker("run","-d","--name",name,"--memory","384m","--cpus","0.5","--pids-limit","128","--cap-drop","ALL","--security-opt","no-new-privileges","-p","127.0.0.1::8901","--mount","type=bind,src="+directory+",dst=/pilot","--workdir","/pilot","--entrypoint","/app/tuliprox",image,"-s","-c","config.yml","-i","source.yml","-a","api-proxy.yml")
            port_text=docker("port",name,"8901/tcp").decode().strip()
            m=re.fullmatch(r"127\.0\.0\.1:(\d+)",port_text)
            if not m:raise RuntimeError("Unexpected pilot port binding")
            port=int(m.group(1))
            base="http://127.0.0.1:"+str(port)
            catalog_url=base+"/get.php?"+urlencode({"token":token})
            entry=None
            for _ in range(25):
                try:
                    catalog=read(catalog_url,MAX_MANIFEST).decode()
                    entry=next((x for x in catalog.splitlines() if x.startswith("http://")),None)
                    if entry:break
                except Exception:pass
                time.sleep(1)
            if not entry:raise RuntimeError("Pilot catalog unavailable")
            url=local_url(entry,base,port)
            for stage in range(1,5):
                started=time.monotonic()
                try:
                    raw=read(url,MAX_MANIFEST+1)
                except HTTPError as e:
                    print(json.dumps({"stage":stage,"http":e.code,"redirect_refused":300<=e.code<400}),flush=True)
                    raise
                ms=round((time.monotonic()-started)*1000)
                if raw.startswith(b"#EXTM3U"):
                    if len(raw)>MAX_MANIFEST:raise ValueError("Oversize pilot playlist")
                    lines=[x.strip() for x in raw.decode().splitlines() if x.strip()]
                    next_ref=next((x for x in lines if not x.startswith("#")),None)
                    if not next_ref:raise ValueError("Empty pilot playlist")
                    print(json.dumps({"stage":stage,"playlist":True,"media_segments":sum(x.startswith("#EXTINF:") for x in lines),"read_ms":ms}),flush=True)
                    url=local_url(next_ref,url,port)
                    continue
                valid=(len(raw)>=376 and raw[0]==0x47 and raw[188]==0x47) or (len(raw)>=8 and raw[4:8] in (b"ftyp",b"styp",b"moof",b"sidx"))
                print(json.dumps({"stage":stage,"result":"media_bytes_ok" if valid else "invalid_media","sample_bytes":len(raw),"read_ms":ms,"production_changed":False}),flush=True)
                return 0 if valid else 2
            raise RuntimeError("Too many playlist levels")
        finally:
            subprocess.run(["docker","rm","-f",name],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=15)

if __name__=="__main__":
    try:
        sys.exit(main())
    except Exception as e:
        print("Variant pilot stopped:",type(e).__name__,file=sys.stderr)
        if isinstance(e,(ValueError,RuntimeError)) and str(e) in {"Unsupported source origin","Nonpublic source origin","Dynamic source URL","Oversize manifest","Not HLS","Encrypted or dynamic playlist","No stable self-contained same-origin variant","Nested master","Missing segment URI","Unpaired media URI","No valid media timeline","Foreign pilot resource","Non-media pilot resource","Pilot catalog unavailable","Docker operation failed","Empty pilot playlist"}:
            print(str(e),file=sys.stderr)
        sys.exit(1)
