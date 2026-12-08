// ===================================================================
// RIFFAN MOTION ARENA AR FOR SMART TV (STRICT ES5, TIZEN/WEBOS READY)
// Live HD Phone Camera WebRTC + Dual AI/Optical Motion Tracking + 5 AR Games
// ===================================================================
var tvMotionWs = null;
var tvMotionPc = null;
var tvMotionDc = null;
var tvMotionPendingIce = [];
var tvMotionCode = '';
var tvMotionHasCam = false;
var tvMotionCamName = '';
var tvMotionMirror = true;
var tvMotionGameId = 'fruit';
var tvMotionPhase = 'lobby';
var tvMotionShowQr = true;
var tvMotionRemoteHands = [];
var tvMotionRemoteFaces = [];
var tvMotionRemoteAt = 0;
var tvMotionPrevGrid = null;
var tvMotionOptTimer = 0;
var tvMotionOptHands = [];
var tvMotionKeys = { left: false, right: false, up: false, down: false, act: false };
var tvMotionCursor = { x: 0.5, y: 0.52, vx: 0, vy: 0 };
var tvMotionVideoEl = null;
var tvMotionDrawCanvas = null;
var tvMotionDrawCtx = null;
var tvMotionOptCanvas = null;
var tvMotionOptCtx = null;
var tvMotionRelayImg = null;
var tvMotionRelayReady = false;
var tvMotionRelayAt = 0;
var tvMotionRelayLoading = false;

var MOTION_MODES = [
  { id: 'fruit', num: '1', label: 'Katana Fruta', sub: 'Corta frutas neón y esquiva bombas con la mano' },
  { id: 'draw', num: '2', label: 'Lienzo Aire', sub: 'Dibuja neón en el aire · OK cambia color · 0 borra' },
  { id: 'eat', num: '3', label: 'Lluvia Glotona', sub: 'Atrapa pizzas y estrellas con tu cara o manos' },
  { id: 'beat', num: '4', label: 'Pulso 2P', sub: 'Duelo izquierda vs derecha atrapando energía' },
  { id: 'sandbox', num: '5', label: 'Espejo Mágico', sub: 'Corona real, gafas neón y aura interactiva AR' }
];

function drawMotionRRect(ctx, x, y, w, h, r) {
  var rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function makeMotionPinCode() {
  if (typeof pairingCode === 'string' && /^\d{4}$/.test(pairingCode)) return pairingCode;
  return String(Math.floor(1000 + Math.random() * 9000));
}

function getMotionCamUrl(pin) {
  var origin = typeof getTvRacingPublicOrigin === 'function'
    ? getTvRacingPublicOrigin()
    : (window.location.origin || ('https://' + (window.location.host || 'localhost')));
  return origin + '/motioncam?code=' + encodeURIComponent(pin);
}

function closeMotionPeer() {
  tvMotionPendingIce = [];
  tvMotionRelayReady = false;
  tvMotionRelayAt = 0;
  tvMotionRelayLoading = false;
  if (tvMotionDc) {
    try { tvMotionDc.onmessage = null; tvMotionDc.close(); } catch (e0) {}
    tvMotionDc = null;
  }
  if (tvMotionPc) {
    try {
      tvMotionPc.ontrack = null;
      tvMotionPc.onaddstream = null;
      tvMotionPc.onicecandidate = null;
      tvMotionPc.close();
    } catch (e1) {}
    tvMotionPc = null;
  }
  if (tvMotionVideoEl) {
    try {
      tvMotionVideoEl.pause();
      tvMotionVideoEl.srcObject = null;
      tvMotionVideoEl.style.display = 'none';
    } catch (e2) {}
  }
}

function closeTvMotionArenaGame() {
  closeMotionPeer();
  if (tvMotionWs) {
    tvMotionWs.onclose = null;
    try { tvMotionWs.close(); } catch (e3) {}
    tvMotionWs = null;
  }
  tvMotionHasCam = false;
  tvMotionCamName = '';
  tvMotionRemoteHands = [];
  tvMotionRemoteFaces = [];
  tvMotionOptHands = [];
  tvMotionPrevGrid = null;
  tvMotionVideoEl = null;
  tvMotionDrawCanvas = null;
  tvMotionDrawCtx = null;
  tvMotionOptCanvas = null;
  tvMotionOptCtx = null;
  tvMotionRelayImg = null;
  tvMotionKeys = { left: false, right: false, up: false, down: false, act: false };
}
window.closeTvMotionArenaGame = closeTvMotionArenaGame;

function ingestMotionTrackPacket(frame) {
  if (!frame || typeof frame !== 'object') return;
  tvMotionRemoteHands = Array.isArray(frame.hands) ? frame.hands : [];
  tvMotionRemoteFaces = Array.isArray(frame.faces) ? frame.faces : [];
  tvMotionRemoteAt = Date.now();
}

function bindMotionDataChannel(dc) {
  if (!dc) return;
  tvMotionDc = dc;
  dc.onmessage = function (ev) {
    try {
      var data = JSON.parse(String(ev.data || '{}'));
      if (data && data.type === 'track' && data.frame) {
        ingestMotionTrackPacket(data.frame);
      } else if (data && Array.isArray(data.hands)) {
        ingestMotionTrackPacket(data);
      }
    } catch (e) {}
  };
}

function ensureMotionGamePlaying() {
  tvMotionShowQr = false;
  if (tvMotionPhase === 'lobby' && typeof window.__tvMotionRestart === 'function') {
    window.__tvMotionRestart();
  }
}

function ingestMotionRelayFrame(p) {
  if (!p || typeof p.frameData !== 'string') return;
  if (!tvMotionRelayImg) {
    tvMotionRelayImg = new Image();
    tvMotionRelayImg.onload = function () {
      tvMotionRelayReady = true;
      tvMotionRelayAt = Date.now();
      tvMotionRelayLoading = false;
    };
    tvMotionRelayImg.onerror = function () {
      tvMotionRelayLoading = false;
    };
  }
  if (!tvMotionRelayLoading) {
    tvMotionRelayLoading = true;
    tvMotionRelayImg.src = p.frameData;
  }
}

function connectMotionTvWs(pin, onCamUiSync) {
  if (!window.WebSocket || typeof getTvRacingWsUrl !== 'function') return;
  try {
    var ws = new WebSocket(getTvRacingWsUrl());
    tvMotionWs = ws;
    ws.onopen = function () {
      if (tvMotionWs !== ws) return;
      ws.send(JSON.stringify({
        type: 'MOTION_TV_REGISTER',
        payload: { code: pin, deviceName: 'Samsung Smart TV' }
      }));
    };
    ws.onmessage = function (ev) {
      if (tvMotionWs !== ws) return;
      try {
        var msg = JSON.parse(String(ev.data || '{}'));
        var p = msg.payload || {};
        if (msg.type === 'MOTION_CAM_CONNECTED') {
          tvMotionHasCam = true;
          tvMotionCamName = p.deviceName || 'Cámara Móvil HD';
          ensureMotionGamePlaying();
          if (onCamUiSync) onCamUiSync();
        } else if (msg.type === 'MOTION_CAM_DISCONNECTED') {
          var list = Array.isArray(p.cameras) ? p.cameras : [];
          tvMotionHasCam = list.length > 0;
          if (!tvMotionHasCam) {
            tvMotionCamName = '';
            closeMotionPeer();
          }
          if (onCamUiSync) onCamUiSync();
        } else if (msg.type === 'MOTION_VIDEO_FRAME') {
          tvMotionHasCam = true;
          ingestMotionRelayFrame(p);
          if (tvMotionShowQr || tvMotionPhase === 'lobby') {
            ensureMotionGamePlaying();
            if (onCamUiSync) onCamUiSync();
          }
        } else if (msg.type === 'MOTION_TRACK_FRAME' && p.frame) {
          ingestMotionTrackPacket(p.frame);
          if (tvMotionShowQr || tvMotionPhase === 'lobby') {
            ensureMotionGamePlaying();
            if (onCamUiSync) onCamUiSync();
          }
        } else if (msg.type === 'MOTION_TV_COMMAND') {
          if ((p.cmd === 'select_game' || p.cmd === 'switch_game') && typeof p.value === 'string') {
            if (typeof window.__tvMotionSwitchGame === 'function') window.__tvMotionSwitchGame(p.value);
          } else if (p.cmd === 'start_game' || p.cmd === 'restart_game') {
            if (typeof window.__tvMotionRestart === 'function') window.__tvMotionRestart();
          } else if (p.cmd === 'pause_game' || p.cmd === 'toggle_pause') {
            if (typeof window.__tvMotionPrimaryAction === 'function') window.__tvMotionPrimaryAction();
          } else if (p.cmd === 'set_mirror' && typeof p.value === 'boolean') {
            tvMotionMirror = p.value;
            if (tvMotionVideoEl) tvMotionVideoEl.style.transform = tvMotionMirror ? 'scaleX(-1)' : 'none';
          } else if ((p.cmd === 'clear_canvas' || p.cmd === 'clear_draw') && tvMotionDrawCtx && tvMotionDrawCanvas) {
            tvMotionDrawCtx.clearRect(0, 0, tvMotionDrawCanvas.width, tvMotionDrawCanvas.height);
          }
        } else if (msg.type === 'MOTION_SIGNAL' && p.from === 'camera') {
          handleMotionSignalFromCam(ws, pin, p, onCamUiSync);
        }
      } catch (err) {}
    };
    ws.onclose = function () {
      if (tvMotionWs === ws && TV_GAME_ACTIVE === 'motiontv') {
        setTimeout(function () {
          if (TV_GAME_ACTIVE === 'motiontv') connectMotionTvWs(pin, onCamUiSync);
        }, 2500);
      }
    };
  } catch (e) {}
}

function sendMotionFallbackSignal(ws, pin, senderId) {
  if (ws && ws.readyState === 1 && senderId) {
    try {
      ws.send(JSON.stringify({
        type: 'MOTION_SIGNAL',
        payload: { code: pin, senderId: senderId, signalType: 'fallback' }
      }));
    } catch (e) {}
  }
}

function handleMotionSignalFromCam(ws, pin, p, onCamUiSync) {
  var Rtc = window.RTCPeerConnection || window.webkitRTCPeerConnection || null;
  if (!Rtc) {
    sendMotionFallbackSignal(ws, pin, p.senderId);
    return;
  }
  if (p.signalType === 'offer' && p.sdp) {
    closeMotionPeer();
    var pc = null;
    try {
      pc = new Rtc({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' }
        ]
      });
    } catch (eRtc) {
      sendMotionFallbackSignal(ws, pin, p.senderId);
      return;
    }
    tvMotionPc = pc;
    pc.ondatachannel = function (ev) {
      if (ev && ev.channel) bindMotionDataChannel(ev.channel);
    };
    pc.onicecandidate = function (ev) {
      if (ev.candidate && ws && ws.readyState === 1) {
        ws.send(JSON.stringify({
          type: 'MOTION_SIGNAL',
          payload: {
            code: pin,
            senderId: p.senderId,
            signalType: 'ice',
            candidate: ev.candidate.toJSON ? ev.candidate.toJSON() : {
              candidate: ev.candidate.candidate || '',
              sdpMid: ev.candidate.sdpMid || null,
              sdpMLineIndex: typeof ev.candidate.sdpMLineIndex === 'number' ? ev.candidate.sdpMLineIndex : null
            }
          }
        }));
      }
    };
    function attachRemoteStream(stream) {
      if (stream && tvMotionVideoEl) {
        tvMotionVideoEl.srcObject = stream;
        tvMotionVideoEl.style.display = 'block';
        tvMotionVideoEl.style.transform = tvMotionMirror ? 'scaleX(-1)' : 'none';
        var pr = tvMotionVideoEl.play();
        if (pr && pr.catch) pr.catch(function () {});
        tvMotionHasCam = true;
        ensureMotionGamePlaying();
        if (onCamUiSync) onCamUiSync();
      }
    }
    pc.ontrack = function (ev) {
      var stream = (ev.streams && ev.streams[0]) ? ev.streams[0] : null;
      if (!stream && ev.track && typeof window.MediaStream === 'function') {
        stream = new window.MediaStream([ev.track]);
      }
      attachRemoteStream(stream);
    };
    if ('onaddstream' in pc) {
      pc.onaddstream = function (ev) {
        if (ev && ev.stream) attachRemoteStream(ev.stream);
      };
    }
    pc.oniceconnectionstatechange = function () {
      if (tvMotionPc === pc && pc.iceConnectionState === 'failed') {
        sendMotionFallbackSignal(ws, pin, p.senderId);
      }
    };
    var Desc = window.RTCSessionDescription || null;
    var Ice = window.RTCIceCandidate || null;
    try {
      pc.setRemoteDescription(Desc ? new Desc(p.sdp) : p.sdp).then(function () {
        while (tvMotionPendingIce.length > 0) {
          var c = tvMotionPendingIce.shift();
          try { pc.addIceCandidate(Ice ? new Ice(c) : c); } catch (e2) {}
        }
        return pc.createAnswer();
      }).then(function (ans) {
        return pc.setLocalDescription(ans).then(function () { return ans; });
      }).then(function (ans) {
        if (ws && ws.readyState === 1) {
          ws.send(JSON.stringify({
            type: 'MOTION_SIGNAL',
            payload: { code: pin, senderId: p.senderId, signalType: 'answer', sdp: { type: ans.type, sdp: ans.sdp } }
          }));
        }
      }).catch(function () {
        sendMotionFallbackSignal(ws, pin, p.senderId);
      });
    } catch (eSig) {
      sendMotionFallbackSignal(ws, pin, p.senderId);
    }
  } else if (p.signalType === 'ice' && p.candidate && tvMotionPc) {
    var Ice2 = window.RTCIceCandidate || null;
    if (!tvMotionPc.remoteDescription || !tvMotionPc.remoteDescription.type) {
      tvMotionPendingIce.push(p.candidate);
    } else {
      try { tvMotionPc.addIceCandidate(Ice2 ? new Ice2(p.candidate) : p.candidate); } catch (e3) {}
    }
  }
}

function sampleOpticalMotion(now, sourceEl, srcW, srcH) {
  if (!sourceEl || !tvMotionOptCtx) return;
  if (now - tvMotionOptTimer < 38) return;
  tvMotionOptTimer = now;
  var gw = 64, gh = 36;
  try {
    tvMotionOptCtx.save();
    if (tvMotionMirror) {
      tvMotionOptCtx.translate(gw, 0);
      tvMotionOptCtx.scale(-1, 1);
    }
    var sw = srcW || gw, sh = srcH || gh;
    var scale = Math.max(gw / sw, gh / sh);
    var dw = sw * scale, dh = sh * scale;
    tvMotionOptCtx.drawImage(sourceEl, (gw - dw) * 0.5, (gh - dh) * 0.5, dw, dh);
    tvMotionOptCtx.restore();
    var img = tvMotionOptCtx.getImageData(0, 0, gw, gh).data;
    if (!tvMotionPrevGrid) {
      tvMotionPrevGrid = new Uint8Array(gw * gh);
      for (var k = 0; k < gw * gh; k++) {
        tvMotionPrevGrid[k] = (img[k * 4] + img[k * 4 + 1] + img[k * 4 + 2]) >> 2;
      }
      return;
    }
    var sumL = 0, lx = 0, ly = 0, sumR = 0, rx = 0, ry = 0;
    for (var y = 0; y < gh; y++) {
      for (var x = 0; x < gw; x++) {
        var idx = y * gw + x;
        var lum = (img[idx * 4] + img[idx * 4 + 1] + img[idx * 4 + 2]) >> 2;
        var diff = Math.abs(lum - tvMotionPrevGrid[idx]);
        tvMotionPrevGrid[idx] = lum;
        if (diff > 18) {
          if (x < gw * 0.5) { sumL += diff; lx += x * diff; ly += y * diff; }
          else { sumR += diff; rx += x * diff; ry += y * diff; }
        }
      }
    }
    var next = [];
    if (sumL > 420) {
      var nxL = (lx / sumL) / gw, nyL = (ly / sumL) / gh;
      var oldL = tvMotionOptHands[0];
      next.push({
        id: 'optL', x: oldL ? oldL.x * 0.45 + nxL * 0.55 : nxL,
        y: oldL ? oldL.y * 0.45 + nyL * 0.55 : nyL,
        vx: oldL ? (nxL - oldL.x) * 20 : 0, vy: oldL ? (nyL - oldL.y) * 20 : 0,
        gesture: 'open', side: 'left'
      });
    }
    if (sumR > 420) {
      var nxR = (rx / sumR) / gw, nyR = (ry / sumR) / gh;
      var oldR = tvMotionOptHands[1] || tvMotionOptHands[0];
      next.push({
        id: 'optR', x: oldR ? oldR.x * 0.45 + nxR * 0.55 : nxR,
        y: oldR ? oldR.y * 0.45 + nyR * 0.55 : nyR,
        vx: oldR ? (nxR - oldR.x) * 20 : 0, vy: oldR ? (nyR - oldR.y) * 20 : 0,
        gesture: 'open', side: 'right'
      });
    }
    tvMotionOptHands = next;
  } catch (e) {}
}

function mapMotionPtX(ptX) {
  return tvMotionMirror ? (1 - ptX) : ptX;
}

function getMergedTracking(dt) {
  var hands = [];
  var faces = [];
  var now = Date.now();
  var hasRemote = now - tvMotionRemoteAt < 900;
  if (hasRemote && tvMotionRemoteHands.length > 0) {
    for (var i = 0; i < tvMotionRemoteHands.length; i++) {
      var h = tvMotionRemoteHands[i];
      var tip = h.indexTip || h.palmCenter || { x: 0.5, y: 0.5 };
      var px = mapMotionPtX(tip.x);
      hands.push({
        id: h.id || ('r' + i), x: px, y: tip.y,
        vx: (h.vx || 0) * (tvMotionMirror ? -1 : 1), vy: h.vy || 0,
        gesture: h.gesture || 'open', side: px < 0.5 ? 'left' : 'right'
      });
    }
  } else if (tvMotionOptHands.length > 0) {
    hands = tvMotionOptHands.slice();
  }
  if (hasRemote && tvMotionRemoteFaces.length > 0) {
    for (var j = 0; j < tvMotionRemoteFaces.length; j++) {
      var f = tvMotionRemoteFaces[j];
      var center = f.mouthCenter || f.nose || { x: 0.5, y: 0.44 };
      var le = f.leftEye ? { x: mapMotionPtX(f.leftEye.x), y: f.leftEye.y } : null;
      var re = f.rightEye ? { x: mapMotionPtX(f.rightEye.x), y: f.rightEye.y } : null;
      var top = f.foreheadTop ? { x: mapMotionPtX(f.foreheadTop.x), y: f.foreheadTop.y } : null;
      faces.push({
        x: mapMotionPtX(center.x),
        y: center.y,
        leftEye: le,
        rightEye: re,
        foreheadTop: top,
        mouthOpen: Boolean(f.isMouthOpen || f.mouthOpen),
        smile: Boolean(f.isSmiling || f.smile),
        width: f.faceWidth || f.boxWidth || 0.16
      });
    }
  }
  var dx = (tvMotionKeys.right ? 1 : 0) - (tvMotionKeys.left ? 1 : 0);
  var dy = (tvMotionKeys.down ? 1 : 0) - (tvMotionKeys.up ? 1 : 0);
  if (dx !== 0 || dy !== 0 || hands.length === 0) {
    tvMotionCursor.vx = dx * 0.72;
    tvMotionCursor.vy = dy * 0.72;
    tvMotionCursor.x = Math.max(0.05, Math.min(0.95, tvMotionCursor.x + tvMotionCursor.vx * dt));
    tvMotionCursor.y = Math.max(0.08, Math.min(0.92, tvMotionCursor.y + tvMotionCursor.vy * dt));
    hands.push({
      id: 'remote', x: tvMotionCursor.x, y: tvMotionCursor.y,
      vx: tvMotionCursor.vx, vy: tvMotionCursor.vy,
      gesture: tvMotionKeys.act ? 'pinch' : 'open',
      side: tvMotionCursor.x < 0.5 ? 'left' : 'right'
    });
  }
  return { hands: hands, faces: faces };
}

function startTvMotionArenaGame(scr) {
  tvMotionCode = makeMotionPinCode();
  tvMotionHasCam = false;
  tvMotionCamName = '';
  tvMotionMirror = true;
  tvMotionGameId = 'fruit';
  tvMotionPhase = 'lobby';
  tvMotionShowQr = true;
  tvMotionCursor = { x: 0.5, y: 0.54, vx: 0, vy: 0 };

  var tabsHtml = '';
  for (var ti = 0; ti < MOTION_MODES.length; ti++) {
    var m = MOTION_MODES[ti];
    tabsHtml += '<button type="button" class="tv-btn' + (m.id === 'fruit' ? ' tv-btn-primary' : '') +
      '" data-motion-tab="' + m.id + '" tabindex="0">' + m.num + ' · ' + m.label + '</button>';
  }

  scr.innerHTML =
    '<div class="tv-game-topbar">' +
    '<div class="tv-game-top-left">' +
    '<button type="button" id="btn-motion-back" class="tv-btn" tabindex="0">Volver</button>' +
    '<div class="tv-game-top-title">📷 Motion Arena AR</div>' +
    tabsHtml +
    '</div>' +
    '<div class="tv-game-top-right">' +
    '<button type="button" id="btn-motion-mirror" class="tv-btn" tabindex="0">Espejo: ON</button>' +
    '<button type="button" id="btn-motion-qr-toggle" class="tv-btn" tabindex="0">QR Móvil</button>' +
    '<div class="tv-game-hud-pill accent-purple" id="motion-cam-pill">📱 PIN ' + tvMotionCode + '</div>' +
    '<div class="tv-game-hud-pill accent-green" id="motion-score-pill">0 PTS</div>' +
    '</div></div>' +
    '<div class="tv-game-arena" id="tv-motion-arena">' +
    '<video id="tv-motion-video" autoplay playsinline webkit-playsinline muted style="position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover;display:none;background:#03050c;"></video>' +
    '<canvas id="tv-motion-canvas" class="tv-game-canvas" width="960" height="540" style="position:relative;z-index:2;"></canvas>' +
    '<div class="tv-dual-qr-overlay" id="tv-motion-qr-ov" style="z-index:11;">' +
    '<div class="tv-dual-qr-card" style="max-width:680px;border-color:#22d3ee;">' +
    '<div class="tv-dual-qr-head">📷 Conecta la Cámara HD de tu Móvil a la TV</div>' +
    '<div class="tv-dual-qr-sub">Escanea este QR con tu teléfono (iPhone / Android) o entra en <strong>/motioncam</strong> con el código:</div>' +
    '<div style="display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center;-webkit-justify-content:center;justify-content:center;margin:12px 0 16px 0;">' +
    '<div style="width:152px;height:152px;padding:8px;border-radius:14px;background:#ffffff;margin-right:22px;" id="tv-motion-qr-box"></div>' +
    '<div style="text-align:left;">' +
    '<div style="font-size:12px;font-weight:800;color:#67e8f9;letter-spacing:0.1em;text-transform:uppercase;">PIN CÁMARA MÓVIL</div>' +
    '<div style="font-size:54px;font-weight:900;letter-spacing:0.14em;color:#ffffff;font-family:monospace;line-height:1.1;">' + tvMotionCode + '</div>' +
    '<div style="font-size:13px;color:#cbd5e1;margin-top:6px;">5 juegos AR en vivo: Katana Fruta, Lienzo Aire, Lluvia Glotona, Pulso 2P y Espejo Mágico.</div>' +
    '</div></div>' +
    '<div class="tv-dual-qr-actions">' +
    '<button type="button" id="btn-motion-start-ok" class="tv-btn-primary" tabindex="0">▶ Jugar Ya (OK)</button>' +
    '<button type="button" id="btn-motion-hide-qr" class="tv-btn" tabindex="0">Ocultar QR</button>' +
    '</div></div></div></div>' +
    '<div class="tv-game-controls-hint">' +
    '<span id="motion-mode-desc">Corta frutas neón y esquiva bombas con la mano o mando</span>' +
    '<span>Teclas 1-5 cambiar juego · OK Iniciar/Color · ◀ ▶ ▲ ▼ Mover · Return Salir</span></div>';

  tvMotionVideoEl = document.getElementById('tv-motion-video');
  var canvas = document.getElementById('tv-motion-canvas');
  var ctx = canvas.getContext('2d');
  var qrBox = document.getElementById('tv-motion-qr-box');
  var qrOv = document.getElementById('tv-motion-qr-ov');
  var camPill = document.getElementById('motion-cam-pill');
  var scorePill = document.getElementById('motion-score-pill');
  var modeDescEl = document.getElementById('motion-mode-desc');
  var btnMirror = document.getElementById('btn-motion-mirror');

  if (qrBox && typeof buildQrSvgMarkup === 'function') {
    qrBox.innerHTML = buildQrSvgMarkup(getMotionCamUrl(tvMotionCode));
  }

  tvMotionDrawCanvas = document.createElement('canvas');
  tvMotionDrawCanvas.width = 960;
  tvMotionDrawCanvas.height = 540;
  tvMotionDrawCtx = tvMotionDrawCanvas.getContext('2d');

  tvMotionOptCanvas = document.createElement('canvas');
  tvMotionOptCanvas.width = 64;
  tvMotionOptCanvas.height = 36;
  tvMotionOptCtx = tvMotionOptCanvas.getContext('2d');

  var W = 960, H = 540;
  var gState = {
    score: 0, combo: 1, lives: 3, timeLeft: 60, spawnAcc: 0,
    items: [], sparks: [], popups: [], trails: [], drawPrev: {},
    paletteIdx: 0, p1Score: 0, p2Score: 0, beatPaddles: [0.5, 0.5],
    palette: ['#22D3EE', '#F43F5E', '#FACC15', '#A855F7', '#34D399', '#FFFFFF']
  };

  function syncTopUi() {
    if (qrOv) qrOv.style.display = tvMotionShowQr ? 'flex' : 'none';
    if (camPill) {
      camPill.className = 'tv-game-hud-pill ' + (tvMotionHasCam ? 'accent-green' : 'accent-purple');
      camPill.textContent = tvMotionHasCam ? ('🟢 ' + (tvMotionCamName || 'Cámara HD')) : ('📱 PIN ' + tvMotionCode);
    }
    var btns = scr.querySelectorAll('[data-motion-tab]');
    for (var i = 0; i < btns.length; i++) {
      var id = btns[i].getAttribute('data-motion-tab');
      btns[i].className = 'tv-btn' + (id === tvMotionGameId ? ' tv-btn-primary' : '');
    }
    for (var j = 0; j < MOTION_MODES.length; j++) {
      if (MOTION_MODES[j].id === tvMotionGameId && modeDescEl) {
        modeDescEl.textContent = MOTION_MODES[j].label + ': ' + MOTION_MODES[j].sub;
      }
    }
  }

  function resetSubGame(autoStart) {
    gState.score = 0; gState.combo = 1; gState.lives = 3; gState.timeLeft = 60;
    gState.spawnAcc = 0; gState.items = []; gState.sparks = []; gState.popups = [];
    gState.trails = []; gState.drawPrev = {}; gState.p1Score = 0; gState.p2Score = 0;
    tvMotionPhase = autoStart ? 'playing' : 'lobby';
    scorePill.textContent = tvMotionGameId === 'beat' ? 'J1 0 - 0 J2' : '0 PTS';
  }

  function switchGame(nextId) {
    tvMotionGameId = nextId;
    var freePlay = (nextId === 'draw' || nextId === 'sandbox');
    resetSubGame(freePlay || !tvMotionShowQr);
    syncTopUi();
    playTvGameBeep(520, 0.08, 'triangle', 0.07);
  }

  function primaryAction() {
    if (tvMotionShowQr) {
      tvMotionShowQr = false;
      tvMotionPhase = 'playing';
      syncTopUi();
      playTvGameBeep(660, 0.1, 'triangle', 0.08);
      return;
    }
    if (tvMotionGameId === 'draw') {
      gState.paletteIdx = (gState.paletteIdx + 1) % gState.palette.length;
      playTvGameBeep(580, 0.07, 'sine', 0.07);
      return;
    }
    if (tvMotionPhase === 'gameover' || tvMotionPhase === 'lobby') {
      resetSubGame(true);
      playTvGameBeep(720, 0.1, 'triangle', 0.08);
    } else {
      tvMotionPhase = tvMotionPhase === 'paused' ? 'playing' : 'paused';
    }
  }

  window.__tvMotionSwitchGame = switchGame;
  window.__tvMotionPrimaryAction = primaryAction;
  window.__tvMotionRestart = function () { tvMotionShowQr = false; resetSubGame(true); syncTopUi(); };

  document.getElementById('btn-motion-back').onclick = closeTvGame;
  document.getElementById('btn-motion-start-ok').onclick = primaryAction;
  document.getElementById('btn-motion-hide-qr').onclick = function () {
    tvMotionShowQr = false; syncTopUi();
  };
  document.getElementById('btn-motion-qr-toggle').onclick = function () {
    tvMotionShowQr = !tvMotionShowQr; syncTopUi();
  };
  btnMirror.onclick = function () {
    tvMotionMirror = !tvMotionMirror;
    btnMirror.textContent = tvMotionMirror ? 'Espejo: ON' : 'Espejo: OFF';
    if (tvMotionVideoEl) tvMotionVideoEl.style.transform = tvMotionMirror ? 'scaleX(-1)' : 'none';
  };
  var modeButtons = scr.querySelectorAll('[data-motion-tab]');
  for (var bi = 0; bi < modeButtons.length; bi++) {
    (function (b) {
      b.onclick = function () { switchGame(b.getAttribute('data-motion-tab')); };
    })(modeButtons[bi]);
  }

  connectMotionTvWs(tvMotionCode, syncTopUi);
  syncTopUi();

  setTimeout(function () {
    var bStart = document.getElementById('btn-motion-start-ok');
    if (bStart && bStart.focus) bStart.focus();
  }, 60);

  tvGameKeyHandler = function (e, code) {
    if (code === 49) { switchGame('fruit'); return true; }
    if (code === 50) { switchGame('draw'); return true; }
    if (code === 51) { switchGame('eat'); return true; }
    if (code === 52) { switchGame('beat'); return true; }
    if (code === 53) { switchGame('sandbox'); return true; }
    if (code === 48 && tvMotionGameId === 'draw' && tvMotionDrawCtx) {
      tvMotionDrawCtx.clearRect(0, 0, W, H); return true;
    }
    if (code === 427 || code === 166 || code === 428 || code === 167) {
      var cur = 0;
      for (var i = 0; i < MOTION_MODES.length; i++) if (MOTION_MODES[i].id === tvMotionGameId) cur = i;
      var step = (code === 427 || code === 166) ? 1 : -1;
      switchGame(MOTION_MODES[(cur + step + MOTION_MODES.length) % MOTION_MODES.length].id);
      return true;
    }
    if (code === 37 || code === 21) { tvMotionKeys.left = true; if (e.preventDefault) e.preventDefault(); return true; }
    if (code === 39 || code === 22) { tvMotionKeys.right = true; if (e.preventDefault) e.preventDefault(); return true; }
    if (code === 38 || code === 19) { tvMotionKeys.up = true; if (e.preventDefault) e.preventDefault(); return true; }
    if (code === 40 || code === 20) { tvMotionKeys.down = true; if (e.preventDefault) e.preventDefault(); return true; }
    if (code === 13 || code === 23 || code === 66 || code === 32) {
      tvMotionKeys.act = true;
      primaryAction();
      if (e.preventDefault) e.preventDefault();
      return true;
    }
    return false;
  };
  tvGameKeyUpHandler = function (_e, code) {
    if (code === 37 || code === 21) { tvMotionKeys.left = false; return true; }
    if (code === 39 || code === 22) { tvMotionKeys.right = false; return true; }
    if (code === 38 || code === 19) { tvMotionKeys.up = false; return true; }
    if (code === 40 || code === 20) { tvMotionKeys.down = false; return true; }
    if (code === 13 || code === 23 || code === 66 || code === 32) { tvMotionKeys.act = false; return true; }
    return false;
  };

  function spawnSpark(x, y, col, n) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, v = 90 + Math.random() * 260;
      gState.sparks.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.55, color: col });
    }
  }
  function addPopup(x, y, txt, col) {
    gState.popups.push({ x: x, y: y, txt: txt, col: col, life: 0.9 });
  }

  var FRUITS = [
    { label: '🍉', pts: 20, col: '#F43F5E', r: 30 },
    { label: '🍍', pts: 25, col: '#FACC15', r: 28 },
    { label: '🍊', pts: 15, col: '#FB923C', r: 26 },
    { label: '🍓', pts: 15, col: '#FB7185', r: 24 },
    { label: '⭐', pts: 50, col: '#38BDF8', r: 28 },
    { label: '💣', pts: -1, col: '#EF4444', r: 26, bomb: true }
  ];
  var FOODS = [
    { label: '🍕', pts: 20, col: '#F59E0B', r: 26 },
    { label: '🍔', pts: 25, col: '#FB923C', r: 26 },
    { label: '🌮', pts: 20, col: '#FACC15', r: 25 },
    { label: '💎', pts: 50, col: '#22D3EE', r: 26 },
    { label: '💣', pts: -1, col: '#EF4444', r: 25, bomb: true }
  ];

  var lastTs = performance.now();
  function loop(now) {
    if (TV_GAME_ACTIVE !== 'motiontv') return;
    var dt = Math.min(0.04, Math.max(0.008, (now - lastTs) / 1000));
    lastTs = now;

    var hasWebRtcFrames = Boolean(
      tvMotionVideoEl &&
      tvMotionVideoEl.readyState >= 2 &&
      tvMotionVideoEl.videoWidth > 0 &&
      !tvMotionVideoEl.paused
    );
    var hasRelayFrames = Boolean(
      tvMotionRelayReady &&
      tvMotionRelayImg &&
      tvMotionRelayImg.naturalWidth > 0 &&
      (Date.now() - tvMotionRelayAt < 3000)
    );

    ctx.clearRect(0, 0, W, H);

    if (hasWebRtcFrames) {
      tvMotionVideoEl.style.display = 'block';
      sampleOpticalMotion(now, tvMotionVideoEl, tvMotionVideoEl.videoWidth, tvMotionVideoEl.videoHeight);
      ctx.fillStyle = 'rgba(4,7,16,0.12)';
      ctx.fillRect(0, 0, W, H);
    } else if (hasRelayFrames) {
      if (tvMotionVideoEl && tvMotionVideoEl.style.display !== 'none') {
        tvMotionVideoEl.style.display = 'none';
      }
      var iw = tvMotionRelayImg.naturalWidth || 640;
      var ih = tvMotionRelayImg.naturalHeight || 360;
      sampleOpticalMotion(now, tvMotionRelayImg, iw, ih);
      var scaleCover = Math.max(W / iw, H / ih);
      var dw = iw * scaleCover;
      var dh = ih * scaleCover;
      ctx.save();
      if (tvMotionMirror) {
        ctx.translate(W, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(tvMotionRelayImg, (W - dw) * 0.5, (H - dh) * 0.5, dw, dh);
      ctx.restore();
      ctx.fillStyle = 'rgba(4,7,16,0.14)';
      ctx.fillRect(0, 0, W, H);
    } else {
      if (tvMotionVideoEl && tvMotionVideoEl.style.display !== 'none') {
        tvMotionVideoEl.style.display = 'none';
      }
      var bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#071226'); bg.addColorStop(0.55, '#0b1026'); bg.addColorStop(1, '#04060d');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(34,211,238,0.12)'; ctx.lineWidth = 1;
      for (var gx = 0; gx < W; gx += 60) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
      for (var gy = 0; gy < H; gy += 60) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }
      if (tvMotionHasCam) {
        ctx.save();
        ctx.fillStyle = 'rgba(8,145,178,0.22)';
        drawMotionRRect(ctx, W * 0.5 - 190, 14, 380, 34, 10);
        ctx.fill();
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#67E8F9';
        ctx.fillText('📡 Recibiendo vídeo HD de tu móvil...', W * 0.5, 31);
        ctx.restore();
      }
    }

    var tr = getMergedTracking(dt);

    // Update trails for visible hands
    for (var hi = 0; hi < tr.hands.length; hi++) {
      var hd = tr.hands[hi];
      gState.trails.push({ x: hd.x * W, y: hd.y * H, life: 0.24, col: hd.side === 'left' ? '#22D3EE' : '#F472B6' });
    }
    for (var ti = gState.trails.length - 1; ti >= 0; ti--) {
      gState.trails[ti].life -= dt;
      if (gState.trails[ti].life <= 0) gState.trails.splice(ti, 1);
    }

    if (tvMotionPhase === 'playing') {
      if (tvMotionGameId === 'fruit') {
        gState.timeLeft = Math.max(0, gState.timeLeft - dt);
        gState.spawnAcc += dt;
        if (gState.spawnAcc >= 0.62) {
          gState.spawnAcc = 0;
          var fSpec = FRUITS[Math.floor(Math.random() * FRUITS.length)];
          gState.items.push({
            x: 110 + Math.random() * (W - 220), y: H + 30,
            vx: (Math.random() - 0.5) * 220, vy: -(510 + Math.random() * 170),
            rot: 0, vr: (Math.random() - 0.5) * 4, spec: fSpec, hit: false
          });
        }
        for (var fi = gState.items.length - 1; fi >= 0; fi--) {
          var it = gState.items[fi];
          it.vy += 460 * dt; it.x += it.vx * dt; it.y += it.vy * dt; it.rot += it.vr * dt;
          if (!it.hit) {
            for (var hj = 0; hj < tr.hands.length; hj++) {
              var h2 = tr.hands[hj];
              if (Math.hypot(h2.x * W - it.x, h2.y * H - it.y) <= it.spec.r + 30) {
                it.hit = true;
                if (it.spec.bomb) {
                  gState.lives -= 1; gState.combo = 1;
                  spawnSpark(it.x, it.y, '#EF4444', 22);
                  addPopup(it.x, it.y, '💥 BOMBA', '#EF4444');
                  playTvGameBeep(130, 0.22, 'sawtooth', 0.12);
                } else {
                  var pts = it.spec.pts * gState.combo;
                  gState.score += pts; gState.combo = Math.min(8, gState.combo + 1);
                  spawnSpark(it.x, it.y, it.spec.col, 16);
                  addPopup(it.x, it.y, '+' + pts, it.spec.col);
                  playTvGameBeep(520 + gState.combo * 50, 0.08, 'triangle', 0.08);
                }
                break;
              }
            }
          }
          if (it.hit || it.y > H + 60) gState.items.splice(fi, 1);
        }
        if (gState.lives <= 0 || gState.timeLeft <= 0) tvMotionPhase = 'gameover';
        scorePill.textContent = gState.score + ' PTS · ❤️' + gState.lives + ' · ' + Math.ceil(gState.timeLeft) + 's';
      } else if (tvMotionGameId === 'draw') {
        var brushCol = gState.palette[gState.paletteIdx];
        for (var di = 0; di < tr.hands.length; di++) {
          var dh = tr.hands[di];
          var px = dh.x * W, py = dh.y * H;
          var prevP = gState.drawPrev[dh.id];
          if (prevP && tvMotionDrawCtx && Math.hypot(px - prevP.x, py - prevP.y) < 160) {
            tvMotionDrawCtx.strokeStyle = brushCol;
            tvMotionDrawCtx.lineWidth = 10;
            tvMotionDrawCtx.lineCap = 'round';
            tvMotionDrawCtx.beginPath(); tvMotionDrawCtx.moveTo(prevP.x, prevP.y); tvMotionDrawCtx.lineTo(px, py); tvMotionDrawCtx.stroke();
          }
          gState.drawPrev[dh.id] = { x: px, y: py };
        }
        if (tvMotionDrawCanvas) ctx.drawImage(tvMotionDrawCanvas, 0, 0);
        scorePill.textContent = '🎨 COLOR ' + (gState.paletteIdx + 1) + '/' + gState.palette.length + ' · OK CAMBIA';
      } else if (tvMotionGameId === 'eat') {
        gState.timeLeft = Math.max(0, gState.timeLeft - dt);
        gState.spawnAcc += dt;
        if (gState.spawnAcc >= 0.65) {
          gState.spawnAcc = 0;
          var fd = FOODS[Math.floor(Math.random() * FOODS.length)];
          gState.items.push({ x: 70 + Math.random() * (W - 140), y: -30, vy: 185 + Math.random() * 145, spec: fd });
        }
        var catchers = tr.faces.length ? tr.faces : tr.hands;
        for (var ei = gState.items.length - 1; ei >= 0; ei--) {
          var fItem = gState.items[ei];
          fItem.y += fItem.vy * dt;
          var caught = false;
          for (var ci = 0; ci < catchers.length; ci++) {
            if (Math.hypot(catchers[ci].x * W - fItem.x, catchers[ci].y * H - fItem.y) <= fItem.spec.r + 36) {
              caught = true;
              if (fItem.spec.bomb) {
                gState.lives -= 1;
                spawnSpark(fItem.x, fItem.y, '#EF4444', 18);
                addPopup(fItem.x, fItem.y, '💥 -1 VIDA', '#EF4444');
                playTvGameBeep(140, 0.2, 'sawtooth', 0.11);
              } else {
                gState.score += fItem.spec.pts;
                spawnSpark(fItem.x, fItem.y, fItem.spec.col, 12);
                addPopup(fItem.x, fItem.y, '+' + fItem.spec.pts, fItem.spec.col);
                playTvGameBeep(620, 0.08, 'triangle', 0.07);
              }
              break;
            }
          }
          if (caught || fItem.y > H + 50) gState.items.splice(ei, 1);
        }
        if (gState.lives <= 0 || gState.timeLeft <= 0) tvMotionPhase = 'gameover';
        scorePill.textContent = gState.score + ' PTS · ❤️' + gState.lives + ' · ' + Math.ceil(gState.timeLeft) + 's';
      } else if (tvMotionGameId === 'beat') {
        gState.timeLeft = Math.max(0, gState.timeLeft - dt);
        gState.spawnAcc += dt;
        if (gState.spawnAcc >= 0.55) {
          gState.spawnAcc = 0;
          var side = Math.random() < 0.5 ? 0 : 1;
          gState.items.push({
            side: side,
            x: side === 0 ? (70 + Math.random() * (W * 0.5 - 120)) : (W * 0.5 + 50 + Math.random() * (W * 0.5 - 120)),
            y: -24, vy: 220 + Math.random() * 140,
            col: side === 0 ? '#22D3EE' : '#F472B6'
          });
        }
        for (var bi2 = 0; bi2 < tr.hands.length; bi2++) {
          var hb = tr.hands[bi2];
          if (hb.x < 0.5) gState.beatPaddles[0] = hb.x * 2;
          else gState.beatPaddles[1] = (hb.x - 0.5) * 2;
        }
        var p1X = Math.max(60, Math.min(W * 0.5 - 60, gState.beatPaddles[0] * (W * 0.5)));
        var p2X = Math.max(W * 0.5 + 60, Math.min(W - 60, W * 0.5 + gState.beatPaddles[1] * (W * 0.5)));
        ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(W * 0.5, 0); ctx.lineTo(W * 0.5, H); ctx.stroke();
        for (var ni = gState.items.length - 1; ni >= 0; ni--) {
          var nt = gState.items[ni];
          nt.y += nt.vy * dt;
          var targetX = nt.side === 0 ? p1X : p2X;
          if (nt.y >= H - 96 && nt.y <= H - 30 && Math.abs(nt.x - targetX) < 76) {
            if (nt.side === 0) gState.p1Score += 10; else gState.p2Score += 10;
            spawnSpark(nt.x, nt.y, nt.col, 10);
            addPopup(nt.x, nt.y, '+10', nt.col);
            playTvGameBeep(nt.side === 0 ? 520 : 660, 0.06, 'sine', 0.06);
            gState.items.splice(ni, 1);
          } else if (nt.y > H + 30) gState.items.splice(ni, 1);
        }
        drawMotionRRect(ctx, p1X - 58, H - 70, 116, 22, 11); ctx.fillStyle = '#22D3EE'; ctx.fill();
        drawMotionRRect(ctx, p2X - 58, H - 70, 116, 22, 11); ctx.fillStyle = '#F472B6'; ctx.fill();
        if (gState.timeLeft <= 0) tvMotionPhase = 'gameover';
        scorePill.textContent = 'J1 ' + gState.p1Score + ' - ' + gState.p2Score + ' J2 · ' + Math.ceil(gState.timeLeft) + 's';
      } else if (tvMotionGameId === 'sandbox') {
        var targets = tr.faces.length ? tr.faces : tr.hands;
        for (var mi = 0; mi < targets.length; mi++) {
          var tg = targets[mi];
          var fx = tg.x * W, fy = tg.y * H;
          var crownX = tg.foreheadTop ? tg.foreheadTop.x * W : fx;
          var crownY = tg.foreheadTop ? tg.foreheadTop.y * H - 24 : fy - 78;
          ctx.font = 'bold 54px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('👑', crownX, crownY);
          var lx = tg.leftEye ? tg.leftEye.x * W : (fx - 31);
          var ly = tg.leftEye ? tg.leftEye.y * H : (fy - 12);
          var rx = tg.rightEye ? tg.rightEye.x * W : (fx + 31);
          var ry = tg.rightEye ? tg.rightEye.y * H : (fy - 12);
          ctx.strokeStyle = '#22D3EE'; ctx.lineWidth = 4;
          drawMotionRRect(ctx, Math.min(lx, rx) - 22, Math.min(ly, ry) - 12, 42, 24, 8); ctx.stroke();
          drawMotionRRect(ctx, Math.max(lx, rx) - 20, Math.min(ly, ry) - 12, 42, 24, 8); ctx.stroke();
          if (Math.random() < 0.22) spawnSpark(crownX + (Math.random() - 0.5) * 90, crownY, '#FACC15', 2);
        }
        scorePill.textContent = '✨ ESPEJO AR EN VIVO';
      }
    }

    // Draw spawned items (fruits / food / beat notes)
    for (var ii = 0; ii < gState.items.length; ii++) {
      var obj = gState.items[ii];
      if (obj.spec) {
        ctx.save(); ctx.translate(obj.x, obj.y); ctx.rotate(obj.rot || 0);
        ctx.beginPath(); ctx.arc(0, 0, obj.spec.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(10,16,32,0.55)'; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = obj.spec.col; ctx.stroke();
        ctx.font = 'bold 34px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(obj.spec.label, 0, 2); ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(obj.x, obj.y, 18, 0, Math.PI * 2);
        ctx.fillStyle = obj.col; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = '#FFFFFF'; ctx.stroke();
      }
    }

    // Draw katana / hand trails & active cursors
    for (var trI = 0; trI < gState.trails.length; trI++) {
      var tPt = gState.trails[trI];
      ctx.globalAlpha = Math.max(0, tPt.life * 3.5);
      ctx.beginPath(); ctx.arc(tPt.x, tPt.y, 10 * tPt.life * 4, 0, Math.PI * 2);
      ctx.fillStyle = tPt.col; ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (var hc = 0; hc < tr.hands.length; hc++) {
      var ch = tr.hands[hc];
      ctx.beginPath(); ctx.arc(ch.x * W, ch.y * H, 18, 0, Math.PI * 2);
      ctx.strokeStyle = ch.side === 'left' ? '#22D3EE' : '#F472B6'; ctx.lineWidth = 4; ctx.stroke();
      ctx.beginPath(); ctx.arc(ch.x * W, ch.y * H, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF'; ctx.fill();
    }

    // Sparks & score popups
    for (var sp = gState.sparks.length - 1; sp >= 0; sp--) {
      var s = gState.sparks[sp];
      s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
      ctx.globalAlpha = Math.max(0, s.life * 1.8);
      ctx.fillStyle = s.color; ctx.fillRect(s.x - 4, s.y - 4, 8, 8);
      if (s.life <= 0) gState.sparks.splice(sp, 1);
    }
    ctx.globalAlpha = 1;
    for (var pp = gState.popups.length - 1; pp >= 0; pp--) {
      var pObj = gState.popups[pp];
      pObj.y -= 54 * dt; pObj.life -= dt;
      ctx.globalAlpha = Math.max(0, pObj.life * 1.3);
      ctx.font = 'bold 26px sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = pObj.col; ctx.fillText(pObj.txt, pObj.x, pObj.y);
      if (pObj.life <= 0) gState.popups.splice(pp, 1);
    }
    ctx.globalAlpha = 1;

    if (tvMotionPhase === 'gameover') {
      ctx.fillStyle = 'rgba(5,8,17,0.78)'; ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center'; ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 42px sans-serif';
      ctx.fillText('🏆 PARTIDA COMPLETADA', W * 0.5, H * 0.4);
      ctx.fillStyle = '#22D3EE'; ctx.font = 'bold 32px sans-serif';
      ctx.fillText(tvMotionGameId === 'beat' ? ('J1 ' + gState.p1Score + ' - ' + gState.p2Score + ' J2') : (gState.score + ' PUNTOS'), W * 0.5, H * 0.5);
      ctx.fillStyle = '#E2E8F0'; ctx.font = 'bold 20px sans-serif';
      ctx.fillText('Pulsa OK en el mando para jugar otra vez', W * 0.5, H * 0.62);
    }

    TV_GAME_RAF = requestAnimationFrame(loop);
  }
  TV_GAME_RAF = requestAnimationFrame(loop);
}
window.startTvMotionArenaGame = startTvMotionArenaGame;
