// ===================================================================
// PLAYER ENGINES (HLS.JS / MP4 / YOUTUBE / WEB EMBED + FAST ZAP)
// ===================================================================
function ensureYouTubeApi(cb) {
  if (window.YT && window.YT.Player) {
    cb();
    return;
  }
  window.onYouTubeIframeAPIReady = function () {
    cb();
  };
  if (!document.getElementById('yt-api-script')) {
    var tag = document.createElement('script');
    tag.id = 'yt-api-script';
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  }
}

function loadYouTubeVideo(videoId, startSec, shouldPlay) {
  pendingYtVideoId = videoId;
  pendingYtStart = Math.max(0, Math.floor(startSec || 0));
  pendingYtPlay = Boolean(shouldPlay);
  ensureYouTubeApi(function () {
    if (ytPlayer && ytReady && ytPlayer.loadVideoById) {
      ytPlayer.loadVideoById({
        videoId: pendingYtVideoId,
        startSeconds: pendingYtStart
      });
      if (!pendingYtPlay && ytPlayer.pauseVideo) {
        setTimeout(function () { ytPlayer.pauseVideo(); }, 400);
      }
      standbyOverlay.style.display = 'none';
      return;
    }
    ytReady = false;
    ytPlayer = new window.YT.Player('yt-player', {
      videoId: pendingYtVideoId,
      playerVars: {
        autoplay: 1,
        controls: 1,
        rel: 0,
        playsinline: 1,
        start: pendingYtStart
      },
      events: {
        onReady: function (ev) {
          ytReady = true;
          standbyOverlay.style.display = 'none';
          try {
            ev.target.setVolume(Math.round(currentVolume * 100));
            if (pendingYtPlay) ev.target.playVideo();
            else ev.target.pauseVideo();
          } catch (e) {}
        },
        onError: function () {
          triggerPlaybackFailover('YouTube error');
        }
      }
    });
  });
}

var tvNativeHlsAttemptActive = false;

function destroyHls() {
  tvNativeHlsAttemptActive = false;
  if (hlsInstance) {
    try { hlsInstance.destroy(); } catch (e) {}
    hlsInstance = null;
  }
}

function clearEmbedFrame() {
  if (embedWrap) embedWrap.style.display = 'none';
  if (embedFrame) {
    try { embedFrame.src = 'about:blank'; } catch (e) {}
  }
}

function extractTvTrackHostKey(rawUrl) {
  var s = String(rawUrl || '').trim();
  if (!s) return '';
  if (s.indexOf('/api/hls-proxy') === 0 || s.indexOf('/api/dvb-live') === 0) {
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

var videoAudioOnlyStartedAt = 0;
var videoStableAnchorTime = -1;
var videoStableAnchorSince = 0;
var videoStableTrackSaved = false;
var tvSignalLocked = false;
var tvSignalLockedUrl = '';
var tvLastPairedSourceUrl = '';
var tvPairedChannelFailoverKey = '';

function updateTvSignalLockBadge(locked) {
  var sigMeta = document.getElementById('zap-signal-meta');
  if (!sigMeta) return;
  if (locked) {
    sigMeta.className = 'zap-signal-meta locked';
    var baseTxt = String(sigMeta.textContent || 'Señal 1').replace(/\s*·\s*●\s*Señal fijada/g, '').trim();
    if (!baseTxt) baseTxt = 'Señal 1';
    sigMeta.textContent = baseTxt + ' · ● Señal fijada';
  } else {
    sigMeta.className = 'zap-signal-meta';
    var cleaned = String(sigMeta.textContent || '').replace(/\s*·\s*●\s*Señal fijada/g, '').trim();
    if (cleaned) sigMeta.textContent = cleaned;
  }
}

function resetStablePlaybackTracker() {
  videoStableAnchorTime = -1;
  videoStableAnchorSince = 0;
  videoStableTrackSaved = false;
  tvSignalLocked = false;
  tvSignalLockedUrl = '';
  updateTvSignalLockBadge(false);
}

var videoNoAudioStartedAt = 0;
var videoNoAudioAnchorTime = 0;
var videoNoAudioTranscodeRetriedUrl = '';
var videoStallReconnectCount = 0;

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
  videoStallReconnectCount = 0;
}

function startLiveStallMonitor() {
  stopLiveStallMonitor();
  videoStallWatchInterval = setInterval(function () {
    if (
      activeScreen !== 'player' ||
      !currentIsLive ||
      !videoEl ||
      videoEl.paused ||
      autoFailoverLock ||
      (currentMode !== 'hls' && currentMode !== 'direct')
    ) {
      videoStallStartedAt = 0;
      videoAudioOnlyStartedAt = 0;
      videoNoAudioStartedAt = 0;
      videoStallReconnectCount = 0;
      return;
    }
    var nowMs = Date.now();
    var isCurrentSignalLocked = !!(tvSignalLocked && tvSignalLockedUrl && tvSignalLockedUrl === currentUrl);

    // Detect audio-playing with black screen (videoWidth === 0) on Tizen / Smart TV
    if (videoEl.readyState >= 2 && (!videoEl.videoWidth || videoEl.videoWidth === 0)) {
      if (!videoAudioOnlyStartedAt) {
        videoAudioOnlyStartedAt = nowMs;
      } else if (nowMs - videoAudioOnlyStartedAt >= (isCurrentSignalLocked ? 14000 : 7500)) {
        videoAudioOnlyStartedAt = 0;
        triggerPlaybackFailover('Sin vídeo (solo audio)');
      }
      return;
    }
    videoAudioOnlyStartedAt = 0;
    if (videoEl.readyState < 2 || !videoEl.videoWidth || videoEl.videoWidth === 0) {
      return;
    }
    var curT = Number(videoEl.currentTime || 0);

    // STRICT SIGNAL-LOCK: Never drop or reload a locked live signal due to webkitAudioDecodedByteCount===0
    // (Tizen & Google TV MSE decoders frequently report 0 even while audio plays cleanly).
    if (!isCurrentSignalLocked) {
      var hasAudioCounter = typeof videoEl.webkitAudioDecodedByteCount === 'number';
      var audioBytes = hasAudioCounter ? Number(videoEl.webkitAudioDecodedByteCount) : -1;
      if (hasAudioCounter && !videoEl.muted && videoEl.volume > 0 && curT > 2) {
        if (audioBytes === 0) {
          if (!videoNoAudioStartedAt) {
            videoNoAudioStartedAt = nowMs;
            videoNoAudioAnchorTime = curT;
          } else if (curT - videoNoAudioAnchorTime >= 6.5 && nowMs - videoNoAudioStartedAt >= 8000) {
            videoNoAudioStartedAt = 0;
            if (
              currentUrl &&
              currentUrl.indexOf('/api/providers/live/') !== -1 &&
              currentUrl.indexOf('transcode=1') === -1 &&
              videoNoAudioTranscodeRetriedUrl !== currentUrl
            ) {
              videoNoAudioTranscodeRetriedUrl = currentUrl;
              var aacUrl = currentUrl + (currentUrl.indexOf('?') === -1 ? '?' : '&') + 'aac=1&transcode=1';
              applyVideoState(
                {
                  mode: currentMode,
                  url: aacUrl,
                  title: hudTitle ? hudTitle.textContent : '',
                  subtitle: hudSub ? hudSub.textContent : '',
                  isPlaying: true,
                  isLive: true,
                  currentTime: 0,
                  _internalFailover: true
                },
                true
              );
              return;
            }
            if (
              currentUrl &&
              currentUrl.indexOf('/api/hls-proxy') !== -1 &&
              currentUrl.indexOf('aac=1') === -1 &&
              videoNoAudioTranscodeRetriedUrl !== currentUrl
            ) {
              videoNoAudioTranscodeRetriedUrl = currentUrl;
              var proxyAacUrl = currentUrl + (currentUrl.indexOf('?') === -1 ? '?' : '&') + 'aac=1';
              applyVideoState(
                {
                  mode: currentMode,
                  url: proxyAacUrl,
                  title: hudTitle ? hudTitle.textContent : '',
                  subtitle: hudSub ? hudSub.textContent : '',
                  isPlaying: true,
                  isLive: true,
                  currentTime: 0,
                  _internalFailover: true
                },
                true
              );
              return;
            }
          }
        } else {
          videoNoAudioStartedAt = 0;
        }
      } else {
        videoNoAudioStartedAt = 0;
      }
    } else {
      videoNoAudioStartedAt = 0;
    }

    if (videoLastProgressTime < 0 || Math.abs(curT - videoLastProgressTime) >= 0.05) {
      videoLastProgressTime = curT;
      videoStallStartedAt = 0;
      videoStallReconnectCount = 0;
      if (videoStableAnchorTime < 0) {
        videoStableAnchorTime = curT;
        videoStableAnchorSince = nowMs;
      } else if (curT - videoStableAnchorTime >= 2.5 && nowMs - videoStableAnchorSince >= 3000) {
        if (!tvSignalLocked || tvSignalLockedUrl !== currentUrl) {
          tvSignalLocked = true;
          tvSignalLockedUrl = currentUrl;
          stopLiveVisualWatchdog();
          updateTvSignalLockBadge(true);
        }
        if (!videoStableTrackSaved && activeLiveChannel && activeLiveChannel.id && typeof saveTvGoodTrackIndex === 'function') {
          videoStableTrackSaved = true;
          if (activeLiveTrackIdx >= 0) {
            saveTvGoodTrackIndex(activeLiveChannel.id, activeLiveTrackIdx);
          }
        }
      }
      return;
    }
    if (!videoStallStartedAt) {
      videoStallStartedAt = nowMs;
      return;
    }
    var stalledElapsedMs = nowMs - videoStallStartedAt;
    // Two gentle in-place HLS startLoad retries before ever switching away from a working channel
    if (stalledElapsedMs >= 7000 && videoStallReconnectCount === 0) {
      videoStallReconnectCount = 1;
      if (hlsInstance && typeof hlsInstance.startLoad === 'function') {
        try { hlsInstance.startLoad(); } catch (eLoad1) {}
      }
      return;
    }
    if (stalledElapsedMs >= 14000 && videoStallReconnectCount === 1) {
      videoStallReconnectCount = 2;
      if (hlsInstance && typeof hlsInstance.startLoad === 'function') {
        try { hlsInstance.startLoad(); } catch (eLoad2) {}
      }
      return;
    }
    var hardFreezeMs = isCurrentSignalLocked ? 22000 : 14000;
    if (stalledElapsedMs >= hardFreezeMs) {
      videoStallStartedAt = 0;
      videoStallReconnectCount = 0;
      tvSignalLocked = false;
      tvSignalLockedUrl = '';
      updateTvSignalLockBadge(false);
      triggerPlaybackFailover('Señal congelada');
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
    try { tvVisualWatchdogXhr.abort(); } catch (e) {}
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
  // STRICT SIGNAL-LOCK: Once a signal is locked and playing cleanly, NEVER auto-switch away via visual heuristics.
  if (tvSignalLocked && tvSignalLockedUrl === currentUrl) return;
  if (!isTvVisualInspectableChannel() || !currentUrl) return;
  if (tvVisualConfirmedUrl === currentUrl) return;

  var watchUrl = currentUrl;
  var watchSeq = tvVisualWatchdogSeq;
  tvVisualWatchdogStartedAt = Date.now();
  tvVisualSlateCountUrl = watchUrl;
  tvVisualSlateCount = 0;

  var scheduleCheck = function (delayMs) {
    if (watchSeq !== tvVisualWatchdogSeq) return;
    if (tvSignalLocked && tvSignalLockedUrl === watchUrl) return;
    if (tvVisualWatchdogTimer) clearTimeout(tvVisualWatchdogTimer);
    tvVisualWatchdogTimer = setTimeout(runCheck, delayMs);
  };

  var runCheck = function () {
    if (watchSeq !== tvVisualWatchdogSeq || currentUrl !== watchUrl || activeScreen !== 'player') return;
    if (tvSignalLocked && tvSignalLockedUrl === watchUrl) return;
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
        if (tvSignalLocked && tvSignalLockedUrl === watchUrl) return;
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
          tvVisualSlateCount = tvVisualSlateCountUrl === watchUrl ? tvVisualSlateCount + 1 : 1;
          tvVisualSlateCountUrl = watchUrl;
          if (tvVisualSlateCount < 2) {
            scheduleCheck(1800);
            return;
          }
          var targetIdx = data.recommendedSwitchIndex;
          var targetUrl = data.recommendedSwitchUrl;
          var nowMs = Date.now();
          if (
            typeof targetIdx === 'number' &&
            targetIdx >= 0 &&
            targetIdx < tracks.length &&
            targetIdx !== activeLiveTrackIdx &&
            targetUrl
          ) {
            var leftAt = tvVisualAutoSwitchedAt[activeSrc] || 0;
            var enteredAt = tvVisualAutoSwitchedAt[targetUrl] || 0;
            if (nowMs - leftAt > 120000 && nowMs - enteredAt > 120000) {
              tvVisualAutoSwitchedAt[activeSrc] = nowMs;
              tvVisualAutoSwitchedAt[targetUrl] = nowMs;
              if (typeof showToast === 'function') {
                showToast('Cartel en espera detectado · Cambiando a servidor en vivo');
              }
              if (isLocalPlayback && ch && typeof playTdtChannelOnTv === 'function') {
                playTdtChannelOnTv(ch, targetIdx, true);
              } else {
                applyVideoState(
                  {
                    mode: /\.(mp4|mkv|webm)(\?|$)/i.test(targetUrl) ? 'direct' : 'hls',
                    url: targetUrl,
                    title: hudTitle.textContent,
                    subtitle: hudSub.textContent,
                    logoUrl: ch && ch.logoUrl ? ch.logoUrl : '',
                    isPlaying: true,
                    isLive: true,
                    currentTime: 0,
                    _internalFailover: true
                  },
                  true
                );
              }
              return;
            }
          }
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

function markVideoFrameActive() {
  if (!videoEl || !videoEl.videoWidth || videoEl.videoWidth === 0) {
    return;
  }
  clearVideoWatchdog();
  autoFailoverLock = false;
  videoAudioOnlyStartedAt = 0;
  videoLastProgressTime = Number(videoEl.currentTime || 0);
  videoStallStartedAt = 0;
  if (standbyOverlay && standbyOverlay.style.display !== 'none') {
    standbyOverlay.style.display = 'none';
  }
  syncPlayPauseButton();
}

if (videoEl) {
  videoEl.addEventListener('playing', function () {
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
  videoEl.addEventListener('timeupdate', function () {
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

  var q =
    'resolverType=' + encodeURIComponent(rType) +
    '&url=' + encodeURIComponent(candUrl) +
    '&title=' + encodeURIComponent(ch.name || 'Live TV');
  xhrJson('GET', '/api/extract/stream?' + q, null, function (err, data) {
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
  if (autoFailoverLock) return;
  autoFailoverLock = true;
  clearVideoWatchdog();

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
          showToast(tvT('switchingBackup'));
          setTimeout(function () {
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
      showToast(tvT('switchingBackup'));
      setTimeout(function () {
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
      setTimeout(function () {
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
      setTimeout(function () {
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
    showStandbyError(ch.name || hudTitle.textContent, tvT('signalTempUnavail') + (reasonText ? ' (' + reasonText + ')' : '') + '.');
    return;
  }

  // VOD Movie / Series multi-track failover
  if (localTracks && localTrackIdx + 1 < localTracks.length) {
    showToast(tvT('switchingServer'));
    setTimeout(function () {
      autoFailoverLock = false;
      switchToLocalTrack(localTrackIdx + 1, !currentIsLive ? (videoEl.currentTime || 0) : 0);
    }, 200);
    return;
  }

  showStandbyError(hudTitle.textContent || 'RIFFAN TV', tvT('noServerAvail'));
}

function showStandbyError(titleStr, msgStr) {
  currentMode = 'idle';
  currentUrl = '';
  clearVideoWatchdog();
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
    var exitB = document.getElementById('btn-standby-exit');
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
    currentMode = 'idle';
    currentUrl = '';
    clearVideoWatchdog();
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
    } else if (nextMode === 'youtube' && ytPlayer && ytReady) {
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

  currentMode = nextMode;
  currentUrl = nextUrl;
  currentIsLive = isLive;
  autoFailoverLock = false;
  resetStablePlaybackTracker();
  clearVideoWatchdog();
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
      standbyOverlay.style.display = 'flex';
      embedFrame.onload = function () {
        standbyOverlay.style.display = 'none';
      };
      embedFrame.src = nextUrl;
      setTimeout(function () {
        if (currentMode === 'embed' || currentMode === 'cloud') {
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
  if (btnStandbyRetry) btnStandbyRetry.style.display = 'none';
  standbyOverlay.style.display = 'flex';
  destroyHls();

  var smartTv = typeof isSmartTvUa !== 'undefined' && Boolean(isSmartTvUa);
  var isFileOrigin = Boolean(window.location && window.location.protocol === 'file:');
  if (nextMode === 'hls' && nextUrl && (smartTv || isFileOrigin)) {
    if (/^\/api\/(?:hls-proxy|dvb-live\/|iptv\/live\/|providers\/live\/|belix\/stream\/)/i.test(nextUrl) && nextUrl.indexOf('abs=1') === -1) {
      nextUrl += (nextUrl.indexOf('?') === -1 ? '?' : '&') + 'abs=1';
    }
    if (smartTv && /^\/api\/hls-proxy/i.test(nextUrl) && nextUrl.indexOf('aac=1') === -1) {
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
        triggerPlaybackFailover('Tiempo de carga agotado');
      }
    }, timeoutMs);
  };
  scheduleVideoWatchdog(isLive ? 10500 : 16000);
  if (isLive) {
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

    var hls = new window.Hls({
      enableWorker: !smartTv,
      lowLatencyMode: false,
      startFragPrefetch: true,
      startPosition: isLive ? -1 : targetSec,
      liveSyncDurationCount: isLive ? (smartTv ? 3 : (isDvbLive ? 2 : 3)) : 3,
      liveMaxLatencyDurationCount: isLive ? (smartTv ? 9 : 8) : 12,
      maxLiveSyncPlaybackRate: isLive ? 1.03 : 1,
      backBufferLength: smartTv ? 15 : (isLive ? 24 : 30),
      maxBufferLength: smartTv ? 30 : (isLive ? 36 : 45),
      maxMaxBufferLength: smartTv ? 60 : (isLive ? 72 : 90),
      maxBufferHole: 0.5,
      highBufferWatchdogPeriod: 2,
      nudgeOffset: 0.1,
      nudgeMaxRetry: 10,
      capLevelToPlayerSize: true,
      maxAudioFramesDrift: isLive ? 3 : 4,
      abrEwmaDefaultEstimate: smartTv ? 2400000 : (isLive ? 4500000 : 5500000),
      manifestLoadingTimeOut: isDvbLive ? 12000 : 12000,
      manifestLoadingMaxRetry: 4,
      manifestLoadingRetryDelay: 250,
      levelLoadingTimeOut: 12000,
      levelLoadingMaxRetry: 4,
      levelLoadingRetryDelay: 250,
      fragLoadingTimeOut: 14000,
      fragLoadingMaxRetry: 6,
      fragLoadingRetryDelay: 300,
      xhrSetup: function (xhr, url) {
        if (typeof tvBelixSessionKey === 'string' && tvBelixSessionKey && url && url.indexOf('/api/belix/') !== -1) {
          try { xhr.setRequestHeader('X-Belix-Session', tvBelixSessionKey); } catch (eHdr) {}
        }
      }
    });
    hlsInstance = hls;
    hls.loadSource(nextUrl);
    hls.attachMedia(videoEl);
    hls.on(window.Hls.Events.MANIFEST_PARSED, function () {
      if (isLive && smartTv && (!videoEl.videoWidth || videoEl.readyState < 2)) {
        scheduleVideoWatchdog(10500);
      }
      playVideoSafely(targetSec, shouldPlay);
    });
    hls.on(window.Hls.Events.FRAG_LOADING, function () {
      if (isLive && smartTv && (!videoEl.videoWidth || videoEl.readyState < 2)) {
        scheduleVideoWatchdog(12000);
      }
    });
    var nonFatalMediaErrors = 0;
    var nonFatalNetErrors = 0;
    var lastNonFatalMediaAt = 0;
    hls.on(window.Hls.Events.FRAG_BUFFERED, function () {
      nonFatalMediaErrors = 0;
      nonFatalNetErrors = 0;
    });
    hls.on(window.Hls.Events.ERROR, function (_ev, data) {
      if (!data) return;
      if (!data.fatal) {
        if (
          isLive &&
          window.Hls &&
          window.Hls.ErrorDetails &&
          (data.details === window.Hls.ErrorDetails.FRAG_LOAD_ERROR ||
            data.details === window.Hls.ErrorDetails.FRAG_LOAD_TIMEOUT ||
            data.details === window.Hls.ErrorDetails.LEVEL_LOAD_ERROR ||
            data.details === window.Hls.ErrorDetails.LEVEL_LOAD_TIMEOUT ||
            data.details === window.Hls.ErrorDetails.MANIFEST_LOAD_ERROR)
        ) {
          nonFatalNetErrors++;
          if (nonFatalNetErrors >= 5 && (!videoEl || videoEl.readyState < 2)) {
            nonFatalNetErrors = 0;
            triggerPlaybackFailover('Corte en la señal');
            return;
          }
        }
        if (
          data.type === window.Hls.ErrorTypes.MEDIA_ERROR &&
          (data.details === window.Hls.ErrorDetails.FRAG_PARSING_ERROR ||
            data.details === window.Hls.ErrorDetails.BUFFER_APPEND_ERROR)
        ) {
          nonFatalMediaErrors++;
          var nowMs = Date.now();
          if (nonFatalMediaErrors >= 3 && nowMs - lastNonFatalMediaAt > 12000) {
            lastNonFatalMediaAt = nowMs;
            nonFatalMediaErrors = 0;
            try { hls.recoverMediaError(); } catch (e) {}
          }
        }
        return;
      }
      if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR) {
        netErrorCount++;
        if (!directCorsRetried && nextUrl.indexOf('http') === 0 && nextUrl.indexOf('/api/') === -1) {
          directCorsRetried = true;
          var proxied = '/api/hls-proxy/stream.m3u8?abs=1&url=' + encodeURIComponent(nextUrl);
          currentUrl = proxied;
          hls.loadSource(proxied);
          return;
        }
        if (!directCorsRetried && currentUrl.indexOf('/api/hls-proxy') !== -1 && currentUrl.indexOf('abs=1') === -1) {
          directCorsRetried = true;
          var absProxied = currentUrl + (currentUrl.indexOf('?') === -1 ? '?' : '&') + 'abs=1';
          currentUrl = absProxied;
          hls.loadSource(absProxied);
          return;
        }
        if (netErrorCount <= 2) {
          setTimeout(function () {
            if (hlsInstance === hls) hls.startLoad();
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
        clearTimeout(nativeTimer);
      }
      playVideoSafely(targetSec, shouldPlay);
    };
    var nativeTimer = setTimeout(function () {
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
      clearTimeout(nativeTimer);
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
