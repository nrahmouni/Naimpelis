#!/usr/bin/env python3
"""Bounded APKSim compatibility and visible VOD metadata audit. No playback extraction."""
import argparse
import collections
import fcntl
import struct
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess as sp
import tempfile
import time
import unicodedata
import zipfile

CONTAINER = 'riffanmovies-apksim'
APK = '/apks/Movie.apk'
OUTPUT = Path('/root/MOVIE-APK-AUDIT-V2.zip')
STARTUP_LIMIT = 660
NAVIGATION_LIMIT = 110
WORKER_LIMIT = 840

# The container supervisor controls only the child it created in a new process group.
WORKER = r'''import os, pathlib, signal, subprocess, sys, time
root=pathlib.Path(sys.argv[1])
apk=sys.argv[2] if len(sys.argv)>2 else "/apks/Movie.apk"
os.umask(0o077)
child=None
with (root/"startup.log").open("wb") as log:
    try:
        child=subprocess.Popen(["apksim","--headless","--control","auto","--anr-timeout","240","--timeout","780","--ui-inspect","names,attributes","--network","record",str(root/"network.har"),apk],stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
        deadline=time.monotonic()+840
        while child.poll() is None and not (root/"stop").exists() and time.monotonic()<deadline: time.sleep(2)
        if child.poll() is None:
            try: os.killpg(child.pid,signal.SIGTERM)
            except ProcessLookupError: pass
            try: child.wait(timeout=25)
            except subprocess.TimeoutExpired:
                try: os.killpg(child.pid,signal.SIGKILL)
                except ProcessLookupError: pass
                child.wait(timeout=5)
    except (OSError,subprocess.TimeoutExpired): pass
    finally: (root/"done").write_text(str(child.poll() if child else "launch-error"))
'''
SENSITIVE = re.compile(r'password|passwd|secret|token|credential|authorization|cookie|session|account|email|phone|login|activation|api.?key|otp|payment|credit|purchase', re.I)
URL = re.compile(r'(?i)\b(?:https?://|rtmp://|rtsp://|content://|file://|www\.)\S+')
EMAIL = re.compile(r'\b[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}\b')
OPAQUE = re.compile(r'\b[A-Za-z0-9_=-]{36,}\b')
TABS = {'peliculas','pelicula','movies','movie','films','series','tv series','tv shows','television','inicio','home','discover','explorar','cine','anime','buscar','search'}
CATALOG_KEYS = set('data result results items list records rows page pages total count hasMore nextPage movies films series tvShows title titles name originalTitle originalName mediaType type genre genres category categories year releaseDate release_date first_air_date rating vote_average overview description synopsis poster posterPath poster_path backdrop backdropPath backdrop_path image images id tmdbId tmdb_id imdbId imdb_id seasons season seasonNumber episodes episode episodeNumber duration runtime language languages country countries status code message'.split())

def now(): return dt.datetime.now(dt.timezone.utc).isoformat()
def log(msg): print(msg, flush=True)
def run(args, timeout=30):
    try:
        p=sp.run(args, stdout=sp.PIPE, stderr=sp.PIPE, timeout=timeout, check=False)
        return p.returncode,p.stdout,p.stderr
    except (OSError,sp.TimeoutExpired): return 125,b'',b''
def docker(*args,timeout=30): return run(['docker',*args],timeout)
def dec(b): return b.decode('utf-8','replace')
def put(p,obj): p.write_text(json.dumps(obj,ensure_ascii=False,indent=2),encoding='utf-8')
def from_json(b):
    try: return json.loads(b)
    except (ValueError,TypeError): return None

def clean_text(v):
    if not isinstance(v,str): return ''
    v = v.strip()
    if SENSITIVE.search(v): return '[redacted]'
    v = URL.sub('[url]',v); v=EMAIL.sub('[redacted]',v); v=OPAQUE.sub('[redacted]',v)
    return v[:250]

def ident(v):
    if not isinstance(v,str) or len(v)>220 or not re.fullmatch(r'[\w.$:/-]+',v): return ''
    return '' if SENSITIVE.search(v) else v

def flat_tree(data):
    if not isinstance(data,dict): return []
    result=[]
    def walk(n,hidden=False,private=False,parent=None):
        if not isinstance(n,dict) or len(result)>=3000: return
        hidden=hidden or n.get('visibility') in ('gone','invisible') or n.get('alpha')==0
        cls=n.get('class',''); rid=n.get('resId',''); private=private or bool(SENSITIVE.search(str(rid))) or 'EditText' in str(cls) or bool(n.get('password'))
        if hidden or private: return
        item={k:ident(n.get(k)) for k in ('id','class','resId','layout','type') if ident(n.get(k))}
        bounds=n.get('bounds')
        if isinstance(bounds,list) and len(bounds)==4 and all(type(x) is int and abs(x)<10000 for x in bounds): item['bounds']=bounds
        for k in ('text','contentDescription'):
            val=clean_text(n.get(k))
            if val: item[k]=val
        for k in ('clickable','scrollable','enabled','focusable'):
            if type(n.get(k)) is bool: item[k]=n[k]
        if parent: item['parent']=parent
        result.append(item)
        for c in n.get('children',[]): walk(c,False,False,item.get('id'))
    for w in data.get('windows',[]): walk(w)
    return result

def normalize(t): return ' '.join(''.join(c for c in unicodedata.normalize('NFKD',t.lower()) if not unicodedata.combining(c)).split())
def center(n):
    b=n.get('bounds',[])
    if len(b)==4 and b[2]>b[0] and b[3]>b[1]: return ((b[0]+b[2])//2,(b[1]+b[3])//2)
    return None

def safe_tab(nodes,already):
    byid={n.get('id'):n for n in nodes if n.get('id')}
    for n in nodes:
        label=normalize(n.get('text','') or n.get('contentDescription',''))
        if label not in TABS or label in already: continue
        # A visible, explicitly labelled navigation control; not a poster, purchase or playback action.
        if not any(k in (n.get('resId','')+' '+n.get('class','')).lower() for k in ('tab','nav','menu','bottom','button')):
            p=byid.get(n.get('parent'),{})
            if not any(k in (p.get('resId','')+' '+p.get('class','')).lower() for k in ('tab','nav','menu','bottom','button')): continue
        if n.get('enabled') is False: continue
        pt=center(n)
        if pt: return label,pt
    return None

def scroll_area(nodes,display):
    h=display.get('height',0); w=display.get('width',0)
    if type(h) is not int or type(w) is not int or not (100<h<10000 and 100<w<10000): return None
    candidates=[]
    for n in nodes:
        bounds=n.get('bounds',[])
        if len(bounds)!=4 or not ('RecyclerView' in n.get('class','') or 'ScrollView' in n.get('class','') or n.get('scrollable')): continue
        l,t,r,b=bounds; l=max(0,l);t=max(0,t);r=min(w,r);b=min(h,b)
        if b-t>=h*.35 and r-l>=w*.3: candidates.append(((b-t)*(r-l),l,t,r,b))
    if not candidates: return None
    _,l,t,r,b=max(candidates); x=(l+r)//2
    return [str(x),str(t+int((b-t)*.78)),str(x),str(t+int((b-t)*.24)),'500']

def schema(value,depth=0):
    if depth>4: return 'depth-limit'
    if isinstance(value,dict): return {k:schema(v,depth+1) for k,v in list(value.items())[:150] if k in CATALOG_KEYS}
    if isinstance(value,list): return {'type':'array','item':schema(value[0],depth+1) if value else None}
    if value is None: return 'null'
    return type(value).__name__

def har_summary(path):
    counts=collections.Counter(); shapes={}; media=collections.Counter(); entries=0
    if not path.exists(): return {'available':False}
    if path.stat().st_size>64*1024*1024: return {'available':False,'reason':'recording size exceeds 64 MiB audit limit'}
    data=from_json(path.read_bytes()); rows=data.get('log',{}).get('entries',[]) if isinstance(data,dict) else []
    for e in rows:
        if not isinstance(e,dict): continue
        entries+=1; q=e.get('request',{}); r=e.get('response',{}); c=r.get('content',{})
        method=q.get('method',''); method=method if method in ('GET','POST','HEAD','CONNECT','OPTIONS','PUT','DELETE','PATCH') else 'OTHER'
        status=r.get('status',0); status=status if type(status) is int and 0<=status<=599 else 0
        mime=str(c.get('mimeType','')).split(';')[0].lower(); mime=mime if re.fullmatch(r'[a-z0-9.+-]+/[a-z0-9.+-]+',mime) else 'unknown'
        # Never export endpoint paths, headers, parameter values, media URLs or response values.
        counts[(method,status,mime)]+=1
        if mime.startswith(('video/','audio/')) or mime in ('application/dash+xml','application/vnd.apple.mpegurl','application/x-mpegurl'): media[mime]+=1
        if 'json' in mime and c.get('encoding') not in ('base64',) and isinstance(c.get('text'),str) and len(c['text'])<2_000_000:
            obj=from_json(c['text']); shape=schema(obj)
            if isinstance(shape,dict) and shape and len(shapes)<100:
                key=json.dumps(shape,sort_keys=True); shapes[key]=shapes.get(key,0)+1
    return {'available':True,'entries':entries,'exchanges':[{'method':m,'status':s,'mime':t,'count':n} for (m,s,t),n in counts.most_common()],'jsonShapes':[{'shape':json.loads(k),'count':v} for k,v in shapes.items()],'mediaMimeCounts':dict(media)}

def log_summary(s):
    stages=[]
    for line in s.splitlines():
        m=re.match(r'\[apksim\]\s+(jvm-main|apk-indexed|framework-ready|activity-resumed|first-frame)\s+(\d+) ms',line)
        if m: stages.append({'stage':m.group(1),'ms':int(m.group(2))})
    return {'stages':stages,'webviewGap':'WebView' in s and ('stay' in s or 'do not load' in s),'nativeGap':'unshadowed framework natives' in s,'anr':bool(re.search(r'ANR|main thread did not answer',s,re.I)),'timeoutReached':bool(re.search(r'exit 124|--timeout \d+ reached',s)), 'parseExceptions':s.count('ParseException'),'missingServices':s.count('no installed service matches')}

def available_mem():
    try: return int(re.search(r'^MemAvailable:\s+(\d+)',Path('/proc/meminfo').read_text(),re.M)[1])//1024
    except (OSError,TypeError,ValueError): return 0

def dex_classes(blob):
    if len(blob)<112 or not blob.startswith(b'dex\n') or blob[40:44]!=b'\x78\x56\x34\x12': return []
    def u32(offset): return struct.unpack_from('<I',blob,offset)[0]
    strings,so=u32(56),u32(60); types,to=u32(64),u32(68); classes,co=u32(96),u32(100)
    if max(strings,types,classes)>1_000_000 or so+strings*4>len(blob) or to+types*4>len(blob) or co+classes*32>len(blob): return []
    result=[]
    for i in range(classes):
        typ=u32(co+i*32)
        if typ>=types: continue
        st=u32(to+typ*4)
        if st>=strings: continue
        pos=u32(so+st*4)
        if pos>=len(blob): continue
        for _ in range(5):
            if pos>=len(blob): break
            x=blob[pos]; pos+=1
            if x<128: break
        end=blob.find(b'\0',pos,min(len(blob),pos+500))
        if end<0: continue
        descriptor=blob[pos:end].decode('ascii','ignore')
        if descriptor.startswith(('Lcom/mgs/carparking/','Lcom/movievn/','Lcom/esmoviecine/')) and descriptor.endswith(';'):
            name=descriptor[1:-1].replace('/','.')
            if ident(name): result.append(name)
    return result

def startup_markers(text):
    match=re.search(r'\[apksim\] control port (\d+)',text)
    first=re.search(r'\[apksim\]\s+first-frame\s+(\d+) ms',text)
    return (match.group(1) if match else None, int(first.group(1)) if first else None)

def wait_for_ready(poll,deadline,clock=None,sleep=None):
    clock=clock or time.monotonic; sleep=sleep or time.sleep
    while clock()<deadline:
        ready,finished=poll()
        if ready: return True
        if finished: break
        sleep(min(8,max(0,deadline-clock())))
    return False

def static_audit(apk,work,out,fast=False):
    result={'sha256':hashlib.sha256(apk.read_bytes()).hexdigest(),'size':apk.stat().st_size}
    with zipfile.ZipFile(apk) as z:
        names=z.namelist(); result.update(entries=len(names),dex=[n for n in names if re.fullmatch(r'classes\d*\.dex',n)],abis=sorted({n.split('/')[1] for n in names if n.startswith('lib/') and len(n.split('/'))>2}),libraries=sorted(n for n in names if re.fullmatch(r'lib/[\w-]+/[\w.-]+\.so',n)),resourceTypes=dict(collections.Counter(n.split('/')[1] for n in names if n.startswith('res/') and len(n.split('/'))>2)))
        classes=[]
        for name in result['dex']:
            if z.getinfo(name).file_size<=48*1024*1024: classes.extend(dex_classes(z.read(name)))
        put(out/'app-class-index.json',sorted(set(classes))[:10000]); result['appClassCount']=len(set(classes))
    aapt=shutil.which('aapt') or shutil.which('aapt2')
    if aapt:
        rc,raw,_=run([aapt,'dump','badging',str(apk)],30)
        if rc==0:
            package_line=next((line for line in dec(raw).splitlines() if line.startswith('package:')), '')
            result['manifest']={k:v for k,v in re.findall(r"\b(name|versionCode|versionName|minSdkVersion|targetSdkVersion)='([\w. -]+)'",package_line)}
            result['sdk']=[v for v in dec(raw).splitlines() if re.fullmatch(r"(?:sdkVersion|targetSdkVersion):'\d+'",v)]
    # Androguard can read the binary manifest without decompiling every DEX.
    candidates=[Path(shutil.which('python3') or '/usr/bin/python3')]
    for folder in (Path('/opt/apk-analysis'),Path('/opt/rbtv-web-analysis')):
        if folder.is_dir(): candidates.extend(folder.glob('*/bin/python*'))
    seen=set()
    for python in candidates[:20]:
        if not python.is_file() or python.name not in ('python','python3','python3.12') or str(python) in seen: continue
        seen.add(str(python))
        snippet="from loguru import logger; logger.disable('androguard'); from androguard.core.apk import APK; import json,sys; a=APK(sys.argv[1]); print(json.dumps(dict(package=a.get_package(),versionCode=a.get_androidversion_code(),versionName=a.get_androidversion_name(),minSdk=a.get_min_sdk_version(),targetSdk=a.get_target_sdk_version(),activities=a.get_activities(),permissions=a.get_permissions())))"
        rc,raw,_=run([str(python),'-c',snippet,str(apk)],45)
        manifest=from_json(raw) if rc==0 else None
        if isinstance(manifest,dict) and isinstance(manifest.get('package'),str):
            result['androguardManifest']={k:ident(v) for k,v in manifest.items() if isinstance(v,str) and ident(v)}
            for k in ('activities','permissions'):
                result['androguardManifest'][k]=[ident(v) for v in manifest.get(k,[]) if ident(v)]
            break
    # Use already installed JADX, keep decompiled code local and export structural names only.
    candidates=[Path('/opt/apk-analysis/jadx/bin/jadx'),Path(shutil.which('jadx') or '/nonexistent')]
    jadx=next((str(p) for p in candidates if p.is_file()),None)
    if not fast and jadx and available_mem()>=2200:
        log('  Analizando estructura Java y recursos (JADX, hasta 5 min)...')
        src=work/'jadx'; env=dict(os.environ,JAVA_OPTS='-Xmx1024m')
        try:
            p=sp.run(['nice','-n','15',jadx,'--threads-count','2','-d',str(src),str(apk)],stdout=sp.DEVNULL,stderr=sp.DEVNULL,env=env,timeout=300)
            result['jadxExit']=p.returncode
        except (OSError,sp.TimeoutExpired): result['jadxExit']='timeout-or-error'
        manifest=src/'resources/AndroidManifest.xml'
        if manifest.is_file():
            import xml.etree.ElementTree as ET
            try:
                root=ET.parse(manifest).getroot(); ns='{http://schemas.android.com/apk/res/android}'
                result['manifest']={'package':root.get('package'),'versionCode':root.get(ns+'versionCode'),'versionName':root.get(ns+'versionName'),'sdk':{k:v for k,v in (root.find('uses-sdk').attrib.items() if root.find('uses-sdk') is not None else []) if k.endswith(('minSdkVersion','targetSdkVersion'))},'activities':[n.get(ns+'name') for n in root.findall('.//activity') if ident(n.get(ns+'name'))]}
            except ET.ParseError: pass
        source=src/'sources'; java=list(source.rglob('*.java')) if source.exists() else []
        result['javaCount']=len(java)
        stems=re.compile(r'movie|film|series|season|episode|search|catalog|home|detail|genre|category|discover|recommend|poster|subtitle|language|player|model|entity|bean',re.I)
        classes=[]
        for p in sorted(java):
            rel=p.relative_to(source).as_posix()
            if not stems.search(p.stem) or not ident(rel) or rel.startswith(('android/','androidx/','com/google/','kotlin/','kotlinx/','org/','java/','javax/')): continue
            classes.append(rel)
            if len(classes)>=2500: break
        put(out/'catalog-classes.json',classes)
        resources=src/'resources/res'
        put(out/'layouts.json',[p.relative_to(resources).as_posix() for p in sorted(resources.glob('layout*/*.xml')) if ident(p.name)][:2500])
    else: result['jadxSkipped']='fast audit selected' if fast else 'not installed or less than 2200 MiB host memory available'
    put(out/'apk-inventory.json',result)

def choose_ctl():
    # Known existing repository path from VPS setup; no dependency installation.
    for p in (Path('/opt/rbtv-apksim/apksim/scripts/ctl.py'),Path('/opt/riffanmovies-apksim/apksim/scripts/ctl.py')):
        if p.is_file(): return p
    return None

def main(output,fast=False,candidate=None):
    os.umask(0o077)
    output=output.resolve(); output.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='movie-audit-') as td:
        work=Path(td); out=work/'report'; out.mkdir(); report={'startedAt':now(),'container':CONTAINER,'issues':[],'captures':[],'mode':'read-only','requestedApk':'candidate-4.0' if candidate else 'configured-3.0'}
        def issue(s): report['issues'].append(s); log('  '+s)
        log('1/4 Verificando contenedor y APK...')
        rc,raw,_=docker('inspect',CONTAINER,'--format','{{.State.Status}} {{.State.OOMKilled}} {{.RestartCount}} {{.HostConfig.Memory}}')
        report['containerState']=dec(raw).strip() if rc==0 else 'unavailable'
        report['availableMemoryMiB']=available_mem(); report['freeDiskMiB']=shutil.disk_usage(str(output.parent)).free//1024**2
        active=rc==0 and dec(raw).startswith('running ')
        apk=work/('Movie-v4.apk' if candidate else 'Movie.apk'); candidate_valid=False; candidate_sha=None
        if candidate:
            try:
                src=Path(candidate)
                if not src.is_file() or not (1_000_000<=src.stat().st_size<=256*1024*1024): raise ValueError('missing or invalid size')
                shutil.copyfile(src,apk)
                with zipfile.ZipFile(apk) as z:
                    if sum(x.file_size for x in z.infolist())>512*1024*1024 or 'AndroidManifest.xml' not in z.namelist() or z.testzip() is not None: raise ValueError('invalid APK archive')
            except (OSError,ValueError,zipfile.BadZipFile) as e: issue('La APK candidata no es un archivo completo y valido: '+type(e).__name__);apk=None
        else:
            rc,_,_=docker('cp',CONTAINER+':'+APK,str(apk),timeout=90)
            if rc!=0 or not apk.is_file(): issue('No se pudo copiar Movie.apk del contenedor.'); apk=None
        log('2/4 Inventario estatico...')
        if apk:
            try: static_audit(apk,work,out,fast=fast)
            except (OSError,ValueError,zipfile.BadZipFile) as e: issue('Inventario incompleto: '+type(e).__name__)
        if candidate and (out/'apk-inventory.json').is_file():
            inventory=from_json((out/'apk-inventory.json').read_bytes()) or {}; manifest=inventory.get('manifest',{}); andro=inventory.get('androguardManifest',{})
            package=manifest.get('package') or manifest.get('name') or andro.get('package'); version=manifest.get('versionCode') or andro.get('versionCode')
            report['candidateIdentity']={'package':package,'versionCode':version,'versionName':manifest.get('versionName') or andro.get('versionName')}
            candidate_sha=inventory.get('sha256');candidate_valid=bool(apk and package=='com.movievn.cinevi' and str(version)=='40000' and isinstance(candidate_sha,str))
            if candidate_valid: log('  Confirmada Movie 4.0.0 (com.movievn.cinevi, versionCode 40000).')
        if candidate and not candidate_valid: issue('Identidad 4.0 no confirmada: no se ejecuta otra APK.')
        log('3/4 Captura dinamica (arranque hasta 11 minutos, sin reiniciar servicios)...')
        remote='/tmp/movie-audit-'+os.urandom(8).hex(); owned=False; created=False; port=None; last=None
        if active and (not candidate or candidate_valid):
            rc,_,_=docker('exec',CONTAINER,'sh','-c','umask 077; mkdir "$1"','sh',remote)
            created=rc==0
            ctl=choose_ctl()
            ctl_path=remote+'/ctl.py'
            if created and ctl:
                rc,_,_=docker('cp',str(ctl),CONTAINER+':'+ctl_path)
                if rc: ctl_path='/tmp/ctl.py'
            else: ctl_path='/tmp/ctl.py'
            def ctl_cmd(*args): return docker('exec',CONTAINER,'python3',ctl_path,*args,timeout=35)
            def find_ports():
                rc,b,_=ctl_cmd('list')
                return rc,[m.group(1) for line in dec(b).splitlines() if candidate or 'Movie.apk' in line for m in [re.search(r'\bport\s+(\d+)',line)] if m]
            diagnostics=collections.Counter(); report['controlDiagnostics']=diagnostics
            verified_owned_port=False; startup_ms=None; navigation_deadline=0
            started=time.monotonic()
            def capture(label):
                nonlocal last
                last=None # Never navigate using an earlier tree if the current read failed.
                if not port: diagnostics['noPort']+=1; return False
                rc,b,_=ctl_cmd('@'+port,'ui','tree')
                data=from_json(b) if rc==0 else None
                if rc: diagnostics['treeCommandExit_'+str(rc)]+=1; return False
                if not isinstance(data,dict) or not isinstance(data.get('windows'),list): diagnostics['treeInvalidJsonOrShape']+=1; return False
                if re.search(r'login|activation|payment|account|profile|credential',str(data.get('activity','')),re.I): diagnostics['privateScreenSkipped']+=1; return False
                nodes=flat_tree(data); display=data.get('display',{}); display={k:display[k] for k in ('width','height','density') if isinstance(display.get(k),(int,float))} if isinstance(display,dict) else {}
                snap={'at':now(),'activity':ident(data.get('activity')),'revision':data.get('rev') if type(data.get('rev')) is int else None,'display':display,'nodes':nodes}
                if not nodes: diagnostics['emptyTree']+=1; return False
                filename=f'ui-{len(report["captures"])+1:02}.json';put(out/filename,snap)
                report['captures'].append({'file':filename,'label':label,'nodes':len(nodes),'activity':snap['activity']});last=snap
                log(f'  Captura {len(report["captures"])}: {len(nodes)} nodos');return True
            rc,ports=find_ports()
            if rc: issue('No se encontro ctl.py utilizable dentro del contenedor.')
            elif candidate and ports:
                log('  Hay una sesion activa; esperando hasta 120 s sin intervenir.')
                def poll_idle():
                    nonlocal rc,ports
                    rc,ports=find_ports()
                    return rc==0 and not ports,rc!=0
                wait_for_ready(poll_idle,time.monotonic()+120)
                if rc or ports: issue('Contenedor ocupado: se conserva la sesion existente y no se ejecuta 4.0.')
            elif len(ports)>1: issue('Varias instancias de Movie.apk: no se interviene en sesiones abiertas.')
            elif len(ports)==1:
                port=ports[0]; report['mode']='observe-existing'; log('  Instancia activa: solo lectura; esperando UI valida.')
                def poll_existing():
                    if capture('existing'): return True,False
                    _,current=find_ports()
                    return False,port not in current
                wait_for_ready(poll_existing,time.monotonic()+90)
                rc,ports=find_ports()
                if not last and not ports and rc==0:
                    log('  La instancia previa termino; preparando worker propio.')
                    port=None
                elif not last: issue('Instancia previa sin UI valida; no se reinicia ni se interfiere.')
            if rc==0 and not ports and not last:
                if not created: issue('No fue posible crear el directorio de auditoria privado.')
                elif available_mem()<1500: issue('Memoria disponible insuficiente para iniciar otra JVM.')
                else:
                    # No changes to the existing service or persistent data; the supervisor owns exactly one subprocess group.
                    worker_apk=APK; staged=True
                    if candidate:
                        worker_apk=remote+'/Movie-v4.apk'
                        rc,_,_=docker('cp',str(apk),CONTAINER+':'+worker_apk,timeout=90)
                        check,raw,_=docker('exec',CONTAINER,'python3','-c','import hashlib,sys; print(hashlib.sha256(open(sys.argv[1],"rb").read()).hexdigest())',worker_apk,timeout=45)
                        staged=rc==0 and check==0 and dec(raw).strip()==candidate_sha
                        if not staged: issue('Copia de la APK 4.0 no verificada; no se inicia.')
                        else: log('  APK 4.0 copiada y verificada en carpeta privada, sin sustituir /apks/Movie.apk.')
                    # Recheck idle after staging, since another interactive session may have started.
                    if candidate and staged:
                        rc,busy=find_ports()
                        if rc or busy: staged=False;issue('Se abrio otra sesion antes del arranque; se omite la ejecucion.')
                    if staged:
                        rc,_,_=docker('exec','-d',CONTAINER,'python3','-c',WORKER,remote,worker_apk)
                        if rc==0: owned=True; report['mode']='bounded-candidate-4.0' if candidate else 'bounded-worker';log('  Worker lanzado; esperando primera pantalla hasta 660 segundos...')
                        else: issue('No se pudo iniciar el worker de auditoria.')
            started=time.monotonic()
            if owned:
                next_progress=started+45
                def poll_startup():
                    nonlocal port,verified_owned_port,startup_ms,next_progress
                    rc,b,_=docker('exec',CONTAINER,'sh','-c','grep -m1 "control port" "$1"; grep -m1 "first-frame" "$1"','sh',remote+'/startup.log')
                    detected,frame=startup_markers(dec(b))
                    if detected: port=detected; verified_owned_port=True
                    if frame is not None and startup_ms is None:
                        startup_ms=frame; report['firstFrameMs']=frame; log(f'  Primera imagen: {frame/1000:.1f} segundos')
                    if time.monotonic()>=next_progress:
                        log(f'  Arranque: {int(time.monotonic()-started)} s; primera imagen={startup_ms is not None}; puerto confirmado={verified_owned_port}')
                        next_progress=time.monotonic()+45
                    if startup_ms is not None:
                        if not port and not candidate:
                            _,current=find_ports()
                            if len(current)==1: port=current[0] # read-only fallback; never navigate or save another session
                        if port and capture('startup') and last.get('activity') and 'splash' not in last['activity'].lower() and any(n.get('text') for n in last['nodes']): return True,False
                    code,_,_=docker('exec',CONTAINER,'test','-f',remote+'/done')
                    return False,code==0
                wait_for_ready(poll_startup,started+STARTUP_LIMIT)
            navigation_deadline=time.monotonic()+NAVIGATION_LIMIT
            if port:
                # Observe initial state and updates. Only navigate in a worker this run started.
                for i in range(3):
                    if time.monotonic()>navigation_deadline: break
                    capture('observation');time.sleep(6)
                seen=set()
                if owned and verified_owned_port and last:
                    # Collect another visible list page even if no named tabs are exposed.
                    previous=None
                    for _ in range(4):
                        if time.monotonic()>=navigation_deadline or not last.get('activity') or re.search(r'splash|login|activation|payment|player',last['activity'],re.I): break
                        signature=tuple((n.get('resId'),n.get('text')) for n in last['nodes'] if n.get('text'))
                        if signature==previous: break
                        previous=signature
                        area=scroll_area(last['nodes'],last['display'])
                        if not area or ctl_cmd('@'+port,'drag',*area)[0]!=0: break
                        time.sleep(3)
                        if not capture('scroll:initial'): break
                    for i in range(4):
                        if not last or time.monotonic()>navigation_deadline or re.search(r'splash|login|activation|payment|player',last.get('activity',''),re.I): break
                        tab=safe_tab(last['nodes'],seen)
                        if not tab: break
                        label,pt=tab;seen.add(label)
                        rc,_,_=ctl_cmd('@'+port,'tap',str(pt[0]),str(pt[1]))
                        if rc: break
                        time.sleep(5)
                        if not capture('tab:'+label): break
                        area=scroll_area(last['nodes'],last['display'])
                        if area and label!='search' and label!='buscar':
                            rc,_,_=ctl_cmd('@'+port,'drag',*area)
                            if rc==0:
                                time.sleep(3)
                                if not capture('scroll:'+label): break
            if owned:
                # Flush the recording when our own port was confirmed, then request the supervisor to stop only its own child.
                log('  Guardando resumen de red y cerrando worker propio...')
                if verified_owned_port and port: ctl_cmd('@'+port,'network','save')
                docker('exec',CONTAINER,'touch',remote+'/stop')
                stop_deadline=time.monotonic()+55
                while time.monotonic()<stop_deadline:
                    rc,_,_=docker('exec',CONTAINER,'test','-f',remote+'/done')
                    if rc==0: break
                    time.sleep(3)
                else: issue('El supervisor no confirmo su salida; los ficheros privados quedan en el contenedor.')
                for f in ('network.har','startup.log'):
                    docker('cp',CONTAINER+':'+remote+'/'+f,str(work/f),timeout=50)
                put(out/'network-summary.json',har_summary(work/'network.har'))
                if (work/'startup.log').exists(): put(out/'startup-summary.json',log_summary((work/'startup.log').read_text(errors='replace')))
            if created:
                done=not owned or docker('exec',CONTAINER,'test','-f',remote+'/done')[0]==0
                if done: docker('exec',CONTAINER,'rm','-rf',remote)
        elif not active: issue('Contenedor no activo; solo inventario estatico disponible.')
        if not report['captures']: issue('No se obtuvo una jerarquia UI valida.')
        report['finishedAt']=now();put(out/'report.json',report)
        log('4/4 Empaquetando resultados sin secretos...')
        tmp=output.with_name(output.name+'.tmp')
        with zipfile.ZipFile(tmp,'w',zipfile.ZIP_DEFLATED) as z:
            for f in sorted(out.iterdir()): z.write(f,f.name)
        with zipfile.ZipFile(tmp) as z:
            if z.testzip() is not None: raise RuntimeError('ZIP verification failed')
        os.chmod(tmp,0o600);os.replace(tmp,output)
        log(f'LISTO: {output} ({output.stat().st_size//1024+1} KiB)')
        log('Envia solo el ZIP generado por SFTP; no subas el APK, HAR crudo ni datos de sesion.')

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--output',type=Path,default=OUTPUT);parser.add_argument('--fast',action='store_true',help='skip heavy JADX decompilation; retain binary manifest and class index');parser.add_argument('--candidate',type=Path,help='local Movie 4.0 APK; never replaces configured APK');args=parser.parse_args()
    os.umask(0o077)
    with args.output.with_suffix('.lock').open('a') as lock:
        try: fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError: raise SystemExit('Ya hay una auditoria activa para esta salida.')
        main(args.output,fast=args.fast,candidate=args.candidate)
