from recovery import Lease
from types import SimpleNamespace
from tempfile import TemporaryDirectory
from pathlib import Path
with TemporaryDirectory() as d:
    lease=Lease(SimpleNamespace(ROOT=Path(d)))
    active=[]
    calls=[]
    def run(*args,**kwargs):
        if args[0]=="--public-api":args=args[1:]
        calls.append(args[0])
        if args[0]=='new':active.append(args[2])
        if args[0]=='stop':active.remove(args[2])
        return 0,'\n'.join('['+x+'] id | Hardware: L4' for x in active) or 'No active sessions found',''
    lease.run=run
    lease.execute=lambda body: {'ok':True}
    body={'model':'Coder'}
    assert lease.infer(body)==lease.infer(body)=={'ok':True}
    assert calls.count('new')==1
    def drop(body):
        active.clear()
        lease.execute=lambda b:{'ok':True}
        raise RuntimeError()
    lease.execute=drop
    assert lease.infer(body)=={'ok':True} and calls.count('new')==2
    lease.release()
    active.append('other')
    assert 'error' in lease.infer(body)
    lease.release()
    assert active==['other'] and calls.count('new')==2
    print('PASS')
