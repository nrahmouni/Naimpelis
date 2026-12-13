var TV_GAME_ACTIVE = '';
var TV_GAME_RAF = null;
var TV_GAME_CTX_AUDIO = null;
var TV_PENALTY_BEST_KEY = 'naim_tv_penalty_best_v1';
var tvGameKeyHandler = null;
var tvGameKeyUpHandler = null;
var TV_GAME_LOADED_SCRIPTS = {};
var TV_GAME_LOADING_SCRIPTS = {};
var TV_GAME_OPEN_TOKEN = 0;
var TV_GAME_SCRIPT_DEPS = {
velocityrush: ['/tv/riffan-originals.js'],
orbitdefender: ['/tv/riffan-originals.js'],
crystalheist: ['/tv/riffan-originals.js'],
precisiongolf: ['/tv/riffan-originals.js'],
neonrally: ['/tv/riffan-originals.js'],
motiontv: ['/tv/tv-game-sprites.js', '/tv/tv-games-motion.js'],
racing3d: ['/tv/tv-game-sprites.js', '/tv/tv-games-racing.js'],
forestdrive: ['/vendor/riffan-racing-3d.iife.js'],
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
if (TV_GAME_LOADING_SCRIPTS[src]) {
TV_GAME_LOADING_SCRIPTS[src].push(done);
return;
}
TV_GAME_LOADING_SCRIPTS[src] = [done];
var ver = '?v=' + encodeURIComponent(String(window.__RIFFAN_TV_BUILD__ || '20261213-tv-console-3'));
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
function isTvGameActive() {
return Boolean(TV_GAME_ACTIVE);
}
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
function handleTvGameKeyDown(e) {
if (!TV_GAME_ACTIVE) return false;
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
var code = e.keyCode || e.which;
if (tvGameKeyUpHandler) return tvGameKeyUpHandler(e, code);
return false;
}
window.handleTvGameKeyUp = handleTvGameKeyUp;
function closeTvGame() {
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
setTimeout(function () {
if (!TV_GAME_ACTIVE && lastHubFocusedEl && lastHubFocusedEl.focus && document.documentElement.contains(lastHubFocusedEl)) {
lastHubFocusedEl.focus();
} else if (!TV_GAME_ACTIVE) {
var firstCard = document.querySelector('#hub-dynamic-content .tv-game-card, #hub-nav-tabs .hub-tab-btn.active');
if (firstCard && firstCard.focus) firstCard.focus();
}
}, 40);
}
window.closeTvGame = closeTvGame;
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
function renderTvGamesCatalogInto(container) {
if (!container) return;
container.innerHTML = '';
var games = [
{id:'forestdrive',cls:'racing',badge:'Riffan Originals · WebGL 3D',title:'Forest Drive 3D',desc:'Explora el bosque, conduce libremente y completa rutas de control.',cta:'Conducir'},
{"id":"velocityrush","cls":"racing","badge":"Riffan Originals · 1P","title":"Velocity Rush","desc":"Esquiva tráfico y recoge energía","cta":"Jugar"},
{"id":"orbitdefender","cls":"space","badge":"Riffan Originals · 1P","title":"Orbit Defender","desc":"Defiende la estación de oleadas alienígenas","cta":"Jugar"},
{"id":"crystalheist","cls":"puzzle","badge":"Riffan Originals · 1P","title":"Crystal Heist","desc":"Recupera cristales y evita centinelas","cta":"Jugar"},
{"id":"precisiongolf","cls":"golf","badge":"Riffan Originals · 1P","title":"Precision Golf","desc":"Apunta y supera seis circuitos","cta":"Jugar"},
{"id":"neonrally","cls":"pingpong","badge":"Riffan Originals · 1P","title":"Neon Rally Court","desc":"Duelo de precisión contra la IA","cta":"Jugar"},
{
id: 'motiontv', cls: 'motion',
badge: 'Cámara HD Móvil · 5 Juegos AR',
title: 'Motion Arena AR · Cámara en Vivo',
desc: 'Conecta la cámara HD de tu móvil sin cortes: Katana Fruta, Lienzo en el Aire, Lluvia Glotona, Pulso 2P y Espejo Mágico.',
cta: 'Abrir Cámara AR'
},
{
id: 'racing3d', cls: 'racing',
badge: 'Motor adaptativo · Volante QR',
title: 'Nitro GP',
desc: 'Compite en circuitos urbanos con nitro. Usa el mando de la TV o conecta tu móvil. El modo 3D y la pantalla dividida dependen del motor disponible.',
cta: 'Arrancar Carrera 3D'
},
{
id: 'pingpong', cls: 'pingpong',
badge: 'Nuevo 2P Móvil · Raqueta Gyro',
title: 'Ping Pong Pro 2P · Raqueta',
desc: 'Usa 1 o 2 móviles como raqueta real con acelerómetro, efecto topspin y remates smash a 11 puntos.',
cta: 'Jugar Ping Pong 2P'
},
{
id: 'soccerpong', cls: 'soccerpong',
badge: 'Estadio 3D · 1P / 2P Móvil',
title: 'Fútbol Pong 3D · 1P / 2P',
desc: 'Césped 3D con bloques de piedra, porterías de madera con marcador vivo, palas Azul vs Rojo y control desde el móvil o mando.',
cta: 'Jugar Fútbol Pong 3D'
},
{
id: 'penalty', cls: 'penalty',
badge: 'Mundial 2P · 10 Países + Rosca',
title: 'Penaltis Mundial Pro',
desc: 'Elige entre 10 selecciones Top Mundiales, chuta desde el móvil con rosca y reloj de 8s o páralos en secreto (1P/2P).',
cta: 'Jugar Penaltis'
},
{
id: 'gyrohockey', cls: 'hockey',
badge: '1P / 2P Móvil · Air Hockey Gyro',
title: 'Neon Air Hockey Gyro',
desc: 'Duelo de hockey neon a 60 FPS para 1 o 2 móviles simultáneos con Super Smash y chispas.',
cta: 'Jugar Air Hockey'
},
{
id: 'gyrospace', cls: 'space',
badge: 'Cooperativo 2P · Nave Espacial',
title: 'Galaxia Interceptor Gyro',
desc: 'Pilota en solitario o con 2 móviles cooperativos esquivando meteoritos y alienígenas.',
cta: 'Despegar Nave'
},
{
id: 'gyrobowling', cls: 'bowling',
badge: 'Nuevo 1P/2P · Giroscopio Real',
title: 'Bolos Pro 3D Gyro',
desc: 'Apunta inclinando tu móvil en vertical y lanza la bola con efecto hacia los 10 bolos en neón.',
cta: 'Jugar a los Bolos'
},
{
id: 'gyrotennis', cls: 'tennis',
badge: 'Nuevo 2P · Raqueta Móvil',
title: 'Tenis Slam Pro 2P',
desc: 'Partido en estadio Grand Slam para 1 o 2 móviles simultáneos con globo y remate smash.',
cta: 'Saltar a la Pista'
},
{
id: 'gyrolab', cls: 'labyrinth',
badge: 'Nuevo · Inclinación 2 Ejes',
title: 'Laberinto Esfera 3D',
desc: 'Inclina tu móvil en 2 ejes para rodar la esfera recogiendo estrellas sin caer en trampas.',
cta: 'Resolver Laberinto'
},
{
id: 'headsoccer', cls: 'soccer',
badge: 'Estadio 2P · Mando + Móvil',
title: 'Fútbol Cabezones Stadium TV',
desc: 'Estadio HD real, goles limpios, balón con efecto y soporte para 2 móviles o mando TV.',
cta: 'Saltar al Campo'
},
{ id: 'bomberman', cls: 'bomberman', badge: '4 Jug. · Bots · Móvil Gyro', title: 'Bomberman Party Arena', desc: 'Laberinto con cajas destructibles, mejoras de llama, 3 bots rivales y soporte Móvil Gyro.', cta: 'Jugar Bomberman' },
{ id: 'pacman', cls: 'pacman', badge: 'Laberinto HD · Móvil Gyro', title: 'Pac-Man Arcade HD', desc: 'Laberinto clásico, píldoras de poder para cazar fantasmas y giroscopio desde el móvil.', cta: 'Jugar Pac-Man' },
{ id: 'tetris', cls: 'tetris', badge: 'Arcade Clásico · 7-Bag', title: 'Tetris Sprint TV', desc: 'Pieza fantasma, caída instantánea con OK y niveles de velocidad crecientes.', cta: 'Jugar Tetris' },
{ id: 'hextris', cls: 'hextris', badge: 'Puzzle Neon · Combos', title: 'Hextris Neon TV', desc: 'Gira el hexágono con ◀ ▶ y combina 3 colores iguales antes de desbordar.', cta: 'Jugar Hextris' },
{ id: 'game2048', cls: 'game2048', badge: 'Lógica · Con Deshacer OK', title: '2048 TV Edition', desc: 'Desliza fichas por el tablero 4×4, fusiona números hasta 2048 y supera tu récord.', cta: 'Jugar 2048' },
{ id: 'flappy', cls: 'flappy', badge: '1 Botón · Móvil Gyro', title: 'Clumsy Bird TV', desc: 'Vuela entre tuberías pulsando OK o agitando el móvil en modo Giroscopio.', cta: 'Volar Ahora' },
{ id: 'hexgl', cls: 'hexgl', badge: '3D Alta Velocidad · Móvil Gyro', title: 'HexGL Hover 3D', desc: 'Pilota tu deslizador anti-gravedad inclinando el móvil o el mando TV.', cta: 'Pilotar Nave' },
{ id: 'arkanoid', cls: 'arkanoid', badge: 'Multibola & Láser · Móvil Gyro', title: 'BrickIt / Arkanoid Neon', desc: 'Destruye muros de neón controlando la pala con el giroscopio del móvil o mando TV.', cta: 'Jugar Arkanoid' },
{ id: 'invaders', cls: 'invaders', badge: 'Retro 1978 · Móvil Gyro', title: 'Space Invaders Retro', desc: 'Escudos destructibles, formación alienígena y OVNIs con mando TV o giroscopio móvil.', cta: 'Defender Tierra' },
{ id: 'tvtrivia', cls: 'tvtrivia', badge: 'Concurso Sofá · 1-4 Jug.', title: 'Riffan TV Quiz Show', desc: 'Preguntas en español de Cine, Fútbol, Música y Ciencia con comodín 50/50.', cta: 'Abrir Concurso' }
];
var hero = document.createElement('section');
hero.className = 'tv-games-hero';
hero.innerHTML =
'<div class="tv-console-copy"><div class="tv-console-kicker">RIFFAN GAMES / DESTACADO</div>' +
'<div class="tv-games-hero-title">Nitro GP</div>' +
'<div class="tv-games-hero-sub">Tu salón, tu circuito. Compite con el mando de la TV o conecta tu móvil como volante.</div>' +
'<div class="tv-console-actions"><button type="button" class="tv-btn-primary" data-launch="racing3d">Jugar ahora</button>' +
'<button type="button" class="tv-btn" data-launch="motiontv">Motion Arena</button></div>' +
'<div class="tv-console-note">' + games.length + ' juegos · Arcade, deportes y experiencias interactivas</div></div>' +
'<div class="tv-console-art">' + getTvCardSvg('racing3d').replace(/gR/g, 'gR-hero') + '</div>';
container.appendChild(hero);
var launchButtons = hero.querySelectorAll('[data-launch]');
for (var hb = 0; hb < launchButtons.length; hb++) {
launchButtons[hb].onclick = function () { lastHubFocusedEl = this; openTvGame(this.getAttribute('data-launch')); };
}
var filterBar = document.createElement('div');
filterBar.className = 'tv-console-filters';
filterBar.setAttribute('aria-label', 'Filtrar juegos');
var categories = [{id:'all',label:'Todos'},{id:'favorites',label:'Favoritos'},{id:'recent',label:'Recientes'},{id:'racing',label:'Carreras'},{id:'sports',label:'Deportes'},{id:'motion',label:'Movimiento'},{id:'arcade',label:'Arcade'},{id:'puzzle',label:'Puzles y quiz'}];
var heading = document.createElement('h2');
heading.className = 'tv-console-heading'; heading.textContent = 'Biblioteca de juegos';
container.appendChild(heading); container.appendChild(filterBar);
var empty = document.createElement('div'); empty.className = 'tv-console-empty'; empty.style.display = 'none'; empty.textContent = 'Todavía no has abierto ningún juego en esta TV.'; container.appendChild(empty);
var grid = document.createElement('div');
grid.className = 'tv-games-grid';
var frag = document.createDocumentFragment();
for (var i = 0; i < games.length; i++) {
(function (g) {
var btn = document.createElement('button');
btn.type = 'button';
btn.className = 'tv-game-card';
btn.tabIndex = 0;
btn.setAttribute('data-tv-game', g.id);
btn.setAttribute('data-category', tvGameCategory(g.id));
btn.innerHTML =
'<div class="tv-game-card-stage ' + g.cls + '">' +
'<div class="tv-game-badge-row"><span class="tv-game-badge">' + escapeHtml(g.badge) + '</span></div>' +
'<div class="tv-game-icon-big">' + getTvCardSvg(g.id) + '</div>' +
'</div>' +
'<div class="tv-game-card-body">' +
'<div class="tv-game-card-title">' + escapeHtml(g.title) + '</div>' +
'<div class="tv-game-card-desc">' + escapeHtml(g.desc) + '</div>' +
'<span class="tv-game-card-cta">Ver juego</span>' +
'</div>';
btn.onclick = function () { lastHubFocusedEl = btn; if (window.openTvGameDetails) window.openTvGameDetails(g, btn, function () { applyFilter(currentFilter); }); else openTvGame(g.id); };
frag.appendChild(btn);
})(games[i]);
}
grid.appendChild(frag);
container.appendChild(grid);
var cards = Array.prototype.slice.call(grid.querySelectorAll('.tv-game-card'));
var currentFilter = 'all';
function applyFilter(id) {
currentFilter = id;
var favorites = window.getTvGameFavorites ? window.getTvGameFavorites() : [];
var recent = tvGameHistory(), shown = 0;
for (var k = 0; k < cards.length; k++) {
var card = cards[k], gameId = card.getAttribute('data-tv-game');
var show = id === 'all' || (id === 'favorites' ? favorites.indexOf(gameId) !== -1 : id === 'recent' ? recent.indexOf(gameId) !== -1 : card.getAttribute('data-category') === id);
card.setAttribute('data-favorite', favorites.indexOf(gameId) !== -1 ? 'true' : 'false');
card.style.display = show ? '' : 'none'; if (show) shown++;
}
if (id === 'recent') {
for (var r = 0; r < recent.length; r++) for (var c = 0; c < cards.length; c++) if (cards[c].getAttribute('data-tv-game') === recent[r]) grid.appendChild(cards[c]);
} else { for (var j = 0; j < cards.length; j++) grid.appendChild(cards[j]); }
empty.style.display = shown ? 'none' : 'block';
heading.textContent = (id === 'recent' ? 'Abiertos recientemente' : id === 'favorites' ? 'Tus favoritos' : 'Biblioteca de juegos') + ' · ' + shown;
empty.textContent = id === 'favorites' ? 'Abre la ficha de un juego para guardarlo en favoritos.' : id === 'recent' ? 'Todavía no has abierto ningún juego en esta TV.' : 'No hay juegos en esta categoría.';
var filters = filterBar.querySelectorAll('button');
for (var f = 0; f < filters.length; f++) {
var active = filters[f].getAttribute('data-filter') === id;
filters[f].setAttribute('aria-pressed', active ? 'true' : 'false');
filters[f].className = 'tv-console-filter' + (active ? ' active' : '');
}
if (window.invalidateTvFocusCache) window.invalidateTvFocusCache();
}
for (var fi = 0; fi < categories.length; fi++) {
var filter = document.createElement('button'); filter.type = 'button'; filter.textContent = categories[fi].label;
filter.setAttribute('data-filter', categories[fi].id);
filter.onclick = function () { applyFilter(this.getAttribute('data-filter')); };
filterBar.appendChild(filter);
}
applyFilter('all');
// Warm shared sprite/gyro bridge asynchronously when user enters Games tab
loadTvGameScriptOnce('/tv/tv-game-sprites.js', function () {});
}
window.renderTvGamesCatalogInto = renderTvGamesCatalogInto;
function launchLoadedTvGame(gameId, scr) {
if (window.RiffanOriginals && window.RiffanOriginals.catalog.some(function(g){return g.id===gameId;})) {
var css=document.getElementById('riffan-originals-css');if(!css){css=document.createElement('link');css.id='riffan-originals-css';css.rel='stylesheet';css.href=(window.location.protocol==='file:'?'.':'')+'/tv/riffan-originals.css?v=20261213-ux3';document.head.appendChild(css);}
window.riffanOriginalHandle=window.RiffanOriginals.mount(scr,gameId,closeTvGame,true);
tvGameKeyHandler=function(e,c){return window.riffanOriginalHandle.key(e,c,true);};tvGameKeyUpHandler=function(e,c){return window.riffanOriginalHandle.key(e,c,false);};return;}
if (gameId === 'motiontv' && typeof window.startTvMotionArenaGame === 'function') {
window.startTvMotionArenaGame(scr); return;
}
if (gameId === 'forestdrive') {
scr.innerHTML = '<div id="forest-drive-host" style="position:relative;width:100%;height:100%;min-height:300px;flex:1"></div>';
var forestHost=scr.querySelector('#forest-drive-host');
if (!window.RiffanTvGames || !window.RiffanTvGames.mountForestDrive) throw new Error('Forest Drive engine unavailable');
window.forestDriveHandle=window.RiffanTvGames.mountForestDrive(forestHost,{tv:true,onExit:closeTvGame});
if (!window.forestDriveHandle) throw new Error('WebGL unavailable');
tvGameKeyHandler=function(e,c){return window.forestDriveHandle && window.forestDriveHandle.key(e,c,true);};
tvGameKeyUpHandler=function(e,c){return window.forestDriveHandle && window.forestDriveHandle.key(e,c,false);};return;
}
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
function openTvGame(gameId) {
  if (!Object.prototype.hasOwnProperty.call(TV_GAME_SCRIPT_DEPS, gameId)) return;
  closeTvGame();
  if (typeof unlockAudio === 'function') unlockAudio();
  var scr = document.getElementById('tv-games-screen');
  if (!scr) return;
  TV_GAME_ACTIVE = gameId;
  scr.setAttribute('data-game', gameId);
  var token = TV_GAME_OPEN_TOKEN;
  scr.style.display = '-webkit-flex'; scr.style.display = 'flex';
  var deps = TV_GAME_SCRIPT_DEPS[gameId];
  var allLoaded = true;
  for (var d = 0; d < deps.length; d++) {
    if (!TV_GAME_LOADED_SCRIPTS[deps[d]]) { allLoaded = false; break; }
  }
  if (allLoaded) {
    launchTvGameSafely(gameId, scr); return;
  }
  scr.innerHTML = '<div class="tv-game-load-status" role="status"><div class="tv-spinner"></div><p>' + escapeHtml(tvEpgCopy('Cargando motor del juego…','Carregant motor del joc…','Loading game engine…')) + '</p></div>';
  loadTvGameScriptsSequential(deps, function (err) {
    if (token !== TV_GAME_OPEN_TOKEN || TV_GAME_ACTIVE !== gameId) return;
    if (err) { showTvGameLoadError(scr, gameId); return; }
    launchTvGameSafely(gameId, scr);
  });
}
window.openTvGame = openTvGame;
