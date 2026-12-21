#!/usr/bin/env python3
"""Maintenance for the existing RiffanTV APKSim service; no APK modification."""
import argparse
import datetime as dt
import json
import os
from pathlib import Path
import re
import subprocess as sp
import sys
import time
import urllib.error
import urllib.request
import zipfile

BASE = Path('/opt/rbtv-apksim')
NAME = 'rbtv-apksim'
JAR = '/opt/apksim/work/apksim.jar'
LOCAL = 'http://127.0.0.1:8095/rbtvplus/'
PUBLIC = 'https://riffantv.duckdns.org/rbtvplus/'
MARKER = 'riffan-tv-player-v1'
CSS = '''
/* riffan-tv-player-v1 */
html.riffan-tv-root, body.riffan-tv {height:100%;margin:0;overflow:hidden;background:#000;}
body.riffan-tv main {flex:1 1 0;min-height:0;padding:0;gap:0;flex-direction:column;background:#000;}
body.riffan-tv #stage {flex:1 1 0;height:auto;min-height:0;margin:0;overflow:hidden;}
body.riffan-tv #bezel {padding:0;border-radius:0;box-shadow:none;background:#000;}
body.riffan-tv #screen {border-radius:0;}
body.riffan-tv #overlay {inset:0;border-radius:0;}
body.riffan-tv aside {width:auto;flex-shrink:0;border:0;}
body.riffan-tv #riffan-tv-tools {display:flex;justify-content:center;align-items:center;gap:6px;padding:4px 8px max(4px, env(safe-area-inset-bottom));background:#101010;flex-shrink:0;}
body.riffan-tv #riffan-tv-tools button {background:#191919;color:#fff;border:1px solid #444;border-radius:6px;min-height:34px;padding:5px 12px;font-size:12px;}
body.riffan-tv #riffan-tv-tools button:focus-visible {outline:3px solid #fff;}
'''
JS = '''
// riffan-tv-player-v1: preserve original APK, permissions and external-link filters.
if (embed && document.body.classList.contains("bare") && !viewer) {
  document.documentElement.classList.add("riffan-tv-root");
  document.body.classList.add("riffan-tv");
  const sound = $("sound");
  sound.checked = true; // sessionQuery requests audio from the server at its first start.
  canvas.tabIndex = 0;
  const bar = document.createElement("div");
  bar.id = "riffan-tv-tools";
  const addControl = (label, action) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = label;
    b.addEventListener("click", action); bar.appendChild(b); return b;
  };
  addControl("Atrás", () => { send("back"); markInput(); canvas.focus({preventScroll:true}); });
  const audioBtn = addControl("Sonido: sí", () => {
    sound.checked = !sound.checked;
    sound.dispatchEvent(new Event("change"));
    audioBtn.textContent = sound.checked ? "Sonido: sí" : "Sonido: no";
    audioBtn.setAttribute("aria-pressed", String(sound.checked));
  });
  audioBtn.setAttribute("aria-pressed", "true");
  addControl("Teclado", () => { keys.focus({preventScroll:true}); });
  addControl("Pantalla completa", async () => {
    try {
      if (document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
    } catch (_) { /* browser may not allow fullscreen; the page still fits the viewport */ }
    fit(); canvas.focus({preventScroll:true});
  });
  document.body.appendChild(bar);
  // Real user gestures unlock Web Audio; a simulated click would not.
  const unlockSound = () => { if (sound.checked) audioContext(); };
  document.addEventListener("click", unlockSound, true);
  document.addEventListener("pointerup", unlockSound, true);
  document.addEventListener("keydown", unlockSound, true);
  canvas.addEventListener("pointerdown", () => canvas.focus({preventScroll:true}));
  // Non-editable surface receives remote keys without activating the mobile IME.
  document.addEventListener("keydown", e => {
    if (!ws || ws.readyState !== 1 || ended || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(e.target.tagName)) return;
    if (e.target && e.target.isContentEditable) return;
    if (["Escape","BrowserBack","GoBack","Backspace"].includes(e.key) || [461,10009].includes(e.keyCode)) {
      e.preventDefault(); send("back"); markInput(); return;
    }
    const k = {ArrowUp:"DPAD_UP",ArrowDown:"DPAD_DOWN",ArrowLeft:"DPAD_LEFT",ArrowRight:"DPAD_RIGHT",Enter:"DPAD_CENTER", " ":"DPAD_CENTER"}[e.key];
    if (k) {e.preventDefault(); send("key " + k + " 1"); markInput();}
  });
  document.addEventListener("fullscreenchange", fit);
  if (window.ResizeObserver) new ResizeObserver(fit).observe($("stage"));
}
'''
FIT_OLD = 'const s = Math.max(0.05, Math.min((stage.clientWidth - 20) / w, (stage.clientHeight - 20) / h, 1 / Math.max(1, devicePixelRatio)));'
FIT_NEW = '''const s = document.body.classList.contains("riffan-tv")
    ? Math.max(0.05, Math.min(stage.clientWidth / w, stage.clientHeight / h))
    : Math.max(0.05, Math.min((stage.clientWidth - 20) / w, (stage.clientHeight - 20) / h, 1 / Math.max(1, devicePixelRatio)));'''
START = 'if (redirecting) { /* on its way to the folder\'s address */ }'


def patch_html(html):
    if MARKER in html:
        if 'id = "riffan-tv-tools"' not in html or 'sound.checked = true' not in html:
            raise RuntimeError('Parche anterior incompleto')
        return html
    for token in ('</style>', FIT_OLD, START):
        if html.count(token) != 1:
            raise RuntimeError('Version de interfaz no reconocida: ' + token[:40])
    for token in ('function audioContext()', 'function sessionQuery()', 'const keys =', 'function fit()', 'const embed ='):
        if token not in html:
            raise RuntimeError('Falta API de interfaz: ' + token)
    out = html.replace('</style>', CSS + '\n</style>', 1).replace(FIT_OLD, FIT_NEW, 1).replace(START, JS + '\n' + START, 1)
    return out


def patch_jar(src, dst):
    with zipfile.ZipFile(src) as inp:
        matches = [x for x in inp.namelist() if x.endswith('/serve.html')]
        if len(matches) != 1:
            raise RuntimeError('No se encontro una unica interfaz serve.html')
        name = matches[0]
        old = inp.read(name).decode('utf-8')
        new = patch_html(old)
        for marker in ('riffan-manual-keyboard', 'External navigation blocked', 'Advertising link blocked'):
            if marker in old and marker not in new:
                raise RuntimeError('No se ha conservado: ' + marker)
        with zipfile.ZipFile(dst, 'w') as out:
            out.comment = inp.comment
            for info in inp.infolist():
                out.writestr(info, new.encode() if info.filename == name else inp.read(info))
    with zipfile.ZipFile(dst) as check:
        if check.testzip() is not None or MARKER not in check.read(name).decode():
            raise RuntimeError('JAR modificado no supera validacion ZIP')
    return new


def run(*a, check=True):
    p = sp.run(a, text=True, stdout=sp.PIPE, stderr=sp.PIPE)
    if check and p.returncode:
        # Do not echo arbitrary stderr: it can contain credentials or app URLs.
        raise RuntimeError(f'{a[0]} {a[1]} fallo (codigo {p.returncode})')
    return p


def show(s):
    print(s, flush=True)


def request(path, auth=True):
    headers = {'Authorization': 'Bearer ' + (BASE/'config/token').read_text().strip()} if auth else {}
    with urllib.request.urlopen(urllib.request.Request(LOCAL + path, headers=headers), timeout=5) as r:
        return r.read()


def ready(expect_patch=True):
    for _ in range(40):
        try:
            if request('api/health', False).strip() == b'ok':
                body = request('').decode()
                if not expect_patch or MARKER in body:
                    return True
        except (OSError, ValueError, urllib.error.URLError):
            pass
        time.sleep(2)
    return False


def report():
    show('\n=== DIAGNOSTICO DE REPRODUCCION ===')
    try:
        with zipfile.ZipFile(BASE/'apks/RBTV.apk') as z:
            libs = sorted(n for n in z.namelist() if n.startswith('lib/') and n.endswith('.so'))
            show('ABI: ' + ', '.join(sorted({n.split('/')[1] for n in libs})))
            show('Bibliotecas: ' + ', '.join(sorted({n.split('/')[-1] for n in libs})))
        show('Host: ' + os.uname().machine)
        st = json.loads(request('api/status'))
        sessions = st.get('sessions', [])
        if isinstance(sessions, dict): sessions = list(sessions.values())
        if not isinstance(sessions, list): sessions = []
        show(f'Sesiones activas: {len(sessions)}')
        # Classify log lines without exposing sources, session identifiers or credentials.
        patterns = {
            'biblioteca nativa incompatible': r'UnsatisfiedLinkError|wrong ELF|wrong architecture|dlopen failed|cannot load.*\.so|no native library',
            'decodificador de video ausente': r'no decoder|DecoderInitializationException|No suitable decoder|unsupported.*(?:codec|video)|MediaCodec.*(?:error|failed)',
            'reproductor': r'ExoPlaybackException|PlaybackException|PlayerError|BehindLiveWindow|Source error',
            'red/DNS/TLS': r'UnknownHostException|SSLHandshakeException|ConnectException|SocketTimeoutException|Network is unreachable|HTTP (?:403|404|5\d\d)',
            'WebView': r'WebView.*(?:error|failed|unsupported)|net::ERR_',
            'audio': r'AudioTrack.*(?:error|failed)|AudioSink.*(?:error|failed)|audio.*no decoder',
        }
        counts = dict.fromkeys(patterns, 0)
        logs = []
        for s in sessions:
            sid = s.get('id', '') if isinstance(s, dict) else ''
            if re.fullmatch(r'[0-9a-f]{12}', sid):
                try: logs.append(request('api/sessions/' + sid + '/log').decode(errors='replace'))
                except OSError: pass
        for log in logs:
            for k, pattern in patterns.items(): counts[k] += len(re.findall(pattern, log, re.I))
        for k, v in counts.items(): show(f'{k}: {v}')
        if not logs: show('Sin log de sesion activa; abrir un video para obtener evidencia.')
        show('DNS configurado: ' + run('docker','inspect',NAME,'--format','{{json .HostConfig.Dns}}').stdout.strip())
        show(run('docker','stats','--no-stream','--format','CPU={{.CPUPerc}} RAM={{.MemUsage}}',NAME,check=False).stdout.strip())
    except (OSError, ValueError, RuntimeError) as e:
        show('Diagnostico parcial: ' + type(e).__name__)


def replace_flag(cmd, key, value):
    if key in cmd:
        i = cmd.index(key)
        if i + 1 >= len(cmd): raise RuntimeError('Parametro incompleto: ' + key)
        cmd[i+1] = str(value)
    else: cmd += [key, str(value)]


def restore(backup):
    if not re.fullmatch(r'rbtv-apksim-riffan-backup-\d{8}-\d{6}', backup):
        raise RuntimeError('Nombre de respaldo no valido')
    run('docker','inspect',backup)
    run('docker','rm','-f',NAME,check=False)
    run('docker','rename',backup,NAME)
    run('docker','start',NAME)
    show('Contenedor original restaurado.')


def install(dns):
    if os.geteuid() != 0: raise RuntimeError('Ejecutar como root en el VPS')
    if not (BASE/'apks/RBTV.apk').is_file() or not (BASE/'config/token').is_file():
        raise RuntimeError('Faltan APK o configuracion existente')
    old = json.loads(run('docker','inspect',NAME).stdout)[0]
    cfg, host = old['Config'], old['HostConfig']
    cmd = list(cfg.get('Cmd') or [])
    if not cmd or cmd[0] != 'serve' or '--base-path' not in cmd or cmd[cmd.index('--base-path')+1] != '/rbtvplus' or '--token' not in cmd:
        raise RuntimeError('Configuracion no reconocida; no se ha modificado nada')
    if 'dokploy-network' not in old['NetworkSettings']['Networks'] or host.get('Privileged'):
        raise RuntimeError('Red o privilegios no esperados; no se ha modificado nada')
    if not ready(False): raise RuntimeError('El servicio original no esta listo; no se ha modificado nada')
    report()
    stamp = dt.datetime.now().strftime('%Y%m%d-%H%M%S')
    work = BASE/'backups'/('riffan-player-'+stamp)
    work.mkdir(parents=True, mode=0o700)
    original, patched = work/'original.jar', work/'apksim.jar'
    run('docker','cp',NAME+':'+JAR,str(original))
    html = patch_jar(original,patched)
    # Check JS syntax when node is present. The page has a main inline script.
    import shutil
    if shutil.which('node'):
        scripts = re.findall(r'<script(?:\s[^>]*)?>(.*?)</script>',html,re.S|re.I)
        for i,s in enumerate(scripts):
            if not s.strip(): continue
            file = work/f'check-{i}.js'; file.write_text(s)
            run('node','--check',str(file)); file.unlink()
    # Preserve the exact image and all application options, plus existing bind/volume mounts.
    replace_flag(cmd,'--idle',10800)
    if '--no-shell' not in cmd: cmd.append('--no-shell')
    args = ['docker','run','-d','--name',NAME,'--restart','unless-stopped','--network','dokploy-network','--memory',str(host.get('Memory') or 2147483648), '--cpus',str((host.get('NanoCpus') or 2000000000)/1e9), '-p','127.0.0.1:8095:8080']
    for m in old.get('Mounts',[]):
        if m['Destination'] == JAR: continue
        if m['Type'] == 'bind': src=m['Source']
        elif m['Type'] == 'volume': src=m['Name']
        else: raise RuntimeError('Montaje no compatible; no se ha modificado nada')
        args += ['-v',src+':'+m['Destination']+(':ro' if not m['RW'] else ':rw')]
    # Bind the patched JAR: it survives a Docker restart. Keep the prior image/container intact for rollback.
    patched.chmod(0o644)
    args += ['-v',str(patched)+':'+JAR+':ro']
    dns_list = ['94.140.14.14','94.140.15.15'] if dns else host.get('Dns') or []
    for d in dns_list: args += ['--dns',d]
    extras = dict(x.split(':',1) for x in host.get('ExtraHosts') or [] if ':' in x)
    if dns:
        extras.update({x:'0.0.0.0' for x in ('gift.click2prize.com','click2prize.com','tuvlo.biz')})
    for h, ip in extras.items(): args += ['--add-host',h+':'+ip]
    # Custom environment, if any, stays in a private local file; never printed or included in Git.
    image_cfg=json.loads(run('docker','image','inspect',old['Image']).stdout)[0]['Config']
    defaults=set(image_cfg.get('Env') or [])
    custom=[e for e in cfg.get('Env') or [] if e not in defaults]
    if custom:
        if any('\n' in e or '\r' in e for e in custom): raise RuntimeError('Entorno no compatible')
        env=work/'container.env'; env.write_text('\n'.join(custom)+'\n'); env.chmod(0o600);args += ['--env-file',str(env)]
    if cfg.get('Entrypoint') != image_cfg.get('Entrypoint'):
        raise RuntimeError('Entrypoint personalizado; no se ha modificado nada')
    args += [old['Image']] + cmd
    backup=NAME+'-riffan-backup-'+stamp
    show('\n=== INSTALANDO INTERFAZ, DNS Y SESIONES ===')
    run('docker','stop',NAME)
    try:
        run('docker','rename',NAME,backup)
    except BaseException:
        run('docker','start',NAME,check=False);raise
    try:
        run(*args)
        if not ready(): raise RuntimeError('No se pudo validar la interfaz nueva')
        if dns and run('docker','exec',NAME,'getent','ahostsv4','example.com',check=False).returncode:
            raise RuntimeError('El DNS alternativo no resuelve; se conserva el contenedor original')
        if dns:
            for domain in ('gift.click2prize.com','click2prize.com','tuvlo.biz'):
                out=run('docker','exec',NAME,'getent','ahostsv4',domain,check=False).stdout
                if any(line.split()[0]!='0.0.0.0' for line in out.splitlines() if line.split()):
                    raise RuntimeError('No se confirma bloqueo local del dominio')
        # Keep security (Traefik still provides authentication); check unauthenticated local page is not exposed.
        try:
            request('',False)
            raise RuntimeError('La pagina local no exige autenticacion')
        except urllib.error.HTTPError as e:
            if e.code not in (401,403): raise
        state=BASE/'backups'/'riffan-player-last.json'; state.write_text(json.dumps({'backup':backup,'jar':str(patched)}));state.chmod(0o600)
    except BaseException:
        show('Fallo de validacion. Restaurando contenedor original...')
        restore(backup);raise
    show('OK: interfaz servida y autenticacion conservada. DNS: '+('filtrado' if dns else 'sin cambios'))
    show('URL: '+PUBLIC)
    show('Abre Chrome, pulsa una fuente de video y espera; el estado HTTP no prueba reproduccion.')
    show('Esperando hasta 90 s para recoger diagnostico de la sesion...')
    for _ in range(18):
        try:
            if json.loads(request('api/status')).get('sessions'):
                time.sleep(25);break
        except (OSError,ValueError): pass
        time.sleep(5)
    report()
    show('FIN. La reproduccion y el sonido se deben confirmar en el navegador.')


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--diagnose',action='store_true');p.add_argument('--rollback',action='store_true');p.add_argument('--no-dns',action='store_true')
    a=p.parse_args()
    if a.rollback: restore(json.loads((BASE/'backups'/'riffan-player-last.json').read_text())['backup'])
    elif a.diagnose: report()
    else: install(not a.no_dns)

if __name__=='__main__':
    try: main()
    except (RuntimeError,OSError,ValueError,KeyError,IndexError) as e:
        print('ERROR:',str(e) if isinstance(e,RuntimeError) else type(e).__name__,file=sys.stderr);sys.exit(1)
