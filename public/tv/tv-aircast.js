// ===================================================================
// RIFFAN AIRCAST RECEIVER (WEBRTC MIRROR + CANVAS FALLBACK + PHOTOS + VIDEO + MUSIC) (PURE ES5)
// ===================================================================
(function () {
  var aircastWs = null;
  var aircastReconnectTimer = null;
  var aircastRegisteredCode = '';
  var aircastEnabled = true;
  var aircastSenders = [];
  var aircastPc = null;
  var aircastPendingIce = [];
  var aircastActiveSenderId = '';
  var aircastActiveSenderName = '';
  var aircastActiveKind = 'idle'; // 'idle' | 'screen' | 'camera' | 'canvas' | 'photo' | 'video' | 'audio'
  var aircastOverlayOpen = false;
  var aircastHudTimer = null;
  var aircastStatusTimer = null;
  var aircastRotation = 0;
  var aircastAspectIndex = 0;
  var aircastLastFrameImg = null;
  var aircastCurrentTitle = '';
  var aircastCurrentSub = '';

  function getAirCastEls() {
    return {
      overlay: document.getElementById('tv-aircast-overlay'),
      video: document.getElementById('tv-aircast-video'),
      canvas: document.getElementById('tv-aircast-canvas'),
      photoWrap: document.getElementById('tv-aircast-photo-wrap'),
      photoImg: document.getElementById('tv-aircast-photo'),
      musicStage: document.getElementById('tv-aircast-music-stage'),
      musicTitle: document.getElementById('tv-aircast-music-title'),
      musicArtist: document.getElementById('tv-aircast-music-artist'),
      musicCur: document.getElementById('tv-aircast-music-cur'),
      musicDur: document.getElementById('tv-aircast-music-dur'),
      musicFill: document.getElementById('tv-aircast-music-fill'),
      audio: document.getElementById('tv-aircast-audio'),
      hud: document.getElementById('tv-aircast-hud'),
      dock: document.getElementById('tv-aircast-dock'),
      title: document.getElementById('tv-aircast-hud-title'),
      sub: document.getElementById('tv-aircast-hud-sub'),
      btnClose: document.getElementById('btn-aircast-close'),
      btnPlayPause: document.getElementById('btn-aircast-playpause'),
      btnRew: document.getElementById('btn-aircast-rew'),
      btnFf: document.getElementById('btn-aircast-ff'),
      btnRotate: document.getElementById('btn-aircast-rotate'),
      btnMute: document.getElementById('btn-aircast-mute'),
      btnAspect: document.getElementById('btn-aircast-aspect'),
      unmuteBanner: document.getElementById('tv-aircast-unmute-banner'),
      btnUnmuteNow: document.getElementById('btn-aircast-unmute-now'),
      timeCur: document.getElementById('tv-aircast-time-cur'),
      timeDur: document.getElementById('tv-aircast-time-dur'),
      progFill: document.getElementById('tv-aircast-progress-fill'),
      progRow: document.getElementById('tv-aircast-progress-row'),
      badge: document.getElementById('tv-aircast-state-badge')
    };
  }

  function getDeviceDisplayName() {
    if (typeof isTizenDevice !== 'undefined' && isTizenDevice) return 'Samsung Tizen TV';
    if (typeof isWebOsDevice !== 'undefined' && isWebOsDevice) return 'LG webOS Smart TV';
    return 'RiffanTV Smart TV';
  }

  function getDevicePlatformSlug() {
    if (typeof isTizenDevice !== 'undefined' && isTizenDevice) return 'tizen';
    if (typeof isWebOsDevice !== 'undefined' && isWebOsDevice) return 'webos';
    return 'tv-web';
  }

  function getRtcCtor() {
    return window.RTCPeerConnection || window.webkitRTCPeerConnection || null;
  }

  function sendCastWs(type, payload) {
    if (!aircastWs || aircastWs.readyState !== 1) return false;
    try {
      aircastWs.send(JSON.stringify({ type: type, payload: payload || {} }));
      return true;
    } catch (e) {
      return false;
    }
  }

  function sendPlaybackStatus(stateStr, extraErr) {
    var code = aircastRegisteredCode || (typeof pairingCode === 'string' ? pairingCode : '');
    if (!code || code.length !== 4) return;
    var els = getAirCastEls();
    var mediaEl = aircastActiveKind === 'audio' ? els.audio : els.video;
    var cur = 0;
    var dur = 0;
    var paused = false;
    var muted = false;
    var vol = 1;
    if (mediaEl && (aircastActiveKind === 'video' || aircastActiveKind === 'audio' || aircastActiveKind === 'screen' || aircastActiveKind === 'camera')) {
      try {
        cur = isFinite(mediaEl.currentTime) ? Number(mediaEl.currentTime || 0) : 0;
        dur = isFinite(mediaEl.duration) ? Number(mediaEl.duration || 0) : 0;
        paused = Boolean(mediaEl.paused);
        muted = Boolean(mediaEl.muted);
        vol = typeof mediaEl.volume === 'number' ? mediaEl.volume : 1;
      } catch (e) {}
    }
    var payload = {
      code: code,
      activeKind: aircastActiveKind || 'idle',
      state: stateStr || 'idle',
      title: aircastCurrentTitle || '',
      currentTime: cur,
      duration: dur,
      paused: paused,
      muted: muted,
      volume: vol,
      rotation: aircastRotation
    };
    if (aircastActiveSenderId) payload.senderId = aircastActiveSenderId;
    if (extraErr) payload.error = String(extraErr).slice(0, 180);
    sendCastWs('CAST_PLAYBACK_STATUS', payload);
  }

  function stopStatusLoop() {
    if (aircastStatusTimer) {
      clearInterval(aircastStatusTimer);
      aircastStatusTimer = null;
    }
  }

  function startStatusLoop() {
    stopStatusLoop();
    aircastStatusTimer = setInterval(function () {
      if (!aircastOverlayOpen) {
        stopStatusLoop();
        return;
      }
      var els = getAirCastEls();
      var mediaEl = aircastActiveKind === 'audio' ? els.audio : els.video;
      var st = 'playing';
      if (mediaEl && mediaEl.paused && (aircastActiveKind === 'video' || aircastActiveKind === 'audio')) {
        st = 'paused';
      }
      sendPlaybackStatus(st);
    }, 900);
  }

  function revealAirCastHud() {
    var els = getAirCastEls();
    if (els.hud) els.hud.className = 'aircast-hud';
    if (els.dock) els.dock.className = 'aircast-dock';
    if (aircastHudTimer) clearTimeout(aircastHudTimer);
    if (aircastActiveKind === 'audio' || aircastActiveKind === 'photo') {
      return; // Keep gentle controls handy for music / photo navigation or hide slowly
    }
    aircastHudTimer = setTimeout(function () {
      if (aircastOverlayOpen && (aircastActiveKind === 'screen' || aircastActiveKind === 'camera' || aircastActiveKind === 'canvas' || aircastActiveKind === 'video')) {
        if (els.hud) els.hud.className = 'aircast-hud hidden-hud';
        if (els.dock) els.dock.className = 'aircast-dock hidden-hud';
      }
    }, 4500);
  }

  function syncDockLabels() {
    var els = getAirCastEls();
    var mediaEl = aircastActiveKind === 'audio' ? els.audio : els.video;
    var isMediaSeekable = aircastActiveKind === 'video' || aircastActiveKind === 'audio';
    var isPhoto = aircastActiveKind === 'photo';
    var isLiveStream = aircastActiveKind === 'screen' || aircastActiveKind === 'camera' || aircastActiveKind === 'canvas';

    if (els.btnPlayPause) {
      els.btnPlayPause.style.display = isMediaSeekable ? 'inline-flex' : 'none';
      if (mediaEl) {
        els.btnPlayPause.textContent = mediaEl.paused ? 'Reanudar' : 'Pausar';
      }
    }
    if (els.btnRew) els.btnRew.style.display = isMediaSeekable ? 'inline-flex' : 'none';
    if (els.btnFf) els.btnFf.style.display = isMediaSeekable ? 'inline-flex' : 'none';
    if (els.btnRotate) els.btnRotate.style.display = isPhoto ? 'inline-flex' : 'none';
    if (els.btnAspect) {
      els.btnAspect.style.display = (isLiveStream || aircastActiveKind === 'video') ? 'inline-flex' : 'none';
    }
    if (els.btnMute) {
      els.btnMute.style.display = (aircastActiveKind === 'video' || aircastActiveKind === 'audio' || aircastActiveKind === 'screen' || aircastActiveKind === 'camera') ? 'inline-flex' : 'none';
      if (mediaEl) {
        els.btnMute.textContent = mediaEl.muted ? 'Activar sonido' : 'Silenciar';
      }
    }
    if (els.progRow) {
      els.progRow.style.display = isMediaSeekable ? 'flex' : 'none';
    }
  }

  function closePeerConnection() {
    aircastPendingIce = [];
    if (aircastPc) {
      try { aircastPc.ontrack = null; } catch (e) {}
      try { aircastPc.onicecandidate = null; } catch (e2) {}
      try { aircastPc.oniceconnectionstatechange = null; } catch (e3) {}
      try { aircastPc.close(); } catch (e4) {}
      aircastPc = null;
    }
  }

  function stopActiveElements() {
    var els = getAirCastEls();
    if (els.video) {
      try { els.video.pause(); } catch (e) {}
      try { els.video.srcObject = null; } catch (e2) {}
      try { els.video.removeAttribute('src'); els.video.load(); } catch (e3) {}
      els.video.style.display = 'none';
    }
    if (els.audio) {
      try { els.audio.pause(); } catch (e4) {}
      try { els.audio.removeAttribute('src'); els.audio.load(); } catch (e5) {}
    }
    if (els.canvas) {
      els.canvas.style.display = 'none';
    }
    if (els.photoWrap) {
      els.photoWrap.style.display = 'none';
    }
    if (els.photoImg) {
      els.photoImg.removeAttribute('src');
    }
    if (els.musicStage) {
      els.musicStage.style.display = 'none';
    }
    if (els.unmuteBanner) {
      els.unmuteBanner.style.display = 'none';
    }
  }

  function setScreenSaverForCast(prevent) {
    try {
      if (window.webapis && window.webapis.appcommon && window.webapis.appcommon.setScreenSaver) {
        window.webapis.appcommon.setScreenSaver(prevent ? 0 : 1);
      }
    } catch (e) {}
  }

  function closeTvAirCastOverlay(notifySender) {
    stopStatusLoop();
    if (aircastHudTimer) {
      clearTimeout(aircastHudTimer);
      aircastHudTimer = null;
    }
    closePeerConnection();
    stopActiveElements();
    setScreenSaverForCast(false);
    var prevKind = aircastActiveKind;
    aircastActiveKind = 'idle';
    aircastOverlayOpen = false;
    var els = getAirCastEls();
    if (els.overlay) els.overlay.style.display = 'none';
    if (notifySender && prevKind !== 'idle') {
      sendPlaybackStatus('idle');
    }
    if (typeof activeScreen !== 'undefined' && activeScreen === 'hub' && typeof activeHubTab !== 'undefined' && activeHubTab === 'aircast') {
      if (typeof renderHubContent === 'function') renderHubContent();
    }
    setTimeout(function () {
      if (typeof lastHubFocusedEl !== 'undefined' && lastHubFocusedEl && lastHubFocusedEl.focus) {
        lastHubFocusedEl.focus();
      } else {
        var activeTabBtn = document.querySelector('#hub-nav-tabs .hub-tab-btn.active');
        if (activeTabBtn && activeTabBtn.focus) activeTabBtn.focus();
      }
    }, 60);
  }

  function openAirCastOverlay(kind, titleText, subText, senderId, senderName) {
    // Pause any active TV catalog playback quietly so audio never overlaps
    try {
      if (typeof videoEl !== 'undefined' && videoEl && !videoEl.paused) videoEl.pause();
      if (typeof destroyHls === 'function') destroyHls();
    } catch (e) {}

    var els = getAirCastEls();
    if (!els.overlay) return;
    aircastActiveKind = kind;
    aircastOverlayOpen = true;
    aircastCurrentTitle = titleText || 'AirCast';
    aircastCurrentSub = subText || (senderName ? 'Desde ' + senderName : 'Conectado');
    if (senderId) aircastActiveSenderId = senderId;
    if (senderName) aircastActiveSenderName = senderName;

    if (els.title) els.title.textContent = aircastCurrentTitle;
    if (els.sub) els.sub.textContent = aircastCurrentSub;
    if (els.badge) {
      var badgeMap = {
        screen: 'PANTALLA EN DIRECTO',
        camera: 'CÁMARA EN DIRECTO',
        canvas: 'PANTALLA EN DIRECTO',
        photo: 'GALERÍA DE FOTOS',
        video: 'VÍDEO LOCAL',
        audio: 'MÚSICA EN TV'
      };
      els.badge.textContent = badgeMap[kind] || 'AIRCAST';
    }

    els.overlay.style.display = 'block';
    setScreenSaverForCast(true);
    syncDockLabels();
    revealAirCastHud();

    setTimeout(function () {
      if (els.btnClose && els.btnClose.focus) els.btnClose.focus();
    }, 80);
  }

  function playMediaElementSafely(mediaEl) {
    var els = getAirCastEls();
    if (!mediaEl) return;
    try {
      mediaEl.muted = false;
      mediaEl.volume = 1;
      var p = mediaEl.play();
      if (p && p.then) {
        p.then(
          function () {
            if (els.unmuteBanner) els.unmuteBanner.style.display = 'none';
            syncDockLabels();
          },
          function () {
            mediaEl.muted = true;
            var p2 = mediaEl.play();
            if (p2 && p2.catch) p2.catch(function () {});
            if (els.unmuteBanner) els.unmuteBanner.style.display = 'flex';
            syncDockLabels();
            setTimeout(function () {
              if (els.btnUnmuteNow && els.btnUnmuteNow.focus) els.btnUnmuteNow.focus();
            }, 90);
          }
        );
      }
    } catch (e) {}
  }

  function applyMediaAspect() {
    var els = getAirCastEls();
    if (!els.video) return;
    aircastAspectIndex = (aircastAspectIndex + 1) % 3;
    var mode = aircastAspectIndex === 0 ? 'contain' : (aircastAspectIndex === 1 ? 'cover' : 'fill');
    els.video.style.objectFit = mode;
    if (els.btnAspect) {
      els.btnAspect.textContent = aircastAspectIndex === 0 ? 'Ajustar' : (aircastAspectIndex === 1 ? 'Recortar' : 'Llenar');
    }
  }

  function applyPhotoRotation() {
    var els = getAirCastEls();
    if (!els.photoImg) return;
    var scaleStr = (aircastRotation % 180 !== 0) ? ' scale(0.86)' : '';
    els.photoImg.style.webkitTransform = 'rotate(' + aircastRotation + 'deg)' + scaleStr;
    els.photoImg.style.transform = 'rotate(' + aircastRotation + 'deg)' + scaleStr;
  }

  function handleIncomingSignal(payload) {
    if (!aircastEnabled) return;
    var Rtc = getRtcCtor();
    if (!Rtc || !payload || !payload.senderId) return;
    var code = aircastRegisteredCode || (typeof pairingCode === 'string' ? pairingCode : '');
    if (!code) return;

    if (payload.signalType === 'offer' && payload.sdp) {
      closePeerConnection();
      aircastActiveSenderId = payload.senderId;

      try {
        aircastPc = new Rtc({
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' }
          ]
        });
      } catch (pcErr) {
        sendPlaybackStatus('error', 'WebRTC no soportado en esta TV');
        return;
      }

      aircastPc.onicecandidate = function (ev) {
        if (ev && ev.candidate) {
          sendCastWs('CAST_SIGNAL', {
            code: code,
            senderId: payload.senderId,
            signalType: 'ice',
            candidate: {
              candidate: ev.candidate.candidate || '',
              sdpMid: ev.candidate.sdpMid || null,
              sdpMLineIndex: typeof ev.candidate.sdpMLineIndex === 'number' ? ev.candidate.sdpMLineIndex : null
            }
          });
        }
      };

      aircastPc.ontrack = function (ev) {
        var stream = (ev.streams && ev.streams[0]) ? ev.streams[0] : null;
        if (!stream && ev.track && typeof window.MediaStream === 'function') {
          stream = new window.MediaStream([ev.track]);
        }
        if (!stream) return;
        var els = getAirCastEls();
        stopActiveElements();
        var nextKind = (aircastActiveKind === 'camera') ? 'camera' : 'screen';
        openAirCastOverlay(
          nextKind,
          nextKind === 'camera' ? 'Cámara en directo' : 'Pantalla compartida',
          aircastActiveSenderName ? 'Transmitiendo desde ' + aircastActiveSenderName : 'En directo WebRTC',
          payload.senderId,
          aircastActiveSenderName
        );
        if (els.video) {
          els.video.style.display = 'block';
          els.video.style.objectFit = 'contain';
          els.video.srcObject = stream;
          playMediaElementSafely(els.video);
        }
        sendPlaybackStatus('playing');
        startStatusLoop();
      };

      aircastPc.oniceconnectionstatechange = function () {
        if (!aircastPc) return;
        var st = aircastPc.iceConnectionState;
        if (st === 'failed' || st === 'closed') {
          sendPlaybackStatus('error', 'Conexión WebRTC cerrada');
        }
      };

      var descCtor = window.RTCSessionDescription || null;
      var remoteDesc = descCtor ? new descCtor(payload.sdp) : payload.sdp;

      aircastPc.setRemoteDescription(remoteDesc).then(
        function () {
          while (aircastPendingIce.length > 0 && aircastPc) {
            var iceItem = aircastPendingIce.shift();
            try {
              var IceCtor = window.RTCIceCandidate || null;
              aircastPc.addIceCandidate(IceCtor ? new IceCtor(iceItem) : iceItem);
            } catch (e) {}
          }
          if (!aircastPc) return;
          aircastPc.createAnswer().then(
            function (answer) {
              if (!aircastPc) return;
              aircastPc.setLocalDescription(answer).then(
                function () {
                  sendCastWs('CAST_SIGNAL', {
                    code: code,
                    senderId: payload.senderId,
                    signalType: 'answer',
                    sdp: {
                      type: answer.type || 'answer',
                      sdp: answer.sdp || ''
                    }
                  });
                },
                function () {}
              );
            },
            function () {}
          );
        },
        function () {}
      );
      return;
    }

    if (payload.signalType === 'ice' && payload.candidate && aircastPc) {
      if (!aircastPc.remoteDescription || !aircastPc.remoteDescription.type) {
        aircastPendingIce.push(payload.candidate);
        return;
      }
      try {
        var IceCtor2 = window.RTCIceCandidate || null;
        aircastPc.addIceCandidate(IceCtor2 ? new IceCtor2(payload.candidate) : payload.candidate);
      } catch (iceErr) {}
    }
  }

  function handleIncomingFrameChunk(payload) {
    if (!aircastEnabled || !payload || !payload.frameData) return;
    var els = getAirCastEls();
    if (!els.canvas) return;
    if (!aircastOverlayOpen || aircastActiveKind !== 'canvas') {
      closePeerConnection();
      stopActiveElements();
      openAirCastOverlay(
        'canvas',
        'Pantalla compartida (Modo Compatibilidad)',
        aircastActiveSenderName ? 'Desde ' + aircastActiveSenderName : 'En directo',
        payload.senderId,
        aircastActiveSenderName
      );
      els.canvas.style.display = 'block';
      sendPlaybackStatus('playing');
      startStatusLoop();
    }
    if (!aircastLastFrameImg) {
      aircastLastFrameImg = new Image();
    }
    aircastLastFrameImg.onload = function () {
      if (!els.canvas || aircastActiveKind !== 'canvas') return;
      var w = aircastLastFrameImg.naturalWidth || payload.width || 1280;
      var h = aircastLastFrameImg.naturalHeight || payload.height || 720;
      if (els.canvas.width !== w) els.canvas.width = w;
      if (els.canvas.height !== h) els.canvas.height = h;
      var ctx = els.canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(aircastLastFrameImg, 0, 0, w, h);
      }
    };
    aircastLastFrameImg.src = payload.frameData;
  }

  function handleMediaEvent(payload) {
    if (!aircastEnabled || !payload || !payload.action) return;
    var els = getAirCastEls();

    if (payload.action === 'mirror_start') {
      aircastActiveKind = payload.kind === 'camera' ? 'camera' : 'screen';
      aircastActiveSenderId = payload.senderId || aircastActiveSenderId;
      aircastActiveSenderName = payload.senderName || aircastActiveSenderName;
      return;
    }

    if (payload.action === 'mirror_stop') {
      closeTvAirCastOverlay(true);
      return;
    }

    if (payload.action === 'show_photo' && payload.mediaUrl) {
      closePeerConnection();
      stopActiveElements();
      aircastRotation = typeof payload.rotation === 'number' ? payload.rotation : 0;
      var countLabel = (typeof payload.index === 'number' && typeof payload.total === 'number' && payload.total > 0)
        ? ('Foto ' + (payload.index + 1) + ' de ' + payload.total)
        : 'Foto en TV';
      openAirCastOverlay(
        'photo',
        payload.title || countLabel,
        (payload.senderName ? payload.senderName + ' · ' : '') + countLabel,
        payload.senderId,
        payload.senderName
      );
      if (els.photoWrap && els.photoImg) {
        els.photoWrap.style.display = 'flex';
        els.photoImg.src = payload.mediaUrl;
        applyPhotoRotation();
      }
      sendPlaybackStatus('playing');
      return;
    }

    if (payload.action === 'play_media' && payload.mediaUrl) {
      closePeerConnection();
      stopActiveElements();
      var isAudio = payload.kind === 'audio' || /^audio\//i.test(String(payload.mimeType || ''));
      if (isAudio) {
        openAirCastOverlay(
          'audio',
          payload.title || 'Música en tu TV',
          payload.senderName ? 'Reproduciendo desde ' + payload.senderName : 'Audio en directo',
          payload.senderId,
          payload.senderName
        );
        if (els.musicStage && els.audio) {
          els.musicStage.style.display = 'flex';
          if (els.musicTitle) els.musicTitle.textContent = payload.title || 'Pista de audio';
          if (els.musicArtist) els.musicArtist.textContent = payload.senderName ? 'Enviado desde ' + payload.senderName : 'Riffan AirCast';
          els.audio.src = payload.mediaUrl;
          playMediaElementSafely(els.audio);
        }
      } else {
        openAirCastOverlay(
          'video',
          payload.title || 'Vídeo en TV',
          payload.senderName ? 'Enviado desde ' + payload.senderName : 'Reproduciendo vídeo',
          payload.senderId,
          payload.senderName
        );
        if (els.video) {
          els.video.style.display = 'block';
          els.video.style.objectFit = 'contain';
          els.video.src = payload.mediaUrl;
          playMediaElementSafely(els.video);
        }
      }
      startStatusLoop();
      sendPlaybackStatus('playing');
      return;
    }

    if (payload.action === 'play_url' && payload.mediaUrl) {
      closeTvAirCastOverlay(false);
      var rawUrl = String(payload.mediaUrl || '').trim();
      var title = payload.title || 'Enlace web enviado a TV';
      if (typeof unlockAudio === 'function') unlockAudio();

      var ytMatch = rawUrl.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{6,16})/i);
      if (ytMatch && ytMatch[1] && typeof applyVideoState === 'function') {
        if (typeof switchTvScreen === 'function') switchTvScreen('player');
        applyVideoState({
          mode: 'youtube',
          url: rawUrl,
          youtubeId: ytMatch[1],
          title: title,
          subtitle: 'AirCast · YouTube',
          isPlaying: true,
          isLive: false,
          currentTime: 0
        }, true);
        sendPlaybackStatus('playing');
        return;
      }

      if (/\.(m3u8|mp4|webm|mov)(\?|$)/i.test(rawUrl) && typeof applyVideoState === 'function') {
        if (typeof switchTvScreen === 'function') switchTvScreen('player');
        var directMode = /\.m3u8(\?|$)/i.test(rawUrl) ? 'hls' : 'direct';
        applyVideoState({
          mode: directMode,
          url: directMode === 'hls' ? ('/api/hls-proxy?url=' + encodeURIComponent(rawUrl)) : rawUrl,
          title: title,
          subtitle: 'AirCast · Enlace directo',
          isPlaying: true,
          isLive: false,
          currentTime: 0
        }, true);
        sendPlaybackStatus('playing');
        return;
      }

      if (typeof playLocalStream === 'function') {
        playLocalStream(title, 'AirCast Web', 'url=' + encodeURIComponent(rawUrl) + '&title=' + encodeURIComponent(title));
        sendPlaybackStatus('playing');
      }
      return;
    }

    if (payload.action === 'control') {
      var cmd = payload.cmd;
      var mediaEl = aircastActiveKind === 'audio' ? els.audio : els.video;
      if (cmd === 'stop') {
        closeTvAirCastOverlay(true);
        return;
      }
      if (cmd === 'rotate' && aircastActiveKind === 'photo') {
        aircastRotation = typeof payload.value === 'number'
          ? (payload.value % 360)
          : ((aircastRotation + 90) % 360);
        applyPhotoRotation();
        sendPlaybackStatus('playing');
        return;
      }
      if (!mediaEl) return;
      if (cmd === 'play') {
        mediaEl.play();
      } else if (cmd === 'pause') {
        mediaEl.pause();
      } else if (cmd === 'toggle_play') {
        if (mediaEl.paused) mediaEl.play();
        else mediaEl.pause();
      } else if (cmd === 'seek' && typeof payload.value === 'number') {
        mediaEl.currentTime = Math.max(0, payload.value);
      } else if (cmd === 'seek_delta' && typeof payload.value === 'number') {
        mediaEl.currentTime = Math.max(0, (mediaEl.currentTime || 0) + payload.value);
      } else if (cmd === 'mute') {
        mediaEl.muted = true;
      } else if (cmd === 'unmute') {
        mediaEl.muted = false;
        if (els.unmuteBanner) els.unmuteBanner.style.display = 'none';
      } else if (cmd === 'volume' && typeof payload.value === 'number') {
        mediaEl.muted = false;
        mediaEl.volume = Math.max(0, Math.min(1, payload.value));
      }
      syncDockLabels();
      sendPlaybackStatus(mediaEl.paused ? 'paused' : 'playing');
    }
  }

  function handleSecondScreenCommand(payload) {
    if (!payload || !payload.command) return;
    var cmd = String(payload.command);
    var vid = document.getElementById('video-el') || (typeof videoEl !== 'undefined' ? videoEl : null);
    if (cmd === 'play_pause' && vid) {
      if (vid.paused) {
        var playPromise = vid.play();
        if (playPromise && playPromise.catch) playPromise.catch(function () {});
      } else {
        vid.pause();
      }
      if (typeof showToast === 'function') showToast(vid.paused ? 'Pausado desde móvil' : 'Reproduciendo');
      return;
    }
    if (cmd === 'replay_25s') {
      if (typeof window.triggerTvInstantReplay25s === 'function') {
        window.triggerTvInstantReplay25s();
      } else if (vid && isFinite(vid.currentTime)) {
        vid.currentTime = Math.max(0, vid.currentTime - 25);
      }
      return;
    }
    if (cmd === 'seek' && vid && typeof payload.seekSec === 'number' && isFinite(payload.seekSec)) {
      vid.currentTime = Math.max(0, payload.seekSec);
      return;
    }
    if (cmd === 'volume' && vid && typeof payload.volume === 'number' && isFinite(payload.volume)) {
      vid.muted = false;
      vid.volume = Math.max(0, Math.min(1, payload.volume));
      return;
    }
    if (cmd === 'channel_switch') {
      if (payload.channelId && typeof window.triggerTvStreamWarmup === 'function') {
        window.triggerTvStreamWarmup('second_screen_switch', payload.channelId, []);
      }
      if (payload.sourceUrl && typeof loadVideoStream === 'function') {
        loadVideoStream(payload.sourceUrl, { title: payload.channelName || payload.channelId || 'Directo' });
      }
      if (typeof showToast === 'function') {
        showToast('Canal: ' + String(payload.channelName || payload.channelId || 'Directo'));
      }
      return;
    }
    if (cmd === 'subtitle_toggle' && vid && vid.textTracks && vid.textTracks.length > 0) {
      var enableSub = payload.subtitleEnabled !== false;
      for (var ti = 0; ti < vid.textTracks.length; ti++) {
        vid.textTracks[ti].mode = enableSub && ti === 0 ? 'showing' : 'disabled';
      }
      if (typeof showToast === 'function') showToast(enableSub ? 'Subtítulos activados' : 'Subtítulos desactivados');
      return;
    }
    if (cmd === 'audio_preset' && payload.audioPreset && typeof showToast === 'function') {
      showToast('Audio: ' + String(payload.audioPreset));
    }
  }

  function registerReceiverNow(codeOverride) {
    var code = String(codeOverride || (typeof pairingCode === 'string' ? pairingCode : '')).replace(/\D/g, '').slice(0, 4);
    if (code.length !== 4) return;
    aircastRegisteredCode = code;
    sendCastWs('CAST_REGISTER_RECEIVER', {
      code: code,
      deviceName: getDeviceDisplayName(),
      platform: getDevicePlatformSlug(),
      enabled: aircastEnabled,
      supportsWebRtc: Boolean(getRtcCtor())
    });
  }

  function connectAirCastWs() {
    if (!window.WebSocket) return;
    if (aircastWs && (aircastWs.readyState === 0 || aircastWs.readyState === 1)) return;
    try {
      var proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      var host = window.location.host;
      if (!host && typeof window.__RIFFAN_API_ORIGIN__ === 'string' && window.__RIFFAN_API_ORIGIN__.indexOf('http') === 0) {
        var cleanOrig = window.__RIFFAN_API_ORIGIN__.replace(/\/+$/, '');
        proto = cleanOrig.indexOf('https://') === 0 ? 'wss:' : 'ws:';
        host = cleanOrig.replace(/^https?:\/\//i, '');
      }
      var ws = new WebSocket(proto + '//' + host + '/ws');
      aircastWs = ws;

      ws.onopen = function () {
        registerReceiverNow();
      };

      ws.onmessage = function (ev) {
        try {
          var msg = JSON.parse(ev.data);
          var p = msg.payload || {};
          if (msg.type === 'CAST_RECEIVER_READY') {
            aircastSenders = Array.isArray(p.senders) ? p.senders : [];
            if (typeof activeScreen !== 'undefined' && activeScreen === 'hub' && typeof activeHubTab !== 'undefined' && activeHubTab === 'aircast') {
              renderTvAirCastInto(document.getElementById('hub-dynamic-content'));
            }
          } else if (msg.type === 'CAST_SENDER_CONNECTED') {
            aircastSenders = Array.isArray(p.senders) ? p.senders : [];
            if (p.senderName && typeof showToast === 'function') {
              showToast('AirCast conectado: ' + p.senderName);
            }
            if (typeof activeScreen !== 'undefined' && activeScreen === 'hub' && typeof activeHubTab !== 'undefined' && activeHubTab === 'aircast') {
              renderTvAirCastInto(document.getElementById('hub-dynamic-content'));
            }
          } else if (msg.type === 'CAST_SENDER_DISCONNECTED') {
            aircastSenders = Array.isArray(p.senders) ? p.senders : [];
            if (p.senderId && p.senderId === aircastActiveSenderId && (aircastActiveKind === 'screen' || aircastActiveKind === 'camera' || aircastActiveKind === 'canvas')) {
              closeTvAirCastOverlay(false);
            }
            if (typeof activeScreen !== 'undefined' && activeScreen === 'hub' && typeof activeHubTab !== 'undefined' && activeHubTab === 'aircast') {
              renderTvAirCastInto(document.getElementById('hub-dynamic-content'));
            }
          } else if (msg.type === 'CAST_SIGNAL') {
            handleIncomingSignal(p);
          } else if (msg.type === 'CAST_MEDIA_EVENT') {
            handleMediaEvent(p);
          } else if (msg.type === 'SECOND_SCREEN_COMMAND') {
            handleSecondScreenCommand(p);
          } else if (msg.type === 'CAST_FRAME_CHUNK') {
            handleIncomingFrameChunk(p);
          }
        } catch (err) {}
      };

      ws.onclose = function () {
        aircastWs = null;
        if (aircastReconnectTimer) clearTimeout(aircastReconnectTimer);
        aircastReconnectTimer = setTimeout(connectAirCastWs, 2500);
      };
    } catch (e) {}
  }

  function wireMediaProgressEvents() {
    var els = getAirCastEls();
    var updateClock = function (mediaEl) {
      if (!mediaEl || !aircastOverlayOpen) return;
      var cur = isFinite(mediaEl.currentTime) ? Number(mediaEl.currentTime || 0) : 0;
      var dur = isFinite(mediaEl.duration) ? Number(mediaEl.duration || 0) : 0;
      var curTxt = typeof formatSecClock === 'function' ? formatSecClock(cur) : '00:00';
      var durTxt = dur > 0 && typeof formatSecClock === 'function' ? formatSecClock(dur) : '--:--';
      var pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;
      if (els.timeCur) els.timeCur.textContent = curTxt;
      if (els.timeDur) els.timeDur.textContent = durTxt;
      if (els.progFill) els.progFill.style.width = pct.toFixed(1) + '%';
      if (els.musicCur) els.musicCur.textContent = curTxt;
      if (els.musicDur) els.musicDur.textContent = durTxt;
      if (els.musicFill) els.musicFill.style.width = pct.toFixed(1) + '%';
    };

    if (els.video) {
      els.video.addEventListener('timeupdate', function () { updateClock(els.video); });
      els.video.addEventListener('play', syncDockLabels);
      els.video.addEventListener('pause', syncDockLabels);
      els.video.addEventListener('ended', function () { sendPlaybackStatus('ended'); });
    }
    if (els.audio) {
      els.audio.addEventListener('timeupdate', function () { updateClock(els.audio); });
      els.audio.addEventListener('play', syncDockLabels);
      els.audio.addEventListener('pause', syncDockLabels);
      els.audio.addEventListener('ended', function () { sendPlaybackStatus('ended'); });
    }
    if (els.btnClose) {
      els.btnClose.onclick = function () { closeTvAirCastOverlay(true); };
    }
    if (els.btnPlayPause) {
      els.btnPlayPause.onclick = function () {
        var m = aircastActiveKind === 'audio' ? els.audio : els.video;
        if (!m) return;
        if (m.paused) m.play();
        else m.pause();
        syncDockLabels();
        sendPlaybackStatus(m.paused ? 'paused' : 'playing');
      };
    }
    if (els.btnRew) {
      els.btnRew.onclick = function () {
        var m = aircastActiveKind === 'audio' ? els.audio : els.video;
        if (!m) return;
        m.currentTime = Math.max(0, (m.currentTime || 0) - 10);
        sendPlaybackStatus(m.paused ? 'paused' : 'playing');
      };
    }
    if (els.btnFf) {
      els.btnFf.onclick = function () {
        var m = aircastActiveKind === 'audio' ? els.audio : els.video;
        if (!m) return;
        m.currentTime = (m.currentTime || 0) + 10;
        sendPlaybackStatus(m.paused ? 'paused' : 'playing');
      };
    }
    if (els.btnRotate) {
      els.btnRotate.onclick = function () {
        aircastRotation = (aircastRotation + 90) % 360;
        applyPhotoRotation();
        sendPlaybackStatus('playing');
      };
    }
    if (els.btnMute) {
      els.btnMute.onclick = function () {
        var m = aircastActiveKind === 'audio' ? els.audio : els.video;
        if (!m) return;
        m.muted = !m.muted;
        if (!m.muted && els.unmuteBanner) els.unmuteBanner.style.display = 'none';
        syncDockLabels();
        sendPlaybackStatus(m.paused ? 'paused' : 'playing');
      };
    }
    if (els.btnUnmuteNow) {
      els.btnUnmuteNow.onclick = function () {
        var m = aircastActiveKind === 'audio' ? els.audio : els.video;
        if (m) {
          m.muted = false;
          m.volume = 1;
          var p = m.play();
          if (p && p.catch) p.catch(function () {});
        }
        if (els.unmuteBanner) els.unmuteBanner.style.display = 'none';
        syncDockLabels();
      };
    }
    if (els.btnAspect) {
      els.btnAspect.onclick = applyMediaAspect;
    }
  }

  function renderTvAirCastInto(container) {
    if (!container) return;
    container.innerHTML = '';

    var code = (typeof pairingCode === 'string' && pairingCode.length === 4) ? pairingCode : '••••';
    var origin = (typeof window.__RIFFAN_API_ORIGIN__ === 'string' && window.__RIFFAN_API_ORIGIN__) || 'https://riffantv.duckdns.org';
    var castUrl = origin + '/proyectar' + (code.length === 4 ? ('?code=' + encodeURIComponent(code)) : '');
    var displayHost = origin.replace(/^https?:\/\//i, '') + '/proyectar';
    var qrMarkup = (code.length === 4 && typeof buildQrSvgMarkup === 'function')
      ? buildQrSvgMarkup(castUrl)
      : '<div style="color:#090A10;font-weight:900;font-size:20px;">••••</div>';

    var sendersHtml = '';
    if (aircastSenders.length > 0) {
      for (var si = 0; si < aircastSenders.length; si++) {
        sendersHtml +=
          '<div class="aircast-sender-pill">' +
          '<span class="aircast-live-dot"></span>' +
          '<span>' + (typeof escapeHtml === 'function' ? escapeHtml(aircastSenders[si].senderName || 'Navegador conectado') : 'Navegador') + '</span>' +
          '</div>';
      }
    } else {
      sendersHtml = '<div class="aircast-empty-senders">Esperando conexión desde móvil, tablet o PC...</div>';
    }

    var wrap = document.createElement('div');
    wrap.className = 'aircast-hub-stage';
    wrap.innerHTML =
      '<div class="aircast-hub-left">' +
      '<div class="aircast-kicker">AIRCAST PARA TU TV · COMPATIBLE CON CUALQUIER NAVEGADOR</div>' +
      '<h1 class="aircast-hero-title">' + (aircastEnabled ? 'Receptor activo' : 'Receptor en pausa') + '</h1>' +
      '<p class="aircast-hero-sub">' +
      (aircastEnabled
        ? 'Duplica la pantalla de tu PC o Android, o envía fotos, vídeos y música desde iPhone, Android u ordenador sin instalar nada.'
        : 'El receptor está pausado. Actívalo para recibir pantalla, fotos, vídeos o música.') +
      '</p>' +
      '<div class="aircast-identity-row">' +
      '<div class="aircast-device-chip">' +
      '<span class="aircast-device-label">DISPOSITIVO</span>' +
      '<strong>' + getDeviceDisplayName() + '</strong>' +
      '</div>' +
      '<div class="aircast-code-chip">' +
      '<span class="aircast-device-label">CÓDIGO DE CONEXIÓN</span>' +
      '<strong id="aircast-hub-code">' + code + '</strong>' +
      '</div>' +
      '</div>' +
      '<div class="aircast-steps-list">' +
      '<div class="aircast-step-line"><span class="aircast-step-num">1</span><span>Abre Chrome, Safari o Edge y entra en <strong>' + displayHost + '</strong></span></div>' +
      '<div class="aircast-step-line"><span class="aircast-step-num">2</span><span>Escanea el QR o escribe el código <strong>' + code + '</strong> para empezar</span></div>' +
      '</div>' +
      '<div class="aircast-caps-line">Duplicar pantalla (PC/Android) · Fotos y álbumes · Vídeos locales · Música · Cámara · Enlaces</div>' +
      '<div class="aircast-actions-row">' +
      '<button type="button" id="btn-aircast-toggle" class="' + (aircastEnabled ? 'tv-btn' : 'tv-btn-primary') + '" tabindex="0">' +
      (aircastEnabled ? 'Pausar receptor' : 'Activar receptor') +
      '</button>' +
      '<button type="button" id="btn-aircast-newcode" class="tv-btn" tabindex="0">Nuevo código</button>' +
      '<button type="button" id="btn-aircast-fs" class="tv-btn-fullscreen" tabindex="0">Pantalla completa</button>' +
      '</div>' +
      '</div>' +
      '<div class="aircast-hub-right">' +
      '<div class="aircast-qr-card">' +
      '<div class="aircast-qr-box">' + qrMarkup + '</div>' +
      '<div class="aircast-qr-caption">Escanea con la cámara de tu móvil</div>' +
      '</div>' +
      '<div class="aircast-senders-box">' +
      '<div class="aircast-senders-head">Navegadores conectados (' + aircastSenders.length + ')</div>' +
      sendersHtml +
      '</div>' +
      '</div>';

    container.appendChild(wrap);

    setTimeout(function () {
      var bToggle = document.getElementById('btn-aircast-toggle');
      var bNew = document.getElementById('btn-aircast-newcode');
      var bFs = document.getElementById('btn-aircast-fs');
      if (bToggle) {
        bToggle.onclick = function () {
          aircastEnabled = !aircastEnabled;
          if (!aircastEnabled && aircastOverlayOpen) {
            closeTvAirCastOverlay(true);
          }
          var curCode = aircastRegisteredCode || (typeof pairingCode === 'string' ? pairingCode : '');
          if (curCode && curCode.length === 4) {
            sendCastWs('CAST_RECEIVER_TOGGLE', { code: curCode, enabled: aircastEnabled });
          }
          renderTvAirCastInto(container);
          setTimeout(function () {
            var ref = document.getElementById('btn-aircast-toggle');
            if (ref && ref.focus) ref.focus();
          }, 20);
        };
      }
      if (bNew) {
        bNew.onclick = function () {
          if (typeof requestPairingCode === 'function') requestPairingCode(true);
          if (typeof showToast === 'function') showToast('Generando nuevo código...');
        };
      }
      if (bFs) {
        bFs.onclick = function () {
          if (typeof unlockAudio === 'function') unlockAudio();
          if (typeof requestTvFullscreen === 'function') requestTvFullscreen(false);
        };
      }
    }, 0);
  }

  window.isTvAirCastActive = function () {
    return aircastOverlayOpen;
  };
  window.closeTvAirCastOverlay = closeTvAirCastOverlay;
  window.renderTvAirCastInto = renderTvAirCastInto;
  window.syncTvAirCastCode = function (code) {
    if (code && code.length === 4) {
      connectAirCastWs();
      registerReceiverNow(code);
      if (typeof activeScreen !== 'undefined' && activeScreen === 'hub' && typeof activeHubTab !== 'undefined' && activeHubTab === 'aircast') {
        var el = document.getElementById('aircast-hub-code');
        if (!el) renderTvAirCastInto(document.getElementById('hub-dynamic-content'));
        else renderTvAirCastInto(document.getElementById('hub-dynamic-content'));
      }
    }
  };
  window.handleTvAirCastKey = function (code, e) {
    if (!aircastOverlayOpen) return false;
    revealAirCastHud();
    if (code === 27 || code === 8 || code === 4 || code === 10009 || code === 461 || code === 413) {
      if (e && e.preventDefault) e.preventDefault();
      closeTvAirCastOverlay(true);
      return true;
    }
    var els = getAirCastEls();
    var m = aircastActiveKind === 'audio' ? els.audio : els.video;
    if (code === 32 || code === 415 || code === 10252 || code === 179 || code === 85) {
      if ((aircastActiveKind === 'video' || aircastActiveKind === 'audio') && m) {
        if (e && e.preventDefault) e.preventDefault();
        if (m.paused) m.play();
        else m.pause();
        syncDockLabels();
        sendPlaybackStatus(m.paused ? 'paused' : 'playing');
        return true;
      }
    }
    if (code === 412 && (aircastActiveKind === 'video' || aircastActiveKind === 'audio') && m) {
      if (e && e.preventDefault) e.preventDefault();
      m.currentTime = Math.max(0, (m.currentTime || 0) - 10);
      return true;
    }
    if (code === 417 && (aircastActiveKind === 'video' || aircastActiveKind === 'audio') && m) {
      if (e && e.preventDefault) e.preventDefault();
      m.currentTime = (m.currentTime || 0) + 10;
      return true;
    }
    return false;
  };

  wireMediaProgressEvents();
  connectAirCastWs();
  setInterval(function () {
    if (typeof pairingCode === 'string' && pairingCode.length === 4 && pairingCode !== aircastRegisteredCode) {
      connectAirCastWs();
      registerReceiverNow(pairingCode);
    }
  }, 1500);
})();
