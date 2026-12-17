// ===================================================================
// PAIRED ROOM RECEIVER, MINI-GUIDE DRAWER, ZAP OSD & NUMERIC DIAL (ES5)
// ===================================================================
var roomHttpTimer = null;
var activeTuneXhr = null;
var tvLastVodRequest = null;
var activeBgPreplayXhr = null;
var nextPrewarmTimer = null;

function abortTrackedXhr(xhr) {
  if (!xhr) return;
  try {
    xhr._aborted = true;
    xhr.abort();
  } catch (e) {}
}

function cancelPendingTuneRequests() {
  abortTrackedXhr(activeTuneXhr);
  activeTuneXhr = null;
  abortTrackedXhr(activeBgPreplayXhr);
  activeBgPreplayXhr = null;
  if (nextPrewarmTimer) {
    clearTimeout(nextPrewarmTimer);
    nextPrewarmTimer = null;
  }
  if (typeof clearTvFailoverTimer === 'function') {
    clearTvFailoverTimer();
  } else if (typeof tvFailoverTimer !== 'undefined' && tvFailoverTimer) {
    clearTimeout(tvFailoverTimer);
    tvFailoverTimer = null;
  }
  if (typeof tvPairedBackupXhr !== 'undefined' && tvPairedBackupXhr) {
    abortTrackedXhr(tvPairedBackupXhr);
    tvPairedBackupXhr = null;
  }
}

function getLiveExtractCacheKey(rType, streamUrl) {
  return String(rType || 'tdt_hls') + '|' + String(streamUrl || '');
}

function getCachedLiveExtract(rType, streamUrl) {
  var k = getLiveExtractCacheKey(rType, streamUrl);
  var hit = liveExtractCache[k];
  if (hit && hit.expiresAt > Date.now() && hit.data && hit.data.streamUrl) {
    return hit.data;
  }
  return null;
}

function setCachedLiveExtract(rType, streamUrl, data) {
  if (!data || !data.success || !data.streamUrl) return;
  var k = getLiveExtractCacheKey(rType, streamUrl);
  liveExtractCache[k] = {
    data: data,
    expiresAt: Date.now() + 90 * 1000
  };
}

function isDirectCorsPublicStream(urlStr) {
  return /^https:\/\/([^/]*\.)?(rtvelivestream\.rtve\.es|3catdirectes\.cat|eitb\.eus)\//i.test(String(urlStr || ''));
}

function getTvPreplayCacheKey(chId, idx) {
  return 'preplay|' + String(chId || '') + '|' + String(typeof idx === 'number' ? idx : 0);
}

function getCachedTvPreplay(chId, idx) {
  var k = getTvPreplayCacheKey(chId, idx);
  var hit = liveExtractCache[k];
  if (hit && hit.expiresAt > Date.now() && hit.data && hit.data.streamUrl) {
    return hit.data;
  }
  return null;
}

function setCachedTvPreplay(chId, idx, data) {
  if (!data || !data.streamUrl) return;
  var k = getTvPreplayCacheKey(chId, idx);
  liveExtractCache[k] = {
    data: data,
    expiresAt: Date.now() + 20 * 1000
  };
}

function clearCachedTvPreplay(chId) {
  var prefix = 'preplay|' + String(chId || '') + '|';
  var keys = Object.keys(liveExtractCache);
  for (var i = 0; i < keys.length; i++) {
    if (keys[i].indexOf(prefix) === 0) {
      delete liveExtractCache[keys[i]];
    }
  }
}

function isTargetMovistarLaLigaChannelObj(ch) {
  if (!ch) return false;
  if (Number(ch.dial) === 54) return true;
  var id = String(ch.id || '').toLowerCase();
  if (id === 'mplus-laliga') return true;
  var name = String(ch.name || ch.title || '').toLowerCase();
  return /(?:movistar\s*laliga|m\+\s*laliga|dial\s*54)/i.test(name) &&
    !/(?:movistar\s*laliga|m\+\s*laliga)\s*(?:[2-9]|1\d)\b/i.test(name);
}

function isPriorityMovistarLaLigaVod4kTrackObj(ch, tr) {
  if (!tr) return false;
  var src = String(tr.resolvedStreamUrl || tr.sourceUrl || tr.url || '');
  var tid = String(tr.id || '').toLowerCase();
  var lbl = String(tr.label || '');
  var isVod4kTarget =
    /\/api\/providers\/live\/vod-4k\/397519(?:\.m3u8)?$/i.test(src) ||
    tid === 'mlaliga-vod4k' ||
    tid.indexOf('mlaliga-vod4k') !== -1 ||
    /M\+\s*LaLiga\s*FHD\s*·\s*VOD\s*4K/i.test(lbl);
  if (!isVod4kTarget) return false;
  return isTargetMovistarLaLigaChannelObj(ch) || /M\+\s*LaLiga/i.test(lbl) || tid.indexOf('mlaliga') !== -1;
}

function isTvHevcOr4kTrackObj(tr) {
  if (!tr) return false;
  if (isPriorityMovistarLaLigaVod4kTrackObj({ id: 'mplus-laliga' }, tr)) return false;
  var txt = String(tr.label || '') + ' ' + String(tr.quality || '');
  var src = String(tr.sourceUrl || tr.url || '');
  return /\b(?:hevc|h\.?265|x265|4k|uhd|2160)\b/i.test(txt) || /\/live\/ultra-vip\/(?:738727|738728|720483)\b/i.test(src);
}

var tvAc3SupportCache = null;
function supportsTvDolbyAc3() {
  if (tvAc3SupportCache !== null) return tvAc3SupportCache;
  try {
    if (window.Hls && window.Hls.isSupported() && window.MediaSource && typeof window.MediaSource.isTypeSupported === 'function') {
      var mseAc3 = window.MediaSource.isTypeSupported('audio/mp4; codecs="ac-3"');
      var mseEc3 = window.MediaSource.isTypeSupported('audio/mp4; codecs="ec-3"');
      tvAc3SupportCache = Boolean(mseAc3 || mseEc3);
      return tvAc3SupportCache;
    }
    if (typeof videoEl !== 'undefined' && videoEl && typeof videoEl.canPlayType === 'function') {
      var ac3 = videoEl.canPlayType('audio/mp4; codecs="ac-3"');
      var ec3 = videoEl.canPlayType('audio/mp4; codecs="ec-3"');
      tvAc3SupportCache = Boolean((ac3 && ac3 !== '') || (ec3 && ec3 !== ''));
      return tvAc3SupportCache;
    }
  } catch (e) {}
  tvAc3SupportCache = false;
  return false;
}

function isTvAudioCodecUnsupported(tr) {
  if (!tr || supportsTvDolbyAc3()) return false;
  var txt = String(tr.label || '') + ' ' + String(tr.quality || '');
  return /\b(?:e-?ac-?3|ac-?3|dolby(?:\s*digital|\s*atmos)?)\b/i.test(txt);
}

function isTvSportsOrPreplayProtectedChannel(ch) {
  if (!ch) return false;
  var cid = String(ch.id || '').toLowerCase();
  if (cid.indexOf('fut-') === 0 || cid.indexOf('mux-') === 0 || cid === 'tdt-antena3' || cid === 'tdt-lasexta') {
    return true;
  }
  var blob = (String(ch.name || '') + ' ' + String(ch.network || '') + ' ' + String(ch.category || '')).toLowerCase();
  return /\b(?:antena\s*3|la\s*sexta|lasexta|dazn|movistar|m\+\s*(?:liga|deportes|campeones|vamos|plus)|laliga|la\s*liga|hypermotion|campeones|champions|sky\s*sports|tnt\s*sports|espn|dsports|gol\s*play|teledeporte|vamos|sport\s*tv|f1|motogp|ufc|combat|eurosport|rbtv)\b/i.test(blob);
}

function getTvChannelPlatformParam() {
  if (typeof isTizenDevice !== 'undefined' && isTizenDevice) return 'tizen';
  if (typeof isWebOsDevice !== 'undefined' && isWebOsDevice) return 'webos';
  return 'tv';
}

function pickBestInitialTvTrackIdx(ch, requestedIdx) {
  if (!ch || !ch.channels || !ch.channels.length) return 0;
  if (typeof requestedIdx === 'number' && requestedIdx > 0 && requestedIdx < ch.channels.length) {
    return requestedIdx;
  }
  var savedGood = typeof getTvSavedGoodTrackIndex === 'function' ? getTvSavedGoodTrackIndex(ch.id) : -1;
  var bestIdx = 0;
  var bestScore = -999999;
  for (var i = 0; i < ch.channels.length; i++) {
    var tr = ch.channels[i];
    if (!tr) continue;
    var u = tr.resolvedStreamUrl || tr.sourceUrl || tr.url || '';
    if (!u) continue;
    var s = 1000 + (ch.channels.length - i);
    var isTargetLaLigaVod4k = isPriorityMovistarLaLigaVod4kTrackObj(ch, tr);
    if (isTargetLaLigaVod4k) {
      s += 25000;
    }
    if (typeof isTvTrackBlacklisted === 'function' && isTvTrackBlacklisted(ch.id, u)) {
      s -= 40000;
    }
    if (!isTargetLaLigaVod4k && isTvHevcOr4kTrackObj(tr)) {
      s -= 3000;
    }
    if (isTvAudioCodecUnsupported(tr)) {
      s -= 4000;
    }
    if (u.indexOf('/api/belix/') === 0 && (typeof tvBelixSessionKey === 'undefined' || !tvBelixSessionKey)) {
      s -= 5000;
    }
    if (savedGood === i) {
      s += 4000;
    }
    if (s > bestScore) {
      bestScore = s;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function buildOrderedTvPreplayTracks(ch, startIdx, skipFailedMaps) {
  if (!ch || !ch.channels || !ch.channels.length) return [];
  var out = [];
  var len = ch.channels.length;
  var idx = typeof startIdx === 'number' ? startIdx : 0;
  var savedGood = typeof getTvSavedGoodTrackIndex === 'function' ? getTvSavedGoodTrackIndex(ch.id) : -1;
  var scored = [];
  for (var i = 0; i < len; i++) {
    var tr = ch.channels[i];
    if (!tr) continue;
    if (skipFailedMaps && activeLiveFailedTrackIdxs[i]) continue;
    var u = tr.resolvedStreamUrl || tr.sourceUrl || tr.url || '';
    if (!u) continue;
    if (skipFailedMaps && typeof extractTvTrackHostKey === 'function') {
      var hk = extractTvTrackHostKey(u);
      if (hk && activeLiveFailedHostKeys[hk]) continue;
    }
    if (typeof isTvTrackBlacklisted === 'function' && isTvTrackBlacklisted(ch.id, u)) {
      continue;
    }
    var s = 1000 + (len - i);
    var isTargetLaLigaVod4k = isPriorityMovistarLaLigaVod4kTrackObj(ch, tr);
    if (i === idx && idx > 0) s += 50000;
    else if (isTargetLaLigaVod4k) s += 25000;
    else if (i === idx) s += 500;
    if (savedGood === i) s += 4000;
    if (!isTargetLaLigaVod4k && isTvHevcOr4kTrackObj(tr)) s -= 3000;
    if (isTvAudioCodecUnsupported(tr)) s -= 4000;
    if (u.indexOf('/api/belix/') === 0 && (typeof tvBelixSessionKey === 'undefined' || !tvBelixSessionKey)) {
      s -= 5000;
    }
    scored.push({ pos: i, tr: tr, u: u, score: s });
  }
  scored.sort(function (a, b) { return b.score - a.score; });
  for (var k = 0; k < scored.length; k++) {
    var item = scored[k];
    out.push({
      _origIdx: item.pos,
      id: item.tr.id || (ch.id + '-tr-' + item.pos),
      label: item.tr.label || ('Señal ' + (item.pos + 1)),
      lang: item.tr.lang || 'ES',
      quality: item.tr.quality || '1080p',
      sourceUrl: item.tr.sourceUrl || item.tr.url || item.u,
      resolvedStreamUrl: item.tr.resolvedStreamUrl || '',
      resolverType: item.tr.resolverType || 'tdt_hls'
    });
  }
  return out;
}

function prewarmTdtChannelOnTv(ch, trackIndex) {
  if (typeof isGoogleTvDevice !== 'undefined' && isGoogleTvDevice && activeScreen === 'player') return;
  if (!ch || !ch.channels || !ch.channels.length) return;
  var idx = typeof trackIndex === 'number' ? trackIndex : 0;
  if (getCachedTvPreplay(ch.id, idx)) return;
  var candidates = buildOrderedTvPreplayTracks(ch, idx, false).slice(0, 6);
  if (!candidates.length) return;

  var k = getTvPreplayCacheKey(ch.id, idx);
  if (tvPrewarmInFlight[k]) return;
  tvPrewarmInFlight[k] = true;

  var chEpg = catalogData.epg ? catalogData.epg[ch.id] : null;
  var epgLabel = chEpg && chEpg.now ? chEpg.now.title : (ch.description || ch.network || '');
  var payload = {
    channelId: ch.id,
    channelName: ch.name || 'Live TV',
    preferLang: typeof activeTvLang !== 'undefined' && activeTvLang === 'en' ? 'EN' : 'ES',
    expectedProgram: epgLabel,
    device: 'tv',
    platform: getTvChannelPlatformParam(),
    tracks: candidates
  };

  xhrJson('POST', '/api/verify/preplay', payload, function (err, data) {
    delete tvPrewarmInFlight[k];
    if (!err && data && (data.success || data.ok) && data.resolvedStreamUrl) {
      var pickedCand =
        typeof data.selectedTrackIndex === 'number' && candidates[data.selectedTrackIndex]
          ? candidates[data.selectedTrackIndex]
          : null;
      setCachedTvPreplay(ch.id, idx, {
        streamUrl: data.resolvedStreamUrl,
        backupStreamUrl: data.backupStreamUrl || '',
        healthyBackupUrls: Array.isArray(data.healthyBackupUrls) ? data.healthyBackupUrls : [],
        resolvedLabel: (pickedCand && pickedCand.label) || data.resolvedLabel || '',
        selectedTrackIndex: pickedCand ? pickedCand._origIdx : idx,
        selectedTrackId: (pickedCand && pickedCand.id) || data.selectedTrackId || ''
      });
    }
  });
}

function scheduleNextChannelPrewarm(currentCh) {
  // Avoid concurrent provider probes while Android TV plays the active stream.
  if (typeof isGoogleTvDevice !== 'undefined' && isGoogleTvDevice) return;
  if (!currentCh || !catalogData || !catalogData.tdt || !catalogData.tdt.length) return;
  if (nextPrewarmTimer) {
    clearTimeout(nextPrewarmTimer);
    nextPrewarmTimer = null;
  }
  nextPrewarmTimer = setTimeout(function () {
    nextPrewarmTimer = null;
    if (!isLocalPlayback || activeLiveChannel !== currentCh) return;
    var pool = typeof filterTdtChannels === 'function' ? filterTdtChannels(activeLiveFilter) : catalogData.tdt;
    if (!pool || !pool.length) pool = catalogData.tdt;
    for (var i = 0; i < pool.length; i++) {
      if (pool[i] && pool[i].id === currentCh.id) {
        var nextCh = pool[(i + 1) % pool.length];
        var prevCh = pool[(i - 1 + pool.length) % pool.length];
        if (nextCh) prewarmTdtChannelOnTv(nextCh, 0);
        if (prevCh && prevCh !== nextCh) prewarmTdtChannelOnTv(prevCh, 0);
        break;
      }
    }
  }, 450);
}

// Broadcast Zapping OSD Card (bottom-left when changing channels)
function hideLiveZapOsd() {
  if (zapOsdTimer) clearTimeout(zapOsdTimer);
  if (tvZapOsd) tvZapOsd.style.display = 'none';
}

function showLiveZapOsd(ch, trackIdx) {
  if (!tvZapOsd || !ch) return;
  var dialEl = document.getElementById('zap-dial-num');
  var logoImg = document.getElementById('zap-logo-img');
  var chName = document.getElementById('zap-channel-name');
  var liveTag = document.getElementById('zap-live-tag');
  var sigMeta = document.getElementById('zap-signal-meta');
  var nowTitle = document.getElementById('zap-now-title');
  var progFill = document.getElementById('zap-progress-fill');
  var nextTitle = document.getElementById('zap-next-title');

  var dialNum = ch.dial ? (ch.dial < 10 ? '0' + ch.dial : String(ch.dial)) : '--';
  if (dialEl) dialEl.textContent = dialNum;
  if (logoImg) logoImg.src = ch.logoUrl || '/icon.svg';
  if (chName) chName.textContent = ch.name || 'TV';
  if (liveTag) liveTag.textContent = tvT('liveNow');

  var tr = ch.channels && ch.channels[trackIdx] ? ch.channels[trackIdx] : null;
  if (sigMeta) {
    sigMeta.textContent = tr ? (tr.label || (tr.quality || 'HD')) : (ch.network || 'HD');
  }

  var chEpg = catalogData.epg ? catalogData.epg[ch.id] : null;
  if (nowTitle) {
    nowTitle.textContent = chEpg && chEpg.now ? chEpg.now.title : (ch.description || ch.network || tvT('broadcast247'));
  }
  if (progFill) {
    var hasRealPct = chEpg && chEpg.now && typeof chEpg.progressPct === 'number' && isFinite(chEpg.progressPct);
    var progTrack = progFill.parentNode;
    if (hasRealPct) {
      var pct = Math.max(0, Math.min(100, Math.round(chEpg.progressPct)));
      if (progTrack && progTrack.style) progTrack.style.display = '';
      progFill.style.width = pct + '%';
    } else {
      progFill.style.width = '0%';
      if (progTrack && progTrack.style) progTrack.style.display = 'none';
    }
  }
  if (nextTitle) {
    nextTitle.textContent = chEpg && chEpg.next
      ? tvT('nextPrefix') + (chEpg.next.startLabel ? chEpg.next.startLabel + ' · ' : '') + chEpg.next.title
      : '';
  }

  tvZapOsd.style.display = 'flex';
  if (zapOsdTimer) clearTimeout(zapOsdTimer);
  zapOsdTimer = setTimeout(hideLiveZapOsd, 4200);
}

// Slide-Out Mini-Guide Drawer
function renderMiniGuideList() {
  if (!mgChannelList || typeof filterTdtChannels !== 'function') return;
  mgChannelList.innerHTML = '';
  var list = filterTdtChannels(activeMiniGuideFilter, '');
  if (!list || !list.length) list = catalogData.tdt || [];
  var limit = Math.min(80, list.length);
  var activeBtn = null;

  var frag = document.createDocumentFragment();
  for (var i = 0; i < limit; i++) {
    (function (ch, idxPos) {
      var row = document.createElement('button');
      row.type = 'button';
      var isCurrent = activeLiveChannel && activeLiveChannel.id === ch.id;
      row.className = 'mg-ch-row' + (isCurrent ? ' active-ch' : '');
      row.tabIndex = 0;
      var dialStr = ch.dial ? String(ch.dial) : String(idxPos + 1);
      var chEpg = catalogData.epg ? catalogData.epg[ch.id] : null;
      var epgStr = chEpg && chEpg.now ? chEpg.now.title : (ch.network || tvT('broadcast247'));
      var logoHtml = ch.logoUrl
        ? '<img src="' + escapeHtml(ch.logoUrl) + '" alt="" referrerpolicy="no-referrer" />'
        : '<span style="font-weight:900;font-size:12px;">' + escapeHtml(ch.shortMark || ch.name || 'TV') + '</span>';
      row.innerHTML =
        '<div class="mg-ch-dial">' + escapeHtml(dialStr) + '</div>' +
        '<div class="mg-ch-logo">' + logoHtml + '</div>' +
        '<div class="mg-ch-info">' +
        '<div class="mg-ch-name">' + escapeHtml(ch.name) + '</div>' +
        '<div class="mg-ch-epg">' + escapeHtml(epgStr) + '</div>' +
        '</div>';
      row.onclick = function () {
        closeMiniGuideDrawer();
        playTdtChannelOnTv(ch, 0);
      };
      frag.appendChild(row);
      if (isCurrent) activeBtn = row;
    })(list[i], i);
  }
  mgChannelList.appendChild(frag);

  setTimeout(function () {
    var focusTarget = activeBtn || mgChannelList.querySelector('.mg-ch-row');
    if (focusTarget && focusTarget.focus) focusTarget.focus();
  }, 40);
}

function openMiniGuideDrawer() {
  if (!miniGuideDrawer || activeScreen !== 'player') return;
  isMiniGuideOpen = true;
  miniGuideDrawer.className = 'open';
  hideHudImmediately();
  renderMiniGuideList();
}

function closeMiniGuideDrawer() {
  if (!miniGuideDrawer) return;
  isMiniGuideOpen = false;
  miniGuideDrawer.className = '';
}

function tuneByNumericDial(dialNum) {
  var list = catalogData.tdt || [];
  if (!list.length) return;
  var match = null;
  for (var i = 0; i < list.length; i++) {
    if (Number(list[i].dial) === dialNum) {
      match = list[i];
      break;
    }
  }
  if (!match && dialNum >= 1 && dialNum <= list.length) {
    match = list[dialNum - 1];
  }
  if (match) {
    if (activeScreen !== 'player') switchTvScreen('player');
    unlockAudio();
    playTdtChannelOnTv(match, 0);
  } else {
    showToast(tvT('noDialMatch') + dialNum);
  }
}

function handleDialDigit(digitStr) {
  if (!/^\d$/.test(digitStr)) return;
  if (dialBuffer.length >= 3) dialBuffer = '';
  dialBuffer += digitStr;
  if (tvDialOsd && tvDialOsdNum) {
    tvDialOsdNum.textContent = dialBuffer;
    tvDialOsd.style.display = 'flex';
  }
  if (dialBufferTimer) clearTimeout(dialBufferTimer);
  dialBufferTimer = setTimeout(function () {
    var targetNum = parseInt(dialBuffer, 10);
    dialBuffer = '';
    if (tvDialOsd) tvDialOsd.style.display = 'none';
    if (!isNaN(targetNum) && targetNum > 0) {
      tuneByNumericDial(targetNum);
    }
  }, 1100);
}

function enterRoomReceiver(roomId, roomName, token, claimedBy) {
  if (isPaired && currentRoomId === roomId) return;
  if (typeof tvFinishHistory === 'function') tvFinishHistory();
  tvLastVodRequest = null;
  activeTvTuneSeq += 1;
  cancelPendingTuneRequests();
  isPaired = true;
  isLocalPlayback = false;
  activeLiveChannel = null;
  if (typeof tvLastPairedSourceUrl !== 'undefined') tvLastPairedSourceUrl = '';
  if (typeof tvPairedChannelFailoverKey !== 'undefined') tvPairedChannelFailoverKey = '';
  localTracks = [];
  closeMiniGuideDrawer();
  if (btnDockAudio) btnDockAudio.style.display = 'none';
  lastRemoteSeq = 0;
  currentRoomId = roomId.toLowerCase();
  var receiverRoomId = currentRoomId;
  currentRoomName = roomName || tvT('roomPrefix') + currentRoomId.toUpperCase();
  tvAuthToken = token || '';
  seriesModal.style.display = 'none';

  if (pairingWs) {
    pairingWs.onclose = null;
    try { pairingWs.close(); } catch (e) {}
    pairingWs = null;
  }
  if (pairedBanner) {
    pairedBanner.style.display = 'block';
    pairedBanner.textContent =
      tvT('pairedWith') + (claimedBy || tvT('yourPhone')) + ' · ' + tvT('enteringRoom') + currentRoomName + '...';
  }
  if (pairingControls) pairingControls.style.display = 'none';
  try {
    window.history.replaceState({}, '', '/tv?room=' + encodeURIComponent(currentRoomId));
  } catch (e) {}

  setTimeout(function () {
    if (!isPaired || receiverRoomId !== currentRoomId) return;
    switchTvScreen('player');
    standbyRoomPill.textContent = tvT('tvConnected') + currentRoomName;
    standbyTitleText.textContent = tvT('tvReadyTitle');
    standbySubText.textContent = tvT('tvReadySub');
    if (standbyChannelBadge) standbyChannelBadge.style.display = 'none';
    revealHud();
    connectRoomWs();
    pollRoomStateHttp();
    if (roomHttpTimer) clearInterval(roomHttpTimer);
    roomHttpTimer = setInterval(pollRoomStateHttp, 2200);
  }, 350);
}

function connectRoomWs() {
  if (!isPaired || !window.WebSocket) return;
  var receiverRoomId = currentRoomId;
  try {
    var proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    var ws = new WebSocket(proto + '//' + window.location.host + '/ws');
    roomWs = ws;
    ws.onopen = function () {
      ws.send(
        JSON.stringify({
          type: 'JOIN_ROOM',
          payload: {
            roomId: currentRoomId,
            roomName: currentRoomName,
            tvAuthToken: tvAuthToken,
            user: { id: tvDeviceId, name: 'Smart TV', avatar: 'TV', color: '#7C3AED' }
          }
        })
      );
    };
    ws.onmessage = function (ev) {
      if (!isPaired || roomWs !== ws || currentRoomId !== receiverRoomId) return;
      try {
        var msg = JSON.parse(ev.data);
        if (msg.type === 'ROOM_STATE' && msg.payload) {
          if (msg.payload.name) {
            currentRoomName = msg.payload.name;
            standbyRoomPill.textContent = tvT('tvConnected') + currentRoomName;
          }
          if (msg.payload.videoState) applyVideoState(msg.payload.videoState, false);
        } else if (msg.type === 'VIDEO_STATE_UPDATED' && msg.payload && msg.payload.videoState) {
          applyVideoState(msg.payload.videoState, false);
        } else if (msg.type === 'TV_REMOTE_COMMAND' && msg.payload) {
          if (msg.payload.seq && msg.payload.seq <= lastRemoteSeq) return;
          if (msg.payload.seq) lastRemoteSeq = msg.payload.seq;
          handleRemoteCommand(msg.payload.command);
        } else if (msg.type === 'NEW_REACTION' && msg.payload) {
          spawnReaction(msg.payload.emoji || '🔥', msg.payload.senderName || '');
        }
      } catch (e) {}
    };
    ws.onclose = function () {
      setTimeout(function () {
        if (isPaired && roomWs === ws && receiverRoomId === currentRoomId) connectRoomWs();
      }, 3500);
    };
  } catch (e) {}
}

function pollRoomStateHttp() {
  if (!isPaired || !currentRoomId) return;
  var receiverRoomId = currentRoomId;
  var q =
    '/api/rooms/' +
    encodeURIComponent(currentRoomId) +
    '?tv=1&tvId=' +
    encodeURIComponent(tvDeviceId) +
    '&tvName=' +
    encodeURIComponent('Smart TV') +
    '&tvAuthToken=' +
    encodeURIComponent(tvAuthToken);

  xhrJson('GET', q, null, function (err, data) {
    if (err || !data || !isPaired || currentRoomId !== receiverRoomId) return;
    if ((!roomWs || roomWs.readyState !== 1) && data.videoState) applyVideoState(data.videoState, false);
    if (
      data.lastTvRemoteCommand &&
      data.lastTvRemoteCommand.seq &&
      data.lastTvRemoteCommand.seq > lastRemoteSeq
    ) {
      var isFirst = lastRemoteSeq === 0;
      lastRemoteSeq = data.lastTvRemoteCommand.seq;
      if (!isFirst) handleRemoteCommand(data.lastTvRemoteCommand.command);
    }
  });
}

function exitPlayerToHubOrPairing() {
  stopTvConnectionProgress();
  if (typeof tvFinishHistory === 'function') tvFinishHistory();
  tvLastVodRequest = null;
  var wasPaired = isPaired;
  activeTvTuneSeq += 1;
  cancelPendingTuneRequests();
  if (typeof stopTvMultiPlayback === 'function') stopTvMultiPlayback(true);
  isPaired = false;
  isLocalPlayback = false;
  activeLiveChannel = null;
  activeLiveFailedTrackIdxs = {};
  activeLiveFailedHostKeys = {};
  if (typeof tvLastPairedSourceUrl !== 'undefined') tvLastPairedSourceUrl = '';
  if (typeof tvPairedChannelFailoverKey !== 'undefined') tvPairedChannelFailoverKey = '';
  currentRoomId = '';
  currentMode = 'idle';
  currentUrl = '';
  localTracks = [];
  autoFailoverLock = false;
  closeMiniGuideDrawer();
  hideLiveZapOsd();
  if (tvDialOsd) tvDialOsd.style.display = 'none';
  if (btnDockAudio) btnDockAudio.style.display = 'none';
  if (standbyChannelBadge) standbyChannelBadge.style.display = 'none';
  clearVideoWatchdog();
  if (typeof stopLiveStallMonitor === 'function') stopLiveStallMonitor();
  if (typeof stopLiveVisualWatchdog === 'function') stopLiveVisualWatchdog();
  if (roomHttpTimer) {
    clearInterval(roomHttpTimer);
    roomHttpTimer = null;
  }
  if (roomWs) {
    roomWs.onclose = null;
    try { roomWs.close(); } catch (e) {}
    roomWs = null;
  }
  destroyHls();
  clearEmbedFrame();
  try {
    videoEl.pause();
    videoEl.removeAttribute('src');
    videoEl.load();
  } catch (e) {}
  if (ytPlayer && ytPlayer.stopVideo) {
    try { ytPlayer.stopVideo(); } catch (e) {}
  }
  if (pairedBanner) pairedBanner.style.display = 'none';
  if (pairingControls) pairingControls.style.display = 'flex';
  try {
    var cleanExitPath = (typeof isTizenDevice !== 'undefined' && isTizenDevice)
      ? '/tv?platform=tizen&hub=1'
      : ((typeof isWebOsDevice !== 'undefined' && isWebOsDevice) ? '/tv?platform=webos&hub=1' : '/tv');
    window.history.replaceState({}, '', cleanExitPath);
  } catch (e) {}

  if (pendingTvAutoUpdateBuild && typeof applyPendingTvAutoUpdate === 'function') {
    if (applyPendingTvAutoUpdate()) return;
  }

  switchTvScreen('hub');
  if (typeof tvLibraryRedraw === 'function') tvLibraryRedraw();
  if (wasPaired) {
    requestPairingCode(true);
    connectPairingWs();
  }
}

// ===================================================================
// SMART TV DIRECT CATALOG PLAYBACK & SERIES EPISODE PICKER
// ===================================================================
function switchToLocalTrack(trackIdx, resumeSec) {
  if (!localTracks || !localTracks.length) return;
  localTrackIdx = trackIdx % localTracks.length;
  var nextTr = localTracks[localTrackIdx];
  if (!nextTr) return;
  if (btnDockAudio) {
    btnDockAudio.textContent = nextTr.label || 'Señal ' + (localTrackIdx + 1);
  }
  if (nextTr.resolvedStreamUrl && (nextTr.resolvedStreamUrl.indexOf('/api/') === 0 || nextTr.resolvedStreamUrl.indexOf('http') === 0 || nextTr.resolverType === 'youtube')) {
    var directMode = nextTr.resolverType === 'youtube'
      ? 'youtube'
      : (nextTr.resolverType === 'web_embed' ? 'embed' : 'hls');
    applyVideoState(
      {
        mode: directMode,
        url: nextTr.resolvedStreamUrl,
        title: hudTitle.textContent,
        subtitle: nextTr.label || hudSub.textContent,
        isPlaying: true,
        isLive: currentIsLive,
        currentTime: resumeSec || 0
      },
      true
    );
    return;
  }

  var rawSource = nextTr.sourceUrl || nextTr.resolvedStreamUrl || '';
  if (!rawSource) {
    triggerPlaybackFailover('Pista vacía');
    return;
  }
  standbyOverlay.style.display = 'flex';
  if (standbySpinner) standbySpinner.style.display = 'block';
  setTvConnectionPhase('switching');
  abortTrackedXhr(activeTuneXhr);
  activeTuneXhr = null;
  var q =
    'resolverType=' + encodeURIComponent(nextTr.resolverType || '') +
    '&url=' + encodeURIComponent(rawSource) +
    '&preferLang=' + encodeURIComponent(nextTr.lang || 'ES') +
    '&title=' + encodeURIComponent(hudTitle.textContent || '');
  activeTuneXhr = xhrJson('GET', '/api/extract/stream?' + q, null, function (err, data) {
    activeTuneXhr = null;
    if (!isLocalPlayback) return;
    if (err || !data || !data.success || !data.streamUrl) {
      triggerPlaybackFailover('Backup server error');
      return;
    }
    nextTr.resolvedStreamUrl = data.streamUrl;
    applyVideoState(
      {
        mode: data.mode || 'hls',
        url: data.streamUrl,
        title: hudTitle.textContent,
        subtitle: nextTr.label || hudSub.textContent,
        isPlaying: true,
        isLive: currentIsLive,
        currentTime: resumeSec || 0
      },
      true
    );
  });
}

function retryTvVodRequest() {
  if (!tvLastVodRequest || !isLocalPlayback || activeLiveChannel) return false;
  var req = tvLastVodRequest;
  playLocalStream(req.title, req.subtitle, req.query, req.history, req.resume);
  return true;
}

function playLocalStream(itemTitle, itemSub, extractQueryUrl, historyItem, resumeSec) {
  stopTvConnectionProgress();
  if (typeof tvFinishHistory === 'function') tvFinishHistory();
  tvLastVodRequest = {title:itemTitle, subtitle:itemSub, query:extractQueryUrl, history:historyItem, resume:Math.max(0,Number(resumeSec)||0)};
  localTracks = [];
  localTrackIdx = 0;
  activeTvTuneSeq += 1;
  var localSeq = activeTvTuneSeq;
  cancelPendingTuneRequests();
  if (typeof stopLiveVisualWatchdog === 'function') stopLiveVisualWatchdog();
  if (typeof stopTvMultiPlayback === 'function') stopTvMultiPlayback(true);
  isLocalPlayback = true;
  isPaired = false;
  activeLiveChannel = null;
  activeLiveFailedTrackIdxs = {};
  activeLiveFailedHostKeys = {};
  autoFailoverLock = false;
  closeMiniGuideDrawer();
  hideLiveZapOsd();
  switchTvScreen('player');
  if (standbyChannelBadge) standbyChannelBadge.style.display = 'none';
  if (standbySpinner) standbySpinner.style.display = 'block';
  if (btnStandbyRetry) btnStandbyRetry.style.display = 'none';
  standbyOverlay.style.display = 'flex';
  setTvConnectionPhase('connecting');
  standbyTitleText.textContent = itemTitle;
  standbySubText.textContent = itemSub || tvT('connectingEngine');
  syncPlayerDockMode(false);
  revealHud();

  var retried = false;
  function resolveVod() {
    if (!isLocalPlayback || localSeq !== activeTvTuneSeq) return;
    activeTuneXhr = xhrJson('GET', '/api/extract/stream?' + extractQueryUrl, null, function (err, data) {
    if (!isLocalPlayback || localSeq !== activeTvTuneSeq) return;
    activeTuneXhr = null;
    if (err || !data || !data.success || !data.streamUrl) {
      var transient = err && !/^HTTP 4[0-9][0-9]$/.test(String(err.message || ''));
      if (transient && !retried) { retried = true; resolveVod(); return; }
      showStandbyError(itemTitle, (data && data.error) || tvT('pickAnotherSource'));
      showToast(tvT('signalTempUnavail'));
      return;
    }
    if (historyItem && typeof tvBeginHistory === 'function') tvBeginHistory(historyItem, resumeSec);
    localTracks = Array.isArray(data.tracks) ? data.tracks : [];
    localTrackIdx = 0;
    for (var i = 0; i < localTracks.length; i++) {
      if (localTracks[i] && localTracks[i].resolvedStreamUrl === data.streamUrl) {
        localTrackIdx = i;
        break;
      }
    }
    if (btnDockAudio) {
      if (localTracks.length > 1) {
        btnDockAudio.style.display = 'inline-flex';
        btnDockAudio.textContent = localTracks[localTrackIdx].label || tvT('trackBtn');
      } else {
        btnDockAudio.style.display = 'none';
      }
    }
    applyVideoState(
      {
        mode: data.mode || 'hls',
        url: data.streamUrl,
        title: itemTitle,
        subtitle: itemSub + (data.resolvedLabel ? ' · ' + data.resolvedLabel : ''),
        isPlaying: true,
        isLive: Boolean(data.isLive),
        currentTime: Math.max(0, Number(resumeSec) || 0)
      },
      true
    );
    });
  }
  resolveVod();
}

var activeTvTuneSeq = 0;

function playTdtChannelOnTv(ch, trackIndex, isFailoverAttempt) {
  if (!ch || !ch.channels || !ch.channels.length) return;
  tvLastVodRequest = null;
  if (typeof tvFinishHistory === 'function') tvFinishHistory();
  if (!isFailoverAttempt && (!trackIndex || trackIndex === 0) && isTargetMovistarLaLigaChannelObj(ch) && ch.channels.length > 1) {
    var prioIdx = -1;
    for (var pi = 0; pi < ch.channels.length; pi++) {
      if (isPriorityMovistarLaLigaVod4kTrackObj(ch, ch.channels[pi])) {
        prioIdx = pi;
        break;
      }
    }
    if (prioIdx > 0) {
      var moved = ch.channels.splice(prioIdx, 1)[0];
      ch.channels.unshift(moved);
    }
  }
  activeTvTuneSeq += 1;
  var tuneSeq = activeTvTuneSeq;
  cancelPendingTuneRequests();
  if (typeof stopTvMultiPlayback === 'function') stopTvMultiPlayback(true);
  if (!isFailoverAttempt) {
    stopTvConnectionProgress();
    activeLiveFailedTrackIdxs = {};
    activeLiveFailedHostKeys = {};
  }
  var idx = typeof trackIndex === 'number' ? trackIndex : 0;
  if (!isFailoverAttempt && idx === 0) {
    idx = pickBestInitialTvTrackIdx(ch, idx);
  }
  if (idx >= ch.channels.length) idx = 0;
  var track = ch.channels[idx];
  var streamUrl = track.resolvedStreamUrl || track.sourceUrl || track.url || '';
  if (!streamUrl) {
    activeLiveFailedTrackIdxs[idx] = true;
    if (idx + 1 < ch.channels.length) {
      playTdtChannelOnTv(ch, idx + 1, true);
    }
    return;
  }

  // Release previous hardware decoder & HLS sockets immediately before tuning next channel
  clearVideoWatchdog();
  if (typeof stopLiveStallMonitor === 'function') stopLiveStallMonitor();
  if (typeof stopLiveVisualWatchdog === 'function') stopLiveVisualWatchdog();
  destroyHls();
  clearEmbedFrame();
  if (videoEl) {
    try {
      videoEl.pause();
      videoEl.removeAttribute('src');
      videoEl.load();
    } catch (e) {}
  }

  isLocalPlayback = true;
  isPaired = false;
  activeLiveChannel = ch;
  activeLiveTrackIdx = idx;
  localTracks = ch.channels;
  localTrackIdx = idx;
  autoFailoverLock = false;
  saveLastWatchedChannel(ch);
  switchTvScreen('player');
  hideHudImmediately();
  showLiveZapOsd(ch, idx);

  if (btnDockAudio) {
    if (ch.channels.length > 1) {
      btnDockAudio.style.display = 'inline-flex';
      btnDockAudio.textContent = track.label || 'Señal ' + (idx + 1);
    } else {
      btnDockAudio.style.display = 'none';
    }
  }

  var chEpg = catalogData.epg ? catalogData.epg[ch.id] : null;
  var epgLabel = chEpg && chEpg.now ? chEpg.now.title : (ch.description || ch.network || tvT('liveBadge'));
  var rType = track.resolverType || 'tdt_hls';
  var titleFull = ch.name + (ch.dial ? ' · ' + tvT('dialPrefix') + ch.dial : '');

  if (standbyChannelBadge && standbyLogoImg) {
    if (ch.logoUrl) {
      standbyLogoImg.src = ch.logoUrl;
      standbyChannelBadge.style.display = 'flex';
    } else {
      standbyChannelBadge.style.display = 'none';
    }
  }
  if (standbySpinner) standbySpinner.style.display = 'block';
  if (btnStandbyRetry) btnStandbyRetry.style.display = 'none';
  standbyOverlay.style.display = 'flex';
  setTvConnectionPhase(isFailoverAttempt ? 'switching' : 'connecting');
  standbyTitleText.textContent = ch.name;
  standbySubText.textContent = epgLabel;
  syncPlayerDockMode(true);

  function startMatchedLiveUrl(targetUrl, resolvedIdx, backupUrl, resolvedLbl) {
    if (!isLocalPlayback || activeLiveChannel !== ch || tuneSeq !== activeTvTuneSeq) return;
    if (typeof resolvedIdx === 'number' && resolvedIdx >= 0 && ch.channels[resolvedIdx]) {
      activeLiveTrackIdx = resolvedIdx;
      localTrackIdx = resolvedIdx;
      if (btnDockAudio && ch.channels.length > 1) {
        btnDockAudio.textContent = resolvedLbl || ch.channels[resolvedIdx].label || ('Señal ' + (resolvedIdx + 1));
      }
    }
    ch._activeBackupUrl = backupUrl || '';
    var chosenTrack = ch.channels[activeLiveTrackIdx] || track;
    var chosenSub =
      (chEpg && chEpg.now ? tvT('nowPrefix') + chEpg.now.title : (ch.network || tvT('broadcast247'))) +
      ' · ' +
      (chosenTrack.quality || 'HD');
    applyVideoState(
      {
        mode: /\.(mp4|mkv|webm)(\?|$)/i.test(targetUrl) ? 'direct' : 'hls',
        url: targetUrl,
        title: titleFull,
        subtitle: chosenSub,
        logoUrl: ch.logoUrl || '',
        isPlaying: true,
        isLive: true,
        currentTime: 0
      },
      true
    );
    scheduleNextChannelPrewarm(ch);
  }

  // 1. Instant pre-verified zap hit if prewarmed recently
  if (!isFailoverAttempt) {
    var cachedPreplay = getCachedTvPreplay(ch.id, idx);
    if (cachedPreplay && cachedPreplay.streamUrl) {
      var cachedOrigIdx = typeof cachedPreplay.selectedTrackIndex === 'number' ? cachedPreplay.selectedTrackIndex : idx;
      if (cachedPreplay.selectedTrackId) {
        for (var ci = 0; ci < ch.channels.length; ci++) {
          if (ch.channels[ci] && ch.channels[ci].id === cachedPreplay.selectedTrackId) {
            cachedOrigIdx = ci;
            break;
          }
        }
      }
      ch._healthyBackupQueue = Array.isArray(cachedPreplay.healthyBackupUrls) ? cachedPreplay.healthyBackupUrls.slice() : [];
      startMatchedLiveUrl(
        cachedPreplay.streamUrl,
        cachedOrigIdx,
        cachedPreplay.backupStreamUrl,
        cachedPreplay.resolvedLabel
      );
      return;
    }
  }

  var isInstantDirectUrl =
    streamUrl.indexOf('/api/hls-proxy') === 0 ||
    streamUrl.indexOf('/api/iptv/live/') === 0 ||
    streamUrl.indexOf('/api/dvb-live/') === 0 ||
    streamUrl.indexOf('/api/belix/stream/') === 0 ||
    streamUrl.indexOf('/api/providers/live/') === 0 ||
    (rType === 'tdt_hls' && isDirectCorsPublicStream(streamUrl));

  var isVisualProtectedChannel = isTvSportsOrPreplayProtectedChannel(ch);

  // 2. Fast-path single direct stream (only for non-protected channels; Sports/DAZN/Movistar/Atresmedia MUST verify live visual health first)
  if (!isVisualProtectedChannel && ch.channels.length === 1 && (streamUrl.indexOf('/api/') === 0 || isInstantDirectUrl)) {
    startMatchedLiveUrl(streamUrl, idx, '', track.label);
    return;
  }

  var preplayCandidates = buildOrderedTvPreplayTracks(ch, idx, Boolean(isFailoverAttempt));
  var isVerifiedProviderStream = streamUrl.indexOf('/api/providers/live/') === 0;
  var requiresMultiServerCheck = Boolean(ch.channels.length > 1 || isVisualProtectedChannel);
  if (requiresMultiServerCheck && !preplayCandidates.length) {
    showStandbyError(ch.name, tvT('noBroadcast'));
    return;
  }

  // 3. Optimistic zapping for verified IPTV provider streams & fast direct channels while refining in background
  if (isInstantDirectUrl && !requiresMultiServerCheck && ch.channels.length === 1) {
    startMatchedLiveUrl(streamUrl, idx, '', track.label);
    if (preplayCandidates.length > 0 && !isVerifiedProviderStream) {
      var bgPreplayReq = {
        channelId: ch.id,
        channelName: ch.name || 'Live TV',
        preferLang: typeof activeTvLang !== 'undefined' && activeTvLang === 'en' ? 'EN' : 'ES',
        expectedProgram: epgLabel,
        device: 'tv',
        platform: getTvChannelPlatformParam(),
        tracks: preplayCandidates.slice(0, 8)
      };
      activeBgPreplayXhr = xhrJson('POST', '/api/verify/preplay', bgPreplayReq, function (preErr, preData) {
        activeBgPreplayXhr = null;
        if (!isLocalPlayback || activeLiveChannel !== ch || tuneSeq !== activeTvTuneSeq) return;
        if (preErr || !preData || !(preData.success || preData.ok) || !preData.resolvedStreamUrl) return;
        var bgCand =
          typeof preData.selectedTrackIndex === 'number' && bgPreplayReq.tracks[preData.selectedTrackIndex]
            ? bgPreplayReq.tracks[preData.selectedTrackIndex]
            : null;
        var bgMatchedIdx = bgCand ? bgCand._origIdx : idx;
        var bgLabel = (bgCand && bgCand.label) || preData.resolvedLabel || '';
        ch._healthyBackupQueue = Array.isArray(preData.healthyBackupUrls) ? preData.healthyBackupUrls.slice() : [];
        setCachedTvPreplay(ch.id, idx, {
          streamUrl: preData.resolvedStreamUrl,
          backupStreamUrl: preData.backupStreamUrl || '',
          healthyBackupUrls: ch._healthyBackupQueue,
          resolvedLabel: bgLabel,
          selectedTrackIndex: bgMatchedIdx,
          selectedTrackId: (bgCand && bgCand.id) || preData.selectedTrackId || ''
        });
        ch._activeBackupUrl = preData.backupStreamUrl || ch._activeBackupUrl || '';
      });
    }
    return;
  }

  // 4. Multi-server pre-playback verification BEFORE opening (mandatory for Sports, DAZN, Movistar, Antena 3 & laSexta on Smart TV)
  if (preplayCandidates.length > 0) {
    var probeList = preplayCandidates.slice(0, 12);
    if (requiresMultiServerCheck && standbySubText) standbySubText.textContent = epgLabel;
    var preplayReq = {
      channelId: ch.id,
      channelName: ch.name || 'Live TV',
      preferLang: typeof activeTvLang !== 'undefined' && activeTvLang === 'en' ? 'EN' : 'ES',
      expectedProgram: epgLabel,
      device: 'tv',
      platform: getTvChannelPlatformParam(),
      tracks: probeList
    };
    var preplayDeadline = tvConnectionStartedAt + 18500;
    var discardedPreplayUrls = {};
    function runTunePreplay() {
      if (!isLocalPlayback || activeLiveChannel !== ch || tuneSeq !== activeTvTuneSeq) return;
      activeTuneXhr = xhrJson('POST', '/api/verify/preplay', preplayReq, function (preErr, preData) {
      activeTuneXhr = null;
      if (!isLocalPlayback || activeLiveChannel !== ch || tuneSeq !== activeTvTuneSeq) return;
      if (!preErr && preData && (preData.success || preData.ok) && preData.resolvedStreamUrl) {
        var pickedPreCand =
          typeof preData.selectedTrackIndex === 'number' && probeList[preData.selectedTrackIndex]
            ? probeList[preData.selectedTrackIndex]
            : null;
        var matchedIdx = pickedPreCand ? pickedPreCand._origIdx : idx;
        if (!pickedPreCand && preData.selectedTrackId) {
          for (var pi = 0; pi < probeList.length; pi++) {
            if (probeList[pi].id === preData.selectedTrackId) {
              pickedPreCand = probeList[pi];
              matchedIdx = pickedPreCand._origIdx;
              break;
            }
          }
        }
        var pickedLabel = (pickedPreCand && pickedPreCand.label) || preData.resolvedLabel || '';
        ch._healthyBackupQueue = Array.isArray(preData.healthyBackupUrls) ? preData.healthyBackupUrls.slice() : [];
        setCachedTvPreplay(ch.id, idx, {
          streamUrl: preData.resolvedStreamUrl,
          backupStreamUrl: preData.backupStreamUrl || '',
          healthyBackupUrls: ch._healthyBackupQueue,
          resolvedLabel: pickedLabel,
          selectedTrackIndex: matchedIdx,
          selectedTrackId: (pickedPreCand && pickedPreCand.id) || preData.selectedTrackId || ''
        });
        startMatchedLiveUrl(
          preData.resolvedStreamUrl,
          matchedIdx,
          preData.backupStreamUrl,
          pickedLabel
        );
        return;
      }
      var discarded = preData && preData.discardedTrackUrls;
      if (Array.isArray(discarded)) for (var di = 0; di < discarded.length; di++) discardedPreplayUrls[discarded[di]] = true;
      var remaining = probeList.filter(function (candidate) { return !discardedPreplayUrls[candidate.sourceUrl]; });
      var pending = (preData && preData.code === 'verification_pending') ||
        (preErr && /Timeout|Network error|HTTP (408|429|502|503|504)/i.test(String(preErr.message || '')));
      if (remaining.length && Date.now() + 1000 < preplayDeadline && (pending || remaining.length < probeList.length)) {
        probeList = remaining;
        preplayReq.tracks = probeList;
        setTimeout(runTunePreplay, pending ? 1000 : 0);
        return;
      }
      if (requiresMultiServerCheck) {
        // Never start unverified candidates one by one after a failed batch.
        showStandbyError(ch.name, tvT('noBroadcast'));
        return;
      }
      fallbackExtractSingleTrack();
      });
      if (activeTuneXhr) activeTuneXhr.timeout = Math.max(250, Math.min(8000, preplayDeadline - Date.now()));
    }
    runTunePreplay();
    return;
  }

  function fallbackExtractSingleTrack() {
    if (!isLocalPlayback || activeLiveChannel !== ch || tuneSeq !== activeTvTuneSeq) return;
    if (streamUrl.indexOf('/api/') === 0 || (rType === 'tdt_hls' && isDirectCorsPublicStream(streamUrl))) {
      startMatchedLiveUrl(streamUrl, idx, '', track.label);
      return;
    }

    var cachedExtract = getCachedLiveExtract(rType, streamUrl);
    if (cachedExtract) {
      startMatchedLiveUrl(cachedExtract.streamUrl, idx, '', track.label);
      return;
    }

    var q =
      'resolverType=' + encodeURIComponent(rType) +
      '&url=' + encodeURIComponent(streamUrl) +
      '&title=' + encodeURIComponent(ch.name || 'Live TV');

    activeTuneXhr = xhrJson('GET', '/api/extract/stream?' + q, null, function (err, data) {
      activeTuneXhr = null;
      if (!isLocalPlayback || activeLiveChannel !== ch || tuneSeq !== activeTvTuneSeq) return;
      if (!err && data && data.success && data.streamUrl) {
        setCachedLiveExtract(rType, streamUrl, data);
        startMatchedLiveUrl(data.streamUrl, idx, '', track.label);
        return;
      }
      if (typeof triggerPlaybackFailover === 'function') {
        triggerPlaybackFailover('Error al conectar señal');
      } else if (idx + 1 < ch.channels.length) {
        playTdtChannelOnTv(ch, idx + 1, true);
      } else if (ch.id) {
        startMatchedLiveUrl('/api/iptv/live/' + encodeURIComponent(ch.id) + '.m3u8', idx, '', 'IPTV');
      } else {
        showStandbyError(ch.name, tvT('noBroadcast'));
      }
    });
  }

  fallbackExtractSingleTrack();
}

function zapLiveChannel(step) {
  if (!activeLiveChannel || !catalogData.tdt.length) return;
  var pool = filterTdtChannels(activeLiveFilter);
  if (!pool.length) pool = catalogData.tdt;
  var curIdx = -1;
  for (var i = 0; i < pool.length; i++) {
    if (pool[i].id === activeLiveChannel.id) {
      curIdx = i;
      break;
    }
  }
  var nextIdx = curIdx === -1 ? 0 : (curIdx + step + pool.length) % pool.length;
  var nextCh = pool[nextIdx];
  if (nextCh) {
    playTdtChannelOnTv(nextCh, 0);
  }
}

// Mirror the mobile movie request contract (src/utils/movieRequest.ts).
function buildTvMovieRequest(movie, preferLang) {
  var values = {
    mediaType: 'movie',
    tmdbId: movie.tmdbId ? String(movie.tmdbId) : '',
    url: movie.movidyUrl || movie.gnulaUrl || movie.vestUrl || '',
    directUrl: movie.directPlaybackUrl || '',
    movidyUrl: movie.movidyUrl || '',
    gnulaUrl: movie.gnulaUrl || '',
    vestUrl: movie.vestUrl || '',
    preferLang: preferLang || 'ES',
    title: movie.title || ''
  };
  if (movie._forceEs) { values.preferLang = 'ES'; values.force = '1'; values.forceSpanish = '1'; }
  if (movie.originalTitle) values.origTitle = movie.originalTitle;
  if (movie.year && /^\d{4}$/.test(String(movie.year))) values.year = movie.year;
  return Object.keys(values).map(function (key) {
    return encodeURIComponent(key) + '=' + encodeURIComponent(String(values[key]));
  }).join('&');
}
function playMovieOnTv(movie, preferLang, resumeSec) {
  if (!movie) return;
  var lang = movie._forceEs ? 'ES' : (preferLang || 'ES');
  playLocalStream(movie.title, (movie.year || 'HD') + ' · ' + tvT('movieLabel'), buildTvMovieRequest(movie, lang), typeof tvMakeHistory === 'function' ? tvMakeHistory(movie, lang) : null, resumeSec);
}

function openSeriesModalOnTv(item) {
  if (!item) return;
  activeSeriesItem = item;
  activeSeriesSeason = item.seasonNumber || 1;
  if (item._forceEs) {
    activeSeriesLang = 'ES';
    var langPills = document.querySelectorAll('#sm-lang-row .series-pill-btn');
    for (var lp = 0; lp < langPills.length; lp++) {
      var dl = langPills[lp].getAttribute('data-lang');
      langPills[lp].className = 'series-pill-btn' + (dl === 'ES' ? ' active' : '');
    }
  }
  var smTitle = document.getElementById('sm-title');
  var smOverview = document.getElementById('sm-overview');
  var smBadge = document.getElementById('sm-badge');
  var smPoster = document.getElementById('sm-poster');
  var smSeasons = document.getElementById('sm-seasons-row');
  var smEpisodes = document.getElementById('sm-episodes-grid');

  smTitle.textContent = item.title || tvT('seriesLabel');
  smOverview.textContent = item.overview || tvT('loadingSeasons');
  if (typeof tvAttachSeriesFavorite === 'function') tvAttachSeriesFavorite(item, smOverview);
  smBadge.textContent = item.year ? tvT('smBadge') + ' · ' + item.year : tvT('smBadge');
  smPoster.src = item.poster || '/icon.svg';
  smSeasons.innerHTML = '';
  smEpisodes.innerHTML = '<div style="color:#adadb8;font-size:16px;padding:14px;">' + escapeHtml(tvT('loadingEpisodes')) + '</div>';
  seriesModal.style.display = 'block';

  if (!item.tmdbId) {
    smEpisodes.innerHTML = '<div style="color:#fda4af;font-size:16px;">' + escapeHtml(tvT('noTmdbId')) + '</div>';
    setTimeout(function () {
      var cBtn = document.getElementById('btn-close-series-modal');
      if (cBtn && cBtn.focus) cBtn.focus();
    }, 40);
    return;
  }
  loadTvSeriesSeason(item.tmdbId, activeSeriesSeason);
}

var tvSeriesRequestSequence = 0;
function loadTvSeriesSeason(tmdbId, seasonNum) {
  var requestId = ++tvSeriesRequestSequence;
  var requestedItem = activeSeriesItem;
  var smSeasons = document.getElementById('sm-seasons-row');
  var smEpisodes = document.getElementById('sm-episodes-grid');
  smEpisodes.innerHTML = '<div style="color:#adadb8;font-size:16px;padding:14px;">' + escapeHtml(tvT('loadingSeasonNum') + seasonNum) + '...</div>';
  var reqLang = activeSeriesItem && activeSeriesItem._forceEs ? 'es' : activeTvLang;

  xhrJson('GET', '/api/catalog/tv/' + encodeURIComponent(String(tmdbId)) + '?season=' + seasonNum + '&lang=' + encodeURIComponent(reqLang), null, function (err, res) {
    if (requestId !== tvSeriesRequestSequence || requestedItem !== activeSeriesItem || seriesModal.style.display !== 'block') return;
    if (err || !res || !res.details) {
      smEpisodes.innerHTML = '<div style="color:#fda4af;font-size:16px;">' + escapeHtml(tvT('episodesLoadErr')) + '</div>';
      return;
    }
    var details = res.details;
    activeSeriesDetails = details;
    if (details.overview) {
      document.getElementById('sm-overview').textContent = details.overview;
    }
    var seasons = Array.isArray(details.seasons) ? details.seasons : [];
    smSeasons.innerHTML = '';
    for (var i = 0; i < seasons.length; i++) {
      (function (s) {
        var sb = document.createElement('button');
        sb.type = 'button';
        sb.className = 'series-pill-btn' + (Number(s.seasonNumber) === Number(details.activeSeason || seasonNum) ? ' active' : '');
        sb.textContent = s.name || tvT('seasonFallback') + s.seasonNumber;
        sb.tabIndex = 0;
        sb.setAttribute('aria-pressed', Number(s.seasonNumber) === Number(details.activeSeason || seasonNum) ? 'true' : 'false');
        sb.onclick = function () {
          activeSeriesSeason = s.seasonNumber;
          loadTvSeriesSeason(tmdbId, s.seasonNumber);
        };
        smSeasons.appendChild(sb);
      })(seasons[i]);
    }

    var rawEps = Array.isArray(details.episodes) ? details.episodes : [];
    var eps = rawEps.slice().sort(function (a, b) {
      return (a.episodeNumber || 0) - (b.episodeNumber || 0);
    });
    smEpisodes.innerHTML = '';
    if (!eps.length) {
      smEpisodes.innerHTML = '<div style="color:#adadb8;font-size:16px;padding:14px;">' + escapeHtml(tvT('noEpisodesSeason')) + '</div>';
      return;
    }
    for (var j = 0; j < eps.length; j++) {
      (function (ep) {
        var eb = document.createElement('button');
        eb.type = 'button';
        eb.className = 'ep-tile-btn';
        eb.tabIndex = 0;
        var epNumStr = String(ep.episodeNumber < 10 ? '0' + ep.episodeNumber : ep.episodeNumber);
        eb.innerHTML =
          '<div class="ep-tile-num">' + ep.seasonNumber + 'x' + epNumStr + '</div>' +
          '<div class="ep-tile-title">' + escapeHtml(ep.title || tvT('episodeFallback') + ep.episodeNumber) + '</div>';
        eb.onclick = function () {
          unlockAudio();
          seriesModal.style.display = 'none';
          var q = [
            'mediaType=tv',
            'tmdbId=' + encodeURIComponent(String(details.tmdbId || tmdbId)),
            'season=' + encodeURIComponent(String(ep.seasonNumber)),
            'episode=' + encodeURIComponent(String(ep.episodeNumber)),
            'preferLang=' + encodeURIComponent(activeSeriesLang),
            'title=' + encodeURIComponent(details.title || activeSeriesItem.title || ''),
            'episodeTitle=' + encodeURIComponent(ep.title || '')
          ];
          var fields = ['movidyUrl', 'gnulaUrl', 'vestUrl', 'originalTitle', 'year'];
          for (var f = 0; f < fields.length; f++) {
            var field = fields[f];
            var value = details[field] || requestedItem[field];
            if (value && (field !== 'year' || /^\d{4}$/.test(String(value)))) q.push((field === 'originalTitle' ? 'origTitle' : field) + '=' + encodeURIComponent(String(value)));
          }
          if (requestedItem._forceEs) q.push('force=1', 'forceSpanish=1');
          q = q.join('&');
          playLocalStream(
            (details.title || activeSeriesItem.title) + ' (' + ep.seasonNumber + 'x' + epNumStr + ')',
            (ep.title || tvT('episodeFallback')) + ' · ' + activeSeriesLang,
            q,
            typeof tvMakeHistory === 'function' ? tvMakeHistory(requestedItem, activeSeriesLang, ep) : null,
            0
          );
        };
        smEpisodes.appendChild(eb);
      })(eps[j]);
    }
    setTimeout(function () {
      if (requestId !== tvSeriesRequestSequence || seriesModal.style.display !== 'block') return;
      var firstEpBtn = smEpisodes.querySelector('.ep-tile-btn');
      if (firstEpBtn && firstEpBtn.focus) firstEpBtn.focus();
    }, 60);
  });
}

// ===================================================================
// ES5 OTT POST-BOOT WARMUP (DIAL 54 PRIORITY #1), NEIGHBORS & -25s REPLAY
// ===================================================================
function triggerTvStreamWarmup(reasonStr, currentChId, neighborIds) {
  try {
    var xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/stream/warmup', true);
    xhr.setRequestHeader('Content-Type', 'application/json');
    var payload = {
      reason: String(reasonStr || 'tv_boot'),
      awaitNetwork: false
    };
    if (currentChId) payload.currentChannelId = String(currentChId);
    if (neighborIds && neighborIds.length) payload.neighborChannelIds = neighborIds;
    xhr.send(JSON.stringify(payload));
  } catch (e) {}
}

function triggerTvInstantReplay25s() {
  try {
    var vid = document.getElementById('video-el') || (typeof videoEl !== 'undefined' ? videoEl : null);
    if (vid && isFinite(vid.currentTime) && vid.currentTime > 26 && isFinite(vid.duration) && vid.duration > 30) {
      vid.currentTime = Math.max(0, vid.currentTime - 25);
      if (typeof showToast === 'function') showToast('Repetición -25s');
      return;
    }
    var activeChId = '';
    if (typeof currentLiveChannel !== 'undefined' && currentLiveChannel && currentLiveChannel.id) {
      activeChId = String(currentLiveChannel.id);
    }
    if (activeChId && typeof xhrJson === 'function') {
      xhrJson('GET', '/api/live-replay/' + encodeURIComponent(activeChId) + '/status', null, function (err, info) {
        if (!err && info && info.available && info.playlistUrl && typeof loadVideoStream === 'function') {
          if (typeof showToast === 'function') showToast('Repetición instantánea -25s');
          loadVideoStream(info.playlistUrl, { isReplay: true });
        } else if (vid && isFinite(vid.currentTime)) {
          vid.currentTime = Math.max(0, vid.currentTime - 25);
          if (typeof showToast === 'function') showToast('Rebobinado -25s');
        }
      });
      return;
    }
    if (vid && isFinite(vid.currentTime)) {
      vid.currentTime = Math.max(0, vid.currentTime - 25);
      if (typeof showToast === 'function') showToast('Rebobinado -25s');
    }
  } catch (e) {}
}

(function initTvOttWarmupAndReplay() {
  try {
    var btnReplay25 = document.getElementById('btn-dock-replay25');
    if (btnReplay25) {
      btnReplay25.onclick = function () {
        triggerTvInstantReplay25s();
      };
    }
    window.triggerTvInstantReplay25s = triggerTvInstantReplay25s;
    window.triggerTvStreamWarmup = triggerTvStreamWarmup;
    setTimeout(function () {
      triggerTvStreamWarmup('tv_boot_dial54', 'mplus-laliga', []);
    }, 600);
  } catch (e) {}
})();

