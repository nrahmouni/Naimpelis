var TV_GAME_ACTIVE = '';
var TV_GAME_RAF = null;
var TV_GAME_CTX_AUDIO = null;
var TV_PENALTY_BEST_KEY = 'naim_tv_penalty_best_v1';
var tvGameKeyHandler = null;
var tvGameKeyUpHandler = null;
var TV_GAME_LOADED_SCRIPTS = {};
var TV_GAME_LOADING_SCRIPTS = {};
var TV_GAME_OPEN_TOKEN = 0;
var TV_GAME_BACK_UNTIL = 0;
var TV_GAME_FOCUS_TIMER = null;
var TV_GAME_HISTORY_TOKEN = null;
var TV_GAME_HISTORY_CLOSING = false;
function tvGameFocusHost() {
  var scr=document.getElementById('tv-games-screen');
  if(!TV_GAME_ACTIVE||!scr||!document.getElementById('tv-riffan-racing-frame'))return;
  try { scr.focus({preventScroll:true}); } catch(e) { try{scr.focus();}catch(err){} }
}
function tvGamePushHistory() {
  try {
    if(TV_GAME_HISTORY_CLOSING)return;
    TV_GAME_HISTORY_TOKEN='riffan-game-'+TV_GAME_OPEN_TOKEN+'-'+Date.now();
    var state={};
    var prevState=history.state;
    if(prevState&&typeof prevState==='object'){
      for(var k in prevState){
        if(Object.prototype.hasOwnProperty.call(prevState,k))state[k]=prevState[k];
      }
    }
    state.riffanGameToken=TV_GAME_HISTORY_TOKEN;
    history.pushState(state,'',location.href);
  } catch(e) { TV_GAME_HISTORY_TOKEN=null; }
}
function tvGameReleaseHistory(fromPop) {
  var token=TV_GAME_HISTORY_TOKEN;TV_GAME_HISTORY_TOKEN=null;
  try { if(!fromPop&&token&&history.state&&history.state.riffanGameToken===token){TV_GAME_HISTORY_CLOSING=true;history.back();} }catch(e){TV_GAME_HISTORY_CLOSING=false;}
}
window.addEventListener('popstate',function(e){
  if(TV_GAME_HISTORY_CLOSING){TV_GAME_HISTORY_CLOSING=false;if(TV_GAME_ACTIVE&&!TV_GAME_HISTORY_TOKEN)tvGamePushHistory();return;}
  if(TV_GAME_ACTIVE&&TV_GAME_HISTORY_TOKEN&&(!e.state||e.state.riffanGameToken!==TV_GAME_HISTORY_TOKEN))closeTvGame(true);
});
var TV_GAME_SCRIPT_DEPS = {
velocityrush: ['/tv/riffan-originals.js'],
orbitdefender: ['/tv/riffan-originals.js'],
crystalheist: ['/tv/riffan-originals.js'],
precisiongolf: ['/tv/riffan-originals.js'],
neonrally: ['/tv/riffan-originals.js'],
motiontv: ['/tv/tv-game-sprites.js', '/tv/tv-games-motion.js'],
racing3d: ['/tv/tv-game-sprites.js', '/tv/tv-games-racing.js'],
forestdrive: ['/vendor/riffan-racing-3d.iife.js', '/tv/tv-games-forestdrive.js'],
pingpong: ['/tv/tv-game-sprites.js', '/tv/tv-games-pingpong.js'],
soccerpong: ['/tv/tv-game-sprites.js', '/tv/tv-games-soccerpong.js'],
gyrohockey: ['/tv/tv-game-sprites.js', '/tv/tv-games-gyro.js'],
gyrospace: ['/tv/tv-game-sprites.js', '/tv/tv-games-gyro.js'],
gyrobowling: ['/tv/tv-game-sprites.js', '/tv/tv-games-gyroplus.js'],
gyrotennis: ['/tv/tv-game-sprites.js', '/tv/tv-games-gyroplus.js'],
gyrolab: ['/tv/tv-game-sprites.js', '/tv/tv-games-gyroplus.js'],
penalty: ['/tv/tv-game-sprites.js', '/tv/tv-games-penalty.js'],
tetris: ['/tv/tv-game-sprites.js', '/tv/tv-games-puzzle.js'],
hextris: ['/tv/tv-game-sprites.js', '/tv/tv-games-puzzle.js'],
game2048: ['/tv/tv-game-sprites.js', '/tv/tv-games-puzzle.js'],
pacman: ['/tv/tv-game-sprites.js', '/tv/tv-games-action.js'],
bomberman: ['/tv/tv-game-sprites.js', '/tv/tv-games-action.js'],
flappy: ['/tv/tv-game-sprites.js', '/tv/tv-games-action.js'],
arkanoid: ['/tv/tv-game-sprites.js', '/tv/tv-games-retro.js'],
invaders: ['/tv/tv-game-sprites.js', '/tv/tv-games-retro.js'],
hexgl: ['/tv/tv-game-sprites.js', '/tv/tv-games-retro.js'],
tvtrivia: ['/tv/tv-game-sprites.js', '/tv/tv-games-quiz.js'],
headsoccer: ['/tv/tv-game-sprites.js', '/tv/tv-games-soccer.js']
};
function loadTvGameScriptOnce(src, done) {
if (TV_GAME_LOADED_SCRIPTS[src]) { done(null); return; }
if (TV_GAME_LOADING_SCRIPTS[src]) { TV_GAME_LOADING_SCRIPTS[src].push(done); return; }
TV_GAME_LOADING_SCRIPTS[src] = [done];
var ver = '?v=' + encodeURIComponent(String((typeof currentTvBuildSig === 'string' && currentTvBuildSig) ? currentTvBuildSig : (window.__RIFFAN_TV_BUILD__ || '20261217-tizen-fix5')));
var s = document.createElement('script');
s.async = true;
s.src = (window.location.protocol === 'file:' && src.charAt(0) === '/' ? '.' + src : src) + ver;
var finished = false;
var timeout = setTimeout(function () { finish(new Error('Timeout loading ' + src)); }, 15000);
function finish(err) {
if (finished) return;
finished = true;
clearTimeout(timeout);
if (err && s.parentNode) s.parentNode.removeChild(s);
var cbs = TV_GAME_LOADING_SCRIPTS[src] || [];
delete TV_GAME_LOADING_SCRIPTS[src];
if (!err) TV_GAME_LOADED_SCRIPTS[src] = true;
for (var i = 0; i < cbs.length; i++) {
try { cbs[i](err); } catch (e) {}
}
}
s.onload = function () { finish(null); };
s.onerror = function () { finish(new Error('Failed to load ' + src)); };
document.body.appendChild(s);
}
function loadTvGameScriptsSequential(list, cb) {
var idx = 0;
function step() {
if (idx >= list.length) { cb(null); return; }
var url = list[idx++];
loadTvGameScriptOnce(url, function (err) {
if (err) { cb(err); return; }
step();
});
}
step();
}
function playTvGameBeep(freq, durSec, typeName, gainVal) {
try {
var AC = window.AudioContext || window.webkitAudioContext;
if (!AC) return;
if (!TV_GAME_CTX_AUDIO) TV_GAME_CTX_AUDIO = new AC();
if (TV_GAME_CTX_AUDIO.state === 'suspended' && TV_GAME_CTX_AUDIO.resume) TV_GAME_CTX_AUDIO.resume();
var osc = TV_GAME_CTX_AUDIO.createOscillator();
var g = TV_GAME_CTX_AUDIO.createGain();
osc.type = typeName || 'sine';
osc.frequency.value = freq || 440;
g.gain.value = gainVal || 0.08;
osc.connect(g); g.connect(TV_GAME_CTX_AUDIO.destination);
osc.onended = function () {
try { osc.disconnect(); g.disconnect(); } catch (e) {}
};
var now = TV_GAME_CTX_AUDIO.currentTime;
osc.start(now);
g.gain.exponentialRampToValueAtTime(0.001, now + (durSec || 0.14));
osc.stop(now + (durSec || 0.14));
} catch (e) {}
}
function isTvGameActive() { return Boolean(TV_GAME_ACTIVE); }
window.isTvGameActive = isTvGameActive;
function getVisibleOverlayButtons(scr) {
if (!scr) return null;
var ovs = scr.querySelectorAll('.tv-game-load-error, .tv-dual-qr-overlay, .tv-game-finish-overlay');
for (var i = 0; i < ovs.length; i++) {
var ov = ovs[i];
if (ov.style.display !== 'none' && ov.offsetWidth > 0 && ov.offsetHeight > 0) {
var raw = ov.querySelectorAll('button');
var vis = [];
for (var j = 0; j < raw.length; j++) {
if (!raw[j].disabled && raw[j].offsetWidth > 0 && raw[j].offsetHeight > 0) vis.push(raw[j]);
}
if (vis.length) return vis;
}
}
return null;
}
function isPremiumGameBack(e) {
  var code=e.keyCode||e.which;
  return [4,8,27,158,166,461,10009,65307].indexOf(code)>=0 || /^(Escape|Esc|Backspace|Back|BrowserBack|GoBack|NavigateBack|Return|XF86Back|Exit)$/.test(e.key||'') || /^(Escape|Backspace|BrowserBack|GoBack|NavigateBack)$/.test(e.code||'');
}
function forwardRiffanRacingKey(e, down) {
  var frame = document.getElementById('tv-riffan-racing-frame');
  if (!frame || !frame.contentWindow) return false;
  if(isPremiumGameBack(e)){
    if(e.preventDefault)e.preventDefault();if(e.stopImmediatePropagation)e.stopImmediatePropagation();
    if(down&&!e.repeat)closeTvGame();return true;
  }
  var codes = {4:'Escape',8:'Escape',27:'Escape',10009:'Escape',461:'Escape',13:'Enter',23:'Enter',66:'Enter',32:'Enter',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown',19:'ArrowUp',20:'ArrowDown',21:'ArrowLeft',22:'ArrowRight'};
  var names = {Back:'Escape',BrowserBack:'Escape',GoBack:'Escape',Accept:'Enter',Select:'Enter',OK:'Enter',Left:'ArrowLeft',Right:'ArrowRight',Up:'ArrowUp',Down:'ArrowDown',' ':'Enter',Space:'Enter'};
  var key = codes[e.keyCode || e.which] || names[e.key] || e.key || e.code;
  // Some devices report standard arrow names alongside Android-style numeric codes.
  if(TV_GAME_ACTIVE==='arcade-microRacer'&&/^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Enter)$/.test(e.key||''))key=e.key;
  if (!/^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Enter|Escape)$/.test(key || '')) return true;
  if (e.preventDefault) e.preventDefault();
  if (e.stopPropagation) e.stopPropagation();
  var data = {type:'riffan-racing-remote',key:key,down:down,repeat:!!e.repeat};
  // Never synchronously enter a potentially busy game engine from the receiver.
  try { frame.contentWindow.postMessage(data, location.origin === 'null' ? '*' : location.origin); } catch(err) {}
  return true;
}
function handleTvGameKeyDown(e) {
if (!TV_GAME_ACTIVE) return false;
if (TV_GAME_ACTIVE && document.getElementById('tv-riffan-racing-frame') && forwardRiffanRacingKey(e,true)) return true;
var code = e.keyCode || e.which;
if (code === 27 || code === 8 || code === 4 || code === 10009 || code === 461) {
if (e.preventDefault) e.preventDefault();
closeTvGame();
return true;
}
var scr = document.getElementById('tv-games-screen');
var ovBtns = getVisibleOverlayButtons(scr);
var activeEl = document.activeElement;
if (ovBtns) {
var idx = -1;
for (var k = 0; k < ovBtns.length; k++) {
if (ovBtns[k] === activeEl) { idx = k; break; }
}
if (code === 37 || code === 21 || code === 38 || code === 19) {
if (e.preventDefault) e.preventDefault();
var prevBtn = idx > 0 ? ovBtns[idx - 1] : ovBtns[ovBtns.length - 1];
if (prevBtn && prevBtn.focus) prevBtn.focus();
return true;
}
if (code === 39 || code === 22 || code === 40 || code === 20) {
if (e.preventDefault) e.preventDefault();
var nextBtn = (idx >= 0 && idx + 1 < ovBtns.length) ? ovBtns[idx + 1] : ovBtns[0];
if (nextBtn && nextBtn.focus) nextBtn.focus();
return true;
}
if (code === 13 || code === 23 || code === 66 || code === 32) {
if (e.preventDefault) e.preventDefault();
var targetBtn = idx >= 0 ? ovBtns[idx] : (scr.querySelector('#tv-dqr-solo') || ovBtns[0]);
if (targetBtn && targetBtn.click) targetBtn.click();
return true;
}
return true;
}
var topbar = scr ? scr.querySelector('.tv-game-topbar') : null;
if (topbar && activeEl && topbar.contains(activeEl)) {
if (code === 37 || code === 21 || code === 39 || code === 22) {
var tools = Array.prototype.filter.call(topbar.querySelectorAll('button'), function(b){return !b.disabled && b.offsetWidth > 0 && b.offsetHeight > 0;});
for (var ti = 0; ti < tools.length; ti++) {
if (tools[ti] === activeEl) { var next = tools[(ti + (code === 37 || code === 21 ? -1 : 1) + tools.length) % tools.length]; if (next && next.focus) next.focus(); break; }
}
if (e.preventDefault) e.preventDefault(); return true;
}
if (code === 13 || code === 23 || code === 66) {
if (e.preventDefault) e.preventDefault();
if (activeEl.click) activeEl.click();
return true;
}
if (code === 40 || code === 20) {
if (e.preventDefault) e.preventDefault();
if (activeEl.blur) activeEl.blur();
var arena = scr.querySelector('.tv-game-arena');
if (arena) { arena.tabIndex = -1; if (arena.focus) arena.focus(); }
return true;
}
}
if (tvGameKeyHandler) return tvGameKeyHandler(e, code);
return false;
}
window.handleTvGameKeyDown = handleTvGameKeyDown;
function handleTvGameKeyUp(e) {
if (!TV_GAME_ACTIVE) return false;
if (TV_GAME_ACTIVE && document.getElementById('tv-riffan-racing-frame') && forwardRiffanRacingKey(e,false)) return true;
var code = e.keyCode || e.which;
if (tvGameKeyUpHandler) return tvGameKeyUpHandler(e, code);
return false;
}
window.handleTvGameKeyUp = handleTvGameKeyUp;
function closeTvGame(fromPop) {
var embeddedFrame=document.getElementById('tv-riffan-racing-frame');
if(embeddedFrame){
  // Remove the game first. Legacy cleanup or its WebGL renderer must never block exit.
  var oldScreen=document.getElementById('tv-games-screen');
  TV_GAME_ACTIVE='';TV_GAME_OPEN_TOKEN+=1;
  clearInterval(TV_GAME_FOCUS_TIMER);TV_GAME_FOCUS_TIMER=null;
  tvGameKeyHandler=null;tvGameKeyUpHandler=null;
  if(oldScreen){oldScreen.style.display='none';oldScreen.innerHTML='';oldScreen.removeAttribute('data-game');}
  tvGameReleaseHistory(fromPop===true);
  if (typeof pendingTvAutoUpdateBuild !== 'undefined' && pendingTvAutoUpdateBuild && typeof applyPendingTvAutoUpdate === 'function') {
    if (applyPendingTvAutoUpdate()) return;
  }
  setTimeout(function(){if(!TV_GAME_ACTIVE){var card=(typeof lastHubFocusedEl!=='undefined'&&lastHubFocusedEl&&document.documentElement.contains(lastHubFocusedEl))?lastHubFocusedEl:document.querySelector('#hub-dynamic-content .tv-premium-game,#catalog .tv-premium-game');if(card&&card.focus)card.focus();}},40);
  return;
}
if (window.forestDriveHandle) { window.forestDriveHandle.destroy(); window.forestDriveHandle = null; }
if (window.riffanOriginalHandle) { window.riffanOriginalHandle.destroy(); window.riffanOriginalHandle = null; }
if (TV_GAME_RAF) {
cancelAnimationFrame(TV_GAME_RAF);
TV_GAME_RAF = null;
}
tvGameKeyHandler = null;
tvGameKeyUpHandler = null;
if (TV_GAME_ACTIVE === 'racing3d' && typeof window.closeTvRacingGame === 'function') {
window.closeTvRacingGame();
}
if (TV_GAME_ACTIVE === 'headsoccer' && typeof window.closeTvSoccerGame === 'function') {
window.closeTvSoccerGame();
}
if ((TV_GAME_ACTIVE === 'gyrohockey' || TV_GAME_ACTIVE === 'gyrospace') && typeof window.closeTvGyroArcadeGame === 'function') {
window.closeTvGyroArcadeGame();
}
if ((TV_GAME_ACTIVE === 'gyrobowling' || TV_GAME_ACTIVE === 'gyrotennis' || TV_GAME_ACTIVE === 'gyrolab') && typeof window.closeTvGyroPlusGame === 'function') {
window.closeTvGyroPlusGame();
}
if (TV_GAME_ACTIVE === 'pingpong' && typeof window.closeTvPingPongGame === 'function') {
window.closeTvPingPongGame();
}
if (TV_GAME_ACTIVE === 'soccerpong' && typeof window.closeTvSoccerPongGame === 'function') {
window.closeTvSoccerPongGame();
}
if (TV_GAME_ACTIVE === 'penalty' && typeof window.closeTvPenaltyGame === 'function') {
window.closeTvPenaltyGame();
}
if (TV_GAME_ACTIVE === 'tvtrivia' && typeof window.closeTvTriviaGame === 'function') {
window.closeTvTriviaGame();
}
if (TV_GAME_ACTIVE === 'motiontv' && typeof window.closeTvMotionArenaGame === 'function') {
window.closeTvMotionArenaGame();
}
if (typeof window.closeTvRetroGame === 'function') {
window.closeTvRetroGame();
}
if (typeof window.closeTvGyroBridge === 'function') {
window.closeTvGyroBridge();
}
TV_GAME_OPEN_TOKEN += 1;
if (TV_GAME_CTX_AUDIO && TV_GAME_CTX_AUDIO.state === 'running' && TV_GAME_CTX_AUDIO.suspend) {
try { TV_GAME_CTX_AUDIO.suspend(); } catch (e) {}
}
TV_GAME_ACTIVE = '';
var scr = document.getElementById('tv-games-screen');
if (scr) { scr.style.display = 'none'; scr.innerHTML = ''; }
if (typeof pendingTvAutoUpdateBuild !== 'undefined' && pendingTvAutoUpdateBuild && typeof applyPendingTvAutoUpdate === 'function') {
  if (applyPendingTvAutoUpdate()) return;
}
setTimeout(function () {
if (!TV_GAME_ACTIVE && lastHubFocusedEl && lastHubFocusedEl.focus && document.documentElement.contains(lastHubFocusedEl)) {
lastHubFocusedEl.focus();
} else if (!TV_GAME_ACTIVE) {
var firstCard = document.querySelector('#hub-dynamic-content .tv-premium-game, #hub-dynamic-content .tv-game-card, #hub-nav-tabs .hub-tab-btn.active');
if (firstCard && firstCard.focus) firstCard.focus();
}
}, 40);
}
window.closeTvGame = closeTvGame;
// The Google TV APK's Activity.onBackPressed calls this exact JS function.
// Native Back is not a DOM keyboard event and must bypass iframe focus entirely.
window.__riffanAndroidBackPress = function(){
  if(TV_GAME_ACTIVE || document.getElementById('tv-riffan-racing-frame')){
    TV_GAME_BACK_UNTIL=Date.now()+700;closeTvGame();return true;
  }
  if(Date.now()<TV_GAME_BACK_UNTIL)return true;
  var e=document.createEvent('Event');e.initEvent('keydown',true,true);
  try{Object.defineProperty(e,'keyCode',{value:4});Object.defineProperty(e,'which',{value:4});Object.defineProperty(e,'key',{value:'BrowserBack'});}catch(err){}
  document.dispatchEvent(e);return true;
};
function getTvCardSvg(gameId) {
var originalArt = {"velocityrush":"<svg viewBox=\"0 0 160 60\" aria-hidden=\"true\"><rect width=\"160\" height=\"60\" rx=\"8\" fill=\"#080b12\"/><path d=\"M60 10h40l15 42H45z M80 10v42\" stroke=\"#38bdf8\" stroke-width=\"3\" fill=\"none\"/></svg>","orbitdefender":"<svg viewBox=\"0 0 160 60\" aria-hidden=\"true\"><rect width=\"160\" height=\"60\" rx=\"8\" fill=\"#080b12\"/><path d=\"M80 5l30 45-30-10-30 10z\" stroke=\"#c084fc\" stroke-width=\"3\" fill=\"none\"/></svg>","crystalheist":"<svg viewBox=\"0 0 160 60\" aria-hidden=\"true\"><rect width=\"160\" height=\"60\" rx=\"8\" fill=\"#080b12\"/><path d=\"M80 5l25 25-25 25-25-25z\" stroke=\"#2dd4bf\" stroke-width=\"3\" fill=\"none\"/></svg>","precisiongolf":"<svg viewBox=\"0 0 160 60\" aria-hidden=\"true\"><rect width=\"160\" height=\"60\" rx=\"8\" fill=\"#080b12\"/><path d=\"M110 8v44M110 8h30v15h-30M35 44h40\" stroke=\"#a3e635\" stroke-width=\"3\" fill=\"none\"/></svg>","neonrally":"<svg viewBox=\"0 0 160 60\" aria-hidden=\"true\"><rect width=\"160\" height=\"60\" rx=\"8\" fill=\"#080b12\"/><path d=\"M20 12v36M140 12v36M80 0v60\" stroke=\"#fb7185\" stroke-width=\"3\" fill=\"none\"/></svg>"};
if (originalArt[gameId]) return originalArt[gameId];
if (gameId === 'motiontv') {
return '<svg viewBox="0 0 240 92" aria-hidden="true"><defs><linearGradient id="tvMaBg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#041526"/><stop offset="100%" stop-color="#1E0B2B"/></linearGradient><linearGradient id="tvMaArc" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="#22D3EE"/><stop offset="50%" stop-color="#EC4899"/><stop offset="100%" stop-color="#FACC15"/></linearGradient></defs>' +
'<rect x="10" y="6" width="220" height="80" rx="14" fill="url(#tvMaBg)" stroke="rgba(34,211,238,0.45)" stroke-width="1.5"/><path d="M24,22 L24,14 L34,14 M216,22 L216,14 L206,14 M24,70 L24,78 L34,78 M216,70 L216,78 L206,78" fill="none" stroke="#22D3EE" stroke-width="2" stroke-linecap="round"/>' +
'<circle cx="74" cy="46" r="24" fill="#082F49" stroke="#38BDF8" stroke-width="2"/><circle cx="74" cy="46" r="15" fill="#0E7490" stroke="#A5F3FC" stroke-width="1.5"/><circle cx="74" cy="46" r="7" fill="#E0F2FE"/><circle cx="68" cy="40" r="2.5" fill="#FFFFFF" opacity="0.8"/>' +
'<path d="M108,68 Q144,18 202,28" fill="none" stroke="url(#tvMaArc)" stroke-width="5" stroke-linecap="round"/><path d="M114,68 Q148,26 200,34" fill="none" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="round" opacity="0.7"/><circle cx="156" cy="36" r="11" fill="#F43F5E" stroke="#FDE047" stroke-width="2"/><circle cx="192" cy="56" r="8" fill="#FACC15" stroke="#FFFBEB" stroke-width="1.5"/></svg>';
}
if (gameId === 'racing3d' || gameId === 'forestdrive') {
return '<svg viewBox="0 0 240 92" aria-hidden="true"><defs><linearGradient id="tvRgSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#09071A"/><stop offset="100%" stop-color="#1E103C"/></linearGradient><linearGradient id="tvRgBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38BDF8"/><stop offset="55%" stop-color="#7C3AED"/><stop offset="100%" stop-color="#EC4899"/></linearGradient><linearGradient id="tvRgRoad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0F172A"/><stop offset="100%" stop-color="#020617"/></linearGradient></defs>' +
'<rect x="6" y="4" width="228" height="84" rx="14" fill="url(#tvRgSky)"/><rect x="20" y="16" width="12" height="22" fill="#1E1B4B"/><rect x="36" y="12" width="14" height="26" fill="#312E81"/><rect x="188" y="14" width="14" height="24" fill="#312E81"/><rect x="206" y="20" width="12" height="18" fill="#1E1B4B"/><line x1="6" y1="36" x2="234" y2="36" stroke="#EC4899" stroke-width="1.2" opacity="0.6"/>' +
'<polygon points="16,88 88,36 152,36 224,88" fill="url(#tvRgRoad)"/><line x1="88" y1="36" x2="16" y2="88" stroke="#F43F5E" stroke-width="2.5" stroke-dasharray="8 6"/><line x1="152" y1="36" x2="224" y2="88" stroke="#22D3EE" stroke-width="2.5" stroke-dasharray="8 6"/><line x1="120" y1="38" x2="120" y2="88" stroke="#E2E8F0" stroke-width="2" stroke-dasharray="6 7" opacity="0.7"/>' +
'<ellipse cx="120" cy="79" rx="52" ry="6" fill="#000000" opacity="0.65"/><rect x="78" y="46" width="84" height="5" rx="2.5" fill="#0F172A" stroke="#38BDF8" stroke-width="1"/><path d="M68,66 L84,48 L156,48 L172,66 L168,76 L72,76 Z" fill="url(#tvRgBody)" stroke="#E0F2FE" stroke-width="1.3"/><path d="M92,50 L148,50 L141,60 L99,60 Z" fill="#0B1120" stroke="#7DD3FC" stroke-width="1"/>' +
'<rect x="78" y="64" width="84" height="4" rx="2" fill="#FF1E56"/><rect x="86" y="65" width="68" height="2" rx="1" fill="#FFE4E6"/><ellipse cx="94" cy="75" rx="8" ry="3.5" fill="#22D3EE"/><ellipse cx="146" cy="75" rx="8" ry="3.5" fill="#22D3EE"/><circle cx="94" cy="75" r="2.2" fill="#FFFFFF"/><circle cx="146" cy="75" r="2.2" fill="#FFFFFF"/></svg>';
}
if (gameId === 'pingpong') {
return '<svg viewBox="0 0 240 92" aria-hidden="true"><defs><linearGradient id="tvPpTable" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#065F46"/><stop offset="100%" stop-color="#022C22"/></linearGradient></defs>' +
'<polygon points="36,16 204,16 226,84 14,84" fill="url(#tvPpTable)" stroke="#F8FAFC" stroke-width="2.5"/><line x1="120" y1="16" x2="120" y2="84" stroke="rgba(255,255,255,0.45)" stroke-width="1.5"/><rect x="22" y="44" width="196" height="5" rx="1" fill="#F8FAFC" opacity="0.9"/><path d="M74,64 Q120,26 168,32" fill="none" stroke="#FDE047" stroke-width="2" stroke-dasharray="4 4" opacity="0.75"/>' +
'<rect x="52" y="68" width="9" height="16" rx="3" fill="#D97706" transform="rotate(-24 56 76)"/><ellipse cx="70" cy="62" rx="19" ry="15" fill="#0284C7" stroke="#BAE6FD" stroke-width="2"/><rect x="176" y="18" width="8" height="14" rx="3" fill="#B45309" transform="rotate(24 180 25)"/><ellipse cx="170" cy="30" rx="15" ry="11" fill="#E11D48" stroke="#FECDD3" stroke-width="2"/><circle cx="122" cy="36" r="7" fill="#FACC15" stroke="#FFFFFF" stroke-width="1.5"/></svg>';
}
if (gameId === 'soccerpong') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<rect width="240" height="92" fill="#DDD2AF"/>' +
'<rect x="22" y="14" width="196" height="64" fill="#63B836"/>' +
'<rect x="22" y="27" width="196" height="12" fill="#529E2A"/><rect x="22" y="52" width="196" height="12" fill="#529E2A"/>' +
'<rect x="26" y="18" width="188" height="56" fill="none" stroke="rgba(255,255,255,0.7)" stroke-width="1.5"/>' +
'<line x1="120" y1="18" x2="120" y2="74" stroke="rgba(255,255,255,0.7)" stroke-width="1.5"/>' +
'<circle cx="120" cy="46" r="13" fill="none" stroke="rgba(255,255,255,0.7)" stroke-width="1.5"/>' +
'<rect x="26" y="7" width="44" height="9" rx="2" fill="#CBD5E1" stroke="#94A3B8" stroke-width="1"/>' +
'<rect x="74" y="7" width="44" height="9" rx="2" fill="#E2E8F0" stroke="#94A3B8" stroke-width="1"/>' +
'<rect x="122" y="7" width="44" height="9" rx="2" fill="#CBD5E1" stroke="#94A3B8" stroke-width="1"/>' +
'<rect x="170" y="7" width="44" height="9" rx="2" fill="#E2E8F0" stroke="#94A3B8" stroke-width="1"/>' +
'<rect x="26" y="76" width="44" height="9" rx="2" fill="#CBD5E1" stroke="#94A3B8" stroke-width="1"/>' +
'<rect x="74" y="76" width="44" height="9" rx="2" fill="#E2E8F0" stroke="#94A3B8" stroke-width="1"/>' +
'<rect x="122" y="76" width="44" height="9" rx="2" fill="#CBD5E1" stroke="#94A3B8" stroke-width="1"/>' +
'<rect x="170" y="76" width="44" height="9" rx="2" fill="#E2E8F0" stroke="#94A3B8" stroke-width="1"/>' +
'<rect x="16" y="12" width="7" height="68" rx="2" fill="#78350F"/><rect x="217" y="12" width="7" height="68" rx="2" fill="#78350F"/>' +
'<rect x="7" y="37" width="16" height="18" rx="2" fill="#F8FAFC" stroke="#78350F" stroke-width="1.5"/><text x="15" y="50" text-anchor="middle" font-size="11" font-weight="900" fill="#1E293B">6</text>' +
'<rect x="217" y="37" width="16" height="18" rx="2" fill="#F8FAFC" stroke="#78350F" stroke-width="1.5"/><text x="225" y="50" text-anchor="middle" font-size="11" font-weight="900" fill="#1E293B">4</text>' +
'<rect x="38" y="32" width="12" height="28" rx="3" fill="#2563EB"/><rect x="190" y="35" width="12" height="28" rx="3" fill="#EF4444"/>' +
'<circle cx="136" cy="46" r="7.5" fill="#F8FAFC" stroke="#0F172A" stroke-width="1.5"/></svg>';
}
if (gameId === 'gyrohockey') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<rect x="18" y="8" width="204" height="76" rx="12" fill="#071226" stroke="#22D3EE" stroke-width="2.5"/>' +
'<line x1="120" y1="8" x2="120" y2="84" stroke="#7C3AED" stroke-width="2" stroke-dasharray="4 4"/>' +
'<circle cx="120" cy="46" r="18" fill="none" stroke="rgba(56,189,248,0.45)" stroke-width="2"/>' +
'<circle cx="64" cy="46" r="16" fill="#0284C7" stroke="#22D3EE" stroke-width="3"/>' +
'<circle cx="176" cy="46" r="16" fill="#E11D48" stroke="#FDA4AF" stroke-width="3"/>' +
'<circle cx="120" cy="46" r="8" fill="#FDE047" stroke="#FFF" stroke-width="1.5"/></svg>';
}
if (gameId === 'gyrospace') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<circle cx="34" cy="22" r="2" fill="#BAE6FD"/><circle cx="195" cy="18" r="2.5" fill="#FDE047"/><circle cx="212" cy="70" r="2" fill="#E9D5FF"/>' +
'<polygon points="94,14 128,74 106,64 94,76 82,64 60,74" fill="#2563EB" stroke="#22D3EE" stroke-width="2.5"/>' +
'<polygon points="158,20 186,74 166,65 158,76 150,65 130,74" fill="#EA580C" stroke="#FDBA74" stroke-width="2"/>' +
'<rect x="92" y="4" width="4" height="16" rx="2" fill="#38BDF8"/><rect x="156" y="8" width="4" height="16" rx="2" fill="#FB7185"/></svg>';
}
if (gameId === 'gyrobowling' || gameId === 'gyrotennis' || gameId === 'gyrolab' || gameId === 'headsoccer' || gameId === 'penalty') {
var imgName = gameId === 'gyrobowling'
? 'assets/games/arenas/bowling_alley.jpg'
: gameId === 'gyrotennis'
? 'assets/games/arenas/tennis_court.jpg'
: gameId === 'gyrolab'
? 'assets/games/arenas/labyrinth_board.jpg'
: gameId === 'penalty'
? 'assets/games/penalty/stadium_backdrop.jpg'
: 'assets/games/arenas/soccer_stadium.jpg';
var resolvedSrc = typeof window.resolveTvGameAssetUrl === 'function'
? window.resolveTvGameAssetUrl(imgName)
: ('/' + imgName);
return '<img src="' + resolvedSrc + '" alt="" loading="lazy" decoding="async" crossorigin="anonymous" />';
}
if (gameId === 'tetris') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<rect x="70" y="14" width="22" height="22" rx="3" fill="#22D3EE"/><rect x="94" y="14" width="22" height="22" rx="3" fill="#22D3EE"/>' +
'<rect x="118" y="14" width="22" height="22" rx="3" fill="#22D3EE"/><rect x="142" y="14" width="22" height="22" rx="3" fill="#22D3EE"/>' +
'<rect x="82" y="42" width="22" height="22" rx="3" fill="#A855F7"/><rect x="58" y="64" width="22" height="22" rx="3" fill="#A855F7"/>' +
'<rect x="82" y="64" width="22" height="22" rx="3" fill="#A855F7"/><rect x="106" y="64" width="22" height="22" rx="3" fill="#A855F7"/>' +
'<rect x="148" y="42" width="22" height="22" rx="3" fill="#FACC15"/><rect x="172" y="42" width="22" height="22" rx="3" fill="#FACC15"/>' +
'<rect x="148" y="64" width="22" height="22" rx="3" fill="#FACC15"/><rect x="172" y="64" width="22" height="22" rx="3" fill="#FACC15"/></svg>';
}
if (gameId === 'hextris') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<polygon points="120,10 156,28 156,64 120,82 84,64 84,28" fill="#1E293B" stroke="#38BDF8" stroke-width="3.5"/>' +
'<polygon points="120,24 140,35 140,57 120,68 100,57 100,35" fill="#7C3AED" stroke="#F43F5E" stroke-width="2.5"/>' +
'<rect x="44" y="38" width="24" height="14" rx="3" fill="#22C55E"/><rect x="172" y="38" width="24" height="14" rx="3" fill="#FACC15"/></svg>';
}
if (gameId === 'game2048') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<rect x="52" y="10" width="42" height="32" rx="6" fill="#EEE4DA"/><text x="73" y="32" text-anchor="middle" font-size="14" font-weight="900" fill="#1E293B">2</text>' +
'<rect x="100" y="10" width="42" height="32" rx="6" fill="#F2B179"/><text x="121" y="32" text-anchor="middle" font-size="14" font-weight="900" fill="#FFF">8</text>' +
'<rect x="148" y="10" width="42" height="32" rx="6" fill="#F65E3B"/><text x="169" y="32" text-anchor="middle" font-size="14" font-weight="900" fill="#FFF">64</text>' +
'<rect x="52" y="48" width="42" height="32" rx="6" fill="#EDCF72"/><text x="73" y="70" text-anchor="middle" font-size="13" font-weight="900" fill="#FFF">512</text>' +
'<rect x="100" y="48" width="90" height="32" rx="6" fill="#22C55E"/><text x="145" y="70" text-anchor="middle" font-size="16" font-weight="900" fill="#FFF">2048</text></svg>';
}
if (gameId === 'pacman') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<rect x="18" y="10" width="204" height="72" rx="10" fill="#060D24" stroke="#2563EB" stroke-width="3"/>' +
'<path d="M72,46 L94,30 A24,24 0 1,0 94,62 Z" fill="#FACC15"/>' +
'<circle cx="118" cy="46" r="4" fill="#FDE68A"/><circle cx="140" cy="46" r="4" fill="#FDE68A"/>' +
'<path d="M164,46 A16,16 0 0,1 196,46 V64 H164 Z" fill="#F43F5E"/>' +
'<circle cx="174" cy="43" r="3.5" fill="#FFF"/><circle cx="186" cy="43" r="3.5" fill="#FFF"/></svg>';
}
if (gameId === 'bomberman') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<rect x="34" y="14" width="38" height="38" rx="6" fill="#B45309" stroke="#78350F" stroke-width="2"/>' +
'<rect x="168" y="40" width="38" height="38" rx="6" fill="#B45309" stroke="#78350F" stroke-width="2"/>' +
'<circle cx="120" cy="52" r="22" fill="#0F172A" stroke="#38BDF8" stroke-width="2.5"/>' +
'<path d="M126,31 Q136,18 148,22" fill="none" stroke="#FACC15" stroke-width="3"/>' +
'<circle cx="152" cy="22" r="7" fill="#F97316"/><circle cx="152" cy="22" r="3.5" fill="#FEF08A"/></svg>';
}
if (gameId === 'flappy') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<rect x="162" y="0" width="28" height="30" fill="#22C55E" stroke="#14532D" stroke-width="2"/>' +
'<rect x="162" y="64" width="28" height="28" fill="#22C55E" stroke="#14532D" stroke-width="2"/>' +
'<ellipse cx="96" cy="46" rx="19" ry="15" fill="#FACC15" stroke="#0F172A" stroke-width="2.5"/>' +
'<circle cx="104" cy="41" r="5" fill="#FFF"/><circle cx="106" cy="41" r="2" fill="#000"/>' +
'<polygon points="113,44 126,48 113,52" fill="#F97316"/></svg>';
}
if (gameId === 'arkanoid') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<rect x="32" y="12" width="40" height="12" rx="2" fill="#F43F5E"/><rect x="78" y="12" width="40" height="12" rx="2" fill="#F97316"/>' +
'<rect x="124" y="12" width="40" height="12" rx="2" fill="#22C55E"/><rect x="170" y="12" width="40" height="12" rx="2" fill="#38BDF8"/>' +
'<circle cx="128" cy="48" r="7" fill="#FDE047"/>' +
'<rect x="76" y="72" width="88" height="11" rx="5" fill="#7C3AED" stroke="#38BDF8" stroke-width="2"/></svg>';
}
if (gameId === 'invaders') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<rect x="54" y="16" width="24" height="16" rx="2" fill="#F43F5E"/><rect x="108" y="16" width="24" height="16" rx="2" fill="#A855F7"/>' +
'<rect x="162" y="16" width="24" height="16" rx="2" fill="#F43F5E"/><rect x="80" y="40" width="24" height="16" rx="2" fill="#22D3EE"/>' +
'<rect x="136" y="40" width="24" height="16" rx="2" fill="#22D3EE"/>' +
'<rect x="104" y="72" width="32" height="11" fill="#38BDF8"/><rect x="117" y="64" width="6" height="9" fill="#FACC15"/></svg>';
}
if (gameId === 'hexgl') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<polygon points="36,92 104,22 136,22 204,92" fill="#131632" stroke="#7C3AED" stroke-width="2.5"/>' +
'<polygon points="120,38 156,74 120,66 84,74" fill="#22D3EE" stroke="#FFF" stroke-width="2"/>' +
'<polygon points="120,44 134,68 120,63 106,68" fill="#7C3AED"/></svg>';
}
if (gameId === 'tvtrivia') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<rect x="28" y="12" width="184" height="28" rx="8" fill="#312E81" stroke="#A78BFA" stroke-width="2"/>' +
'<text x="120" y="31" text-anchor="middle" font-size="14" font-weight="900" fill="#FFF">QUIZ TV</text>' +
'<rect x="28" y="48" width="88" height="16" rx="5" fill="#151D36" stroke="#38BDF8" stroke-width="1.5"/>' +
'<rect x="124" y="48" width="88" height="16" rx="5" fill="#065F46" stroke="#34D399" stroke-width="1.5"/>' +
'<rect x="28" y="69" width="88" height="16" rx="5" fill="#151D36" stroke="#38BDF8" stroke-width="1.5"/>' +
'<rect x="124" y="69" width="88" height="16" rx="5" fill="#151D36" stroke="#38BDF8" stroke-width="1.5"/></svg>';
}
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<rect x="0" y="62" width="240" height="30" fill="#15803D"/>' +
'<circle cx="42" cy="14" r="7" fill="rgba(254,240,138,0.4)"/><circle cx="198" cy="14" r="7" fill="rgba(254,240,138,0.4)"/>' +
'<path d="M50,66 V14 H190 V66" fill="rgba(255,255,255,0.08)" stroke="#FFFFFF" stroke-width="4" stroke-linejoin="round"/>' +
'<circle cx="164" cy="30" r="11" fill="none" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="4 3"/>' +
'<path d="M88,82 Q132,34 164,30" fill="none" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="5 4"/>' +
'<rect x="108" y="40" width="24" height="22" rx="5" fill="#DC2626"/>' +
'<circle cx="120" cy="31" r="8" fill="#FDBA74"/>' +
'<circle cx="88" cy="80" r="9" fill="#FFFFFF" stroke="#0F172A" stroke-width="2"/></svg>';
}
function tvGameHistory() {
try { var list = JSON.parse(localStorage.getItem('riffan_tv_recent_games_v1') || '[]'); return Array.isArray(list) ? list.filter(function (id) { return typeof id === 'string' && Object.prototype.hasOwnProperty.call(TV_GAME_SCRIPT_DEPS, id); }).slice(0, 8) : []; } catch (e) { return []; }
}
function rememberTvGame(id) {
var list = tvGameHistory().filter(function (entry) { return entry !== id; });
list.unshift(id);
try { localStorage.setItem('riffan_tv_recent_games_v1', JSON.stringify(list.slice(0, 8))); } catch (e) {}
}
function tvGameCategory(id) {
if (id === 'racing3d' || id === 'hexgl' || id === 'forestdrive') return 'racing';
if (['pingpong','soccerpong','penalty','gyrohockey','gyrobowling','gyrotennis','headsoccer'].indexOf(id) !== -1) return 'sports';
if (['motiontv','gyrospace','gyrolab'].indexOf(id) !== -1) return 'motion';
if (['tetris','hextris','game2048','tvtrivia'].indexOf(id) !== -1) return 'puzzle';
return 'arcade';
}
var RIFFAN_PREMIUM_GAMES = [
  {id:'snakeclassic',name:'Snake Party',genre:'ARCADE CLÁSICO 2D',description:'Países · Selfie QR · Fútbol turbo',art:'snakeclassic'},
  {id:'soccerfive',name:'Soccer 5-a-side',genre:'FÚTBOL 5 CONTRA 5',description:'Partidos rápidos · Torneos · Entrenamiento',art:'soccerfive'},
  {id:'padishooter',name:'PaDi Shooter 89',genre:'PENALTIS RETRO 2D',description:'5 lanzamientos · Portero · 1 o 2 jugadores',art:'padishooter'},
  {id:'pitchduel',name:'Pitch Duel',genre:'FÚTBOL ARCADE 2D',description:'Duelos 1 contra 1 · Superpoderes · Penaltis',art:'pitchduel'},
  {id:'starfall',name:'Starfall Squadron',genre:'ACCIÓN ESPACIAL 2D',description:'8 sectores · Jefes · Escudos y disparos',art:'starfall'},
  {id:'prismbreak',name:'Prism Break',genre:'ARCADE 2D',description:'12 fases · Bloques resistentes · Combos',art:'prismbreak'},
  {id:'moonrunner',name:'Moon Runner',genre:'PLATAFORMAS 2D',description:'10 etapas · Saltos · Cristales y enemigos',art:'moonrunner'},
  {id:'vaultshift',name:'Vault Shift',genre:'PUZLES 2D',description:'15 cámaras · Empuja cajas · Deshacer',art:'vaultshift'},
  {id:'iceclash',name:'Ice Clash',genre:'DEPORTE 2D',description:'3 dificultades progresivas · Hockey contra IA',art:'iceclash'},
  {id:'riffan-racing',name:'Velocity Rush',genre:'CARRERAS 3D',description:'9 circuitos · 20 coches · Garaje y rivales IA',art:'racing'},
  {id:'orbit',name:'ORBIT',genre:'AVENTURA · PUZLES 3D',description:'24 niveles · 4 mundos · Gravedad y exploración',art:'orbit'},
  {id:'orbit2',name:'ORBIT 2',genre:'AVENTURA · PUZLES 3D',description:'40 niveles · 4 mundos · Física Easy y Extreme',art:'orbit2'},
  {id:'dragon',name:'Dragon’s Reach',genre:'PLATAFORMAS 3D',description:'Islas flotantes · Dragones · Exploración y combate',art:'dragon'},
  {id:'serpentine',name:'Serpentine',genre:'ARCADE 3D',description:'3 dificultades · Reflejos · Récords personales',art:'serpentine'},
  {id:'floodlight',name:'Floodlight Derby',genre:'FÚTBOL 3D',description:'16 clubes · Partidos completos · Copa eliminatoria',art:'floodlight'},
  {id:'glasswake',name:'Glasswake',genre:'ACCIÓN 3D',description:'Oleadas de enemigos · Mejoras · Récords',art:'glasswake'}
];
function renderTvGamesCatalogInto(container) {
  if(!container)return;
  container.innerHTML='';
  var header=document.createElement('h2');header.className='tv-section-title';header.textContent='Riffan Games';container.appendChild(header);
  var grid=document.createElement('div');grid.className='tv-premium-games-grid';
  var mathCard=document.createElement('button');mathCard.type='button';mathCard.className='tv-premium-game math-adventure';mathCard.setAttribute('data-game','math-adventure');
  mathCard.innerHTML='<span class="tv-premium-game-art" style="display:flex;align-items:center;justify-content:center;aspect-ratio:16/9;background:linear-gradient(135deg,#312080,#166b91);font-size:clamp(32px,5vw,76px)">🚀 ⭐ 🌈</span><span class="tv-premium-game-copy"><small>APRENDE JUGANDO · 5–6 AÑOS</small><strong>La aventura de los números</strong><span>Mariem y Faysal · Sumas, restas y estrellas</span><b>Jugar →</b></span>';
  mathCard.onclick=function(){lastHubFocusedEl=mathCard;if(typeof window.openMathAdventure==='function'){window.openMathAdventure();return;}loadTvGameScriptOnce('/tv/math-adventure.js',function(err){if(!err&&typeof window.openMathAdventure==='function')window.openMathAdventure();else{mathCard.querySelector('b').textContent='Reintentar →';mathCard.focus();}});};grid.appendChild(mathCard);
  [{id:'littlejack',name:'Little Jack',icon:'⭐ 🏰 🎮'},{id:'skybird',name:'Pío Pío Adventure',icon:'🐥 ☁️ 🌈'},{id:'starcatch',name:'Atrapa estrellas',icon:'⭐ 🌙 ✨'},{id:'bird3d',name:'Flappy Bird 3D',icon:'🐦 🌅 🕹️'},{"id":"arcade-microRacer","name":"Micro Racer","icon":"🏎️"},{"id":"arcade-skyhop","name":"Skyhop","icon":"☁️"},{"id":"arcade-moonbuggy","name":"Moon Buggy","icon":"🌙"},{"id":"arcade-miniGolf","name":"Mini Golf","icon":"⛳"},{"id":"arcade-froggit","name":"Froggit","icon":"🐸"},{"id":"arcade-bobblePop","name":"Bobble Pop","icon":"🫧"},{id:'memory',name:'Memory Adventure · 10 mundos',icon:'🐱 🐶 🦁'},{id:'tictactoe',name:'Tres en raya',icon:'❌ ⭕'}].forEach(function(g){
    var card=document.createElement('button');card.className='tv-premium-game';card.type='button';card.innerHTML='<span class="tv-premium-game-art" style="display:flex;align-items:center;justify-content:center;aspect-ratio:16/9;background:#344d91;font-size:clamp(30px,5vw,70px)">'+g.icon+'</span><span class="tv-premium-game-copy"><small>JUEGOS INFANTILES</small><strong>'+g.name+'</strong><span>Flechas y OK</span><b>Jugar →</b></span>';
    card.setAttribute('data-game',g.id);
    card.onclick=function(){if(g.id==='arcade-microRacer'){lastHubFocusedEl=card;openTvGame(g.id);return;}var overlay=document.createElement('div');overlay.style.cssText='position:fixed;inset:0;z-index:2147483647;background:#172044';var frame=document.createElement('iframe');frame.style.cssText='width:100%;height:100%;border:0';frame.src='/games/kids/'+g.id+'/index.html'+(g.id==='memory'?'?v=3':'');overlay.appendChild(frame);document.body.appendChild(overlay);function close(){window.removeEventListener('keydown',key,true);window.removeEventListener('keyup',up,true);overlay.remove();card.focus()}function key(e){var c=e.keyCode||e.which;var k=e.key;if([4,8,27,158,461,10009].indexOf(c)>=0||/^(Escape|Back|BrowserBack|GoBack)$/.test(k)){e.preventDefault();e.stopImmediatePropagation();close();return}var map={37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown',21:'ArrowLeft',19:'ArrowUp',22:'ArrowRight',20:'ArrowDown',13:'Enter',23:'Enter',66:'Enter'};k=map[c]||k;if(/^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Enter)$/.test(k)){e.preventDefault();e.stopImmediatePropagation();if(frame.contentDocument)frame.contentDocument.dispatchEvent(new KeyboardEvent('keydown',{key:k,code:k,bubbles:true,cancelable:true}));if(g.id.indexOf('arcade-')===0&&k==='Enter')frame.contentDocument.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true,cancelable:true}))}}function up(e){var k=({37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown',13:'Enter',23:'Enter',66:'Enter'})[e.keyCode]||e.key;if(frame.contentWindow&&/^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Enter)$/.test(k))frame.contentDocument.dispatchEvent(new KeyboardEvent('keyup',{key:k,code:k,bubbles:true,cancelable:true}));if(g.id.indexOf('arcade-')===0&&k==='Enter'&&frame.contentDocument)frame.contentDocument.dispatchEvent(new KeyboardEvent('keyup',{key:' ',code:'Space',bubbles:true,cancelable:true}));}window.addEventListener('keyup',up,true);window.addEventListener('keydown',key,true);frame.onload=function(){try{frame.contentWindow.addEventListener('keydown',function(e){if([4,8,27,158,461,10009].indexOf(e.keyCode)>=0||/^(Escape|Back|BrowserBack|GoBack)$/.test(e.key)){e.preventDefault();close()}},true)}catch(e){}};var exit=document.createElement('button');exit.textContent='← Salir';exit.style.cssText='position:absolute;right:2vw;top:2vh;font-size:24px;z-index:1';exit.onclick=close;overlay.appendChild(exit);exit.focus()};grid.appendChild(card);
  });
  RIFFAN_PREMIUM_GAMES.forEach(function(game){
    var card=document.createElement('button');card.type='button';card.className='tv-premium-game '+game.art;card.setAttribute('data-game',game.id);
    card.innerHTML='<img class="tv-premium-game-art" alt="" src="'+(location.protocol==='file:'?'./':'/')+'games/shared/'+game.art+(game.id==='floodlight'||game.id==='glasswake'||game.id==='orbit2'||game.id==='dragon'?'.jpg':'.svg')+'"><span class="tv-premium-game-copy"><small>'+game.genre+'</small><strong>'+game.name+'</strong><span>'+game.description+'</span><b>Jugar →</b></span>';
    card.onclick=function(){lastHubFocusedEl=card;openTvGame(game.id);};grid.appendChild(card);
  });
  container.appendChild(grid);
}
window.renderTvGamesCatalogInto = renderTvGamesCatalogInto;
function launchLoadedTvGame(gameId, scr) {
if (window.RiffanOriginals && window.RiffanOriginals.catalog.some(function(g){return g.id===gameId;})) {
var tvOrigVer=(typeof currentTvBuildSig==='string'&&currentTvBuildSig)?currentTvBuildSig:(window.__RIFFAN_TV_BUILD__||'20261217-tizen-fix5');
var css=document.getElementById('riffan-originals-css');if(!css){css=document.createElement('link');css.id='riffan-originals-css';css.rel='stylesheet';css.href=(window.location.protocol==='file:'?'.':'')+'/tv/riffan-originals.css?v='+encodeURIComponent(String(tvOrigVer));document.head.appendChild(css);}
window.riffanOriginalHandle=window.RiffanOriginals.mount(scr,gameId,closeTvGame,true);
tvGameKeyHandler=function(e,c){return window.riffanOriginalHandle.key(e,c,true);};tvGameKeyUpHandler=function(e,c){return window.riffanOriginalHandle.key(e,c,false);};return;}
if (gameId === 'motiontv' && typeof window.startTvMotionArenaGame === 'function') {
window.startTvMotionArenaGame(scr); return;
}
if (gameId === 'forestdrive') { window.startTvForestDrive(scr); return; }
if (gameId === 'racing3d' && typeof window.startTvRacingGame === 'function') {
window.startTvRacingGame(scr); return;
}
if (gameId === 'pingpong' && typeof window.startTvPingPongGame === 'function') {
window.startTvPingPongGame(scr); return;
}
if (gameId === 'soccerpong' && typeof window.startTvSoccerPongGame === 'function') {
window.startTvSoccerPongGame(scr); return;
}
if (gameId === 'gyrohockey' && typeof window.startGyroHockeyGame === 'function') {
window.startGyroHockeyGame(scr); return;
}
if (gameId === 'gyrospace' && typeof window.startGyroSpaceGame === 'function') {
window.startGyroSpaceGame(scr); return;
}
if (gameId === 'gyrobowling' && typeof window.startGyroBowlingGame === 'function') {
window.startGyroBowlingGame(scr); return;
}
if (gameId === 'gyrotennis' && typeof window.startGyroTennisGame === 'function') {
window.startGyroTennisGame(scr); return;
}
if (gameId === 'gyrolab' && typeof window.startGyroLabGame === 'function') {
window.startGyroLabGame(scr); return;
}
if (gameId === 'penalty' && typeof window.startPenaltyGame === 'function') {
window.startPenaltyGame(scr); return;
}
if (gameId === 'tetris' && typeof window.startTetrisGame === 'function') { window.startTetrisGame(scr); return; }
if (gameId === 'hextris' && typeof window.startHextrisGame === 'function') { window.startHextrisGame(scr); return; }
if (gameId === 'game2048' && typeof window.startGame2048 === 'function') { window.startGame2048(scr); return; }
if (gameId === 'pacman' && typeof window.startPacmanGame === 'function') { window.startPacmanGame(scr); return; }
if (gameId === 'bomberman' && typeof window.startBombermanGame === 'function') { window.startBombermanGame(scr); return; }
if (gameId === 'flappy' && typeof window.startFlappyGame === 'function') { window.startFlappyGame(scr); return; }
if (gameId === 'arkanoid' && typeof window.startArkanoidGame === 'function') { window.startArkanoidGame(scr); return; }
if (gameId === 'invaders' && typeof window.startInvadersGame === 'function') { window.startInvadersGame(scr); return; }
if (gameId === 'hexgl' && typeof window.startHexGlGame === 'function') { window.startHexGlGame(scr); return; }
if (gameId === 'tvtrivia' && typeof window.startTvTriviaGame === 'function') { window.startTvTriviaGame(scr); return; }
if (gameId === 'headsoccer' && typeof window.startHeadSoccerGame === 'function') {
window.startHeadSoccerGame(scr); return;
}
throw new Error('Game engine unavailable: ' + gameId);
}
function showTvGameLoadError(scr, gameId) {
  scr.innerHTML = '<div class="tv-game-load-error" role="dialog" aria-modal="true"><h2>' + escapeHtml(tvEpgCopy('No se pudo abrir el juego','No s’ha pogut obrir el joc','Could not open game')) + '</h2><p>' + escapeHtml(tvEpgCopy('Comprueba la conexión o vuelve a la biblioteca.','Comprova la connexió o torna a la biblioteca.','Check your connection or return to the library.')) + '</p><div class="tv-game-error-actions"><button type="button" class="tv-btn-primary" id="tv-game-retry">' + escapeHtml(tvEpgCopy('Reintentar','Reintentar','Retry')) + '</button><button type="button" class="tv-btn" id="tv-game-error-back">' + escapeHtml(tvEpgCopy('Volver','Tornar','Back')) + '</button></div></div>';
  var retry = scr.querySelector('#tv-game-retry');
  var back = scr.querySelector('#tv-game-error-back');
  retry.onclick = function(){ openTvGame(gameId); }; back.onclick = closeTvGame; retry.focus();
}
function launchTvGameSafely(gameId, scr) {
  try {
    launchLoadedTvGame(gameId, scr);
    rememberTvGame(gameId);
  } catch (e) {
    var previousFocus = lastHubFocusedEl; closeTvGame(); lastHubFocusedEl = previousFocus;
    TV_GAME_ACTIVE = gameId;
    scr.style.display = 'flex';
    showTvGameLoadError(scr, gameId);
  }
}
function injectTvGameHudScaleStyles(frame) {
  try {
    var doc = frame && frame.contentDocument;
    if (!doc || !doc.head) return;
    if (doc.documentElement && doc.documentElement.className.indexOf('is-tv-hud-large') === -1) {
      doc.documentElement.className += (doc.documentElement.className ? ' ' : '') + 'is-tv-hud-large';
    }
    if (doc.getElementById('tv-10ft-game-hud-override')) return;
    var styleEl = doc.createElement('style');
    styleEl.id = 'tv-10ft-game-hud-override';
    styleEl.textContent =
      '.is-tv-hud-large #hud:not(.dr-plate){font-size:clamp(18px,2.6vh,28px)!important;padding-right:196px!important;}' +
      '.is-tv-hud-large #panel .sheet{width:min(620px,92%)!important;padding:clamp(22px,4.5vh,40px)!important;}' +
      '.is-tv-hud-large #panel .sheet small{font-size:clamp(13px,1.7vh,17px)!important;}' +
      '.is-tv-hud-large #panel .sheet p,.is-tv-hud-large #panel .sheet .help{font-size:clamp(16px,2.2vh,22px)!important;}' +
      '.is-tv-hud-large #panel button,.is-tv-hud-large .overlay .btn,.is-tv-hud-large #overlay .btn,' +
      '.is-tv-hud-large .screen .btn,.is-tv-hud-large .menu-nav .menu-btn{font-size:clamp(18px,2.5vh,25px)!important;min-height:48px!important;padding:12px 22px!important;}' +
      '.is-tv-hud-large #back,.is-tv-hud-large #hint,.is-tv-hud-large .game-guide,.is-tv-hud-large .controls-hint{font-size:clamp(15px,2vh,20px)!important;}' +
      '.is-tv-hud-large .dialog{width:min(680px,94%)!important;padding:clamp(24px,4vh,42px)!important;}' +
      '.is-tv-hud-large .dialog-description,.is-tv-hud-large .instructions p,.is-tv-hud-large .setting-row strong{font-size:clamp(17px,2.2vh,22px)!important;}' +
      '.is-tv-hud-large .hud-level,.is-tv-hud-large .hud-meters{padding:18px 24px!important;}' +
      '.is-tv-hud-large .hud-level>strong,.is-tv-hud-large .hud-meters strong{font-size:clamp(22px,3vh,32px)!important;}' +
      '.is-tv-hud-large .hud-level>small,.is-tv-hud-large .hud-meters span,.is-tv-hud-large .eyebrow{font-size:clamp(12px,1.6vh,16px)!important;}' +
      '.is-tv-hud-large .topbar .main-nav button,.is-tv-hud-large .text-button,.is-tv-hud-large .primary-button{font-size:clamp(16px,2.1vh,22px)!important;}';
    doc.head.appendChild(styleEl);
  } catch (eHud) {}
}

function openTvGame(gameId) {
  closeTvGame();
  var scr=document.getElementById('tv-games-screen');if(!scr)return;
  var microRacer=gameId==='arcade-microRacer';
  var selected=microRacer?{id:gameId,name:'Micro Racer'}:RIFFAN_PREMIUM_GAMES.filter(function(g){return g.id===gameId;})[0]||RIFFAN_PREMIUM_GAMES[0];
  TV_GAME_ACTIVE=selected.id;scr.setAttribute('data-game',TV_GAME_ACTIVE);
  scr.style.display='flex';scr.tabIndex=-1;
  scr.style.outline='none';
  var frame=document.createElement('iframe');frame.id='tv-riffan-racing-frame';
  var tvGameVer=(typeof currentTvBuildSig==='string'&&currentTvBuildSig)?currentTvBuildSig:(window.__RIFFAN_TV_BUILD__||'20261217-tizen-fix5');
  frame.title=selected.name;frame.src=(location.protocol==='file:'?'./':'/')+'games/'+(microRacer?'kids/':'')+selected.id+'/index.html?platform=tv&v='+encodeURIComponent(String(tvGameVer));
  frame.style.cssText='display:block;width:100%;height:100%;min-height:0;border:0;background:#101318;flex:1';
  frame.setAttribute('allow','autoplay; fullscreen; gamepad');frame.setAttribute('allowfullscreen','');
  frame.tabIndex=-1;
  // Keep the Android WebView's spatial focus in the receiver, not the game browsing context.
  frame.style.pointerEvents='none';
  scr.appendChild(frame);
  var escapeButton=document.createElement('button');escapeButton.type='button';escapeButton.id='tv-premium-exit';
  escapeButton.textContent='Atrás · Salir';escapeButton.setAttribute('aria-label','Salir del juego');
  escapeButton.style.cssText='position:absolute;top:12px;right:16px;z-index:2147483647;background:#101827f2;border:2px solid #ffffffc4;border-radius:12px;padding:10px 20px;min-height:46px;color:#fff;font:800 19px Arial,sans-serif;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,0.65);';
  escapeButton.onclick=function(){TV_GAME_BACK_UNTIL=Date.now()+500;closeTvGame();};scr.appendChild(escapeButton);
  tvGamePushHistory();tvGameFocusHost();
  frame.onload=function(){
    injectTvGameHudScaleStyles(frame);
    if(TV_GAME_ACTIVE===selected.id&&frame===document.getElementById('tv-riffan-racing-frame'))tvGameFocusHost();
  };
  clearInterval(TV_GAME_FOCUS_TIMER);
  TV_GAME_FOCUS_TIMER=setInterval(function(){if(TV_GAME_ACTIVE&&document.activeElement!==scr&&document.activeElement!==escapeButton)tvGameFocusHost();},250);
}
window.addEventListener('message',function(event){
  var frame=document.getElementById('tv-riffan-racing-frame');
  if(!frame||event.source!==frame.contentWindow||event.origin!==location.origin)return;
  if(event.data&&event.data.type==='riffan-racing-exit')closeTvGame();
  else if(event.data&&event.data.type==='riffan-racing-ready'){tvGameFocusHost();}
});
window.openTvGame = openTvGame;

window.addEventListener('blur',function(){
  if(TV_GAME_ACTIVE!=='arcade-microRacer')return;
  var frame=document.getElementById('tv-riffan-racing-frame');
  if(frame&&frame.contentWindow)frame.contentWindow.postMessage({type:'riffan-racing-remote-release'},location.origin);
});

// Receiver owns the hardware remote, including repeat/keyup-only Back implementations.
function tvPremiumCapture(e,down){
  var frame=document.getElementById('tv-riffan-racing-frame'),back=isPremiumGameBack(e);
  if(back&&(TV_GAME_ACTIVE&&frame||Date.now()<TV_GAME_BACK_UNTIL)){
    if(e.preventDefault)e.preventDefault();if(e.stopImmediatePropagation)e.stopImmediatePropagation();
    if(TV_GAME_ACTIVE&&frame){TV_GAME_BACK_UNTIL=Date.now()+700;closeTvGame();}
    else if(down&&e.repeat)TV_GAME_BACK_UNTIL=Date.now()+700;
    return;
  }
  if(TV_GAME_ACTIVE&&frame){forwardRiffanRacingKey(e,down);if(e.stopImmediatePropagation)e.stopImmediatePropagation();}
}
window.addEventListener('keydown',function(e){tvPremiumCapture(e,true);},true);
window.addEventListener('keyup',function(e){tvPremiumCapture(e,false);},true);
function tvPremiumHardwareBack(e){
  if(!TV_GAME_ACTIVE||!document.getElementById('tv-riffan-racing-frame'))return;
  var name=String(e.keyName||(e.detail&&e.detail.keyName)||'').toLowerCase();
  if(name==='back'||name==='return'||name==='exit'){if(e.preventDefault)e.preventDefault();if(e.stopImmediatePropagation)e.stopImmediatePropagation();TV_GAME_BACK_UNTIL=Date.now()+700;closeTvGame();}
}
document.addEventListener('tizenhwkey',tvPremiumHardwareBack,true);
window.addEventListener('tizenhwkey',tvPremiumHardwareBack,true);
