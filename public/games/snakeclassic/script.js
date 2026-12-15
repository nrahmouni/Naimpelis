/* ---------------------------------------------------------------
   Snake Game
   Classic grid-based snake built with the canvas API. Demonstrates
   game-loop timing, keyboard event handling, collision detection,
   and DOM updates for score / game state.
--------------------------------------------------------------- */

const canvas = document.getElementById("board");
const ctx = canvas.getContext("2d");

const wide = window.innerWidth >= window.innerHeight;
const COLS = wide ? 36 : 20, ROWS = wide ? 20 : 28;
const CELL = 30;
const skins=[["Kiwi","#79df62","#dcff98","#319e58","#245c42","#28664a"],["Bubble","#52c9ff","#c4f8ff","#3579c9","#235477","#2c6386"],["Flama","#ff9c49","#ffe39a","#df654b","#724735","#80523b"],["Luna","#b68cff","#f2dcff","#7859d7","#443d75","#4c4583"],["Candy","#ff80b6","#ffe2ef","#cf5799","#733e66","#80496f"],["Arcoíris","#79e5d4","#fff0a5","#3f9bc6","#285a63","#326872"]];
let skin=0,mode='easy',sound=true;
try{skin=Math.max(0,Math.min(5,Number(localStorage.getItem('riffan.snake.skin'))||0));mode=localStorage.getItem('riffan.snake.mode')==='normal'?'normal':'easy';sound=localStorage.getItem('riffan.snake.sound')!=='off';}catch(e){}
const reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let sparks=[],prevSnake=[],lastMove=0,animId=0,lastPaint=0,menuRow=0,overChoice=0;
function persist(){try{localStorage.setItem('riffan.snake.skin',String(skin));localStorage.setItem('riffan.snake.mode',mode);localStorage.setItem('riffan.snake.sound',sound?'on':'off');}catch(e){}}
function selectSkin(i){skin=(i+6)%6;document.querySelectorAll('[data-skin]').forEach((el,j)=>el.setAttribute('aria-pressed',String(j===skin)));persist();draw();}
function selectMode(m){mode=m;document.querySelectorAll('[data-mode]').forEach(el=>el.setAttribute('aria-pressed',String(el.getAttribute('data-mode')===mode)));persist();}
let audio=null,musicTimer=0,musicIndex=0;
function audioReady(){if(!sound)return;try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;if(!audio)audio=new AC();if(audio.state==='suspended')audio.resume().catch(()=>{});}catch(e){}}
function tone(hz,len,delay=0,vol=.035,type='sine',endHz=hz){if(!sound||!audio||audio.state!=='running')return;try{const t=audio.currentTime+delay,o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.setValueAtTime(hz,t);o.frequency.exponentialRampToValueAtTime(Math.max(20,endHz),t+len);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(vol,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+len);o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+len+.02);}catch(e){}}
function effect(kind){if(!sound)return;const notes={apple:[523,784],orange:[440,660,880],berry:[659,587,880],grape:[392,494,659],pear:[349,523],banana:[523,659,784,1047],star:[523,659,784,1047,1319],level:[392,523,659,784],start:[523,659,784],over:[392,330,262]};if(kind==='bomb'){tone(145,.42,0,.13,'triangle',38);if(audio&&audio.state==='running'){try{const n=Math.floor(audio.sampleRate*.36),buf=audio.createBuffer(1,n,audio.sampleRate),d=buf.getChannelData(0);let v=0;for(let i=0;i<n;i++){v=.72*v+.28*(Math.random()*2-1);d[i]=v*Math.pow(1-i/n,2);}const s=audio.createBufferSource(),g=audio.createGain();g.gain.value=.18;s.buffer=buf;s.connect(g);g.connect(audio.destination);s.start();}catch(e){}}return;} (notes[kind]||notes.apple).forEach((n,i)=>tone(n,.14,i*.065,kind==='star'?.055:.045,i%2?'sine':'triangle'));}
function stopMusic(){clearInterval(musicTimer);musicTimer=0;}
function startMusic(){stopMusic();if(!sound)return;const melody=[523,659,784,659,587,698,880,698,659,784,1047,784,587,698,784,523];musicIndex=0;musicTimer=setInterval(()=>{if(!running||paused||!sound||document.hidden)return;let i=musicIndex++%melody.length;tone(melody[i],.18,0,.018,'triangle');if(i%4===0)tone(i%8===0?262:196,.32,0,.013,'sine');},280);}
function toggleSound(){sound=!sound;persist();syncSound();if(sound){audioReady();effect('apple');if(running)startMusic();}else stopMusic();}
function syncSound(){const el=document.getElementById('sound-menu');el.setAttribute('aria-pressed',String(sound));el.textContent=sound?'♫ Sonido':'♫ Silencio';document.getElementById('sound-toggle').textContent=sound?'♫':'×';}
function burst(o,kind){if(reduced)return;const colors=kind==='bomb'?['#ff9249','#ffdc5f','#fff1a7']:kind==='star'?['#fff1a7','#ffcf54','#ffffff']:[skins[skin][2],'#ffb0ca','#ffe581'];for(let i=0;i<(kind==='bomb'?32:18);i++){let a=Math.random()*Math.PI*2,v=40+Math.random()*120;sparks.push({x:(o.x+.5)*CELL,y:(o.y+.5)*CELL,vx:Math.cos(a)*v,vy:Math.sin(a)*v,t:performance.now(),color:colors[i%3],r:2+Math.random()*4});}if(sparks.length>100)sparks.splice(0,sparks.length-100);}
function paintSparks(t){sparks=sparks.filter(p=>t-p.t<650);for(const p of sparks){const a=Math.max(0,(t-p.t)/1000);ctx.globalAlpha=Math.max(0,1-a/.65);circle(p.x+p.vx*a,p.y+p.vy*a+70*a*a,p.r*(1-a),p.color);}ctx.globalAlpha=1;}

canvas.width=COLS*CELL;canvas.height=ROWS*CELL;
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
  for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++){const q={x,y};if(!snake.some(seg=>same(seg,q))&&!bonus.some(seg=>same(seg,q))&&!bombs.some(seg=>same(seg,q))&&(!food||!same(food,q)))free.push(q);}
  return free.length?free[Math.floor(Math.random()*free.length)]:null;
}

function resetState() {
  const x=Math.floor(COLS/3),y=Math.floor(ROWS/2);
  snake=[{x,y},{x:x-1,y},{x:x-2,y}];
  direction = { x: 1, y: 0 };
  nextDirection = { x: 1, y: 0 };
  score = 0;
  tickRate = mode==='easy'?240:175; prevSnake=snake.slice();lastMove=performance.now();sparks=[];
  turnQueued=false; paused=false;
  bonus=[];bombs=[];food=null;lives=3;eaten=0;steps=0;invincible=0;
  spawnFood();spawnSpecial(bonus,"star",Math.ceil(12000/tickRate));updateHUD();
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
  timerId = setInterval(tick, tickRate);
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
  scoreEl.textContent=score;
  document.getElementById('lives').textContent='♥'.repeat(lives)+'♡'.repeat(3-lives);
  document.getElementById('level').textContent=1+Math.floor(eaten/5);
  saveHighScoreIfNeeded();
}
let toastTimer;
function notify(msg){const el=document.getElementById('toast');el.textContent=msg;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.textContent='',1200);}
function spawnSpecial(list,type,ttl){
  let cell=randomCell();
  if(!cell)return;
  if(type==='bomb'&&Math.abs(cell.x-snake[0].x)+Math.abs(cell.y-snake[0].y)<5)return;
  list.push(Object.assign(cell,{kind:type,expires:steps+ttl}));
}
function tick() {
  prevSnake=snake.slice();lastMove=performance.now();direction=nextDirection;turnQueued=false;steps++;if(invincible>0)invincible--;
  bonus=bonus.filter(o=>o.expires>steps);bombs=bombs.filter(o=>o.expires>steps);
  const head={x:snake[0].x+direction.x,y:snake[0].y+direction.y};
  if(mode==="easy"){head.x=(head.x+COLS)%COLS;head.y=(head.y+ROWS)%ROWS;}
  const eating=food&&same(head,food);
  const starIndex=bonus.findIndex(o=>same(o,head));
  const bombIndex=bombs.findIndex(o=>same(o,head));
  if(head.x<0||head.x>=COLS||head.y<0||head.y>=ROWS||
    (eating?snake:snake.slice(0,-1)).some(o=>same(o,head))){endGame();return;}
  snake.unshift(head);
  if(eating){
    effect(food.kind);burst(food,'fruit');score+=food.points;eaten++;notify('¡Ñam! +'+food.points);food=null;
    if(eaten%3===0&&bonus.length<1)spawnSpecial(bonus,'star',Math.ceil(9500/tickRate));
    if(eaten>=2&&bombs.length<Math.min(5,1+Math.floor(eaten/4)))spawnSpecial(bombs,'bomb',Math.ceil(18000/tickRate));
    spawnFood();updateHUD();
    if(!food){endGame();overOverlay.querySelector('.overlay-title').textContent='¡Tablero completado!';draw();return;}
    if(eaten%5===0&&tickRate>75){effect('level');notify('¡Nivel '+(1+Math.floor(eaten/5))+'!');tickRate=Math.max(mode==='easy'?125:78,tickRate-12);clearInterval(timerId);timerId=setInterval(tick,tickRate);}
  }else{
    snake.pop();
    if(starIndex>=0){burst(bonus[starIndex],'star');effect('star');bonus.splice(starIndex,1);score+=50;notify('¡Estrella! +50');updateHUD();}
    if(bombIndex>=0){burst(bombs[bombIndex],'bomb');effect('bomb');bombs.splice(bombIndex,1);const wrap=document.querySelector('.board-wrap');wrap.classList.remove('party-shake');void wrap.offsetWidth;wrap.classList.add('party-shake');if(!invincible){lives--;invincible=8;notify('¡BOOOM! −1 vida');updateHUD();if(!lives){endGame();draw();return;}}}
  }
  if(eaten>=2&&steps%35===0&&bombs.length<Math.min(5,1+Math.floor(eaten/4)))spawnSpecial(bombs,'bomb',Math.ceil(18000/tickRate));
  draw();
}
function drawGrid() {
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? skins[skin][4] : skins[skin][5];
      ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
    }
  }
}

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
function drawFood(){drawItem(food);bonus.forEach(drawItem);bombs.forEach(drawItem);}
function drawSnake(){
 const p=skins[skin],t=paused||!running||reduced?1:Math.min(1,(performance.now()-lastMove)/Math.max(1,tickRate)*1.5);
 for(let i=snake.length-1;i>=0;i--){const o=snake[i],prev=prevSnake[i]||o,wrap=Math.abs(prev.x-o.x)>1||Math.abs(prev.y-o.y)>1;const x=(wrap?o.x:prev.x+(o.x-prev.x)*t)*CELL+CELL/2,y=(wrap?o.y:prev.y+(o.y-prev.y)*t)*CELL+CELL/2;
  const color=skin===5&&i>0?['#ff9da7','#ffda7c','#93e680','#73dff1','#c4a0ff'][i%5]:p[1];
  circle(x,y+2,i?13:14,p[3]);circle(x,y,i?12.5:14,color);ellipse(x-3,y-5,6,3,p[2]);
  if(i===0){ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(direction.y,direction.x));ellipse(5,0,9,10,p[2]);ellipse(1,-6,5,6,'#fff');ellipse(1,6,5,6,'#fff');circle(3,-6,2.5,'#213248');circle(3,6,2.5,'#213248');circle(8,-8,2,'#ffb0ac');circle(8,8,2,'#ffb0ac');ctx.strokeStyle='#263a42';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(5,0,4,-.9,.9);ctx.stroke();if(skin===2){line(-7,-8,-12,-14,p[2],4);line(-7,8,-12,14,p[2],4);}if(skin===3){circle(-8,0,3,'#ffdf78');}ctx.restore();}
 }
}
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
  drawFood();
  drawSnake();paintSparks(performance.now());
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

function togglePause(){if(!running)return;paused=!paused;if(paused)stopMusic();else {audioReady();startMusic();lastMove=performance.now();}clearInterval(timerId);document.getElementById("pause-btn").textContent=paused?"▶":"Ⅱ";if(paused){draw();ctx.fillStyle="#0009";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle="#fff";ctx.font="bold 28px Arial";ctx.textAlign="center";ctx.fillText("PAUSA",canvas.width/2,canvas.height/2);ctx.textAlign="start";}else timerId=setInterval(tick,tickRate);}
const isTv=/[?&]platform=tv(?:&|$)/.test(location.search);
if(isTv)document.body.classList.add("snake-tv");
function exitSnake(){stopMusic();cancelAnimationFrame(animId);clearInterval(timerId);running=false;if(parent!==window)parent.postMessage({type:"riffan-racing-exit"},location.origin==="null"?"*":location.origin);else location.href="../../../";}
function menuFocus(){document.querySelectorAll('.remote-selected').forEach(el=>el.classList.remove('remote-selected'));const rows=[document.querySelector('[data-skin="'+skin+'"]'),document.querySelector('[data-mode="'+mode+'"]'),document.getElementById('sound-menu'),startBtn];rows[menuRow].classList.add('remote-selected');}
function returnMenu(){stopMusic();clearInterval(timerId);running=false;overOverlay.classList.remove('visible');startOverlay.classList.add('visible');menuRow=0;menuFocus();}
function remoteKey(key,down,repeat){
 if(down&&!repeat&&startOverlay.classList.contains('visible')&&key!=='Escape'){
  if(key==='ArrowLeft'||key==='ArrowRight'){if(menuRow===0)selectSkin(skin+(key==='ArrowRight'?1:-1));if(menuRow===1)selectMode(mode==='easy'?'normal':'easy');}
  else if(key==='ArrowDown'||key==='ArrowUp'){menuRow=(menuRow+(key==='ArrowDown'?1:3))%4;}
  else if(key==='Enter'){if(menuRow===2)toggleSound();else startGame();}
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
document.addEventListener("visibilitychange",function(){if(document.hidden&&running&&!paused)togglePause();});
document.body.dataset.gameReady="true";
if(parent!==window)parent.postMessage({type:"riffan-racing-ready"},location.origin==="null"?"*":location.origin);
document.querySelectorAll('[data-skin]').forEach((el,i)=>el.addEventListener('click',()=>{selectSkin(i);audioReady();effect('apple');menuRow=0;menuFocus();}));
document.querySelectorAll('[data-mode]').forEach(el=>el.addEventListener('click',()=>{selectMode(el.getAttribute('data-mode'));menuRow=1;menuFocus();}));
document.getElementById('sound-menu').addEventListener('click',toggleSound);
document.getElementById('sound-toggle').addEventListener('click',toggleSound);
document.getElementById('change-skin').addEventListener('click',returnMenu);
window.addEventListener('pagehide',()=>{stopMusic();cancelAnimationFrame(animId);clearInterval(timerId);if(audio)audio.close().catch(()=>{});});
startBtn.addEventListener("click", startGame);
restartBtn.addEventListener("click", startGame);

// initial paint before the first game starts
resetState();
running = false;
highScoreEl.textContent = loadHighScore();
selectSkin(skin);selectMode(mode);syncSound();menuFocus();draw();animId=requestAnimationFrame(animate);
