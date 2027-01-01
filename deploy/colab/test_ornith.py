import json
from pathlib import Path
from unittest.mock import patch
from tempfile import TemporaryDirectory
import bridge

model = 'Ornith-1.5-9B'
lab = Path(__file__).resolve().parents[2]/'public/colab/RiffanTV-OpenCode.ipynb'
cells = json.loads(lab.read_text())['cells']
for cell in cells:
    if cell['cell_type']=='code':
        compile(''.join(cell['source']), 'notebook', 'exec')
source = ''.join(cells[0]['source'])
compile(source.split("    run('npm'")[0].replace('modelo = "Coder"', 'modelo = selected'), 'setup','exec')
assert model in bridge.models and model in source and model+'-Q4_K_M.gguf' in source
with TemporaryDirectory() as tmp, patch.object(Path,'home',return_value=Path(tmp)), patch.object(bridge,'key',Path(tmp)/'key'):
    path = Path(tmp)/'.config/opencode/opencode.json'
    path.parent.mkdir(parents=True)
    path.write_text('{"providers":{}}')
    bridge.install()
    config = json.loads(path.read_text())
    models = config['providers']['riffan-colab']['models']
    del models[model]
    models['custom'] = {'name':'custom'}
    path.write_text(json.dumps(config))
    bridge.install()
    updated = path.read_bytes()
    restored = json.loads(updated)['providers']['riffan-colab']['models']
    assert model in restored and restored['custom']==models['custom']
    bridge.install()
    assert updated == path.read_bytes()
