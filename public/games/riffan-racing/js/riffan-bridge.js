/* RiffanTV integration: same-origin exit, remote and touch navigation. */
(function(){
  'use strict';
  var tv = /[?&]platform=tv(?:&|$)/.test(location.search);
  if(tv) document.body.classList.add('riffan-tv-mode');
  function exit(){
    try { if(window.Game) window.Game.dispose(); } catch(e){}
    if(parent!==window) parent.postMessage({type:'riffan-racing-exit'},location.origin==='null'?'*':location.origin);
    else location.href='../../../';
  }
  ['riffan-exit','riffan-pause-exit'].forEach(function(id){var el=document.getElementById(id);if(el)el.onclick=exit;});
  function visible(el){return !!(el&&el.getBoundingClientRect().width&&el.getBoundingClientRect().height&&!el.disabled&&!el.closest('.hidden'));}
  function activePanel(){
    var err=document.getElementById('riffan-engine-error');if(visible(err))return err;
    var paused=document.getElementById('pause-menu'), result=document.getElementById('race-result');
    if(visible(paused))return paused;if(visible(result))return result;
    var screens=document.querySelectorAll('.screen');for(var i=0;i<screens.length;i++)if(visible(screens[i]))return screens[i];
    return null;
  }
  function candidates(panel){
    if(!panel)return [];
    var list=Array.prototype.slice.call(panel.querySelectorAll('button,input,select,.track-card,.car-card,.color-swatch,.toggle'));
    return list.filter(function(e){if(!visible(e)||e.classList.contains('locked')||e.getAttribute('aria-disabled')==='true')return false;if(e.tabIndex<0)e.tabIndex=0;return true;});
  }
  function focusFirst(){
    var panel=activePanel();if(!panel)return;
    var list=candidates(panel);
    if(list.length&&list.indexOf(document.activeElement)<0)list[0].focus();
  }
  function menuMove(dir,panel){
    var list=candidates(panel),a=document.activeElement;
    if(!list.length)return;
    if(list.indexOf(a)<0){list[0].focus();return;}
    var ar=a.getBoundingClientRect(),x=ar.left+ar.width/2,y=ar.top+ar.height/2,best=null,score=Infinity;
    list.forEach(function(el){if(el===a)return;var r=el.getBoundingClientRect(),dx=r.left+r.width/2-x,dy=r.top+r.height/2-y;
      var p=dir==='ArrowLeft'?-dx:dir==='ArrowRight'?dx:dir==='ArrowUp'?-dy:dy;
      var q=dir==='ArrowLeft'||dir==='ArrowRight'?Math.abs(dy):Math.abs(dx);
      if(p>3&&p+q*3<score){score=p+q*3;best=el;}
    });if(best){best.focus();try{best.scrollIntoView({block:'nearest',inline:'nearest'});}catch(e){best.scrollIntoView(false);}}
  }
  function key(e){var codes={4:'Escape',8:'Escape',27:'Escape',10009:'Escape',461:'Escape',13:'Enter',23:'Enter',66:'Enter',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown',19:'ArrowUp',20:'ArrowDown',21:'ArrowLeft',22:'ArrowRight'};return codes[e.keyCode]||e.code||e.key;}
  var actions={ArrowLeft:'left',ArrowRight:'right',ArrowDown:'brake',ArrowUp:'accel',Enter:'nitro'};
  if(tv){
    window.addEventListener('keydown',function(e){
      var k=key(e),panel=activePanel();
      if(k==='Escape'){
        e.preventDefault();e.stopImmediatePropagation();InputManager.clearInput();
        if(window.Game&&window.Game.state==='racing'){window.Game.togglePause();focusFirst();}
        else if(panel&&panel.id==='pause-menu'){window.Game.togglePause();}
        else if(panel&&panel.id!=='main-menu'){var back=panel.querySelector('.back-btn,#result-menu');if(back)back.click();else exit();}
        else exit();
        return;
      }
      if(panel&&(/^Arrow/.test(k)||k==='Enter')){
        e.preventDefault();e.stopImmediatePropagation();
        if(k==='Enter'){focusFirst();if(document.activeElement&&document.activeElement.click&&!e.repeat)document.activeElement.click();}
        else if(document.activeElement&&document.activeElement.type==='range'&&(k==='ArrowLeft'||k==='ArrowRight')){
          var field=document.activeElement;field.value=String(Number(field.value)+(k==='ArrowRight'?1:-1)*Number(field.step||1));field.dispatchEvent(new Event('input',{bubbles:true}));
        }else menuMove(k,panel);
        return;
      }
      if(!panel&&actions[k]){e.preventDefault();e.stopImmediatePropagation();InputManager.mobilePress(actions[k],true);}
    },true);
    window.addEventListener('keyup',function(e){var k=key(e);if(actions[k])InputManager.mobilePress(actions[k],false);},true);
    var observer=new MutationObserver(function(){focusFirst();});
    Array.prototype.forEach.call(document.querySelectorAll('.screen,#pause-menu,#race-result'),function(el){observer.observe(el,{attributes:true,attributeFilter:['class']});});
    document.addEventListener('click',function(){setTimeout(focusFirst,0);});
    setTimeout(focusFirst,100);
  }
  var touchMap={'m-left':'left','m-right':'right','m-accel':'accel','m-brake':'brake','mobile-nitro':'nitro','mobile-drift':'drift'};
  Object.keys(touchMap).forEach(function(id){var el=document.getElementById(id);if(!el)return;el.addEventListener('touchcancel',function(){InputManager.mobilePress(touchMap[id],false);});});
  function reportFailure(){
    if(document.getElementById('riffan-engine-error'))return;
    var root=document.createElement('div');root.id='riffan-engine-error';root.setAttribute('role','alert');
    root.innerHTML='<h2>No se ha podido iniciar el motor 3D</h2><p>El dispositivo necesita un navegador con WebGL y aceleración gráfica.</p><button type="button">Volver a RiffanTV</button>';
    root.querySelector('button').onclick=exit;document.body.appendChild(root);root.querySelector('button').focus();
  }
  if(typeof THREE==='undefined')reportFailure();
  window.addEventListener('error',function(e){if(/WebGL|THREE|context lost/i.test(String(e.message||'')))reportFailure();});
  ['game-canvas','menu-bg-canvas'].forEach(function(id){var el=document.getElementById(id);if(el)el.addEventListener('webglcontextlost',function(e){e.preventDefault();reportFailure();});});
})();
