// ===================================================================
// PLAYER ENGINES (HLS.JS / MP4 / YOUTUBE / WEB EMBED + FAST ZAP)
// ===================================================================
var ytApiCallbacksQueue = [];
var ytApiLoadTimer = null;
var ytLoadGeneration = 0;
var ytPlayerInitializing = false;
function finishYouTubeApiLoad(err) {
  if (ytApiLoadTimer) { clearTimeout(ytApiLoadTimer); ytApiLoadTimer = null; }
  var pending = ytApiCallbacksQueue.slice();
  ytApiCallbacksQueue.length = 0;
  if (err) {
    var failed = document.getElementById('yt-api-script');
    if (failed && failed.parentNode) failed.parentNode.removeChild(failed);
  }
  for (var i = 0; i < pending.length; i++) {
    try { pending[i](err); } catch (e) {}
  }
}
function ensureYouTubeApi(cb) {
  if (window.YT && window.YT.Player) { cb(null); return; }
  ytApiCallbacksQueue.push(cb);
  if (ytApiLoadTimer) return;
  window.onYouTubeIframeAPIReady = function () { finishYouTubeApiLoad(null); };
  ytApiLoadTimer = setTimeout(function () { finishYouTubeApiLoad(new Error('YouTube API timeout')); }, 15000);
  if (!document.getElementById('yt-api-script')) {
    var tag = document.createElement('script');
    tag.id = 'yt-api-script';
    tag.async = true;
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.onerror = function () { finishYouTubeApiLoad(new Error('YouTube API unavailable')); };
    document.head.appendChild(tag);
  }
}
function applyPendingYouTubeVideo(player) {
  if (!player || currentMode !== 'youtube') return;
  var generation = ytLoadGeneration;
  player.loadVideoById({videoId: pendingYtVideoId, startSeconds: pendingYtStart});
  if (!pendingYtPlay && player.pauseVideo) {
    setTimeout(function () {
      if (currentMode === 'youtube' && generation === ytLoadGeneration && player === ytPlayer && !pendingYtPlay) player.pauseVideo();
    }, 400);
  }
  standbyOverlay.style.display = 'none';
}
function loadYouTubeVideo(videoId, startSec, shouldPlay) {
  var generation = ++ytLoadGeneration;
  pendingYtVideoId = videoId;
  pendingYtStart = Math.max(0, Math.floor(startSec || 0));
  pendingYtPlay = Boolean(shouldPlay);
  ensureYouTubeApi(function (err) {
    if (generation !== ytLoadGeneration || currentMode !== 'youtube' || currentUrl !== videoId) return;
    if (err) { showStandbyError(hudTitle.textContent || 'YouTube', tvT('noServerAvail')); return; }
    if (ytPlayer && ytReady && ytPlayer.loadVideoById) { applyPendingYouTubeVideo(ytPlayer); return; }
    if (ytPlayerInitializing) return;
    ytReady = false;
    ytPlayerInitializing = true;
    try {
      ytPlayer = new window.YT.Player('yt-player', {
        videoId: pendingYtVideoId,
        playerVars: { autoplay: 0, controls: 1, rel: 0, playsinline: 1, start: pendingYtStart },
        events: {
          onReady: function (ev) {
            ytReady = true;
            ytPlayerInitializing = false;
            if (currentMode !== 'youtube') { try { ev.target.stopVideo(); } catch (e) {} return; }
            try { ev.target.setVolume(Math.round(currentVolume * 100)); applyPendingYouTubeVideo(ev.target); } catch (e) { triggerPlaybackFailover('YouTube error'); }
          },
          onError: function () {
            ytPlayerInitializing = false;
            if (currentMode === 'youtube') triggerPlaybackFailover('YouTube error');
          }
        }
      });
    } catch (e) { ytPlayerInitializing = false; if (currentMode === 'youtube') triggerPlaybackFailover('YouTube error'); }
  });
}

var tvNativeHlsAttemptActive = false;
var tvNativeHlsTimer = null;
var tvHlsRetryTimer = null;
var tvFailoverTimer = null;
var tvPairedBackupXhr = null;
var tvTurboBypassedUrls = {};

function tvHasTurboBypass(url) {
  return /[?&]turbo_bypass=1(?:&|#|$)/i.test(String(url || ''));
}

function tvAppendTurboBypass(url) {
  var raw = String(url || '').trim();
  if (!raw || tvHasTurboBypass(raw)) return raw;
  var hashIdx = raw.indexOf('#');
  var base = hashIdx >= 0 ? raw.slice(0, hashIdx) : raw;
  var hash = hashIdx >= 0 ? raw.slice(hashIdx) : '';
  return base + (base.indexOf('?') === -1 ? '?' : '&') + 'turbo_bypass=1' + hash;
}

var tvTurboSawActiveTraffic = false;

function tvInspectTurboRouteHeader(data) {
  if (!data || !data.networkDetails) return;
  var net = data.networkDetails;
  if (typeof net.responseURL === 'string' && net.responseURL.indexOf('/api/turbostream/media/') !== -1) {
    tvTurboSawActiveTraffic = true;
  }
  if (typeof net.getResponseHeader === 'function') {
    try {
      var routeHdr = String(net.getResponseHeader('X-Riffan-Media-Route') || '').toLowerCase();
      if (routeHdr) {
        if (routeHdr.indexOf('turbostream') === 0) tvTurboSawActiveTraffic = true;
        if (typeof tvPlaybackHealth !== 'undefined' && tvPlaybackHealth) {
          tvPlaybackHealth.routeMode = routeHdr;
        }
      }
    } catch (eHdr) {}
  }
}

function tvIsTurboEdgeFailure(data) {
  if (!data) return false;
  var urlCandidates = [
    data.response && data.response.url,
    data.networkDetails && data.networkDetails.responseURL,
    data.context && data.context.url,
    data.frag && data.frag.url
  ];
  var isTurboUrl = false;
  for (var i = 0; i < urlCandidates.length; i++) {
    if (typeof urlCandidates[i] === 'string' && urlCandidates[i].indexOf('/api/turbostream/media/') !== -1) {
      isTurboUrl = true;
      break;
    }
  }
  if (isTurboUrl) tvTurboSawActiveTraffic = true;
  var recoveryHdr = '';
  if (data.networkDetails && typeof data.networkDetails.getResponseHeader === 'function') {
    try {
      recoveryHdr = String(data.networkDetails.getResponseHeader('X-Riffan-Turbo-Recovery') || '').toLowerCase();
    } catch (eHdr) {}
  }
  if (recoveryHdr === 'fallback-required') return true;
  if (!isTurboUrl) return false;
  var status = (data.response && typeof data.response.code === 'number') ? data.response.code : 0;
  if (status === 502 || status === 503 || status === 504 || status === 404 || status === 410) {
    return true;
  }
  return Boolean(data.fatal && data.type === (window.Hls && window.Hls.ErrorTypes ? window.Hls.ErrorTypes.NETWORK_ERROR : 'networkError'));
}

function tvTriggerControlledTurboBypass(vsTitle, vsSub, isLiveFlag) {
  if (!currentUrl || tvHasTurboBypass(currentUrl) || tvTurboBypassedUrls[currentUrl]) return false;
  tvTurboBypassedUrls[currentUrl] = true;
  if (typeof tvPlaybackHealth !== 'undefined' && tvPlaybackHealth) {
    tvPlaybackHealth.recoveryAttempts += 1;
    tvPlaybackHealth._recoveryPending = true;
  }
  var bypassResumeSec = (!isLiveFlag && videoEl && isFinite(videoEl.currentTime) && videoEl.currentTime > 1)
    ? Math.floor(videoEl.currentTime)
    : 0;
  var legacyUrl = tvAppendTurboBypass(currentUrl);
  destroyHls();
  applyVideoState({
    mode: 'hls',
    url: legacyUrl,
    title: vsTitle || (hudTitle ? hudTitle.textContent : ''),
    subtitle: vsSub || (hudSub ? hudSub.textContent : ''),
    currentTime: bypassResumeSec,
    isPlaying: true,
    isLive: Boolean(isLiveFlag),
    _internalFailover: true
  }, true);
  return true;
}

function clearTvFailoverTimer() {
  if (tvFailoverTimer) {
    clearTimeout(tvFailoverTimer);
    tvFailoverTimer = null;
  }
  clearTvStandbyAutoRetry();
}

function clearTvHlsRetryTimer() {
  if (tvHlsRetryTimer) {
    clearTimeout(tvHlsRetryTimer);
    tvHlsRetryTimer = null;
  }
}

function destroyHls() {
  tvNativeHlsAttemptActive = false;
  if (tvNativeHlsTimer) {
    clearTimeout(tvNativeHlsTimer);
    tvNativeHlsTimer = null;
  }
  clearTvHlsRetryTimer();
  if (videoEl) {
    videoEl.onloadedmetadata = null;
    videoEl.onloadeddata = null;
    videoEl.onerror = null;
  }
  if (hlsInstance) {
    try { hlsInstance.destroy(); } catch (e) {}
    hlsInstance = null;
  }
  // Release Tizen/webOS hardware decoder surface cleanly on teardown
  if (videoEl) {
    try {
      videoEl.pause();
      videoEl.removeAttribute('src');
      videoEl.load();
    } catch (eRelease) {}
  }
}

function clearEmbedFrame() {
  if (embedFrame) embedFrame.onload = null;
  if (embedWrap) embedWrap.style.display = 'none';
  if (embedFrame) {
    try { embedFrame.src = 'about:blank'; } catch (e) {}
  }
}

function extractTvTrackHostKey(rawUrl) {
  var s = String(rawUrl || '').trim();
  if (!s) return '';
  if (s.indexOf('/api/hls-proxy') !== -1 || s.indexOf('/api/dvb-live') !== -1) {
    var mUrl = s.match(/[?&]url=([^&]+)/);
    if (mUrl && mUrl[1]) {
      try { s = decodeURIComponent(mUrl[1]); } catch (e) { s = mUrl[1]; }
    }
  }
  var belixMatch = s.match(/\/api\/belix\/stream\/(\d+)/i);
  if (belixMatch && belixMatch[1]) {
    return 'belix://stream/' + belixMatch[1];
  }
  var dvbMatch = s.match(/90\.163\.85\.113:8093\/stream\/(\d+)/i);
  if (dvbMatch && dvbMatch[1]) {
    return 'dvb://90.163.85.113:8093/stream/' + dvbMatch[1];
  }
  return s.split('#')[0].split('?')[0].toLowerCase();
}

function clearVideoWatchdog() {
  if (videoWatchdogTimer) {
    clearTimeout(videoWatchdogTimer);
    videoWatchdogTimer = null;
  }
}

var tvStandbyAutoRetryTimer = null;
var tvStandbyRetryCount = 0;
var tvHealthyStreakSince = 0;

function clearTvStandbyAutoRetry() {
  if (tvStandbyAutoRetryTimer) {
    clearTimeout(tvStandbyAutoRetryTimer);
    tvStandbyAutoRetryTimer = null;
  }
}

function scheduleTvStandbyAutoRetry(ch) {
  clearTvStandbyAutoRetry();
  if (!ch || !isLocalPlayback || isPaired || activeScreen !== 'player') return;
  if (tvStandbyRetryCount >= 8) return;
  var delayMs = tvStandbyRetryCount < 3 ? 6500 : 12000;
  tvStandbyAutoRetryTimer = setTimeout(function () {
    tvStandbyAutoRetryTimer = null;
    if (activeScreen !== 'player' || !isLocalPlayback || isPaired || activeLiveChannel !== ch) return;
    tvStandbyRetryCount += 1;
    tvAutoResyncState = { key: '', attempts: [], last: 0 };
    activeLiveFailedTrackIdxs = {};
    activeLiveFailedHostKeys = {};
    ch._inPlaceRecoveryAttempted = false;
    ch._stage2ManifestRetried = false;
    if (ch.id && typeof clearTvChannelBadTracks === 'function') {
      clearTvChannelBadTracks(ch.id);
    }
    if (ch.id && typeof clearCachedTvPreplay === 'function') {
      clearCachedTvPreplay(ch.id);
    }
    playTdtChannelOnTv(ch, 0);
  }, delayMs);
}

var videoAudioOnlyStartedAt = 0;
var videoStableAnchorTime = -1;
var videoStableAnchorSince = 0;
var videoStableTrackSaved = false;
var tvLastPairedSourceUrl = '';
var tvPairedChannelFailoverKey = '';

function resetStablePlaybackTracker() {
  videoStableAnchorTime = -1;
  videoStableAnchorSince = 0;
  videoStableTrackSaved = false;
  tvHealthyStreakSince = 0;
}

var videoNoAudioStartedAt = 0;
var videoNoAudioAnchorTime = 0;
var videoNoAudioTranscodeRetriedUrl = '';
var videoStallReconnectTried = false;
var tvAutoResyncState = {key:'',attempts:[],last:0};
var tvLivePlayRequested = false;
var tvFrameWatch = { count: null, since: 0 };
var tvUnexpectedPauseAt = 0;

function stopLiveStallMonitor() {
  if (videoStallWatchInterval) {
    clearInterval(videoStallWatchInterval);
    videoStallWatchInterval = null;
  }
  videoLastProgressTime = -1;
  videoStallStartedAt = 0;
  videoAudioOnlyStartedAt = 0;
  videoNoAudioStartedAt = 0;
  videoNoAudioAnchorTime = 0;
  videoStallReconnectTried = false;
  tvHealthyStreakSince = 0;
  tvFrameWatch = { count: null, since: 0 };
  tvUnexpectedPauseAt = 0;
}

// Only restart a live stream when playback really stopped; a depleted buffer
// must not bypass the recovery timer simply because readyState dropped.
function tvLiveRecoveryStage(elapsed, attempted, googleTv) {
  if (elapsed >= (googleTv ? 19000 : 13000)) return 2;
  if (!attempted && elapsed >= (googleTv ? 8500 : 5500)) return 1;
  return 0;
}
// Jump only a tiny discontinuity into already buffered media. Never seek across
// a missing segment or override an intentional seek / paused stream.
function tvNextBufferedGap(ranges, time) {
  if (!ranges || !isFinite(time)) return null;
  try {
    for (var i = 0; i < ranges.length; i++) {
      var start = ranges.start(i), end = ranges.end(i);
      if (time >= start && time < end - 0.05) return null;
      var gap = start - time;
      if (gap > 0 && gap <= 0.5 && end - start >= 0.25) return start + 0.03;
    }
  } catch (e) {}
  return null;
}
// A bounded re-tune uses the same resolution path as the manual Resync
// button. Keep the budget across applyVideoState / decoder restarts.
function tvCanAutoResync(state,key,now) {
  if(state.key!==key){state.key=key;state.attempts=[];state.last=0;}
  state.attempts=state.attempts.filter(function(t){return now-t<120000;});
  if(state.attempts.length>=3 || (state.last && now-state.last<18000))return false;
  state.last=now;state.attempts.push(now);return true;
}
function tryTvAutoResync() {
  if(activeScreen!=='player'||!currentIsLive||!isLocalPlayback||isPaired||!activeLiveChannel||autoFailoverLock)return false;
  var ch=activeLiveChannel;
  var key=String(ch.id||ch.name||currentUrl);
  if(!tvCanAutoResync(tvAutoResyncState,key,Date.now()))return false;
  ch._inPlaceRecoveryAttempted = false;
  ch._stage2ManifestRetried = false;
  if(ch.id&&typeof clearTvChannelBadTracks==='function')clearTvChannelBadTracks(ch.id);
  if(ch.id&&typeof clearCachedTvPreplay==='function')clearCachedTvPreplay(ch.id);
  // Refresh the actual source, not a potentially expired HLS manifest.
  playTdtChannelOnTv(ch,activeLiveTrackIdx,true);
  return true;
}
// Older Tizen engines may expose only webkitDecodedFrameCount. A zero or
// unavailable counter is not evidence of a freeze.
function tvReadFrameCount(video) {
  try {
    if (typeof video.getVideoPlaybackQuality === 'function') {
      var quality = video.getVideoPlaybackQuality();
      if (quality && isFinite(quality.totalVideoFrames) && quality.totalVideoFrames > 0) {
        return Math.max(0, quality.totalVideoFrames - (quality.droppedVideoFrames || 0));
      }
    }
    if (typeof video.webkitDecodedFrameCount === 'number' && video.webkitDecodedFrameCount > 0) {
      return Math.max(0, video.webkitDecodedFrameCount - (video.webkitDroppedFrameCount || 0));
    }
  } catch (e) {}
  return null;
}
function tvFrameFreezeMs(state, count, now) {
  if (count === null || !isFinite(count) || count <= 0) {
    state.count = null; state.since = 0; return 0;
  }
  if (state.count === null || state.count !== count) {
    state.count = count; state.since = now; return 0;
  }
  return Math.max(0, now - state.since);
}
function tvSetUserPlaybackIntent(playing) {
  tvLivePlayRequested = Boolean(playing);
  tvUnexpectedPauseAt = 0;
  tvFrameWatch = {count:null,since:0};
  videoStallStartedAt = 0;
  videoStallReconnectTried = false;
  videoLastProgressTime = -1;
}
function startLiveStallMonitor() {
  stopLiveStallMonitor();
  videoStallWatchInterval = setInterval(function () {
    if (
      activeScreen !== 'player' ||
      !currentIsLive ||
      !videoEl ||
      !tvLivePlayRequested ||
      autoFailoverLock ||
      (currentMode !== 'hls' && currentMode !== 'direct')
    ) {
      videoStallStartedAt = 0;
      videoAudioOnlyStartedAt = 0;
      videoNoAudioStartedAt = 0;
      videoStallReconnectTried = false;
      tvFrameWatch = {count:null,since:0};
      tvUnexpectedPauseAt = 0;
      return;
    }
    var nowMs = Date.now();
    var samsung = typeof isTizenDevice !== 'undefined' && isTizenDevice;
    // Never auto-resume a deliberate pause or a paired session. Only recover
    // a local live decoder which previously produced video.
    if (videoEl.paused || videoEl.ended) {
      tvHealthyStreakSince = 0;
      if (samsung && isLocalPlayback && !isPaired && (videoLastProgressTime >= 0 || videoEl.ended)) {
        if (!tvUnexpectedPauseAt) tvUnexpectedPauseAt = nowMs;
        if (nowMs - tvUnexpectedPauseAt >= 4500 && tryTvAutoResync()) return;
      }
      return;
    }
    tvUnexpectedPauseAt = 0;
    // Recover video pipeline in-place if audio plays while videoWidth stays 0; never switch live signals automatically
    if (videoEl.readyState >= 2 && (!videoEl.videoWidth || videoEl.videoWidth === 0)) {
      tvHealthyStreakSince = 0;
      if (!videoAudioOnlyStartedAt) {
        videoAudioOnlyStartedAt = nowMs;
      } else if (nowMs - videoAudioOnlyStartedAt >= 7500) {
        videoAudioOnlyStartedAt = nowMs;
        if (tvTurboSawActiveTraffic && tvTriggerControlledTurboBypass('', '', true)) {
          return;
        }
        if (hlsInstance && typeof hlsInstance.recoverMediaError === 'function') {
          try { hlsInstance.recoverMediaError(); } catch (eRec) {}
        }
      }
      return;
    }
    videoAudioOnlyStartedAt = 0;
    // Wait for initial metadata, but monitor rebuffering after playback has started.
    if (videoLastProgressTime < 0 && (videoEl.readyState < 2 || !videoEl.videoWidth)) return;
    if (videoEl.seeking) { tvHealthyStreakSince = 0; videoStallStartedAt = 0; videoLastProgressTime = -1; tvFrameWatch = {count:null,since:0}; return; }
    var curT = Number(videoEl.currentTime || 0);
    // A Samsung decoder can freeze video while the audio/media clock moves.
    if (samsung && isLocalPlayback && !isPaired && videoEl.videoWidth > 0) {
      var freezeMs = tvFrameFreezeMs(tvFrameWatch, tvReadFrameCount(videoEl), nowMs);
      if (freezeMs >= 6000) {
        tvHealthyStreakSince = 0;
        if (tryTvAutoResync()) return;
        // Do not count audio-only clock progress as a healthy video streak.
        return;
      }
    }

    if (videoLastProgressTime < 0 || Math.abs(curT - videoLastProgressTime) >= 0.05) {
      videoLastProgressTime = curT;
      videoStallStartedAt = 0;
      videoStallReconnectTried = false;
      if (!tvHealthyStreakSince) {
        tvHealthyStreakSince = nowMs;
      } else if (nowMs - tvHealthyStreakSince >= 30000) {
        tvAutoResyncState = { key: tvAutoResyncState.key || '', attempts: [], last: 0 };
        tvStandbyRetryCount = 0;
        if (activeLiveChannel) {
          activeLiveChannel._inPlaceRecoveryAttempted = false;
          activeLiveChannel._stage2ManifestRetried = false;
        }
        if (Object.keys(activeLiveFailedTrackIdxs).length > 0 || Object.keys(activeLiveFailedHostKeys).length > 0) {
          activeLiveFailedTrackIdxs = {};
          activeLiveFailedHostKeys = {};
        }
      }
      if (!videoStableTrackSaved && activeLiveChannel && activeLiveChannel.id && typeof saveTvGoodTrackIndex === 'function') {
        if (videoStableAnchorTime < 0) {
          videoStableAnchorTime = curT;
          videoStableAnchorSince = nowMs;
        } else if (curT - videoStableAnchorTime >= 1.5 && nowMs - videoStableAnchorSince >= 3500) {
          videoStableTrackSaved = true;
          saveTvGoodTrackIndex(activeLiveChannel.id, activeLiveTrackIdx);
        }
      }
      return;
    }
    tvHealthyStreakSince = 0;
    if (!videoStallStartedAt) {
      videoStallStartedAt = nowMs;
      return;
    }
    var stalledElapsedMs = nowMs - videoStallStartedAt;
    // Give transient buffering a chance to resolve first. If the media clock
    // remains stuck, use a fresh channel resolution (including Google TV).
    if (stalledElapsedMs >= (hlsInstance ? 30000 : (samsung ? 6500 : 10000)) && activeLiveChannel && isLocalPlayback && !isPaired) {
      if (tryTvAutoResync()) return;
    }
    var recoveryStage = tvLiveRecoveryStage(stalledElapsedMs, videoStallReconnectTried, typeof isGoogleTvDevice !== 'undefined' && isGoogleTvDevice);
    if (recoveryStage === 1) {
      videoStallReconnectTried = true;
      if (hlsInstance) {
        var gap = tvNextBufferedGap(videoEl.buffered, curT);
        if (gap !== null) { try { videoEl.currentTime = gap; } catch (eGap) {} }
        // HLS owns transient retries. Never abort a fragment download in stage 1.
        return;
      }
      return;
    }
    if (recoveryStage === 2) {
      // Give HLS fragment retries and the buffered media priority over retuning.
      if (hlsInstance && stalledElapsedMs < 35000) return;
      videoStallStartedAt = nowMs;
      videoStallReconnectTried = false;
      if (activeLiveChannel && isLocalPlayback && !isPaired) {
        if (samsung && !activeLiveChannel._stage2ManifestRetried && hlsInstance && currentUrl) {
          activeLiveChannel._stage2ManifestRetried = true;
          try {
            hlsInstance.startLoad(curT > 0 ? curT : -1);
            return;
          } catch (eStage2) {}
        }
        // Bounded retunes have already been attempted; don't keep reloading
        // the same stale manifest in an endless loop.
        triggerPlaybackFailover('Automatic live recovery exhausted');
        return;
      }
      if (hlsInstance && currentUrl) {
        try {
          hlsInstance.stopLoad();
          hlsInstance.loadSource(currentUrl);
          hlsInstance.startLoad(-1);
        } catch (eReload) {}
      } else if (currentUrl) {
        try {
          videoEl.src = currentUrl;
          videoEl.load();
          playVideoSafely(0, true);
        } catch (eDirect) {}
      }
    }
  }, 1500);
}

var tvVisualWatchdogTimer = null;
var tvVisualWatchdogXhr = null;
var tvVisualWatchdogStartedAt = 0;
var tvVisualWatchdogSeq = 0;
var tvVisualConfirmedUrl = '';
var tvVisualSlateCountUrl = '';
var tvVisualSlateCount = 0;
var tvVisualAutoSwitchedAt = {};

function stopLiveVisualWatchdog() {
  tvVisualWatchdogSeq += 1;
  if (tvVisualWatchdogTimer) {
    clearTimeout(tvVisualWatchdogTimer);
    tvVisualWatchdogTimer = null;
  }
  if (tvVisualWatchdogXhr) {
    try {
      tvVisualWatchdogXhr._aborted = true;
      tvVisualWatchdogXhr.abort();
    } catch (e) {}
    tvVisualWatchdogXhr = null;
  }
  tvVisualSlateCount = 0;
}

function isTvVisualInspectableChannel() {
  if (!currentIsLive || activeScreen !== 'player') return false;
  if (currentMode !== 'hls' && currentMode !== 'direct') return false;
  var ch = activeLiveChannel;
  var cid = ch && ch.id ? String(ch.id).toLowerCase() : '';
  if (cid.indexOf('fut-') === 0 || cid.indexOf('mux-') === 0) return true;
  var blob = (
    (ch && ch.name ? ch.name : '') + ' ' +
    (ch && ch.category ? ch.category : '') + ' ' +
    (hudTitle && hudTitle.textContent ? hudTitle.textContent : '') + ' ' +
    (hudSub && hudSub.textContent ? hudSub.textContent : '')
  ).toLowerCase();
  return /\b(?:laliga|dazn|movistar|m\+\s*(?:liga|deportes|campeones|vamos|plus)|espn|dsports|tnt\s*sports|sky\s*sports|bein|eurosport|rbtv|hypermotion|nhl|nba|nfl|mlb|gol\s*play|teledeporte|vamos|sport\s*tv|f1|motogp|ufc|combat|uk_sports|tnt_space|rbtv_sports)\b/i.test(blob);
}

function startLiveVisualWatchdog() {
  stopLiveVisualWatchdog();
  if (!isTvVisualInspectableChannel() || !currentUrl) return;
  if (currentUrl.indexOf('/api/providers/live/') !== -1) return;
  if (tvVisualConfirmedUrl === currentUrl) return;

  var watchUrl = currentUrl;
  var watchSeq = tvVisualWatchdogSeq;
  tvVisualWatchdogStartedAt = Date.now();
  tvVisualSlateCountUrl = watchUrl;
  tvVisualSlateCount = 0;

  var scheduleCheck = function (delayMs) {
    if (watchSeq !== tvVisualWatchdogSeq) return;
    if (tvVisualWatchdogTimer) clearTimeout(tvVisualWatchdogTimer);
    tvVisualWatchdogTimer = setTimeout(runCheck, delayMs);
  };

  var runCheck = function () {
    if (watchSeq !== tvVisualWatchdogSeq || currentUrl !== watchUrl || activeScreen !== 'player') return;
    if (Date.now() - tvVisualWatchdogStartedAt > 35000) return;

    var ch = activeLiveChannel;
    var tracks = ch && Array.isArray(ch.channels) ? ch.channels : [];
    var curTr = tracks[activeLiveTrackIdx];
    var activeSrc = (curTr && (curTr.sourceUrl || curTr.resolvedStreamUrl)) || watchUrl;
    var payloadTracks = [];
    if (tracks.length > 0) {
      for (var i = 0; i < Math.min(tracks.length, 10); i++) {
        var tr = tracks[i];
        if (!tr) continue;
        payloadTracks.push({
          sourceUrl: tr.sourceUrl || tr.resolvedStreamUrl || tr.url || '',
          resolvedStreamUrl: i === activeLiveTrackIdx ? watchUrl : undefined,
          resolverType: tr.resolverType || 'tdt_hls'
        });
      }
    } else {
      payloadTracks.push({
        sourceUrl: activeSrc,
        resolvedStreamUrl: watchUrl,
        resolverType: 'tdt_hls'
      });
    }

    if (tvVisualWatchdogXhr) {
      try { tvVisualWatchdogXhr.abort(); } catch (e) {}
      tvVisualWatchdogXhr = null;
    }

    tvVisualWatchdogXhr = xhrJson(
      'POST',
      '/api/verify/visual-health',
      { activeUrl: activeSrc, tracks: payloadTracks },
      function (err, data) {
        tvVisualWatchdogXhr = null;
        if (watchSeq !== tvVisualWatchdogSeq || currentUrl !== watchUrl || activeScreen !== 'player') return;
        if (err || !data || !data.success) {
          if (Date.now() - tvVisualWatchdogStartedAt <= 35000) scheduleCheck(8000);
          return;
        }
        var st = data.activeStatus || 'unknown';
        if (st === 'live_match' || st === 'live_broadcast_other') {
          tvVisualConfirmedUrl = watchUrl;
          tvVisualSlateCount = 0;
          return;
        }
        if (st === 'slate_waiting' && Date.now() - tvVisualWatchdogStartedAt <= 35000) {
          // Keep TV locked onto the user-selected channel/signal; do not auto-switch channels or kill active playback
          return;
        }
        tvVisualSlateCount = 0;
        if (Date.now() - tvVisualWatchdogStartedAt <= 35000) {
          scheduleCheck(st === 'unknown' ? 5000 : 12000);
        }
      }
    );
  };

  scheduleCheck(3500);
}

// Match the mobile direct-play policy on Android TV. Keep explicit AAC
// conversion requests and existing compatibility handling for older TVs,
// while skipping forced per-segment remuxing on clean AAC public CDNs.
function tvShouldForceAac(url, smartTv, googleTv) {
  if (!smartTv || googleTv || !/^\/api\/hls-proxy/i.test(url) || /[?&]aac=1(?:&|$)/.test(url)) return false;
  var decoded = String(url || '');
  try { decoded = decodeURIComponent(decoded); } catch (eDec) {}
  if (/(?:otteravision\.com|ottera\.tv|rtvelivestream\.rtve\.es|3catdirectes\.cat|eitb\.eus|rmtv\.akamaized\.net|lovetv\.es|samsung\.wurl\.tv|samsungtvplus|pluto\.tv|amagi\.tv|plex\.tv)/i.test(decoded)) {
    return false;
  }
  return true;
}
var tvPlaybackHealth = {
  started: false,
  startedAtMs: 0,
  firstFrameMs: null,
  waitingAt: 0,
  stalls: 0,
  stallMs: 0,
  decodeErrors: 0,
  recoveryAttempts: 0,
  recoverySucceeded: 0,
  effectiveHeight: 0,
  routeMode: 'unknown',
  lastError: '',
  baseDropped: 0,
  baseTotal: 0,
  _recoveryPending: false
};
function tvReadFrameQuality(video) {
  try {
    if (video && typeof video.getVideoPlaybackQuality === 'function') {
      var quality = video.getVideoPlaybackQuality();
      return { dropped:Number(quality.droppedVideoFrames)||0, total:Number(quality.totalVideoFrames)||0 };
    }
  } catch (e) {}
  return { dropped:0,total:0 };
}
function tvCanResumeBuffered(status, elapsed) {
  return elapsed >= 15000 && (!status || status < 400 || status === 408 || status === 424 || status >= 500);
}

function tvBufferedAhead(video) {
  if (!video || !video.buffered) return 0;
  var t = Number(video.currentTime);
  try {
    for (var i=0;i<video.buffered.length;i++) {
      if (t >= video.buffered.start(i)-0.05 && t <= video.buffered.end(i)) return Math.max(0,video.buffered.end(i)-t);
    }
  } catch (e) {}
  return 0;
}
function resetTvPlaybackHealth() {
  var q=tvReadFrameQuality(videoEl);
  tvTurboSawActiveTraffic = false;
  tvPlaybackHealth={
    started:false,
    startedAtMs:Date.now(),
    firstFrameMs:null,
    waitingAt:0,
    stalls:0,
    stallMs:0,
    decodeErrors:0,
    recoveryAttempts:0,
    recoverySucceeded:0,
    effectiveHeight:0,
    routeMode:'unknown',
    lastError:'',
    baseDropped:q.dropped,
    baseTotal:q.total,
    _recoveryPending:false
  };
  try { window.__riffanTvPlaybackQoe = tvPlaybackHealth; } catch (eQoe) {}
}
function tvRecordWaiting() {
  if(activeScreen!=='player' || !tvPlaybackHealth.started || videoEl.paused || videoEl.seeking || tvPlaybackHealth.waitingAt) return;
  tvPlaybackHealth.waitingAt=Date.now();
  tvPlaybackHealth.stalls++;
}
function tvRecordPlaying() {
  if(activeScreen!=='player') return;
  if(tvPlaybackHealth.waitingAt) {
    tvPlaybackHealth.stallMs+=Math.max(0,Date.now()-tvPlaybackHealth.waitingAt);
    tvPlaybackHealth.waitingAt=0;
  }
  tvPlaybackHealth.started=true;
}
function showTvPlaybackHealth() {
  if(!videoEl || (currentMode!=='hls' && currentMode!=='direct')) return;
  var q=tvReadFrameQuality(videoEl), health=tvPlaybackHealth;
  var dropped=q.dropped>=health.baseDropped?q.dropped-health.baseDropped:q.dropped;
  var total=q.total>=health.baseTotal?q.total-health.baseTotal:q.total;
  var stallMs=health.stallMs+(health.waitingAt?Date.now()-health.waitingAt:0);
  var engine=hlsInstance?'HLS.js':'Native';
  var info=engine+' · Buffer '+tvBufferedAhead(videoEl).toFixed(1)+'s · '+tvEpgCopy('Cortes','Talls','Stalls')+' '+health.stalls+' ('+(stallMs/1000).toFixed(1)+'s) · '+tvEpgCopy('Fotogramas perdidos','Fotogrames perduts','Dropped frames')+' '+(total?dropped+'/'+total:'—');
  if(health.lastError)info+=' · '+health.lastError;
  showToast(info);
}
var tvPresentationClock = null;
var tvPresentationAdvanced = false;
function markVideoFrameActive() {
  if (!videoEl || !videoEl.videoWidth || videoEl.paused || videoEl.seeking || videoEl.readyState < 2 || !tvPresentationAdvanced || activeTuneXhr) {
    return;
  }
  if (tvPlaybackHealth.firstFrameMs === null && tvPlaybackHealth.startedAtMs > 0) {
    tvPlaybackHealth.firstFrameMs = Math.max(0, Date.now() - tvPlaybackHealth.startedAtMs);
  }
  if (videoEl.videoHeight > 0 && !tvPlaybackHealth.effectiveHeight) {
    tvPlaybackHealth.effectiveHeight = videoEl.videoHeight;
  }
  if (tvPlaybackHealth._recoveryPending) {
    tvPlaybackHealth._recoveryPending = false;
    tvPlaybackHealth.recoverySucceeded += 1;
  }
  clearVideoWatchdog();
  clearTvStandbyAutoRetry();
  autoFailoverLock = false;
  videoAudioOnlyStartedAt = 0;
  // Metadata/canplay may fire repeatedly without advancing playback. Only
  // the stall monitor can reset the timer on real media clock progress.
  if (videoLastProgressTime < 0) videoLastProgressTime = Number(videoEl.currentTime || 0);
  if (standbyOverlay && standbyOverlay.style.display !== 'none') {
    if (!finishTvConnectionProgress()) standbyOverlay.style.display = 'none';
  }
  syncPlayPauseButton();
}

if (videoEl) {
  videoEl.addEventListener('waiting', tvRecordWaiting);
  videoEl.addEventListener('ended', function () {
    if (tvLivePlayRequested && currentIsLive && (currentMode==='hls'||currentMode==='direct') && activeScreen==='player') tryTvAutoResync();
  });
  videoEl.addEventListener('playing', function () {
    tvRecordPlaying();
    if (videoEl.videoWidth > 0) markVideoFrameActive();
  });
  videoEl.addEventListener('resize', function () {
    if (videoEl.videoWidth > 0 && !videoEl.paused) markVideoFrameActive();
  });
  videoEl.addEventListener('canplay', function () {
    if (videoEl.videoWidth > 0 && !videoEl.paused) markVideoFrameActive();
  });
  videoEl.addEventListener('pause', syncPlayPauseButton);
  videoEl.addEventListener('loadeddata', function () {
    if (videoEl.videoWidth > 0) markVideoFrameActive();
  });
  videoEl.addEventListener('seeking', function () { tvPresentationClock = null; });
  videoEl.addEventListener('loadstart', function () { tvPresentationClock = null; tvPresentationAdvanced = false; });
  videoEl.addEventListener('timeupdate', function () {
    if (!videoEl.paused && !videoEl.seeking && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
      var time = Number(videoEl.currentTime);
      if (tvPresentationClock === null || time < tvPresentationClock) tvPresentationClock = time;
      else if (time - tvPresentationClock >= 0.12) {
        var firstAdvance = !tvPresentationAdvanced;
        tvPresentationAdvanced = true;
        tvPresentationClock = time;
        if (firstAdvance || (standbyOverlay && standbyOverlay.style.display !== 'none')) markVideoFrameActive();
      }
    }
    if (!currentIsLive && videoEl.duration && !isNaN(videoEl.duration) && videoEl.duration > 0) {
      if (dockTimeCur) dockTimeCur.textContent = formatSecClock(videoEl.currentTime || 0);
      if (dockTimeDur) dockTimeDur.textContent = formatSecClock(videoEl.duration);
      if (dockProgressFill) {
        var pct = Math.min(100, Math.max(0, (videoEl.currentTime / videoEl.duration) * 100));
        dockProgressFill.style.width = pct.toFixed(1) + '%';
      }
    }
  });
  videoEl.addEventListener('error', function () {
    if (videoEl.error) tvPlaybackHealth.lastError = 'Media '+videoEl.error.code;
    if (tvNativeHlsAttemptActive) return;
    if (currentMode === 'idle' || currentMode === 'embed' || currentMode === 'youtube') return;
    if (
      !isLocalPlayback &&
      currentMode === 'hls' &&
      currentUrl &&
      currentUrl.indexOf('/api/hls-proxy') !== -1 &&
      currentUrl.indexOf('abs=1') === -1 &&
      !activeLiveChannel
    ) {
      var absUrl = currentUrl + (currentUrl.indexOf('?') === -1 ? '?' : '&') + 'abs=1';
      applyVideoState({
        mode: 'hls',
        url: absUrl,
        title: hudTitle.textContent,
        subtitle: hudSub.textContent,
        currentTime: videoEl.currentTime || 0,
        isPlaying: true,
        isLive: currentIsLive,
        _internalFailover: true
      }, true);
      return;
    }
    triggerPlaybackFailover('Video decode error');
  });
}

function playVideoSafely(targetResumeSec, shouldPlay) {
  if (targetResumeSec > 3) {
    try {
      if (Math.abs((videoEl.currentTime || 0) - targetResumeSec) > 2.5) {
        videoEl.currentTime = targetResumeSec;
      }
    } catch (e) {}
  }
  if (!shouldPlay) {
    try { videoEl.pause(); } catch (e) {}
    syncPlayPauseButton();
    return;
  }
  videoEl.muted = false;
  videoEl.volume = currentVolume;
  var playPromise = videoEl.play();
  if (playPromise && playPromise.then) {
    playPromise.then(
      function () {
        unmuteBanner.style.display = 'none';
        syncPlayPauseButton();
      },
      function () {
        videoEl.muted = true;
        var p2 = videoEl.play();
        if (p2 && p2.catch) p2.catch(function () {});
        unmuteBanner.style.display = 'block';
        syncPlayPauseButton();
        setTimeout(function () {
          if (
            activeScreen === 'player' &&
            !isMiniGuideOpen &&
            unmuteBanner &&
            unmuteBanner.style.display !== 'none' &&
            (!standbyOverlay || standbyOverlay.style.display === 'none')
          ) {
            var uBtn = document.getElementById('btn-unmute-now');
            if (uBtn && uBtn.focus) uBtn.focus();
          }
        }, 120);
      }
    );
  }
}

function normTvTitleKey(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/\s*\(?\s*(?:1080p|720p|4k|uhd|hd|fhd|sd|es|directo)\s*\)?/gi, ' ')
    .replace(/[^a-z0-9]+/g, '');
}

function hydratePairedLiveContext(vs) {
  if (!vs || !vs.isLive) {
    if (!vs || !vs.isLive) {
      activeLiveChannel = null;
      localTracks = Array.isArray(vs && vs.tracks) ? vs.tracks.slice() : [];
      localTrackIdx = typeof (vs && vs.activeTrackIndex) === 'number' ? vs.activeTrackIndex : 0;
    }
    return;
  }

  var tdtPool = (typeof catalogData !== 'undefined' && catalogData && Array.isArray(catalogData.tdt)) ? catalogData.tdt : [];
  var vsKey = normTvTitleKey(vs.title || '');
  var matchedCh = null;
  var i;
  if (vs.channelId) {
    for (i = 0; i < tdtPool.length; i++) {
      if (tdtPool[i] && tdtPool[i].id === vs.channelId) {
        matchedCh = tdtPool[i];
        break;
      }
    }
  }
  if (!matchedCh && vsKey) {
    for (i = 0; i < tdtPool.length; i++) {
      if (!tdtPool[i]) continue;
      var cKey = normTvTitleKey(tdtPool[i].name);
      if (cKey && (cKey === vsKey || vsKey.indexOf(cKey) === 0 || cKey.indexOf(vsKey) === 0)) {
        matchedCh = tdtPool[i];
        break;
      }
    }
  }

  var mergedTracks = [];
  var seenUrls = {};
  var incomingTracks = Array.isArray(vs.tracks) ? vs.tracks : [];
  for (i = 0; i < incomingTracks.length; i++) {
    var it = incomingTracks[i];
    if (!it) continue;
    var iUrl = it.sourceUrl || it.resolvedStreamUrl || '';
    if (!iUrl || seenUrls[iUrl]) continue;
    seenUrls[iUrl] = true;
    mergedTracks.push({
      id: it.id || ('paired-tr-' + mergedTracks.length),
      label: it.label || ('Señal ' + (mergedTracks.length + 1)),
      lang: it.lang || 'ES',
      quality: it.quality || '1080p',
      sourceUrl: it.sourceUrl || iUrl,
      resolvedStreamUrl: it.resolvedStreamUrl || '',
      resolverType: it.resolverType || 'tdt_hls'
    });
  }
  if (matchedCh && Array.isArray(matchedCh.channels)) {
    for (i = 0; i < matchedCh.channels.length; i++) {
      var mt = matchedCh.channels[i];
      if (!mt) continue;
      var mUrl = mt.sourceUrl || mt.resolvedStreamUrl || '';
      if (!mUrl || seenUrls[mUrl]) continue;
      seenUrls[mUrl] = true;
      mergedTracks.push({
        id: mt.id || (matchedCh.id + '-tr-' + i),
        label: mt.label || ('Señal ' + (mergedTracks.length + 1)),
        lang: mt.lang || 'ES',
        quality: mt.quality || '1080p',
        sourceUrl: mt.sourceUrl || mUrl,
        resolvedStreamUrl: mt.resolvedStreamUrl || '',
        resolverType: mt.resolverType || 'tdt_hls'
      });
    }
  }

  var synthId = (matchedCh && matchedCh.id) || vs.channelId || ('paired-' + (vsKey || 'live'));
  activeLiveChannel = {
    id: synthId,
    name: (matchedCh && matchedCh.name) || vs.title || 'Live TV',
    network: (matchedCh && matchedCh.network) || '',
    category: (matchedCh && matchedCh.category) || '',
    logoUrl: vs.logoUrl || (matchedCh && matchedCh.logoUrl) || '',
    channels: mergedTracks,
    _activeBackupUrl: vs.backupStreamUrl || ''
  };
  tvPairedChannelFailoverKey = synthId;
  localTracks = mergedTracks;

  var foundIdx = typeof vs.activeTrackIndex === 'number' ? vs.activeTrackIndex : 0;
  var curRaw = vs.rawSourceUrl || vs.url || '';
  if (curRaw) {
    for (i = 0; i < mergedTracks.length; i++) {
      if (mergedTracks[i].sourceUrl === curRaw || mergedTracks[i].resolvedStreamUrl === vs.url) {
        foundIdx = i;
        break;
      }
    }
  }
  if (foundIdx < 0 || foundIdx >= mergedTracks.length) foundIdx = 0;
  activeLiveTrackIdx = foundIdx;
  localTrackIdx = foundIdx;

  if (btnDockAudio) {
    if (mergedTracks.length > 1) {
      btnDockAudio.style.display = 'inline-flex';
      btnDockAudio.textContent = mergedTracks[foundIdx].label || ('Señal ' + (foundIdx + 1));
    } else {
      btnDockAudio.style.display = 'none';
    }
  }
}

function playPairedBackupTrack(ch, nextTrackIdx, reasonText) {
  var nextTr = ch.channels[nextTrackIdx];
  if (!nextTr) {
    showStandbyError(ch.name || hudTitle.textContent, tvT('signalTempUnavail') + (reasonText ? ' (' + reasonText + ')' : '') + '.');
    return;
  }
  activeLiveTrackIdx = nextTrackIdx;
  localTrackIdx = nextTrackIdx;
  if (btnDockAudio && ch.channels.length > 1) {
    btnDockAudio.textContent = nextTr.label || ('Señal ' + (nextTrackIdx + 1));
  }
  var candUrl = nextTr.resolvedStreamUrl || nextTr.sourceUrl || nextTr.url || '';
  var rType = nextTr.resolverType || 'tdt_hls';
  var isDirectReady =
    candUrl.indexOf('/api/') === 0 ||
    (typeof isDirectCorsPublicStream === 'function' && isDirectCorsPublicStream(candUrl)) ||
    /\.m3u8(\?|$)/i.test(candUrl);

  var launchUrl = function (finalUrl) {
    autoFailoverLock = false;
    applyVideoState(
      {
        mode: /\.(mp4|mkv|webm)(\?|$)/i.test(finalUrl) ? 'direct' : 'hls',
        url: finalUrl,
        title: ch.name || hudTitle.textContent,
        subtitle: (ch.network || 'TV en Directo') + ' · ' + (nextTr.label || ('Señal ' + (nextTrackIdx + 1))),
        logoUrl: ch.logoUrl || '',
        isPlaying: true,
        isLive: true,
        currentTime: 0,
        _internalFailover: true
      },
      true
    );
  };

  if (isDirectReady) {
    launchUrl(candUrl);
    return;
  }

  if (tvPairedBackupXhr) {
    try {
      tvPairedBackupXhr._aborted = true;
      tvPairedBackupXhr.abort();
    } catch (eAb) {}
    tvPairedBackupXhr = null;
  }
  var q =
    'resolverType=' + encodeURIComponent(rType) +
    '&url=' + encodeURIComponent(candUrl) +
    '&title=' + encodeURIComponent(ch.name || 'Live TV');
  tvPairedBackupXhr = xhrJson('GET', '/api/extract/stream?' + q, null, function (err, data) {
    tvPairedBackupXhr = null;
    if (activeLiveChannel !== ch) return;
    if (!err && data && data.success && data.streamUrl) {
      nextTr.resolvedStreamUrl = data.streamUrl;
      launchUrl(data.streamUrl);
      return;
    }
    autoFailoverLock = false;
    triggerPlaybackFailover('Servidor alternativo no disponible');
  });
}

function triggerPlaybackFailover(reasonText) {
  var isManualRetry = reasonText === 'Manual retry';
  if (currentIsLive && activeLiveChannel && !isManualRetry) {
    if (!activeLiveChannel._inPlaceRecoveryAttempted && hlsInstance && currentUrl) {
      activeLiveChannel._inPlaceRecoveryAttempted = true;
      try {
        hlsInstance.stopLoad();
        hlsInstance.loadSource(currentUrl);
        hlsInstance.startLoad(-1);
        return;
      } catch (eInPlace) {}
    }
  }
  if (activeLiveChannel) {
    activeLiveChannel._inPlaceRecoveryAttempted = false;
  }
  if (autoFailoverLock) return;
  autoFailoverLock = true;
  clearVideoWatchdog();
  clearTvFailoverTimer();

  if (!isLocalPlayback && !activeLiveChannel && currentUrl && currentUrl.indexOf('/api/hls-proxy') !== -1 && currentUrl.indexOf('abs=1') === -1) {
    var upgraded = currentUrl + (currentUrl.indexOf('?') === -1 ? '?' : '&') + 'abs=1';
    autoFailoverLock = false;
    applyVideoState({
      mode: currentMode,
      url: upgraded,
      title: hudTitle.textContent,
      subtitle: hudSub.textContent,
      currentTime: videoEl.currentTime || 0,
      isPlaying: true,
      isLive: currentIsLive,
      _internalFailover: true
    }, true);
    return;
  }

  // Live TV channel multi-track & IPTV failover (works both locally on TV and when cast from mobile!)
  if (activeLiveChannel) {
    var ch = activeLiveChannel;
    var totalChTracks = ch.channels ? ch.channels.length : 0;
    activeLiveFailedTrackIdxs[activeLiveTrackIdx] = true;
    var curTrackObj = ch.channels && ch.channels[activeLiveTrackIdx] ? ch.channels[activeLiveTrackIdx] : null;
    var curTrackUrl = curTrackObj ? (curTrackObj.sourceUrl || curTrackObj.resolvedStreamUrl || '') : (currentUrl || '');
    var deadHostKey = extractTvTrackHostKey(curTrackUrl);
    if (deadHostKey) {
      activeLiveFailedHostKeys[deadHostKey] = true;
    }
    var curUrlHostKey = extractTvTrackHostKey(currentUrl || '');
    if (curUrlHostKey) {
      activeLiveFailedHostKeys[curUrlHostKey] = true;
    }
    if (ch.id && (curTrackUrl || currentUrl) && typeof recordTvTrackFailure === 'function') {
      recordTvTrackFailure(ch.id, curTrackUrl || currentUrl, reasonText || 'tv_failover');
    }

    if (Array.isArray(ch._healthyBackupQueue) && ch._healthyBackupQueue.length > 0) {
      while (ch._healthyBackupQueue.length > 0) {
        var queuedUrl = ch._healthyBackupQueue.shift();
        var qHost = extractTvTrackHostKey(queuedUrl);
        if (queuedUrl && queuedUrl !== currentUrl && (!qHost || !activeLiveFailedHostKeys[qHost])) {
          if (!standbyOverlay.hasAttribute('data-connection-active')) showToast(tvT('switchingBackup'));
          clearTvFailoverTimer();
          tvFailoverTimer = setTimeout(function () {
            tvFailoverTimer = null;
            autoFailoverLock = false;
            applyVideoState(
              {
                mode: /\.(mp4|mkv|webm)(\?|$)/i.test(queuedUrl) ? 'direct' : 'hls',
                url: queuedUrl,
                title: hudTitle.textContent,
                subtitle: hudSub.textContent,
                logoUrl: ch.logoUrl || '',
                isPlaying: true,
                isLive: true,
                currentTime: 0,
                _internalFailover: true
              },
              true
            );
          }, 100);
          return;
        }
      }
    }

    if (
      ch._activeBackupUrl &&
      ch._activeBackupUrl !== currentUrl &&
      !activeLiveFailedHostKeys[extractTvTrackHostKey(ch._activeBackupUrl)]
    ) {
      var backupUrl = ch._activeBackupUrl;
      ch._activeBackupUrl = '';
      if (!standbyOverlay.hasAttribute('data-connection-active')) showToast(tvT('switchingBackup'));
      clearTvFailoverTimer();
      tvFailoverTimer = setTimeout(function () {
        tvFailoverTimer = null;
        autoFailoverLock = false;
        applyVideoState(
          {
            mode: /\.(mp4|mkv|webm)(\?|$)/i.test(backupUrl) ? 'direct' : 'hls',
            url: backupUrl,
            title: hudTitle.textContent,
            subtitle: hudSub.textContent,
            logoUrl: ch.logoUrl || '',
            isPlaying: true,
            isLive: true,
            currentTime: 0,
            _internalFailover: true
          },
          true
        );
      }, 100);
      return;
    }

    var nextTrackIdx = -1;
    var ti;
    for (ti = activeLiveTrackIdx + 1; ti < totalChTracks; ti++) {
      if (activeLiveFailedTrackIdxs[ti]) continue;
      var candTr = ch.channels[ti];
      var candUrl = candTr ? (candTr.resolvedStreamUrl || candTr.sourceUrl || candTr.url || '') : '';
      if (!candUrl) continue;
      var candHost = extractTvTrackHostKey(candUrl);
      if (candHost && activeLiveFailedHostKeys[candHost]) continue;
      nextTrackIdx = ti;
      break;
    }
    if (nextTrackIdx === -1) {
      for (ti = 0; ti < activeLiveTrackIdx; ti++) {
        if (activeLiveFailedTrackIdxs[ti]) continue;
        var candPrev = ch.channels[ti];
        var candPrevUrl = candPrev ? (candPrev.resolvedStreamUrl || candPrev.sourceUrl || candPrev.url || '') : '';
        if (!candPrevUrl) continue;
        var candPrevHost = extractTvTrackHostKey(candPrevUrl);
        if (candPrevHost && activeLiveFailedHostKeys[candPrevHost]) continue;
        nextTrackIdx = ti;
        break;
      }
    }

    if (nextTrackIdx !== -1) {
      showToast(tvT('switchingBackup') + ' (' + (nextTrackIdx + 1) + '/' + totalChTracks + ')');
      clearTvFailoverTimer();
      tvFailoverTimer = setTimeout(function () {
        tvFailoverTimer = null;
        autoFailoverLock = false;
        if (isLocalPlayback) {
          playTdtChannelOnTv(ch, nextTrackIdx, true);
        } else {
          playPairedBackupTrack(ch, nextTrackIdx, reasonText);
        }
      }, 150);
      return;
    }
    if (ch.id && ch.id.indexOf('paired-') !== 0 && currentUrl.indexOf('/api/iptv/live/') === -1) {
      showToast(tvT('connectingIptv'));
      clearTvFailoverTimer();
      tvFailoverTimer = setTimeout(function () {
        tvFailoverTimer = null;
        autoFailoverLock = false;
        applyVideoState(
          {
            mode: 'hls',
            url: '/api/iptv/live/' + encodeURIComponent(ch.id) + '.m3u8',
            title: ch.name,
            subtitle: (ch.network || 'TDT / TV') + ' · IPTV',
            logoUrl: ch.logoUrl || '',
            isPlaying: true,
            isLive: true,
            currentTime: 0,
            _internalFailover: true
          },
          true
        );
      }, 150);
      return;
    }
    var retryTargetCh = ch;
    showStandbyError(ch.name || hudTitle.textContent, tvT('signalTempUnavail') + (reasonText ? ' (' + reasonText + ')' : '') + '.');
    if (isLocalPlayback && !isPaired && currentIsLive) {
      scheduleTvStandbyAutoRetry(retryTargetCh);
    }
    return;
  }

  // VOD Movie / Series multi-track failover
  if (localTracks && localTrackIdx + 1 < localTracks.length) {
    showToast(tvT('switchingServer'));
    clearTvFailoverTimer();
    tvFailoverTimer = setTimeout(function () {
      tvFailoverTimer = null;
      autoFailoverLock = false;
      switchToLocalTrack(localTrackIdx + 1, !currentIsLive ? (videoEl.currentTime || 0) : 0);
    }, 200);
    return;
  }

  showStandbyError(hudTitle.textContent || 'RIFFAN TV', tvT('noServerAvail'));
}

// Visual estimate only. A decoded video frame is required to show 100%.
var tvConnectionInterval = null;
var tvConnectionFinishTimer = null;
var tvConnectionStartedAt = 0;
var tvConnectionLastTickAt = 0;
var tvConnectionValue = 8;
var tvConnectionPhase = 'connecting';
var tvConnectionGeneration = 0;
function stopTvConnectionProgress() {
  tvConnectionGeneration++;
  clearInterval(tvConnectionInterval);
  clearTimeout(tvConnectionFinishTimer);
  tvConnectionInterval = null;
  tvConnectionFinishTimer = null;
  if (standbyOverlay) standbyOverlay.removeAttribute('data-connection-active');
}
function paintTvConnectionProgress(value) {
  tvConnectionValue = value;
  var fill = document.getElementById('standby-connection-fill');
  var pct = document.getElementById('standby-connection-percent');
  if (fill) fill.style.width = value + '%';
  if (pct) pct.textContent = Math.round(value) + '%';
  if (standbySpinner) standbySpinner.setAttribute('aria-valuetext', tvT(value === 100 ? 'connectionReady' : 'connectionEstimate') + ' ' + Math.round(value) + '%');
}
function setTvConnectionPhase(phase) {
  if (!standbySpinner || !standbyRoomPill || !standbyOverlay) return;
  var restart = !standbyOverlay.hasAttribute('data-connection-active') || !!tvConnectionFinishTimer;
  if (restart) {
    stopTvConnectionProgress();
    tvConnectionStartedAt = Date.now();
    tvConnectionLastTickAt = tvConnectionStartedAt;
    paintTvConnectionProgress(8);
  }
  tvConnectionPhase = phase;
  standbyOverlay.setAttribute('data-connection-active','true');
  standbySpinner.setAttribute('data-phase', phase);
  standbyRoomPill.textContent = tvT(phase === 'switching' || phase === 'buffering' ? 'connectionBuffering' : 'connectionConnecting');

  if (!tvConnectionInterval) tvConnectionInterval = setInterval(function () {
    if (activeScreen !== 'player' || standbyOverlay.style.display === 'none' || standbySpinner.style.display === 'none') { stopTvConnectionProgress(); return; }
    var budget = activeLiveChannel ? 20000 : tvLastVodRequest ? 35000 : currentIsLive ? 20000 : 35000;
    if (Date.now() - tvConnectionStartedAt >= budget && (activeLiveChannel || tvLastVodRequest)) {
      activeTvTuneSeq += 1;
      cancelPendingTuneRequests();
      showStandbyError(activeLiveChannel ? activeLiveChannel.name : (tvLastVodRequest && tvLastVodRequest.title), tvT('pickAnotherSource'));
      return;
    }
    var now = Date.now();
    var delta = Math.min(1000,Math.max(0,now-tvConnectionLastTickAt));
    tvConnectionLastTickAt = now;
    var slow = tvConnectionPhase === 'switching';
    paintTvConnectionProgress(Math.min(94,tvConnectionValue+(95-tvConnectionValue)*(1-Math.exp(-delta/(slow?6500:2600)))));
  },100);
}
function finishTvConnectionProgress() {
  if (!standbySpinner || !standbyOverlay || standbySpinner.style.display === 'none' || !standbyOverlay.hasAttribute('data-connection-active')) return false;
  if (tvConnectionFinishTimer) return true;
  clearInterval(tvConnectionInterval);
  tvConnectionInterval = null;
  standbySpinner.setAttribute('data-phase','ready');
  standbyRoomPill.textContent = tvT('connectionReady');
  paintTvConnectionProgress(100);
  var generation = tvConnectionGeneration;
  var url = currentUrl;
  tvConnectionFinishTimer = setTimeout(function () {
    if (generation !== tvConnectionGeneration) return;
    if (activeScreen === 'player' && currentUrl === url && standbySpinner.style.display !== 'none') standbyOverlay.style.display = 'none';
    stopTvConnectionProgress();
  },220);
  return true;
}

function showStandbyError(titleStr, msgStr) {
  stopTvConnectionProgress();
  if (typeof tvLastVodRequest !== 'undefined' && tvLastVodRequest && isLocalPlayback && !activeLiveChannel && videoEl && !currentIsLive) {
    var pos = Number(videoEl.currentTime);
    if (isFinite(pos) && pos > 5) tvLastVodRequest.resume = Math.max(tvLastVodRequest.resume || 0,pos);
  }
  ytLoadGeneration++;
  if (ytPlayer && ytPlayer.stopVideo) { try { ytPlayer.stopVideo(); } catch (e) {} }
  if (ytWrap) ytWrap.style.display = 'none';
  currentMode = 'idle';
  currentUrl = '';
  clearVideoWatchdog();
  clearTvFailoverTimer();
  stopLiveStallMonitor();
  stopLiveVisualWatchdog();
  destroyHls();
  clearEmbedFrame();
  try {
    videoEl.pause();
    videoEl.removeAttribute('src');
    videoEl.load();
  } catch (e) {}
  videoEl.style.display = 'none';
  if (standbySpinner) standbySpinner.style.display = 'none';
  if (btnStandbyRetry) {
    var canRetry = Boolean(
      (typeof tvLastVodRequest !== 'undefined' && tvLastVodRequest && isLocalPlayback && !activeLiveChannel) ||
      (localTracks && localTracks.length > 1) ||
      (activeLiveChannel && ((activeLiveChannel.channels && activeLiveChannel.channels.length > 1) || activeLiveChannel.id))
    );
    btnStandbyRetry.style.display = canRetry ? 'inline-flex' : 'none';
  }
  standbyOverlay.style.display = 'flex';
  standbyRoomPill.textContent = tvT('signalUnavailable');
  standbyTitleText.textContent = titleStr || 'RIFFAN TV';
  standbySubText.textContent = msgStr || tvT('standbySubFallback');
  setTimeout(function () {
    if (activeScreen !== 'player' || standbyOverlay.style.display === 'none') return;
    var exitB = btnStandbyRetry && btnStandbyRetry.style.display !== 'none' ? btnStandbyRetry : document.getElementById('btn-standby-exit');
    if (exitB && exitB.focus) exitB.focus();
  }, 60);
}

function applyVideoState(vs, forceReload) {
  if (!vs) return;
  if (!vs.preserveMulti && typeof stopTvMultiPlayback === 'function') {
    stopTvMultiPlayback(true);
  }
  var nextMode = vs.mode || 'idle';
  var nextUrl = vs.url || '';
  var shouldPlay = Boolean(vs.isPlaying);
  var isLive = Boolean(vs.isLive);
  if (isLive && tvLivePlayRequested !== shouldPlay) tvSetUserPlaybackIntent(shouldPlay);
  var targetSec = !isLive && vs.currentTime > 0 ? Number(vs.currentTime) : 0;

  if (isPaired && !vs._internalFailover && !forceReload && nextMode !== 'idle' && nextUrl) {
    if (
      nextUrl === tvLastPairedSourceUrl &&
      currentMode !== 'idle' &&
      activeLiveChannel &&
      tvPairedChannelFailoverKey === (activeLiveChannel.id || vs.channelId || '')
    ) {
      if (nextMode === 'hls' || nextMode === 'direct') {
        if (!isLive && Math.abs((videoEl.currentTime || 0) - targetSec) > 3.5) {
          try { videoEl.currentTime = targetSec; } catch (e) {}
        }
        if (shouldPlay && videoEl.paused) playVideoSafely(0, true);
        else if (!shouldPlay && !videoEl.paused) videoEl.pause();
      }
      return;
    }
    tvLastPairedSourceUrl = nextUrl;
    activeLiveFailedTrackIdxs = {};
    activeLiveFailedHostKeys = {};
    hydratePairedLiveContext(vs);
  } else if (isPaired && !vs._internalFailover && nextMode === 'idle') {
    tvLastPairedSourceUrl = '';
    tvPairedChannelFailoverKey = '';
  }

  hudTitle.textContent = vs.title || 'RIFFAN TV';
  hudSub.textContent = vs.subtitle || (isPaired ? tvT('roomPrefix') + currentRoomId.toUpperCase() + ' · 1080p' : 'Smart TV 1080p');
  var chLogo = vs.logoUrl || (activeLiveChannel && activeLiveChannel.logoUrl) || '';
  if (hudLogoWrap && hudLogoImg) {
    if (chLogo) {
      hudLogoImg.src = chLogo;
      hudLogoWrap.style.display = 'flex';
    } else {
      hudLogoWrap.style.display = 'none';
    }
  }
  if (standbyChannelBadge && standbyLogoImg) {
    if (chLogo) {
      standbyLogoImg.src = chLogo;
      standbyChannelBadge.style.display = 'flex';
    } else {
      standbyChannelBadge.style.display = 'none';
    }
  }
  syncPlayerDockMode(isLive);

  if (nextMode === 'idle' || !nextUrl) {
    stopTvConnectionProgress();
    ytLoadGeneration++;
    currentMode = 'idle';
    currentUrl = '';
    clearVideoWatchdog();
    clearTvFailoverTimer();
    stopLiveStallMonitor();
    stopLiveVisualWatchdog();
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
    ytWrap.style.display = 'none';
    videoEl.style.display = 'none';
    if (standbySpinner) standbySpinner.style.display = 'none';
    if (btnStandbyRetry) btnStandbyRetry.style.display = 'none';
    standbyOverlay.style.display = 'flex';
    unmuteBanner.style.display = 'none';
    return;
  }

  if (!forceReload && nextMode === currentMode && nextUrl === currentUrl) {
    if (nextMode === 'hls' || nextMode === 'direct') {
      if (!isLive && Math.abs((videoEl.currentTime || 0) - targetSec) > 3.5) {
        try { videoEl.currentTime = targetSec; } catch (e) {}
      }
      if (shouldPlay && videoEl.paused) playVideoSafely(0, true);
      else if (!shouldPlay && !videoEl.paused) videoEl.pause();
    } else if (nextMode === 'youtube') {
      pendingYtPlay = shouldPlay;
      pendingYtStart = Math.max(0, Math.floor(targetSec || 0));
      if (!ytPlayer || !ytReady) return;
      try {
        var ytTime = ytPlayer.getCurrentTime ? ytPlayer.getCurrentTime() : 0;
        if (!isLive && Math.abs(ytTime - targetSec) > 4) ytPlayer.seekTo(targetSec, true);
        var state = ytPlayer.getPlayerState ? ytPlayer.getPlayerState() : -1;
        if (shouldPlay && state !== 1 && state !== 3) ytPlayer.playVideo();
        else if (!shouldPlay && state === 1) ytPlayer.pauseVideo();
      } catch (e) {}
    }
    return;
  }

  if (nextMode !== 'youtube') ytLoadGeneration++;
  tvPresentationClock = null;
  tvPresentationAdvanced = false;
  currentMode = nextMode;
  currentUrl = nextUrl;
  currentIsLive = isLive;
  resetTvPlaybackHealth();
  var healthButton = document.getElementById('btn-dock-health');
  if(healthButton) healthButton.style.display = (nextMode==='hls'||nextMode==='direct')?'':'none';
  autoFailoverLock = false;
  resetStablePlaybackTracker();
  clearVideoWatchdog();
  clearTvFailoverTimer();
  if (!isLive) {
    revealHud();
  }

  // Mode 1: YouTube Embed
  if (nextMode === 'youtube') {
    destroyHls();
    clearEmbedFrame();
    try {
      videoEl.pause();
      videoEl.removeAttribute('src');
      videoEl.load();
    } catch (e) {}
    videoEl.style.display = 'none';
    ytWrap.style.display = 'block';
    if (standbySpinner) standbySpinner.style.display = 'block';
    setTvConnectionPhase('connecting');
    standbyOverlay.style.display = 'flex';
    loadYouTubeVideo(nextUrl, targetSec, shouldPlay);
    return;
  }

  // Mode 2: Web Embed
  if (nextMode === 'embed' || nextMode === 'cloud') {
    destroyHls();
    try {
      videoEl.pause();
      videoEl.removeAttribute('src');
      videoEl.load();
    } catch (e) {}
    if (ytPlayer && ytPlayer.stopVideo) {
      try { ytPlayer.stopVideo(); } catch (e) {}
    }
    ytWrap.style.display = 'none';
    videoEl.style.display = 'none';
    if (embedWrap && embedFrame) {
      embedWrap.style.display = 'block';
      if (standbySpinner) standbySpinner.style.display = 'block';
      setTvConnectionPhase('connecting');
      standbyOverlay.style.display = 'flex';
      embedFrame.onload = function () {
        if ((currentMode === 'embed' || currentMode === 'cloud') && currentUrl === nextUrl) standbyOverlay.style.display = 'none';
      };
      embedFrame.src = nextUrl;
      setTimeout(function () {
        if ((currentMode === 'embed' || currentMode === 'cloud') && currentUrl === nextUrl) {
          standbyOverlay.style.display = 'none';
        }
      }, 2400);
    }
    return;
  }

  // Mode 3 & 4: Native MP4 ('direct') or HLS ('hls')
  if (ytPlayer && ytPlayer.stopVideo) {
    try { ytPlayer.stopVideo(); } catch (e) {}
  }
  ytWrap.style.display = 'none';
  clearEmbedFrame();
  videoEl.style.display = 'block';
  if (standbySpinner) standbySpinner.style.display = 'block';
  if (isLive && standbyTitleText) standbyTitleText.textContent = vs.title || 'RIFFAN TV';
  setTvConnectionPhase('buffering');
  if (btnStandbyRetry) btnStandbyRetry.style.display = 'none';
  standbyOverlay.style.display = 'flex';
  destroyHls();

  var smartTv = typeof isSmartTvUa !== 'undefined' && Boolean(isSmartTvUa);
  var isFileOrigin = Boolean(window.location && window.location.protocol === 'file:');
  if (nextMode === 'hls' && nextUrl && (smartTv || isFileOrigin)) {
    if (/^\/api\/(?:hls-proxy|dvb-live\/|iptv\/live\/|providers\/live\/|belix\/stream\/)/i.test(nextUrl) && nextUrl.indexOf('abs=1') === -1) {
      nextUrl += (nextUrl.indexOf('?') === -1 ? '?' : '&') + 'abs=1';
    }
    if (tvShouldForceAac(nextUrl, smartTv, typeof isGoogleTvDevice !== 'undefined' && isGoogleTvDevice)) {
      nextUrl += (nextUrl.indexOf('?') === -1 ? '?' : '&') + 'aac=1';
    }
    if (
      isFileOrigin &&
      nextUrl.indexOf('/api/') === 0 &&
      typeof window.__RIFFAN_API_ORIGIN__ === 'string' &&
      window.__RIFFAN_API_ORIGIN__.indexOf('http') === 0
    ) {
      nextUrl = window.__RIFFAN_API_ORIGIN__.replace(/\/+$/, '') + nextUrl;
    }
    currentUrl = nextUrl;
  }
  if (typeof applyTvHdrEnhancerPreset === 'function') {
    var effHdr = typeof resolveTvEffectiveHdrPreset === 'function'
      ? resolveTvEffectiveHdrPreset(vs.title, vs.subtitle, activeLiveChannel)
      : (typeof activeTvHdrPreset === 'string' ? activeTvHdrPreset : 'auto');
    applyTvHdrEnhancerPreset(effHdr, false);
  }
  var scheduleVideoWatchdog = function (timeoutMs) {
    clearVideoWatchdog();
    videoWatchdogTimer = setTimeout(function () {
      if (currentMode !== nextMode || currentUrl !== nextUrl) return;
      if (!videoEl.videoWidth || videoEl.videoWidth === 0 || videoEl.readyState < 2) {
        if (tvTurboSawActiveTraffic && tvTriggerControlledTurboBypass(vs.title || '', vs.subtitle || '', isLive)) {
          return;
        }
        triggerPlaybackFailover('Tiempo de carga agotado');
      }
    }, timeoutMs);
  };
  scheduleVideoWatchdog(isLive ? 10500 : 16000);
  if (isLive) {
    tvLivePlayRequested = shouldPlay;
    startLiveStallMonitor();
    startLiveVisualWatchdog();
  } else {
    stopLiveStallMonitor();
    stopLiveVisualWatchdog();
  }

  if (nextMode === 'direct') {
    videoEl.src = nextUrl;
    videoEl.onloadedmetadata = function () {
      playVideoSafely(targetSec, shouldPlay);
    };
    return;
  }

  function startHlsJsEngine() {
    if (!(window.Hls && window.Hls.isSupported())) {
      videoEl.src = nextUrl;
      videoEl.onloadedmetadata = function () {
        playVideoSafely(targetSec, shouldPlay);
      };
      return;
    }
    var directCorsRetried = false;
    var fallbackNativeTried = false;
    var netErrorCount = 0;
    var parsedInitialManifest = false;
    var lastBufferedRetry = -Infinity;
    var mediaErrorCount = 0;

    var switchToNativeHls = function () {
      if (fallbackNativeTried) {
        triggerPlaybackFailover('Error de reproducción HLS');
        return;
      }
      fallbackNativeTried = true;
      var resumeT = !isLive && videoEl.currentTime > 1 ? videoEl.currentTime : targetSec;
      destroyHls();
      videoEl.src = nextUrl;
      videoEl.onloadedmetadata = function () {
        playVideoSafely(resumeT, shouldPlay);
      };
    };

    var isDvbLive =
      nextUrl.indexOf('/api/dvb-live/') !== -1 ||
      nextUrl.indexOf('/api/belix/stream/') !== -1;

    var googleTv = typeof isGoogleTvDevice !== 'undefined' && isGoogleTvDevice;
    var samsungTv = typeof isTizenDevice !== 'undefined' && isTizenDevice;
    var hls = new window.Hls({
      enableWorker: !smartTv || googleTv,
      lowLatencyMode: false,
      startFragPrefetch: true,
      testBandwidth: false,
      startPosition: isLive ? -1 : targetSec,
      liveSyncDurationCount: isLive ? (samsungTv ? 5 : (googleTv ? 5 : (isDvbLive ? 3 : 4))) : 3,
      liveMaxLatencyDurationCount: isLive ? (samsungTv ? 15 : 12) : 12,
      maxLiveSyncPlaybackRate: 1,
      backBufferLength: smartTv ? 15 : (isLive ? 24 : 30),
      maxBufferLength: isLive ? (samsungTv ? 35 : (smartTv ? 60 : 100)) : (samsungTv ? 24 : (smartTv ? 32 : 45)),
      maxMaxBufferLength: isLive ? (samsungTv ? 60 : (smartTv ? 90 : 120)) : (samsungTv ? 45 : (smartTv ? 64 : 90)),
      maxBufferSize: isLive ? (samsungTv ? 40 : (smartTv ? 64 : 100)) * 1000 * 1000 : (samsungTv ? 28 : (smartTv ? 38 : 60)) * 1000 * 1000,
      maxBufferHole: samsungTv ? 1.2 : 0.5,
      highBufferWatchdogPeriod: 2,
      nudgeOffset: 0.1,
      nudgeMaxRetry: samsungTv ? 16 : 10,
      capLevelToPlayerSize: true,
      maxAudioFramesDrift: isLive ? 3 : 4,
      abrEwmaDefaultEstimate: googleTv && isLive ? 1600000 : (smartTv ? 2400000 : (isLive ? 3600000 : 4500000)),
      abrEwmaFastLive: 2.0,
      abrEwmaSlowLive: 6.0,
      abrBandWidthFactor: 0.9,
      abrBandWidthUpFactor: 0.78,
      manifestLoadingTimeOut: isDvbLive ? 14000 : 12000,
      manifestLoadingMaxRetry: (samsungTv && isLive) ? 8 : 4,
      manifestLoadingRetryDelay: 350,
      levelLoadingTimeOut: isDvbLive ? 14000 : 12000,
      levelLoadingMaxRetry: (samsungTv && isLive) ? 8 : 4,
      levelLoadingRetryDelay: 350,
      fragLoadingTimeOut: isDvbLive ? 16000 : 14000,
      fragLoadingMaxRetry: (samsungTv && isLive) ? 10 : 6,
      fragLoadingRetryDelay: 350,
      xhrSetup: function (xhr, url) {
        if (typeof tvBelixSessionKey === 'string' && tvBelixSessionKey && url && url.indexOf('/api/belix/') !== -1) {
          try { xhr.setRequestHeader('X-Belix-Session', tvBelixSessionKey); } catch (eHdr) {}
        }
      }
    });
    hlsInstance = hls;
    hls.loadSource(nextUrl);
    hls.attachMedia(videoEl);
    hls.on(window.Hls.Events.MANIFEST_LOADED, function (_ev, data) {
      if (hlsInstance !== hls) return;
      tvInspectTurboRouteHeader(data);
    });
    hls.on(window.Hls.Events.MANIFEST_PARSED, function () {
      if (hlsInstance !== hls) return;
      parsedInitialManifest = true;
      if (isLive && smartTv && (!videoEl.videoWidth || videoEl.readyState < 2)) {
        scheduleVideoWatchdog(10500);
      }
      playVideoSafely(targetSec, shouldPlay);
    });
    hls.on(window.Hls.Events.LEVEL_SWITCHED, function (_ev, data) {
      if (hlsInstance !== hls || !data) return;
      var lvl = hls.levels && hls.levels[data.level];
      if (lvl && lvl.height) {
        tvPlaybackHealth.effectiveHeight = lvl.height;
      }
    });
    hls.on(window.Hls.Events.FRAG_LOADING, function () {
      if (hlsInstance !== hls) return;
      if (isLive && smartTv && (!videoEl.videoWidth || videoEl.readyState < 2)) {
        scheduleVideoWatchdog(12000);
      }
    });
    hls.on(window.Hls.Events.FRAG_LOADED, function (_ev, data) {
      if (hlsInstance !== hls) return;
      tvInspectTurboRouteHeader(data);
    });
    hls.on(window.Hls.Events.LEVEL_LOADED, function (_ev, data) {
      if (hlsInstance !== hls || !isLive || !data || !data.details || !data.details.live) return;
      var details = data.details;
      var td = Number(details.targetduration);
      var count = details.fragments ? details.fragments.length : 0;
      if (td > 0 && isFinite(td) && count >= 3) {
        // Prefer a larger live reserve where the source has enough history; keep Samsung memory bounded.
        var syncCount = Math.max(1, Math.min(Math.floor((samsungTv ? 60 : 120) / td), count - 2));
        var retainedSeconds = 0;
        for (var n = 2; n < count; n++) retainedSeconds += Number(details.fragments[n] && details.fragments[n].duration) || 0;
        syncCount = Math.max(1, Math.min(syncCount, Math.floor(Math.min(90, retainedSeconds || count * td) / td)));
        hls.config.liveMaxLatencyDurationCount = Math.max(samsungTv ? 15 : 12, syncCount + 3);
        hls.config.liveSyncDurationCount = syncCount;
      }
    });
    var nonFatalMediaErrors = 0;
    var lastNonFatalMediaAt = 0;
    var bufferQuotaBursts = 0;
    var lastBufferFlushAt = 0;
    function trimTvMseBufferBehindPlayhead(reasonTag) {
      var nowTrim = Date.now();
      if (nowTrim - lastBufferFlushAt < 1800) return false;
      lastBufferFlushAt = nowTrim;
      try {
        if (hls.config) {
          hls.config.backBufferLength = 4;
          hls.config.maxBufferLength = Math.min(hls.config.maxBufferLength || 24, 14);
          hls.config.maxMaxBufferLength = Math.min(hls.config.maxMaxBufferLength || 45, 24);
          hls.config.maxBufferSize = Math.min(hls.config.maxBufferSize || 28 * 1000 * 1000, 18 * 1000 * 1000);
        }
        var curPos = (videoEl && isFinite(videoEl.currentTime)) ? Number(videoEl.currentTime) : 0;
        if (curPos > 6 && window.Hls && window.Hls.Events && window.Hls.Events.BUFFER_FLUSHING) {
          hls.trigger(window.Hls.Events.BUFFER_FLUSHING, {
            startOffset: 0,
            endOffset: Math.max(0, curPos - 4),
            type: null
          });
        }
        if (typeof tvPlaybackHealth !== 'undefined' && tvPlaybackHealth) {
          tvPlaybackHealth.lastError = String(reasonTag || 'mse_quota_trim').slice(0, 45);
        }
        return true;
      } catch (eTrim) {
        return false;
      }
    }
    hls.on(window.Hls.Events.FRAG_BUFFERED, function () {
      if (!isLive || (tvHealthyStreakSince && Date.now() - tvHealthyStreakSince >= 30000)) {
        nonFatalMediaErrors = 0;
        if (bufferQuotaBursts > 0) bufferQuotaBursts = 0;
        if (netErrorCount > 0) netErrorCount = 0;
        if (mediaErrorCount > 0) mediaErrorCount = 0;
      }
    });
    hls.on(window.Hls.Events.ERROR, function (_ev, data) {
      if (hlsInstance !== hls || !data) return;
      tvPlaybackHealth.lastError=String(data.details || data.type || '').slice(0,45);
      var rawErrTxt = data.err ? String((data.err.name || '') + ' ' + (data.err.message || '')) : '';
      var isMseQuotaOrFull =
        /quota/i.test(rawErrTxt) ||
        (window.Hls && window.Hls.ErrorDetails && (
          data.details === window.Hls.ErrorDetails.BUFFER_FULL_ERROR ||
          data.details === window.Hls.ErrorDetails.BUFFER_APPEND_ERROR
        ));
      if (isMseQuotaOrFull) {
        bufferQuotaBursts += 1;
        if (/quota/i.test(rawErrTxt) || data.details === window.Hls.ErrorDetails.BUFFER_FULL_ERROR || bufferQuotaBursts >= 2) {
          trimTvMseBufferBehindPlayhead(/quota/i.test(rawErrTxt) ? 'mse_quota_exceeded' : 'mse_buffer_full');
          if (!data.fatal && data.details === window.Hls.ErrorDetails.BUFFER_FULL_ERROR) {
            try { hls.startLoad(-1); } catch (eReloadBuf) {}
          }
        }
      }
      if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) {
        tvPlaybackHealth.decodeErrors += 1;
      }
      var httpStatus = (data.response && typeof data.response.code === 'number') ? data.response.code : 0;
      // Preserve the MediaSource for transient playlist and fragment failures.
      if (parsedInitialManifest && videoEl.videoWidth && !videoEl.ended && !videoEl.error &&
          /^(levelParsingError|levelEmptyError|levelLoadError|levelLoadTimeOut|manifestLoadTimeOut|fragLoadError|fragLoadTimeOut)$/i.test(data.details) &&
          tvBufferedAhead(videoEl) >= 0.5) {
        if (!data.fatal || tvHlsRetryTimer) return;
        if (tvCanResumeBuffered(httpStatus, Date.now() - lastBufferedRetry)) {
          lastBufferedRetry = Date.now();
          tvHlsRetryTimer = setTimeout(function () {
            tvHlsRetryTimer = null;
            if (hlsInstance !== hls || videoEl.ended) return;
            try { hls.startLoad(videoEl.currentTime, true); }
            catch (err) { triggerPlaybackFailover('Señal de red interrumpida'); }
          }, 120);
          return;
        }
      }
      if (
        tvIsTurboEdgeFailure(data) &&
        tvTriggerControlledTurboBypass(vs.title || '', vs.subtitle || '', isLive)
      ) {
        return;
      }
      if (
        tvTurboSawActiveTraffic &&
        data.type === window.Hls.ErrorTypes.MEDIA_ERROR &&
        (data.fatal || tvPlaybackHealth.decodeErrors >= 2) &&
        tvTriggerControlledTurboBypass(vs.title || '', vs.subtitle || '', isLive)
      ) {
        return;
      }
      if (!data.fatal) {
        if (videoEl.seeking || videoEl.paused || videoEl.readyState >= 3) return;
        if ((googleTv || samsungTv) && isLive && shouldPlay && !videoEl.paused && !videoEl.seeking && data.details === window.Hls.ErrorDetails.BUFFER_STALLED_ERROR) {
          var gap = tvNextBufferedGap(videoEl.buffered, Number(videoEl.currentTime));
          if (gap !== null) { try { videoEl.currentTime = gap; } catch (eGap) {} }
        }
        if (
          isLive &&
          window.Hls &&
          window.Hls.ErrorDetails &&
          (data.details === window.Hls.ErrorDetails.FRAG_LOAD_ERROR ||
            data.details === window.Hls.ErrorDetails.FRAG_LOAD_TIMEOUT ||
            data.details === window.Hls.ErrorDetails.LEVEL_LOAD_ERROR ||
            data.details === window.Hls.ErrorDetails.LEVEL_LOAD_TIMEOUT ||
            String(data.details) === 'levelParsingError' ||
            String(data.details) === 'levelEmptyError' ||
            data.details === window.Hls.ErrorDetails.MANIFEST_LOAD_ERROR)
        ) {
          // HLS.js owns nonfatal retries on every TV platform. Restarting here
          // aborts its in-flight request and can cause a permanent retry loop.
          if (videoEl.readyState < 3) tvHealthyStreakSince = 0;
          return;
        }
        if (
          data.type === window.Hls.ErrorTypes.MEDIA_ERROR &&
          (data.details === window.Hls.ErrorDetails.FRAG_PARSING_ERROR ||
            data.details === window.Hls.ErrorDetails.BUFFER_APPEND_ERROR)
        ) {
          if (samsungTv && isLive && videoEl && !videoEl.seeking) {
            var ssaiGap = tvNextBufferedGap(videoEl.buffered, Number(videoEl.currentTime));
            if (ssaiGap !== null) { try { videoEl.currentTime = ssaiGap; } catch (eSsai) {} }
          }
          nonFatalMediaErrors++;
          var nowMs = Date.now();
          var recoveryThreshold = (samsungTv && isLive) ? 2 : 3;
          var recoveryCooldownMs = (samsungTv && isLive) ? 6000 : 12000;
          if (nonFatalMediaErrors >= recoveryThreshold && nowMs - lastNonFatalMediaAt > recoveryCooldownMs) {
            lastNonFatalMediaAt = nowMs;
            nonFatalMediaErrors = 0;
            try { hls.recoverMediaError(); } catch (e) {}
          }
        }
        return;
      }
      if (isLive) tvHealthyStreakSince = 0;
      if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR) {
        if (tvHlsRetryTimer) return;
        netErrorCount++;
        if (!directCorsRetried && !videoEl.currentTime && !videoEl.videoWidth && nextUrl.indexOf('http') === 0 && nextUrl.indexOf('/api/') === -1) {
          directCorsRetried = true;
          var proxied = '/api/hls-proxy/stream.m3u8?abs=1&url=' + encodeURIComponent(nextUrl);
          currentUrl = proxied;
          hls.loadSource(proxied);
          return;
        }
        if (!directCorsRetried && !videoEl.currentTime && !videoEl.videoWidth && currentUrl.indexOf('/api/hls-proxy') !== -1 && currentUrl.indexOf('abs=1') === -1) {
          directCorsRetried = true;
          var absProxied = currentUrl + (currentUrl.indexOf('?') === -1 ? '?' : '&') + 'abs=1';
          currentUrl = absProxied;
          hls.loadSource(absProxied);
          return;
        }
        if (!parsedInitialManifest) {
          if (netErrorCount === 1 && (!httpStatus || [408, 424, 500, 502, 503, 504].indexOf(httpStatus) !== -1)) {
            tvHlsRetryTimer = setTimeout(function () {
              tvHlsRetryTimer = null;
              if (hlsInstance === hls && !parsedInitialManifest) hls.loadSource(currentUrl);
            }, 1200);
          } else {
            triggerPlaybackFailover('No se pudo cargar la lista de reproducción');
          }
          return;
        }
        var isDvbOrLiveProxy =
          currentUrl.indexOf('/api/dvb-live/') !== -1 ||
          currentUrl.indexOf('/api/iptv/live/') !== -1;
        var isRecoverableLiveHls =
          isLive &&
          (isDvbOrLiveProxy ||
            currentUrl.indexOf('/api/hls-proxy') !== -1 ||
            /^https?:\/\//i.test(currentUrl));
        var isHardHttpFailure =
          !isDvbOrLiveProxy &&
          (isRecoverableLiveHls
            ? (httpStatus === 401 || httpStatus === 403 || httpStatus === 410)
            : (httpStatus === 404 || httpStatus === 410 || httpStatus === 424 || httpStatus === 502 || httpStatus === 503 || httpStatus === 512));
        var maxLiveNetRetries = isDvbOrLiveProxy ? 4 : (isRecoverableLiveHls ? 3 : 2);
        if (isLive && !isHardHttpFailure && netErrorCount <= maxLiveNetRetries) {
          clearTvHlsRetryTimer();
          tvHlsRetryTimer = setTimeout(function () {
            tvHlsRetryTimer = null;
            if (hlsInstance === hls) {
              try {
                // Resume loading without replacing the existing MediaSource.
                hls.startLoad(videoEl.currentTime > 0 ? videoEl.currentTime : -1);
              } catch (e) {}
            }
          }, Math.min(2400, 650 * netErrorCount));
        } else if (!isLive && netErrorCount <= 1 && !isHardHttpFailure) {
          clearTvHlsRetryTimer();
          tvHlsRetryTimer = setTimeout(function () {
            tvHlsRetryTimer = null;
            if (hlsInstance === hls) hls.startLoad(videoEl.currentTime || targetSec || 0);
          }, 350);
        } else {
          triggerPlaybackFailover('Señal de red interrumpida');
        }
      } else if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) {
        mediaErrorCount++;
        if (mediaErrorCount <= 2) {
          hls.recoverMediaError();
        } else if (videoEl.canPlayType && videoEl.canPlayType('application/vnd.apple.mpegurl')) {
          switchToNativeHls();
        } else {
          triggerPlaybackFailover('Error de códec de vídeo');
        }
      } else {
        if (videoEl.canPlayType && videoEl.canPlayType('application/vnd.apple.mpegurl')) {
          switchToNativeHls();
        } else {
          triggerPlaybackFailover('Error de formato HLS');
        }
      }
    });
  }

  // Prefer Hls.js (MSE) whenever supported on Tizen/Smart TV so xhrSetup headers (Belix),
  // media error recovery, and videoWidth frame verification work reliably.
  // Only fall back to native <video src> first if Hls.js/MSE is unavailable.
  var hlsJsSupported = Boolean(window.Hls && window.Hls.isSupported());
  var canPlayNativeHlsTv = Boolean(
    smartTv &&
    !hlsJsSupported &&
    videoEl.canPlayType &&
    videoEl.canPlayType('application/vnd.apple.mpegurl')
  );
  var isNativeFirstTvStream =
    canPlayNativeHlsTv &&
    (/\/api\/(?:iptv\/live|dvb-live|hls-proxy)\b/i.test(nextUrl) ||
      /[?&]abs=1\b/i.test(nextUrl) ||
      /^https:\/\/([^/]*\.)?(rtvelivestream\.rtve\.es|3catdirectes\.cat|eitb\.eus)\//i.test(nextUrl));

  if (isNativeFirstTvStream) {
    tvNativeHlsAttemptActive = true;
    var nativeFallbackDone = false;
    var nativeConfirmed = false;
    var confirmNativeIfVideoVisible = function () {
      if (nativeFallbackDone || currentMode !== nextMode || currentUrl !== nextUrl) return;
      if (videoEl.videoWidth > 0) {
        nativeConfirmed = true;
        tvNativeHlsAttemptActive = false;
        if (tvNativeHlsTimer) {
          clearTimeout(tvNativeHlsTimer);
          tvNativeHlsTimer = null;
        }
      }
      playVideoSafely(targetSec, shouldPlay);
    };
    if (tvNativeHlsTimer) {
      clearTimeout(tvNativeHlsTimer);
      tvNativeHlsTimer = null;
    }
    tvNativeHlsTimer = setTimeout(function () {
      tvNativeHlsTimer = null;
      if (nativeFallbackDone || nativeConfirmed || currentMode !== nextMode || currentUrl !== nextUrl) return;
      if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
        nativeConfirmed = true;
        tvNativeHlsAttemptActive = false;
        return;
      }
      nativeFallbackDone = true;
      tvNativeHlsAttemptActive = false;
      videoEl.onloadedmetadata = null;
      videoEl.onloadeddata = null;
      videoEl.onerror = null;
      try {
        videoEl.pause();
        videoEl.removeAttribute('src');
        videoEl.load();
      } catch (e) {}
      startHlsJsEngine();
    }, 6500);

    videoEl.onloadedmetadata = confirmNativeIfVideoVisible;
    videoEl.onloadeddata = confirmNativeIfVideoVisible;
    videoEl.onerror = function () {
      if (nativeFallbackDone || currentMode !== nextMode || currentUrl !== nextUrl) return;
      nativeFallbackDone = true;
      tvNativeHlsAttemptActive = false;
      if (tvNativeHlsTimer) {
        clearTimeout(tvNativeHlsTimer);
        tvNativeHlsTimer = null;
      }
      videoEl.onloadedmetadata = null;
      videoEl.onloadeddata = null;
      videoEl.onerror = null;
      try {
        videoEl.removeAttribute('src');
        videoEl.load();
      } catch (e) {}
      startHlsJsEngine();
    };
    videoEl.src = nextUrl;
    return;
  }

  startHlsJsEngine();
}

function handleRemoteCommand(cmd) {
  if (cmd === 'vol_up' || cmd === 'vol_down') {
    var delta = cmd === 'vol_up' ? 0.15 : -0.15;
    currentVolume = Math.max(0, Math.min(1, Math.round((currentVolume + delta) * 100) / 100));
    if (videoEl) {
      videoEl.volume = currentVolume;
      if (currentVolume > 0) videoEl.muted = false;
    }
    if (ytPlayer && ytPlayer.setVolume) {
      try {
        ytPlayer.setVolume(Math.round(currentVolume * 100));
        if (currentVolume > 0 && ytPlayer.unMute) ytPlayer.unMute();
      } catch (e) {}
    }
    showToast(tvT('volumeToast') + Math.round(currentVolume * 100) + '%');
  } else if (cmd === 'toggle_mute') {
    if (videoEl) {
      videoEl.muted = !videoEl.muted;
      showToast(videoEl.muted ? tvT('mutedToast') : tvT('unmutedToast'));
    }
    if (ytPlayer) {
      try {
        if (ytPlayer.isMuted && ytPlayer.isMuted()) ytPlayer.unMute();
        else if (ytPlayer.mute) ytPlayer.mute();
      } catch (e) {}
    }
  } else if (cmd === 'toggle_fullscreen') {
    requestTvFullscreen(true);
  } else if (cmd === 'toggle_aspect') {
    cycleVideoAspect();
  } else if (cmd === 'cycle_hdr') {
    if (typeof cycleTvHdrPreset === 'function') cycleTvHdrPreset();
  } else if (cmd === 'toggle_hud') {
    if (!isHudVisible()) revealHud();
    else hideHudImmediately();
  } else if (cmd === 'reload_tv') {
    if (activeLiveChannel) {
      tvAutoResyncState={key:'',attempts:[],last:0};
      if (activeLiveChannel.id && typeof clearTvChannelBadTracks === 'function') {
        clearTvChannelBadTracks(activeLiveChannel.id);
      }
      playTdtChannelOnTv(activeLiveChannel, activeLiveTrackIdx);
      showToast(tvT('resyncCh'));
    } else if (currentMode !== 'idle' && currentUrl) {
      applyVideoState(
        {
          mode: currentMode,
          url: currentUrl,
          title: hudTitle.textContent,
          subtitle: hudSub.textContent,
          currentTime: videoEl.currentTime || 0,
          isPlaying: true,
          isLive: currentIsLive
        },
        true
      );
      showToast(tvT('resyncHd'));
    }
  } else if (cmd === 'disconnect_tv') {
    exitPlayerToHubOrPairing();
  }
}

function spawnReaction(emoji, sender) {
  if (!reactionsLayer) return;
  var el = document.createElement('div');
  el.className = 'tv-reaction';
  el.style.left = Math.floor(12 + Math.random() * 75) + '%';
  el.innerHTML = emoji + '<span>' + escapeHtml(sender || '') + '</span>';
  reactionsLayer.appendChild(el);
  setTimeout(function () {
    el.style.bottom = '170px';
    el.style.opacity = '0';
  }, 40);
  setTimeout(function () {
    if (el.parentNode) el.parentNode.removeChild(el);
  }, 2500);
}
