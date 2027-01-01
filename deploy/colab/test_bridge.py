import json, tempfile, threading, urllib.request, urllib.error
from pathlib import Path
import bridge
with tempfile.TemporaryDirectory() as d, bridge.HTTPServer(('127.0.0.1',0),bridge.Handler) as s:
    bridge.key=Path(d)/'key'
    bridge.key.write_text('test')
    bridge.infer=lambda b:dict(id='x',choices=[dict(message=dict(role='assistant',content='OK'),finish_reason='stop')])
    t=threading.Thread(target=s.handle_request)
    t.start()
    req=urllib.request.Request('http://127.0.0.1:%s/v1/models'%s.server_port,headers={'Authorization':'Bearer test'})
    with urllib.request.urlopen(req) as r:
        assert 'Ornith-1.5-9B' in [item['id'] for item in json.load(r)['data']]
    t.join()
    for auth,stream,expected in [('wrong',False,401),('test',False,200),('test',True,200)]:
        t=threading.Thread(target=s.handle_request)
        t.start()
        req=urllib.request.Request('http://127.0.0.1:%s/v1/chat/completions'%s.server_port,json.dumps(dict(model='Ornith-1.5-9B' if stream else 'Coder',messages=[],stream=stream)).encode(),{'Authorization':'Bearer '+auth})
        try:r=urllib.request.urlopen(req)
        except urllib.error.HTTPError as e:r=e
        assert r.status==expected
        if expected==200:assert (b'[DONE]' if stream else b'OK') in r.read()
        t.join()
print('PASS')
