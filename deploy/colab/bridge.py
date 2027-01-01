"""Interactive, loopback-only OpenCode provider. Run in a private terminal."""
import base64, json, os, secrets, subprocess, tempfile, time
from pathlib import Path
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
PORT = 18761
models = {'Ornith-1.5-9B':'Ornith 1.5 9B · Q4_K_M', 'Coder':'Qwen3 Coder 30B', 'Coder-Huihui':'Huihui Coder 30B', 'Qwen36-Huihui':'Huihui Qwen3.6 27B'}
session = 'riffan-' + secrets.token_hex(4)
endpoint = 'http://127.0.0.1:18761/v1'
key = ROOT/'key'

def install():
    path = Path.home()/'.config/opencode/opencode.json'
    cfg = json.loads(path.read_text())
    if not key.exists():
        key.write_text(secrets.token_hex(32))
    provider = dict(name='Google Colab', package='@opencode/ai/providers/openai-compatible',
        settings=dict(baseURL=endpoint,apiKey=key.read_text(),timeout=600000),
        models={k:dict(name=v,limit=dict(context=16384,output=3072)) for k,v in models.items()})
    old = cfg['providers'].get('riffan-colab')
    if old:
        if old.get('package') != provider['package'] or any(
            old.get('settings', {}).get(k) != provider['settings'][k] for k in ('baseURL','apiKey')
        ):
            raise ValueError('Provider already exists with different connection settings')
        provider = dict(old, models={**provider['models'], **old.get('models', {})})
    cfg['providers']['riffan-colab']=provider
    if old != provider:
        with (path.parent/('before-colab-'+str(time.time_ns())+'.bak')).open('xb') as f:
            f.write(path.read_bytes())
        temp=path.with_suffix('.riffan-tmp')
        with temp.open('x') as f: json.dump(cfg,f,indent=2)
        temp.replace(path)
    print('Google Colab:',list(models))

def cli(command,*args,**kw):
    return subprocess.run([str(ROOT/'env/bin/colab'),command,'-s',session,*args],check=True,**kw)

def infer(body):
    payload = base64.b64encode(json.dumps(body).encode()).decode()
    code = "import base64,json,requests\nbody=json.loads(base64.b64decode('"+payload+"'))\n"+(ROOT/'infer.py').read_text()
    out = cli('exec','--timeout','480',input=code,text=True,capture_output=True,timeout=540).stdout
    return json.loads(base64.b64decode(out.split('RIFFAN_BEGIN')[-1].split('RIFFAN_END')[0]))

class Handler(BaseHTTPRequestHandler):
    def send(self,status,data,mime='application/json'):
        raw=data if isinstance(data,bytes) else json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if urlparse(self.path).path!='/v1/models':return self.send(404,{})
        if not secrets.compare_digest(self.headers.get('Authorization',''),'Bearer '+key.read_text()):
            return self.send(401,{})
        self.send(200,dict(object='list',data=[dict(id=k,object='model',owned_by='riffan') for k in models]))

    def do_POST(self):
        if urlparse(self.path).path!='/v1/chat/completions':return self.send(404,{})
        if not secrets.compare_digest(self.headers.get('Authorization',''),'Bearer '+key.read_text()):
            return self.send(401,{})
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 0<n<=512000:return self.send(413,{})
            req=json.loads(self.rfile.read(n))
            if req['model'] not in models or not isinstance(req['messages'],list):return self.send(400,{})
            body={k:req[k] for k in ('model','messages','tools','tool_choice','temperature','top_p','stop') if k in req}
            body['max_tokens']=min(3072,max(1,int(req.get('max_tokens') or 2048)))
        except Exception:return self.send(400,{})
        try:
            self.server.used=True
            result=infer(body)
            if 'error' in result:return self.send(400,result)
            if not req.get('stream'):return self.send(200,result)
            choice=result['choices'][0]
            delta=choice['message']
            for i,call in enumerate(delta.get('tool_calls') or []):call['index']=i
            chunk=dict(id=result['id'],model=body['model'],created=int(time.time()),object='chat.completion.chunk')
            pieces=[dict(chunk,choices=[dict(index=0,delta=delta,finish_reason=None)]),
                    dict(chunk,choices=[dict(index=0,delta={},finish_reason=choice['finish_reason'])],usage=result.get('usage',{}))]
            self.send(200,(''.join('data: '+json.dumps(x)+'\n\n' for x in pieces)+'data: [DONE]\n\n').encode(),'text/event-stream')
        except Exception:
            self.send(502,dict(error=dict(message='Colab no respondió. Comprueba GPU, sesión y tamaño de contexto.')))

def start():
    with HTTPServer(('127.0.0.1',PORT),Handler) as server,tempfile.TemporaryDirectory(dir='/run') as private:
        os.environ.update(PYTHONPATH=str(ROOT),PYTHON_KEYRING_BACKEND='sessionring.Session',RIFFAN_TMP=private)
        from startup import allocate,status
        allocate(cli)
        try:
            source=''.join(json.loads((ROOT/'lab.ipynb').read_text())['cells'][0]['source'])
            source=source.split("    run('npm'")[0].replace('modelo = "Coder"','modelo = selected')
            cli('exec','--timeout','90',input='setup='+repr(source)+'\n',text=True,timeout=120)
            status('Listo. Elige Google Colab en OpenCode. Ctrl+C para terminar.')
            server.timeout=5
            end=time.monotonic()+3600
            idle=time.monotonic()+600
            while time.monotonic()<min(end,idle):
                server.handle_request()
                if getattr(server,'used',False):
                    idle=time.monotonic()+600
                    server.used=False
        finally:
            cli('stop',timeout=90)

if __name__=='__main__':
    import sys
    os.umask(0o077)
    if sys.argv[1:]==['install']:install()
    elif sys.argv[1:]==['start']:start()
