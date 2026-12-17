#!/usr/bin/env python3
"""Read the existing Riffan catalog, report compatible origins, and export an approved inventory.
No URL, token or password is printed. No database or gateway mutation.
"""
import argparse
import collections
import json
import os
import re
import subprocess
import sys
from urllib.parse import urlsplit, parse_qs

SQL = """SELECT json_build_object('url', source_url, 'entity', entity_type)::text
FROM stream_sources WHERE is_active = TRUE
AND entity_type IN ('channel','movie','episode')
AND COALESCE(drm_type,'none') IN ('none','')
AND COALESCE(headers,'{}'::jsonb) = '{}'::jsonb
AND token_expires_at IS NULL AND token_ttl_sec IS NULL
ORDER BY manual_priority, id
LIMIT 50001"""
DB_SERVICE = "riffan-riffan-9yhkmb"

def run(*args):
    p=subprocess.run(["docker",*args],stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=False,text=True)
    if p.returncode:
        raise RuntimeError("Docker/SQL read failed; verify database service and local psql access")
    return p.stdout

def unwrap_media(raw):
    """Recognize only Riffan's existing media wrappers, not external embed pages."""
    if not isinstance(raw,str) or len(raw)>8192 or re.search(r"[\x00-\x20\\]",raw):return None
    try:
        u=urlsplit(raw)
        local=not u.netloc and not u.scheme or (u.scheme=="https" and u.hostname=="riffantv.duckdns.org" and not u.username and not u.password and u.port in (None,443))
        if local and re.fullmatch(r"/api/(?:hls|ts)-proxy(?:/[^/]+)?",u.path):
            q=parse_qs(u.query,keep_blank_values=True,max_num_fields=16)
            if set(q)-{"url","referer","abs"} or len(q.get("url",[]))!=1 or any(q.get("referer",[])):return None
            raw=q["url"][0]
            if len(raw)>4096 or re.search(r"[\x00-\x20\\]",raw):return None
            u=urlsplit(raw)
        if u.scheme!="https" or not u.hostname or u.username or u.password or u.fragment or u.query or u.port not in (None,443):return None
        return raw,u
    except (ValueError,TypeError):return None

def discover(service,stats):
    ids=run("ps","-q","--filter","label=com.docker.swarm.service.name="+service).split()
    if len(ids)!=1:
        raise RuntimeError("Expected one running database task")
    rows=run("exec",ids[0],"psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","admin","-d","riffan","-c","BEGIN READ ONLY; "+SQL+"; COMMIT;").splitlines()
    if len(rows)>50000:
        raise RuntimeError("Catalog exceeds scan limit; use a reviewed paginated export")
    seen=set()
    for line in rows:
        row=json.loads(line)
        raw,entity=row["url"],row["entity"]
        stats["scanned "+entity]+=1
        result=unwrap_media(raw)
        if not result:
            stats["legacy or dynamic "+entity]+=1
            continue
        direct,u=result
        if u.path.lower().endswith(".m3u8"):kind="live-hls" if entity=="channel" else "vod-hls"
        elif entity=="channel" and u.path.lower().endswith(".ts"):kind="live-ts"
        elif entity!="channel" and u.path.lower().endswith(".mp4"):kind="vod-mp4"
        else:
            stats["legacy or dynamic "+entity]+=1
            continue
        if (direct,kind) in seen:continue
        seen.add((direct,kind))
        if raw!=direct:stats["unwrapped "+entity]+=1
        yield u.hostname.lower(),direct,kind,entity

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--db-service",default=DB_SERVICE)
    p.add_argument("--policy",help="Private JSON policy mapping explicitly approved hostnames to provider and limit")
    p.add_argument("--output",default="/root/turbostream-approved.json")
    args=p.parse_args()
    stats=collections.Counter()
    candidates=list(discover(args.db_service,stats))
    by_host=collections.Counter((host,entity,kind) for host,_,kind,entity in candidates)
    if not args.policy:
        print("Stable direct catalog candidates:",len(candidates))
        for k,n in sorted(stats.items()):print(k,n)
        for (host,entity,kind),count in sorted(by_host.items()):
            # Report hostname only, never URL path, query, credentials or title.
            print(host,entity,kind,count)
        print("Read-only discovery. No sources imported.")
        return
    with open(args.policy,encoding="utf-8") as f:policy=json.load(f)
    if policy.get("authorization")!="public-redistribution-confirmed":
        raise RuntimeError("Explicit redistribution authorization required")
    hosts=policy.get("hosts",{})
    if not isinstance(hosts,dict) or not hosts:raise RuntimeError("No approved hosts")
    limits={}
    for host,spec in hosts.items():
        provider,limit=spec.get("provider"),spec.get("max_connections")
        prefer_direct=spec.get("prefer_direct",False)
        if not isinstance(provider,str) or not re.fullmatch(r"[a-z0-9-]{1,48}",provider) or type(limit) is not int or not 1<=limit<=8 or type(prefer_direct) is not bool:
            raise RuntimeError("Invalid provider policy")
        if provider in limits and limits[provider]!=limit:raise RuntimeError("Conflicting provider limits")
        limits[provider]=limit
    entries={}
    for host,url,kind,entity in candidates:
        if host not in hosts:continue
        if url in entries and entries[url]["kind"]!=kind:
            raise RuntimeError("Conflicting live/VOD identity; review catalog")
        entry={"provider":hosts[host]["provider"],"sourceUrl":url,"kind":kind}
        if hosts[host].get("prefer_direct") is True:
            entry["preferDirect"]=True
        entries[url]=entry
    if not 1<=len(entries)<=2000:
        raise RuntimeError("Expected 1 to 2000 approved stable sources")
    result={"authorization":"public-redistribution-confirmed","max_viewers":policy.get("max_viewers",4),"provider_limits":limits,"sources":list(entries.values())}
    # Refuse to overwrite any existing reviewed inventory.
    fd=os.open(args.output,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,"w") as f:json.dump(result,f,separators=(",",":"))
    print("Approved entries exported:",len(entries))
    for k,n in sorted(collections.Counter(e["kind"] for e in entries.values()).items()):print(k,n)

if __name__=="__main__":
    try:main()
    except Exception as e:
        print("Catalog export stopped:",type(e).__name__,file=sys.stderr)
        if isinstance(e,RuntimeError):print(str(e),file=sys.stderr)
        sys.exit(1)
