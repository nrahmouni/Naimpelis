/* RiffanTV integration: same-origin exit, remote and touch navigation. */
(function(){
  'use strict';
  var tv = /[?&]platform=tv(?:&|$)/.test(location.search);
  if(tv) document.body.classList.add('riffan-tv-mode');
  function exit(){
    if(parent!==window){parent.postMessage({type:'riffan-racing-exit'},location.origin==='null'?'*':location.origin);return;}
    try { if(window.Game) window.Game.dispose(); } catch(e){}
    location.href='../../../';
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
  var selectedControl=null;
  function selectControl(el){if(!el)return;selectedControl=el;if(tv&&parent!==window){document.querySelectorAll('.riffan-remote-selected').forEach(function(n){n.classList.remove('riffan-remote-selected');});el.classList.add('riffan-remote-selected');}else el.focus();}
  if(tv){var style=document.createElement('style');style.textContent='.riffan-remote-selected{outline:3px solid #fff!important;outline-offset:3px}';document.head.appendChild(style);}
  function focusFirst(){
    var panel=activePanel();if(!panel)return;
    var list=candidates(panel);
    if(list.indexOf(selectedControl)<0)selectControl(list.indexOf(document.activeElement)>=0?document.activeElement:list[0]);
    return selectedControl;
  }
  function menuMove(dir,panel){
    var list=candidates(panel),a=selectedControl||document.activeElement;
    if(!list.length)return;
    if(list.indexOf(a)<0){selectControl(list[0]);return;}
    var ar=a.getBoundingClientRect(),x=ar.left+ar.width/2,y=ar.top+ar.height/2,best=null,score=Infinity;
    list.forEach(function(el){if(el===a)return;var r=el.getBoundingClientRect(),dx=r.left+r.width/2-x,dy=r.top+r.height/2-y;
      var p=dir==='ArrowLeft'?-dx:dir==='ArrowRight'?dx:dir==='ArrowUp'?-dy:dy;
      var q=dir==='ArrowLeft'||dir==='ArrowRight'?Math.abs(dy):Math.abs(dx);
      if(p>3&&p+q*3<score){score=p+q*3;best=el;}
    });if(best){selectControl(best);try{best.scrollIntoView({block:'nearest',inline:'nearest'});}catch(e){best.scrollIntoView(false);}}
  }
  function key(e){var codes={4:'Escape',8:'Escape',27:'Escape',10009:'Escape',461:'Escape',13:'Enter',23:'Enter',66:'Enter',32:'Enter',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown',19:'ArrowUp',20:'ArrowDown',21:'ArrowLeft',22:'ArrowRight'};var names={Back:'Escape',BrowserBack:'Escape',GoBack:'Escape',Accept:'Enter',Select:'Enter',OK:'Enter',Left:'ArrowLeft',Right:'ArrowRight',Up:'ArrowUp',Down:'ArrowDown',' ':'Enter',Space:'Enter'};if([4,8,27,166,461,10009].indexOf(e.keyCode||e.which)>=0||/^(Escape|Backspace|Back|BrowserBack|GoBack|NavigateBack|Return)$/.test(e.key||e.code||''))return 'Escape';return codes[e.keyCode||e.which]||names[e.key]||e.key||e.code;}
  var actions={ArrowLeft:'left',ArrowRight:'right',ArrowDown:'brake',ArrowUp:'accel',Enter:'nitro'};
  var releaseTimers={};
  function remoteAction(k,down){
    var a=actions[k];if(!a)return;
    clearTimeout(releaseTimers[k]);InputManager.remotePress(a,down);
    // Some remotes send repeating keydown without reliable keyup.
    if(down)releaseTimers[k]=setTimeout(function(){InputManager.remotePress(a,false);},800);
  }
  function clearRemote(){
    Object.keys(releaseTimers).forEach(function(k){clearTimeout(releaseTimers[k]);});
    InputManager.clearInput();
  }
  function handleRemote(k,down,repeat){
    if(k!=='Escape'&&!actions[k])return false;
    if(!down){remoteAction(k,false);return true;}
    if(k==='Escape'&&parent!==window){if(!repeat)exit();return true;}
    var panel=activePanel();
    if(k==='Escape'){
      if(repeat)return true;
      clearRemote();
      if(window.Game&&window.Game.state==='racing'){window.Game.togglePause();focusFirst();}
      else if(panel&&panel.id==='pause-menu'){if(window.Game)window.Game.togglePause();}
      else if(panel&&panel.id!=='main-menu'){var back=panel.querySelector('.back-btn,#result-menu');if(back)back.click();else exit();}
      else if(window.Game&&window.Game.state==='countdown'){window.Game.dispose();window.Game=null;document.getElementById('game-canvas').classList.add('hidden');MenuSystem.showMainMenu();}
      else exit();
      return true;
    }
    if(panel){
      if(k==='Enter'){var selected=focusFirst();if(selected&&selected.click&&!repeat)selected.click();}
      else if(selectedControl&&selectedControl.type==='range'&&(k==='ArrowLeft'||k==='ArrowRight')){
        var field=selectedControl;field.value=String(Number(field.value)+(k==='ArrowRight'?1:-1)*Number(field.step||1));field.dispatchEvent(new Event('input',{bubbles:true}));
      }else menuMove(k,panel);
      return true;
    }
    remoteAction(k,true);
    return true;
  }
  if(tv){
    window.riffanRacingRemote=function(data){
      if(!data||data.type!=='riffan-racing-remote')return false;
      return handleRemote(data.key,!!data.down,!!data.repeat);
    };
    window.addEventListener('message',function(e){
      if(e.source!==parent||e.origin!==location.origin)return;
      window.riffanRacingRemote(e.data);
    });
    function listenRemote(e,down){
      if(handleRemote(key(e),down,!!e.repeat)){e.preventDefault();e.stopImmediatePropagation();}
    }
    window.addEventListener('keydown',function(e){listenRemote(e,true);},true);
    window.addEventListener('keyup',function(e){listenRemote(e,false);},true);
    window.addEventListener('blur',clearRemote);
    var observer=new MutationObserver(function(){focusFirst();});
    Array.prototype.forEach.call(document.querySelectorAll('.screen,#pause-menu,#race-result'),function(el){observer.observe(el,{attributes:true,attributeFilter:['class']});});
    document.addEventListener('click',function(){setTimeout(focusFirst,0);});
    setTimeout(focusFirst,100);
    if(parent!==window)parent.postMessage({type:'riffan-racing-ready'},location.origin==='null'?'*':location.origin);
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
