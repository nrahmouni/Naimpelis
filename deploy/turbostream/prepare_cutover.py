#!/usr/bin/env python3
"""Interactive host-local batch preparation. Does not deploy the Riffan app."""
import collections
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from catalog_inventory import discover, DB_SERVICE

def main():
    stats=collections.Counter()
    candidates=list(discover(DB_SERVICE,stats))
    hosts=collections.Counter(h for h,_,_,_ in candidates)
    if not hosts:raise RuntimeError("No compatible stable direct sources found")
    print("Candidate origins (connectivity is not a license):")
    for h,n in sorted(hosts.items()):print(h,n)
    selection=input("Enter exact authorized hostnames separated by commas, or ALL only if every listed origin is authorized: ").strip()
    selected=set(hosts) if selection=="ALL" else {h.strip().lower() for h in selection.split(",") if h.strip()}
    if not selected or not selected<=set(hosts):raise RuntimeError("Invalid host selection")
    if input("Type CONFIRM if the selected content may be publicly redistributed and cached: ").strip()!="CONFIRM":
        print("No changes made.");return
    # Conservative common budget. A reviewed per-provider policy may be used instead.
    limit=int(input("Maximum concurrent upstream streams permitted across this batch (1-8): ").strip())
    if not 1<=limit<=8:raise RuntimeError("Invalid connection limit")
    directory=Path(tempfile.mkdtemp(prefix="riffan-turbo-",dir="/root"))
    policy=directory/"policy.json"
    inventory=directory/"approved.json"
    fd=os.open(policy,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,"w") as f:json.dump({"authorization":"public-redistribution-confirmed","max_viewers":min(4,limit),"hosts":{h:{"provider":"approved-shared-budget","max_connections":limit} for h in selected}},f)
    root=Path(__file__).resolve().parent
    subprocess.run([sys.executable,str(root/"catalog_inventory.py"),"--policy",str(policy),"--output",str(inventory)],check=True)
    subprocess.run([sys.executable,str(root/"provision.py"),"--inventory",str(inventory)],check=True)
    if input("Type APPLY to configure the dedicated TurboStream gateway: ").strip()!="APPLY":
        print("Inventory prepared; gateway unchanged.");return
    subprocess.run([sys.executable,str(root/"provision.py"),"--inventory",str(inventory),"--apply"],check=True)
    print("Batch prepared. Deploy the updated Riffan image once with TURBOSTREAM_MODE=on and TURBOSTREAM_EDGE_ENABLED=1; then run edge.py --apply.")

if __name__=="__main__":
    try:main()
    except Exception as e:
        print("Preparation stopped:",type(e).__name__,file=sys.stderr)
        if isinstance(e,RuntimeError):print(str(e),file=sys.stderr)
        sys.exit(1)
