import subprocess,time
selected=body['model']
if globals().get('loaded')!=selected or engine.poll()!=None:
    if 'engine' in globals() and engine.poll()==None:
        engine.terminate()
        engine.wait(timeout=15)
    loaded=activo=None
    exec(setup)
    with (root/'engine.log').open('w') as log:
        engine=subprocess.Popen([str(binary),'-m',weights,'--alias',selected,'--host','127.0.0.1','--port','18081','-ngl','99','-c','16384','-np','1','--jinja','-ctk','q8_0','-ctv','q8_0','-fa','on'],env=env,stdout=log,stderr=log)
    for _ in range(120):
        if engine.poll()!=None:raise RuntimeError('llama-server')
        try:
            if requests.get('http://127.0.0.1:18081/health',timeout=2).ok:break
        except requests.RequestException:pass
        time.sleep(1)
    else:raise TimeoutError()
    loaded=selected
if selected=="Qwen36-Huihui" and not body.get("tools"):
    body["chat_template_kwargs"]={"enable_thinking":False}
reply=requests.post('http://127.0.0.1:18081/v1/chat/completions',json=body,timeout=400)
print('RIFFAN_BEGIN'+base64.b64encode(reply.content).decode()+'RIFFAN_END')
