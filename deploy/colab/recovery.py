"""One interactive GPU lease per local OpenCode bridge, allocated on demand."""
import base64, json, os, re, secrets, signal, subprocess, time
from pathlib import Path
from http.server import HTTPServer
from types import SimpleNamespace

class Lease:
    def __init__(self, app):
        self.app = app
        self.root = app.ROOT
        self.file = self.root/'lease-name'
        self.name = self.file.read_text().strip() if self.file.exists() else ''
        if not re.fullmatch('riffan-[0-9a-f]{8}', self.name):
            self.name = ''
        self.checked = self.until = self.last = self.born = 0
        self.error = ''
        self.ready = False

    def report(self, label):
        (self.root/'status').write_text(time.strftime('%H:%M:%S UTC ',time.gmtime())+label+'\n')

    def run(self,*args,code='',timeout=25):
        p=subprocess.run([str(self.root/'env/bin/colab'),*args],input=code,
                         text=True,capture_output=True,timeout=timeout)
        return p.returncode,p.stdout,p.stderr

    def sessions(self):
        rc,out,err=self.run('sessions')
        if rc or 'authoriz' in err.lower():
            raise RuntimeError('No se pudo verificar Colab. Comprueba el acceso de Google.')
        names=re.findall(r'\[([^\]]+)\][^\n]*Hardware:',out)
        if not names and 'No active sessions found' not in out:
            raise RuntimeError('Respuesta de sesiones desconocida. No se asigna otra GPU.')
        return names

    def ensure(self):
        now=time.monotonic()
        if self.ready and now-self.checked<30:return
        names=self.sessions()
        if self.name and self.name in names:
            self.ready=True
            self.checked=now
            if not self.born:self.born=now
            return
        self.ready=False
        if names:
            raise RuntimeError('Hay otra sesion de Colab activa. No se duplicara el consumo.')
        self.name='riffan-'+secrets.token_hex(4)
        self.file.write_text(self.name)
        order=['H100','A100','G4','L4']
        cache=self.root/'last-gpu'
        if cache.exists() and cache.read_text() in order:
            order.insert(0,order.pop(order.index(cache.read_text())))
        for gpu in order:
            self.report('Solicitando '+gpu)
            rc,out,err=self.run('--public-api','new','-s',self.name,'--gpu',gpu,timeout=110)
            if rc:
                names=self.sessions()
                if self.name not in names:
                    message=out+err
                    reason=next((x for x in ('502','503','504','412','401','403','429','rejected accelerator','timed out','Allocation refused') if x in message),'CLI')
                    self.report(gpu+' '+reason)
                    if not names and reason in ('rejected accelerator','502','503','504') and gpu!=order[-1]:
                        continue
                    raise RuntimeError('Colab no asigno '+gpu+' ('+reason+'). Reintento pausado 120 s.')
            self.ready=True
            self.checked=self.born=time.monotonic()
            cache.write_text(gpu)
            self.report('Asignada '+gpu)
            return
        raise RuntimeError('No hay GPU compatible disponible.')

    def execute(self,body):
        source=''.join(json.loads((self.root/'lab.ipynb').read_text())['cells'][0]['source'])
        source=source.split("    run('npm'")[0].replace('modelo = "Coder"','modelo = selected')
        payload=base64.b64encode(json.dumps(body).encode()).decode()
        code="import base64,json,requests\nsetup="+repr(source)+"\nbody=json.loads(base64.b64decode('"+payload+"'))\n"
        code+=(self.root/'infer.py').read_text()
        self.report('Ejecutando '+body['model'])
        rc,out,err=self.run('exec','-s',self.name,'--timeout','420',code=code,timeout=450)
        if not rc and 'RIFFAN_BEGIN' in out:
            return json.loads(base64.b64decode(out.split('RIFFAN_BEGIN')[-1].split('RIFFAN_END')[0]))
        label=next((x for x in ('OutOfMemoryError','NameError','TimeoutError','ModuleNotFoundError','HTTPError','RuntimeError','No space left','401','403','404','429') if x in out+err),'exec')
        raise RuntimeError('Fallo en Colab: '+label)

    def infer(self,body):
        if time.monotonic()<self.until:return {'error':{'message':self.error}}
        try:
            self.ensure()
            try:result=self.execute(body)
            except (RuntimeError,subprocess.TimeoutExpired):
                self.ready=False
                if self.name in self.sessions():raise
                self.ensure()
                result=self.execute(body)
            self.report('Respuesta recibida de '+body['model'])
            return result
        except Exception as e:
            self.error=str(e) if isinstance(e,RuntimeError) else 'Colab: '+type(e).__name__
            self.until=time.monotonic()+120
            self.report(self.error)
            return {'error':{'message':self.error}}
        finally:
            self.last=time.monotonic()

    def release(self):
        if not self.name:return
        self.ready=False
        try:
            if self.name in self.sessions():
                rc,_,_=self.run('stop','-s',self.name,timeout=60)
                if rc:raise RuntimeError()
            self.name=''
            self.file.unlink(missing_ok=True)
            self.report('En espera. GPU liberada.')
        except Exception:
            self.last=time.monotonic()
            self.born=0
            self.report('No se pudo confirmar la liberacion de GPU.')

def serve(namespace):
    app=SimpleNamespace(**namespace)
    os.environ.update(app.colab_env())
    os.environ.update(COLAB_CLI_ASSIGN_RETRIES='0',COLAB_CLI_REQUEST_TIMEOUT='85')
    lease=Lease(app)
    namespace['infer']=lease.infer
    with HTTPServer(('127.0.0.1',app.PORT),app.Handler) as server:
        server.timeout=3
        server.ready=True
        server.error=None
        signal.signal(signal.SIGTERM,lambda *_:exit(0))
        lease.report('En espera de una peticion de OpenCode.')
        lease.last=time.monotonic()
        try:
            while True:
                server.handle_request()
                now=time.monotonic()
                if lease.name and (now-lease.last>600 or (lease.born and now-lease.born>3600)):
                    lease.release()
        finally:lease.release()
