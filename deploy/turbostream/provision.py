#!/usr/bin/env python3
"""Provision one batch of explicitly authorized stable media. Run on the Docker host.
No network-facing administration, no provider credentials printed, no application redeploy.
"""
import argparse
import hashlib
import ipaddress
import json
import os
import re
import secrets
import socket
import subprocess
import sys
import time
from urllib.parse import urlsplit, urlencode
from urllib.request import build_opener, ProxyHandler, HTTPRedirectHandler

GATEWAY = "riffan-turbostream"
SERVICE = "riffan-riffan-8hyrnl"
DATA = "/app/data"
KINDS = {"live-hls", "live-ts", "vod-hls", "vod-mp4"}
PREFIX = "riffan-batch-"
MAX_BYTES = 1_000_000

def docker(*args, data=None):
    p = subprocess.run(["docker", *args], input=data, stdout=subprocess.PIPE,
                       stderr=subprocess.PIPE, check=False)
    if p.returncode:
        raise RuntimeError("Docker operation failed: " + args[0])
    return p.stdout

def read(container, path):
    return docker("exec", container, "cat", path)

def write(container, path, data):
    docker("exec", "-i", container, "sh", "-ec",
           'umask 077; t="$1.tmp"; cat > "$t"; chmod 600 "$t"; mv "$t" "$1"',
           "sh", path, data=data)

def restore_gateway(originals):
    # A bad YAML file can make the gateway exit, so docker exec is not a
    # reliable rollback mechanism. Restore via its existing config volume.
    try:
        docker("stop",GATEWAY)
    except RuntimeError:
        pass
    image=docker("inspect","--format","{{.Image}}",GATEWAY).decode().strip()
    if not re.fullmatch(r"sha256:[0-9a-f]{64}",image):
        raise RuntimeError("Cannot identify gateway image for rollback")
    for name,raw in originals.items():
        docker("run","--rm","-i","--network","none","--volumes-from",GATEWAY,
               "--entrypoint","/bin/sh",image,"-ec",
               'umask 077; t="$1.restore"; cat > "$t"; chmod 600 "$t"; mv "$t" "$1"',
               "sh","/app/config/"+name,data=raw)
    docker("start",GATEWAY)

def encode(obj):
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=True).encode()

def validate_inventory(path):
    with open(path, "rb") as f:
        data = f.read(MAX_BYTES+1)
    if len(data) > MAX_BYTES:
        raise ValueError("Inventory too large")
    doc = json.loads(data)
    if doc.get("authorization") != "public-redistribution-confirmed":
        raise ValueError("Explicit redistribution authorization is required")
    entries = doc.get("sources")
    if not isinstance(entries, list) or not 1 <= len(entries) <= 2000:
        raise ValueError("Expected 1 to 2000 approved entries")
    limits = doc.get("provider_limits")
    if not isinstance(limits, dict):
        raise ValueError("Explicit provider limits are required")
    viewers = doc.get("max_viewers", 4)
    if type(viewers) is not int or not 1 <= viewers <= 8:
        raise ValueError("Initial viewer limit must be 1–8")
    seen, groups, dns_cache = set(), {}, {}
    for e in entries:
        url, kind, provider = e.get("sourceUrl"), e.get("kind"), e.get("provider")
        prefer_direct = e.get("preferDirect", False)
        if (not isinstance(url, str) or len(url)>4096 or
                re.search(r"[\x00-\x20\\]", url) or kind not in KINDS or
                not isinstance(provider,str) or not re.fullmatch(r"[a-z0-9-]{1,48}",provider) or
                type(prefer_direct) is not bool):
            raise ValueError("Invalid source entry")
        if url in seen:
            raise ValueError("Duplicate source URL")
        seen.add(url)
        limit = limits.get(provider)
        if type(limit) is not int or not 1 <= limit <= 8:
            raise ValueError("Missing or invalid provider connection limit")
        p = urlsplit(url)
        if p.scheme != "https" or not p.hostname or p.username or p.password or p.fragment or p.port not in (None,443):
            raise ValueError("Only stable public HTTPS origins are supported")
        if kind.endswith("hls") and not p.path.lower().endswith(".m3u8"):
            raise ValueError("HLS source must have a stable .m3u8 URL")
        if kind == "vod-mp4" and not p.path.lower().endswith(".mp4"):
            raise ValueError("MP4 source must have a stable .mp4 URL")
        if p.hostname not in dns_cache:
            ips = {a[4][0] for a in socket.getaddrinfo(p.hostname,443,type=socket.SOCK_STREAM)}
            dns_cache[p.hostname] = bool(ips) and all(ipaddress.ip_address(i).is_global for i in ips)
        if not dns_cache[p.hostname]:
            raise ValueError("Non-public media origin")
        title = "Riffan-" + hashlib.sha256(url.encode()).hexdigest()[:32]
        groups.setdefault(provider,[]).append((title,url,kind,prefer_direct))
    return groups,limits,viewers

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def catalog(token):
    opener = build_opener(ProxyHandler({}),NoRedirect())
    with opener.open("http://127.0.0.1:8901/get.php?"+urlencode({"token":token}),timeout=10) as r:
        raw = r.read(4_000_001)
    if len(raw)>4_000_000 or not raw.startswith(b"#EXTM3U"):
        raise ValueError("Invalid gateway playlist")
    result, current = {}, None
    for line in raw.decode().splitlines():
        if line.startswith("#EXTINF:"):
            m=re.search(r"(?:,)(Riffan-[0-9a-f]{32})\s*$",line)
            current=m.group(1) if m else None
        elif current and line.strip() and not line.startswith("#"):
            u=urlsplit(line.strip())
            if (u.scheme!="http" or u.hostname not in (GATEWAY,"127.0.0.1") or u.port!=8901
                or u.username or u.password or u.fragment or
                not re.match(r"^/(?:m3u-stream|live|movie|series|video)/",u.path)
                or re.search(r"%(?:2f|5c|00|2e)",u.path,re.I)):
                raise ValueError("Unexpected gateway path")
            if current in result:
                raise ValueError("Duplicate gateway identity")
            result[current]=u.path+("?" + u.query if u.query else "")
            current=None
    return result

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--inventory",required=True)
    parser.add_argument("--apply",action="store_true",help="Replace dedicated pilot catalog after backup")
    parser.add_argument("--service",default=SERVICE)
    args=parser.parse_args()
    groups,limits,viewers=validate_inventory(args.inventory)
    expected={title:(url,kind,prefer_direct) for items in groups.values() for title,url,kind,prefer_direct in items}
    print("Approved entries:",len(expected),"providers:",len(groups),flush=True)
    if not args.apply:
        print("Validation only; no changes made.")
        return
    ids=docker("ps","-q","--filter","label=com.docker.swarm.service.name="+args.service).decode().split()
    if len(ids)!=1:
        raise RuntimeError("Expected exactly one running Riffan service task")
    app=ids[0]
    # Do not rotate credentials under an active accelerated deployment.
    mode=docker("exec",app,"sh","-c",'printf "%s" "${TURBOSTREAM_MODE:-off}"').decode()
    if mode=="on":
        raise RuntimeError("Disable TurboStream in Dokploy and deploy before replacing an active map")
    mounts=json.loads(docker("inspect","--format","{{json .Mounts}}",app))
    if not any(m.get("Destination")==DATA and m.get("RW") and m.get("Type") in ("volume","bind") for m in mounts):
        raise RuntimeError("Riffan data directory is not persistent and writable")
    names=["source.yml","api-proxy.yml"]
    originals={n:read(GATEWAY,"/app/config/"+n) for n in names}
    # This is deliberately limited to the known dedicated pilot or this tool's own catalog.
    # An unrelated gateway configuration must never be replaced.
    old=originals["source.yml"].decode()
    if "turbo-pilot" not in old and PREFIX not in old:
        raise RuntimeError("Gateway is not the expected dedicated pilot or managed batch")
    # Keep a volume-local snapshot of the old configuration.
    backup="/app/backup/turbo-batch-"+str(time.time_ns())
    docker("exec",GATEWAY,"mkdir","-m","700",backup)
    for n,raw in originals.items():
        write(GATEWAY,backup+"/"+n,raw)
    # Unique filenames preserve older batches and allow rollback without rewriting their M3Us.
    batch=secrets.token_hex(6)
    inputs=[]
    for provider,items in groups.items():
        name=PREFIX+provider
        filename="/app/config/"+name+"-"+batch+".m3u"
        lines=["#EXTM3U"]
        for title,url,kind,_prefer_direct in items:
            typ="movie" if kind.startswith("vod") else "live"
            lines += ['#EXTINF:-1 tvg-id="'+title+'" tvg-type="'+typ+'" group-title="'+typ+'",'+title,url]
        write(GATEWAY,filename,("\n".join(lines)+"\n").encode())
        inputs.append({"name":name,"type":"m3u","url":"file://"+filename,"max_connections":limits[provider]})
    token=secrets.token_hex(16)
    proxy={"server":[{"name":"default","protocol":"http","host":GATEWAY,"port":"8901","timezone":"Europe/Brussels","message":"Riffan TurboStream"}],
           "user":[{"target":"riffan-batch","credentials":[{"username":"riffan-batch","password":secrets.token_hex(24),"token":token,"proxy":"reverse","server":"default","status":"Active","max_connections":viewers}]}]}
    source={"inputs":inputs,"sources":[{"inputs":[i["name"] for i in inputs],"targets":[{"name":"riffan-batch","filter":'Title ~ ".*"',"output":[{"type":"m3u"}],"options":{"share_live_streams":{"hls":True,"mpeg_ts":True}}}]}]}
    try:
        write(GATEWAY,"/app/config/source.yml",encode(source))
        write(GATEWAY,"/app/config/api-proxy.yml",encode(proxy))
        docker("restart",GATEWAY)
        paths=None
        for _ in range(30):
            try:
                found=catalog(token)
                if set(found)==set(expected):
                    paths=found
                    break
            except Exception:
                pass
            time.sleep(2)
        if paths is None:
            raise RuntimeError("Gateway did not return every approved identity")
        routes=[
            (
                {"sourceUrl":url,"kind":kind,"gatewayPath":paths[title],"audience":"public-authorized","preferDirect":True}
                if prefer_direct
                else {"sourceUrl":url,"kind":kind,"gatewayPath":paths[title],"audience":"public-authorized"}
            )
            for title,(url,kind,prefer_direct) in expected.items()
        ]
        raw=encode({"key":secrets.token_hex(32),"routes":routes})
        if len(encode(routes))>MAX_BYTES or len(raw)>1_100_000:
            raise RuntimeError("Route file exceeds runtime size limit")
        # No app restart here. Dokploy remains the authority for deployment.
        write(app,DATA+"/turbostream-private.json",raw)
    except BaseException:
        restore_gateway(originals)
        raise
    print("Provisioned routes:",len(routes),flush=True)
    for k in sorted(KINDS):
        print(k,sum(r["kind"]==k for r in routes))
    print("Private map saved. Set TURBOSTREAM_MODE=on in Dokploy and deploy once.")
    print("Gateway backup:",backup)

if __name__=="__main__":
    try:
        main()
    except Exception as e:
        # Never print an upstream URL, a token or a response body from exceptions.
        print("Provisioning stopped:",type(e).__name__,file=sys.stderr)
        if isinstance(e,(RuntimeError,ValueError)) and not isinstance(e,json.JSONDecodeError):
            # Our own fixed messages are safe; avoid third-party messages.
            if str(e).startswith(("Disable TurboStream","Docker operation failed:","Expected exactly","Riffan data","Gateway is not","Gateway did not","Route file","Explicit","Missing or invalid","Only stable","Non-public","Duplicate source","HLS source","MP4 source","Inventory too","Expected 1","Initial viewer","Invalid source")):
                print(str(e),file=sys.stderr)
        sys.exit(1)
