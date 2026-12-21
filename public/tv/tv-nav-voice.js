// ===================================================================
// ROW-AWARE SPATIAL 10-FOOT D-PAD, MINI-GUIDE & TIZEN REMOTE (ES5)
// ===================================================================
function getFocusableRoot() {
  var help = document.querySelector('.tv-remote-help-modal');
  if (help && help.style.display === 'flex') return help;
  var movie = document.getElementById('tv-movie-details');
  if (movie) return movie;
  var details = document.getElementById('tv-game-details');
  if (details && details.getBoundingClientRect().width > 0) return details;
  if (typeof window.isTvAirCastActive === 'function' && window.isTvAirCastActive()) {
    var acOverlay = document.getElementById('tv-aircast-overlay');
    if (acOverlay) return acOverlay;
  }
  if (typeof window.isTvGameActive === 'function' && window.isTvGameActive()) {
    var gs = document.getElementById('tv-games-screen');
    if (gs) return gs;
  }
  if (voiceModal && voiceModal.style.display === 'block') return voiceModal;
  if (seriesModal && seriesModal.style.display === 'block') return seriesModal;
  if (typeof matchModal !== 'undefined' && matchModal && matchModal.style.display === 'block') return matchModal;
  if (fsPromptBanner && fsPromptBanner.style.display === 'block') return fsPromptBanner;
  if (activeScreen === 'player' && typeof window.isTvMultiActive === 'function' && window.isTvMultiActive()) {
    var mw = document.getElementById('tv-multi-wrap');
    if (mw) return mw;
  }
  if (activeScreen === 'player' && isMiniGuideOpen && miniGuideDrawer) return miniGuideDrawer;
  if (activeScreen === 'player' && standbyOverlay && window.getComputedStyle(standbyOverlay).display !== 'none') return standbyOverlay;
  if (activeScreen === 'player') return playerScreen;
  if (activeScreen === 'pairing') return pairingScreen;
  return hubScreen;
}

var tvFocusCacheRoot = null;
var tvFocusCacheTs = 0;
var tvFocusCacheList = null;

function invalidateTvFocusCache() {
  tvFocusCacheList = null;
  tvFocusCacheTs = 0;
}
window.invalidateTvFocusCache = invalidateTvFocusCache;

function isTvFocusTargetVisible(el, root) {
  var node = el;
  while (node && node.nodeType === 1) {
    if (node.hidden || node.getAttribute('aria-hidden') === 'true' || node.getAttribute('inert') !== null) return false;
    var style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || parseFloat(style.opacity) === 0) return false;
    if (node === root) break;
    node = node.parentElement;
  }
  return true;
}
document.addEventListener('scroll', invalidateTvFocusCache, true);
window.addEventListener('resize', invalidateTvFocusCache);

function getVisibleFocusables() {
  var root = getFocusableRoot();
  if (!root) return [];
  var now = Date.now();
  if (tvFocusCacheList && tvFocusCacheRoot === root && now - tvFocusCacheTs < 65) {
    return tvFocusCacheList;
  }
  var all = root.querySelectorAll('button, input, a[href], [tabindex="0"]');
  var out = [];
  for (var i = 0; i < all.length; i++) {
    var el = all[i];
    if (el.disabled || el.getAttribute('aria-disabled') === 'true' || el.tabIndex < 0) continue;
    if (!isTvFocusTargetVisible(el, root)) continue;
    var rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    out.push({ el: el, rect: rect });
  }
  tvFocusCacheRoot = root;
  tvFocusCacheTs = now;
  tvFocusCacheList = out;
  return out;
}

function ensureFocusVisibleInContainer(el, chosenRect) {
  if (!el) return;
  try {
    // Batch all geometry reads before any scroll writes to prevent layout thrashing
    var eRect = chosenRect || el.getBoundingClientRect();
    var railParent = null;
    var pRect = null;
    var parent = el.parentNode;
    while (parent && parent !== document.body) {
      var cls = typeof parent.className === 'string' ? parent.className : '';
      if (cls && /(?:^|\s)tv-rail(?:\s|$)/.test(cls)) {
        railParent = parent;
        pRect = parent.getBoundingClientRect();
        break;
      }
      parent = parent.parentNode;
    }
    var inHubDynamic = Boolean(hubScrollBody && hubDynamicContent && hubDynamicContent.contains(el));
    var sRect = inHubDynamic ? hubScrollBody.getBoundingClientRect() : null;

    var didScroll = false;
    if (railParent && pRect) {
      if (eRect.right > pRect.right - 28 || eRect.left < pRect.left + 28) {
        railParent.scrollLeft += (eRect.left + eRect.width / 2) - (pRect.left + pRect.width / 2);
        didScroll = true;
      }
    }
    if (inHubDynamic && sRect) {
      if (eRect.bottom > sRect.bottom - 28) {
        hubScrollBody.scrollTop += (eRect.bottom - sRect.bottom) + 44;
        didScroll = true;
      } else if (eRect.top < sRect.top + 20) {
        hubScrollBody.scrollTop -= (sRect.top - eRect.top) + 36;
        didScroll = true;
      }
    } else if (el.scrollIntoView) {
      try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (scrollError) { el.scrollIntoView(false); }
      didScroll = true;
    }
    if (didScroll) invalidateTvFocusCache();
  } catch (e) {}
}

// The menu uses the filtered focus list, never raw hidden DOM buttons.
function tvNextMenuEntry(entries, active, dir) {
  for (var i = 0; i < entries.length; i++) {
    if (entries[i] === active) return entries[i + (dir === 'down' ? 1 : -1)] || null;
  }
  return null;
}
var tvLastContentFocus = Object.create(null);
var tvHubRepeatAt = 0;
function tvHubFocusKey(el) {
  return el.getAttribute('data-tv-focus-key') || el.id || '';
}
document.addEventListener('focusin', function(e) {
  if (typeof activeHubTab !== 'undefined' && hubDynamicContent && hubDynamicContent.contains(e.target)) {
    var key = tvHubFocusKey(e.target);
    if (key) tvLastContentFocus[activeHubTab] = key;
  }
});
function moveFocusDirection(dir) {
  var list = getVisibleFocusables();
  if (!list.length) return;
  var active = document.activeElement;
  var inHub = getFocusableRoot() === hubScreen;
  var inContent = inHub && hubDynamicContent && hubDynamicContent.contains(active);
  var activeRect = null;
  for (var i = 0; i < list.length; i++) {
    if (list[i].el === active) {
      activeRect = list[i].rect;
      break;
    }
  }
  if (!activeRect) {
    list[0].el.focus();
    ensureFocusVisibleInContainer(list[0].el, list[0].rect);
    return;
  }

  // Match the remote boundary to the actual desktop TV sidebar or compact horizontal menu.
  if (inHub && hubDynamicContent) {
    var topRailEl = document.getElementById('tv-side-rail');
    var firstContent = null;
    var activeTab = null;
    for (var n = 0; n < list.length; n++) {
      var element = list[n].el;
      if (!firstContent && hubDynamicContent.contains(element)) firstContent = list[n];
      if (element.getAttribute('aria-current') === 'page' && topRailEl && topRailEl.contains(element)) activeTab = list[n];
    }
    var boundaryTarget = null;
    if (dir === 'right' && topRailEl && topRailEl.contains(active)) {
      if (!firstContent) return; // Stay in the rail while the destination is loading.
      var remembered = tvLastContentFocus[activeHubTab];
      boundaryTarget = firstContent;
      if (remembered) for (var ri = 0; ri < list.length; ri++) {
        if (hubDynamicContent.contains(list[ri].el) && tvHubFocusKey(list[ri].el) === remembered) { boundaryTarget = list[ri]; break; }
      }
    }
    if (dir === 'left' && firstContent && active === firstContent.el) boundaryTarget = activeTab || document.getElementById('btn-stage-search');
    if (boundaryTarget && boundaryTarget.el) {
      boundaryTarget.el.focus();
      ensureFocusVisibleInContainer(boundaryTarget.el, boundaryTarget.rect);
      return;
    } else if (boundaryTarget && boundaryTarget.focus) {
      boundaryTarget.focus();
      ensureFocusVisibleInContainer(boundaryTarget);
      return;
    }
  }

  // Menus are fixed, not horizontally scrolling strips. Vertical movement stays in the menu.
  var menu = document.getElementById('hub-nav-tabs');
  if (inHub && menu && menu.contains(active) && (dir === 'up' || dir === 'down')) {
    var entries = [];
    for (var mi = 0; mi < list.length; mi++) if (menu.contains(list[mi].el)) entries.push(list[mi].el);
    var next = tvNextMenuEntry(entries, active, dir);
    if (next) { next.focus(); ensureFocusVisibleInContainer(next); return; }
    if (dir === 'up') return;
  }
  var cx = activeRect.left + activeRect.width / 2;
  var cy = activeRect.top + activeRect.height / 2;
  var isHorizontal = dir === 'left' || dir === 'right';
  var bestSameBand = null;
  var bestSameBandScore = Infinity;
  var bestAny = null;
  var bestAnyScore = Infinity;

  for (var j = 0; j < list.length; j++) {
    var cand = list[j];
    if (cand.el === active) continue;
    if (inContent && !hubDynamicContent.contains(cand.el)) continue;
    var r = cand.rect;
    var tx = r.left + r.width / 2;
    var ty = r.top + r.height / 2;
    var dx = tx - cx;
    var dy = ty - cy;

    var valid = false;
    var primary = 0;
    var secondary = 0;
    if (dir === 'left' && dx < -6) {
      valid = true;
      primary = -dx;
      secondary = Math.abs(dy) * 2.8;
    } else if (dir === 'right' && dx > 6) {
      valid = true;
      primary = dx;
      secondary = Math.abs(dy) * 2.8;
    } else if (dir === 'up' && dy < -6) {
      valid = true;
      primary = -dy;
      secondary = Math.abs(dx) * 1.4;
    } else if (dir === 'down' && dy > 6) {
      valid = true;
      primary = dy;
      secondary = Math.abs(dx) * 1.4;
    }
    if (!valid) continue;
    // Keep a press within the row. For vertical travel prefer the nearest
    // row, then the column, regardless of differing poster widths.
    if (inContent) {
      var overlap = Math.min(activeRect.bottom, r.bottom) - Math.max(activeRect.top, r.top);
      var sameRow = overlap > Math.min(activeRect.height, r.height) * 0.45;
      if (isHorizontal !== sameRow) continue;
      if (!isHorizontal) {
        primary = Math.max(0, -overlap);
        secondary = Math.abs(dx) * 0.24;
      }
    }

    var score = primary + secondary;
    if (isHorizontal && (inContent || Math.abs(dy) < Math.max(activeRect.height, r.height) * 0.75)) {
      if (score < bestSameBandScore) {
        bestSameBandScore = score;
        bestSameBand = cand;
      }
    }
    if (score < bestAnyScore) {
      bestAnyScore = score;
      bestAny = cand;
    }
  }

  if (inContent && (dir === 'left' || dir === 'right') && !bestSameBand) {
    var shelf = active.parentNode;
    if (shelf && shelf.getAttribute && shelf.getAttribute('data-tv-paged-shelf') === 'true' && typeof shelf.tvMovePage === 'function' && shelf.tvMovePage(dir === 'right' ? 1 : -1)) return;
    if (dir === 'left') {
      var selectedRail = document.querySelector('#hub-nav-tabs [aria-current="page"]');
      if (selectedRail && selectedRail.focus) { selectedRail.focus(); return; }
    }
  }
  var chosen = bestSameBand || bestAny;
  if (chosen) {
    chosen.el.focus();
    ensureFocusVisibleInContainer(chosen.el, chosen.rect);
  }
}

// ===================================================================
// UI WIRE-UP & SMART TV VOICE ASSISTANT (ES5)
// ===================================================================
var tabBtns = document.querySelectorAll('#hub-nav-tabs .hub-tab-btn');
var btnStageSearch = document.getElementById('btn-stage-search');
for (var t = 0; t < tabBtns.length; t++) {
  (function (tb) {
    tb.onclick = function () {
      selectHubTabProgrammatic(tb.getAttribute('data-tab') || 'home');
    };
  })(tabBtns[t]);
}
if (btnStageSearch) {
  btnStageSearch.onclick = function () {
    if (activeHubTab && activeHubTab !== 'search') {
      window.__riffanLastHubTab = activeHubTab;
    }
    if (typeof selectHubTabProgrammatic === 'function') {
      selectHubTabProgrammatic('search');
    } else {
      activeHubTab = 'search';
      if (hubScrollBody) hubScrollBody.scrollTop = 0;
      renderHubContent();
    }
    setTimeout(function () {
      var sInput = document.getElementById('tv-search-input');
      if (sInput && sInput.focus) sInput.focus();
    }, 30);
  };
}

var mgFilterBtns = document.querySelectorAll('#mg-filter-row .mg-filter-btn');
for (var mgi = 0; mgi < mgFilterBtns.length; mgi++) {
  (function (fb) {
    fb.onclick = function () {
      for (var k = 0; k < mgFilterBtns.length; k++) {
        mgFilterBtns[k].className = 'mg-filter-btn';
      }
      fb.className = 'mg-filter-btn active';
      activeMiniGuideFilter = fb.getAttribute('data-mg-filter') || 'es_tdt';
      renderMiniGuideList();
    };
  })(mgFilterBtns[mgi]);
}

var langBtns = document.querySelectorAll('#sm-lang-row .series-pill-btn');
for (var l = 0; l < langBtns.length; l++) {
  (function (lb) {
    lb.onclick = function () {
      for (var k = 0; k < langBtns.length; k++) {
        langBtns[k].className = 'series-pill-btn';
      }
      lb.className = 'series-pill-btn active';
      activeSeriesLang = lb.getAttribute('data-lang') || 'ES';
      showToast(tvT('langChosen') + activeSeriesLang);
    };
  })(langBtns[l]);
}

function cycleTvLanguage() {
  var nextL = isVidaaDevice ? (activeTvLang === 'zh' ? 'en' : 'zh') : (activeTvLang === 'es' ? 'ca' : (activeTvLang === 'ca' ? 'en' : 'es'));
  applyTvLanguage(nextL);
  showToast(tvT('langToast'));
  loadTvCatalog();
}
var btnHubLang = document.getElementById('btn-hub-lang');
if (btnHubLang) btnHubLang.onclick = cycleTvLanguage;
var btnPairingLang = document.getElementById('btn-pairing-lang');
if (btnPairingLang) btnPairingLang.onclick = cycleTvLanguage;

document.getElementById('btn-close-series-modal').onclick = function () {
  seriesModal.style.display = 'none';
  if (lastHubFocusedEl && lastHubFocusedEl.focus) {
    setTimeout(function () { lastHubFocusedEl.focus(); }, 30);
  }
};

var tvVoicePrevItems = [];
var tvVoiceReplyEl = document.getElementById('tv-voice-reply');
var tvVoiceInputEl = document.getElementById('tv-voice-input');
var tvVoiceResultsEl = document.getElementById('tv-voice-results');
var tvVoiceBtn = document.getElementById('btn-hub-voice');
var tvVoiceMicBtn = document.getElementById('btn-tv-voice-mic');

function speakTvText(txt) {
  try {
    if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
      window.speechSynthesis.cancel();
      var u = new window.SpeechSynthesisUtterance(txt);
      u.lang = activeTvLang === 'ca' ? 'ca-ES' : (activeTvLang === 'en' ? 'en-US' : 'es-ES');
      window.speechSynthesis.speak(u);
    }
  } catch (e) {}
}

function playTvVoiceCandidate(item) {
  if (!item) return;
  if (voiceModal) voiceModal.style.display = 'none';
  unlockAudio();
  if (item.kind === 'channel' && item.channel) {
    playTdtChannelOnTv(item.channel, 0);
  } else if (item.kind === 'series' && item.media) {
    openSeriesModalOnTv(item.media);
  } else if (item.media) {
    playMovieOnTv(item.media);
  }
}

function submitTvVoiceQuery(qStr) {
  var cleanQ = String(qStr || '').replace(/^\s+|\s+$/g, '');
  if (!cleanQ) return;
  if (tvVoiceReplyEl) tvVoiceReplyEl.textContent = 'Buscando "' + cleanQ + '"...';
  xhrJson(
    'POST',
    '/api/ai/voice-assistant',
    { query: cleanQ, userName: 'Smart TV', lang: activeTvLang, previousItems: tvVoicePrevItems },
    function (err, data) {
      if (err || !data) {
        if (tvVoiceReplyEl) tvVoiceReplyEl.textContent = 'No pude conectar con el asistente.';
        return;
      }
      var replyTxt = data.spokenReply || 'Aquí tienes las opciones.';
      if (tvVoiceReplyEl) tvVoiceReplyEl.textContent = replyTxt;
      speakTvText(replyTxt);
      var list = Array.isArray(data.items) ? data.items : [];
      tvVoicePrevItems = list;
      if (data.autoPlay && list.length > 0) {
        setTimeout(function () { playTvVoiceCandidate(list[0]); }, 450);
        return;
      }
      if (tvVoiceResultsEl) {
        tvVoiceResultsEl.innerHTML = '';
        for (var vi = 0; vi < list.length; vi++) {
          (function (vItem) {
            var cardEl = vItem.kind === 'channel' && vItem.channel
              ? buildCardButton(vItem.channel, 'tdt')
              : buildCardButton(vItem.media || { title: vItem.title, poster: vItem.imageUrl, mediaType: vItem.kind === 'series' ? 'tv' : 'movie' }, 'media');
            cardEl.onclick = function () { playTvVoiceCandidate(vItem); };
            tvVoiceResultsEl.appendChild(cardEl);
          })(list[vi]);
        }
        setTimeout(function () {
          var firstRes = tvVoiceResultsEl.querySelector('.tv-card');
          if (firstRes && firstRes.focus) firstRes.focus();
        }, 40);
      }
    }
  );
}

function startTvVoiceRecognition() {
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    if (tvVoiceInputEl && tvVoiceInputEl.focus) tvVoiceInputEl.focus();
    showToast('Escribe tu petición o elige una sugerencia');
    return;
  }
  try {
    var rec = new SR();
    rec.lang = activeTvLang === 'ca' ? 'ca-ES' : (activeTvLang === 'en' ? 'en-US' : 'es-ES');
    rec.interimResults = false;
    if (tvVoiceMicBtn) tvVoiceMicBtn.textContent = 'Escuchando...';
    rec.onresult = function (ev) {
      if (ev.results && ev.results[0] && ev.results[0][0]) {
        var heard = ev.results[0][0].transcript;
        if (tvVoiceInputEl) tvVoiceInputEl.value = heard;
        submitTvVoiceQuery(heard);
      }
    };
    rec.onend = function () {
      if (tvVoiceMicBtn) tvVoiceMicBtn.textContent = 'Hablar';
    };
    rec.onerror = function () {
      if (tvVoiceMicBtn) tvVoiceMicBtn.textContent = 'Hablar';
    };
    rec.start();
  } catch (e) {}
}

if (tvVoiceBtn) {
  tvVoiceBtn.onclick = function () {
    lastHubFocusedEl = tvVoiceBtn;
    if (voiceModal) voiceModal.style.display = 'block';
    if (tvVoiceResultsEl) tvVoiceResultsEl.innerHTML = '';
    tvVoicePrevItems = [];
    var greet = '¡Hola! ¿Qué canal o película quieres ver?';
    if (tvVoiceReplyEl) tvVoiceReplyEl.textContent = greet;
    speakTvText(greet);
    setTimeout(function () {
      if (tvVoiceMicBtn && tvVoiceMicBtn.focus) tvVoiceMicBtn.focus();
    }, 40);
  };
}
var btnCloseVoice = document.getElementById('btn-close-voice-modal');
if (btnCloseVoice) {
  btnCloseVoice.onclick = function () {
    if (voiceModal) voiceModal.style.display = 'none';
    if (lastHubFocusedEl && lastHubFocusedEl.focus) lastHubFocusedEl.focus();
  };
}
if (tvVoiceMicBtn) tvVoiceMicBtn.onclick = startTvVoiceRecognition;
var tvVoiceFormEl = document.getElementById('tv-voice-form');
if (tvVoiceFormEl) {
  tvVoiceFormEl.onsubmit = function (ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    if (tvVoiceInputEl) submitTvVoiceQuery(tvVoiceInputEl.value);
    return false;
  };
}
var vChips = document.querySelectorAll('.tv-voice-chip');
for (var vc = 0; vc < vChips.length; vc++) {
  (function (vcEl) {
    vcEl.onclick = function () {
      var q = vcEl.getAttribute('data-vq');
      if (tvVoiceInputEl) tvVoiceInputEl.value = q;
      submitTvVoiceQuery(q);
    };
  })(vChips[vc]);
}

document.getElementById('btn-go-pairing').onclick = function () {
  lastHubFocusedEl = document.getElementById('btn-go-pairing');
  switchTvScreen('pairing');
};
var btnStagePairShortcut = document.getElementById('btn-stage-pair-shortcut');
if (btnStagePairShortcut) {
  btnStagePairShortcut.onclick = function () {
    lastHubFocusedEl = btnStagePairShortcut;
    switchTvScreen('pairing');
  };
}
if (btnCheckTvUpdate) {
  btnCheckTvUpdate.onclick = function () {
    if (typeof forceHardTvAppUpdate === 'function') forceHardTvAppUpdate();
    else runTvVersionCheck(true);
  };
}
if (tvAutoUpdatePill) {
  tvAutoUpdatePill.onclick = function () {
    if (typeof forceHardTvAppUpdate === 'function') forceHardTvAppUpdate();
    else runTvVersionCheck(true);
  };
}
var btnTvForceUpdate = document.getElementById('btn-tv-force-update');
if (btnTvForceUpdate) {
  btnTvForceUpdate.onclick = function () {
    if (typeof forceHardTvAppUpdate === 'function') forceHardTvAppUpdate();
    else runTvVersionCheck(true);
  };
}
var btnHubForceUpdate = document.getElementById('btn-hub-force-update');
if (btnHubForceUpdate) {
  btnHubForceUpdate.onclick = function () {
    if (typeof forceHardTvAppUpdate === 'function') forceHardTvAppUpdate();
    else runTvVersionCheck(true);
  };
}
document.getElementById('btn-back-to-hub').onclick = function () {
  switchTvScreen('hub');
};
document.getElementById('btn-hub-fs').onclick = function () {
  unlockAudio();
  requestTvFullscreen(false);
};
document.getElementById('btn-unlock-audio').onclick = function () {
  unlockAudio();
  if (!isBrowserInFullscreen()) requestTvFullscreen(false);
};
document.getElementById('btn-unmute-now').onclick = function () {
  unlockAudio();
};
document.getElementById('btn-pairing-fs').onclick = function () {
  unlockAudio();
  requestTvFullscreen(false);
};
document.getElementById('btn-dock-fs').onclick = function () {
  unlockAudio();
  requestTvFullscreen(false);
};
if (btnConfirmRemoteFs) {
  btnConfirmRemoteFs.onclick = function () {
    if (fsPromptBanner) fsPromptBanner.style.display = 'none';
    unlockAudio();
    requestTvFullscreen(false);
  };
}
document.getElementById('btn-dock-aspect').onclick = cycleVideoAspect;
var btnDockHealth = document.getElementById('btn-dock-health');
if(btnDockHealth) btnDockHealth.onclick = function(){ if(typeof showTvPlaybackHealth==='function') showTvPlaybackHealth(); };
var btnDockHdr = document.getElementById('btn-dock-hdr');
if (btnDockHdr) {
  btnDockHdr.onclick = function () {
    if (typeof cycleTvHdrPreset === 'function') cycleTvHdrPreset();
  };
}
if (btnStandbyRetry) {
  btnStandbyRetry.onclick = function () {
    autoFailoverLock = false;
    if (activeLiveChannel && activeLiveChannel.id && typeof clearTvChannelBadTracks === 'function') {
      clearTvChannelBadTracks(activeLiveChannel.id);
    }
    if (typeof retryTvVodRequest === 'function' && retryTvVodRequest()) return;
    if (activeLiveChannel && isLocalPlayback) {
      activeLiveFailedTrackIdxs = {};
      activeLiveFailedHostKeys = {};
      playTdtChannelOnTv(activeLiveChannel, 0, false);
      return;
    }
    triggerPlaybackFailover('Manual retry');
  };
}
if (btnDockGuide) {
  btnDockGuide.onclick = function () {
    openMiniGuideDrawer();
  };
}
var btnCloseMiniGuide = document.getElementById('btn-close-miniguide');
if (btnCloseMiniGuide) {
  btnCloseMiniGuide.onclick = function () {
    closeMiniGuideDrawer();
  };
}
if (btnDockChPrev) {
  btnDockChPrev.onclick = function () { zapLiveChannel(-1); };
}
if (btnDockChNext) {
  btnDockChNext.onclick = function () { zapLiveChannel(1); };
}
document.getElementById('btn-dock-rew').onclick = function () {
  if (!currentIsLive && (currentMode === 'hls' || currentMode === 'direct')) {
    videoEl.currentTime = Math.max(0, (videoEl.currentTime || 0) - 15);
    showToast('-15s');
  } else if (!currentIsLive && currentMode === 'youtube' && ytPlayer && ytPlayer.getCurrentTime) {
    ytPlayer.seekTo(Math.max(0, ytPlayer.getCurrentTime() - 15), true);
    showToast('-15s');
  }
};
document.getElementById('btn-dock-ff').onclick = function () {
  if (!currentIsLive && (currentMode === 'hls' || currentMode === 'direct')) {
    videoEl.currentTime = (videoEl.currentTime || 0) + 15;
    showToast('+15s');
  } else if (!currentIsLive && currentMode === 'youtube' && ytPlayer && ytPlayer.getCurrentTime) {
    ytPlayer.seekTo(ytPlayer.getCurrentTime() + 15, true);
    showToast('+15s');
  }
};
if (btnDockAudio) {
  btnDockAudio.onclick = function () {
    if (!localTracks || localTracks.length < 2) return;
    var nextIdx = (localTrackIdx + 1) % localTracks.length;
    if (activeLiveChannel) {
      showToast(tvT('changingSignal'));
      playTdtChannelOnTv(activeLiveChannel, nextIdx);
    } else {
      var resumeT = !currentIsLive && videoEl.currentTime > 2 ? videoEl.currentTime : 0;
      showToast(tvT('changingTrack'));
      switchToLocalTrack(nextIdx, resumeT);
    }
  };
}
document.getElementById('btn-dock-voldown').onclick = function () { handleRemoteCommand('vol_down'); };
document.getElementById('btn-dock-volup').onclick = function () { handleRemoteCommand('vol_up'); };
document.getElementById('btn-dock-mute').onclick = function () { handleRemoteCommand('toggle_mute'); };
document.getElementById('btn-new-code').onclick = function () { requestPairingCode(true); };
document.getElementById('btn-web-mode').onclick = function () { window.location.href = '/?web=1'; };
document.getElementById('btn-standby-exit').onclick = exitPlayerToHubOrPairing;
document.getElementById('btn-hud-exit').onclick = exitPlayerToHubOrPairing;
document.getElementById('btn-hud-reload').onclick = function () { handleRemoteCommand('reload_tv'); };
document.getElementById('btn-hud-playpause').onclick = function () {
  unlockAudio();
  if (currentMode === 'hls' || currentMode === 'direct') {
    if (videoEl.paused) { tvSetUserPlaybackIntent(true); videoEl.play(); }
    else { tvSetUserPlaybackIntent(false); videoEl.pause(); }
    syncPlayPauseButton();
  } else if (currentMode === 'youtube' && ytPlayer) {
    var st = ytPlayer.getPlayerState ? ytPlayer.getPlayerState() : -1;
    if (st === 1) ytPlayer.pauseVideo();
    else ytPlayer.playVideo();
  }
};

document.getElementById('direct-room-form').onsubmit = function (e) {
  if (e && e.preventDefault) e.preventDefault();
  var raw = document.getElementById('direct-room-input').value || '';
  var clean = raw.replace(/[^a-zA-Z0-9-_]/g, '').toLowerCase();
  if (!clean) return false;
  unlockAudio();
  enterRoomReceiver(clean, tvT('roomPrefix') + clean.toUpperCase(), '', tvT('tvRemoteLabel'));
  return false;
};

document.addEventListener('fullscreenchange', syncFullscreenButtons);
document.addEventListener('webkitfullscreenchange', syncFullscreenButtons);
var lastTvMouseMoveAt = 0;
document.addEventListener('mousemove', function () {
  if (activeScreen !== 'player' || isMiniGuideOpen) return;
  var nowMs = Date.now();
  if (nowMs - lastTvMouseMoveAt < 250) return;
  lastTvMouseMoveAt = nowMs;
  revealHud();
});
document.addEventListener('click', function () {
  if (activeScreen === 'player' && !isMiniGuideOpen) revealHud();
});

document.addEventListener('keydown', function (e) {
  if (typeof window.isTvGameActive === 'function' && window.isTvGameActive()) {
    if (typeof window.handleTvGameKeyDown === 'function' && window.handleTvGameKeyDown(e)) {
      return;
    }
  }
  var code = e.keyCode || e.which;
  if (/VIDAA/i.test(navigator.userAgent || '') || /[?&]platform=vidaa(?:&|$)/i.test(location.search)) {
    if (e.key === 'GoBack' || e.key === 'BrowserBack' || e.key === 'Back' || code === 166) code = 461;
  }
  if (typeof window.isTvAirCastActive === 'function' && window.isTvAirCastActive()) {
    if (typeof window.handleTvAirCastKey === 'function' && window.handleTvAirCastKey(code, e)) {
      return;
    }
  }
  var keyName = e.key || '';
  if (document.getElementById('tv-game-details') && (code === 27 || code === 8 || code === 4 || code === 10009 || code === 461)) { if (e.preventDefault) e.preventDefault(); window.closeTvGameDetails(); return; }
  var activeEl = document.activeElement;
  var targetTag = activeEl && activeEl.tagName ? String(activeEl.tagName).toUpperCase() : '';

  if (activeScreen === 'hub' && targetTag !== 'INPUT' && getFocusableRoot() === hubScreen &&
      ((code >= 37 && code <= 40) || code === 13 || code === 10009)) {
    var pressTime = Date.now();
    if (e.repeat && (code === 13 || code === 10009 || pressTime - tvHubRepeatAt < 105)) {
      if (e.preventDefault) e.preventDefault();
      return;
    }
    tvHubRepeatAt = pressTime;
  }

  // Broadcast Remote & Keyboard Guide (? or H outside inputs/modals) + Dedicated Search key (/ or Search)
  if (!document.getElementById('tv-game-details') && !document.getElementById('tv-movie-details') && targetTag !== 'INPUT' && (!voiceModal || voiceModal.style.display !== 'block') && (!seriesModal || seriesModal.style.display !== 'block') && (typeof matchModal === 'undefined' || !matchModal || matchModal.style.display !== 'block')) {
    if (activeScreen === 'hub' && (keyName === '/' || keyName === 'Search' || keyName === 'BrowserSearch')) {
      if (e.preventDefault) e.preventDefault();
      if (btnStageSearch && btnStageSearch.click) btnStageSearch.click();
      return;
    }
    if (keyName === '?' || ((keyName === 'h' || keyName === 'H') && !e.ctrlKey && !e.metaKey && !e.altKey)) {
      if (e.preventDefault) e.preventDefault();
      if (typeof toggleTvRemoteHelpModal === 'function') toggleTvRemoteHelpModal();
      return;
    }
  }

  // 0-9 remote numeric dial zapping (when not typing inside an INPUT)
  if (!document.getElementById('tv-game-details') && !document.getElementById('tv-movie-details') && targetTag !== 'INPUT' && (!voiceModal || voiceModal.style.display !== 'block') && (!seriesModal || seriesModal.style.display !== 'block') && (typeof matchModal === 'undefined' || !matchModal || matchModal.style.display !== 'block')) {
    if (code >= 48 && code <= 57) {
      if (e.preventDefault) e.preventDefault();
      handleDialDigit(String(code - 48));
      return;
    }
    if (code >= 96 && code <= 105) {
      if (e.preventDefault) e.preventDefault();
      handleDialDigit(String(code - 96));
      return;
    }
  }

  if (keyName === 'ChannelUp' || code === 166 || code === 427) {
    if (activeScreen === 'player' && activeLiveChannel) {
      if (e.preventDefault) e.preventDefault();
      zapLiveChannel(1);
      return;
    }
  }
  if (keyName === 'ChannelDown' || code === 167 || code === 428) {
    if (activeScreen === 'player' && activeLiveChannel) {
      if (e.preventDefault) e.preventDefault();
      zapLiveChannel(-1);
      return;
    }
  }

  if (activeScreen === 'player' && typeof window.isTvMultiActive === 'function' && window.isTvMultiActive()) {
    // Allow D-pad navigation cleanly inside #tv-multi-grid and #tv-multi-bar
  } else if (activeScreen === 'player' && !isMiniGuideOpen && currentMode !== 'idle' && !isHudVisible() && standbyOverlay.style.display === 'none') {
    if (code === 23 || code === 66 || code === 13 || code === 32) {
      if (e.preventDefault) e.preventDefault();
      revealHud();
      if (btnPlayPause && btnPlayPause.focus) btnPlayPause.focus();
      return;
    }
    if ((code === 37 || code === 21) && activeLiveChannel) {
      if (e.preventDefault) e.preventDefault();
      openMiniGuideDrawer();
      return;
    }
    if ((code === 38 || code === 19) && activeLiveChannel && keyName !== 'MediaPause') {
      if (e.preventDefault) e.preventDefault();
      zapLiveChannel(-1);
      return;
    }
    if ((code === 40 || code === 20) && activeLiveChannel) {
      if (e.preventDefault) e.preventDefault();
      zapLiveChannel(1);
      return;
    }
    if (code === 37 || code === 21 || code === 39 || code === 22 || code === 38 || code === 40 || code === 19 || code === 20) {
      if (e.preventDefault) e.preventDefault();
      revealHud();
      if (btnPlayPause && btnPlayPause.focus) btnPlayPause.focus();
      return;
    }
  }

  var multiNowActive = activeScreen === 'player' && typeof window.isTvMultiActive === 'function' && window.isTvMultiActive();
  if (code === 37 || code === 21) {
    if (targetTag === 'INPUT' && activeEl.selectionStart > 0) return;
    if (e.preventDefault) e.preventDefault();
    if (activeScreen === 'player' && !isMiniGuideOpen && !multiNowActive) revealHud();
    moveFocusDirection('left');
    return;
  }
  if (code === 38 || code === 19) {
    if (keyName === 'MediaPause') {
      if (activeScreen === 'player' && !multiNowActive && videoEl) { tvSetUserPlaybackIntent(false); if (!videoEl.paused) videoEl.pause(); }
      return;
    }
    if (e.preventDefault) e.preventDefault();
    if (activeScreen === 'player' && !isMiniGuideOpen && !multiNowActive) revealHud();
    moveFocusDirection('up');
    return;
  }
  if (code === 39 || code === 22) {
    if (targetTag === 'INPUT' && activeEl.selectionEnd < (activeEl.value || '').length) return;
    if (e.preventDefault) e.preventDefault();
    if (activeScreen === 'player' && !isMiniGuideOpen && !multiNowActive) revealHud();
    moveFocusDirection('right');
    return;
  }
  if (code === 40 || code === 20) {
    if (e.preventDefault) e.preventDefault();
    if (activeScreen === 'player' && !isMiniGuideOpen && !multiNowActive) revealHud();
    moveFocusDirection('down');
    return;
  }
  if ((code === 23 || code === 66 || code === 13) && targetTag === 'INPUT' && activeEl.form) {
    if (e.preventDefault) e.preventDefault();
    var submit = activeEl.form.querySelector('button[type="submit"]');
    if (submit) submit.click();
    return;
  }
  if (code === 23 || code === 66 || (code === 13 && targetTag !== 'INPUT')) {
    if (activeEl && activeEl.click && !activeEl.disabled && getFocusableRoot().contains(activeEl)) {
      if (e.preventDefault) e.preventDefault();
      activeEl.click();
    }
    return;
  }

  if (targetTag === 'INPUT' && code !== 27 && code !== 10009 && code !== 461 && code !== 4) return;

  // Back / Escape / Tizen Return (10009) / LG webOS Back (461) / Android Back (4)
  if (code === 27 || code === 8 || code === 4 || code === 10009 || code === 461) {
    if (targetTag === 'INPUT') {
      if (e.preventDefault) e.preventDefault();
      activeEl.blur();
      return;
    }
    if (document.getElementById('tv-movie-details')) {
      if (e.preventDefault) e.preventDefault();
      closeTvMovieDetails(true);
      return;
    }
    if (activeScreen === 'hub' && activeHubTab === 'music' && typeof tvMusicBack === 'function' && tvMusicBack()) {
      if (e.preventDefault) e.preventDefault();
      return;
    }
    if (activeScreen === 'player' && isMiniGuideOpen) {
      if (e.preventDefault) e.preventDefault();
      closeMiniGuideDrawer();
      return;
    }
    var remoteHelpModal = document.getElementById('tv-remote-help-modal');
    if (remoteHelpModal && remoteHelpModal.style.display === 'flex') {
      if (e.preventDefault) e.preventDefault();
      remoteHelpModal.style.display = 'none';
      if (lastHubFocusedEl && lastHubFocusedEl.focus) lastHubFocusedEl.focus();
      return;
    }
    if (voiceModal && voiceModal.style.display === 'block') {
      if (e.preventDefault) e.preventDefault();
      voiceModal.style.display = 'none';
      if (lastHubFocusedEl && lastHubFocusedEl.focus) lastHubFocusedEl.focus();
      return;
    }
    if (seriesModal && seriesModal.style.display === 'block') {
      if (e.preventDefault) e.preventDefault();
      seriesModal.style.display = 'none';
      if (lastHubFocusedEl && lastHubFocusedEl.focus) lastHubFocusedEl.focus();
      return;
    }
    if (activeScreen === 'hub' && activeHubTab === 'search') {
      if (e.preventDefault) e.preventDefault();
      if (typeof selectHubTabProgrammatic === 'function') {
        selectHubTabProgrammatic(window.__riffanLastHubTab || 'home');
      }
      return;
    }
    if (typeof matchModal !== 'undefined' && matchModal && matchModal.style.display === 'block') {
      if (e.preventDefault) e.preventDefault();
      if (typeof window.closeTvMatchModal === 'function') window.closeTvMatchModal();
      else {
        matchModal.style.display = 'none';
        if (lastHubFocusedEl && lastHubFocusedEl.focus) lastHubFocusedEl.focus();
      }
      return;
    }
    if (activeScreen === 'player') {
      if (isBrowserInFullscreen()) {
        if (e.preventDefault) e.preventDefault();
        try {
          if (document.exitFullscreen) document.exitFullscreen();
          else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        } catch (fsErr) {}
        setTimeout(syncFullscreenButtons, 120);
        return;
      }
      if (e.preventDefault) e.preventDefault();
      exitPlayerToHubOrPairing();
      return;
    }
    if (activeScreen === 'pairing') {
      if (e.preventDefault) e.preventDefault();
      switchTvScreen('hub');
      return;
    }
    if (activeScreen === 'hub' && getFocusableRoot() === hubScreen && hubDynamicContent && hubDynamicContent.contains(activeEl)) {
      if (e.preventDefault) e.preventDefault();
      var currentRail = document.querySelector('#hub-nav-tabs [aria-current="page"]');
      if (currentRail) currentRail.focus();
      return;
    }
    if (activeScreen === 'hub' && getFocusableRoot() === hubScreen && activeHubTab !== 'home' && typeof selectHubTabProgrammatic === 'function') {
      if (e.preventDefault) e.preventDefault();
      selectHubTabProgrammatic('home');
      return;
    }
    if (activeScreen === 'hub' && ((code === 10009 && window.tizen && window.tizen.application) || (code === 461 && typeof isWebOsDevice !== 'undefined' && isWebOsDevice))) {
      if (e.preventDefault) e.preventDefault();
      var nowTs = Date.now();
      if (window.__riffanBackExitTs && nowTs - window.__riffanBackExitTs < 2600) {
        try {
          if (code === 10009 && window.tizen && window.tizen.application) {
            window.tizen.application.getCurrentApplication().exit();
          } else if (window.webOS && typeof window.webOS.platformBack === 'function') {
            window.webOS.platformBack();
          } else if (window.PalmSystem && typeof window.PalmSystem.platformBack === 'function') {
            window.PalmSystem.platformBack();
          }
        } catch (exitErr) {}
      } else {
        window.__riffanBackExitTs = nowTs;
        showToast('Pulsa Volver otra vez para salir de RiffanTV');
      }
      return;
    }
  }

  // Samsung Tizen MediaStop (413): stop playback cleanly and return to hub
  if (code === 413) {
    if (activeScreen === 'player') {
      if (e.preventDefault) e.preventDefault();
      try { if (videoEl) { videoEl.pause(); } } catch (err) {}
      exitPlayerToHubOrPairing();
      return;
    }
  }

  if (activeScreen !== 'player') return;
  if (typeof window.isTvMultiActive === 'function' && window.isTvMultiActive()) return;
  revealHud();
  if (code === 32 && (currentMode === 'hls' || currentMode === 'direct')) {
    if (e.preventDefault) e.preventDefault();
    if (videoEl.paused) { tvSetUserPlaybackIntent(true); videoEl.play(); }
    else { tvSetUserPlaybackIntent(false); videoEl.pause(); }
    syncPlayPauseButton();
  } else if (code === 415 || code === 126) {
    tvSetUserPlaybackIntent(true);
    if (videoEl.paused) videoEl.play();
    syncPlayPauseButton();
  } else if (code === 10252 || code === 179 || code === 85) {
    if (videoEl.paused) { tvSetUserPlaybackIntent(true); videoEl.play(); }
    else { tvSetUserPlaybackIntent(false); videoEl.pause(); }
    syncPlayPauseButton();
  } else if (code === 412 && !currentIsLive) {
    videoEl.currentTime = Math.max(0, (videoEl.currentTime || 0) - 15);
  } else if (code === 417 && !currentIsLive) {
    videoEl.currentTime = (videoEl.currentTime || 0) + 15;
  }
});

document.addEventListener('keyup', function (e) {
  if (typeof window.isTvGameActive === 'function' && window.isTvGameActive()) {
    if (typeof window.handleTvGameKeyUp === 'function') {
      window.handleTvGameKeyUp(e);
    }
  }
});

// Register Samsung Tizen TV hardware remote keys + numeric keys + screensaver protection (ES5-safe)
try {
  if (/VIDAA/i.test(navigator.userAgent || '') || /[?&]platform=vidaa(?:&|$)/i.test(location.search)) {
    var vidaaTagEl = document.getElementById('rail-platform-tag');
    if (vidaaTagEl) vidaaTagEl.textContent = 'Hisense VIDAA';
  } else if (isTizenDevice) {
    var platformTagEl = document.getElementById('rail-platform-tag');
    if (platformTagEl) platformTagEl.textContent = 'Samsung Tizen';
  } else if (typeof isWebOsDevice !== 'undefined' && isWebOsDevice) {
    var webosTagEl = document.getElementById('rail-platform-tag');
    if (webosTagEl) webosTagEl.textContent = 'LG webOS';
  }
  if (window.tizen && window.tizen.tvinputdevice) {
    if (window.tizen.tvinputdevice.registerKeyBatch) {
      window.tizen.tvinputdevice.registerKeyBatch([
        'MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop',
        'MediaRewind', 'MediaFastForward', 'ChannelUp', 'ChannelDown'
      ]);
    }
    if (window.tizen.tvinputdevice.registerKey) {
      var numKeys = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
      for (var nk = 0; nk < numKeys.length; nk++) {
        try { window.tizen.tvinputdevice.registerKey(numKeys[nk]); } catch (nkErr) {}
      }
    }
  }
  if (videoEl && videoEl.addEventListener) {
    var setTvScreenSaver = function (prevent) {
      try {
        if (window.webapis && window.webapis.appcommon && window.webapis.appcommon.setScreenSaver) {
          window.webapis.appcommon.setScreenSaver(prevent ? 0 : 1);
        }
        if (window.tizen && window.tizen.power) {
          if (prevent && window.tizen.power.request) {
            window.tizen.power.request('SCREEN', 'SCREEN_NORMAL');
          } else if (!prevent && window.tizen.power.release) {
            window.tizen.power.release('SCREEN');
          }
        }
        if (window.webOS && window.webOS.service && window.webOS.service.request) {
          window.webOS.service.request('luna://com.webos.service.tvpower', {
            method: 'power/setScreenSaver',
            parameters: { state: prevent ? 'Active' : 'Inactive', clientName: 'com.riffantv.webos' },
            onFailure: function () {}
          });
        }
      } catch (err) {}
    };
    videoEl.addEventListener('play', function () { setTvScreenSaver(true); });
    videoEl.addEventListener('pause', function () { setTvScreenSaver(false); });
    videoEl.addEventListener('ended', function () { setTvScreenSaver(false); });
  }
} catch (tizenErr) {}

applyTvLanguage(activeTvLang);
syncFullscreenButtons();
if (typeof applyTvHdrEnhancerPreset === 'function') {
  applyTvHdrEnhancerPreset(typeof activeTvHdrPreset === 'string' ? activeTvHdrPreset : 'auto', false);
}

function detectTvHardwareTier() {
  var tier = 'standard';
  try {
    var cores = navigator && typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 4;
    var w = window.innerWidth || 1920;
    if ((typeof isTizenDevice !== 'undefined' && isTizenDevice) || (typeof isWebOsDevice !== 'undefined' && isWebOsDevice) || cores <= 2) {
      tier = 'lite';
    } else if (w >= 2560) {
      tier = 'uhd';
    }
    document.documentElement.setAttribute('data-tv-tier', tier);
  } catch (e) {}
  return tier;
}

function toggleTvRemoteHelpModal() {
  var modal = document.getElementById('tv-remote-help-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'tv-remote-help-modal';
    modal.className = 'tv-remote-help-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Guía del mando y atajos de RiffanTV');
    modal.innerHTML =
      '<div class="tv-remote-help-card">' +
      '<div class="tv-remote-help-head">' +
      '<div>' +
      '<div class="tv-remote-help-kicker">RIFFAN OS · CONTROL DE TELEVISIÓN</div>' +
      '<h2 class="tv-remote-help-title">Mando Directo y Zapping</h2>' +
      '</div>' +
      '<button type="button" class="tv-btn" id="btn-close-remote-help" tabindex="0">Cerrar (Esc)</button>' +
      '</div>' +
      '<div class="tv-remote-help-grid">' +
      '<div class="tv-remote-help-item"><kbd>0 – 9</kbd><div><strong>Dial Directo</strong><span>Marca 54 para Movistar LaLiga TV o cualquier dial TDT</span></div></div>' +
      '<div class="tv-remote-help-item"><kbd>↑ ↓ ← →</kbd><div><strong>Navegación 10-Foot</strong><span>Foco espacial en filas, guía EPG y carruseles</span></div></div>' +
      '<div class="tv-remote-help-item"><kbd>CH+ / CH−</kbd><div><strong>Zapping Instantáneo</strong><span>Cambia de canal en directo sin parpadeo</span></div></div>' +
      '<div class="tv-remote-help-item"><kbd>← (Player)</kbd><div><strong>Mini-Guía Zapping</strong><span>Abre el listado lateral sin salir de la emisión</span></div></div>' +
      '<div class="tv-remote-help-item"><kbd>Espacio / OK</kbd><div><strong>Pausa / Acción</strong><span>Controla vídeo o activa acción en Juegos</span></div></div>' +
      '<div class="tv-remote-help-item"><kbd>? / H</kbd><div><strong>Ayuda del Mando</strong><span>Muestra u oculta esta guía de control</span></div></div>' +
      '</div>' +
      '</div>';
    modal.onclick = function (ev) {
      if (ev && ev.target === modal) modal.style.display = 'none';
    };
    document.body.appendChild(modal);
    var closeBtn = document.getElementById('btn-close-remote-help');
    if (closeBtn) {
      closeBtn.onclick = function () {
        modal.style.display = 'none';
        if (lastHubFocusedEl && lastHubFocusedEl.focus) lastHubFocusedEl.focus();
      };
    }
  }
  if (modal.style.display === 'flex') {
    modal.style.display = 'none';
  } else {
    modal.style.display = 'flex';
    var cb = document.getElementById('btn-close-remote-help');
    if (cb && cb.focus) cb.focus();
  }
}

detectTvHardwareTier();

// Boot sequence — opens directly into Smart TV Hub without auto-playing any channel
var roomMatch = searchStr.match(/[?&]room=([a-zA-Z0-9-_]+)/);
var pairMatch = searchStr.match(/[?&]pair=1\b/);

requestPairingCode(false);
connectPairingWs();
loadTvCatalog();
if (catalogData.loaded) renderHubContent();

if (roomMatch && roomMatch[1]) {
  enterRoomReceiver(roomMatch[1], tvT('roomPrefix') + roomMatch[1].toUpperCase(), '', tvT('directLinkLabel'));
} else if (pairMatch) {
  switchTvScreen('pairing');
} else {
  switchTvScreen('hub');
  setTimeout(function () {
    var activeTabEl = document.querySelector('#hub-nav-tabs .hub-tab-btn.active');
    if (activeTabEl && activeTabEl.focus) activeTabEl.focus();
  }, 80);
}
