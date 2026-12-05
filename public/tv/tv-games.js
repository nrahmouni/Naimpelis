var TV_GAME_ACTIVE = '';
var TV_GAME_RAF = null;
var TV_GAME_CTX_AUDIO = null;
var TV_PENALTY_BEST_KEY = 'naim_tv_penalty_best_v1';
var tvGameKeyHandler = null;
var tvGameKeyUpHandler = null;
function playTvGameBeep(freq, durSec, typeName, gainVal) {
  try {
    if (window.TV_AUDIO && typeof window.TV_AUDIO.playSfx === 'function') {
      var f = Number(freq || 440);
      if (f >= 950) window.TV_AUDIO.playSfx('coin', 0.85);
      else if (f <= 250 && typeName === 'sawtooth') window.TV_AUDIO.playSfx('wrong', 0.8);
      else if (f >= 600) window.TV_AUDIO.playSfx('click', 0.72);
      else window.TV_AUDIO.playSfx('jump', 0.72);
      return;
    }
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
var ovs = scr.querySelectorAll('.tv-dual-qr-overlay, .tv-game-finish-overlay');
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
if (window.TV_AUDIO && typeof window.TV_AUDIO.stopBgm === 'function') {
  window.TV_AUDIO.stopBgm();
}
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
if (typeof window.closeTvKids5Game === 'function') {
window.closeTvKids5Game();
}
if (typeof window.closeFlemishGame === 'function') {
window.closeFlemishGame();
}
if (typeof window.closeMagicCamPartyGame === 'function') {
window.closeMagicCamPartyGame();
}
if (typeof window.closeCouchPlayGame === 'function') {
window.closeCouchPlayGame();
}
if (typeof window.closeTvRetroGame === 'function') {
window.closeTvRetroGame();
}
if (typeof window.closeTvGyroBridge === 'function') {
window.closeTvGyroBridge();
}
TV_GAME_ACTIVE = '';
var scr = document.getElementById('tv-games-screen');
if (scr) { scr.style.display = 'none'; scr.innerHTML = ''; }
setTimeout(function () {
if (lastHubFocusedEl && lastHubFocusedEl.focus) {
lastHubFocusedEl.focus();
} else {
var firstCard = document.querySelector('#hub-dynamic-content .tv-game-card, #hub-nav-tabs .hub-tab-btn.active');
if (firstCard && firstCard.focus) firstCard.focus();
}
}, 40);
}
window.closeTvGame = closeTvGame;
function getTvCardSvg(gameId) {
if (gameId === 'flemishkids') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<rect x="0" y="0" width="80" height="92" fill="#111827"/><rect x="80" y="0" width="80" height="92" fill="#FACC15"/><rect x="160" y="0" width="80" height="92" fill="#EF4444"/>' +
'<rect x="20" y="14" width="200" height="64" rx="14" fill="rgba(15,23,42,0.82)" stroke="#FACC15" stroke-width="3"/>' +
'<circle cx="62" cy="46" r="20" fill="#F59E0B" stroke="#FFF" stroke-width="2.5"/><circle cx="56" cy="43" r="2.5" fill="#111827"/><circle cx="68" cy="43" r="2.5" fill="#111827"/>' +
'<text x="148" y="42" text-anchor="middle" font-size="16" font-weight="900" fill="#FACC15">VLAAMS</text>' +
'<text x="148" y="61" text-anchor="middle" font-size="12" font-weight="800" fill="#FFFFFF">5–12 · 1P / 2P</text></svg>';
}
if (gameId === 'superkart') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<defs><linearGradient id="gSK" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FB923C"/><stop offset="100%" stop-color="#EF4444"/></linearGradient></defs>' +
'<rect x="0" y="54" width="240" height="38" fill="#1E293B"/><polygon points="78,54 162,54 220,92 20,92" fill="#334155"/>' +
'<rect x="117" y="58" width="6" height="14" fill="#FDE047"/><rect x="117" y="76" width="6" height="14" fill="#FDE047"/>' +
'<rect x="86" y="42" width="68" height="28" rx="9" fill="url(#gSK)" stroke="#FFF" stroke-width="2.5"/>' +
'<circle cx="96" cy="70" r="9" fill="#0F172A" stroke="#CBD5E1" stroke-width="2"/><circle cx="144" cy="70" r="9" fill="#0F172A" stroke="#CBD5E1" stroke-width="2"/>' +
'<circle cx="120" cy="34" r="12" fill="#FACC15" stroke="#FFF" stroke-width="2"/></svg>';
}
if (gameId === 'dinojump') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<rect x="0" y="66" width="240" height="26" fill="#15803D"/><rect x="0" y="62" width="240" height="8" fill="#4ADE80"/>' +
'<rect x="130" y="42" width="64" height="12" rx="5" fill="#16A34A" stroke="#86EFAC" stroke-width="2"/>' +
'<circle cx="162" cy="26" r="9" fill="#FACC15"/><rect x="52" y="34" width="32" height="30" rx="9" fill="#22C55E" stroke="#FFF" stroke-width="2.5"/>' +
'<circle cx="72" cy="44" r="3" fill="#0F172A"/></svg>';
}
if (gameId === 'oceanquest') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<rect x="0" y="0" width="240" height="92" fill="#0369A1" opacity="0.45"/>' +
'<circle cx="182" cy="28" r="10" fill="none" stroke="#BAE6FD" stroke-width="2.5"/><circle cx="158" cy="46" r="6" fill="none" stroke="#BAE6FD" stroke-width="2"/>' +
'<rect x="64" y="34" width="76" height="34" rx="17" fill="#FACC15" stroke="#FFF" stroke-width="2.5"/>' +
'<circle cx="108" cy="51" r="9" fill="#38BDF8" stroke="#FFF" stroke-width="2"/><rect x="92" y="22" width="16" height="14" rx="4" fill="#F59E0B"/></svg>';
}
if (gameId === 'spacehero') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<circle cx="44" cy="22" r="2.5" fill="#FFF"/><circle cx="196" cy="20" r="3" fill="#FDE047"/><circle cx="176" cy="68" r="2.5" fill="#38BDF8"/>' +
'<polygon points="74,46 138,28 122,46 138,64" fill="#38BDF8" stroke="#FFF" stroke-width="2.5"/>' +
'<rect x="148" y="43" width="24" height="6" rx="3" fill="#FACC15"/><circle cx="196" cy="46" r="16" fill="#EC4899" stroke="#FBCFE8" stroke-width="2.5"/></svg>';
}
if (gameId === 'farmmatch') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<rect x="34" y="16" width="48" height="60" rx="10" fill="#4F46E5" stroke="#FACC15" stroke-width="3"/>' +
'<rect x="96" y="16" width="48" height="60" rx="10" fill="#FFFFFF" stroke="#4ADE80" stroke-width="3"/>' +
'<rect x="158" y="16" width="48" height="60" rx="10" fill="#4F46E5" stroke="#A5B4FC" stroke-width="2"/>' +
'<circle cx="120" cy="46" r="14" fill="#FACC15"/></svg>';
}
if (gameId === 'racing3d') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<defs><linearGradient id="gR" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38BDF8"/><stop offset="100%" stop-color="#7C3AED"/></linearGradient></defs>' +
'<polygon points="18,92 84,16 156,16 222,92" fill="#0B1120" stroke="#38BDF8" stroke-width="1.5"/>' +
'<line x1="120" y1="18" x2="120" y2="92" stroke="#F8FAFC" stroke-width="2" stroke-dasharray="6 6"/>' +
'<path d="M56,64 L78,38 L138,38 L156,64 Z" fill="url(#gR)" stroke="#22D3EE" stroke-width="2"/>' +
'<rect x="52" y="62" width="108" height="14" rx="5" fill="#1E1B4B" stroke="#A78BFA" stroke-width="1.5"/>' +
'<circle cx="72" cy="76" r="8" fill="#22D3EE"/><circle cx="142" cy="76" r="8" fill="#22D3EE"/>' +
'<path d="M148,50 L166,30 L204,30 L218,50 Z" fill="#E11D48" stroke="#FDA4AF" stroke-width="1.5"/></svg>';
}
if (gameId === 'pingpong') {
return '<svg viewBox="0 0 240 92" aria-hidden="true">' +
'<polygon points="34,16 206,16 224,84 16,84" fill="#065F46" stroke="#FFFFFF" stroke-width="2.5"/>' +
'<line x1="120" y1="16" x2="120" y2="84" stroke="rgba(255,255,255,0.45)" stroke-width="1.5"/>' +
'<rect x="24" y="45" width="192" height="5" fill="#F8FAFC"/>' +
'<ellipse cx="70" cy="64" rx="18" ry="14" fill="#0284C7" stroke="#E0F2FE" stroke-width="2"/>' +
'<ellipse cx="172" cy="30" rx="15" ry="11" fill="#E11D48" stroke="#FFE4E6" stroke-width="2"/>' +
'<circle cx="122" cy="40" r="7" fill="#FACC15" stroke="#FFF" stroke-width="1.5"/></svg>';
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
return '<img src="' + resolvedSrc + '" alt="" crossorigin="anonymous" />';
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
var activeTvGamesFilter = 'all';

function getTvGameCategory(id) {
  if (id === 'magiccam' || id === 'flemishkids' || id === 'superkart' || id === 'dinojump' || id === 'oceanquest' || id === 'spacehero' || id === 'farmmatch') {
    return 'party_kids';
  }
  if (id === 'racing3d' || id === 'pingpong' || id === 'soccerpong' || id === 'penalty' || id === 'gyrohockey' || id === 'gyrospace' || id === 'gyrobowling' || id === 'gyrotennis' || id === 'gyrolab' || id === 'headsoccer') {
    return 'sports_gyro';
  }
  return 'retro_quiz';
}

function renderTvGamesCatalogInto(container, filterOverride) {
if (!container) return;
if (typeof filterOverride === 'string') activeTvGamesFilter = filterOverride;
container.innerHTML = '';

var hero = document.createElement('div');
hero.className = 'tv-games-hero';
hero.innerHTML =
'<div>' +
'<div class="tv-game-badge" style="margin-bottom:8px;background:#4c1d95;">ARCADE SMART TV · COUCHPLAY ITCH.IO + MÓVIL</div>' +
'<div class="tv-games-hero-title">Juegos Interactivos HD &amp; CouchPlay TV</div>' +
'<div class="tv-games-hero-sub">Juega a Magic Cam Party, deportes con móvil, juegos CouchPlay TV (Itch.io) o abre cualquier link web en pantalla grande.</div>' +
'</div>';
container.appendChild(hero);

var bar = document.createElement('div');
bar.style.cssText = 'display:-webkit-flex;display:flex;-webkit-flex-wrap:wrap;flex-wrap:wrap;margin:0 0 18px 0;';
var filters = [
  { id: 'all', label: '🎮 Todos' },
  { id: 'couchplay', label: '🕹️ CouchPlay TV (Itch.io)' },
  { id: 'party_kids', label: '🎉 Cámara & Niños' },
  { id: 'sports_gyro', label: '⚽ Deportes & Gyro' },
  { id: 'retro_quiz', label: '👾 Retro & Quiz' }
];
for (var fIdx = 0; fIdx < filters.length; fIdx++) {
  (function (flt) {
    var fb = document.createElement('button');
    fb.type = 'button';
    fb.className = activeTvGamesFilter === flt.id ? 'tv-btn-primary' : 'tv-btn';
    fb.tabIndex = 0;
    fb.style.cssText = 'margin:0 10px 8px 0;padding:10px 18px;font-size:16px;font-weight:800;';
    fb.textContent = flt.label;
    fb.onclick = function () {
      activeTvGamesFilter = flt.id;
      renderTvGamesCatalogInto(container);
    };
    bar.appendChild(fb);
  })(filters[fIdx]);
}
container.appendChild(bar);

if (activeTvGamesFilter === 'couchplay') {
  renderCouchPlaySectionInto(container, true);
  return;
}

if (activeTvGamesFilter === 'all') {
  renderCouchPlaySectionInto(container, true);
}

var games = [
{
id: 'magiccam', cls: 'tvtrivia',
badge: 'PARTY · Cámara Móvil en Vivo · 4 Modos',
title: 'Magic Cam Party TV · Cámara + Dibujos',
desc: 'Conecta la cámara del móvil en vivo directo a tu tele: dibuja con el dedo, máscaras opcionales, filtros, estrellas Kinect y Fotomatón.',
cta: 'Conectar Cámara y Jugar'
},
{
id: 'flemishkids', cls: 'tvtrivia',
badge: 'PRO EDUCATIVO · 5–12 Años · 1P / 2P Turnos · Voz Sin IA',
title: 'Vlaams Avontuur · Aprende Flamenco',
desc: 'Crea tu avatar (personaje, ropa, bandera y mascota) y domina flamenco con 6 niveles: palabras, animales, mates, banderas y frases.',
cta: 'Crear Avatar y Jugar'
},
{
id: 'superkart', cls: 'racing',
badge: 'KIDS · 4 Pilotos · 3 Circuitos · 5 Niveles',
title: 'Super Kart Aventura',
desc: 'Elige piloto, circuito (Tropical, Chuches o Volcán) y corre 5 copas recogiendo monedas y turbos con el mando TV.',
cta: 'Elegir Piloto y Correr'
},
{
id: 'dinojump', cls: 'soccer',
badge: 'KIDS · 4 Héroes · 3 Mundos · 5 Niveles',
title: 'Dino Salto Mundial',
desc: 'Plataformas coloridas con doble salto, estrellas, enemigos saltables y 3 mundos (Jungla, Glaciar y Nubes).',
cta: 'Saltar a la Aventura'
},
{
id: 'oceanquest', cls: 'space',
badge: 'KIDS · 4 Exploradores · 3 Océanos · 5 Niveles',
title: 'Submarino Tesoro Marino',
desc: 'Bucea por Arrecifes, Barcos Pirata o el Abismo Neón atrapando perlas y lanzando burbujas mágicas con OK.',
cta: 'Explorar Océano'
},
{
id: 'spacehero', cls: 'hexgl',
badge: 'KIDS · 4 Naves · 3 Galaxias · Jefe Final',
title: 'Patrulla Galáctica Kids',
desc: 'Pilota tu nave con disparo automático, Mega-Rayo en OK y derrota al Jefe Galáctico en los 5 niveles.',
cta: 'Despegar Misión'
},
{
id: 'farmmatch', cls: 'tvtrivia',
badge: 'KIDS · 4 Mascotas · 3 Colecciones · 5 Niveles',
title: 'Granja Mágica Memoria',
desc: 'Juego de memoria súper visual con Animales, Dinosaurios o Espacio, 5 niveles progresivos y 3 estrellas.',
cta: 'Jugar Memoria'
},
{
id: 'racing3d', cls: 'racing',
badge: '3D Split Screen 2P · Volante QR',
title: 'Nitro GP 3D · 1P / 2P',
desc: 'Circuito 3D con pantalla dividida para 2 móviles simultáneos, turbos y derrapes con el volante horizontal.',
cta: 'Arrancar Carrera 3D'
},
{
id: 'pingpong', cls: 'pingpong',
badge: '2P Móvil · Raqueta Gyro',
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
badge: '1P/2P · Giroscopio Real',
title: 'Bolos Pro 3D Gyro',
desc: 'Apunta inclinando tu móvil en vertical y lanza la bola con efecto hacia los 10 bolos en neón.',
cta: 'Jugar a los Bolos'
},
{
id: 'gyrotennis', cls: 'tennis',
badge: '2P · Raqueta Móvil',
title: 'Tenis Slam Pro 2P',
desc: 'Partido en estadio Grand Slam para 1 o 2 móviles simultáneos con globo y remate smash.',
cta: 'Saltar a la Pista'
},
{
id: 'gyrolab', cls: 'labyrinth',
badge: 'Inclinación 2 Ejes',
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
var grid = document.createElement('div');
grid.className = 'tv-games-grid';
for (var i = 0; i < games.length; i++) {
  if (activeTvGamesFilter !== 'all' && getTvGameCategory(games[i].id) !== activeTvGamesFilter) continue;
  (function (g) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tv-game-card' + (i < 4 ? ' tv-card-foil' : '');
    btn.tabIndex = 0;
    btn.setAttribute('data-tv-game', g.id);
    btn.innerHTML =
    '<div class="tv-game-card-stage ' + g.cls + '">' +
    '<div class="tv-game-badge-row"><span class="tv-game-badge">' + escapeHtml(g.badge) + '</span></div>' +
    '<div class="tv-game-icon-big">' + getTvCardSvg(g.id) + '</div>' +
    '</div>' +
    '<div class="tv-game-card-body">' +
    '<div class="tv-game-card-title">' + escapeHtml(g.title) + '</div>' +
    '<div class="tv-game-card-desc">' + escapeHtml(g.desc) + '</div>' +
    '<span class="tv-game-card-cta">' + escapeHtml(g.cta) + '</span>' +
    '</div>';
    btn.onclick = function () { lastHubFocusedEl = btn; openTvGame(g.id); };
    grid.appendChild(btn);
  })(games[i]);
}
container.appendChild(grid);
}
window.renderTvGamesCatalogInto = renderTvGamesCatalogInto;

function getCouchPlayApiOrigin() {
if (typeof window.__RIFFAN_API_ORIGIN__ === 'string' && window.__RIFFAN_API_ORIGIN__.indexOf('http') === 0) {
  return window.__RIFFAN_API_ORIGIN__.replace(/\/+$/, '');
}
if (window.location && /^https?:/i.test(window.location.protocol)) return window.location.origin;
return 'https://tvriffan.ai.studio';
}

var COUCHPLAY_INSTANT_CATALOG = [
{ id: '527426', title: 'The Last Employee DX', url: 'https://benjelter.itch.io/the-last-employee', coverUrl: 'https://img.itch.zone/aW1nLzQyMjcyNjkuanBn/315x250%23c/xvRlVb.jpg', description: 'Aventura retro pixel-art jugable al instante en pantalla grande.', author: 'BenJelter', genre: 'Adventure' },
{ id: '850892', title: 'Opossum Country', url: 'https://benjelter.itch.io/opossum-country', coverUrl: 'https://img.itch.zone/aW1nLzQ3OTQxNzYuZ2lm/315x250%23c/O%2BgcbM.gif', description: 'Aventura estilo Game Boy llena de misterio y secretos.', author: 'BenJelter', genre: 'Adventure' },
{ id: '343243', title: 'Pieces of Cake', url: 'https://krajzeg.itch.io/pieces-of-cake', coverUrl: '', description: 'Puzles arcade rápidos con mando o teclado en el salón.', author: 'Jakub Wasilewski', genre: 'Puzzle' },
{ id: '140967', title: 'Dank Tomb', url: 'https://krajzeg.itch.io/dank-tomb', coverUrl: '', description: 'Explora mazmorras retro con saltos y tesoros.', author: 'Jakub Wasilewski', genre: 'Adventure' },
{ id: '858684', title: 'A Graveyard for Dreams', url: 'https://jani-nykanen.itch.io/a-graveyard-for-dreams', coverUrl: '', description: 'Plataformas pixel-art fluido ideal para Smart TV.', author: 'Jani Nykänen', genre: 'Platformer' },
{ id: '751057', title: 'ISLANDER', url: 'https://carsonk.itch.io/islander', coverUrl: '', description: 'Supervivencia en isla desierta directo en tu televisor.', author: 'Carson K.', genre: 'Survival' },
{ id: '57413', title: 'CRT Racer', url: 'https://kronbits.itch.io/crt-racer', coverUrl: '', description: 'Carreras arcade estilo retro CRT a toda velocidad.', author: 'Kronbits', genre: 'Sports' },
{ id: '617505', title: 'Protektor', url: 'https://rujogames.itch.io/protektor', coverUrl: '', description: 'Shooter espacial intenso con oleadas y acción directa.', author: 'rujogames', genre: 'Shooter' },
{ id: '449860', title: 'The Moon Looks Lovely Tonight', url: 'https://marcusmaximus.itch.io/moon-lovely', coverUrl: '', description: 'Experiencia interactiva minimalista para el salón.', author: 'MarcusMaximus', genre: 'Interactive' },
{ id: '46685', title: 'Rabbits and Bombs', url: 'https://sirkarpfen.itch.io/rabbits-and-bombs', coverUrl: '', description: 'Arcade rápido de estrategia y bombas para jugar con mando.', author: 'sirkarpfen', genre: 'Strategy' },
{ id: '295349', title: 'I Want More Butterflies', url: 'https://krajzeg.itch.io/i-want-more-butterflies', coverUrl: '', description: 'Relajante arcade de recolección en pantalla grande.', author: 'Jakub Wasilewski', genre: 'Puzzle' }
];

function buildCouchPlayCards(listGrid, list) {
if (!listGrid || !list || !list.length) return;
listGrid.innerHTML = '';
for (var c = 0; c < list.length; c++) {
(function (cg) {
var card = document.createElement('button');
card.type = 'button';
card.className = 'tv-game-card';
card.tabIndex = 0;
card.setAttribute('data-tv-couchplay', cg.id || cg.url);
var coverMarkup = cg.coverUrl
? '<img src="' + escapeHtml(cg.coverUrl) + '" alt="" style="width:100%;height:100%;object-fit:cover;display:block;border-radius:10px;" />'
: '<div style="width:100%;height:100%;display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;font-size:20px;font-weight:900;color:#E9D5FF;background:linear-gradient(135deg,#3B0764,#1E1B4B);">' + escapeHtml(String(cg.title || 'CP').slice(0, 14)) + '</div>';
card.innerHTML =
'<div class="tv-game-card-stage hexgl" style="padding:12px;height:146px;">' +
'<div class="tv-game-badge-row"><span class="tv-game-badge" style="background:#7C3AED;">ITCH.IO · ' + escapeHtml(cg.genre || 'Web') + '</span></div>' +
'<div style="width:100%;height:88px;overflow:hidden;border-radius:10px;background:#090D1F;">' + coverMarkup + '</div>' +
'</div>' +
'<div class="tv-game-card-body">' +
'<div class="tv-game-card-title">' + escapeHtml(cg.title || 'CouchPlay') + '</div>' +
'<div class="tv-game-card-desc">' + escapeHtml(cg.description || ('Por ' + (cg.author || 'Couchplay TV'))) + '</div>' +
'<span class="tv-game-card-cta">Jugar Gratis en TV</span>' +
'</div>';
card.onclick = function () { lastHubFocusedEl = card; openCouchPlayTvGame(cg); };
listGrid.appendChild(card);
})(list[c]);
}
}

function renderCouchPlaySectionInto(container, withUrlLauncher) {
if (!container) return;
var hdr = document.createElement('div');
hdr.className = 'tv-games-hero';
hdr.style.marginTop = '6px';
hdr.style.marginBottom = '16px';
hdr.innerHTML =
'<div>' +
'<div class="tv-game-badge" style="margin-bottom:8px;background:#991B1B;">COUCHPLAY TV · CATÁLOGO LIVE ITCH.IO</div>' +
'<div class="tv-games-hero-title">CouchPlay TV Arcade · Juegos Web del Link (Itch.io)</div>' +
'<div class="tv-games-hero-sub" id="cp-catalog-sub">Juegos web HTML5 de couchplaytv.itch.io listos para jugar directo en tu Smart TV sin descargas.</div>' +
(withUrlLauncher
  ? '<div style="margin-top:12px;display:-webkit-flex;display:flex;-webkit-flex-wrap:wrap;flex-wrap:wrap;-webkit-align-items:center;align-items:center;">' +
      '<input id="cp-custom-url-input" type="url" placeholder="Pega cualquier link de itch.io (ej: https://krajzeg.itch.io/pieces-of-cake)" style="width:420px;max-width:70vw;padding:10px 14px;border-radius:12px;border:2px solid rgba(167,139,250,0.45);background:#090D1F;color:#FFF;font-size:15px;font-weight:700;margin-right:10px;margin-bottom:6px;" />' +
      '<button type="button" id="cp-custom-url-go" class="tv-btn-primary" tabindex="0" style="padding:10px 18px;font-size:15px;font-weight:900;margin-bottom:6px;">🔗 Abrir Link en TV</button>' +
    '</div>'
  : '') +
'</div>';
container.appendChild(hdr);

if (withUrlLauncher) {
  setTimeout(function () {
    var inp = document.getElementById('cp-custom-url-input');
    var go = document.getElementById('cp-custom-url-go');
    if (go && inp) {
      go.onclick = function () {
        var u = String(inp.value || '').trim();
        if (!/^https?:\/\/[a-z0-9.-]*itch\.io\//i.test(u)) {
          u = 'https://krajzeg.itch.io/pieces-of-cake';
        }
        var slug = u.replace(/\/+$/, '').split('/').pop() || 'Juego Itch.io';
        openCouchPlayTvGame({ id: 'custom_' + Date.now(), title: slug, url: u, genre: 'Itch.io Link', author: 'Enlace Directo' });
      };
    }
  }, 0);
}

var cpGrid = document.createElement('div');
cpGrid.className = 'tv-games-grid';
cpGrid.id = 'tv-couchplay-grid';
container.appendChild(cpGrid);

var initialList = (window.__COUCHPLAY_CACHE__ && window.__COUCHPLAY_CACHE__.length)
  ? window.__COUCHPLAY_CACHE__
  : COUCHPLAY_INSTANT_CATALOG;
buildCouchPlayCards(cpGrid, initialList);

if (window.__COUCHPLAY_CACHE__ && window.__COUCHPLAY_CACHE__.length) {
  var subCached = document.getElementById('cp-catalog-sub');
  if (subCached) subCached.textContent = window.__COUCHPLAY_CACHE__.length + ' juegos web de couchplaytv.itch.io listos para jugar con mando o gamepad.';
  return;
}

var xhr = new XMLHttpRequest();
xhr.open('GET', getCouchPlayApiOrigin() + '/api/games/couchplay', true);
xhr.timeout = 10000;
xhr.onreadystatechange = function () {
if (xhr.readyState !== 4) return;
try {
if (xhr.status >= 200 && xhr.status < 300) {
var payload = JSON.parse(xhr.responseText);
if (payload && payload.games && payload.games.length) {
window.__COUCHPLAY_CACHE__ = payload.games;
var subEl = document.getElementById('cp-catalog-sub');
if (subEl) subEl.textContent = payload.games.length + ' juegos web cargados directo de couchplaytv.itch.io (' + (payload.source || 'live') + ').';
buildCouchPlayCards(cpGrid, payload.games);
return;
}
}
} catch (err) {}
};
xhr.send(null);
}

function renderCouchPlayHubInto(container) {
if (!container) return;
container.innerHTML = '';
renderCouchPlaySectionInto(container, true);
}
window.renderCouchPlayHubInto = renderCouchPlayHubInto;

function openCouchPlayTvGame(gameObj) {
closeTvGame();
if (typeof unlockAudio === 'function') unlockAudio();
var scr = document.getElementById('tv-games-screen');
if (!scr || !gameObj) return;
TV_GAME_ACTIVE = 'couchplay';
scr.style.display = '-webkit-flex';
scr.style.display = 'flex';
if (typeof window.startCouchPlayGame === 'function') {
window.startCouchPlayGame(scr, gameObj);
}
}
window.openCouchPlayTvGame = openCouchPlayTvGame;
function openTvGame(gameId) {
closeTvGame();
if (typeof unlockAudio === 'function') unlockAudio();
var scr = document.getElementById('tv-games-screen');
if (!scr) return;
TV_GAME_ACTIVE = gameId;
scr.style.display = '-webkit-flex';
scr.style.display = 'flex';
if (gameId === 'magiccam' && typeof window.startMagicCamPartyGame === 'function') {
window.startMagicCamPartyGame(scr); return;
}
if (gameId === 'flemishkids' && typeof window.startFlemishGame === 'function') {
window.startFlemishGame(scr); return;
}
if (gameId === 'superkart') {
var fnKart = window.startSuperKartGame || window.startKidsKartGame;
if (typeof fnKart === 'function') { fnKart(scr); return; }
}
if (gameId === 'dinojump') {
var fnDino = window.startDinoJumpGame || window.startKidsDinoGame;
if (typeof fnDino === 'function') { fnDino(scr); return; }
}
if (gameId === 'oceanquest') {
var fnOcean = window.startOceanQuestGame || window.startKidsOceanGame;
if (typeof fnOcean === 'function') { fnOcean(scr); return; }
}
if (gameId === 'spacehero') {
var fnSpace = window.startSpaceHeroGame || window.startKidsSpaceGame;
if (typeof fnSpace === 'function') { fnSpace(scr); return; }
}
if (gameId === 'farmmatch') {
var fnMem = window.startFarmMatchGame || window.startKidsMemoryGame;
if (typeof fnMem === 'function') { fnMem(scr); return; }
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
scr.innerHTML =
'<div style="position:absolute;top:0;left:0;right:0;bottom:0;display:-webkit-flex;display:flex;-webkit-flex-direction:column;flex-direction:column;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;background:#090D1F;color:#FFF;padding:40px;text-align:center;">' +
'<div style="font-size:40px;font-weight:900;margin-bottom:14px;">Actualizando juego en tu TV...</div>' +
'<div style="font-size:20px;color:#CBD5E1;margin-bottom:28px;">Pulsa Actualizar para cargar la última versión OTA sin reinstalar.</div>' +
'<button type="button" class="tv-btn-primary" id="tv-game-reload-ota" tabindex="0" style="font-size:22px;padding:16px 32px;margin-bottom:12px;">↻ Actualizar App ahora</button>' +
'<button type="button" class="tv-btn" id="tv-game-back-err" tabindex="0" style="font-size:20px;padding:14px 28px;">Volver</button>' +
'</div>';
var bR = document.getElementById('tv-game-reload-ota');
var bE = document.getElementById('tv-game-back-err');
if (bR) { bR.onclick = function () { window.location.reload(true); }; bR.focus(); }
if (bE) { bE.onclick = function () { closeTvGame(); }; }
}
window.openTvGame = openTvGame;
