/* Riffan Originals — shared ES5 Canvas runtime, no network or external assets. */
(function(root){
'use strict';
var catalog = [{"id":"velocityrush","title":"Velocity Rush","desc":"Esquiva tráfico y recoge energía","category":"arcade","color":"#38bdf8","cls":"racing"},{"id":"orbitdefender","title":"Orbit Defender","desc":"Defiende la estación de oleadas alienígenas","category":"arcade","color":"#c084fc","cls":"space"},{"id":"crystalheist","title":"Crystal Heist","desc":"Recupera cristales y evita centinelas","category":"puzzle","color":"#2dd4bf","cls":"puzzle"},{"id":"precisiongolf","title":"Precision Golf","desc":"Apunta y supera seis circuitos","category":"sports","color":"#a3e635","cls":"golf"},{"id":"neonrally","title":"Neon Rally Court","desc":"Duelo de precisión contra la IA","category":"sports","color":"#fb7185","cls":"pingpong"}];
var W=960,H=540;
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
function dist(a,b){var x=a.x-b.x,y=a.y-b.y;return Math.sqrt(x*x+y*y);}
function rng(seed){return function(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};}
function create(id,seed){
 var random=rng(seed||12345), s={id:id,score:0,level:1,lives:3,time:0,over:false,won:false,player:{x:480,y:420},items:[],shots:[],cool:0,spawn:0,energy:100,opponent:0,angle:0,power:0,strokes:0,invulnerable:0};
 // Six hand-authored layouts. Walls never overlap the tee or the cup.
 var golfCourses=[
  {tee:[100,270],cup:[850,270],walls:[]},
  {tee:[100,120],cup:[850,420],walls:[[315,0,30,340],[610,200,30,340]]},
  {tee:[100,420],cup:[850,120],walls:[[300,190,30,350],[600,0,30,345]]},
  {tee:[100,270],cup:[850,270],walls:[[290,0,30,190],[290,350,30,190],[590,185,30,170]]},
  {tee:[100,110],cup:[850,430],walls:[[260,0,30,350],[480,195,30,345],[700,0,30,350]]},
  {tee:[100,430],cup:[850,110],walls:[[250,180,30,360],[480,0,30,350],[710,180,30,360]]}
 ];
 function golfHole(){
  var course=golfCourses[s.level-1];
  s.holeStrokes=0;
  s.player={x:course.tee[0],y:course.tee[1],vx:0,vy:0};
  s.hole={x:course.cup[0],y:course.cup[1]};
  s.walls=course.walls.map(function(w){return {x:w[0],y:w[1],w:w[2],h:w[3]};});
  s.angle=Math.atan2(s.hole.y-s.player.y,s.hole.x-s.player.x);s.power=0;
 }
 function sinkGolfBall(){
  s.score+=Math.max(100,600-s.holeStrokes*40);s.level++;
  if(s.level>golfCourses.length){s.won=true;s.over=true;}else golfHole();
 }
 function mazeLevel(){
  s.player={x:60,y:60};s.walls=[];s.items=[];s.guards=[];
  var wallCount=s.level+2,spacing=820/(wallCount+1);
  for(var i=0;i<wallCount;i++){
   var wallX=90+(i+1)*spacing,gap=145-(s.level-1)*12;
   var top=(i+s.level)%2===0;
   s.walls.push({x:wallX,y:top?gap:0,w:22,h:H-gap});
  }
  for(var lane=0;lane<=wallCount;lane++){
   var lo=lane===0?0:s.walls[lane-1].x+22,hi=lane===wallCount?W:s.walls[lane].x;
   var center=(lo+hi)/2,gemY=(lane+s.level)%2===0?86:454;
   s.items.push({x:center,y:gemY,kind:'gem'});
   if(lane>0&&lane<wallCount&&(lane+s.level)%2===0)s.guards.push({x:center,y:270,base:center});
  }
 }
 function serve(){s.ball={x:480,y:270,vx:random()>.5?310:-310,vy:130};s.player={x:45,y:270};s.ai=270;}
 if(id==='precisiongolf')golfHole();if(id==='crystalheist')mazeLevel();if(id==='neonrally')serve();
 function hit(missed){if(!missed&&s.invulnerable>0)return;s.lives=Math.max(0,s.lives-1);if(!missed){s.invulnerable=1.2;s.player.x=480;s.player.y=420;}if(s.lives===0)s.over=true;}
 function boxHit(p,w,r){return p.x+r>w.x&&p.x-r<w.x+w.w&&p.y+r>w.y&&p.y-r<w.y+w.h;}
 function step(dt,k){
  if(s.over)return;dt=clamp(dt,0,.05);s.time+=dt;s.cool=Math.max(0,s.cool-dt);s.invulnerable=Math.max(0,s.invulnerable-dt);var dx=(k.right?1:0)-(k.left?1:0),dy=(k.down?1:0)-(k.up?1:0),i,o,p=s.player;
  if(id==='velocityrush'){
   var speed=260+s.level*35+(k.action&&s.energy>0?170:0);s.energy=clamp(s.energy+(k.action?-35:16)*dt,0,100);p.x=clamp(p.x+dx*370*dt,240,720);s.score+=dt*speed/20;s.level=1+Math.floor(s.score/180);s.spawn-=dt;
   if(s.spawn<=0){s.spawn=Math.max(.42,1.1-s.level*.065);s.items.push({x:270+Math.floor(random()*4)*140,y:-50,kind:random()<.18?'energy':'car'});}
   for(i=s.items.length-1;i>=0;i--){o=s.items[i];o.y+=speed*dt;if(Math.abs(o.x-p.x)<49&&Math.abs(o.y-p.y)<63){s.items.splice(i,1);if(o.kind==='energy'){s.energy=clamp(s.energy+35,0,100);s.score+=25;}else hit();}else if(o.y>620){s.items.splice(i,1);s.score+=10;}}
  }else if(id==='orbitdefender'){
   p.x=clamp(p.x+dx*360*dt,28,932);p.y=clamp(p.y+dy*280*dt,270,500);s.level=1+Math.floor(s.score/250);s.spawn-=dt;
   if(s.spawn<=0){s.spawn=Math.max(.25,1.15-s.level*.09);s.items.push({x:35+random()*890,y:-25,v:75+s.level*20,kind:'enemy',hp:s.level>4?2:1});}
   if(k.action&&s.cool===0){s.shots.push({x:p.x,y:p.y-20});s.cool=Math.max(.11,.24-s.level*.01);}
   for(i=s.shots.length-1;i>=0;i--){var shot=s.shots[i];shot.y-=650*dt;var consumed=false;for(var j=s.items.length-1;j>=0;j--){o=s.items[j];if(dist(shot,o)<25){o.hp--;if(o.hp===0){s.items.splice(j,1);s.score+=25;}consumed=true;break;}}if(consumed||shot.y<0)s.shots.splice(i,1);}
   for(i=s.items.length-1;i>=0;i--){o=s.items[i];o.y+=o.v*dt;if(dist(o,p)<37||o.y>535){s.items.splice(i,1);hit(o.y>535);}}
  }else if(id==='crystalheist'){
   var rate=k.action&&s.energy>0?240:155;if(dx&&dy)rate*=Math.SQRT1_2;s.energy=clamp(s.energy+(k.action?-40:20)*dt,0,100);
   var old=p.x;p.x=clamp(p.x+dx*rate*dt,14,946);for(i=0;i<s.walls.length;i++)if(boxHit(p,s.walls[i],13))p.x=old;
   old=p.y;p.y=clamp(p.y+dy*rate*dt,14,526);for(i=0;i<s.walls.length;i++)if(boxHit(p,s.walls[i],13))p.y=old;
   for(i=s.items.length-1;i>=0;i--)if(dist(p,s.items[i])<30){s.items.splice(i,1);s.score+=100;}
   for(i=0;i<s.guards.length;i++){o=s.guards[i];o.y=270+Math.sin(s.time*(.8+s.level*.15)+i*2)*195;if(dist(p,o)<32&&s.invulnerable===0){s.lives=Math.max(0,s.lives-1);s.invulnerable=1.2;p.x=60;p.y=60;if(s.lives===0)s.over=true;break;}}
   if(!s.items.length&&!s.over){s.level++;if(s.level>5){s.won=true;s.over=true;}else mazeLevel();}
  }else if(id==='precisiongolf'){
   var moving=Math.abs(p.vx)+Math.abs(p.vy)>9;
   if(!moving&&s.holeStrokes>0&&dist(p,s.hole)<19){sinkGolfBall();return;}
   if(!moving){p.vx=0;p.vy=0;s.angle+=dx*dt*1.9;if(k.action)s.power=clamp(s.power+dt*.85,0,1);else if(s.power>0){p.vx=Math.cos(s.angle)*(150+s.power*650);p.vy=Math.sin(s.angle)*(150+s.power*650);s.power=0;s.strokes++;s.holeStrokes++;}}
   else{var ox=p.x,oy=p.y;p.x+=p.vx*dt;p.y+=p.vy*dt;for(i=0;i<s.walls.length;i++){if(boxHit(p,s.walls[i],10)){p.x=ox;p.y=oy;if(ox<s.walls[i].x||ox>s.walls[i].x+s.walls[i].w)p.vx*=-.75;else p.vy*=-.75;}}if(p.x<12||p.x>948){p.x=clamp(p.x,12,948);p.vx*=-.8;}if(p.y<12||p.y>528){p.y=clamp(p.y,12,528);p.vy*=-.8;}p.vx*=Math.pow(.21,dt);p.vy*=Math.pow(.21,dt);if(dist(p,s.hole)<19&&Math.abs(p.vx)+Math.abs(p.vy)<260){sinkGolfBall();}}
  }else if(id==='neonrally'){
   p.y=clamp(p.y+dy*420*dt,62,478);var b=s.ball;s.ai=clamp(s.ai+clamp(b.y-s.ai,-(180+s.level*15)*dt,(180+s.level*15)*dt),62,478);b.x+=b.vx*dt;b.y+=b.vy*dt;if(b.y<12||b.y>528){b.y=clamp(b.y,12,528);b.vy*=-1;}
   if(b.vx<0&&b.x<65&&b.x>25&&Math.abs(b.y-p.y)<67){b.x=65;b.vx=Math.min(740,Math.abs(b.vx)+35+(k.action?80:0));b.vy=(b.y-p.y)*5;}
   if(b.vx>0&&b.x>895&&b.x<935&&Math.abs(b.y-s.ai)<67){b.x=895;b.vx=-Math.min(740,Math.abs(b.vx)+35);b.vy=(b.y-s.ai)*5;}
   if(b.x<0||b.x>960){if(b.x>960)s.score++;else s.opponent++;s.level=1+Math.floor(s.score/2);if(s.score>=7||s.opponent>=7){s.won=s.score>=7;s.over=true;}else serve();}
  }
 }
 return {state:s,step:step};
}
/* Lightweight vector art: each title has its own field, silhouettes and readable hazards.
   No WebGL, image downloads, filters or per-frame particle allocations. */
function render(ctx,s,color){
 function rect(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(x,y,w,h);}
 function circle(x,y,r,c){ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();}
 function ellipse(x,y,rx,ry,c){ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);circle(0,0,1,c);ctx.restore();}
 function line(x1,y1,x2,y2,c,w){ctx.strokeStyle=c;ctx.lineWidth=w||1;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();}
 function poly(points,c){ctx.fillStyle=c;ctx.beginPath();ctx.moveTo(points[0],points[1]);for(var n=2;n<points.length;n+=2)ctx.lineTo(points[n],points[n+1]);ctx.closePath();ctx.fill();}
 function outline(x,y,w,h,c,width){ctx.strokeStyle=c;ctx.lineWidth=width||1;ctx.strokeRect(x,y,w,h);}
 function gradient(x,y,x2,y2,a,b){var g=ctx.createLinearGradient(x,y,x2,y2);g.addColorStop(0,a);g.addColorStop(1,b);return g;}
 function gem(x,y,r){
  ellipse(x,y+15,r*.9,r*.3,'rgba(0,0,0,.35)');
  poly([x,y-r,x+r*.75,y,x,y+r,x-r*.75,y],'#f4b740');
  poly([x,y-r,x,y,x-r*.75,y],'#fff4b1');
  poly([x,y-r,x+r*.75,y,x,y],'#fbd66c');
  poly([x,y,x+r*.75,y,x,y+r],'#c9791c');
 }
 function car(x,y,c,player){
  ellipse(x,y+8,37,48,'rgba(0,0,0,.35)');
  rect(x-34,y-30,10,23,'#0a0c11');rect(x+24,y-30,10,23,'#0a0c11');
  rect(x-34,y+19,10,23,'#0a0c11');rect(x+24,y+19,10,23,'#0a0c11');
  poly([x-18,y-45,x+18,y-45,x+29,y-25,x+29,y+36,x+19,y+44,x-19,y+44,x-29,y+36,x-29,y-25],c);
  poly([x-17,y-29,x+17,y-29,x+21,y-8,x-21,y-8],'#111f31');
  poly([x-19,y+10,x+19,y+10,x+15,y+25,x-15,y+25],'#1b2b3d');
  rect(x-4,y-42,8,83,player?'rgba(255,255,255,.42)':'rgba(0,0,0,.16)');
  rect(x-22,y-39,12,5,'#e4f6ff');rect(x+10,y-39,12,5,'#e4f6ff');
  rect(x-23,y+34,14,6,'#ff496c');rect(x+9,y+34,14,6,'#ff496c');
 }
 function ship(x,y,c,enemy){
  if(enemy){
   poly([x-24,y-4,x-16,y-17,x+16,y-17,x+24,y-4,x+17,y+14,x,y+19,x-17,y+14],c);
   poly([x-10,y-8,x+10,y-8,x+14,y+3,x,y+9,x-14,y+3],'#431a2b');
   rect(x-18,y+4,7,5,'#fef3c7');rect(x+11,y+4,7,5,'#fef3c7');
  }else{
   var flame=12+Math.sin(s.time*24)*5;
   poly([x-9,y+15,x,y+25+flame,x+9,y+15],'#f59e0b');
   poly([x-5,y+15,x,y+23+flame*.6,x+5,y+15],'#e0f2fe');
   poly([x,y-28,x+26,y+20,x+9,y+13,x,y+18,x-9,y+13,x-26,y+20],c);
   poly([x,y-15,x+8,y+5,x-8,y+5],'#dbeafe');
  }
 }
 function gauge(x,y,w,label,value,c){
  rect(x,y,w,8,'#243348');rect(x,y,w*clamp(value,0,1),8,c);
  ctx.fillStyle='#e2e8f0';ctx.font='bold 14px Arial';ctx.textAlign='left';ctx.fillText(label,x,y-7);
 }
 var i,o,p=s.player;
 if(s.id==='velocityrush'){
  rect(0,0,W,H,'#0b1321');
  for(i=0;i<8;i++){
   var y=(i*100+s.time*220)%800-100;
   rect(22,y,138,70,i%2?'#142d37':'#1b3540');rect(800,y+34,138,72,'#142d37');
   rect(160,y,12,38,'#3b6270');rect(788,y,12,38,'#3b6270');
  }
  rect(200,0,560,H,gradient(200,0,760,0,'#1c2431','#2c3542'));
  rect(192,0,8,H,'#8095a2');rect(760,0,8,H,'#8095a2');
  for(i=0;i<3;i++)for(var dash=-90;dash<H;dash+=95)rect(339+i*140,dash+(s.time*300)%95,4,50,'#c3cad4');
  for(i=0;i<s.items.length;i++){o=s.items[i];if(o.kind==='car')car(o.x,o.y,'#be3355',false);else gem(o.x,o.y,16);}
  if(s.invulnerable===0||Math.floor(s.time*10)%2===0)car(p.x,p.y,color,true);
  gauge(18,42,150,'ENERGÍA',s.energy/100,color);
  ctx.fillStyle='#e2e8f0';ctx.font='bold 18px Arial';ctx.textAlign='right';ctx.fillText('NIVEL '+s.level,942,32);
 }else if(s.id==='orbitdefender'){
  rect(0,0,W,H,gradient(0,0,W,H,'#081326','#151025'));
  ellipse(790,115,126,126,'#181f42');ellipse(806,110,92,92,'#222950');
  for(i=0;i<62;i++){var sx=(i*173)%960,sy=(i*79+s.time*(i%3+1)*11)%540;rect(sx,sy,i%5===0?3:2,i%5===0?3:2,i%4===0?'#d8e6ff':'#637899');}
  line(0,528,W,528,'#50658d',3);
  for(i=0;i<s.items.length;i++){o=s.items[i];ship(o.x,o.y,o.hp>1?'#e79b45':'#ed5575',true);}
  for(i=0;i<s.shots.length;i++){o=s.shots[i];rect(o.x-4,o.y-13,8,26,'#60a5fa');rect(o.x-1,o.y-11,2,20,'#fff');}
  if(s.invulnerable===0||Math.floor(s.time*10)%2===0)ship(p.x,p.y,color,false);
 }else if(s.id==='crystalheist'){
  rect(0,0,W,H,'#0c1824');
  for(i=0;i<W;i+=48)line(i,0,i,H,'#152838');
  for(i=0;i<H;i+=48)line(0,i,W,i,'#152838');
  outline(3,3,W-6,H-6,'#31536a',4);
  for(i=0;i<s.walls.length;i++){o=s.walls[i];rect(o.x,o.y,o.w,o.h,'#233e51');rect(o.x,o.y,4,o.h,'#65a8a2');rect(o.x+o.w-3,o.y,3,o.h,'#0a1422');}
  for(i=0;i<s.items.length;i++)gem(s.items[i].x,s.items[i].y,17);
  for(i=0;i<s.guards.length;i++){
   o=s.guards[i];circle(o.x,o.y,29,'rgba(244,63,94,.12)');circle(o.x,o.y,18,'#b52f57');rect(o.x-11,o.y-4,22,8,'#ffc6d1');circle(o.x,o.y,4,'#49142a');
  }
  if(s.invulnerable===0||Math.floor(s.time*10)%2===0){circle(p.x,p.y,17,'#193d4a');circle(p.x,p.y,13,color);circle(p.x-3,p.y-4,5,'#e8ffff');}
  gauge(16,26,135,'ENERGÍA',s.energy/100,color);
 }else if(s.id==='precisiongolf'){
  rect(0,0,W,H,'#0d3027');rect(12,12,936,516,'#1d5e43');
  for(i=0;i<9;i++)rect(12+i*104,12,52,516,'#24694b');
  outline(12,12,936,516,'#69916d',2);
  ellipse(s.hole.x,s.hole.y,42,32,'#397b50');circle(s.hole.x,s.hole.y,18,'#092319');circle(s.hole.x,s.hole.y,11,'#03060a');
  line(s.hole.x,s.hole.y,s.hole.x,s.hole.y-67,'#fff',3);
  poly([s.hole.x,s.hole.y-67,s.hole.x+36,s.hole.y-57,s.hole.x,s.hole.y-47],'#d6f581');
  for(i=0;i<s.walls.length;i++){o=s.walls[i];rect(o.x,o.y,o.w,o.h,'#183b31');rect(o.x+3,o.y+3,o.w-6,Math.max(0,o.h-6),'#427a53');}
  if(Math.abs(p.vx)+Math.abs(p.vy)<9){
   for(i=1;i<=8;i++){var distance=i*(10+s.power*8);circle(p.x+Math.cos(s.angle)*distance,p.y+Math.sin(s.angle)*distance,2.4,'#e8f6dd');}
   gauge(24,44,154,'POTENCIA',s.power,'#d1fa6e');
  }
  ellipse(p.x+2,p.y+8,10,5,'rgba(0,0,0,.35)');circle(p.x,p.y,10,'#f8fafc');circle(p.x-3,p.y-3,3,'#cbd5e1');
 }else if(s.id==='neonrally'){
  rect(0,0,W,H,'#121b2d');rect(18,18,W-36,H-36,'#15233a');
  outline(19,19,W-38,H-38,'#53709b',2);
  for(i=20;i<H-20;i+=32)rect(478,i,4,16,'#647b9d');
  ctx.strokeStyle='#405c85';ctx.lineWidth=2;ctx.beginPath();ctx.arc(480,270,82,0,Math.PI*2);ctx.stroke();
  outline(20,120,130,300,'#304b72');outline(810,120,130,300,'#304b72');
  rect(35,p.y-55,20,110,color);rect(37,p.y-52,4,104,'#ffd9e2');
  rect(905,s.ai-55,20,110,'#dbeafe');rect(919,s.ai-52,4,104,'#7899bd');
  circle(s.ball.x,s.ball.y,17,'rgba(248,250,252,.14)');circle(s.ball.x,s.ball.y,12,'#fff');
  ctx.font='bold 48px Arial';ctx.textAlign='center';ctx.fillStyle='rgba(226,232,240,.3)';ctx.fillText(String(s.score),415,86);ctx.fillText(String(s.opponent),545,86);
 }
 ctx.textAlign='left';ctx.lineWidth=1;
}
function mount(el,id,onClose,externalKeys){
 var game=null;for(var i=0;i<catalog.length;i++)if(catalog[i].id===id)game=catalog[i];if(!game)throw Error('Unknown game');
 var model=create(id,Date.now()),keys={},paused=true,dead=false,raf=0,last=0,acc=0,best=0,savedBest=0,lastHud='',lastSave=0;
 try{best=Number(root.localStorage.getItem('riffan-original-'+id))||0;savedBest=best;}catch(e){}
 var hints={velocityrush:'Esquiva el tráfico con izquierda y derecha. Mantén acción para acelerar.',orbitdefender:'Muévete en cuatro direcciones y mantén acción para disparar.',crystalheist:'Recoge todos los cristales sin tocar a los centinelas. Acción para correr.',precisiongolf:'Izquierda y derecha para apuntar. Mantén acción para cargar y suelta para golpear.',neonrally:'Arriba y abajo para mover la pala. Mantén acción para un golpe potente.'};
 el.innerHTML='<div class="ro-shell" data-original="'+id+'"><div class="ro-top tv-game-topbar"><button type="button" data-ro="exit">Volver</button><strong>'+game.title+'</strong><button type="button" data-ro="pause">Jugar</button><button type="button" data-ro="restart">Reiniciar</button></div><div class="ro-hud"><div><span>Puntos</span><strong data-stat="score">0</strong></div><div><span>Nivel</span><strong data-stat="level">1</strong></div><div><span data-stat="label">Vidas</span><strong data-stat="status">3</strong></div><div><span>Récord</span><strong data-stat="best">0</strong></div></div><div class="ro-arena tv-game-arena"><canvas width="960" height="540" tabindex="0" aria-label="'+game.title+'"></canvas><div class="ro-message tv-game-finish-overlay"><strong></strong><p data-ro="instructions"></p><button type="button" data-ro="start">Jugar</button></div></div><div class="ro-controls"><button type="button" data-key="left" aria-label="Izquierda">◀</button><button type="button" data-key="up" aria-label="Arriba">▲</button><button type="button" data-key="down" aria-label="Abajo">▼</button><button type="button" data-key="right" aria-label="Derecha">▶</button><button type="button" data-key="action">Acción / OK</button></div><p class="ro-hint">'+hints[id]+' · Flechas / D-pad · P: pausa</p></div>';
 var canvas=el.querySelector('canvas'),ctx=canvas.getContext('2d'),msg=el.querySelector('.ro-message'),pause=el.querySelector('[data-ro="pause"]'),start=el.querySelector('[data-ro="start"]'),instructions=el.querySelector('[data-ro="instructions"]');
 var stats={};var statNames=['score','level','label','status','best'];for(i=0;i<statNames.length;i++)stats[statNames[i]]=el.querySelector('[data-stat="'+statNames[i]+'"]');
 el.querySelector('[data-ro="exit"]').onclick=onClose;
 if(!ctx){msg.querySelector('strong').textContent='Canvas no disponible';start.disabled=true;el.querySelector('[data-ro="exit"]').focus();return {destroy:function(){el.innerHTML='';},key:function(){return false;}};}
 function sync(){var s=model.state,status=id==='neonrally'?s.opponent:id==='precisiongolf'?s.strokes:s.lives;var signature=[Math.floor(s.score),s.level,status,best].join(':');if(signature===lastHud)return;lastHud=signature;stats.score.textContent=Math.floor(s.score);stats.level.textContent=s.level;stats.status.textContent=status;stats.best.textContent=best;stats.label.textContent=id==='neonrally'?'Rival':id==='precisiongolf'?'Golpes':'Vidas';}
 function saveBest(){if(best<=savedBest)return;try{root.localStorage.setItem('riffan-original-'+id,String(best));savedBest=best;}catch(e){}}
 function stopFrame(){if(raf){root.cancelAnimationFrame(raf);raf=0;}last=0;acc=0;}
 function schedule(){if(!dead&&!paused&&!raf)raf=root.requestAnimationFrame(frame);}
 function paint(){render(ctx,model.state,game.color);sync();}
 function showMessage(title,action){msg.style.display='flex';msg.querySelector('strong').textContent=title;start.textContent=action;instructions.textContent=hints[id];start.focus();}
 function toggle(){if(model.state.over){reset();return;}paused=!paused;keys={};pause.textContent=paused?'Continuar':'Pausa';if(paused){stopFrame();saveBest();showMessage('En pausa','Continuar');}else{msg.style.display='none';canvas.focus();schedule();}}
 function reset(){stopFrame();saveBest();model=create(id,Date.now());keys={};paused=false;lastHud='';msg.style.display='none';pause.textContent='Pausa';canvas.focus();paint();schedule();}
 function codeKey(c){return c===37||c===21||c===65?'left':c===39||c===22||c===68?'right':c===38||c===19||c===87?'up':c===40||c===20||c===83?'down':c===13||c===23||c===66||c===32?'action':null;}
 function key(e,c,down){if(c===80&&down){if(!e.repeat)toggle();if(e.preventDefault)e.preventDefault();return true;}var k=codeKey(c);if(!k)return false;if(e.preventDefault)e.preventDefault();if(paused&&down&&k==='action'){toggle();return true;}keys[k]=down;return true;}
 function kd(e){if(e.keyCode===27){onClose();return;}if(e.target&&e.target.tagName==='BUTTON'&&(e.keyCode===13||e.keyCode===32))return;key(e,e.keyCode,true);}
 function ku(e){key(e,e.keyCode,false);}
 function blur(){keys={};if(!paused&&!model.state.over)toggle();}
 function visibility(){if(root.document&&root.document.hidden)blur();}
 function frame(ts){raf=0;if(dead||paused)return;var dt=last?Math.min(.1,(ts-last)/1000):0;last=ts;acc+=dt;while(acc>=1/60&&!model.state.over){model.step(1/60,keys);acc-=1/60;}var s=model.state;best=Math.max(best,Math.floor(s.score));if(ts-lastSave>2000){saveBest();lastSave=ts;}paint();if(s.over){paused=true;keys={};stopFrame();saveBest();pause.textContent='Revancha';showMessage(s.won?'Victoria':'Partida terminada','Revancha');return;}schedule();}
 pause.onclick=toggle;el.querySelector('[data-ro="restart"]').onclick=reset;start.onclick=toggle;
 var controls=el.querySelectorAll('[data-key]');for(i=0;i<controls.length;i++){(function(btn){var k=btn.getAttribute('data-key');function down(e){e.preventDefault();if(model.state.over)return;if(paused)toggle();keys[k]=true;}function up(e){e.preventDefault();keys[k]=false;}if(root.PointerEvent){btn.addEventListener('pointerdown',down);btn.addEventListener('pointerup',up);btn.addEventListener('pointercancel',up);btn.addEventListener('pointerleave',up);}else{btn.addEventListener('touchstart',down,false);btn.addEventListener('touchend',up,false);btn.addEventListener('touchcancel',up,false);btn.addEventListener('mousedown',down);btn.addEventListener('mouseup',up);btn.addEventListener('mouseleave',up);}})(controls[i]);}
 if(!externalKeys){root.addEventListener('keydown',kd);root.addEventListener('keyup',ku);}root.addEventListener('blur',blur);if(root.document)root.document.addEventListener('visibilitychange',visibility);paint();showMessage(game.desc,'Jugar');
 return {key:key,destroy:function(){if(dead)return;dead=true;stopFrame();saveBest();root.removeEventListener('keydown',kd);root.removeEventListener('keyup',ku);root.removeEventListener('blur',blur);if(root.document)root.document.removeEventListener('visibilitychange',visibility);el.innerHTML='';}};
}
var api={catalog:catalog,create:create,mount:mount};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.RiffanOriginals=api;
})(typeof window!=='undefined'?window:this);
