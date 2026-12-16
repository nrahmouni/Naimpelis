#!/usr/bin/env python3
"""Read-only coverage report: persisted, dynamic and already provisioned sources.

Counts and route families only. Does not resolve streams, expose URLs, modify
the catalog, or contact third-party providers. A catalog item is not a verified
playable stream, and an inventory entry is not a redistribution authorization.
"""
import argparse
import collections
import hashlib
import json
import re
import subprocess
import sys
from urllib.parse import urlsplit

APP="riffan-riffan-8hyrnl"
DB="riffan-riffan-9yhkmb"

SQL=r"""
WITH classified AS (
 SELECT entity_type, COALESCE(protocol,'unknown') AS protocol,
 CASE WHEN COALESCE(drm_type,'none') NOT IN ('none','') THEN 'drm'
      WHEN COALESCE(headers,'{}'::jsonb) <> '{}'::jsonb THEN 'custom_headers'
      WHEN token_expires_at IS NOT NULL OR token_ttl_sec IS NOT NULL THEN 'expiring'
      WHEN source_url ~ '^(/|https://riffantv\.duckdns\.org/)api/(hls|ts)-proxy' THEN 'existing_proxy'
      WHEN source_url ~ '^(/|https://riffantv\.duckdns\.org/)api/' THEN 'dynamic_local_resolver'
      WHEN source_url ~* '^https://[^?#]+\.(m3u8|ts|mp4)$' THEN 'direct_https_candidate'
      WHEN source_url ~* '^https?://' THEN 'external_other'
      ELSE 'other' END AS family,
 COALESCE(provider_id::text,'unassigned') AS provider
 FROM stream_sources WHERE is_active=TRUE
)
SELECT json_build_object('entity',entity_type,'protocol',protocol,'family',family,
 'provider',provider,'count',count(*))::text
FROM classified GROUP BY entity_type, protocol, family, provider;
"""
# GROUP BY explicit source columns, not the aggregate JSON expression.
SQL=SQL.replace("GROUP BY 1+0, entity_type","GROUP BY entity_type")

NODE=r"""
(async()=>{
  const keys=['AUTHORIZED_VOD_FEED_URL','AUTHORIZED_VOD_MEDIA_HOSTS','AUTHORIZED_VOD_CATALOG_URL','AUTHORIZED_SPORTS_FEED_URL'];
  const configured=Object.fromEntries(keys.map(k=>[k,Boolean(process.env[k]?.trim())]));
  const result={configured};
  try{
    const r=await fetch('http://127.0.0.1:3000/api/vod/options',{signal:AbortSignal.timeout(3000),redirect:'error'});
    result.catalog_status_http=r.status;
    if(r.ok){
      const data=await r.json();
      result.indexed_catalog_items=Number(data.totalIndexed)||0;
      result.scheduler_running=Boolean(data.schedulerRunning);
      result.catalog_sources=(Array.isArray(data.sources)?data.sources:[]).slice(0,100).map(s=>({
        source:typeof s.source==='string'&&/^[a-z0-9_-]{1,60}$/i.test(s.source)?s.source:'other',
        items_indexed:Number(s.itemsIndexed)||0
      }));
    }
  }catch(e){result.catalog_status_error=e.name;}
  console.log(JSON.stringify(result));
})().catch(()=>process.exitCode=1);
"""

def run(*args):
    p=subprocess.run(["docker",*args],capture_output=True,timeout=30)
    if p.returncode:raise RuntimeError("Docker read failed")
    return p.stdout

def task(service):
    ids=run("ps","-q","--filter","label=com.docker.swarm.service.name="+service).decode().split()
    if len(ids)!=1:raise RuntimeError("Expected exactly one running service task")
    return ids[0]

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--db-service",default=DB)
    a=p.parse_args()
    app=task(APP)
    db=task(a.db_service)
    raw=run("exec",db,"psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","admin","-d","riffan","-c","BEGIN READ ONLY; SET LOCAL statement_timeout='10000ms'; "+SQL+" COMMIT;")
    rows=[json.loads(line) for line in raw.splitlines() if line.startswith(b"{")]
    counts=collections.Counter()
    providers=collections.Counter()
    for row in rows:
        counts[(row["entity"],row["protocol"],row["family"])]+=row["count"]
        providers[(row["entity"],row["provider"])]+=row["count"]
    print("PERSISTED ACTIVE SOURCE ROWS",sum(counts.values()))
    for (entity,protocol,family),count in sorted(counts.items()):
        print(json.dumps({"entity":entity,"protocol":protocol,"family":family,"count":count}))
    print("DISTINCT PERSISTED PROVIDER GROUPS",len({key[1] for key in providers}))
    route_groups=collections.defaultdict(list)
    try:
        doc=json.loads(run("exec",app,"cat","/app/data/turbostream-private.json"))
        for index,route in enumerate(doc["routes"],1):
            if route.get("audience")!="public-authorized":continue
            u=urlsplit(route["sourceUrl"])
            # Anonymous host group, stable within this report; no paths or tokens.
            group=hashlib.sha256((u.hostname or "").encode()).hexdigest()[:10]
            route_groups[(route["kind"],group)].append(index)
        print("PROVISIONED APPROVED ROUTES",sum(map(len,route_groups.values())))
        for (kind,group),indexes in sorted(route_groups.items()):
            print(json.dumps({"kind":kind,"origin_group":group,"count":len(indexes),"sample_index":indexes[0]}))
    except (RuntimeError,ValueError,KeyError,TypeError):
        print("Provisioned route map unavailable")
    try:
        print("RUNTIME CATALOG",json.dumps(json.loads(run("exec",app,"node","-e",NODE))))
    except (RuntimeError,ValueError,TypeError):
        print("Runtime catalog summary unavailable")
    print("Counts are separate scopes; do not add them together or infer playable/authorized sources from them.")

if __name__=="__main__":
    try:main()
    except Exception as e:
        print("Coverage audit stopped:",type(e).__name__,file=sys.stderr)
        sys.exit(1)
