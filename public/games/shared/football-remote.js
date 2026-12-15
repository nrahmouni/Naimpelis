/* Local MIT football games: shared D-pad / iframe input. */
(function(){'use strict';
var id=document.currentScript.getAttribute('data-game'),tv=/[?&]platform=tv(?:&|$)/.test(location.search),embedded=/[?&]embedded=1(?:&|$)/.test(location.search);
var codes={4:'Escape',8:'Escape',27:'Escape',166:'Escape',461:'Escape',10009:'Escape',13:'Enter',23:'Enter',66:'Enter',32:'Enter',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown',19:'ArrowUp',20:'ArrowDown',21:'ArrowLeft',22:'ArrowRight'},names={Back:'Escape',BrowserBack:'Escape',GoBack:'Escape',NavigateBack:'Escape',Backspace:'Escape',OK:'Enter',Select:'Enter',Accept:'Enter',' ':'Enter'};
var held={},timers={},active=null,synthetic=false;
function exit(){clear();if(parent!==window)parent.postMessage({type:'riffan-racing-exit'},location.origin==='null'?'*':location.origin);else location.href='../../../';}
function visible(el){if(!el||el.disabled||el.closest('[hidden],.hidden,[aria-hidden="true"]'))return false;var r=el.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(el).visibility!=='hidden';}
function panel(){var list=id==='pitchduel'?document.querySelectorAll('#menu,#pauseOv,#overOv'):id==='padishooter'?document.querySelectorAll('#overlay .screen'):document.querySelectorAll('[id$="Screen"]');for(var i=0;i<list.length;i++)if(visible(list[i]))return list[i];return null;}
function items(p){return Array.prototype.filter.call(p.querySelectorAll('button,select,[role="button"],input[type="checkbox"]'),visible);}
function choose(el){if(el){active=el;try{el.focus({preventScroll:true});}catch(e){el.focus();}try{el.scrollIntoView({block:'nearest',inline:'nearest'});}catch(e){}}}
function get(p){var a=items(p);if(a.indexOf(active)<0){var preferred=p.querySelector('#playBtn,#btn-1p,#quickMatchBtn,#btn-setup-start,#difficultyStartBtn');choose(a.indexOf(preferred)>=0?preferred:a[0]);}return active;}
function menu(p,k,repeat){var a=items(p),el=get(p);if(!el)return;
 if(k==='Enter'){if(!repeat){if(el.tagName==='SELECT'){if(el.options.length){el.selectedIndex=(el.selectedIndex+1)%el.options.length;el.dispatchEvent(new Event('change',{bubbles:true}));}}else el.click();}return;}
 if(el.tagName==='SELECT'&&(k==='ArrowLeft'||k==='ArrowRight')){if(el.options.length){el.selectedIndex=(el.selectedIndex+(k==='ArrowRight'?1:-1)+el.options.length)%el.options.length;el.dispatchEvent(new Event('change',{bubbles:true}));}return;}
 var r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,best=null,score=Infinity;
 a.forEach(function(e){if(e===el)return;var q=e.getBoundingClientRect(),dx=q.left+q.width/2-x,dy=q.top+q.height/2-y,d=k==='ArrowLeft'?-dx:k==='ArrowRight'?dx:k==='ArrowUp'?-dy:dy,side=k==='ArrowLeft'||k==='ArrowRight'?Math.abs(dy):Math.abs(dx);if(d>2&&d+side*2<score){score=d+side*2;best=e;}});
 if(!best&&(k==='ArrowDown'||k==='ArrowUp'))best=a[(a.indexOf(el)+(k==='ArrowDown'?1:a.length-1))%a.length];choose(best);}
function send(k,down,repeat){var code=id==='pitchduel'&&k==='Enter'?'KeyS':id==='soccerfive'&&k==='Enter'?'Space':k;synthetic=true;try{window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{key:code==='Space'?' ':code,code:code,bubbles:true,cancelable:true,repeat:!!repeat}));}finally{synthetic=false;}}
function release(k){clearTimeout(timers[k]);if(held[k])send(k,false,false);delete held[k];}
function clear(){Object.keys(held).forEach(release);}
function action(k,down,repeat){if(!/^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Enter|Escape)$/.test(k||''))return false;if(k==='Escape'){if(down&&!repeat)exit();return true;}if(!down){release(k);return true;}var p=panel();if(p){clear();menu(p,k,repeat);return true;}if(id==='padishooter'&&repeat)return true;clearTimeout(timers[k]);send(k,true,!!held[k]);held[k]=true;timers[k]=setTimeout(function(){release(k);},800);return true;}
window.riffanRacingRemote=function(d){return !!d&&d.type==='riffan-racing-remote'&&action(d.key,!!d.down,!!d.repeat);};
window.addEventListener('message',function(e){if(e.source===parent&&e.origin===location.origin)window.riffanRacingRemote(e.data);});
function onKey(e,down){if(synthetic)return;var k=names[e.key]||codes[e.keyCode||e.which]||e.key;if((tv||k==='Escape')&&action(k,down,!!e.repeat)){e.preventDefault();e.stopImmediatePropagation();}}
window.addEventListener('keydown',function(e){onKey(e,true);},true);window.addEventListener('keyup',function(e){onKey(e,false);},true);window.addEventListener('blur',clear);document.addEventListener('visibilitychange',clear);
if(!embedded){var b=document.createElement('button');b.textContent='← Riffan TV';b.type='button';b.style.cssText='position:fixed;bottom:5px;left:5px;z-index:9999;background:#15263e;color:white;border:1px solid #fff8;border-radius:6px;padding:5px 9px;font:600 12px Arial;';b.onclick=exit;document.body.appendChild(b);}
if(tv){document.body.classList.add('riffan-football-tv');var style=document.createElement('style');style.textContent='button:focus,select:focus,input:focus{outline:3px solid #ffe875!important;outline-offset:3px}';document.head.appendChild(style);var prev=null;var scan=function(){var p=panel();if(p!==prev){clear();active=null;prev=p;if(p)get(p);}};new MutationObserver(scan).observe(document.body,{subtree:true,attributes:true,attributeFilter:['class','hidden','style']});scan();}
document.body.dataset.gameReady='true';if(parent!==window)parent.postMessage({type:'riffan-racing-ready'},location.origin==='null'?'*':location.origin);
})();