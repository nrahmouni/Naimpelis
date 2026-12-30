"""Enable on a host with persistent colab_env and an existing systemd unit."""
from pathlib import Path
import shutil
p=Path(__file__).with_name('bridge.py')
src=p.read_text()
assert 'def colab_env(' in src and "def infer(body)" in src
old="elif sys.argv[1:]==['start']:start()"
new="elif sys.argv[1:]==['start']:\n        from recovery import serve\n        serve(globals())"
assert old in src or new in src
if old in src:
    backup=p.with_suffix('.before-recovery')
    if not backup.exists():shutil.copy2(p,backup)
    src=src.replace(old,new)
    compile(src,str(p),'exec')
    tmp=p.with_suffix('.tmp')
    tmp.write_text(src)
    tmp.replace(p)
