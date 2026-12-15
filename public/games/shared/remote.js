/* Shared TV remote adapter for imported games. Each game keeps its own gameplay logic. */
(function(){
  'use strict';
  var game=document.currentScript.getAttribute('data-game');
  var tv=/[?&]platform=tv(?:&|$)/.test(location.search);
  function exit(){if(parent!==window)parent.postMessage({type:'riffan-racing-exit'},location.origin==='null'?'*':location.origin);else location.href='../../../';}
  var exitButton=document.createElement('button');
  exitButton.type='button';exitButton.id='riffan-game-exit';exitButton.textContent='← RiffanTV';
  exitButton.style.cssText='position:fixed;z-index:110;bottom:8px;left:8px;background:#171b20;color:white;border:1px solid #ffffff55;border-radius:6px;padding:7px 10px;font:600 12px Arial;cursor:pointer;pointer-events:auto;';
  exitButton.onclick=exit;document.body.appendChild(exitButton);
  if(!tv && parent!==window && /[?&]embedded=1(?:&|$)/.test(location.search)) exitButton.style.display='none';
  var synthetic=false,held={},timers={},lastPanel=null,selected=null,okDown=false,okTimer=null,okRelease=null;
  if(!tv){if((game==='floodlight'||game==='glasswake'||game==='dragon')&&navigator.maxTouchPoints>0)installTouch();return;}
  document.body.classList.add('riffan-tv-mode');
  document.addEventListener('focusin',function(e){if(e.target&&e.target.matches('button,[role="button"],input,select'))selected=e.target;});
  var codes={4:'Escape',8:'Escape',27:'Escape',10009:'Escape',461:'Escape',13:'Enter',23:'Enter',66:'Enter',32:'Enter',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown',19:'ArrowUp',20:'ArrowDown',21:'ArrowLeft',22:'ArrowRight'};
  var names={Back:'Escape',BrowserBack:'Escape',GoBack:'Escape',Accept:'Enter',Select:'Enter',OK:'Enter',Left:'ArrowLeft',Right:'ArrowRight',Up:'ArrowUp',Down:'ArrowDown',' ':'Enter',Space:'Enter'};
  function key(e){if([4,8,27,166,461,10009].indexOf(e.keyCode||e.which)>=0||/^(Escape|Backspace|Back|BrowserBack|GoBack|NavigateBack|Return)$/.test(e.key||e.code||''))return 'Escape';return codes[e.keyCode||e.which]||names[e.key]||e.key||e.code;}
  function visible(e){if(!e||e.disabled||e.closest('[hidden],.hidden,[aria-hidden="true"]'))return false;var r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden';}
  function panel(){
    if(game==='dragon'){return document.querySelector('.dr-screens.is-on')||(!document.body.dataset.gameReady?document.body:null);}
    if(game==='floodlight'){return document.querySelector('#screens .screen') || (!document.body.dataset.gameReady?document.body:null);}
    if(game==='glasswake'){return document.querySelector('.screen.is-open') || (!document.body.dataset.gameReady?document.body:null);}
    if(game==='orbit'||game==='orbit2'){
      var boot=document.getElementById('boot');if(visible(boot))return boot;
      var dialog=document.getElementById('dialog-layer');if(visible(dialog))return dialog;
      var hud=document.getElementById('game-hud');if(visible(hud))return null;
      return document.getElementById('interface')||document.body;
    }
    var loader=document.getElementById('loading-screen');if(visible(loader))return loader;
    var failure=document.getElementById('no-webgl');if(failure&&failure.classList.contains('visible'))return failure;
    var screens=document.querySelectorAll('#settings-panel,.screen');
    for(var i=0;i<screens.length;i++)if(visible(screens[i]))return screens[i];
    return null;
  }
  function candidates(p){
    var a=Array.prototype.filter.call(p.querySelectorAll('button:not(:disabled),[role="button"],input,select'),visible);
    if(p.id!=='dialog-layer'&&p.id!=='settings-panel'&&a.indexOf(exitButton)<0)a.push(exitButton);
    return a;
  }
  function choose(el){if(!el)return;selected=el;try{el.focus({preventScroll:true});}catch(e){el.focus();}}
  function focus(p){var a=candidates(p);if(a.indexOf(selected)<0)selected=a.indexOf(document.activeElement)>=0?document.activeElement:(p.querySelector('#diff-play-btn,#start-btn,[data-action="play"],#restart-btn,[data-go],#title-prompt,#glass-retry')||a[0]);if(a.indexOf(selected)<0)selected=a[0];return selected;}
  function move(p,k){
    var a=candidates(p),current=focus(p);if(!current)return;
    var r=current.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,best=null,score=Infinity;
    a.forEach(function(el){if(el===current)return;var q=el.getBoundingClientRect(),dx=q.left+q.width/2-x,dy=q.top+q.height/2-y;
      var d=k==='ArrowLeft'?-dx:k==='ArrowRight'?dx:k==='ArrowUp'?-dy:dy;
      var s=k==='ArrowLeft'||k==='ArrowRight'?Math.abs(dy):Math.abs(dx);
      if(d>2&&d+s*3<score){score=d+s*3;best=el;}
    });if(best){choose(best);try{best.scrollIntoView({block:'nearest',inline:'nearest'});}catch(e){best.scrollIntoView(false);}}
  }
  function send(k,down,repeat){
    synthetic=true;
    try{window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{key:k==='Space'?' ':k,code:k,bubbles:true,cancelable:true,repeat:!!repeat}));}finally{synthetic=false;}
  }
  function release(k){clearTimeout(timers[k]);if(held[k])send(k,false,false);delete held[k];}
  function clear(){Object.keys(held).forEach(release);clearTimeout(okTimer);clearTimeout(okRelease);if(okDown==='shoot')send('KeyJ',false,false);if(okDown==='dragon-flame'){send('KeyE',false,false);send('ShiftLeft',false,false);}okDown=false;}
  function footballOK(down){
    if(!down){if(!okDown)return;clearTimeout(okTimer);clearTimeout(okRelease);if(okDown==='shoot')send('KeyJ',false,false);else {send('KeyK',true,false);send('KeyK',false,false);}okDown=false;return;}
    if(!okDown){okDown='pass';okTimer=setTimeout(function(){if(okDown==='pass'){okDown='shoot';send('KeyJ',true,false);}},260);}
    clearTimeout(okRelease);okRelease=setTimeout(function(){footballOK(false);},950);
  }
  function dragonOK(down){
    if(!down){
      if(!okDown)return;
      clearTimeout(okTimer);clearTimeout(okRelease);
      if(okDown==='dragon-jump'){send('Space',true,false);send('Space',false,false);}
      if(okDown==='dragon-flame'){send('KeyE',false,false);send('ShiftLeft',false,false);}
      okDown=false;return;
    }
    if(!okDown){okDown='dragon-jump';okTimer=setTimeout(function(){if(okDown==='dragon-jump'){okDown='dragon-flame';send('KeyE',true,false);send('ShiftLeft',true,false);}},300);}
    clearTimeout(okRelease);okRelease=setTimeout(function(){dragonOK(false);},950);
  }
  function installTouch(){
    var layer=document.createElement('div');layer.id='riffan-touch';layer.style.cssText='position:fixed;inset:auto 0 42px;z-index:90;display:none;align-items:end;justify-content:space-between;padding:0 12px;pointer-events:none;';
    var style=document.createElement('style');style.textContent='#riffan-touch .rtouch{pointer-events:auto;touch-action:none;user-select:none;min-width:48px;min-height:44px;background:#142332cc;border:1px solid #ffffff88;border-radius:10px;color:white;font:700 15px Arial;padding:8px}#riffan-touch .rtouch:active{background:#447989}#riffan-touch .rtouch-dir{display:grid;grid-template-columns:repeat(3,48px);gap:3px;grid-template-areas:". up ." "left down right"}#riffan-touch .rtouch-actions{display:grid;grid-template-columns:repeat(2,minmax(48px,auto));gap:5px}';document.head.appendChild(style);
    function button(container,label,code,area){var b=document.createElement('button');b.type='button';b.textContent=label;b.className='rtouch';if(area)b.style.gridArea=area;function up(e){e.preventDefault();send(code,false,false);}b.addEventListener('pointerdown',function(e){e.preventDefault();try{b.setPointerCapture(e.pointerId);}catch(err){}send(code,true,false);});b.addEventListener('pointerup',up);b.addEventListener('pointercancel',up);b.addEventListener('lostpointercapture',up);container.appendChild(b);}
    var dir=document.createElement('div');dir.className='rtouch-dir';[['↑','ArrowUp','up'],['←','ArrowLeft','left'],['↓','ArrowDown','down'],['→','ArrowRight','right']].forEach(function(v){button(dir,v[0],v[1],v[2]);});layer.appendChild(dir);
    var actions=document.createElement('div');actions.className='rtouch-actions';(game==='floodlight'?[['Pase','KeyK'],['Tiro','KeyJ'],['Cambiar','KeyE'],['Sprint','ShiftLeft'],['Pausa','KeyP']]:game==='dragon'?[['Saltar','Space'],['Fuego','KeyE'],['Correr','ShiftLeft'],['Pausa','Escape']]:[['Esquivar','ShiftLeft'],['Pausa','Escape']]).forEach(function(v){button(actions,v[0],v[1]);});layer.appendChild(actions);document.body.appendChild(layer);
    function update(){layer.style.display=!panel()?'flex':'none';}new MutationObserver(update).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','data-game-ready']});update();
  }
  function action(k,down,repeat){
    if(!/^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Enter|Escape)$/.test(k||''))return false;
    var mapped=k==='Enter'?(game==='glasswake'?'ShiftLeft':'Space'):k;
    if(!down){if(game==='floodlight'&&k==='Enter')footballOK(false);else if(game==='dragon'&&k==='Enter')dragonOK(false);else release(mapped);return true;}
    var p=panel();
    if(k==='Escape'){
      if(!repeat){clear();if(parent!==window)exit();else if(!p){send(game==='serpentine'?'Space':'Escape',true,false);send(game==='serpentine'?'Space':'Escape',false,false);}else exit();}
      return true;
    }
    if(p){clear();if(k==='Enter'){var target=focus(p);if(!repeat&&target&&target.click)target.click();}else move(p,k);return true;}
    if(game==='floodlight'&&k==='Enter'){footballOK(true);return true;}
    if(game==='dragon'&&k==='Enter'){dragonOK(true);return true;}
    if((game==='serpentine'&&mapped==='Space'||game==='glasswake'&&mapped==='ShiftLeft')&&repeat)return true;
    clearTimeout(timers[mapped]);send(mapped,true,!!held[mapped]);held[mapped]=true;
    timers[mapped]=setTimeout(function(){release(mapped);},850);return true;
  }
  window.riffanRacingRemote=function(d){return !!d&&d.type==='riffan-racing-remote'&&action(d.key,!!d.down,!!d.repeat);};
  window.addEventListener('message',function(e){if(e.source===parent&&e.origin===location.origin)window.riffanRacingRemote(e.data);});
  function onKey(e,down){if(!synthetic&&action(key(e),down,!!e.repeat)){e.preventDefault();e.stopImmediatePropagation();}}
  window.addEventListener('keydown',function(e){onKey(e,true);},true);
  window.addEventListener('keyup',function(e){onKey(e,false);},true);
  window.addEventListener('blur',clear);
  var queued=false;
  function refresh(){queued=false;var p=panel();if(p!==lastPanel){clear();lastPanel=p;if(p)choose(focus(p));}}
  new MutationObserver(function(){if(!queued){queued=true;requestAnimationFrame(refresh);}}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','hidden']});
  refresh();
  if(parent!==window)parent.postMessage({type:'riffan-racing-ready'},location.origin==='null'?'*':location.origin);
})();
