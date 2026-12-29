"""Log only allowlisted status codes, never the OAuth flow or CLI output."""
import os, re, subprocess, threading, time
from pathlib import Path

def status(label):
    msg=time.strftime('%H:%M:%S UTC ',time.gmtime())+label
    print(msg,flush=True)
    Path(__file__).with_name('status').write_text(msg+'\n')

def classify(line):
    if 'Allocation refused' in line: return '412: limite de sesiones o capacidad'
    if 'Backend rejected accelerator' in line: return '400: L4 rechazada'
    if 'timed out' in line or 'ReadTimeout' in line: return 'Tiempo de espera agotado'
    if 'invalid_grant' in line: return 'Google rechazo el codigo OAuth'
    match=re.search(r'HTTP (502|503|504|403|401|429)\b',line)
    if match:return 'Google HTTP '+match[1]
    if 'Assignment request failed' in line:return 'Google reintentando asignacion'
    return None

def allocate(cli):
    status('Solicitando L4. Completa la autorizacion en esta terminal')
    done=threading.Event()
    def report():
        start=time.monotonic()
        while not done.wait(30):
            if (Path(os.environ['RIFFAN_TMP'])/'oauth').exists():
                status('OAuth recibido. Esperando L4. %d s'%int(time.monotonic()-start))
    threading.Thread(target=report,daemon=True).start()
    import sys
    reasons=[]
    def mirror(reader):
        line=''
        with reader:
            while char:=reader.read(1):
                sys.stderr.write(char)
                sys.stderr.flush()
                if char=='\n':
                    label=classify(line)
                    if label: reasons.append(label)
                    line=''
                else:line=(line+char)[-512:]
    r,w=os.pipe()
    thread=threading.Thread(target=mirror,args=(os.fdopen(r,errors='replace'),),daemon=True)
    thread.start()
    try:
        with os.fdopen(w,'w') as stream:
            cli('new','--gpu','L4',timeout=480,stderr=stream)
    except subprocess.CalledProcessError as e:
        thread.join(2)
        status('Fallo L4. '+(reasons[-1] if reasons else 'Salida %d'%e.returncode))
        raise SystemExit(1)
    except subprocess.TimeoutExpired:
        status('Tiempo agotado. Comprueba sesiones en Colab antes de repetir')
        raise SystemExit(1)
    finally:
        done.set()
    status('L4 asignada. Preparando el entorno')
