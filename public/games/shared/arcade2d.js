/* Riffan Originals 2D. Local Canvas games; no network or external dependencies. */
(function(){
'use strict';
var id=document.body.getAttribute('data-arcade'), canvas=document.getElementById('board'), c=canvas.getContext('2d'), W=960,H=540;
var panel=document.getElementById('panel'),play=document.getElementById('play'),leave=document.getElementById('leave'),msg=document.getElementById('message'),stage=document.getElementById('stage'),scoreEl=document.getElementById('score'),life=document.getElementById('life');
var tv=/[?&]platform=tv(?:&|$)/.test(location.search), touch=!tv&&('ontouchstart' in window||navigator.maxTouchPoints>0);
var colors={starfall:'#70f8ff',prismbreak:'#fc7dd9',moonrunner:'#a7f873',vaultshift:'#ffcf70',iceclash:'#80baff'}, accent=colors[id], limits={starfall:8,prismbreak:12,moonrunner:10,vaultshift:15,iceclash:3};
var keys={},timers={},running=false,level=1,score=0,hp=3,best=0,last=0,clock=0,fx=[],s={},selected=0,raf=0,paused=false;
try{best=Number(localStorage.getItem('riffan.arcade.best.'+id))||0;}catch(e){}
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
function rand(a,b){return a+Math.random()*(b-a);}
function hit(a,b){return a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;}
function rect(x,y,w,h,col){c.fillStyle=col;c.fillRect(x,y,w,h);}
function line(x,y,x2,y2,col,w){c.strokeStyle=col;c.lineWidth=w||1;c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke();}
function circle(x,y,r,col){c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();}
function label(t,x,y,size,col,align){c.font='bold '+size+'px Arial';c.fillStyle=col||'#fff';c.textAlign=align||'left';c.fillText(t,x,y);}
function glow(x,y,r,col){var g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);}
function burst(x,y,col,n){for(var i=0;i<n;i++)fx.push({x:x,y:y,vx:rand(-190,190),vy:rand(-190,190),life:rand(.2,.65),col:col});if(fx.length>180)fx.splice(0,fx.length-180);}
function particles(dt){for(var i=fx.length-1;i>=0;i--){var p=fx[i];p.life-=dt;if(p.life<=0){fx.splice(i,1);continue;}p.x+=p.vx*dt;p.y+=p.vy*dt;c.globalAlpha=Math.min(1,p.life*3);rect(p.x,p.y,3,3,p.col);}c.globalAlpha=1;}
function backdrop(top,bottom){var g=c.createLinearGradient(0,0,0,H);g.addColorStop(0,top);g.addColorStop(1,bottom);rect(0,0,W,H,g);}
function stars(){for(var i=0;i<100;i++){var x=(i*137.31)%W,y=(i*83.13+clock*(12+i%4*10))%H;circle(x,y,i%7===0?1.8:.8,i%5===0?'#99c5ff':'#63739f');}}
function clear(){Object.keys(timers).forEach(function(k){clearTimeout(timers[k]);});keys={};timers={};}
function exit(){clear();running=false;cancelAnimationFrame(raf);if(parent!==window)parent.postMessage({type:'riffan-racing-exit'},location.origin==='null'?'*':location.origin);else location.href='../../../';}
function focusMenu(n){selected=n;[play,leave][n].focus();}
function menu(message,button){running=false;clear();panel.hidden=false;document.body.classList.remove('touch-playing');msg.textContent=message+' · Récord: '+best;play.textContent=button;focusMenu(0);}
function save(){if(score>best){best=score;try{localStorage.setItem('riffan.arcade.best.'+id,String(best));}catch(e){}}}
function lose(){save();menu('Fin de partida · '+score+' puntos','Reintentar');}
function advance(){score+=500;save();if(level>=limits[id]){menu('¡Juego completado! '+score+' puntos','Nueva partida');return;}level++;init();}
function damage(){hp--;if(hp<=0)lose();}
function begin(){level=1;score=0;hp=3;clock=0;fx=[];panel.hidden=true;running=true;paused=false;clear();if(touch)document.body.classList.add('touch-playing');init();}
function action(k,down,repeat){
 if(k==='Escape'){if(down&&!repeat)exit();return true;}
 if(!/^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Enter)$/.test(k))return false;
 if(!down){delete keys[k];clearTimeout(timers[k]);return true;}
 if(!running){if(!repeat){if(k==='ArrowDown'||k==='ArrowRight')focusMenu(1);if(k==='ArrowUp'||k==='ArrowLeft')focusMenu(0);if(k==='Enter')[play,leave][selected].click();}return true;}
 var fresh=!keys[k];keys[k]=true;clearTimeout(timers[k]);if(tv)timers[k]=setTimeout(function(){delete keys[k];},950);
 if(id==='vaultshift'&&(fresh||repeat)){if(k==='Enter'){undo();}else moveBox(k);}
 if(id==='prismbreak'&&k==='Enter')s.serve=false;
 if(id==='moonrunner'&&(k==='Enter'||k==='ArrowUp')&&fresh&&s.ground){s.vy=-570;s.ground=false;burst(s.x+15,s.y+34,accent,8);}
 if(id==='iceclash'&&k==='Enter'&&fresh&&s.boost<=0){s.boost=.2;}
 if(id==='starfall'&&k==='Enter'&&fresh)shoot();
 return true;
}
function keyboard(e,down){var map={4:'Escape',8:'Escape',27:'Escape',166:'Escape',461:'Escape',10009:'Escape',13:'Enter',23:'Enter',66:'Enter',32:'Enter',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown',19:'ArrowUp',20:'ArrowDown',21:'ArrowLeft',22:'ArrowRight'};var name=e.key||e.code||'';var k=/^(Escape|Backspace|Back|BrowserBack|GoBack|NavigateBack)$/.test(name)?'Escape':map[e.keyCode||e.which]||({OK:'Enter',Accept:'Enter',Select:'Enter',Space:'Enter',' ':'Enter',Left:'ArrowLeft',Right:'ArrowRight',Up:'ArrowUp',Down:'ArrowDown'})[name]||name;if(action(k,down,!!e.repeat)){e.preventDefault();e.stopPropagation();}}
window.riffanRacingRemote=function(d){return !!d&&d.type==='riffan-racing-remote'&&action(d.key,!!d.down,!!d.repeat);};
window.addEventListener('message',function(e){if(e.source===parent&&e.origin===location.origin)window.riffanRacingRemote(e.data);});
window.addEventListener('keydown',function(e){keyboard(e,true);},true);window.addEventListener('keyup',function(e){keyboard(e,false);},true);
window.addEventListener('blur',clear);document.addEventListener('visibilitychange',function(){clear();last=0;});
play.onclick=begin;leave.onclick=exit;document.getElementById('back').onclick=exit;
Array.prototype.forEach.call(document.querySelectorAll('[data-key]'),function(b){var k=b.getAttribute('data-key');function down(e){e.preventDefault();if(b.setPointerCapture&&e.pointerId!=null)try{b.setPointerCapture(e.pointerId);}catch(err){}action(k,true,false);}function up(e){e.preventDefault();action(k,false,false);}if(window.PointerEvent){b.addEventListener('pointerdown',down);['pointerup','pointercancel','lostpointercapture'].forEach(function(n){b.addEventListener(n,up);});}else{b.addEventListener('touchstart',down);b.addEventListener('touchend',up);b.addEventListener('touchcancel',up);}});
function axis(a,b){return (keys[b]?1:0)-(keys[a]?1:0);}
function init(){fx=[];s={};if(id==='starfall'){s={x:480,y:435,bullets:[],foes:[],shots:[],spawn:0,count:0,goal:9+level*3,fire:0,shield:0,boss:false};}
if(id==='prismbreak'){s={x:480,bx:480,by:460,vx:235,vy:-320,serve:true,blocks:[],combo:0};for(var row=0;row<4+Math.floor(level/4);row++)for(var col=0;col<11;col++)if((row+col+level)%7!==0)s.blocks.push({x:72+col*75,y:88+row*34,w:67,h:26,hp:1+((col+row+level)%5===0?1:0),color:['#fb77b8','#a98aff','#57dfe4','#fdd57d','#6b9cff','#e892ff'][row%6]});}
if(id==='moonrunner'){s={x:60,y:390,vy:0,ground:false,cam:0,world:2200+level*160,platforms:[],gems:[],foes:[],inv:0,got:0};var start=0;while(start<s.world){var width=start===0?380:190+((start*17+level*23)%100);s.platforms.push({x:start,y:452,w:width,h:90});s.gems.push({x:start+width*.57,y:410,taken:false});if(start>0){s.platforms.push({x:start+42,y:325-(Math.floor(start/200)%2)*35,w:110,h:16});if(Math.floor(start/100)%2===0)s.foes.push({x:start+30,y:426,base:start+30,range:width-65});}start+=width+85+(level*7)%46;}var lastP=s.platforms[s.platforms.length-1];if(lastP.h!==90)lastP=s.platforms[s.platforms.length-2];s.goal=lastP.x+lastP.w-40;}
if(id==='vaultshift')initVault();
if(id==='iceclash')s={x:220,y:270,aiX:760,aiY:270,bx:480,by:270,vx:-220,vy:65,us:0,them:0,boost:0,wait:0};}
function shoot(){if(s.fire>0)return;s.fire=.14;s.bullets.push({x:s.x-3,y:s.y-24,w:6,h:17});}
function star(dt){
 s.fire-=dt;s.shield=Math.max(0,s.shield-dt);s.x=clamp(s.x+axis('ArrowLeft','ArrowRight')*340*dt,27,W-27);s.y=clamp(s.y+axis('ArrowUp','ArrowDown')*290*dt,90,H-45);if(keys.Enter)shoot();
 s.spawn-=dt;if(s.count<s.goal&&s.spawn<=0){s.spawn=Math.max(.31,.9-level*.07);s.count++;s.foes.push({x:rand(65,850),y:-35,w:40,h:30,hp:1+(level>3&&s.count%4===0?1:0),phase:rand(0,6),fire:rand(.5,2)});}
 if(s.count===s.goal&&!s.foes.length&&!s.boss){s.boss=true;s.foes.push({x:414,y:-60,w:132,h:70,hp:10+level*3,phase:0,fire:.5,boss:true});}
 for(var i=s.foes.length-1;i>=0;i--){var f=s.foes[i];f.y+=f.boss?(f.y<100?65*dt:0):(64+level*10)*dt;f.x=clamp(f.x+Math.sin(clock*2+f.phase)*75*dt,10,W-f.w-10);f.fire-=dt;if(f.y>30&&f.fire<0){f.fire=f.boss?.48:2.1;s.shots.push({x:f.x+f.w/2,y:f.y+f.h,w:6,h:12});}if(f.y>H){s.foes.splice(i,1);if(!s.shield){damage();s.shield=1;}if(!running)return;}}
 for(i=s.bullets.length-1;i>=0;i--){var b=s.bullets[i];b.y-=520*dt;if(b.y<0){s.bullets.splice(i,1);continue;}for(var j=s.foes.length-1;j>=0;j--){f=s.foes[j];if(hit(b,f)){s.bullets.splice(i,1);f.hp--;burst(b.x,b.y,accent,4);if(f.hp<=0){burst(f.x+f.w/2,f.y+f.h/2,'#ffb96e',20);score+=f.boss?350:100;s.foes.splice(j,1);}break;}}}
 for(i=s.shots.length-1;i>=0;i--){b=s.shots[i];b.y+=(210+level*15)*dt;if(b.y>H){s.shots.splice(i,1);continue;}if(hit(b,{x:s.x-16,y:s.y-18,w:32,h:34})){s.shots.splice(i,1);if(!s.shield){burst(s.x,s.y,'#ff826d',14);damage();s.shield=1.5;if(!running)return;}}}
 for(i=s.foes.length-1;i>=0;i--){f=s.foes[i];if(!s.shield&&hit(f,{x:s.x-16,y:s.y-18,w:32,h:34})){damage();s.shield=1.5;if(!running)return;}}
 if(s.boss&&!s.foes.length)advance();
}
function drawStar(){backdrop('#101332','#040819');stars();glow(770,140,230,'#3f2a9070');glow(180,420,190,'#06568b70');if(!s.bullets)return;
 s.foes.forEach(function(f){glow(f.x+f.w/2,f.y+f.h/2,f.w,'#f34d7855');c.fillStyle='#ff7695';c.beginPath();c.moveTo(f.x,f.y);c.lineTo(f.x+f.w,f.y);c.lineTo(f.x+f.w*.77,f.y+f.h);c.lineTo(f.x+f.w*.23,f.y+f.h);c.fill();rect(f.x+f.w*.4,f.y+5,f.w*.2,9,'#fff1c8');if(f.boss)label('COMMANDER',f.x+f.w/2,f.y-8,15,'#ffb7c8','center');});
 s.bullets.forEach(function(b){glow(b.x,b.y,17,'#70f8ff88');rect(b.x,b.y,b.w,b.h,accent);});s.shots.forEach(function(b){rect(b.x,b.y,b.w,b.h,'#ff8b76');});
 if(!s.shield||Math.floor(clock*12)%2){glow(s.x,s.y+12,55,'#56e7ff55');c.fillStyle='#c9faff';c.beginPath();c.moveTo(s.x,s.y-24);c.lineTo(s.x+25,s.y+19);c.lineTo(s.x,s.y+9);c.lineTo(s.x-25,s.y+19);c.closePath();c.fill();circle(s.x,s.y-1,7,'#3d75ff');line(s.x-6,s.y+16,s.x,s.y+32+Math.sin(clock*35)*8,accent,4);line(s.x+6,s.y+16,s.x,s.y+32,accent,4);}}
function prism(dt){s.x=clamp(s.x+axis('ArrowLeft','ArrowRight')*510*dt,61,W-61);if(s.serve){s.bx=s.x;s.by=461;return;}var oldX=s.bx,oldY=s.by;s.bx+=s.vx*dt;s.by+=s.vy*dt;if(s.bx<10||s.bx>W-10){s.bx=clamp(s.bx,10,W-10);s.vx*=-1;}if(s.by<63){s.by=63;s.vy=Math.abs(s.vy);}
 if(s.vy>0&&oldY<=474&&s.by>=464&&Math.abs(s.bx-s.x)<70){s.by=463;s.vx=clamp((s.bx-s.x)*6,-420,420);s.vy=-Math.sqrt(Math.max(75000,(350+level*14)*(350+level*14)-s.vx*s.vx));}
 for(var i=s.blocks.length-1;i>=0;i--){var b=s.blocks[i];if(hit({x:s.bx-8,y:s.by-8,w:16,h:16},b)){if(oldX+8<b.x||oldX-8>b.x+b.w)s.vx*=-1;else s.vy*=-1;s.bx=oldX;s.by=oldY;b.hp--;score+=50;burst(s.bx,s.by,b.color,10);if(b.hp===0){s.blocks.splice(i,1);s.combo++;score+=s.combo*5;}break;}}
 if(s.by>H+10){damage();if(!running)return;s.serve=true;s.combo=0;s.vx=235;s.vy=-320-level*10;}
 if(!s.blocks.length)advance();}
function drawPrism(){backdrop('#211444','#080b22');for(var i=0;i<14;i++)line(0,70+i*32,W,70+i*32,'#33254d',1);if(!s.blocks)return;s.blocks.forEach(function(b){glow(b.x+b.w/2,b.y+b.h/2,36,b.color+'35');rect(b.x,b.y,b.w,b.h,b.color);rect(b.x,b.y,b.w,4,'#ffffff90');rect(b.x,b.y+b.h-5,b.w,5,'#00000045');if(b.hp>1)rect(b.x+5,b.y+8,b.w-10,10,'#ffffff70');});glow(s.x,480,90,'#fc7dd955');rect(s.x-62,474,124,13,'#c7e9ff');rect(s.x-54,478,108,5,accent);glow(s.bx,s.by,35,'#ffffff88');circle(s.bx,s.by,8,'#fff');if(s.serve)label('Pulsa OK para lanzar',W/2,421,21,'#e6d6ff','center');}
function moon(dt){var oldY=s.y;s.inv=Math.max(0,s.inv-dt);s.x=clamp(s.x+axis('ArrowLeft','ArrowRight')*260*dt,8,s.goal+32);s.vy+=1250*dt;s.y+=s.vy*dt;s.ground=false;for(var i=0;i<s.platforms.length;i++){var p=s.platforms[i];if(s.vy>=0&&oldY+34<=p.y+3&&s.y+34>=p.y&&s.x+28>p.x&&s.x<p.x+p.w){s.y=p.y-34;s.vy=0;s.ground=true;}}s.cam=clamp(s.x-260,0,Math.max(0,s.goal-W+100));
 s.gems.forEach(function(g){if(!g.taken&&Math.abs(s.x+14-g.x)<29&&Math.abs(s.y+17-g.y)<28){g.taken=true;s.got++;score+=100;burst(g.x,g.y,accent,15);}});
 for(i=0;i<s.foes.length;i++){var f=s.foes[i];f.x=f.base+(Math.sin(clock*1.6+i)+1)*.5*f.range;if(hit({x:s.x,y:s.y,w:28,h:34},{x:f.x,y:f.y,w:27,h:26})&&!s.inv){if(s.vy>0&&oldY+34<=f.y+9){s.foes.splice(i--,1);s.vy=-300;score+=150;burst(f.x,f.y,'#ff9b7a',12);}else{damage();if(!running)return;s.inv=1.4;s.vy=-340;s.x=Math.max(8,s.x-55);}}}
 if(s.y>H+60){damage();if(!running)return;s.x=60;s.y=390;s.vy=0;s.cam=0;s.inv=1.5;}
 if(s.x>=s.goal-15&&s.y<450)advance();}
function drawMoon(){backdrop('#19264c','#4f5b87');var cam=s.cam||0;circle(755,115,67,'#d7dcff');for(var i=0;i<6;i++){c.fillStyle=i%2?'#253451':'#354768';c.beginPath();c.moveTo(i*230-(cam*.16%230)-100,452);c.lineTo(i*230-(cam*.16%230)+60,210+(i%3)*45);c.lineTo(i*230-(cam*.16%230)+240,452);c.fill();}if(!s.platforms)return;c.save();c.translate(-cam,0);s.platforms.forEach(function(p){rect(p.x,p.y,p.w,p.h,'#26334e');rect(p.x,p.y,p.w,7,'#83ecad');for(var j=0;j<p.w;j+=26)line(p.x+j,p.y+12,p.x+j+12,p.y+24,'#3b5270');});s.gems.forEach(function(g){if(g.taken)return;glow(g.x,g.y,25,'#a7f87377');c.fillStyle=accent;c.beginPath();c.moveTo(g.x,g.y-13);c.lineTo(g.x+10,g.y);c.lineTo(g.x,g.y+13);c.lineTo(g.x-10,g.y);c.fill();});s.foes.forEach(function(f){rect(f.x,f.y+5,27,21,'#e47b8e');rect(f.x+4,f.y,19,10,'#ffad94');rect(f.x+5,f.y+10,5,5,'#23152f');rect(f.x+17,f.y+10,5,5,'#23152f');});rect(s.goal,365,6,87,'#edfaff');rect(s.goal+6,366,36,24,accent);if(!s.inv||Math.floor(clock*12)%2){rect(s.x,s.y+10,28,24,'#91dbe4');rect(s.x+4,s.y,20,19,'#f0f8ff');rect(s.x+9,s.y+5,15,9,'#294d82');rect(s.x+3,s.y+30,9,6,'#efffff');rect(s.x+16,s.y+30,9,6,'#efffff');}c.restore();label('Cristales '+s.got,24,85,16,'#e5f6ff');}
function initVault(){/* Reverse pushes from a solved position guarantee a solvable chamber. */
 var w=10,h=7,boxes=[{x:3,y:2},{x:6,y:2},{x:5,y:4}],goals=boxes.map(function(b){return {x:b.x,y:b.y};}),walls={},player={x:2,y:4},seed=level*9321+77;
 function rng(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;}
 function blocked(x,y){return x<1||x>=w-1||y<1||y>=h-1||walls[x+','+y];}
 function at(x,y){return boxes.some(function(b){return b.x===x&&b.y===y;});}
 function reach(x,y){var q=[player],seen={};while(q.length){var p=q.shift(),k=p.x+','+p.y;if(seen[k]||blocked(p.x,p.y)||at(p.x,p.y))continue;seen[k]=true;if(p.x===x&&p.y===y)return true;[[1,0],[-1,0],[0,1],[0,-1]].forEach(function(d){q.push({x:p.x+d[0],y:p.y+d[1]});});}return false;}
 var dirs=[[1,0],[-1,0],[0,1],[0,-1]],n=0,attempt=0;while(n<8+level*2&&attempt++<600){var b=boxes[Math.floor(rng()*boxes.length)],d=dirs[Math.floor(rng()*4)],x=b.x+d[0],y=b.y+d[1],xx=x+d[0],yy=y+d[1];if(blocked(x,y)||blocked(xx,yy)||at(x,y)||at(xx,yy)||!reach(x,y))continue;b.x=x;b.y=y;player={x:xx,y:yy};n++;}
 if(boxes.every(function(b){return goals.some(function(g){return g.x===b.x&&g.y===b.y;});})){boxes[0]={x:4,y:2};player={x:5,y:2};}
 s={w:w,h:h,boxes:boxes,goals:goals,walls:walls,p:player,history:[],moves:0};}
function moveBox(k){var d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[k];if(!d)return;var x=s.p.x+d[0],y=s.p.y+d[1];function wall(a,b){return a<1||a>=s.w-1||b<1||b>=s.h-1||s.walls[a+','+b];}function box(a,b){for(var i=0;i<s.boxes.length;i++)if(s.boxes[i].x===a&&s.boxes[i].y===b)return s.boxes[i];}if(wall(x,y))return;var b=box(x,y);if(b&&(wall(x+d[0],y+d[1])||box(x+d[0],y+d[1])))return;s.history.push(JSON.stringify({p:s.p,boxes:s.boxes,moves:s.moves}));if(s.history.length>400)s.history.shift();if(b){b.x+=d[0];b.y+=d[1];}s.p={x:x,y:y};s.moves++;if(s.boxes.every(function(a){return s.goals.some(function(g){return a.x===g.x&&a.y===g.y;});})){score+=Math.max(100,800-s.moves*4);advance();}}
function undo(){if(s.history.length){var a=JSON.parse(s.history.pop());s.p=a.p;s.boxes=a.boxes;s.moves=a.moves;}else initVault();}
function drawVault(){backdrop('#302744','#111729');if(!s.boxes)return;var z=59,ox=(W-s.w*z)/2,oy=63;for(var y=0;y<s.h;y++)for(var x=0;x<s.w;x++){var border=x===0||y===0||x===s.w-1||y===s.h-1;rect(ox+x*z+2,oy+y*z+2,z-4,z-4,border?'#48536d':(x+y)%2?'#19263c':'#23324a');if(border)rect(ox+x*z+5,oy+y*z+5,z-10,6,'#63748f');}s.goals.forEach(function(g){var x=ox+g.x*z+z/2,y=oy+g.y*z+z/2;glow(x,y,37,'#ffcf7055');circle(x,y,16,'#a16c37');circle(x,y,9,accent);});s.boxes.forEach(function(b){var x=ox+b.x*z+7,y=oy+b.y*z+7,ok=s.goals.some(function(g){return g.x===b.x&&g.y===b.y;});rect(x,y,z-14,z-14,ok?'#76e3a9':'#d99d57');rect(x+5,y+5,z-24,z-24,ok?'#32795b':'#9a6037');line(x+6,y+6,x+z-20,y+z-20,'#ffffff77',4);line(x+z-20,y+6,x+6,y+z-20,'#ffffff77',4);});var px=ox+s.p.x*z+z/2,py=oy+s.p.y*z+z/2;glow(px,py,34,'#7dbbff70');circle(px,py,20,'#82c4ff');circle(px,py-5,10,'#d9f5ff');rect(px-11,py-8,22,6,'#243b6b');label('Movimientos: '+s.moves,W/2,502,19,'#f1e4d1','center');}
function hockey(dt){var speed=s.boost>0?570:340,dx=axis('ArrowLeft','ArrowRight'),dy=axis('ArrowUp','ArrowDown');s.boost=Math.max(0,s.boost-dt);s.x=clamp(s.x+dx*speed*dt,45,450);s.y=clamp(s.y+dy*speed*dt,85,H-60);var aiSpeed=150+level*55,tx=s.bx>500?clamp(s.bx+20,530,905):790,ty=clamp(s.by,85,H-60),ax=tx-s.aiX,ay=ty-s.aiY,dist=Math.sqrt(ax*ax+ay*ay)||1;s.aiX+=ax/dist*Math.min(dist,aiSpeed*dt);s.aiY+=ay/dist*Math.min(dist,aiSpeed*dt);
 if(s.wait>0){s.wait-=dt;return;}s.bx+=s.vx*dt;s.by+=s.vy*dt;if(s.by<69||s.by>H-42){s.by=clamp(s.by,69,H-42);s.vy*=-1;}function collide(x,y,vx,vy){var ax=s.bx-x,ay=s.by-y,d=Math.sqrt(ax*ax+ay*ay)||.01;if(d<43){var nx=ax/d,ny=ay/d;if(d<.1){nx=1;ny=0;}s.bx=x+nx*44;s.by=y+ny*44;var dot=s.vx*nx+s.vy*ny;if(dot<0){s.vx-=2*dot*nx;s.vy-=2*dot*ny;}s.vx+=nx*130+vx*.45;s.vy+=ny*130+vy*.45;var sp=Math.sqrt(s.vx*s.vx+s.vy*s.vy)||1,cap=clamp(sp,160,670);s.vx=s.vx/sp*cap;s.vy=s.vy/sp*cap;burst(s.bx,s.by,'#b3e4ff',8);}}
 collide(s.x,s.y,dx*speed,dy*speed);collide(s.aiX,s.aiY,ax/dist*aiSpeed,ay/dist*aiSpeed);
 if(s.bx<25||s.bx>W-25){if(Math.abs(s.by-280)<76){if(s.bx>W-25){s.us++;score+=200;}else s.them++;burst(s.bx,s.by,accent,25);if(s.us>=5){advance();return;}if(s.them>=5){lose();return;}s.bx=480;s.by=270;s.vx=s.us>s.them?220:-220;s.vy=rand(-100,100);s.wait=.6;}else{s.bx=clamp(s.bx,25,W-25);s.vx*=-1;}}
}
function drawHockey(){backdrop('#163f59','#081d36');rect(22,65,W-44,H-104,'#145371');c.strokeStyle='#7ed6fa';c.lineWidth=3;c.strokeRect(22,65,W-44,H-104);line(480,65,480,H-39,'#9bdbff',2);c.beginPath();c.arc(480,280,86,0,Math.PI*2);c.stroke();rect(5,204,21,152,'#77c8fc');rect(W-26,204,21,152,'#f18aab');if(s.x==null)return;[[s.x,s.y,'#75e4ff'],[s.aiX,s.aiY,'#ff849d']].forEach(function(p){glow(p[0],p[1],65,p[2]+'66');circle(p[0],p[1],31,p[2]);circle(p[0],p[1],22,'#1c3559');circle(p[0],p[1],14,p[2]);});glow(s.bx,s.by,32,'#efffff77');circle(s.bx,s.by,12,'#eefaff');circle(s.bx,s.by,8,'#2b4769');label(s.us+' : '+s.them,480,108,30,'#eaffff','center');}
var updates={starfall:star,prismbreak:prism,moonrunner:moon,vaultshift:function(){},iceclash:hockey},draws={starfall:drawStar,prismbreak:drawPrism,moonrunner:drawMoon,vaultshift:drawVault,iceclash:drawHockey};
function loop(t){var dt=last?Math.min(.035,(t-last)/1000):0;last=t;if(running&&!document.hidden){clock+=dt;updates[id](dt);}draws[id]();particles(dt);stage.textContent='FASE '+level+' / '+limits[id];scoreEl.textContent='PUNTOS '+score;life.textContent=id==='vaultshift'?'PUZLE':id==='iceclash'?'META 5':'VIDAS '+hp;raf=requestAnimationFrame(loop);}
init();focusMenu(0);document.body.dataset.gameReady='true';raf=requestAnimationFrame(loop);if(parent!==window)parent.postMessage({type:'riffan-racing-ready'},location.origin==='null'?'*':location.origin);
})();