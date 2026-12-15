/* ---------------------------------------------------------------
   Snake Game
   Classic grid-based snake built with the canvas API. Demonstrates
   game-loop timing, keyboard event handling, collision detection,
   and DOM updates for score / game state.
--------------------------------------------------------------- */

const canvas = document.getElementById("board");
const ctx = canvas.getContext("2d");

const wide = window.innerWidth >= window.innerHeight;
let COLS = wide ? 20 : 11, ROWS = wide ? 11 : 17;
const CELL = 48;
const FRUITS_PER_LEVEL=4;
let obstacles=[];
function fitBoard(){const wrap=document.querySelector('.board-wrap'),w=wrap.clientWidth||window.innerWidth,h=wrap.clientHeight||Math.max(180,window.innerHeight-120),ratio=w/Math.max(1,h);if(ratio>=1){ROWS=11;COLS=Math.max(12,Math.min(27,Math.round(ROWS*ratio)));}else{COLS=11;ROWS=Math.max(12,Math.min(24,Math.round(COLS/ratio)));}canvas.width=COLS*CELL;canvas.height=ROWS*CELL;document.body.dataset.boardCols=String(COLS);document.body.dataset.boardRows=String(ROWS);}
const skins=[["Kiwi","#79df62","#dcff98","#319e58","#245c42","#28664a"],["Bubble","#52c9ff","#c4f8ff","#3579c9","#235477","#2c6386"],["Flama","#ff9c49","#ffe39a","#df654b","#724735","#80523b"],["Luna","#b68cff","#f2dcff","#7859d7","#443d75","#4c4583"],["Candy","#ff80b6","#ffe2ef","#cf5799","#733e66","#80496f"],["Arcoíris","#79e5d4","#fff0a5","#3f9bc6","#285a63","#326872"]];
let skin=0,mode='easy',sound=true;
const countries=[["Original",""],["España","🇪🇸",["#e53e46","#ffd85e","#e53e46"]],["Marruecos","🇲🇦",["#d73c45","#188655","#d73c45"]],["Bélgica","🇧🇪",["#242a37","#ffe058","#e54b56"]],["Irlanda","🇮🇪",["#2eaf78","#fff5dc","#f6a049"]],["Francia","🇫🇷",["#397ae0","#f8f6e8","#ef5b65"]],["Portugal","🇵🇹",["#1d9e67","#e74a50","#f9d55f"]],["Brasil","🇧🇷",["#2ca963","#ffdc55","#3978d6"]],["Argentina","🇦🇷",["#7bcaec","#ffffff","#7bcaec"]],["Alemania","🇩🇪",["#252935","#e84d50","#ffd458"]],["Italia","🇮🇹",["#2ba768","#fff6e5","#e95059"]],["Inglaterra","🏴",["#faf4e9","#e64b53","#faf4e9"]],["Países Bajos","🇳🇱",["#e6505b","#fff5e3","#3b78d3"]],["México","🇲🇽",["#23895b","#fff4df","#e74f5a"]]];
let country=0,selfieImage=null,selfieSession=null,selfiePoll=0,selfieGeneration=0,turboMs=0,selfieChoice=0;
try{country=Math.max(0,Math.min(countries.length-1,Number(localStorage.getItem('riffan.snake.country'))||0));}catch(e){}
function selectCountry(i){country=(i+countries.length)%countries.length;const c=countries[country];document.getElementById('country-name').textContent=(c[1]+' '+c[0]).trim();document.getElementById('country-swatch').style.background=c[2]?'linear-gradient(90deg,'+c[2].map((v,j)=>v+' '+(j*100/3)+'% '+((j+1)*100/3)+'%').join(',')+')':skins[skin][1];try{localStorage.setItem('riffan.snake.country',String(country));}catch(e){}draw();}
function speedRate(){return turboMs>0?Math.max(65,Math.round(tickRate*.65)):tickRate;}
function scheduleTick(){clearInterval(timerId);if(running&&!paused)timerId=setInterval(tick,speedRate());}

try{skin=Math.max(0,Math.min(5,Number(localStorage.getItem('riffan.snake.skin'))||0));mode=localStorage.getItem('riffan.snake.mode')==='normal'?'normal':'easy';sound=localStorage.getItem('riffan.snake.sound')!=='off';}catch(e){}
const reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let sparks=[],prevSnake=[],lastMove=0,animId=0,lastPaint=0,menuRow=0,overChoice=0;
function persist(){try{localStorage.setItem('riffan.snake.skin',String(skin));localStorage.setItem('riffan.snake.mode',mode);localStorage.setItem('riffan.snake.sound',sound?'on':'off');}catch(e){}}
function selectSkin(i){skin=(i+6)%6;document.querySelectorAll('[data-skin]').forEach((el,j)=>el.setAttribute('aria-pressed',String(j===skin)));persist();updateWorldUI();selectCountry(country);draw();}
function selectMode(m){mode=m;document.querySelectorAll('[data-mode]').forEach(el=>el.setAttribute('aria-pressed',String(el.getAttribute('data-mode')===mode)));persist();}
let audio=null,musicPending=false,musicWanted=false;
const soundtrack=document.getElementById('party-music');
soundtrack.volume=.30;soundtrack.loop=true;
function audioReady(){if(!sound)return;try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;if(!audio)audio=new AC();if(audio.state==='suspended')audio.resume().catch(()=>{});}catch(e){}}
function tone(hz,len,delay=0,vol=.035,type='sine',endHz=hz){if(!sound||!audio||audio.state!=='running')return;try{const t=audio.currentTime+delay,o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.setValueAtTime(hz,t);o.frequency.exponentialRampToValueAtTime(Math.max(20,endHz),t+len);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(vol,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+len);o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+len+.02);}catch(e){}}
function effect(kind){if(!sound)return;const notes={apple:[523,784],orange:[440,660,880],berry:[659,587,880],grape:[392,494,659],pear:[349,523],banana:[523,659,784,1047],football:[392,523,784,1047],star:[523,659,784,1047,1319],level:[392,523,659,784],start:[523,659,784],over:[392,330,262]};if(kind==='bomb'){tone(145,.42,0,.13,'triangle',38);if(audio&&audio.state==='running'){try{const n=Math.floor(audio.sampleRate*.36),buf=audio.createBuffer(1,n,audio.sampleRate),d=buf.getChannelData(0);let v=0;for(let i=0;i<n;i++){v=.72*v+.28*(Math.random()*2-1);d[i]=v*Math.pow(1-i/n,2);}const s=audio.createBufferSource(),g=audio.createGain();g.gain.value=.18;s.buffer=buf;s.connect(g);g.connect(audio.destination);s.start();}catch(e){}}return;} (notes[kind]||notes.apple).forEach((n,i)=>tone(n,.14,i*.065,kind==='star'?.055:.045,i%2?'sine':'triangle'));}
function stopMusic(){musicWanted=false;soundtrack.pause();}
function startMusic(){
 if(!sound||document.hidden||paused)return;
 musicWanted=true;
 if(!soundtrack.paused||musicPending)return;
 musicPending=true;
 try{const p=soundtrack.play();if(p&&typeof p.then==='function'){p.then(()=>{musicPending=false;if(!musicWanted||!sound||document.hidden||paused)soundtrack.pause();},()=>{musicPending=false;});}else musicPending=false;}catch(e){musicPending=false;}
}
function toggleSound(){sound=!sound;persist();syncSound();if(sound){audioReady();effect('apple');startMusic();}else stopMusic();}
function retryAudio(){if(sound&&!paused&&(running||startOverlay.classList.contains('visible'))){audioReady();startMusic();}}
function syncSound(){const el=document.getElementById('sound-menu');el.setAttribute('aria-pressed',String(sound));el.textContent=sound?'♫ Sonido':'♫ Silencio';document.getElementById('sound-toggle').textContent=sound?'♫':'×';}
function burst(o,kind){worldFeedback(o,kind);if(reduced)return;const colors=kind==='bomb'?['#ff9249','#ffdc5f','#fff1a7']:kind==='star'?['#fff1a7','#ffcf54','#ffffff']:[skins[skin][2],'#ffb0ca','#ffe581'];for(let i=0;i<(kind==='bomb'?32:18);i++){let a=Math.random()*Math.PI*2,v=40+Math.random()*120;sparks.push({x:(o.x+.5)*CELL,y:(o.y+.5)*CELL,vx:Math.cos(a)*v,vy:Math.sin(a)*v,t:performance.now(),color:colors[i%3],r:2+Math.random()*4});}if(sparks.length>100)sparks.splice(0,sparks.length-100);}
function paintSparks(t){sparks=sparks.filter(p=>t-p.t<650);for(const p of sparks){const a=Math.max(0,(t-p.t)/1000);ctx.globalAlpha=Math.max(0,1-a/.65);circle(p.x+p.vx*a,p.y+p.vy*a+70*a*a,p.r*(1-a),p.color);}ctx.globalAlpha=1;}

fitBoard();
let bonus=[],bombs=[],lives=3,eaten=0,steps=0,invincible=0;
const same=(a,b)=>a.x===b.x&&a.y===b.y;
const fruits=[{kind:'apple',points:10},{kind:'orange',points:15},{kind:'berry',points:20},{kind:'grape',points:25},{kind:'pear',points:15},{kind:'banana',points:20}];

const scoreEl = document.getElementById("score");
const highScoreEl = document.getElementById("high-score");
const finalScoreEl = document.getElementById("final-score");
const startOverlay = document.getElementById("start-overlay");
const overOverlay = document.getElementById("over-overlay");
const startBtn = document.getElementById("start-btn");
const restartBtn = document.getElementById("restart-btn");

const COLORS = {
  gridA: "#143b2c",
  gridB: "#194634",
  snakeHead: "#C6F24E",
  snakeBody: "#8BC63F",
  snakeBodyAlt: "#4C8A1E",
  eye: "#0A0E13",
  apple: "#E4402D",
  appleShine: "#FF8A73",
  leaf: "#4C8A1E",
};

/* Original Riffan art system. Cached Canvas 2D terrain and fruit sprites. */
const worlds=[["Jardín de Kiwi","Selva de las frutas","#427e4c","#204b37","#a7d781","#d8f3a5","leaf"],["Laguna de Bubble","Océano de diversión","#357caa","#183f65","#8fddf5","#bbf4ff","bubble"],["Isla de Flama","Aventura tropical","#bc7855","#653c3f","#ffc37d","#ffe4a3","sun"],["Galaxia de Luna","Viaje entre estrellas","#6664a4","#302d5d","#bba7e8","#ffdb7d","star"],["Reino de Candy","Mundo de caramelos","#b66f9a","#693e71","#f1a8cd","#ffdbea","candy"],["Arcoíris mágico","Fiesta de colores","#4795a0","#2b596d","#8de4d9","#e4ffe5","rainbow"]];
const terrain=document.createElement('canvas'),tg=terrain.getContext('2d'),sprites={},rings=[],floaters=[];
let terrainSkin=-1;
function seedRand(seed){return function(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function disc(g,x,y,r,color){g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();}
function star(g,x,y,r,color,rot=0){g.fillStyle=color;g.beginPath();for(let i=0;i<10;i++){let a=i*Math.PI/5-Math.PI/2+rot,rr=i%2?r*.46:r;g[i?'lineTo':'moveTo'](x+Math.cos(a)*rr,y+Math.sin(a)*rr);}g.closePath();g.fill();}
function ball(g,x,y,r,light,base,dark){let a=g.createRadialGradient(x-r*.35,y-r*.45,r*.07,x,y,r);a.addColorStop(0,light);a.addColorStop(.46,base);a.addColorStop(1,dark);disc(g,x,y,r,a);}
function buildTerrain(){
 if(terrainSkin===skin&&terrain.width===canvas.width&&terrain.height===canvas.height)return;
 terrainSkin=skin;terrain.width=canvas.width;terrain.height=canvas.height;
 const g=tg,w=terrain.width,h=terrain.height,p=worlds[skin],r=seedRand(794+skin*311);
 const bg=g.createLinearGradient(0,0,w,h);bg.addColorStop(0,p[2]);bg.addColorStop(1,p[3]);g.fillStyle=bg;g.fillRect(0,0,w,h);
 for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++){g.fillStyle=(x+y)%2?'rgba(255,255,255,.065)':'rgba(0,0,0,.045)';g.fillRect(x*CELL,y*CELL,CELL,CELL);g.strokeStyle='rgba(255,255,255,.075)';g.lineWidth=.8;g.strokeRect(x*CELL+.5,y*CELL+.5,CELL-1,CELL-1);}
 for(let i=0;i<85;i++){const x=r()*w,y=r()*h,edge=x<65||x>w-65||y<55||y>h-55,sz=(edge?9:3)+r()*(edge?17:4);g.globalAlpha=edge?.26:.10;
 if(p[6]==='leaf'){g.save();g.translate(x,y);g.rotate(r()*Math.PI*2);g.fillStyle=p[4];g.beginPath();g.ellipse(0,0,sz*.48,sz,0,0,Math.PI*2);g.fill();g.strokeStyle=p[5];g.lineWidth=1;g.beginPath();g.moveTo(0,-sz*.7);g.lineTo(0,sz*.7);g.stroke();g.restore();}
 else if(p[6]==='star')star(g,x,y,sz,p[5],r()*3);
 else if(p[6]==='bubble'){g.strokeStyle=p[5];g.lineWidth=2;g.beginPath();g.arc(x,y,sz,0,Math.PI*2);g.stroke();disc(g,x-sz*.3,y-sz*.3,sz*.18,p[5]);}
 else if(p[6]==='candy'){g.save();g.translate(x,y);g.rotate(r()*3);g.fillStyle=p[4];g.fillRect(-sz,-sz*.4,sz*2,sz*.8);g.fillStyle=p[5];g.fillRect(-sz*.3,-sz*.4,sz*.4,sz*.8);g.restore();}
 else {disc(g,x,y,sz,p[4]);disc(g,x-sz*.3,y-sz*.25,sz*.45,p[5]);}}
 g.globalAlpha=1;const v=g.createRadialGradient(w*.5,h*.45,Math.min(w,h)*.15,w*.5,h*.5,Math.max(w,h)*.65);v.addColorStop(0,'rgba(255,255,255,.035)');v.addColorStop(1,'rgba(0,0,0,.18)');g.fillStyle=v;g.fillRect(0,0,w,h);
}
function makeSprite(kind){
 if(sprites[kind])return sprites[kind];const s=document.createElement('canvas');s.width=s.height=72;const g=s.getContext('2d');g.translate(36,36);g.scale(2,2);
 g.fillStyle='#13223755';g.beginPath();g.ellipse(0,13,12,4,0,0,Math.PI*2);g.fill();
 const fruit=(x,y,r,l,b,d)=>ball(g,x,y,r,l,b,d);
 const stem=()=>{g.strokeStyle='#805239';g.lineWidth=2.2;g.lineCap='round';g.beginPath();g.moveTo(0,-7);g.quadraticCurveTo(-1,-12,3,-15);g.stroke();g.fillStyle='#98df72';g.beginPath();g.ellipse(6,-12,5,2.7,-.5,0,Math.PI*2);g.fill();};
 if(kind==='apple'){fruit(-4,1,9,'#ffd3c2','#fa6e68','#c43950');fruit(4,1,9,'#ffc3b1','#ef5059','#a92d46');stem();}
 else if(kind==='orange'){fruit(0,1,12,'#fff0ad','#ffa83e','#d97535');for(let i=0;i<7;i++)disc(g,-6+(i*7)%12,-3+(i*5)%9,.65,'#ffe0a2');stem();}
 else if(kind==='berry'){g.fillStyle='#e95486';g.beginPath();g.moveTo(-11,-5);g.bezierCurveTo(-15,8,0,16,0,16);g.bezierCurveTo(10,8,15,-5,9,-9);g.quadraticCurveTo(0,-15,-11,-5);g.fill();for(let i=0;i<8;i++)disc(g,-6+(i*5)%12,-5+(i*7)%15,1,'#ffe9b7');stem();}
 else if(kind==='grape'){[[-6,-6],[5,-6],[-9,1],[0,1],[8,1],[-4,8],[4,8],[0,13]].forEach(p=>fruit(p[0],p[1],5,'#edd3ff','#b98bef','#7953b7'));stem();}
 else if(kind==='pear'){fruit(0,5,10,'#fff5b0','#c7df70','#79ae4e');fruit(0,-3,7,'#f9f8b4','#c7df70','#86b94d');stem();}
 else if(kind==='banana'){g.strokeStyle='#b17b36';g.lineWidth=10;g.lineCap='round';g.beginPath();g.arc(-2,-4,10,.1,2.65);g.stroke();g.strokeStyle='#ffdc5f';g.lineWidth=8;g.beginPath();g.arc(-2,-5,10,.1,2.65);g.stroke();g.strokeStyle='#fff4a8';g.lineWidth=2;g.beginPath();g.arc(-2,-5,12,.3,2.35);g.stroke();}
 else if(kind==='star'){star(g,0,2,14,'#bb8038');star(g,0,0,14,'#ffde68');star(g,0,-1,10,'#ffed9d');disc(g,-3,-1,1.3,'#76503a');disc(g,3,-1,1.3,'#76503a');g.strokeStyle='#76503a';g.lineWidth=1.2;g.beginPath();g.arc(0,1,3,0,Math.PI);g.stroke();}
 else if(kind==='football'){fruit(0,0,13,'#fff','#f6f5e9','#8392a4');g.fillStyle='#283544';g.beginPath();for(let i=0;i<5;i++){const a=i*Math.PI*2/5-Math.PI/2;g[i?'lineTo':'moveTo'](Math.cos(a)*5,Math.sin(a)*5);}g.closePath();g.fill();for(let i=0;i<5;i++){const a=i*Math.PI*2/5-Math.PI/2;disc(g,Math.cos(a)*10,Math.sin(a)*10,2.4,'#283544');}}else if(kind==='bomb'){fruit(0,3,12,'#8293ac','#3c475d','#192235');g.fillStyle='#636d7e';g.fillRect(-3,-11,6,5);g.strokeStyle='#bd925e';g.lineWidth=2.4;g.beginPath();g.moveTo(0,-10);g.quadraticCurveTo(5,-16,9,-13);g.stroke();star(g,10,-13,4,'#ffe078');}
 sprites[kind]=s;return s;
}
function drawPartyItem(o){if(!o)return;const now=performance.now(),wave=reduced?0:Math.sin(now/220+o.x*.7),x=(o.x+.5)*CELL,y=(o.y+.5)*CELL,size=o.kind==='star'?CELL*1.03:CELL*.96;
 if(o.kind==='star'||o.kind==='bomb'){ctx.save();ctx.globalAlpha=o.kind==='star'?.23:.15;circle(x,y,CELL*.46+wave*2,o.kind==='star'?'#ffde68':'#ffb675');ctx.restore();}
 ctx.drawImage(makeSprite(o.kind),x-size/2,y-size/2+wave*1.6,size,size);
 if(o.kind==='star'&&!reduced){const a=now/430;star(ctx,x+Math.cos(a)*CELL*.47,y+Math.sin(a)*CELL*.47,4,'#fff4c0');}
 if(o.kind==='bomb'&&!reduced)star(ctx,x+CELL*.29,y-CELL*.32,3.8+wave,'#fff5b0',now/350);
}
function snakePoint(i,t){const o=snake[i],p=prevSnake[i]||o,wrap=Math.abs(p.x-o.x)>1||Math.abs(p.y-o.y)>1;return {x:(wrap?o.x:p.x+(o.x-p.x)*t)*CELL+CELL/2,y:(wrap?o.y:p.y+(o.y-p.y)*t)*CELL+CELL/2};}
function snakeColor(i){if(country&&countries[country][2])return countries[country][2][i%3];return skin===5&&i>0?['#ffa0aa','#ffdb78','#98e58a','#76dcf2','#c0a3ff'][i%5]:skins[skin][1];}
function renderPartySnake(){
 if(!snake||!snake.length)return;const p=skins[skin],now=performance.now(),t=paused||!running||reduced?1:Math.min(1,(now-lastMove)/Math.max(1,speedRate())*1.25),points=snake.map((_,i)=>snakePoint(i,t));
 ctx.save();ctx.lineJoin='round';ctx.lineCap='round';if(invincible&&Math.floor(now/140)%2===0)ctx.globalAlpha=.55;
 for(let i=points.length-1;i>0;i--){const a=points[i],b=points[i-1];if(Math.abs(a.x-b.x)>CELL*2||Math.abs(a.y-b.y)>CELL*2)continue;line(a.x,a.y+3,b.x,b.y+3,p[3],CELL*.79);line(a.x,a.y,b.x,b.y,snakeColor(i),CELL*.72);}
 for(let i=points.length-1;i>=1;i--){const q=points[i],r=CELL*(i===points.length-1?.34:.42);ball(ctx,q.x,q.y,r,p[2],snakeColor(i),p[3]);if(i%3===0)ellipse(q.x-5,q.y-6,5.5,2.7,p[2],-.2);}
 const h=points[0];ctx.translate(h.x,h.y);ctx.rotate(Math.atan2(direction.y,direction.x));ctx.scale(CELL/30,CELL/30);ball(ctx,0,0,14,p[2],snakeColor(0),p[3]);if(selfieImage){ctx.save();ctx.beginPath();ctx.arc(0,0,12.7,0,Math.PI*2);ctx.clip();ctx.rotate(-Math.atan2(direction.y,direction.x));ctx.drawImage(selfieImage,-13,-13,26,26);ctx.restore();ctx.restore();return;}ellipse(5,0,9.5,10.5,p[2]);
 const blink=!reduced&&Math.floor(now/280)%19===0,er=blink?1.1:5.7;ellipse(0,-6,5.3,er,'#fff');ellipse(0,6,5.3,er,'#fff');
 if(!blink){circle(2,-6,2.5,'#22364a');circle(2,6,2.5,'#22364a');circle(3,-7,.9,'#fff');circle(3,5,.9,'#fff');}
 circle(8,-8,2.4,'#ffb6ad');circle(8,8,2.4,'#ffb6ad');ctx.strokeStyle='#304148';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(4,0,4,-.8,.8);ctx.stroke();
 if(skin===0){ellipse(-10,-8,5,2.8,p[2],.6);ellipse(-10,8,5,2.8,p[2],-.6);}
 if(skin===1){circle(-10,-9,3,'#bdf6ff');circle(-10,9,3,'#bdf6ff');}
 if(skin===2){line(-7,-8,-12,-14,p[2],4);line(-7,8,-12,14,p[2],4);}
 if(skin===3)star(ctx,-9,0,5,'#ffdf78');
 if(skin===4){circle(-9,-3,3,'#fff0ed');circle(-9,3,3,'#fff0ed');}
 if(skin===5){ctx.strokeStyle='#ffb3a7';ctx.lineWidth=2.8;ctx.beginPath();ctx.arc(-2,0,11,1.9,4.4);ctx.stroke();}
 ctx.restore();
}
function worldFeedback(o,kind){if(reduced)return;const now=performance.now();rings.push({x:(o.x+.5)*CELL,y:(o.y+.5)*CELL,t:now,kind});floaters.push({x:(o.x+.5)*CELL,y:(o.y+.5)*CELL,t:now,txt:kind==='bomb'?'BOOOM!':kind==='star'?'+50':('+'+(o.points||10)),color:kind==='bomb'?'#ffad75':kind==='star'?'#ffe87e':'#f1ffdf'});if(rings.length>10)rings.shift();if(floaters.length>10)floaters.shift();}
function drawWorldFeedback(now){for(let i=rings.length-1;i>=0;i--){const p=rings[i],a=(now-p.t)/550;if(a>=1){rings.splice(i,1);continue;}ctx.save();ctx.globalAlpha=(1-a)*.65;ctx.strokeStyle=p.kind==='bomb'?'#ffad6c':'#fff1a5';ctx.lineWidth=3*(1-a)+1;ctx.beginPath();ctx.arc(p.x,p.y,8+a*(p.kind==='bomb'?70:40),0,Math.PI*2);ctx.stroke();ctx.restore();}
 for(let i=floaters.length-1;i>=0;i--){const p=floaters[i],a=(now-p.t)/850;if(a>=1){floaters.splice(i,1);continue;}ctx.save();ctx.globalAlpha=1-a;ctx.textAlign='center';ctx.font='900 22px Arial';ctx.lineWidth=4;ctx.strokeStyle='#283941';ctx.strokeText(p.txt,p.x,p.y-13-a*38);ctx.fillStyle=p.color;ctx.fillText(p.txt,p.x,p.y-13-a*38);ctx.restore();}}
function updateWorldUI(){const w=worlds[skin];document.documentElement.style.setProperty('--world-accent',w[5]);document.documentElement.style.setProperty('--world-dark',w[3]);document.getElementById('world-name').textContent=w[0];document.getElementById('world-caption').textContent=w[1];}

const HIGH_SCORE_KEY = "riffan.snakeclassic.highScore";
let memoryBest=0, paused=false, turnQueued=false;

let snake, direction, nextDirection, food, score, tickRate, timerId, running;

function loadHighScore() {
  try { return Math.max(memoryBest, parseInt(localStorage.getItem(HIGH_SCORE_KEY) || "0", 10) || 0); } catch(e) { return memoryBest; }
}

function saveHighScoreIfNeeded() {
  const best = loadHighScore();
  if (score > best) {
    memoryBest=score; try { localStorage.setItem(HIGH_SCORE_KEY, String(score)); } catch(e) {}
  }
  highScoreEl.textContent = Math.max(best, score);
}

function randomCell() {
  const free=[];
  for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++){const q={x,y};if(!snake.some(seg=>same(seg,q))&&!bonus.some(seg=>same(seg,q))&&!bombs.some(seg=>same(seg,q))&&!obstacles.some(seg=>same(seg,q))&&(!food||!same(food,q)))free.push(q);}
  return free.length?free[Math.floor(Math.random()*free.length)]:null;
}

function resetState() {
  fitBoard();obstacles=[];turboMs=0;
  const x=Math.floor(COLS/3),y=Math.floor(ROWS/2);
  snake=[{x,y},{x:x-1,y},{x:x-2,y}];
  direction = { x: 1, y: 0 };
  nextDirection = { x: 1, y: 0 };
  score = 0;
  tickRate = mode==='easy'?240:175; prevSnake=snake.slice();lastMove=performance.now();sparks=[];rings.length=0;floaters.length=0;
  turnQueued=false; paused=false;
  bonus=[];bombs=[];food=null;lives=3;eaten=0;steps=0;invincible=0;
  spawnFood();spawnSpecial(bonus,"star",Math.ceil(12000/tickRate));spawnSpecial(bonus,"football",Math.ceil(16000/tickRate));updateHUD();
}

function startGame() {
  startOverlay.classList.remove("visible");
  overOverlay.classList.remove("visible");
  resetState();
  document.getElementById('toast').textContent='';
  overOverlay.querySelector(".overlay-title").textContent="Fin de partida";
  document.getElementById("pause-btn").textContent="Ⅱ";
  running = true;
  audioReady();effect("start");startMusic();
  clearInterval(timerId);
  scheduleTick();
  draw();
}

function endGame() {
  running = false;
  stopMusic();effect("over");overChoice=0;document.getElementById("restart-btn").classList.add("remote-selected");document.getElementById("change-skin").classList.remove("remote-selected");
  clearInterval(timerId);
  saveHighScoreIfNeeded();
  finalScoreEl.textContent = score;
  overOverlay.classList.add("visible");
}

function spawnFood(){
  const cell=randomCell();if(!cell){food=null;return;}
  food=Object.assign(cell,fruits[eaten%fruits.length]);
}
function updateHUD(){
  scoreEl.textContent=score;document.getElementById('turbo').textContent=turboMs>0?'⚽ TURBO '+Math.ceil(turboMs/1000)+'s':'⚽ Turbo';
  document.getElementById('lives').textContent='♥'.repeat(lives)+'♡'.repeat(3-lives);
  document.getElementById('level').textContent=1+Math.floor(eaten/FRUITS_PER_LEVEL);
  document.getElementById('level-progress').textContent=(eaten%FRUITS_PER_LEVEL)+'/'+FRUITS_PER_LEVEL+' frutas';
  saveHighScoreIfNeeded();
}
let toastTimer;
function notify(msg){const el=document.getElementById('toast');el.textContent=msg;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.textContent='',1200);}
function stageNumber(){return 1+Math.floor(eaten/FRUITS_PER_LEVEL);}
function connectedBoard(blocks){const walls=new Set(blocks.map(o=>o.x+','+o.y)),seen=new Set(),q=[snake[0]];for(let i=0;i<q.length;i++){const p=q[i],key=p.x+','+p.y;if(seen.has(key)||walls.has(key)||p.x<0||p.x>=COLS||p.y<0||p.y>=ROWS)continue;seen.add(key);for(const d of [[1,0],[-1,0],[0,1],[0,-1]])q.push({x:p.x+d[0],y:p.y+d[1]});}return seen.size===COLS*ROWS-walls.size;}
function addLevelObstacles(){const level=stageNumber(),target=Math.min(mode==='easy'?12:20,(level-1)*2);let attempts=0;while(obstacles.length<target&&attempts++<180){const a=randomCell();if(!a||snake.some(p=>Math.abs(p.x-a.x)+Math.abs(p.y-a.y)<(mode==='easy'?3:2)))continue;if(a.x===0||a.x===COLS-1||a.y===0||a.y===ROWS-1)continue;if(food&&Math.abs(food.x-a.x)+Math.abs(food.y-a.y)<2)continue;const candidate=obstacles.concat(a);if(connectedBoard(candidate))obstacles=candidate;}}
function spawnSpecial(list,type,ttl){
  let cell=randomCell();
  if(!cell)return;
  if(type==='bomb'&&Math.abs(cell.x-snake[0].x)+Math.abs(cell.y-snake[0].y)<5)return;
  list.push(Object.assign(cell,{kind:type,expires:steps+ttl}));
}
function tick() {
  if(turboMs>0){turboMs=Math.max(0,turboMs-speedRate());if(!turboMs){scheduleTick();notify('Turbo terminado');}updateHUD();}
  prevSnake=snake.slice();lastMove=performance.now();direction=nextDirection;turnQueued=false;steps++;if(invincible>0)invincible--;
  bonus=bonus.filter(o=>o.expires>steps);bombs=bombs.filter(o=>o.expires>steps);
  const head={x:snake[0].x+direction.x,y:snake[0].y+direction.y};
  if(mode==="easy"){head.x=(head.x+COLS)%COLS;head.y=(head.y+ROWS)%ROWS;}
  const eating=food&&same(head,food);
  const starIndex=bonus.findIndex(o=>o.kind==='star'&&same(o,head));
  const footballIndex=bonus.findIndex(o=>o.kind==='football'&&same(o,head));
  const bombIndex=bombs.findIndex(o=>same(o,head));
  if(head.x<0||head.x>=COLS||head.y<0||head.y>=ROWS||
    (eating?snake:snake.slice(0,-1)).some(o=>same(o,head))||obstacles.some(o=>same(o,head))){endGame();return;}
  snake.unshift(head);
  if(eating){
    effect(food.kind);burst(food,'fruit');score+=food.points;eaten++;notify('¡Ñam! +'+food.points);food=null;
    if(eaten%3===0&&!bonus.some(o=>o.kind==='star'))spawnSpecial(bonus,'star',Math.ceil(9500/tickRate));
    if(eaten%2===0&&!bonus.some(o=>o.kind==='football'))spawnSpecial(bonus,'football',Math.ceil(16000/tickRate));
    if(eaten>=2&&bombs.length<Math.min(5,1+Math.floor(eaten/4)))spawnSpecial(bombs,'bomb',Math.ceil(18000/tickRate));
    spawnFood();updateHUD();
    if(!food){endGame();overOverlay.querySelector('.overlay-title').textContent='¡Tablero completado!';draw();return;}
    if(eaten%FRUITS_PER_LEVEL===0){addLevelObstacles();effect('level');notify('¡Nivel '+stageNumber()+'! Nuevos obstáculos');tickRate=Math.max(mode==='easy'?145:95,tickRate-(mode==='easy'?9:10));scheduleTick();}
  }else{
    snake.pop();
    if(starIndex>=0){burst(bonus[starIndex],'star');effect('star');bonus.splice(starIndex,1);score+=50;notify('¡Estrella! +50');updateHUD();}
    if(footballIndex>=0){burst(bonus[footballIndex],'star');effect('football');bonus.splice(footballIndex,1);turboMs=6000;score+=20;scheduleTick();notify('¡TURBO! +20');updateHUD();}
    if(bombIndex>=0){burst(bombs[bombIndex],'bomb');effect('bomb');bombs.splice(bombIndex,1);const wrap=document.querySelector('.board-wrap');wrap.classList.remove('party-shake');void wrap.offsetWidth;wrap.classList.add('party-shake');if(!invincible){lives--;invincible=8;notify('¡BOOOM! −1 vida');updateHUD();if(!lives){endGame();draw();return;}}}
  }
  if(eaten>=2&&steps%35===0&&bombs.length<Math.min(5,1+Math.floor(eaten/4)))spawnSpecial(bombs,'bomb',Math.ceil(18000/tickRate));
  draw();
}
function drawGrid(){buildTerrain();ctx.drawImage(terrain,0,0);}
function drawObstacles(){for(const o of obstacles){const x=(o.x+.5)*CELL,y=(o.y+.5)*CELL;ctx.save();ellipse(x,y+CELL*.32,CELL*.38,CELL*.1,'#17243b66');ball(ctx,x,y,CELL*.37,'#e1ddc7','#9baaa9','#556978');ellipse(x-5,y-7,6,3,'#e5e8d5',-.3);ctx.restore();}}
function circle(x,y,r,color){ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();}
function ellipse(x,y,rx,ry,color,rot=0){ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,rot,0,Math.PI*2);ctx.fill();}
function line(x,y,x2,y2,color,width=2){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.stroke();}
function drawItem(o){
  if(!o)return;const x=o.x*CELL+CELL/2,y=o.y*CELL+CELL/2+(reduced?0:Math.sin(performance.now()/220+o.x)*2);
  if(o.kind==='star'){ctx.fillStyle='#ffdc53';ctx.beginPath();for(let i=0;i<10;i++){let a=i*Math.PI/5-Math.PI/2,r=i%2?5:13;ctx[i?'lineTo':'moveTo'](x+Math.cos(a)*r,y+Math.sin(a)*r);}ctx.closePath();ctx.fill();circle(x-3,y-3,2,'#fff9b2');return;}
  if(o.kind==='bomb'){circle(x,y+2,11,'#17202a');circle(x-4,y-2,3,'#7b8b9b');line(x+4,y-7,x+7,y-14,'#dc9a52',3);circle(x+8,y-13,3,'#ffd966');return;}
  if(o.kind==='apple'){circle(x-4,y+2,8,'#ff6469');circle(x+4,y+2,8,'#ff6469');circle(x-5,y-2,3,'#ffb9a6');}
  if(o.kind==='orange'){circle(x,y+1,11,'#ffad42');circle(x-4,y-4,3,'#ffe1a0');}
  if(o.kind==='berry'){ellipse(x,y+2,9,11,'#ff6d9d');for(let i=0;i<5;i++)circle(x-4+i%3*4,y-3+Math.floor(i/3)*7,1.3,'#fff1c0');}
  if(o.kind==='grape'){for(let i=0;i<6;i++)circle(x+[-5,5,-8,0,8,0][i],y+[-5,-5,2,2,2,8][i],5,'#c38bfa');circle(x-6,y-7,1.7,'#eee0ff');}
  if(o.kind==='banana'){ctx.strokeStyle='#ffdc54';ctx.lineWidth=7;ctx.lineCap='round';ctx.beginPath();ctx.arc(x-2,y-5,10,.05,2.1);ctx.stroke();return;}
  if(o.kind==='pear'){ellipse(x,y+5,9,8,'#c2e85d');ellipse(x,y-3,6,9,'#c2e85d');}
  line(x,y-8,x+2,y-14,'#976642',2);ellipse(x+6,y-12,5,2.4,'#86dd6a',-.4);
}
function drawFood(){drawPartyItem(food);bonus.forEach(drawPartyItem);bombs.forEach(drawPartyItem);}
function drawSnake(){renderPartySnake();}
function drawEyes(x, y) {
  const offsets = {
    "1,0": [
      [CELL * 0.62, CELL * 0.3],
      [CELL * 0.62, CELL * 0.7],
    ],
    "-1,0": [
      [CELL * 0.38, CELL * 0.3],
      [CELL * 0.38, CELL * 0.7],
    ],
    "0,1": [
      [CELL * 0.3, CELL * 0.62],
      [CELL * 0.7, CELL * 0.62],
    ],
    "0,-1": [
      [CELL * 0.3, CELL * 0.38],
      [CELL * 0.7, CELL * 0.38],
    ],
  };
  const key = `${direction.x},${direction.y}`;
  const pair = offsets[key] || offsets["1,0"];

  ctx.fillStyle = COLORS.eye;
  pair.forEach(([dx, dy]) => {
    ctx.beginPath();
    ctx.arc(x + dx, y + dy, CELL * 0.09, 0, Math.PI * 2);
    ctx.fill();
  });
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function draw() {
  drawGrid();
  drawObstacles();drawFood();
  drawSnake();paintSparks(performance.now());drawWorldFeedback(performance.now());
}

function animate(t){if(!document.hidden&&!paused&&t-lastPaint>=32){lastPaint=t;draw();}animId=requestAnimationFrame(animate);}
function setDirection(x, y) {
  if (turnQueued || (direction.x === -x && direction.y === -y) || (direction.x===x&&direction.y===y)) return;
  nextDirection = { x, y }; turnQueued=true;
}

function handleKey(e) {
  const key = e.key;
  if(key==="Enter"||key===" "){e.preventDefault();if(e.repeat)return;if(!running)startGame();else togglePause();return;}
  const moveKeys = [
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "w",
    "a",
    "s",
    "d",
    "W",
    "A",
    "S",
    "D",
  ];
  if (moveKeys.includes(key) || key === " ") e.preventDefault();

  if (!running) {
    if (key === " " && startOverlay.classList.contains("visible")) {
      startGame();
      return;
    }
    if (
      (key === "r" || key === "R") &&
      overOverlay.classList.contains("visible")
    ) {
      startGame();
      return;
    }
    return;
  }

  switch (key) {
    case "ArrowUp":
    case "w":
    case "W":
      setDirection(0, -1);
      break;
    case "ArrowDown":
    case "s":
    case "S":
      setDirection(0, 1);
      break;
    case "ArrowLeft":
    case "a":
    case "A":
      setDirection(-1, 0);
      break;
    case "ArrowRight":
    case "d":
    case "D":
      setDirection(1, 0);
      break;
    case "r":
    case "R":
      startGame();
      break;
  }
}

// touch swipe support
let touchStart = null;
canvas.addEventListener(
  "touchstart",
  (e) => {
    const t = e.changedTouches[0];
    touchStart = { x: t.clientX, y: t.clientY };
  },
  { passive: true },
);

canvas.addEventListener(
  "touchend",
  (e) => {
    if (!touchStart) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStart.x;
    const dy = t.clientY - touchStart.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;

    if (!running) {
      startGame();
      return;
    }

    if (Math.abs(dx) > Math.abs(dy)) {
      setDirection(dx > 0 ? 1 : -1, 0);
    } else {
      setDirection(0, dy > 0 ? 1 : -1);
    }
    touchStart = null;
  },
  { passive: true },
);

function togglePause(){if(!running)return;paused=!paused;if(paused)stopMusic();else {audioReady();startMusic();lastMove=performance.now();}clearInterval(timerId);document.getElementById("pause-btn").textContent=paused?"▶":"Ⅱ";if(paused){draw();ctx.fillStyle="#0009";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle="#fff";ctx.font="bold 28px Arial";ctx.textAlign="center";ctx.fillText("PAUSA",canvas.width/2,canvas.height/2);ctx.textAlign="start";}else scheduleTick();}
const isTv=/[?&]platform=tv(?:&|$)/.test(location.search);
if(isTv)document.body.classList.add("snake-tv");
function exitSnake(){closeSelfie();removeSelfie();stopMusic();cancelAnimationFrame(animId);clearInterval(timerId);running=false;if(parent!==window)parent.postMessage({type:"riffan-racing-exit"},location.origin==="null"?"*":location.origin);else location.href="../../../";}
async function selfieApi(action,body){const r=await fetch('/api/games/snake-selfie/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{}),cache:'no-store'});if(!r.ok)throw Error('Sesión no disponible o caducada');return r.json();}
// Draw the QR as integer-size black modules on white, without an SVG image decoder.
function drawSelfieQr(data){
 const c=document.getElementById('selfie-qr');
 const xml=data.qrSvg||(typeof data.qr==='string'&&data.qr.indexOf('data:image/svg+xml;base64,')===0?atob(data.qr.split(',')[1]):'');
 const doc=new DOMParser().parseFromString(xml,'image/svg+xml'),svg=doc.documentElement;
 if(svg.localName!=='svg'||doc.getElementsByTagName('parsererror').length)throw Error('QR inválido');
 const box=(svg.getAttribute('viewBox')||'').trim().split(/[ ,]+/).map(Number);
 if(box.length!==4||box[0]!==0||box[1]!==0||!Number.isInteger(box[2])||box[2]!==box[3]||box[2]<21||box[2]>185)throw Error('Dimensiones QR inválidas');
 const paths=svg.getElementsByTagName('path');if(!paths.length)throw Error('QR sin módulos');
 const d=paths[paths.length-1].getAttribute('d')||'';
 if(!d||d.length>200000)throw Error('QR sin módulos');
 const n=box[2],unit=Math.max(2,Math.floor(360/n));c.width=c.height=n*unit;
 const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.fillStyle='#000';g.imageSmoothingEnabled=false;
 // qrcode.react emits horizontal runs, each one module high. Fallback to Path2D
 // for future encoder versions rather than injecting returned SVG in the DOM.
 const pattern=/M(\d+)\s+(\d+)h(\d+)v1H(\d+)z/gi;
 let m,count=0,matched='';
 while((m=pattern.exec(d))!==null){const x=Number(m[1]),y=Number(m[2]),w=Number(m[3]);if(x+w>n||y>=n||w<1||Number(m[4])!==x)throw Error('Módulos QR inválidos');g.fillRect(x*unit,y*unit,w*unit,unit);count++;matched+=m[0];}
 if(!count||matched.replace(/\s/g,'')!==d.replace(/\s/g,'')){g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.fillStyle='#000';g.save();g.scale(unit,unit);g.fill(new Path2D(d));g.restore();}
 c.hidden=false;c.dataset.ready='true';
}

function closeSelfie(){selfieGeneration++;clearTimeout(selfiePoll);const token=selfieSession;selfieSession=null;if(token)selfieApi('cancel',{token}).catch(()=>{});document.getElementById('selfie-panel').hidden=true;const qr=document.getElementById('selfie-qr');qr.hidden=true;delete qr.dataset.ready;qr.getContext('2d').clearRect(0,0,qr.width,qr.height);}
function selfieFocus(){document.getElementById('selfie-close').classList.toggle('remote-selected',selfieChoice===0);document.getElementById('selfie-remove').classList.toggle('remote-selected',selfieChoice===1);}
function removeSelfie(){selfieImage=null;document.getElementById('selfie-button').textContent='📷 Mi cara (QR)';draw();}
async function openSelfie(){
 closeSelfie();const generation=selfieGeneration,panel=document.getElementById('selfie-panel'),status=document.getElementById('selfie-status');panel.hidden=false;selfieChoice=0;selfieFocus();status.textContent='Generando código…';
 try{const data=await selfieApi('create');if(generation!==selfieGeneration){selfieApi('cancel',{token:data.read}).catch(()=>{});return;}selfieSession=data.read;drawSelfieQr(data);status.textContent='Escanea con la cámara del móvil. Válido 5 minutos.';
 const poll=async()=>{if(generation!==selfieGeneration)return;if(Date.now()>=data.expires){status.textContent='Código caducado. Cierra y vuelve a abrir.';return;}try{const r=await selfieApi('poll',{token:data.read});if(generation!==selfieGeneration)return;if(r.photo){const img=new Image();img.onload=()=>{if(generation!==selfieGeneration)return;selfieImage=img;closeSelfie();document.getElementById('selfie-button').textContent='📷 Foto lista · QR';notify('¡Tu cara está lista!');draw();};img.onerror=()=>{status.textContent='Foto no válida';};img.src=r.photo;return;}}catch(e){if(generation!==selfieGeneration)return;status.textContent='No se pudo conectar. Puedes cerrar y reintentar.';}selfiePoll=setTimeout(poll,1800);};selfiePoll=setTimeout(poll,900);
 }catch(e){if(generation===selfieGeneration){const token=selfieSession;selfieSession=null;if(token)selfieApi('cancel',{token}).catch(()=>{});status.textContent='No se pudo mostrar el QR. Cierra y vuelve a abrir, o juega sin foto.';}}
}

function menuFocus(){document.querySelectorAll('.remote-selected').forEach(el=>el.classList.remove('remote-selected'));const rows=[document.querySelector('[data-skin="'+skin+'"]'),document.querySelector('[data-mode="'+mode+'"]'),document.getElementById('sound-menu'),document.getElementById('country-button'),document.getElementById('selfie-button'),startBtn];rows[menuRow].classList.add('remote-selected');}
function returnMenu(){stopMusic();clearInterval(timerId);running=false;paused=false;overOverlay.classList.remove('visible');startOverlay.classList.add('visible');menuRow=0;menuFocus();startMusic();}
function remoteKey(key,down,repeat){
 if(down&&!repeat&&key!=='Escape')retryAudio();
 if(!document.getElementById('selfie-panel').hidden&&key!=='Escape'){if(down&&!repeat){if(/^Arrow/.test(key)){selfieChoice=1-selfieChoice;selfieFocus();}else if(key==='Enter'){if(selfieChoice===1)removeSelfie();closeSelfie();menuFocus();}}return true;}
 if(down&&!repeat&&startOverlay.classList.contains('visible')&&key!=='Escape'){
  if(key==='ArrowLeft'||key==='ArrowRight'){if(menuRow===0)selectSkin(skin+(key==='ArrowRight'?1:-1));if(menuRow===1)selectMode(mode==='easy'?'normal':'easy');if(menuRow===3)selectCountry(country+(key==='ArrowRight'?1:-1));}
  else if(key==='ArrowDown'||key==='ArrowUp'){menuRow=(menuRow+(key==='ArrowDown'?1:5))%6;}
  else if(key==='Enter'){if(menuRow===2)toggleSound();else if(menuRow===3)selectCountry(country+1);else if(menuRow===4)openSelfie();else startGame();}
  else return false;menuFocus();return true;
 }
 if(down&&!repeat&&overOverlay.classList.contains('visible')&&key!=='Escape'){
  if(key==='ArrowDown'||key==='ArrowUp'||key==='ArrowLeft'||key==='ArrowRight'){overChoice=1-overChoice;restartBtn.classList.toggle('remote-selected',!overChoice);document.getElementById('change-skin').classList.toggle('remote-selected',!!overChoice);return true;}
  if(key==='Enter'){if(overChoice)returnMenu();else startGame();return true;}
 }if(key==="Escape"){if(down)exitSnake();return true;}if(!/^(ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Enter)$/.test(key))return false;if(down&&!repeat){if(paused&&key!=="Enter")return true;handleKey({key,repeat:false,preventDefault:function(){}});}return true;}
window.riffanRacingRemote=function(d){return !!d&&d.type==="riffan-racing-remote"&&remoteKey(d.key,d.down,d.repeat);};
window.addEventListener("message",function(e){if(e.source===parent&&e.origin===location.origin)window.riffanRacingRemote(e.data);});
var codes={4:"Escape",8:"Escape",27:"Escape",158:"Escape",166:"Escape",461:"Escape",10009:"Escape",65307:"Escape",13:"Enter",23:"Enter",66:"Enter",37:"ArrowLeft",38:"ArrowUp",39:"ArrowRight",40:"ArrowDown",19:"ArrowUp",20:"ArrowDown",21:"ArrowLeft",22:"ArrowRight"};
window.addEventListener("keydown",function(e){var k=codes[e.keyCode||e.which]||({Back:"Escape",BrowserBack:"Escape",GoBack:"Escape",NavigateBack:"Escape",OK:"Enter",Select:"Enter",Accept:"Enter"})[e.key]||e.key;if(remoteKey(k,true,e.repeat)){e.preventDefault();e.stopImmediatePropagation();}},true);
document.addEventListener("keydown",function(e){if(!paused||e.key==="Enter"||e.key===" ")handleKey(e);});
document.querySelectorAll("[data-dir]").forEach(function(b){b.addEventListener("click",function(){if(!running)startGame();if(!paused)remoteKey(b.getAttribute("data-dir"),true,false);});});
document.getElementById("pause-btn").addEventListener("click",togglePause);
document.addEventListener("visibilitychange",function(){if(document.hidden){stopMusic();if(running&&!paused)togglePause();}else retryAudio();});
window.addEventListener("pointerdown",retryAudio,true);
window.addEventListener("keydown",retryAudio,true);
soundtrack.addEventListener("canplay",()=>{if(musicWanted)startMusic();});
soundtrack.addEventListener("playing",()=>{document.body.dataset.musicPlaying="true";});
soundtrack.addEventListener("pause",()=>{document.body.dataset.musicPlaying="false";});
document.body.dataset.gameReady="true";
if(parent!==window)parent.postMessage({type:"riffan-racing-ready"},location.origin==="null"?"*":location.origin);
document.querySelectorAll('[data-skin]').forEach((el,i)=>el.addEventListener('click',()=>{selectSkin(i);audioReady();effect('apple');menuRow=0;menuFocus();}));
document.querySelectorAll('[data-mode]').forEach(el=>el.addEventListener('click',()=>{selectMode(el.getAttribute('data-mode'));menuRow=1;menuFocus();}));
document.getElementById('sound-menu').addEventListener('click',toggleSound);
document.getElementById('country-button').addEventListener('click',()=>{selectCountry(country+1);menuRow=3;menuFocus();});
document.getElementById('selfie-button').addEventListener('click',openSelfie);
document.getElementById('selfie-close').addEventListener('click',closeSelfie);
document.getElementById('selfie-remove').addEventListener('click',()=>{removeSelfie();closeSelfie();});
document.getElementById('sound-toggle').addEventListener('click',toggleSound);
document.getElementById('change-skin').addEventListener('click',returnMenu);
window.addEventListener('pagehide',()=>{closeSelfie();selfieImage=null;stopMusic();cancelAnimationFrame(animId);clearInterval(timerId);if(audio)audio.close().catch(()=>{});});
startBtn.addEventListener("click", startGame);
restartBtn.addEventListener("click", startGame);

// initial paint before the first game starts
resetState();
running = false;
highScoreEl.textContent = loadHighScore();
selectSkin(skin);selectCountry(country);selectMode(mode);syncSound();menuFocus();draw();animId=requestAnimationFrame(animate);startMusic();
let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(!running&&startOverlay.classList.contains('visible')){resetState();draw();}},120);});
